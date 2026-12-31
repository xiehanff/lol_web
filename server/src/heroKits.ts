import type { ChampionId } from './champions.js';
import type { HeroKit } from './heroKit.js';
import { blitzcrankKit } from './blitzcrankSkills.js';
import { luxKit } from './luxSkills.js';
import { asheKit } from './asheSkills.js';
import { annieKit } from './annieSkills.js';
import { xinzhaoKit } from './xinzhaoSkills.js';
import { garenKit } from './garenSkills.js';
import { leesinKit } from './leesinSkills.js';
import { swainKit } from './swainSkills.js';
import { ahriKit } from './ahriSkills.js';
import {lucianKit} from './lucianSkills.js';
import {missfortuneKit} from './missfortuneSkills.js';
import {jinxKit} from './jinxSkills.js';
import {tryndamereKit} from './tryndamereSkills.js';
import {pantheonKit} from './pantheonSkills.js';
import {syndraKit} from './syndraSkills.js';
import {veigarKit} from './veigarSkills.js';
import {akaliKit} from './akaliSkills.js';
import {masteryiKit} from './masteryiSkills.js';
import {maokaiKit} from './maokaiSkills.js';
import {leonaKit} from './leonaSkills.js';
import {morganaKit} from './morganaSkills.js';
import {braumKit} from './braumSkills.js';
import {ezrealKit} from './ezrealSkills.js';
import {jannaKit} from './jannaSkills.js';
import {talonKit} from './talonSkills.js';
import type { PlayerEntity } from './types.js';

export function heroKitFor(id:ChampionId):HeroKit|undefined{
  switch(id){case 'blitzcrank':return blitzcrankKit;case 'lux':return luxKit;case 'ashe':return asheKit;case 'annie':return annieKit;case 'xinzhao':return xinzhaoKit;case 'garen':return garenKit;case 'leesin':return leesinKit;case 'swain':return swainKit;case 'ahri':return ahriKit;case 'lucian':return lucianKit;case 'missfortune':return missfortuneKit;case 'jinx':return jinxKit;case 'tryndamere':return tryndamereKit;case 'pantheon':return pantheonKit;case 'syndra':return syndraKit;case 'veigar':return veigarKit;case 'akali':return akaliKit;case 'masteryi':return masteryiKit;case 'maokai':return maokaiKit;case 'leona':return leonaKit;case 'morgana':return morganaKit;case 'braum':return braumKit;case 'talon':return talonKit;case 'janna':return jannaKit;case 'ezreal':return ezrealKit;default:return undefined;}
}
export function isUntargetable(p:PlayerEntity):boolean{return p.alive&&heroKitFor(p.championId)?.untargetable?.(p)===true;}
export function resetHeroState(p:PlayerEntity):void{
  p.heroState={};p.heroMarks=new Map();p.heroTarget=undefined;
  heroKitFor(p.championId)?.reset?.(p);
}
