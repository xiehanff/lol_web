import os from 'node:os';
import {monitorEventLoopDelay,performance,PerformanceObserver} from 'node:perf_hooks';
import type {DiagnosticSink} from './diagnosticLog.js';
import type {LobbyCoordinator} from './lobbyCoordinator.js';
import {takeSocketMetrics} from './socketDelivery.js';
import {WebSocket} from 'ws';

const n=(v:number)=>Number.isFinite(v)?Number(v.toFixed(2)):0;
const mb=(v:number)=>n(v/1024/1024);
function systemCpu(){
  return os.cpus().reduce((a,c)=>{const t=c.times;return {idle:a.idle+t.idle,total:a.total+t.idle+t.user+t.nice+t.sys+t.irq};},{idle:0,total:0});
}
export class ServerDiagnostics {
  private timer?:ReturnType<typeof setInterval>;
  private delay=monitorEventLoopDelay({resolution:10});
  private gc?:PerformanceObserver;
  private gcCount=0;private gcMs=0;private gcMaxMs=0;
  private prevTime=performance.now();
  private prevCpu=process.cpuUsage();
  private prevElu=performance.eventLoopUtilization();
  private prevSystemCpu=systemCpu();
  private previousRooms=new Map<string,{tick:number;droppedMs:number;game:object}>();
  private sampleSeq=0;
  constructor(private readonly lobby:LobbyCoordinator,private readonly log:DiagnosticSink,private readonly intervalMs=5000){}
  start():void{
    if(this.timer)return;
    this.prevTime=performance.now();this.prevCpu=process.cpuUsage();this.prevElu=performance.eventLoopUtilization();this.prevSystemCpu=systemCpu();
    this.delay.enable();
    this.gc=new PerformanceObserver(list=>{
      for(const entry of list.getEntries()){this.gcCount++;this.gcMs+=entry.duration;this.gcMaxMs=Math.max(this.gcMaxMs,entry.duration);}
    });
    this.gc.observe({entryTypes:['gc']});
    this.timer=setInterval(()=>this.sample(),this.intervalMs);this.timer.unref();
  }
  sample():void{
    const sampleId=++this.sampleSeq;
    const now=performance.now(),elapsed=Math.max(1,now-this.prevTime);
    const usage=process.cpuUsage(),cpu={user:usage.user-this.prevCpu.user,system:usage.system-this.prevCpu.system};
    const elu=performance.eventLoopUtilization(),deltaElu=performance.eventLoopUtilization(elu,this.prevElu);
    const sys=systemCpu(),sysTotal=sys.total-this.prevSystemCpu.total,sysIdle=sys.idle-this.prevSystemCpu.idle;
    const memory=process.memoryUsage();const maxDelay=this.delay.max/1e6;
    this.log('host_perf',{
      windowMs:n(elapsed),timerLateMs:n(Math.max(0,elapsed-this.intervalMs)),cpuCorePct:n((cpu.user+cpu.system)/elapsed/10),
      hostCpuPct:sysTotal>0?n(100*(1-sysIdle/sysTotal)):null,
      eventLoopUtilPct:n(deltaElu.utilization*100),loopP95Ms:n(this.delay.percentile(95)/1e6),
      loopP99Ms:n(this.delay.percentile(99)/1e6),loopMaxMs:n(maxDelay),
      rssMiB:mb(memory.rss),heapUsedMiB:mb(memory.heapUsed),hostFreeMiB:mb(os.freemem()),
      gcCount:this.gcCount,gcMs:n(this.gcMs),gcMaxMs:n(this.gcMaxMs),rooms:this.lobby.roomCount,players:this.lobby.playerCount,
    },maxDelay>=50||elapsed>this.intervalMs+100?'warn':'info');
    this.delay.reset();this.gcCount=this.gcMs=this.gcMaxMs=0;
    this.prevTime=now;this.prevCpu=usage;this.prevElu=elu;this.prevSystemCpu=sys;
    const next=new Map<string,{tick:number;droppedMs:number;game:object}>();
    for(const room of this.lobby.rooms.values()){
      const game=room.game;if(!game)continue;
      const metrics=game.takeNetworkWindow(),prev=this.previousRooms.get(room.id);
      const same=prev?.game===game&&game.tick>=(prev?.tick??0);
      const tickHz=same?n((game.tick-prev!.tick)*1000/elapsed):null;
      const droppedMs=same?Math.max(0,metrics.droppedMs-prev!.droppedMs):metrics.droppedMs;
      next.set(room.id,{tick:game.tick,droppedMs:metrics.droppedMs,game});
      this.log('room_perf',{roomId:room.id,tick:game.tick,gameTime:n(game.time),tickHz,droppedMs,
        simulation:metrics.simulation,snapshot:metrics.snapshot,callback:metrics.callback,scheduler:metrics.scheduler,
        players:[...game.players.values()].filter(p=>p.joined&&!p.trainingDummy).length,minions:game.minions.size,projectiles:game.projectiles.length,
      },droppedMs>0||tickHz!==null&&tickHz<27||metrics.scheduler.maxWakeGapMs>50||metrics.callback.maxMs>33.34?'warn':'info');
      for(const player of game.players.values()){
        if(!player.joined||player.trainingDummy||player.ws.readyState!==WebSocket.OPEN)continue;
        const socket=takeSocketMetrics(player.ws),input=game.inputs.takeMetrics(player.id);
        this.log('peer_perf',{sampleId,roomId:room.id,playerId:player.id,windowMs:n(elapsed),socket,input},
          socket.snapshotSkipped>0||socket.hardDisconnects>0||socket.sendFailures>0||input.maxWaitMs>100?'warn':'info');
      }
    }
    this.previousRooms=next;
  }
  stop():void{
    if(this.timer){clearInterval(this.timer);this.timer=undefined;}
    this.delay.disable();this.gc?.disconnect();this.gc=undefined;
  }
}
