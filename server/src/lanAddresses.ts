import os from 'node:os';

type Interfaces=ReturnType<typeof os.networkInterfaces>;

// Exclude known virtual/tunnel adapters, loopback, link-local and synthetic
// benchmark/Fake-IP addresses. This is local discovery, not a public-IP lookup.
export function getLanIps(interfaces?:Interfaces):string[]{
  let nets:Interfaces;
  try{nets=interfaces??os.networkInterfaces();}catch{return [];}
  const result=new Set<string>();
  for(const [name,addresses] of Object.entries(nets)){
    if(/^(?:lo\d*$|utun|tun\d|tap\d|wg\d|docker|veth|vmnet|virbr)|(?:vpn|wintun|wireguard|tailscale|zerotier|clash|virtualbox|vmware|hyper-v|vethernet)/i.test(name))continue;
    for(const info of addresses??[]){
      if(info.family!=='IPv4'||info.internal)continue;
      const [a,b]=info.address.split('.').map(Number);
      if(a===0||a===127||a>=224||a===169&&b===254||a===198&&(b===18||b===19))continue;
      result.add(info.address);
    }
  }
  return [...result];
}

export function lanGameUrls(port:number,host:string,ips=getLanIps()):string[]{
  const reachable=host==='0.0.0.0'||host==='::'?ips:ips.filter(ip=>ip===host);
  return reachable.map(ip=>`http://${ip}:${port}`);
}
