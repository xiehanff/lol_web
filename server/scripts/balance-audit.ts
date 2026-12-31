import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const root=process.argv[2]??fileURLToPath(new URL('../..',import.meta.url));
const load=(path:string)=>import(pathToFileURL(resolve(root,'server/src',path)).href);
const {GameRoom}=await load('gameRoom.ts'),{CHAMPIONS,growthOf,GROWTH_CAPS}=await load('champions.ts'),{computeStats}=await load('combat.ts');
const table=[];
for(const id of Object.keys(CHAMPIONS)){
  const room=new GameRoom(),key=room.handleConnect({readyState:1,send(){}} as any);
  room.handleMessage(key,JSON.stringify({type:'join',username:id,championId:id,team:'blue'}));
  const p=room.players.get(key)!;
  const get=(level:number,points=0,farm=0,deaths=0,assists=0,turretKills=0,turretAssists=0)=>{
    p.level=level;p.kills=points;p.cs=farm;p.cannonCs=0;p.deaths=deaths;p.assists=assists;p.turretKills=turretKills;p.turretAssists=turretAssists;
    p.ranks=level===3?{Q:1,W:1,E:1,R:0}:level===6?{Q:3,W:1,E:1,R:1}:level===11?{Q:5,W:3,E:1,R:2}:level===16?{Q:5,W:5,E:3,R:3}:{Q:5,W:5,E:5,R:3};
    computeStats(p,room);const s={...p.stats};
    return {...s,aaDps:s.ad*s.as*(1+s.critChancePct*(GROWTH_CAPS.critDamageMultiplier-1)),physicalEhp:s.maxHp*(1+s.armor/100),magicEhp:s.maxHp*(1+s.mr/100)};
  };
  table.push({id,levelNumbers:[3,6,11,16,18],levels:[3,6,11,16,18].map(l=>get(l)),late:get(18,10,100),behind:get(18,1,60,9,2),ahead:get(18,9,120,1,5,2,1),perKill:growthOf(id).perKill});
}
console.log(JSON.stringify(table));
