/** Distinct original effect motif and identity colors for each hero's abilities.
 * Custom player theme color remains available as an accent, not as hero identity. */
export type FxMotif='bolt'|'stone'|'spark'|'gear'|'star'|'ice'|'flame'|'spear'|'slash'|'chi'|'feather'|'orb'|'bullet'|'petal'|'rocket'|'rage'|'shield'|'dark'|'rune'|'kunai'|'jade'|'leaf'|'sun'|'chain';
export interface FxTheme{core:string;edge:string;motif:FxMotif}
const themes:Record<string,FxTheme>={
  vayne:{core:'#b6cce7',edge:'#f2f7ff',motif:'bolt'},
  malphite:{core:'#9ca1a2',edge:'#f4d8a3',motif:'stone'},
  vi:{core:'#ec8b5e',edge:'#ffe5ad',motif:'spark'},
  blitzcrank:{core:'#dba44d',edge:'#fff1bd',motif:'gear'},
  lux:{core:'#f4d082',edge:'#fff6d5',motif:'star'},
  ashe:{core:'#7fcefc',edge:'#e2f8ff',motif:'ice'},
  annie:{core:'#e46b37',edge:'#fff0a4',motif:'flame'},
  xinzhao:{core:'#d8b677',edge:'#fff0bb',motif:'spear'},
  garen:{core:'#84b3e3',edge:'#fff1bd',motif:'slash'},
  leesin:{core:'#8ce0ba',edge:'#e7fff0',motif:'chi'},
  swain:{core:'#b7486b',edge:'#ffb4c2',motif:'feather'},
  ahri:{core:'#78d8fa',edge:'#ffd0e7',motif:'orb'},
  lucian:{core:'#36cbd0',edge:'#d8ffff',motif:'bullet'},
  missfortune:{core:'#e68b72',edge:'#ffdeae',motif:'petal'},
  jinx:{core:'#bf58ee',edge:'#ffd3fc',motif:'rocket'},
  tryndamere:{core:'#e05c48',edge:'#ffcf9e',motif:'rage'},
  pantheon:{core:'#d9a55c',edge:'#fff2c0',motif:'shield'},
  syndra:{core:'#9354d6',edge:'#e4bcff',motif:'dark'},
  veigar:{core:'#9163d9',edge:'#f6d0ff',motif:'rune'},
  ezreal:{core:'#e9bc60',edge:'#d5fbff',motif:'bolt'},
  janna:{core:'#70ded6',edge:'#ebfffb',motif:'feather'},
  talon:{core:'#91afce',edge:'#e3f7ff',motif:'slash'},
  akali:{core:'#66cdb4',edge:'#d9fff0',motif:'kunai'},
  masteryi:{core:'#79d2b0',edge:'#e6ffe9',motif:'jade'},
  maokai:{core:'#91bb69',edge:'#e0f0a9',motif:'leaf'},
  leona:{core:'#f1c15f',edge:'#fff9c1',motif:'sun'},
  braum:{core:'#8ddbf5',edge:'#e8fcff',motif:'ice'},
  morgana:{core:'#9b5ac9',edge:'#e4b4ff',motif:'chain'},
};
export function fxTheme(visual:string|undefined,color='#d7e8ff'):FxTheme{
  const prefix=visual?.split('_')[0]??'';
  return themes[prefix]??(prefix==='blitz'?themes.blitzcrank:undefined)??{core:color,edge:'#fff2cf',motif:'spark'};
}
export function knownFxHero(visual:string|undefined):boolean{
  const p=visual?.split('_')[0]??'';return p==='blitz'||Object.hasOwn(themes,p);
}
