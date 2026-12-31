# 网络高性能路线研究（隔离实验）

> 第 1–7 节为历史研究记录（含已放弃的旧协议兼容建议）；第 8 节是已合入 main 的正式决策，不维护旧协议。二进制/WebRTC 均未进正式传输链路。

2026-12-31，基线：游戏 4.0.12（main `fb6c1b4`），公司 Mac arm64，Node v26.13.0，Chrome 159。本目录仅为研究工具，不被正式客户端或服务端引用；第二轮新增仅由研究 harness 显式注册的 per-room hook，正常服务器不会启用。未修改游戏版本、未替换线上协议、未影响原对局。

## 结论

1. **先做差量协议，不先换传输层。** 当前已经使用 WebSocket 的独立帧 zlib 压缩。只换为 MessagePack 并不能带来数量级收益；差量才是主要收益来源。
2. 推荐第一阶段 **JSON 字段差量 + 当前独立帧压缩 + 2 秒完整关键帧**，先复用共享 DTO / 差量。兼容旧全量 JSON，默认不开启。MessagePack 是可插拔第二个编码器，不先把整个系统强绑到二进制。
3. 需要证明 CPU/GC 也下降而不是仅仅节省带宽。本次原型真实 WS 发送路径比基线更占 CPU 时间；共享 DTO 使额外开销下降，但仍未达到直接合入标准。下一阶段必须避免 stringify→parse，复用相同可见实体的字段差量，再以实际完整对局 A/B 验证。
4. WebRTC DataChannel 的无序不重传模式可以保留 LAN HTTP（直接输入局域网 IP）的使用方式，且本机 Node 原生库与 Chrome 已实际 UDP 连通。只有在差量协议落地后弱 Wi-Fi 仍明显抖动时，才将**可丢弃的可见英雄位置帧**放上独立信道。技能、输入 ACK、血量、可见性、终结弹体、击杀事件仍在 WS。WebTransport 暂缓。

## 1. 测试样本

生产代码的 `GameRoom` 确定性模拟，各运行 600 tick（20 秒），10 位不同英雄、3 波兵、真实技能和权威快照逻辑。现在的 `generatePhaserReplay.ts --network-trace` 能捕获十个独立观察者原本会收到的 JSON。两组共 12,000 帧（约 420 MB 源数据；不提交原始 trace），两组覆盖 20 个英雄、131 次成功施法（第一组 64 次、第二组 67 次），最多 56/63 个小兵、23/12 个弹体。为了持续战斗，模拟会恢复英雄血蓝，因此不是完整平衡对局，也不是实际玩家个人数据。

测试方案：

- 离线逐帧验证：每个候选编码器完整还原所有原始快照，`deepEqual` 断言；最初 30 tick 不计入耗时统计。
- 真实 WebSocket 回放：同一组 300 tick，10 条真实 loopback 连接，9 个 Node 接收端 + 1 个真实 Chrome 接收端，30Hz，`wsOptions.ts` 使用正式压缩参数；从 TCP socket 统计实际发送字节，同时记录 Chrome 解码、收包间隔、发送缓冲区、服务端发送循环用时与最终快照一致性。
- 共享 DTO 试验：预先生成 DTO，并在每 tick 按值去重以模拟已经存在的共享引用；缓存只在同 tick 内按**前后对象引用**复用实体差量，不按 ID 复用，避免个性化字段泄漏。去重在计时外，是理想上界，不是生产开销。
- 传输试验：Chrome 私网 HTTP / localhost HTTP 能力、Native Node→Chrome WebRTC、可见位置包大小、丢包与乱序安全测试；另外构建明确标注的应用层丢帧/HOL 示意模型。

## 2. 二进制与差量实测

### 离线编码带宽（平均单观察者每帧，KiB）

| 方案 | 阵容 A | 阵容 B | A 十人 30Hz Mbps |
|---|---:|---:|---:|
| 当前全量 JSON + zlib | 5.79 | 5.65 | 14.22 |
| 全量 MessagePack（不压缩） | 25.07 | 25.71 | 61.62 |
| 全量 MessagePack + zlib | 5.41 | 5.35 | 13.29 |
| JSON 差量，无压缩 | 5.66 | 6.26 | 13.91 |
| JSON 差量 + zlib | 1.71 | 1.66 | 4.21 |
| MessagePack 差量，无压缩 | 4.14 | 4.58 | 10.17 |
| MessagePack 差量 + zlib | 1.72 | 1.71 | 4.22 |
| 紧凑字段表 MessagePack 差量，无压缩 | 3.61 | 4.04 | 8.86 |
| 紧凑字段表 MessagePack 差量，仅压缩关键帧 | 3.29 | 3.72 | 8.08 |
| 紧凑字段表 MessagePack 差量 + zlib | 1.62 | 1.61 | 3.98 |

全量原始 JSON 平均约 34–35 KB；直接取消现有压缩会把带宽放大数倍。紧凑字段 ID（字典）、数字实体 ID、只压缩关键帧均有收益，但全量压缩下重复字段名已经压得很好。仅在差量基础上采用紧凑二进制，平均多节省约 3–6%（与 JSON 差量 + zlib 比较），不能声称十倍优化。关键帧每 60 tick，一次完整快照，相邻 delta 只基于服务端已成功入队的最后一帧。

### 真实 WebSocket 实际 wire（同一回放）

| 方案 | 十人总 Mbps | 发送 10 人 p95 ms | Chrome 解码 p95 ms | Chrome 收包间隔 p99 ms |
|---|---:|---:|---:|---:|
| 当前全量 JSON + zlib | 14.90 | 2.54 | 0.4 | 36 |
| JSON 差量 + zlib | 4.47 | 8.22 | 0.4 | 37 |
| 紧凑 MessagePack 差量，仅压关键帧 | 8.61 | 8.68 | 0.4 | 37 |
| 紧凑 MessagePack 差量 + zlib | 4.19 | 7.59 | 0.3 | 37 |

每个候选 10 个客户端均收到 300 帧，最终快照一致；离线所有帧一致。真实 TCP 发送量下降约 70–72%；峰值 WebSocket 缓冲由 49,597B 降至 40,930B / 30,536B。无损 loopback 所有方案 150ms 以上间隔均为 0；不能因此声称解决真实 Wi-Fi 卡顿。Chrome 解码计时粒度有限、样本短，不应把 0.1ms 差异视为确定性改善。

同一真实 WS 回放，预先生成 DTO，再模拟共享对象引用后的发送循环：

| 方案 | 有 DTO 无缓存 p95 | 共享引用 + tick-local 字段差量缓存 p95 |
|---|---:|---:|
| JSON 差量 + zlib | 7.69ms | 4.65ms |
| 紧凑二进制、仅关键帧压缩 | 8.07ms | 6.03ms |
| 紧凑二进制 + zlib | 7.44ms | 5.50ms |

共享缓存证明单 tick 内同一实体的重复差量可减少。但是共享方案是预构造数据的理想上界，发送时间仍高于当前 2.54ms 基线，不能现在直接换线上协议。实际生产路径还须度量 DTO 构建、模拟 tick、zlib 线程池、真实 Chrome GC、客户端渲染和多房间资源。离线脚本的同步 zlib 耗时不是 ws 线程池调度耗时；进程 CPU/GC 数字包含文件读取和验证，不能直接当线上 GC 指标。

## 3. 差量上线设计（尚未接入生产）

- 协议协商：在 guest hello/welcome 协商 `snapshotCodec` 与版本，旧客户端、诊断工具继续全量 JSON。试验模式以开关选择，客户端 `binaryType='arraybuffer'`；文本事件和二进制 state 可共存。
- 每 socket、room epoch、viewer 独立编码历史。完整帧 `['K', epoch, tick, snapshot]`；差量 `['D', epoch, tick, baseTick, patch]`。可靠 WS baseline 只在成功 enqueue 后推进，拥塞跳帧保持上一个 baseline；房间切换、重赛、重连、协议切换重置 epoch。客户端只在精确 baseTick 匹配时应用 delta，拒绝旧 tick，缺基线请求完整帧，不能用不完整状态刷新网络 watchdog。
- 字段 diff 用 set 和 unset 区分缺省、null 和明确零值；按实体 ID 做新增、删除、更新和顺序维护。服务器现有视野过滤后才编码：进入草丛、薇恩隐身、脱离视野必须删除或重建实体；nameplate/lastHit/heroMark/private stacks 不能混淆。
- 关键事件：`battle_effects`、`projectileEnds`、`kill_feed` 不得因为差量基准不匹配而丢失。原型中事件列表按帧明示/删除，生产需额外拆成独立可靠消息或在包外层可靠消费，并保持现有事件 ID 去重、终结轨迹语义。关键输入和 inputAck 继续可靠。拥塞时保留事件单独发送与强制断开逻辑。
- **CPU 优化方向**：从 `roomSnapshots.ts` 的全量/远端玩家 DTO、每 tick minionBase、structures/relics/scoreboard 直接构造各 viewer 的状态，不生成 JSON 再解析。相同共享 DTO 的对比按对象 identity 共用，个性化字段作为 overlay。另考察 active timers、常量字段、极低频 scoreboard 的独立更新节奏，但不能降低技能反馈或可见性更新。
- 生产改造必须保留现有 SnapshotMessage 给 renderer/hud，避免在各英雄和 UI 模块引入新协议条件。server/client 两端共享格式规范和交叉测试。
- 验收门槛：十人回放下线速至少降至 5Mbps 左右；实际 30Hz authority 无新增掉 tick，回调 p95/p99 不显著恶化，优先把十人发送 p95 压到 4ms 以下，整体服务器回调 p99 尽量 <16ms；客户端 60FPS 场景的帧耗时应针对实际渲染测量，不能拿 30Hz 收包间隔代替。连续 10 分钟、多房间、重连、掉线、跳帧、视野、技能连招全覆盖；对比全量基线的 heap、GC、CPU、带宽、队列。不达门槛保持默认旧协议。

## 4. 传输升级实测

### 本机 Chrome 能力（同一台电脑，隔离浏览器）

| HTTP 页面 | SecureContext | WebTransport API | RTCPeerConnection |
|---|---|---|---|
| localhost | 是 | 有 | 有 |
| 私网 LAN IP | 否 | 无 | 有 |

两种 origin 的浏览器间无序/不重传连接成功，SCTP 协商最大消息 262,144B，实际正确接收 24KiB 二进制。注意这不是 UDP MTU；大消息依赖分片，会增加丢片风险。

进一步安装隔离研究依赖 `node-datachannel@0.33.7`，使用 arm64 N-API 预编译包（Node 26.13.0、libdatachannel 0.24.6），无需另编译或改 Node。真实 Node→Chrome，私网 HTTP 页面，无外部 STUN/TURN，DTLS/SCTP 的底层 ICE candidate 确认采用 UDP；ordered=false，maxRetransmits=0。180 帧实时 30Hz，刻意不发 4 帧并交换少量顺序，发出 176 帧、收到 176 帧，最大位置 payload 352B，发送缓冲峰值 0。移动时间戳无倒退；这仍是本机真实 UDP + 应用层注入丢帧，不等于物理 Wi-Fi 丢包，可靠 authority 用测试 harness 提供。Windows 原生部署及真实跨设备还未验证。

6000 个十人可见英雄位置包（MessagePack、绝对位置）测得 P50 331B、P95 352B、最大 360B；额外的 UDP 数据约 0.8Mbps/十人/30Hz（只计应用 payload，不计协议头），不必把 1–2KB 压缩差量或几十 KB 完整帧直接塞入不可靠信道。

应用层 HOL 示意模型（600 帧，同种子、同延迟与丢帧；假设一次丢包重传阻塞 150–250ms，不是真实 TCP 测量）：

| 模型 | 可靠到包间隔 p99 | 可丢弃位置包间隔 p99 | ≥150ms 间隔（可靠 / 不可靠） |
|---|---:|---:|---:|
| 无丢帧 | 36.9ms | 36.9ms | 0 / 0 |
| 1% 丢帧、12ms jitter | 83.9ms | 59.0ms | 5 / 0 |
| 3% 丢帧、30ms jitter | 237.1ms | 89.2ms | 19 / 0 |
| 5% 丢帧 + 7 帧连续阻塞 | 295.6ms | 102ms | 28 / 3 |

目的是解释可靠顺序阻塞如何影响旧位置，以及为什么用绝对状态、epoch/tick 去重而不是链式 delta。不能把模型的数字当作真实公网性能。

### 选择与架构

**先 WebRTC，后 WebTransport**。保持 WS 可靠通道作为现有信令、登录、token、输入队列、权威事件、完整关键帧和 fallback。为每个当前 WS/guest/room epoch 签发单次、短 TTL 的信令授权，一个浏览器只向权威服务器建立 DataChannel，不让玩家直接 P2P 发送全局状态；LAN 不要求外部 STUN，公网根据实际 NAT 增加 STUN/TURN。

- 仅向每个观察者发已可见的绝对 hero positions，包小、独立可应用，可丢弃。客户端按 epoch、entity visibility generation/validFromTick、lastTick 拒绝迟到和过时数据。没有可靠可见性注册的 id 绝不创建；被可靠快照移除后，迟到 UDP 不复活；重新出现必须新 visibility fence。
- 输入全留 WS：当前 `battleInputs.ts` 使用单增 seq 拒绝旧输入，移动只能相邻合并。若先把输入拆 UDP，较晚到达的可靠 cast/stop 容易被新的 move seq 吞掉。权威命中、护盾、技能计时及生命状态也不进入 UDP。
- UDP 未接通时一直使用 WS；接通后通过可靠 epoch/ready 协商启用；UDP 500–1000ms 无更新或连接状态异常回退 WS，不影响原房间/英雄/等级。网络状态要以可靠快照和 UDP 两条观测区分。先不降低 WS tick 频率，只有实测证明保留可靠输入 ACK 与关键战况及时性，才考虑可靠状态低频化，避免把 30Hz 快照改成低频造成新的技能卡顿。
- DataChannel 用 `ordered:false,maxRetransmits:0`，对 bufferedAmount 设低阈值，尽量不排队；应用包预算约 1000B，实际路径 MTU 及协议开销决定能否分片。
- WebTransport 要可信安全上下文、HTTP/3、TLS，当前 LAN 私网 HTTP 环境 API 不可用。证书 hash 方案仍要求安全来源，证书有效期限制与轮换成本；QUIC Datagram 最大大小由路径 MTU/协商决定。本机 Node26 普通发行二进制试 `node --experimental-quic` 未提供 `node:quic`；第三方候选提供 HTTP3 原生 addon，但不值得当前替换。
- 下一阶段真实测试：十个实际游戏客户端，两台以上设备，隔离 Linux VM/测试路由（不动用户 Mac 全局网络），RTT 10/50/100ms，jitter 10/30ms，丢包 1/3/5% 及 150–300ms burst。记录可靠输入 ACK p95/p99、技能不丢、无重复伤害、位置包 age/gap、>150ms 间隔比例、回退恢复时间、服务器 CPU/tick、客户端渲染 p99/FPS。目标弱网 p99 gap 至少改善 30%，不引入技能/视野/重连回归。若指标在差量 WS 已达标，则不必引入 UDP。

## 5. 复现实验

在本研究工作树根目录（不需要运行游戏正式服）：

```bash
pnpm --dir scripts/research/network install --ignore-scripts
pnpm --dir scripts/research/network test
mkdir -p logs/network-research
for g in 1 2; do
  ./server/node_modules/.bin/tsx server/test/generatePhaserReplay.ts \
    logs/network-research/group$g.tsv "$g" --network-trace --motion-markers
  node --expose-gc scripts/research/network/benchmark.mjs \
    logs/network-research/group$g.tsv logs/network-research/group$g-benchmark.json
  node --expose-gc scripts/research/network/benchmark.mjs \
    logs/network-research/group$g.tsv logs/network-research/group$g-compact.json \
    delta-msgpack-compact,delta-msgpack-compact-keyzlib,delta-msgpack-compact-zlib
done
# PLAYWRIGHT_MODULE 指向本机可用的 playwright 包；Chrome 渠道须已安装。
export PLAYWRIGHT_MODULE=/path/to/playwright
REPLAY_TICKS=300 node scripts/research/network/liveReplay.mjs \
  logs/network-research/group1.tsv logs/network-research/live-replay.json
PREPARSED=1 REPLAY_TICKS=300 node scripts/research/network/liveReplay.mjs \
  logs/network-research/group1.tsv logs/network-research/live-dto-replay.json \
  delta-json-zlib,delta-msgpack-compact-keyzlib,delta-msgpack-compact-zlib
PREPARSED=1 SHARED_DTO=1 REPLAY_TICKS=300 node scripts/research/network/liveReplay.mjs \
  logs/network-research/group1.tsv logs/network-research/live-shared-replay.json \
  delta-json-zlib,delta-msgpack-compact-keyzlib,delta-msgpack-compact-zlib
node scripts/research/network/motionModel.mjs \
  logs/network-research/group1.tsv logs/network-research/motion-model.json
node scripts/research/network/transportCapability.mjs logs/network-research/transport-capability.json
node scripts/research/network/nativeDataChannel.mjs \
  logs/network-research/group1.tsv logs/network-research/native-datachannel.json
```

研究脚本使用随机本机 loopback HTTP/WS 端口，浏览器能力检查使用虚拟页面；native UDP 仅绑定本机私网 IP，可通过 LAN_IP 指定。不请求外部 STUN、不接实际玩家、不占用正式服。

## 参考（官方规范与库维护者）

- [W3C WebRTC](https://www.w3.org/TR/webrtc/)（无序、不重传、SCTP 消息大小、缓冲）
- [W3C WebTransport](https://www.w3.org/TR/webtransport/)（SecureContext、短期证书 hash、datagrams）
- [RFC 9221 QUIC DATAGRAM](https://www.rfc-editor.org/rfc/rfc9221.html)（数据报大小与路径 MTU）
- [node-datachannel](https://github.com/murat-dogan/node-datachannel)（Node/libdatachannel 及平台预构建）
- [fails-components/webtransport](https://github.com/fails-components/webtransport)（Node HTTP3 扩展候选）
- [MessagePack JavaScript](https://github.com/msgpack/msgpack-javascript)（本实验 3.1.3 编码器）
- [ws compression](https://github.com/websockets/ws#websocket-compression)（WebSocket 压缩开销和配置）


## 6. 第二轮：细粒度差量、真实 GameRoom 同口径基准

### 6.1 评审问题闭环

- `skills` 子字段：Q/W/E/R 等已知技能子记录和状态条 timer/amount 单独改变；几何、rank、最大冷却等未变化字段不再随每 tick 重发。已覆盖可选字段移除、null/undefined 区分和直接 DTO 语义；状态身份/顺序改变时保留完整数组，不猜测状态。
- 用同一 group1 的 tick 100–199、10 观察者、排除关键帧后 980 个差量包对比原始第一轮实现：未压缩平均 7,315.7B → 5,288.8B（-27.7%），`skills` 载荷 2,218.6B → 259.8B（-88.3%，占比 30.3% → 4.9%）。既保留所有字段，又去掉了完整技能树重发。
- 行顺序稳定时直接 zip，零临时索引 Map；仅新增/删除/顺序变化时建立索引，同 tick 按真实对象引用缓存共享数组对与共享行对。配合 direct DTO 路径，共享队伍公共标记、只在个性化 minion 需要 overlay 时分配数组、按真实对象引用复用 JSON 片段。所有公共/私有标记仍经过相同的可见性过滤，从不按 ID 跨 viewer 复用个性化值。
- 紧凑字典显式版本 2，修正实际 `proj_`、`zone_`、`shot_`、`tibbers_` 前缀并去除重复字段。未知字段用原字符串。字典版本不匹配必须回退协商支持的格式，不得错误解析。
- `SnapshotReceiver` 区分旧包与链断：`needKeyframe` 和单次 `takeKeyframeRequest()` 信号，发送端 `forceKeyframe(epoch)` 立即排入完整帧，只在发送成功后清除请求。独立真实 WebSocket 测试模拟应用层漏掉 tick2，tick3 立即要求关键帧，tick4 已恢复，可靠关键事件保持完整，迟到旧数据不重复要求。正常线上客户端尚未接入这一请求。
- UDP `MotionSender` 每个权威 tick、每 viewer 用真实 `positionDiscontinuityEpoch` 与可见名单计算单调 generation；隐藏、重现、死亡/复活、blink、缺 tick、切换 epoch 均触发立即可靠 fence。新代际未可靠确认时不采用；已删除实体不被旧包复活，低代际或旧 epoch 数据再晚到/伪造较高 tick 也被拒绝。可靠 fence 延迟到达前客户端只能保留旧已确认状态，这是网络无法消除的物理限制，确认后不会退回旧代际。未上线这一信道。

### 6.2 第二轮离线验证

两组原始 12,000 个权威快照逐帧还原完全一致，以下与第一轮同一数据集比较。单位为十观察者 30Hz 的估计 WebSocket Mbps（原研究 zlib 参数）。

| 方案 | 阵容 A 第一轮 → 第二轮 | 阵容 B 第一轮 → 第二轮 |
|---|---:|---:|
| JSON 差量，无压缩 | 13.91 → 10.28 | 15.37 → 9.71 |
| JSON 差量 + zlib | 4.21 → 3.34 | 4.09 → 3.12 |
| 紧凑 MessagePack 差量 + zlib | 3.98 → 3.04 | 3.95 → 2.92 |

注意：离线脚本从现成的 JSON 解析，因此不能将其 CPU 时间与旧线上的 DTO 构造比较。下一节只采用实际 GameRoom A/B。

### 6.3 实际 GameRoom A/B

`liveGameRoom.ts` 每个候选运行完整确定性 GameRoom.step、真实 viewer 过滤与 broadcastSnapshots；每个组合 360 tick（前 30 tick 预热），10 个真实 loopback WS 客户端另起进程接收。基线包含现有 DTO 构建、字符串拼装、序列化与 ws.send，差量候选直接 DTO、编码、ws.send，无额外 JSON.parse；两者均使用当前 zlib 参数。每 tick、每 viewer 通过规范化 JSON SHA256 比较完整快照，不只比较最终帧，同时记录实际 TCP wire、服务端进程 CPU/GC、heap、模拟及总回调用时、收包间隔和跳帧。

初版细字段 + direct DTO：两组正/反序 14,400 个快照 pair 逐帧 hash 完全一致，0 丢帧，发送 P95 仍比全量高 0.50–0.75ms；线速约 15.33→3.88 Mbps 与 14.44→3.43 Mbps。共享整数组 cache 和 lazy minion DTO 虽大幅减少重复数组扫描（每 tick 约 44–45 次整数组 cache hit），但单靠这一步仍没有消除全部同步 CPU 额外开销。继续对公共 marks 和 JSON 序列化做共享优化后复测，以下为最终组合的实测记录。

| 阵容/运行顺序 | DTO+编码+send P95 ms（旧→新） | 总 tick P95 ms（旧→新） | 服务器 CPU%（旧→新） | GC 总 ms（旧→新） | 实际 wire Mbps（旧→新） |
|---|---:|---:|---:|---:|---:|
| A，先旧后新 | 1.664 → 1.893 | 4.253 → 4.231 | 21.26 → 14.71 | 11.974 → 8.475 | 15.326 → 3.878 |
| B，先旧后新 | 1.818 → 1.907 | 3.886 → 4.096 | 19.07 → 15.53 | 11.328 → 17.102 | 14.440 → 3.434 |
| A，先新后旧 | 1.666 → 2.051 | 3.941 → 4.711 | 18.36 → 17.93 | 17.326 → 16.194 | 15.326 → 3.878 |
| B，先新后旧 | 1.668 → 1.867 | 3.979 → 4.182 | 18.03 → 16.89 | 14.450 → 12.239 | 14.440 → 3.434 |

**判断：带宽下降 74.7%–76.2%，实测服务器进程 CPU（含异步 zlib）下降 2.3%–30.8%，每个顺序均下降，GC 总时长 3/4 下降（B 正序出现一次较长 major GC）。同步发送 P95 仍增加 0.089–0.385ms，不满足本轮严格不高于原协议的门槛。总 tick P95 3.89–4.25ms → 4.10–4.71ms（A 正序略降），距离 33.3ms 服务器时间预算很远；本轮四次对照共 14,400 个观察者快照逐 tick hash 一致、0 skipped、0 超 33.3ms tick、0 客户端收包间隔 ≥150ms，不代表真实 Wi-Fi 与实际渲染。不要自动合入 main。**

最终每 tick 十人稳定场景，仅需约 2.83–4.49 次索引 Map 建立（旧原型每集合每 viewer 两次，理论 140 次）；共享整数组命中 43.56–45.13 次，JSON 行片段命中约 251.58–302.70 次、集合序列化命中约 19.40–20.72 次。优化后的 JSON 差量模式有显著真实线速收益，主线程微增仍值得验证，但不可保证 CPU 或 GC 降幅适用于所有设备/时段。

日志：`logs/network-research/live-game-room-indexed{,-reverse}.json`，前几轮 A/B 记录 `live-game-room{,-reverse}.json`、`live-game-room-cache{,-reverse}.json`、`live-game-room-final{,-reverse}.json`。完整 GameRoom 同口径实验复现：

```bash
GAME_TICKS=360 GAME_GROUPS=1,2 node server/node_modules/tsx/dist/cli.mjs \
  scripts/research/network/liveGameRoom.ts logs/network-research/live-game-room-indexed.json
GAME_ORDER=delta-first GAME_TICKS=360 GAME_GROUPS=1,2 node server/node_modules/tsx/dist/cli.mjs \
  scripts/research/network/liveGameRoom.ts logs/network-research/live-game-room-indexed-reverse.json
```

### 6.4 UDP 代际实测

新增 opt-in marker sidecar（`--motion-markers`），group1 原始快照逐字节一致。真实权威轨迹 group1 与 group4 各 6,000 个观察者/tick marker 严格匹配；每组 20 次瞬移 marker 改变，总共 30/40 次需要可靠 fence（包含初始化）。带 generation 的绝对位置包 P95 为 362/370B，仍远低于 1KB 目标。实际 Node→Chrome UDP 实验 group4 180 个生成包、刻意不送 4 个、176 发送/176 接收、位置时间戳倒退 0、最大数据包 370B、缓冲峰值 0。11 个通过真实 DataChannel 传输的边界 fixture 完整通过：短至 1px 瞬移、新代际未确认、短暂进出草丛、死亡复活、旧房间、旧代际高 tick 等。额外单测验证可靠代际也不可倒退/复用已删除 ID 的旧代际。

复现（仅同机真实 UDP，非跨设备弱网）：

```bash
node server/node_modules/tsx/dist/cli.mjs server/test/generatePhaserReplay.ts \
  logs/network-research/group4-marked.tsv 4 --network-trace --motion-markers
node scripts/research/network/motionModel.mjs \
  logs/network-research/group4-marked.tsv logs/network-research/motion-model-group4-marked.json
PLAYWRIGHT_MODULE=/path/to/playwright node scripts/research/network/nativeDataChannel.mjs \
  logs/network-research/group4-marked.tsv logs/network-research/native-datachannel-fenced.json
```

真实 GameRoom 默认协议路径未被替换；研究 hook 和标记缓存只有实验 harness 注册时执行。现有正式客户端没有 delta 协商或 UDP 信道。下一步应选择是否允许少量（约 0.1–0.4ms）同步发送预算换 75% 带宽和整体 CPU 降低，或者继续通过更长时、跨设备、多人房压力测试确认实际卡顿改善；即使选择实现，也仍需协议协商、可靠事件独立消费、resync/fallback 完成后才能合入。暂不接入 WebRTC 到实际客户端。

### 6.5 浏览器交叉验证及本轮边界

最终版 codec 再通过同一台电脑 9 Node + 1 Chrome 的 180 tick WS 回放，10 个客户端全部收到并重构正确最终状态；Chrome JSON 全量/差量 decode P95 0.4/0.5ms、收包间隔 P99 38/37ms，无 ≥150ms gap。浏览器回放没有绘制真实对局，因此不能当作 FPS 数据；真实 GameRoom 同口径 A/B 数字以上一节为准。额外短回放试验将 serverNoContextTakeover 设为 false，现有全量 JSON 的带宽 16.26 → 14.92 Mbps，仅约 8%，同回放差量为 4.22 Mbps，未发现足以代替差量的收益；不建议为了这个结果放宽现有压缩字典的隔离策略。

本轮最终验证：629 服务端测试 + 282 客户端测试 + 23 研究专项 = **934 全部通过**；前后端构建、版本检查、手写源文件 500 行约束和 diff check 均通过。main 保持原提交，研究工作树未提交/推送、线上协议不变。

完整输出：`round2-browser-replay.json`、`native-datachannel-fenced-round2-final.json`、`round2-{research-tests,server-tests,client-tests,build}.log`（均在 `logs/network-research/`）。

重跑浏览器短回放（需已有 group1 trace）：

```bash
PLAYWRIGHT_MODULE=/path/to/playwright PREPARSED=1 SHARED_DTO=1 REPLAY_TICKS=180 \
  node scripts/research/network/liveReplay.mjs logs/network-research/group1.tsv \
  logs/network-research/round2-browser-replay.json json-zlib,delta-json-zlib,json-context-zlib
```

## 7. 第三轮：CPU 采样、共享集合基础差量及更长时间测试

目标仍是不影响线上，绝不为更低的同步 P95 修改游戏规则、减少更新频率或丢技能事件。先由 CPU 采样定位热点，再优化同一权威状态表示。

### 7.1 CPU 采样的发现

使用 Node Inspector 的 V8 CPU profiler（200μs 采样间隔，预热 90 tick 后采样真实 GameRoom，十个 WS 客户端另起进程）。第一组 600 tick：

- Main JS thread 的 broadcastSnapshots 栈采样时间，当前全量约 479.5ms、第二轮差量约 515.0ms（整个运行分别累计，非单帧）；异步 zlib worker CPU 不在这份 profile 内。
- 差量候选中最突出的自耗时是实体行缓存 `row` 98.9ms、`fields` 80.8ms、JSON 行片段缓存 `row` 36.9ms；此前虽然没有重复计算完整行 patch，仍有大量相同 DTO 的 WeakMap 查找。
- 结论：进一步优化 **每 tick 只计算一次共享集合基础 diff，个性化只计算实际变化索引**，不再为了每个 viewer 遍历并查找每个相同实体的独立 cache。在集合结构有新增、删除或重排时仍使用原 ID keyed fallback。

### 7.2 源数据出处驱动的共享差量

- authoritative `roomSnapshots` 明确注册安全共享集合（结构物、符文、记分板、可见弹体/技能区域及小兵基础 DTO）。独立研究 hook 传入 `registerCollectionView(view,base,overlays)`；它检查 view 与 base 长度、同序 ID、未标注行必须为同一引用。弱键元数据随 sender 历史快照释放，无房间全局常驻状态。
- 每 tick 复用当前/上次实际成功发送的 common collection pair；对于有好友/英雄私有标记、lastHit 等个性化小兵的 viewer，仅重算前后两个 overlay 索引集合的并集，随后按同一顺序复用共同 update。消失的个性化字段明确 unset，不能从其他 viewer 引入。拓扑变化自动回退至 keyed rowsDelta。
- 对已注册的共有集合，在计算整个数组 pair 时直接比较字段，无需对每一个共享行再创建/查找缓存条目。共用的 collection diff 与 JSON 片段仍按实际引用缓存。所有每 tick 的临时 cache 生命周期固定为一次广播，使用普通 Map；跨 tick 的 provenance metadata 仍为 WeakMap。
- 相关新增小测试覆盖稀疏 overlay 出现/消失、两 viewer 标记隔离、身份变化和未声明个性化行拒绝、拓扑变化 fallback、共享行直接比较。生产协议未变，只有研究 harness 注册上述 hook。

### 7.3 首次延长测试（overlay variant）

两套十人阵容，每组 900 tick（30s，前 150 tick 预热），A 先旧后新、B 先新后旧；每组 9000 个逐 tick/逐观察者 SHA256 一致性检查。结果：

| 组/顺序 | 同步发送 P95 ms | 同步发送 P99 ms | 总 tick P95 / P99 ms | 服务器 CPU% | wire Mbps |
|---|---:|---:|---:|---:|---:|
| A，旧→新 | 1.778 → 1.956 | 4.236 → 2.909 | 3.491/7.048 → 3.185/4.650 | 16.27 → 11.55 | 13.516 → 2.836 |
| B，新→旧，表内旧→新 | 2.317 → 1.959 | 2.815 → 2.823 | 3.764/4.683 → 3.673/4.614 | 16.59 → 14.11 | 13.438 → 2.761 |

两组共 18,000 对精确匹配，无发送跳帧、无客户端 ≥150ms gap；A 原版有 1 tick 超 33.3ms，差量 0；B 均为 0。完整数据 `round3-long-a.json`、`round3-long-b-reverse.json`。A 同步 P95 尚增 0.178ms，B 下降 0.358ms；整体 tick 尾部变好、服务器总 CPU 降低，线速减少约 79%。与第二轮 12s 结果的绝对 bandwidth 不宜直接比较，因为兵线和技能密度随时间变化。

第二次 profile（600 tick、120 预热，包含 shared common pair 直接比较）仍显示 `fields` 与缓存行查找为主要差量热点；profile 运行受调度扰动，不能作为验收 P95。最终进一步将严格一 tick 生命周期内的 WeakMap 换成 Map，重新做不带 profiling 的 counterbalanced A/B。

### 7.4 最终 shared common + tick-local Map 候选（不带 profiler 的验收）

每组 750 tick（25s，其中 150 tick 预热），A 先新后旧、B 先旧后新，避免同一顺序偏差。表中的旧→新均表示当前全量协议到最终差量候选。

| 阵容/顺序 | 发送 P95 ms | 发送 P99 ms | 总 tick P95 / P99 ms | 服务器 CPU% | wire Mbps |
|---|---:|---:|---:|---:|---:|
| A，新→旧 | 2.015 → 1.986 | 2.149 → 2.819 | 3.948/4.435 → 3.602/4.361 | 17.98 → 14.03 | 13.543 → 2.887 |
| B，旧→新 | 2.376 → 1.879 | 2.954 → 3.125 | 4.344/5.980 → 3.309/4.102 | 17.63 → 12.55 | 13.395 → 2.785 |

两组 15,000 对快照逐 tick/逐 viewer canonical SHA256 完全一致，全程无发送跳帧、无 >33.3ms tick、无客户端 ≥150ms gap。线速减少 78.7%–79.2%，进程 CPU 减少 22.0%–28.8%；总 tick P95/P99 均下降；同步发送 P95 本轮两组终于低于原基线，不过同步发送 P99 仍高约 0.17–0.67ms，短时测试与不同 host 负载尚不能保证每次都达标。GC 次数 A 67→36、B 63→36；GC 总时长 A 33.429→25.177ms、B 16.433→17.969ms，不能说每个指标都下降。

最终结论较第二轮更积极：可满足受控 10 人测试的同步发送 P95 门槛，同时改善关键整体 tick 指标与网络带宽，**支持进入带开关的实战验证，而非直接把 research hook 合入生产用法**。正式客户端尚没有 delta 协商/重同步及可靠事件独立消费，仍需要工程化整合、真实跨设备/多房间压力与 FPS 采集。在 CPU 波动环境下尤其应重视总 tick P99 和真实渲染，而不要只盯一项编码 microbenchmark。

复现与日志：

```bash
# 诊断采样，不能把带 profiler 的时序当验收结果。
GAME_GROUPS=1 GAME_TICKS=600 GAME_WARMUP=90 GAME_PROFILE=1 \
  node server/node_modules/tsx/dist/cli.mjs scripts/research/network/liveGameRoom.ts \
  logs/network-research/round3-profile.json
node scripts/research/network/profileSummary.mjs logs/network-research/round3-profile-summary.json \
  logs/network-research/round3-profile.json.g1.{baseline,delta}.cpuprofile
# 最终组合，无 profiler。
GAME_GROUPS=1 GAME_TICKS=750 GAME_WARMUP=150 GAME_ORDER=delta-first \
  node server/node_modules/tsx/dist/cli.mjs scripts/research/network/liveGameRoom.ts \
  logs/network-research/round3-final-a-reverse.json
GAME_GROUPS=2 GAME_TICKS=750 GAME_WARMUP=150 \
  node server/node_modules/tsx/dist/cli.mjs scripts/research/network/liveGameRoom.ts \
  logs/network-research/round3-final-b.json
```

`GAME_OVERLAY=0 GAME_COMMON=0` 可关掉第三轮 sparse provenance 和 common 直比对（tick-local Map 仍然生效，故不是原版本完全复刻）。历史原型各轮完整 JSON、CPU profile 及 stdout 日志均保留在忽略目录 `logs/network-research/`。

### 7.5 单观察者真实 TCP 受限通道

另取同一 180 tick 战斗回放，用原先真实 WebSocket/Chrome 回放工具，把一个浏览器连接通过独立 user-space TCP proxy 限制为 1,000 kbps 下行速率、每 3 秒暂停 200ms，另外 9 个客户端正常连接。不修改 OS 网络、没有制造实际 IP/TCP 丢包。代理严格转发有序字节；两模式均收齐 180 帧并严格验证最终状态。此回放测浏览器收包年龄，而非实际 GameRoom 的主动跳帧策略/游戏 FPS。

| 受限浏览器指标 | 全量 JSON + zlib | JSON 差量 + zlib |
|---|---:|---:|
| 原协议产生的十人总 wire | 16.264 Mbps | 4.223 Mbps |
| 服务器发送到浏览器接收 P95 | 4,373ms | 120ms |
| 服务器发送到浏览器接收 P99 | 4,436ms | 186ms |
| 浏览器收包间隔 P99 | 262ms | 208ms |
| 代理应用层峰值队列 | 65,536B | 22,395B |

原因非常具体：全量流量约 1.6 Mbps/观察者，超过 1 Mbps 代理能力，可靠有序持续积压；短很多的差量流量约 0.42 Mbps/观察者，能够在暂停后快速追上更新。原版秒级的状态陈旧时间降为百毫秒级，这一控制条件下可观察到明显收益。200ms 断流本身仍无法被任何 TCP 编码取消；因此真实 Wi-Fi 丢包/断流测量仍有必要，也正是不可靠位置通道潜在用途。不能把该超量场景当普通健康局域网数值。

```bash
PLAYWRIGHT_MODULE=/path/to/playwright REPLAY_TICKS=180 THROTTLE_KBPS=1000 \
  THROTTLE_STALL_MS=200 PREPARSED=1 SHARED_DTO=1 \
  node scripts/research/network/liveReplay.mjs logs/network-research/group1.tsv \
  logs/network-research/round3-throttle.json json-zlib,delta-json-zlib
```

### 7.6 下一阶段建议

第三轮通过了两组受控 A/B 的同步发送 P95 目标，整体 tick 和 CPU、线速均改善；受限 TCP 实测也显示差量能显著压低状态陈旧时间。因此我推荐下一阶段 **工程化协议协商与真实游戏客户端的灰度开关**（WS 全量仍为默认/自动回退），独立可靠传输 one-shot 事件，再做实际多人训练与长时 LAN 压测；暂不切换 WebRTC，也不直接合入现有研究 hook。用户若决定上线，应按阶段验收，而不是直接把 benchmark 代码当作正式网络层。

第三轮验证：27 研究专项 + 629 服务端 + 282 客户端（938 项），前后端构建及版本、行数、diff 检查。第三轮新增 local TCP 测试不触碰其他应用或现有正式服。所有研究改动仍在同一独立工作树。

## 8. 第四阶段：正式工程化（v4.0.15 已合入 main）

按用户决定，不维护旧协议兼容，不启用双协议或二进制/WebRTC 传输。采用共享版本化 JSON 差量与现有 WS 独立 deflate；首次进入、重连、重赛、每 60 tick 和主动重同步使用同一新版协议的全量关键帧（非旧协议）。服务端只保留一种正式快照构建和发送路径，研究 hook 仅供受控对照。

- `shared/network/` 为前后端唯一差量协议实现；删除原手工全量 JSON 拼接与记分板字符串缓存。每观看者独立 baseline/epoch，基于经过视野和私有标记过滤的 DTO；只在成功排队后提交。状态与特效/弹体终点分离，事件带 epoch；状态链断裂或跳过状态帧不妨碍可靠事件消费。
- 客户端发现链断立即请求关键帧，服务端验证当前房间/连接并限速；延迟则重试，持续停滞走既有重连。旧版 hello 或未知版本会被拒绝并提示刷新网页。
- 实际客户端、所有旧有观察脚本及服务端测试统一改用共享解码器观察真实收包，不使用人工制造的成功状态。新增协议版本、跳帧不提交、独立事件、限速和重赛 epoch 测试。
- 研究候选测试版本 4.0.13；与先独立发布的 4.0.13 英雄平衡和 4.0.14 默认全屏对齐后，主线协议版本为 4.0.15。

### 8.1 同 DTO 压测

新正式发送路径不开启研究 hook，基线通过研究 hook 直接 JSON.stringify 同一个完整过滤 DTO（**不是第三轮旧版手工共享 JSON 序列化器**，所以不能将此次基线 CPU 数字直接当作 main 的性能）。两组各 750 tick / 10 个独立真实 WebSocket、前 150 tick 预热；15,000 对逐 tick/逐观察者快照（含独立事件）canonical SHA-256 一致。

| 阵容 | 完整 JSON→正式差量 wire Mbps | CPU% | 构建编码发送 P95 ms | 总 tick P95/P99 ms |
|---|---:|---:|---:|---:|
| A，新→完整 | 13.543→3.181 | 20.47→11.77 | 3.874→2.399 | 5.161/6.876→3.848/4.924 |
| B，完整→新 | 13.395→3.157 | 19.17→11.66 | 3.078→2.045 | 4.672/5.795→3.561/5.192 |

新协议线速减少约 76.5%，无快照发送跳过、无客户端 ≥150ms gap。A 有 1 tick 34.367ms（非零超预算），B 为 0。对照第三轮历史 main 优化全量基线，A 同步发送 P95 2.015→2.399ms 有回升，B 2.376→2.045ms 下降；总 tick P95 两组均较历史基线低。此次独立事件发送换取正确性，带宽约较第三轮原型增加 10–14%，仍显著低于原全量。跨试验主机调度、GC 及背景负载不可直接等同，不能宣称这次所有 CPU 指标均赢过原优化 main。

```bash
GAME_PRODUCTION_DELTA=1 GAME_GROUPS=1 GAME_TICKS=750 GAME_WARMUP=150 GAME_ORDER=delta-first \
  node server/node_modules/tsx/dist/cli.mjs scripts/research/network/liveGameRoom.ts logs/network-research/round4-production-a.json
GAME_PRODUCTION_DELTA=1 GAME_GROUPS=2 GAME_TICKS=750 GAME_WARMUP=150 \
  node server/node_modules/tsx/dist/cli.mjs scripts/research/network/liveGameRoom.ts logs/network-research/round4-production-b.json
```

### 8.2 真实 PRD 浏览器验收

独立 127.0.0.1:5395 正式构建，真实 Chrome WebGL 1280×800 + 9 个独立 WebSocket 玩家，正常大厅创建/配置/准备/开局，十名不同英雄向桥中路移动与交战。实际页面鼠标移动、技能输入、点击小地图取景；最多 10 名英雄进入中央视野，浏览器在战斗区多次施法（34 次输入尝试）。

- 模拟应用层丢弃 tick 5 的状态差量（可靠事件不丢），真实客户端发 resync，tick 8 收到关键帧，恢复请求到关键帧约 34ms。刷新网页玩家 ID、等级和对局保留。
- 9 个协议玩家各收 1,524 帧、26 个关键帧，零断开；浏览器收到 1,074 个特效事件、296 个弹体终点，页面错误 0。
- 稳定前台窗口约 60 FPS（360 帧/6s）；frame P95 17.0–17.6ms，render P95 1.2–3.0ms，render P99 1.4–7.4ms（含冷启动和实际团战试验）。正常窗口收包间隔最大 36.2–105.4ms，注入丢失初始窗口 114.1ms；最大快照处理 2.8ms。最后 300 样本服务端模拟 P95 1.41ms、快照 P95 1.84ms、整次回调 P95 3.12ms/P99 3.91ms、丢弃时间 0。
- 测试记录：`logs/network-research/round4-browser-final/report.json`、中心战斗/重连截图及同目录 PRD 诊断日志。真实浏览器本机回环不是跨设备真实 Wi-Fi 或长时多房间验收；当前未切换线上服务。

```bash
pnpm build
HOST=127.0.0.1 PORT=5395 LOL_WEB_LOG_DIR="$PWD/logs/network-research/round4-prd-final" pnpm start:prd
PLAYWRIGHT_MODULE=/path/to/playwright QA_OUTPUT=logs/network-research/round4-browser-final \
  node scripts/qa/network-protocol.mjs
```

第四阶段研究记录的原始测试数为 632 服务端 + 282 客户端 + 27 研究 = 941 项；这是当时的历史基线，不是当前测试数。正式协议已于 v4.0.15 合入 main；二进制与 WebRTC 原型仅保留作隔离实验，目录内独立依赖和 lockfile 不参与根项目正式构建或部署。真实跨设备局域网及公网长时间多人复验仍需另行执行。
