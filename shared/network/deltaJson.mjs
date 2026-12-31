// Serialization of already computed shared patches. The wire
// remains ordinary JSON; cache lives for one broadcast tick only.
export class DeltaJsonCache{
  rowJson=new Map();
  collectionJson=new Map();
  rowHits=0;
  collectionHits=0;
  row(update){
    const saved=this.rowJson.get(update);
    if(saved!==undefined){this.rowHits++;return saved;}
    const json=JSON.stringify(update);this.rowJson.set(update,json);return json;
  }
  collection(delta){
    const saved=this.collectionJson.get(delta);
    if(saved!==undefined){this.collectionHits++;return saved;}
    const [insert,update,remove,order]=delta;
    const json='['+JSON.stringify(insert)+',['+update.map(row=>this.row(row)).join(',')+'],'+JSON.stringify(remove)+','+JSON.stringify(order)+']';
    this.collectionJson.set(delta,json);
    return json;
  }
}
export function serializeDeltaJson(packet,cache){
  if(!cache||packet[0]!=='D')return JSON.stringify(packet);
  const [,epoch,tick,base,[patch,collections]]=packet;
  const entries=[];
  for(const key of Object.keys(collections))entries.push(JSON.stringify(key)+':'+cache.collection(collections[key]));
  return '["D",'+epoch+','+tick+','+base+',['+JSON.stringify(patch)+',{'+entries.join(',')+'}]]';
}
