import {decodeObservedFrame} from './snapshotWire.mjs';
// Actual battle browser QA. Uses ordinary art-lab training and real mouse/key
// input; the trace is recorded inside Phaser's image renderer in a frozen copy.
import {createRequire} from 'node:module';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE??'playwright');
const root=process.env.QA_URL??'http://127.0.0.1:5294';
assert.match(root,/^http:\/\/127\.0\.0\.1:\d+$/);
const mode=process.env.QA_RENDERER??'webgl',out=process.env.QA_OUTPUT??'logs/pixel-vfx/'+mode;
const cases={
 vayne:['q','smoke_bomb'],malphite:['e','ground_crack'],vi:['q','gear_burst'],
 blitzcrank:['r','lightning_strike'],lux:['e','ember_burst'],ashe:['r','ice_shatter'],
 annie:['q','fireball'],xinzhao:['w','quick_cut'],garen:['w','block_spark'],
 leesin:['e','combo_burst'],swain:['w','nightmare_eye'],ahri:['q','orb'],
 lucian:['w','light_hit'],missfortune:['e','ember_burst'],jinx:['e','gear_burst'],
 tryndamere:['q','heal'],pantheon:['q','light_hit'],syndra:['q','dark_spikes'],
 veigar:['q','plasma_shot'],akali:['w','smoke_bomb'],masteryi:['q','quick_cut'],
 maokai:['q','leaf_gust'],leona:['w','ember_burst'],morgana:['q','shadow_bolt'],
 braum:['r','cold_mist'],
};
const atlas=JSON.parse(await readFile(new URL('../../client/src/fx/pixelEffectAtlas.json',import.meta.url),'utf8'));
const flight=new Set(['fireball','orb','plasma_shot','shadow_bolt']);
const selected=process.env.QA_HERO?.split(',')??Object.keys(cases);
const reports=[];await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
try{
 for(const hero of selected){
  const [defaultSkill,effect]=cases[hero],skill=process.env.QA_SKILL??defaultSkill,page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:mode==='webgl'?2:1});
  const errors=[],events=[],casts=[];let latest;
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('websocket',ws=>{
   ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='cast'||m.type==='cast_release')casts.push(m);}catch{}});
   ws.on('framereceived',f=>{try{const m=decodeObservedFrame(ws,f.payload);if(m.type==='snapshot')latest=m;if(m.effects)events.push(...m.effects);}catch{}});
  });
  const me=()=>latest?.players.find(p=>p.championId===hero&&!p.trainingDummy);
  async function until(p,label){for(let j=0;j<250;j++){if(await p())return;await page.waitForTimeout(20);}throw Error(label);}
  try{
   await page.addInitScript(()=>{window.__pixelTrace=[];});
   await page.goto(root+'/?artLab='+hero+'&renderer='+mode);
   await until(()=>me()?.level===18&&latest?.training?.dummies===3,'training ready');
   await until(async()=>!!await page.evaluate(()=>window.__pixelView),'camera');
   const actual=await page.locator('#game-canvas').evaluate(c=>c.getContext('webgl2')||c.getContext('webgl')?'webgl':'canvas');
   assert.equal(actual,mode);
   const angles=process.env.QA_DIRECTIONS==='8'&&flight.has(effect)?Array.from({length:8},(_,i)=>i*Math.PI/4):[0];
   if(angles.length>1){
    await page.locator('#dev-toggle').click();await page.locator('#dev-clear').click();await page.locator('#dev-toggle').click();
    await until(()=>latest.training.dummies===0,'dummy clear');
   }
   for(const [i,angle] of angles.entries()){
    if(angles.length>1&&hero==='annie'){
      // Targeted homing spell needs a real target in each direction.
      const p=me(),v=await page.evaluate(()=>window.__pixelView);
      await page.locator('#dev-toggle').click();await page.locator('#dev-place').click();
      await page.mouse.click((p.x+Math.cos(angle)*160-v.originX)*v.zoom,(p.y+Math.sin(angle)*160-v.originY)*v.zoom);
      await page.locator('#dev-toggle').click();await until(()=>latest.training.dummies===i+1,'dummy placement');
    }
    await page.evaluate(()=>window.__pixelTrace.length=0);
    const p=me(),v=await page.evaluate(()=>window.__pixelView),distance=angles.length>1?(hero==='annie'?160:210):105;
    const px=(p.x+Math.cos(angle)*distance-v.originX)*v.zoom;
    const py=(p.y+Math.sin(angle)*distance-v.originY-40)*v.zoom;
    await page.mouse.move(px,py);
    const n=casts.length,start=events.length;
    if(hero==='vi'){await page.keyboard.down('q');await page.waitForTimeout(650);await page.keyboard.up('q');}
    else await page.keyboard.press(skill);
    if(hero==='lux'){await page.waitForTimeout(350);await page.keyboard.press('e');}
    await until(()=>casts.length>n,'no real cast packet');
    await until(()=>page.evaluate(name=>window.__pixelTrace.some(t=>t.cue?.effect===name),effect),'no actual native '+effect);
    await page.screenshot({path:out+'/'+hero+'-'+i+'.png'});
    const meta=atlas.effects[effect],durationMs=1000*meta.rows[0].length/meta.fps;
    // Capture the middle of each finite sprite animation as well as its first
    // appearance. Frame progression is read from actual native draw calls.
    if(!flight.has(effect)){
      await page.waitForTimeout(durationMs*.30);
      await page.screenshot({path:out+'/'+hero+'-'+i+'-mid.png'});
    }
    await page.waitForTimeout(flight.has(effect)?900:durationMs+100);
    const trace=(await page.evaluate(()=>window.__pixelTrace)).filter(t=>t.cue?.effect===effect);
    assert.ok(trace.length>0);
    assert.ok(trace.every(t=>t.method===(mode==='webgl'?'renderWebGL':'renderCanvas')&&t.x===t.cue.x&&t.y===t.cue.y&&t.displayWidth>0&&t.displayHeight>0),'rendered incorrect anchor');
    for(const t of trace){
      const [,r,f]=t.frame.split('/'),ref=meta.rows[Number(r)][Number(f)];
      assert.ok(ref&&Math.abs(t.originX-ref[1])<1e-6&&Math.abs(t.originY-ref[2])<1e-6,'actual native pivot changed');
      if(flight.has(effect)){
        assert.ok(t.projectile&&Math.hypot(t.x-t.projectile.x,t.y-t.projectile.y)<.001,'not on actual displayed projectile');
        const a=Math.PI/2-Number(r)*Math.PI/4,dir=Math.atan2(Math.sin(a)*Math.sin(40*Math.PI/180),Math.cos(a));
        const velocity=Math.atan2(t.projectile.vy,t.projectile.vx);
        assert.ok(Math.abs(Math.atan2(Math.sin(velocity-dir-t.rotation),Math.cos(velocity-dir-t.rotation)))<.001,'native direction differs from actual velocity');
      }
    }
    if(!flight.has(effect)){
      const unique=new Set(trace.map(t=>t.frame)).size;
      assert.ok(unique>=Math.ceil(meta.rows[0].filter(Boolean).length*.7),'incomplete actual one-shot animation');
    }
    assert.deepEqual(errors,[]);
    const frames=new Set(trace.map(t=>t.frame));
    const row={hero,skill,mode,angle,effect,frames:frames.size,draws:trace.length,renderedRows:[...new Set(trace.map(t=>t.frame.split('/')[1]))],cast:casts[n],events:events.slice(start).map(e=>e.visual??e.kind),errors};
    reports.push({...row,pass:true});await writeFile(out+'/'+hero+'-'+i+'.json',JSON.stringify({row,trace}));
    console.log('PASS',hero,skill,i,effect,frames.size,trace.length);
    if(angles.length>1)await page.waitForTimeout(300);
   }
  }catch(e){
   const row={hero,skill,mode,effect,pass:false,error:String(e),errors,events:events.map(e=>e.visual??e.kind),casts};
   reports.push(row);console.error('FAIL',JSON.stringify(row));await page.screenshot({path:out+'/'+hero+'-failed.png'}).catch(()=>{});
  }finally{await page.close();await writeFile(out+'/report.json',JSON.stringify(reports,null,2));}
 }
}finally{await browser.close();}
if(reports.some(r=>!r.pass))process.exitCode=1;
