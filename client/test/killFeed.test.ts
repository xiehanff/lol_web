import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderKillFeed} from '../src/killFeed.ts';
import type {KillFeedEvent} from '../src/protocol.ts';
test('multikill feed renders killer, victim and all assistant names and banner expires',()=>{
 const event:KillFeedEvent={type:'kill_feed',killerName:'<Killer>',killerChamp:'狐狸',killerTeam:'blue',killerColor:'#000',victimName:'Victim',victimChamp:'蔚',victimTeam:'red',victimColor:'#000',assistants:[{name:'Assist',champion:'盖伦',team:'blue',color:'#000'}],multiKill:5,time:20};
 const html=renderKillFeed([{...event,expireAt:6500}],100);
 for(const s of ['&lt;Killer&gt;','Victim','助攻','Assist','五杀','multi-kill-banner'])assert.ok(html.includes(s));
 assert.ok(!renderKillFeed([{...event,expireAt:6500}],4000).includes('multi-kill-banner'));
});
