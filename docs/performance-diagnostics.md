# 联机性能诊断

## 使用方式

DEV 和 PRD 默认开启，日志在项目根目录 `logs/game-<启动时间>-<进程ID>-<运行ID>-<分段>.ndjson`。一行一条 JSON，统一 UTC 时间，使用 runId、roomId、playerId（游戏内部临时标识）关联。日志仅本地，HTTP 不提供日志下载；不记录昵称、IP、Token、截图、聊天或操作内容。主动退出或正常停服会记录生命周期事件。

```bash
pnpm prd
pnpm logs:analyze --minutes 30
# 已知卡顿时间可以指定时区明确的起点
pnpm logs:analyze --since 2026-12-29T09:00:00+08:00
```

预设日志路径是跨平台的；可通过环境变量 `LOL_WEB_LOG_DIR` 指定另一个目录。DEV/PRD 使用相同诊断逻辑。每 5 秒采样一次服务端与房间，每 2 秒 ping，客户端约每 6 秒上报一次战斗窗口。不可把不同主机的本地时间直接比较；服务端收包时间与客户端时间同时保留，客户端窗口的相关性只是近似。

## 模块边界

| 模块 | 职责 |
| --- | --- |
| server/src/diagnosticLog.ts | JSON 结构化输出、异步批量落盘、有限缓存、失败降级、分段清理 |
| server/src/logRetention.ts | 跨运行日志保留预算与活动分段保护 |
| server/src/serverDiagnostics.ts | 事件循环、CPU、内存、GC、独立房间及连接窗口 |
| server/src/fixedTickLoop.ts | 固定步长调度和窗口级耗时采样 |
| server/src/socketDelivery.ts | 发送/跳帧、待发送队列、失败、未压缩 JSON 字节 |
| server/src/battleInputs.ts | 输入队列实际积压、合并、等待和消费计数 |
| client/src/clientPerformance.ts | 浏览器帧间隔、绘制耗时、网络消息处理、确认 RTT 和可见性 |
| server/src/clientPerfProtocol.ts | 遥测协议字段级校验；不接受自定义日志内容 |
| scripts/analyze-perf.mjs | 从已落盘日志定位异常窗口，关联三层指标 |

游戏热路径只更新数字计数与有界统计；不执行文件 I/O，不逐帧打印。日志 500ms 异步批量写入，排队最多 256 KiB，满时优先保障游戏，记录丢弃计数。每分段 8 MiB（单批次边界可能略超），本次运行最多 24 个分段；首次写入、轮转及持续有日志写入时每分钟清理：跨运行尽量控制为 256 MiB / 96 个游戏日志文件，并清理 7 天前的旧文件；不删除其他文件或仍在运行的进程的当前分段。活动分段超过预算时允许暂时超限。磁盘错误不影响游戏流程。程序发生不可恢复的错误时尽力落盘并退出，避免继续模拟错误的权威状态。

## 事件字段与判读

| 事件 | 核心指标 |
| --- | --- |
| host_perf | hostCpuPct（整机）、cpuCorePct（Node 单核口径，可超过100%）、eventLoopUtilPct、loopP95/99/MaxMs、timerLateMs、rss/heapUsed/hostFreeMiB、GC 次数及耗时 |
| room_perf | tickHz、droppedMs（本窗口丢弃模拟时间）、simulation/snapshot/callback P95/P99/Max（callback 为实际单次调度总处理耗时）、scheduler.maxWakeGapMs / maxWakeAtMs 与 catchupBatches、实体数量 |
| peer_perf | snapshotSent/Skipped、jsonBytes（压缩前，不等于网卡流量）、maxBufferedBytes、sendFailures、hardDisconnects、输入收到/合并/消费/最大等待 |
| client_perf | frameP95/MaxMs（实际 update 间隔）、frameMaxAtMs（最长间隔恢复时刻，客户端本地时钟）、renderP95/MaxMs（游戏绘制函数 JS 耗时，不含全部 GPU 合成）、longFrames、snapshotGapMaxMs、snapshotWorkMaxMs（解码及处理）、pingMaxMs、ackMaxMs、focus/visibilityChanges、hiddenFrames、backgroundResumes/backgroundResumeMaxMs（切后台至首次恢复画面的时长） |
| peer_disconnected / peer_resumed / room_started / server_fatal | 准确的生命周期和异常时间，用来关联窗口 |

- **服务器计算耗时**：模拟或构造快照本身接近/超过 33.3ms，tick 下降。优先优化实体数量、碰撞、循环和序列化。
- **主机/调度卡顿**：event loop 最大延迟、房间调度间隔显著升高，但单次模拟/快照工作短；同时看 GC 和 CPU。可能是系统资源争抢、GC 或调度暂停，不直接认定某个应用为根因。
- **网络问题**：单客户端的网络间隔/确认耗时升高、服务器待发队列或跳帧明显，其他客户端/主机 tick 正常。注意 WebSocket TCP 排队和无线网络；JSON 字节不是压缩后的线速。
- **浏览器/显示问题**：单客户端帧间隔升高，服务器 tick 正常。若 render 函数本身耗时高，优先游戏绘制/HUD；若 render 函数耗时低而帧间隔高，优先浏览器线程或 OS 合成/焦点/调度。网络处理也运行于前端主线程，可能同时显示为收包间隔升高。
- **系统通知疑似触发**：记录卡顿发生的大致本地时间（含时区），对照上述日志。若服务器未卡但本机客户端出现长帧、其他客户端正常，说明更可能是客户端/系统层；还需要同一设备启用/关闭通知的对照实验，不能凭一次相关性确认为 Dot 本身所致。

前台帧间隔与后台恢复时长分别统计；可见性切换时重置帧、收包及未确认输入计时基准，不把暂停期间的时间算成前台卡顿。旧版客户端混合可见性窗口单独标记；同时出现帧卡顿和收包延迟时保留两类线索。

采样窗口内最长单帧和最长事件循环延迟用于发现短暂尖峰，P95/P99 用于持续负载。客户端遥测长度、数值与频率有上限；断线期间可能无法上报，缺失不是正常的证据。达到阈值才标 WARN；分析命令输出关联线索而不是自动判定根因。

## 验收

隔离测试覆盖日志轮转/容量/写入失败、时间窗统计、协议白名单与输入计数、浏览器长帧/绘制/确认延迟，以及独立测试进程中的人为 140ms 事件循环停顿。真实浏览器 PRD 独立房间已制造 190ms 的客户端主线程停顿：最终验收捕获 206.8ms 帧间隔、21.5ms 最大游戏绘制耗时、205ms 最大收包间隔、194.5ms 输入确认延迟；实际 ping 1ms，无服务端快照跳帧。同期服务端事件循环最大延迟 13.43ms，模拟最大 3.01ms、快照最大 1.71ms、实际回调总耗时最大 3.29ms，无模拟丢弃时间。分析命令识别为浏览器调度/合成间隔候选；这不是对用户昨晚通知问题的复现。不要在用户正在玩的比赛中注入停顿。
