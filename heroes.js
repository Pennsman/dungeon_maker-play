'use strict';
/* heroes.js: hero levels, abilities, promotion, names and returning veterans (no DOM). Load order: perks.js, core.js, heroes.js, raid.js.
   core.js waves() delegates here once this file is loaded (Heroes.wave); buildRound() carries escaped heroes into the next round (Heroes.carry + Heroes.mergeVets);
   raid.js reads the per-hero specs (party.hs) and the party's knowledge (party.know) and applies the ability rules in seconds.

   LEVELS 1-6. Stats of a level-L hero = base x (1 + 0.2 x (L-1)) x (1 + 0.05 x returns), base = round base x class weight (HERO_CLASS hpW / atkW).
   The round base is normalised so that the EXPECTED wave of a round has the same hp/atk totals as the old tier-ladder waves (WAVE_K): difficulty
   progression stays where it was; individual waves vary with their level rolls, and veterans come on top.
   Every level after the first gives one ability (levels 2..6 -> up to 5), rolled 50/50 from the general pool and the class family pool, no repeats.
   PROMOTION at level 5 (class base stats of the new class, the +20%/level rule still applies):
     warrior, knight -> champion · thief, rogue -> assassin · mage, wizard -> archmage · scout, archer -> ranger · priest -> paladin · cleric -> archon · berserker: none
   VETERANS: every hero that escapes (or is still inside at the time limit) of a WON raid comes back next round: same name and class line, level +1 (max 6, promotes at 5),
     one new ability per level gained, +5% base stats per return (cumulative), and the KNOWLEDGE of its party (cells: rooms explored, traps that hit them, rooms with loot),
     shared with the whole party it joins. Dead heroes are gone for good. A veteran replaces a fresh hero of the same family in the wave (any party), else joins the first party. */
var Heroes=(function(){
 const MAX_LVL=6,PROMO_LVL=5,LVL_STEP=.2,VET_STEP=.05;
 const FAMILY={warrior:'warrior',knight:'warrior',champion:'warrior',berserker:'warrior',thief:'thief',rogue:'thief',assassin:'thief',mage:'mage',wizard:'mage',archmage:'mage',
  scout:'archer',archer:'archer',ranger:'archer',priest:'healer',cleric:'healer',paladin:'healer',archon:'healer'};
 const PROMOTE={warrior:'champion',knight:'champion',thief:'assassin',rogue:'assassin',mage:'archmage',wizard:'archmage',scout:'ranger',archer:'ranger',priest:'paladin',cleric:'archon'};
 /* abilities: fam 'any' = general pool. Rules (raid.js, all in seconds, no extra randomness): see each desc */
 const AB={
  wind:{fam:'any',name:'Second Wind',desc:'once per raid, at 30% HP, recovers 40% of max HP'},
  trapsense:{fam:'any',name:'Trap Sense',desc:'half damage from traps, arrow slits, the boulder and thorns'},
  keen:{fam:'any',name:'Keen Eyes',desc:'spots monsters in the next room even without line of sight; the squad learns what waits next door'},
  sprint:{fam:'any',name:'Fleet-footed',desc:'walks and runs 25% faster'},
  hoard:{fam:'any',name:'Loot Hoarder',desc:'loots 50% faster'},
  iron:{fam:'any',name:'Iron Skin',desc:'every monster blow does 1 less damage (never below 0.5)'},
  fury:{fam:'any',name:'Battle Fury',desc:'+15% attack'},
  shield:{fam:'warrior',name:'Shield Wall',desc:'takes 20% less damage from monster blows'},
  taunt:{fam:'warrior',name:'Taunt',desc:'starting a fight, pulls up to 2 monsters within 2 tiles off its friends (every 6 s)'},
  rally:{fam:'warrior',name:'Rally Cry',desc:'first fight of the raid: squadmates in the room hit 25% harder for 10 s'},
  backstab:{fam:'thief',name:'Backstab',desc:'the first blow against each monster does triple damage'},
  shadow:{fam:'thief',name:'Shadowstep',desc:'monsters go for someone else when they can'},
  picks:{fam:'thief',name:'Master Lockpick',desc:'picks prison cells twice as fast and opens Arcane Locks like a mage'},
  fingers:{fam:'thief',name:'Light Fingers',desc:'keeps stealing at full speed while fighting'},
  ward:{fam:'mage',name:'Arcane Ward',desc:'starts with a shield that absorbs 25% of max HP'},
  surge:{fam:'mage',name:'Mana Surge',desc:'every 3rd spell does double damage'},
  spark:{fam:'mage',name:'Chain Spark',desc:'spells also hit a second monster within 1 tile for half damage'},
  long:{fam:'archer',name:'Long Shot',desc:'+1.5 tiles of range'},
  quick:{fam:'archer',name:'Quick Draw',desc:'shoots 33% more often'},
  pin:{fam:'archer',name:'Pinning Shot',desc:'a hit slows the monster to 60% speed for 2 s'},
  mend:{fam:'healer',name:'Mending',desc:'heals 50% more'},
  undead:{fam:'healer',name:'Turn Undead',desc:'double damage against skeletons, liches and risen heroes'},
  rites:{fam:'healer',name:'Last Rites',desc:'once per raid, saves a squadmate in the same room from death (back at 30% HP)'}};
 const NAMES=[['Aldric','m'],['Brenna','f'],['Cedric','m'],['Dagny','f'],['Edmund','m'],['Freya','f'],['Gareth','m'],['Hilda','f'],['Ivo','m'],['Jorunn','f'],['Kasimir','m'],['Liesel','f'],
  ['Merek','m'],['Nessa','f'],['Osric','m'],['Petra','f'],['Quentin','m'],['Rowena','f'],['Sigurd','m'],['Tamsin','f'],['Ulric','m'],['Vala','f'],['Wulfric','m'],['Ysolde','f'],
  ['Alaric','m'],['Bryony','f'],['Corwin','m'],['Delphine','f'],['Emeric','m'],['Fenna','f'],['Godwin','m'],['Halla','f'],['Ingram','m'],['Isolde','f'],['Jasper','m'],['Kestrel','f'],
  ['Leoric','m'],['Maren','f'],['Nils','m'],['Odile','f'],['Percival','m'],['Ragna','f'],['Roland','m'],['Signe','f'],['Tobias','m'],['Ursula','f'],['Viggo','m'],['Wren','f'],
  ['Anselm','m'],['Brigid','f'],['Darrow','m'],['Elsbeth','f'],['Falk','m'],['Gisela','f'],['Hamon','m'],['Ida','f'],['Jarek','m'],['Linnea','f'],['Magnus','m'],['Orla','f']];
 const fam=cls=>FAMILY[cls]||'warrior';
 const mult=(lvl,ret)=>(1+LVL_STEP*((lvl||1)-1))*(1+VET_STEP*(ret||0));
 const promote=(cls,lvl)=>lvl>=PROMO_LVL&&PROMOTE[cls]?PROMOTE[cls]:cls;
 const hsh=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h|0};
 /* one more ability for a hero of class cls that already has `have` */
 const rollAb=(rnd,cls,have)=>{const f=fam(cls),g=Object.keys(AB).filter(k=>AB[k].fam==='any'&&!have.includes(k)),c=Object.keys(AB).filter(k=>AB[k].fam===f&&!have.includes(k));
  const pool=(c.length&&(rnd()<.5||!g.length))?c:g;return pool.length?pool[Math.floor(rnd()*pool.length)]:null};
 /* ---- wave composition: the old party structure (vanguard / cutpurses / zealots), base classes + levels instead of the tier ladder ---- */
 const lvBase=r=>Math.min(MAX_LVL,1+Math.floor((r-1)/2));
 function compose(round,rnd){
  const lv=()=>{const x=rnd();return Math.max(1,Math.min(MAX_LVL,lvBase(round)+(x<.2?-1:x>.75?1:0)))};
  const variant=chain=>round>=4&&CHAINS[chain].length>1&&rnd()<.4?CHAINS[chain][1]:CHAINS[chain][0]; // the second class of a chain (knight, rogue, wizard, archer, cleric) shows up from round 4
  const spec=[];
  if(round===1){const c=rnd()<.5?['scout','thief']:['thief','scout'],l=rnd()<.5?[1,2]:[2,1];spec.push({name:'scouting party',slots:c.map((k,i)=>({cls:k,lvl:l[i]}))})}
  else if(round===2)spec.push({name:'raiding party',slots:['warrior','thief','priest'].map(k=>({cls:k,lvl:lv()}))});
  else{
   const A=[variant('warrior'),variant('healer')];if(round>=4)A.push(round>=4&&rnd()<.5?'wizard':'mage');if(round>=5)A.unshift('berserker');
   spec.push({name:'vanguard',slots:A.map(k=>({cls:k,lvl:lv()}))});
   const B=[variant('thief'),variant('archer')];if(round>=7)B.push(variant('thief'));
   spec.push({name:'cutpurses',slots:B.map(k=>({cls:k,lvl:lv()})),split:true,delay:3});
   if(round>=6){const C=['cleric',variant('mage'),variant('warrior')];if(round>=9)C.push(variant('archer'));spec.push({name:'zealots',slots:C.map(k=>({cls:k,lvl:lv()})),delay:6,spread:true})}}
  for(const p of spec)for(const s of p.slots){s.base=s.cls;s.cls=promote(s.cls,s.lvl)}
  return spec}
 /* round base so that the expected wave matches the old totals (WAVE_K): base hp = 40 x pw / E[hpW x mult], atk alike. Memoised per round. */
 const baseC={};
 function base(round){if(baseC[round])return baseC[round];let sh=0,sa=0,n=0;
  for(let k=0;k<64;k++){const rnd=mulberry32((k*7907+round*31+5)|0);for(const p of compose(round,rnd))for(const s of p.slots){const c=HERO_CLASS[s.cls],m=mult(s.lvl,0);sh+=c.hpW*m;sa+=c.atkW*m;n++}}
  const pw=(1+WAVE_K.growth*(round-1))*(round===1?WAVE_K.r1:round===2?WAVE_K.r2:1);
  return baseC[round]={hp:WAVE_K.hp*pw/(sh/n),atk:WAVE_K.atk*pw/(sa/n)}}
 const statOf=(h,round)=>{const b=base(round),c=HERO_CLASS[h.cls],m=mult(h.lvl,h.vet);h.hp=Math.max(1,Math.round(b.hp*c.hpW*m));h.atk=Math.round(b.atk*c.atkW*m*100)/100;return h};
 const sumUp=w=>{for(const p of w.parties){p.heroes=p.hs.map(h=>h.cls);p.hp=p.hs.reduce((a,h)=>a+h.hp,0);p.atk=Math.round(p.hs.reduce((a,h)=>a+h.atk,0)*100)/100}
  w.hp=w.parties.reduce((a,p)=>a+p.hp,0);w.atk=Math.round(w.parties.reduce((a,p)=>a+p.atk,0)*100)/100;w.name=w.parties.length>1?w.parties.length+' hostile parties':w.parties[0].name;return w};
 /* waves(round,seed) for core.js: {name,hp,atk,parties:[{name,hp,atk,heroes:[class ids],hs:[hero specs],know,split,spread,delay}]} */
 function wave(round,seed){
  const rnd=mulberry32(((seed||0)*7919+round*104729+17)|0),spec=compose(round,rnd),used=new Set();
  const parties=spec.map(p=>({name:p.name,split:!!p.split,spread:p.spread!==undefined?p.spread:!!p.split,delay:p.delay||0,know:null,
   hs:p.slots.map(s=>{let i=Math.floor(rnd()*NAMES.length);while(used.has(i))i=(i+1)%NAMES.length;used.add(i);const ab=[];
    for(let l=2;l<=s.lvl;l++){const a=rollAb(rnd,s.cls,ab);if(a)ab.push(a)}
    return statOf({name:NAMES[i][0],g:NAMES[i][1],cls:s.cls,base:s.base,lvl:s.lvl,ab,vet:0,was:null},round)})}));
  return sumUp({parties})}
 /* ---- veterans ---- */
 const shiftCells=(cells,oldN,N,ox,oy)=>(cells||[]).map(i=>{const x=i%oldN+ox,y=((i/oldN)|0)+oy;return x>=0&&y>=0&&x<N&&y<N?y*N+x:-1}).filter(i=>i>=0);
 /* the heroes of a won raid that come back next round, knowledge shifted to the new grid (the map grew around the dungeon by (ox,oy)) */
 function carry(old,ox,oy,N){const r=old&&old.result;if(!r||!r.win||!r.vets)return[];
  return r.vets.map(v=>Object.assign({},v,{ab:v.ab.slice(),know:{rooms:shiftCells(v.know.rooms,old.N,N,ox,oy),traps:shiftCells(v.know.traps,old.N,N,ox,oy),loot:shiftCells(v.know.loot,old.N,N,ox,oy)}}))}
 /* put the returning veterans into a fresh wave: level +1 (promotion at 5), +1 ability per level gained, +5% per return; each replaces a fresh hero of its family */
 function mergeVets(w,vets,round,seed){if(!vets||!vets.length)return w;
  const taken=new Set(vets.map(v=>v.name));
  for(const p of w.parties)for(const h of p.hs)if(taken.has(h.name)){let i=hsh(h.name+round)>>>0;for(let k=0;k<NAMES.length;k++){const n=NAMES[(i+k)%NAMES.length];if(!taken.has(n[0])){h.name=n[0];h.g=n[1];break}}taken.add(h.name)} // a fresh hero never shares a veteran's name
  for(const v of vets){const rnd=mulberry32((hsh(v.name)+Math.imul(round,977)+(seed|0))|0),lvl=Math.min(MAX_LVL,(v.lvl||1)+1),cls=promote(v.cls,lvl),ab=v.ab.slice();
   for(let l=(v.lvl||1)+1;l<=lvl;l++){const a=rollAb(rnd,cls,ab);if(a)ab.push(a)}
   const h=statOf({name:v.name,g:v.g,cls,base:v.base||v.cls,lvl,ab,vet:(v.vet||0)+1,was:{cls:v.cls,lvl:v.lvl},know:v.know},round);
   let slot=null;for(const p of w.parties){const i=p.hs.findIndex(x=>!x.vet&&fam(x.cls)===fam(cls));if(i>=0){slot=[p,i];break}}
   const p=slot?slot[0]:w.parties[0];if(slot)p.hs[slot[1]]=h;else p.hs.push(h);
   const k=p.know||(p.know={rooms:[],traps:[],loot:[]});for(const f of['rooms','traps','loot'])for(const c of v.know[f]||[])if(!k[f].includes(c))k[f].push(c)}
  return sumUp(w)}
 /* ---- text ---- */
 const className=cls=>(HERO_CLASS[cls]||{name:cls}).name;
 const title=h=>h.name+' the '+className(h.cls);
 const abText=id=>AB[id]?AB[id].name+': '+AB[id].desc:id;
 const knows=k=>!k?'':k.traps&&k.traps.length?'your traps':k.loot&&k.loot.length?'where your gold lies':'the way in';
 function announce(h){const he=h.g==='f'?'she':'he',was=h.was||{};
  return title(h)+' is back — now level '+h.lvl+(was.cls&&was.cls!==h.cls?' and promoted from '+className(was.cls):'')+', and '+he+' remembers '+(knows(h.know)||'the way in')+'.'}
 const vetsOf=w=>{const out=[];for(const p of(w&&w.parties)||[])for(const h of p.hs||[])if(h.vet)out.push(h);return out};
 return{AB,FAMILY,PROMOTE,NAMES,MAX_LVL,PROMO_LVL,LVL_STEP,VET_STEP,fam,mult,promote,wave,carry,mergeVets,base,title,className,abText,announce,vetsOf}
})();
if(typeof module!=='undefined')module.exports={Heroes};
