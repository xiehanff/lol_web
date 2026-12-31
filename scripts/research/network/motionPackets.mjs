// Research-only side channel: the sender sees EVERY authoritative per-view
// tick, never merely the sparse reliable snapshot cadence. Visibility and
// discontinuity generations are confirmed over the reliable channel before
// any datagram of that generation may affect presentation.
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const positionOf=p=>[p.x,p.y,p.z,p.facing];

export class MotionSender{
  epoch=-1;
  tick=-1;
  generation=0;
  roster=new Map();

  observe(epoch,snapshot,discontinuities){
    if(!integer(epoch)||!integer(snapshot.tick)||epoch<this.epoch||
        epoch===this.epoch&&snapshot.tick<=this.tick)
      throw Error('non-monotone authority tick/epoch');
    if(!discontinuities||typeof discontinuities!=='object')
      throw Error('authority discontinuity markers required');

    const reset=epoch!==this.epoch;
    const gap=!reset&&snapshot.tick!==this.tick+1;
    if(reset){this.roster.clear();this.generation=0;this.epoch=epoch;}
    this.tick=snapshot.tick;
    const rows=[],visible=new Set();
    let fence=reset||gap;
    for(const p of snapshot.players){
      if(!p.alive)continue;
      const marker=discontinuities instanceof Map?discontinuities.get(p.id):discontinuities[p.id];
      if(!integer(marker))throw Error('missing authority discontinuity marker: '+p.id);
      const position=positionOf(p);
      if(!position.every(Number.isFinite))throw Error('invalid authority motion position');
      visible.add(p.id);
      let record=this.roster.get(p.id);
      if(!record||record.marker!==marker||gap){
        record={marker,generation:++this.generation};
        this.roster.set(p.id,record);
        fence=true;
      }
      rows.push([p.id,record.generation,...position]);
    }
    for(const id of this.roster.keys()){
      if(!visible.has(id)){this.roster.delete(id);fence=true;}
    }
    // A fence sends an immediate reliable full motion roster attached to the
    // authority snapshot. The same shape on UDP is deliberately insufficient
    // to establish the roster or acknowledge a new generation.
    return {packet:[epoch,snapshot.tick,rows],fence};
  }
}

function envelope(packet){
  if(!Array.isArray(packet)||packet.length!==3)return false;
  const [epoch,tick,rows]=packet;
  return integer(epoch)&&integer(tick)&&Array.isArray(rows);
}
function validRow(row){
  return Array.isArray(row)&&row.length===6&&typeof row[0]==='string'&&
    integer(row[1])&&row[1]>0&&row.slice(2).every(Number.isFinite);
}

export class MotionReceiver{
  epoch=-1;
  authorityTick=-1;
  rows=new Map();
  lastGeneration=new Map();

  applyAuthority(packet){
    if(!envelope(packet))return false;
    const [epoch,tick,rows]=packet;
    if(epoch<this.epoch||epoch===this.epoch&&tick<=this.authorityTick)return false;
    const visible=new Set();
    // Reject a corrupt full reliable roster rather than treating malformed
    // rows as despawn. Domain validation of the enclosing snapshot is separate.
    for(const row of rows){
      if(!validRow(row)||visible.has(row[0]))return false;
      if(epoch===this.epoch){
        const previous=this.lastGeneration.get(row[0]);
        if(previous!==undefined&&(row[1]<previous||row[1]===previous&&!this.rows.has(row[0])))return false;
      }
      visible.add(row[0]);
    }
    if(epoch!==this.epoch){this.rows.clear();this.lastGeneration.clear();this.epoch=epoch;}
    this.authorityTick=tick;
    for(const [id,generation,...position] of rows){
      const prev=this.rows.get(id);
      this.lastGeneration.set(id,generation);
      if(!prev||generation!==prev.generation){
        // Rebase every generation boundary. A valid sender cannot have
        // transmitted old-generation positions at or beyond this tick.
        this.rows.set(id,{generation,tick,floor:tick,position});
      }else if(tick>=prev.tick){
        this.rows.set(id,{...prev,tick,position});
      }
    }
    for(const id of this.rows.keys())if(!visible.has(id))this.rows.delete(id);
    return true;
  }

  receive(packet){
    if(!envelope(packet))return 0;
    const [epoch,tick,rows]=packet;
    if(epoch!==this.epoch||tick<=this.authorityTick)return 0;
    let changed=0;
    for(const row of rows){
      if(!validRow(row))continue;
      const [id,generation,...position]=row;
      const prev=this.rows.get(id);
      // Never establish visibility or a discontinuity generation from UDP,
      // even if the datagram arrived earlier than the reliable fence.
      if(!prev||generation!==prev.generation||tick<=prev.tick||tick<prev.floor)continue;
      this.rows.set(id,{...prev,tick,position});changed++;
    }
    return changed;
  }
}
