import {test} from 'node:test';
import assert from 'node:assert/strict';
import type os from 'node:os';
import {getLanIps,lanGameUrls} from '../src/lanAddresses.js';
const v4=(address:string,internal=false):os.NetworkInterfaceInfo=>({address,internal,family:'IPv4',netmask:'255.255.255.0',mac:'00:00:00:00:00:00',cidr:address+'/24'});
test('LAN links use real adapter candidates, not VPN Fake-IP or loopback',()=>{
 const ips=getLanIps({
  en0:[v4('192.168.0.188')],lo0:[v4('127.0.0.1',true)],utun3:[v4('10.0.0.2')],
  other:[v4('198.18.0.1'),v4('169.254.10.20')],Ethernet:[v4('192.168.28.154')],
  'vEthernet (Default Switch)':[v4('172.17.0.1')],
 });
 assert.deepEqual(ips,['192.168.0.188','192.168.28.154']);
 assert.deepEqual(lanGameUrls(3001,'0.0.0.0',ips),['http://192.168.0.188:3001','http://192.168.28.154:3001']);
 assert.deepEqual(lanGameUrls(3001,'127.0.0.1',ips),[]);
 assert.deepEqual(lanGameUrls(3001,'192.168.0.188',ips),['http://192.168.0.188:3001']);
});
