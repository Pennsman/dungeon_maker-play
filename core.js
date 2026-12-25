'use strict';
/* Dungeon Maker rules. No DOM / graphics in here: shared by the browser game and tools/solve.js */
const DIRS=[[0,-1],[1,0],[0,1],[-1,0]]; // N E S W (grid y grows southwards)
const DECOR={bed:{c:2,n:'Bed (+2 comfort)'},table:{c:1,n:'Table (+1 comfort)'},firepit:{w:2,n:'Firepit (+2 warmth)'},rug:{c:1,n:'Rug (+1 comfort)'},barrels:{b:1,n:'Barrels (+1 loot)'},
 chest:{b:2,n:'Treasure chest (+2 loot)'},vase:{b:2,n:'Silver vase on a pedestal (+2 loot)'},artifact:{b:3,a:1,n:'Artifact (+3 loot; minions in this room hit 25% harder)'}};
const FEAT={
 lamp:{c:1,n:'Lantern (+1 comfort)'},
 fire:{w:3,c:1,n:'Fireplace (+3 warmth, +1 comfort)'},
 book:{b:1,c:1,n:'Bookshelf (+1 loot, +1 comfort)'},
 bsecret:{b:1,c:1,n:'Bookshelf hiding a secret door (+1 loot, +1 comfort)'},
 entrance:{n:'Gateway: two spaces wide, at the foot of the stairs where invaders arrive'},
 door:{n:'Door (must meet another door; links two rooms)'},
 secret:{n:'Secret door (minions only, until heroes find it)'},
 window:{n:'Barred window (see and attack through it; nobody can pass)'}};
const SN={c:'comfort',w:'warmth',b:'loot',a:'artifacts'}, SI={c:'🛏️',w:'🔥',b:'💰',a:'🔮'}, SKEYS=['c','w','b','a'];
/* Every enemy kind. Filled by enemies.js from enemydata.js, which is the one place enemy numbers live (edit them on enemies.html). */
const MIN={};
/* Room plans (cards). lair = houses a minion (built by enemies.js from enemydata.js); buff = boosts minions in its room and linked rooms; trap = hurts invaders who pass through. */
const PLANS={
 shrine:{id:'shrine',type:'buff',name:'Dark Altar',icon:'🕯️',w:2,h:2,need:{b:3,c:1},mult:1.5,prop:'a dark altar',desc:'Minions in this room and any room joined to it by a door fight with +50% attack.'},
 spikes:{id:'spikes',type:'trap',name:'Spike Hall',icon:'🪤',w:1,h:2,need:{},site:'hall',perTile:7,dmg:14,prop:'floor spikes',desc:'Needs a hallway: 2 or more tiles in a line with walls on both long sides. The spikes fill it for as far as both walls run unbroken, dealing 7 damage per tile to invaders who cross.'},
 pit:{id:'pit',type:'trap',name:'Flame Pit',icon:'🔥',w:2,h:2,need:{w:4},dmg:30,prop:'a gout of flame',desc:'Invaders crossing this room take 30 damage.'}};

/* Rarity: rarer rooms need more but are stronger. Cards are dealt by weight; each level caps the rarity it can deal. */
const RAR={common:{i:0,w:10,n:'Common',col:'#9aa0b4'},uncommon:{i:1,w:6,n:'Uncommon',col:'#5ac85a'},rare:{i:2,w:3,n:'Rare',col:'#4a90e2'},epic:{i:3,w:1.2,n:'Epic',col:'#b25fe0'},legendary:{i:4,w:.5,n:'Legendary',col:'#ffb23a'}};
/* look = which existing 3D prop set / actor model a room borrows. Lairs: n minions of model k. Buff: mult = attack x, hpm = HP x, scope room|linked|all, regen = HP per round. Trap: dmg on crossing, weaken = invader attack x for the rest of the run. */
const BF=(id,name,icon,w,h,need,rarity,o)=>Object.assign({id,type:'buff',name,icon,w,h,need,rarity,look:'shrine'},o);
const TR=(id,name,icon,w,h,need,rarity,o)=>Object.assign({id,type:'trap',name,icon,w,h,need,rarity,look:'spikes'},o);
const NEWPLANS=[
 {id:'prison_cell',type:'prison',name:'Prison Cell',icon:'⛓️',w:1,h:1,need:{},rarity:'common',lock:16,look:'prison',prop:'a barred cell with a prisoner',desc:'Heroes must free the prisoner, busting the door or picking the lock. The prisoner is worth no loot and flees unharmed.'},
 BF('training_yard','Training Yard','🥊',2,2,{c:2},'common',{mult:1.25,desc:'Minions here and in adjacent rooms fight with +25% attack.'}),
 BF('bunk_room','Bunk Room','🛌',2,2,{c:3},'common',{hpm:1.1,scope:'all',small:true,desc:'All small minions (skeletons, goblins, imps) in the dungeon have +10% HP.'}),
 BF('armory','Armory','🗡️',2,2,{b:2},'uncommon',{mult:1.3,desc:'Minions here and in door-linked rooms fight with +30% attack.'}),
 BF('forge','Forge','⚒️',2,3,{w:3,b:1},'uncommon',{mult:1.35,desc:'Minions here and in door-linked rooms fight with +35% attack.'}),
 BF('infirmary','Infirmary','🩹',2,2,{c:3,b:1},'uncommon',{regen:4,desc:'Minions here and in door-linked rooms heal 4 HP every round of a fight.'}),
 BF('blood_font','Blood Font','🩸',2,3,{w:3,c:3},'rare',{mult:1.6,hpm:1.2,desc:'Linked minions get +60% attack and +20% HP.'}),
 BF('banner_hall','War Banner Hall','🚩',3,2,{b:5,c:2},'rare',{mult:1.4,hpm:1.4,desc:'Linked minions get +40% attack and +40% HP.'}),
 BF('ritual_circle','Ritual Circle','🔯',3,3,{b:7,a:1},'epic',{mult:2,desc:'Minions here and in door-linked rooms deal double damage.'}),
 BF('bone_throne','Bone Throne','🦴',3,3,{b:10,c:4,a:2},'legendary',{mult:2.2,hpm:1.5,scope:'all',desc:'EVERY minion in the dungeon gets +120% attack and +50% HP.'}),
 TR('arrow_slits','Arrow Slits','🏹',3,1,{},'common',{site:'arrows',arrow:8,dmg:24,prop:'three arrow slits',desc:'Needs 3 tiles of plain wall in a row (no doors, shelves, lamps or windows). Each slit shoots 8 damage straight across: the arrow flies until it hits a wall or a hero, and passes through windows.'}),
 TR('boulder','Rolling Boulder','🪨',1,1,{},'uncommon',{site:'deadend',dmg:60,idol:5,prop:'a golden monkey statue on a pedestal',desc:'Needs a dead end: a tile with walls on exactly three sides. It holds a golden monkey (50g). When someone loots it, a boulder rolls straight out of the open side until it hits a wall, dealing 60 damage to every hero and minion it catches.'}),
 TR('poison_vent','Poison Vent','☠️',2,2,{w:2},'uncommon',{dmg:12,weaken:.85,look:'pit',desc:'Invaders take 12 damage and hit 15% weaker for the rest of the run.'}),
 TR('lava_moat','Lava Moat','🌋',3,2,{w:6},'rare',{dmg:42,look:'pit',desc:'Invaders crossing this room take 42 damage.'}),
 TR('lightning_coil','Lightning Coil','⚡',2,2,{b:2,a:1},'rare',{dmg:36,look:'pit',desc:'Invaders crossing this room take 36 damage.'}),
 TR('cursed_idol','Cursed Idol','🗿',2,2,{b:6,a:1},'epic',{dmg:0,weaken:.7,look:'shrine',desc:'Invaders hit 30% weaker for the rest of the run.'}),
 TR('soul_siphon','Soul Siphon','👁️',3,3,{w:4,b:8,a:1},'legendary',{dmg:60,weaken:.9,look:'pit',desc:'Invaders take 60 damage and hit 10% weaker for the rest of the run.'})];
for(const p of NEWPLANS)PLANS[p.id]=p;
for(const id of['shrine','spikes','pit'])PLANS[id].rarity='common';
const POOL=NEWPLANS.map(p=>p.id);
/* Relics: each sits on its own tile on the map (never in the deck or hand). Worth `loot` units of treasure; its power and loot count only while the tile is connected
   to the ENTRANCE through open edges and doors (secret doors do not count). */
const RL=(id,name,icon,power,desc,o)=>Object.assign({id,type:'relic',name,icon,w:1,h:1,need:{},rarity:'legendary',power,loot:10,look:'relic',prop:'a priceless relic on a pedestal',desc:desc+' Worth 100g.'},o);
const RELICS=[
 RL('relic_hourglass','Hourglass of Return','⏳','recycle','The first 3 tiles you discard each round go to the bottom of the deck.'),
 RL('relic_thorns','Thorn Key','🗝️','doortrap','Every door is trapped: invaders take 8 damage each time they pass through one.'),
 RL('relic_chalice','Bone Chalice','🏆','rise','Fallen heroes rise as your skeletons a few seconds after they die.'),
 RL('relic_crown','Crown of the Deep King','👑','crown','All your minions have +25% attack and +25% health.',{mult:1.25,hpm:1.25,scope:'all'})];
for(const p of RELICS)PLANS[p.id]=p;
const RECYCLES=3,DOOR_DMG=8,RISE_TICKS=8,RELIC_FAR=10;
function hasPower(k){return activeRelics().some(r=>PLANS[r.id].power===k)}
/* the relic tile: dealt onto the map each round, far from the entrance (at most RELIC_FAR steps, so a big map keeps it reachable), with 0-2 walls and at least one open side facing into the map.
   The relic stays there (it takes that floor space, not the room's plan slot) and works once the entrance connects to it. Returns {x,y,relic}. */
function placeRelicTile(rnd){
 const N=G.N,have=new Set(G.grid.filter(t=>t&&t.relic).map(t=>t.relic).concat(G.run&&G.run.smashed||[]/* a phylactery the heroes destroyed never comes back */)),left=RELICS.filter(p=>!have.has(p.id));if(!left.length)return null;
 const ei=G.grid.findIndex(t=>t&&t.e.includes('entrance')),ex=ei<0?N>>1:ei%N,ey=ei<0?N-1:(ei/N)|0;
 const inside=(x,y)=>buildable(x,y),free=[];
 for(let i=0;i<N*N;i++){const x=i%N,y=(i/N)|0;if(inside(x,y)&&!G.grid[i]&&DIRS.every(([a,b])=>!inside(x+a,y+b)||!G.grid[(y+b)*N+x+a])&&DIRS.some(([a,b])=>inside(x+a,y+b)))free.push({x,y,d:Math.abs(x-ex)+Math.abs(y-ey)})}
 if(!free.length)return null;
 const near=free.filter(c=>c.d<=RELIC_FAR),cand=near.length?near:free,far=Math.max(...cand.map(c=>c.d)),pool=cand.filter(c=>c.d>=far-1),c=pool[(rnd()*pool.length)|0],relic=left[(rnd()*left.length)|0].id;
 const inner=[0,1,2,3].filter(d=>inside(c.x+DIRS[d][0],c.y+DIRS[d][1])),open=inner[(rnd()*inner.length)|0],rest=[0,1,2,3].filter(d=>d!==open),e=[0,0,0,0];
 for(let k=(rnd()*3)|0;k>0;k--)e[rest.splice((rnd()*rest.length)|0,1)[0]]='w';
 G.grid[c.y*N+c.x]={e,s:[null,null,null,null],relic};
 return{x:c.x,y:c.y,relic}}
const activeRelics=()=>((G.an&&G.an.relics)||[]).filter(r=>r.active);
/* minions a lair plan gives: base p.n, +1 per m.per open room tiles beyond the plan footprint (w*h), at most m.cap extra. roomTiles = open (non-entrance) tiles of the room hosting the lair */
function minionCount(p,roomTiles){const m=MIN[p.k],d=planDims(p),base=p.n||1;if(!roomTiles)return base;
 const per=p.per||m.per||2,cap=p.cap!==undefined?p.cap:(m.cap||0);return base+Math.max(0,Math.min(cap,Math.floor((roomTiles-d.w*d.h)/per)))}
/* the same rule in words, for cards and the review page: '+1 per 2 extra tiles, max 6' */
function growthRule(p){const m=MIN[p.k],d=planDims(p),base=p.n||1,per=p.per||m.per||2,cap=p.cap!==undefined?p.cap:(m.cap||0);return{base,per,cap,max:base+cap,min:d.w*d.h,full:d.w*d.h+per*cap}}
function growthText(p){const g=growthRule(p);return g.cap?`+1 per ${g.per===1?'extra tile':g.per+' extra tiles'}, max ${g.max}`:`always ${g.base}`}
const MINION_HP=.5; // every minion's health, as a share of the number written on its plan
const MINION_BUFF=1.5,buffed=v=>Math.round(v*MINION_BUFF*10)/10; // on top of that: every minion's base health and damage
function lairSpec(p,roomTiles){const m=MIN[p.k];return{k:p.k,n:minionCount(p,roomTiles),hp:buffed(p.hp1||(p.hp?Math.round(p.hp*MINION_HP):m.hp1||Math.round(m.hp*MINION_HP))),atk:buffed(p.atk||m.atk)}} // enemies: hp1 (plan or kind) = one minion's HP as written
/* 'wolves', 'goblin raiders', 'rat': a kind's name for n of them */
const minName=(k,n)=>n>1?MIN[k].many||MIN[k].name+'s':MIN[k].name;
function planName(p){return p.name||MIN[p.k].name+' lair'}
function planIcon(p){return p.icon||MIN[p.k].icon}
function planDims(p){const m=p.w?p:MIN[p.k];return{w:m.w,h:m.h,need:m.need}}
const _=null,NO=[null,null,null,null];
/* LEVELS (round presets 1..8, standalone) is defined in the campaign section at the end of this file. */
let G=null;

/* ---------- helpers ---------- */
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function pick(r,pairs){let tot=0;for(const p of pairs)tot+=p[1];let x=r()*tot;for(const p of pairs){if((x-=p[1])<0)return p[0]}return pairs[0][0]}
function rotEdges(e,r){const o=[0,0,0,0];for(let i=0;i<4;i++)o[(i+r)%4]=e[i];return o}
function rotSlots(s,r){for(let k=0;k<r;k++){const o=[null,null,null,null];for(let i=0;i<4;i++){const sx=i%2,sy=i>>1;o[sx*2+(1-sy)]=s[i]}s=o}return s}
/* edge classes: 0 open | wall-class (plain, lantern, fireplace, bookshelf, entrance) | door | secret. Walls meet back to back; the one exception is a door cut into the back of an unblocked plain wall (see check). */
function edgeClass(f){return f===0?'o':f==='door'?'d':f==='secret'||f==='bsecret'?'s':'w'}
/* Edge meeting rules. a = the NEW tile's edge, b = the placed neighbour's edge; fa/fb = no furniture in the floor spaces beside that edge.
   Returns [a2,b2], the edge values after the tiles meet (the shared edge is the same on both sides), or null if illegal.
   - open meets open; wall meets wall (back to back).
   - a wall against an open edge, or open against a wall: the shared edge becomes a plain wall on the open side (a wall on either side makes a wall on both).
   - door / secret door: may meet its own kind, or be cut into a bare wall or an open edge, only when nothing blocks it:
     no feature on the wall and no furniture in either space beside it. The shared edge becomes the door on both sides.
     An existing door can't be replaced by a wall. */
function resolveEdge(a,b,fa,fb){
 // a window facing an open edge, a plain wall or another window is a window on both sides (behind a lamp/fireplace/bookshelf it stays one-sided: no view; doors cannot be cut into it)
 if((a==='window'&&(b===0||b==='w'||b==='window'))||(b==='window'&&(a===0||a==='w')))return['window','window'];
 // a bookshelf backed onto a secret door becomes a hidden passage: shelf on one side, secret door on the other
 if(a==='book'&&b==='secret')return['bsecret',b];
 if(a==='secret'&&b==='book')return[a,'bsecret'];
 const x=edgeClass(a),y=edgeClass(b),sp=c=>c==='d'||c==='s';
 if(sp(x)){
  if(x===y)return[a,b];
  if(y==='o'||b==='w')return(fa&&fb)?[a,a]:null;
  return null}
 if(sp(y)){return((a===0||a==='w')&&fa&&fb)?[b,b]:null} // an existing door may also be cut through the new tile's bare wall (same rule both ways)
 if(x==='o'&&y==='o')return[0,0];
 if(x==='o')return['w',b];   // open edge meets an existing wall -> plain wall here
 if(y==='o')return[a,'w'];   // wall meets an existing open edge -> the open side becomes a plain wall
 return[a,b];
}
function edgesCompatible(a,b){return!!resolveEdge(a,b,true,true)}
/* Each tile has 2x2 slots: 0=top-left 1=top-right 2=bottom-left 3=bottom-right (never all four filled). */
const KINDS=[['bed',18],['table',14],['firepit',13],['rug',9],['barrels',14],['chest',15],['vase',13],['artifact',5]];
const SLOT_EDGE=[[0,1],[1,3],[2,3],[0,2]];
const SLOT_ADJ=[[1,2],[0,3],[0,3],[1,2]];
function slotsConnected(e,s){
 const open=[];for(let d=0;d<4;d++)if(e[d]===0)open.push(d);
 if(!open.length)return true;
 const q=[SLOT_EDGE[open[0]].find(i=>!s[i])];if(q[0]===undefined)return false;const seen=new Set([q[0]]);
 while(q.length){const i=q.pop();for(const j of SLOT_ADJ[i])if(!s[j]&&!seen.has(j)){seen.add(j);q.push(j)}}
 return open.every(d=>SLOT_EDGE[d].some(i=>seen.has(i)));
}
/* no furniture in the floor spaces beside a wall feature (bookcase, door, lamp...), so they never overlap */
function blocked(e,i){for(let d=0;d<4;d++)if(e[d]&&e[d]!=='w'&&SLOT_EDGE[d].includes(i))return true;return false}
function genSlots(rnd,e){
 const nw=e.filter(f=>f!==0).length;
 const n=pick(rnd,nw===0?[[0,35],[1,35],[2,22],[3,8]]:[[0,50],[1,32],[2,14],[3,4]]);
 for(let attempt=0;attempt<20;attempt++){
  const s=[null,null,null,null];let kind=null;
  for(let k=0;k<n;k++){
   const w=[];for(let i=0;i<4;i++)if(!s[i]&&!blocked(e,i)){let adj=0;for(let d=0;d<4;d++)if(e[d]!==0&&SLOT_EDGE[d].includes(i))adj++;w.push([i,1+2*adj])}
   if(!w.length)break;const slot=pick(rnd,w);kind=(k>0&&rnd()<.5)?kind:pick(rnd,KINDS);s[slot]=kind}
  if(slotsConnected(e,s))return s;
 }
 return[null,null,null,null];
}
/* ---------- tile generation ---------- */
function genTile(rnd){
 const shape=pick(rnd,[['open',25],['one',31],['corner',28],['corr',1.5],['dead',4.7]]);
 const mask={open:[0,0,0,0],one:[1,0,0,0],corner:[1,1,0,0],corr:[1,0,1,0],dead:[1,1,0,1]}[shape];
 let nf=0;
 const e=mask.map(m=>{if(!m)return 0;const f=pick(rnd,[['w',nf?76:52],['lamp',12],['fire',8],['book',8],['door',6.75],['secret',2],['window',2]]);if(f!=='w')nf++;return f});
 return{e,s:genSlots(rnd,e)};
}
function ensureFeature(deck,rnd,feat,minCount){
 const singles=deck.filter(t=>t.e);let count=0;for(const t of singles)for(const f of t.e)if(f===feat)count++;
 let guard=0;
 while(count<minCount&&guard++<500&&singles.length){const t=singles[(rnd()*singles.length)|0],d=(rnd()*4)|0;if(t.e[d]==='w'&&edgeFree(t.s,d)){t.e[d]=feat;count++}}
}

/* ---------- multi-tile (composite) tiles ----------
   A composite is a rigid group of ordinary tile cells placed in one move. cells = [{dx,dy,e:[N,E,S,W],s:[4 slots]}]: exactly the single-tile data, so analyze/rooms/doors/loot all work per cell.
   Edges between two cells of the same composite are authored (open = 0, or 'w' for an internal partition); only edges facing the existing dungeon go through resolveEdge. */
const CC=(id,name,icon,rarity,desc,cells)=>({id,name,icon,rarity,desc,cells:cells.map(([dx,dy,e,s])=>({dx,dy,e,s:s||NO}))});
const COMPS=[
 CC('hall','Hall','🏛️','uncommon','1x3 hall: walls on both long sides, a door at each end.',[[0,0,['w',0,'w','door']],[1,0,['w',0,'w',0]],[2,0,['w','door','w',0]]]),
 CC('library','Library','📚','uncommon','1x3: bookshelves along the north wall (+3 loot, +3 comfort), a reading table, open ends.',[[0,0,['book',0,'w',0]],[1,0,['book',0,'w',0],[_,_,'table',_]],[2,0,['book',0,'w',0]]]),
 CC('corner','Corner Room','📐','rare','2x2: walls along the north and west sides, open to the south and east.',[[0,0,['w',0,0,'w']],[1,0,['lamp',0,0,0]],[0,1,[0,0,0,'w']],[1,1,[0,0,0,0]]]),
 CC('long_corridor','Long Corridor','↔️','common','1x4 corridor, open at both ends.',[[0,0,['w',0,'w',0]],[1,0,['w',0,'w',0]],[2,0,['w',0,'w',0]],[3,0,['w',0,'w',0]]]),
 CC('cross_hall','Cross Hall','✚','rare','Plus-shaped junction (5 cells) with four open arms and a rug in the middle.',[[1,0,[0,'w',0,'w']],[0,1,['w',0,'w',0]],[1,1,[0,0,0,0],['rug',_,_,_]],[2,1,['w',0,'w',0]],[1,2,[0,'w',0,'w']]]),
 CC('t_hall','T-Hall','🔱','uncommon','T junction (4 cells): a 1x3 bar open at both ends with a stem open to the south.',[[0,0,['w',0,'w',0]],[1,0,['w',0,0,0]],[2,0,['w',0,'w',0]],[1,1,[0,'w',0,'w']]]),
 CC('barracks','Barracks','🛏️','rare','3x2 sleeping hall: six beds, one door on the west wall.',[[0,0,['w',0,0,'w'],['bed',_,_,_]],[1,0,['w',0,0,0],[_,'bed',_,_]],[2,0,['w','w',0,0],['bed',_,_,_]],[0,1,[0,0,'w','door'],[_,_,_,'bed']],[1,1,[0,0,'w',0],[_,_,'bed',_]],[2,1,[0,'w','w',0],[_,_,_,'bed']]]),
 CC('treasury','Treasury','💰','rare','2x2 vault room: chests and a vase, walled in with one door in the south.',[[0,0,['w',0,0,'w'],['chest',_,_,_]],[1,0,['w','w',0,0],[_,'chest',_,_]],[0,1,[0,0,'door','w']],[1,1,[0,'w','w',0],[_,_,_,'vase']]]),
 CC('shrine_nook','Shrine Nook','🕯️','uncommon','1x2 dead-end nook with a lantern and a vase, open to the south.',[[0,0,['lamp','w',0,'w'],[_,_,'vase',_]],[0,1,[0,'w',0,'w'],[_,_,_,_]]]),
 CC('gallery','Wide Gallery','🖼️','common','1x3 gallery lit by three lanterns, open ends.',[[0,0,['lamp',0,'w',0]],[1,0,['lamp',0,'w',0]],[2,0,['lamp',0,'w',0]]]),
 CC('fire_hall','Fire Hall','🔥','uncommon','1x3 hall with a great fireplace (+3 warmth) and a rug.',[[0,0,['w',0,'w',0]],[1,0,['fire',0,'w',0],[_,_,'rug',_]],[2,0,['w',0,'w',0]]]),
 CC('crypt','Crypt','⚰️','rare','2x2 crypt: sarcophagi (vases) and a hidden relic, sealed except for a door in the north.',[[0,0,['w',0,0,'w'],[_,_,_,'vase']],[1,0,['door','w',0,0],[_,_,_,'vase']],[0,1,[0,0,'w','w'],[_,_,'artifact',_]],[1,1,[0,'w','w',0],[_,_,_,'vase']]])];
/* small 2x1 pieces: a wall along one side, or along one side and one end (never both long sides, which would make them hallways) */
const DUOS=[
 CC('ledge','Ledge','🧱','common','2x1: a wall along the north side.',[[0,0,['w',0,0,0]],[1,0,['w',0,0,0]]]),
 CC('end_ledge','Nook','🧱','common','2x1: walls along the north side and the west end.',[[0,0,['w',0,0,'w']],[1,0,['w',0,0,0]]]),
 CC('end_ledge_r','Far Nook','🧱','common','2x1: walls along the north side and the east end.',[[0,0,['w',0,0,0]],[1,0,['w','w',0,0]]]),
 CC('lamp_ledge','Lamp Ledge','🏮','common','2x1: a wall with a lantern along the north side.',[[0,0,['w',0,0,0]],[1,0,['lamp',0,0,0]]]),
 CC('book_ledge','Study Ledge','📚','uncommon','2x1: a bookshelf and a wall along the north side.',[[0,0,['book',0,0,0]],[1,0,['w',0,0,0]]]),
 CC('hearth_nook','Hearth Nook','🔥','uncommon','2x1: a fireplace on the north side and a wall at the west end.',[[0,0,['fire',0,0,'w']],[1,0,['w',0,0,0]]]),
 CC('door_ledge','Door Ledge','🚪','uncommon','2x1: a wall with a door along the north side.',[[0,0,['door',0,0,0]],[1,0,['w',0,0,0]]])];
COMPS.push(...DUOS);
const DUO_CHANCE=.22; // share of the deck that is a 2x1 piece
const COMP_BY_ID={};for(const c of COMPS)COMP_BY_ID[c.id]=c;
const HALLISH=['hall','long_corridor','cross_hall','t_hall','gallery','fire_hall'],HALL_RATE=.15; // hallways keep this share of their rarity weight
function compTile(c){const cells=c.cells.map(k=>({dx:k.dx,dy:k.dy,e:k.e.slice(),s:k.s.slice()}));return{comp:c.id,name:c.name,icon:c.icon,rarity:c.rarity,cells,w:1+Math.max(...cells.map(k=>k.dx)),h:1+Math.max(...cells.map(k=>k.dy))}}
/* rotate r quarter turns clockwise (N->E), cells re-anchored so min dx = min dy = 0; sorted by row then column */
function rotComp(cells,r){
 let cs=cells.map(c=>({dx:c.dx,dy:c.dy,e:c.e,s:c.s}));
 for(let k=0;k<(r%4+4)%4;k++)cs=cs.map(c=>({dx:-c.dy,dy:c.dx,e:rotEdges(c.e,1),s:rotSlots(c.s,1)}));
 const mx=Math.min(...cs.map(c=>c.dx)),my=Math.min(...cs.map(c=>c.dy));
 cs.forEach(c=>{c.dx-=mx;c.dy-=my});cs.sort((a,b)=>a.dy-b.dy||a.dx-b.dx);return cs}
/* the card being placed: {tile,rot} plus, for composites, .comp = {id,name,icon,rarity,w,h,cells:[rotated cells]} (null for single tiles). Always reflects the current rotation. */
function mkCur(tile,rot){return{tile,rot:rot||0,get comp(){if(!this.tile.comp)return null;const cells=rotComp(this.tile.cells,this.rot);return{id:this.tile.comp,name:this.tile.name,icon:this.tile.icon,rarity:this.tile.rarity,w:1+Math.max(...cells.map(c=>c.dx)),h:1+Math.max(...cells.map(c=>c.dy)),cells}}}}

/* ---- loot consistency: the loot units (the b stat: loot furniture + bookshelves, single tiles and pieces alike) in a round's deck always fall in a narrow range
   around the long-run average for that round and deck size (bigger pieces get commoner up to round 7, so the average per card rises with them). */
const lootPerCard=round=>Math.min(.61,Math.max(.505,.505+.036*(round-4)));
function lootRange(n,round){const t=Math.round(n*lootPerCard(round||1)),d=Math.max(2,Math.round(t*.05));return{target:t,lo:Math.max(0,t-d),hi:t+d}}
const LOOT_DECOR=['barrels','chest','vase']; // furniture that is loot and nothing else: adding or removing it leaves comfort, warmth and artifacts alone
const tileLoot=t=>(t.cells||[t]).reduce((a,c)=>a+c.s.reduce((x,k)=>x+(k&&DECOR[k].b||0),0)+c.e.reduce((x,f)=>x+(f&&FEAT[f]&&FEAT[f].b||0),0),0);
const deckLoot=deck=>deck.reduce((a,t)=>a+tileLoot(t),0);
/* nudge a deck into range R by adding / removing loot furniture on ordinary tiles (edges are never touched, so doors and secrets stay).
   Only when the ordinary tiles have none left to remove do big pieces give some up. */
function balanceLoot(deck,rnd,R){
 let v=deckLoot(deck);if(v>=R.lo&&v<=R.hi)return;
 const goal=R.lo+((rnd()*(R.hi-R.lo+1))|0),over=v>R.hi,any=a=>a[(rnd()*a.length)|0],spots=(ok,list)=>{const out=[];for(const t of list||deck.filter(t=>t.e))for(let i=0;i<4;i++)if(ok(t,i))out.push([t,i]);return out};
 for(let guard=0;over&&v>goal&&guard<500;guard++){
  const loose=(t,i)=>LOOT_DECOR.includes(t.s[i])&&DECOR[t.s[i]].b<=v-R.lo;let have=spots(loose);if(!have.length)have=spots(loose,deck.flatMap(t=>t.cells||[]));
  if(have.length){const[t,i]=any(have);v-=DECOR[t.s[i]].b;t.s[i]=null;continue}
  if(v<=R.hi)break;
  // all the excess is bookshelves and artifacts: swap the richest card for an ordinary tile without loot furniture (never a card the door / secret minimums count)
  let k=-1;deck.forEach((t,j)=>{if(!(t.e&&t.e.some(isDoorEdge))&&(k<0||tileLoot(t)>tileLoot(deck[k])))k=j});
  const t=genTile(rnd);t.s=t.s.map(x=>LOOT_DECOR.includes(x)?null:x);deck[k]=t;v=deckLoot(deck)}
 for(let guard=0;v<(over?R.lo:goal)&&guard<500;guard++){
  const free=spots((t,i)=>{if(t.s[i]||blocked(t.e,i)||t.s.filter(x=>x).length>=3)return false;const s=t.s.slice();s[i]='barrels';return slotsConnected(t.e,s)});
  if(!free.length)break;const[t,i]=any(free),k=pick(rnd,KINDS.filter(([k])=>LOOT_DECOR.includes(k)&&DECOR[k].b<=R.hi-v));t.s[i]=k;v+=DECOR[k].b}}

function genDeck(rnd,L,n){
 const fits=c=>RAR[c.rarity].i<=(L.maxRar||0)+1,can=COMPS.filter(c=>fits(c)&&!DUOS.includes(c)),pool=can.map(c=>[c,RAR[c.rarity].w*(HALLISH.includes(c.id)?HALL_RATE:1)]),
  share=can.length?pool.reduce((a,p)=>a+p[1],0)/can.reduce((a,c)=>a+RAR[c.rarity].w,0):1,deck=[],pc=Math.min(.22,.1+.015*(L.round||1))*share, // fewer halls, the other big pieces as often as before
  duos=DUOS.filter(fits).map(c=>[c,RAR[c.rarity].w]);
 for(let k=0;k<n;k++){const x=rnd();deck.push(x<DUO_CHANCE&&duos.length?compTile(pick(rnd,duos)):x<DUO_CHANCE+pc&&pool.length?compTile(pick(rnd,pool)):genTile(rnd))}
 ensureFeature(deck,rnd,'door',Math.round(n*.3));
 ensureFeature(deck,rnd,'secret',Math.round(n*.15));
 balanceLoot(deck,rnd,lootRange(n,L.round||1));
 return deck}

/* ---------- game state ---------- */
function newGame(i,bump){const g=buildRound(i+1,CAMP.seed+(bump||0)*977,null,0,i);g.bump=bump||0;return g} // standalone round i+1 (no carry-over); see the campaign section
/* ---- the plan offer ----
   Exactly HAND plans are on offer. G.plans = the placed plans (G.placed[].pi) followed by the offered ones, so "unplaced" = "on offer".
   Playing one replaces all of them with a fresh draw: rarity-weighted, independent of earlier draws (nothing is used up), the HAND shown are distinct.
   A placement remembers the offer it came from. Taking it back (or losing its room) brings that offer back and sets the current one aside in G.pending;
   the next play returns to the set-aside offer instead of drawing, so take-back never gives a new draw. Deterministic in (run seed, draw number). */
const HAND=3,OFFER_MIX={lair:54,trap:21,buff:20,prison:5}; // the kind of card is drawn first, so new creatures never crowd out traps and buffs
const offerPool=maxRar=>CAMP.stdPlans.concat(POOL.filter(id=>RAR[PLANS[id].rarity].i<=(maxRar||0))).filter(id=>typeOpen(PLANS[id])&&!planBar(PLANS[id],true));
/* ---- enemy types: low creatures open the way for high ones ----
   A lair of a type is dealt only while enough lairs of that type of a LOWER rarity stand in the dungeon: uncommon 1, rare 2, epic 3, legendary 4 (nothing to do for the lowest rarity a type has,
   nor for creatures without a type). On top of that every common or uncommon lair built (any type, up to TIER_CAP) tilts all draws toward the rarer cards. */
const TIER_NEED=[0,1,2,3,4],TIER_CAP=10,TIER_TILT=.15;
const rarI=p=>RAR[p.rarity||'common'].i,typeOfPlan=p=>p&&p.type==='lair'?(MIN[p.k]||{}).theme||'':'';
const lairsOf=(th,below)=>G.placed.filter(q=>{const p=G.plans[q.pi];return typeOfPlan(p)===th&&rarI(p)<below}).length;
const typeFloor=th=>Math.min(...CAMP.stdPlans.concat(POOL).map(id=>PLANS[id]).filter(p=>typeOfPlan(p)===th).map(rarI)); // the lowest rarity a type is dealt in
/* lairs of its type still missing before plan p can be dealt */
const typeLack=p=>{const th=typeOfPlan(p),i=rarI(p);return!th||i<=typeFloor(th)?0:Math.max(0,TIER_NEED[i]-lairsOf(th,i))};
const typeOpen=p=>!typeLack(p);
const lowLairs=()=>G.placed.filter(q=>{const p=G.plans[q.pi];return p.type==='lair'&&rarI(p)<=1}).length;
const TYPE_PULL=.3,TYPE_CAP=6; // on top of that, a type you build on purpose calls its own rarer lairs: without this a legendary turned up in 1 hand of 80
const dragonCards=()=>dragonCards.n||(dragonCards.n=CAMP.stdPlans.concat(POOL).filter(id=>PLANS[id].element).length||1);
const typePull=p=>{const th=p.type==='lair'?typeOfPlan(p):null;return(th?1+TYPE_PULL*Math.min(TYPE_CAP,lairsOf(th,rarI(p)))*rarI(p):1)/(p.element?dragonCards()/2:1)}; // the dragons share two cards' worth of luck, or they would crowd out everything else
const dealW=p=>RAR[p.rarity].w*(1+TIER_TILT*Math.min(TIER_CAP,lowLairs())*rarI(p))*typePull(p);
/* ---- the dragon (p.element) and its eggs (p.hatches) ----
   One legendary dragon per dungeon. The moment it stands, every egg becomes the plan it hatches into; without a dragon (taken back) the hatchlings are eggs again. */
const dragonAt=()=>G.placed.find(q=>G.plans[q.pi].element)||null;
const dragonEl=()=>{const q=dragonAt();return q?G.plans[q.pi].element:null};
function hatchEggs(){const on=!!dragonAt();let plans=null;
 G.placed=G.placed.map(q=>{const p=G.plans[q.pi],to=on&&p.hatches?p.hatches:!on&&q.egg?q.egg:null;if(!to||!PLANS[to])return q;
  plans=plans||G.plans.slice();const t=PLANS[to];plans[q.pi]=t.w===p.w&&t.h===p.h&&JSON.stringify(t.need)===JSON.stringify(p.need)?t:Object.assign({},t,{need:p.need,w:p.w,h:p.h}); /* it stays in the egg's own place, whatever a roost asks for */const n=Object.assign({},q);if(on)n.egg=p.id;else delete n.egg;return n});
 if(plans)G.plans=plans}
/* ---- anchors ---- a Vampire's coffin (p.anchor 'coffin': a tile in another room heroes can reach) and a Lich's phylactery (p.anchor 'relic': a claimed relic of its own).
   A placement keeps the cell in q.at. The best one is taken by itself; moveAnchor changes it. */
const anchorsUsed=pl=>new Set(G.placed.filter(q=>q!==pl&&q.at!==undefined&&G.plans[q.pi].anchor).map(q=>q.at));
function anchorCells(p,pl,rid){const A=G.an,used=anchorsUsed(pl);
 if(p.anchor==='relic')return A.relics.filter(r=>r.active&&!used.has(r.cell)).map(r=>r.cell);
 const taken=takenCells(G.placed),out=[],d={},q=rid>=0?[rid]:[];if(rid>=0)d[rid]=0;for(let i=0;i<q.length;i++)for(const n of A.mAdj[q[i]]||[])if(!(n in d)){d[n]=d[q[i]]+1;q.push(n)}
 const w={},e=A.entr.slice();for(const r of e)w[r]=0;for(let i=0;i<e.length;i++)for(const n of A.hAdj[e[i]]||[])if(!(n in w)){w[n]=w[e[i]]+1;e.push(n)}
 for(const r of A.rooms){if(r.id===rid||!r.hero||(rid>=0&&!(r.id in d)))continue;for(const i of r.cells){const t=G.grid[i];if(stairs(t)||t.e.includes('entrance')||taken.has(i)||used.has(i))continue;out.push([-(d[r.id]||0),-(w[r.id]||0),t.s.filter(Boolean).length,i])}}
 return out.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]||a[3]-b[3]).map(c=>c[3])} // the room farthest from the crypt first, then the deepest one for the heroes, then the emptiest tile
function fixAnchors(){const roomOf=G.an.roomOf;for(let k=0;k<G.placed.length;k++){const q=G.placed[k],p=G.plans[q.pi];if(!p.anchor)continue;
  const cells=anchorCells(p,q,roomOf[q.rect.y*G.N+q.rect.x]);if(q.at!==undefined&&cells.includes(q.at))continue;
  const same=q.at!==undefined?cells.find(i=>roomOf[i]===roomOf[q.at]):undefined,at=same!==undefined?same:cells[0],n=Object.assign({},q);if(at===undefined)delete n.at;else n.at=at;G.placed=G.placed.map(o=>o===q?n:o)}}
const anchorOf=pl=>pl&&G.plans[pl.pi].anchor&&!G.result?anchorCells(G.plans[pl.pi],pl,G.an.roomOf[pl.rect.y*G.N+pl.rect.x]):[];
function moveAnchor(pi,cell){const q=planPlaced(pi);if(!q||!anchorOf(q).includes(cell))return false;if(q.at===cell)return true;snap();G.placed=G.placed.map(o=>o===q?Object.assign({},q,{at:cell}):o);analyze();return true}
const phylacteries=()=>new Set(G.placed.filter(q=>q.at!==undefined&&G.plans[q.pi].anchor==='relic').map(q=>q.at)); // relic cells heroes smash instead of stealing
/* '' when plan p may be built in this dungeon at all (whatever the room), else why not. deal = only the reasons that keep a card out of the deck */
function planBar(p,deal){
 if(p.element&&dragonAt())return'Only one dragon can rule a dungeon';
 if(p.hatches&&dragonAt())return'Eggs only come before the dragon';
 if(!deal&&p.anchor==='relic'&&!anchorCells(p,null,-1).length)return'Needs a claimed relic as its phylactery';
 if(!deal&&p.anchor==='coffin'&&!anchorCells(p,null,-1).length)return'Needs a second room for the coffin';
 return''}
function drawAt(n){const rnd=mulberry32((Math.imul(G.run.seed|0,48611)+Math.imul(n,92821)+5)|0),pool=offerPool(G.L.maxRar),out=[];
 while(out.length<HAND&&pool.length){const kinds=Object.keys(OFFER_MIX).filter(t=>pool.some(id=>PLANS[id].type===t)),t=pick(rnd,kinds.map(t=>[t,OFFER_MIX[t]]));
  const id=pick(rnd,pool.filter(id=>PLANS[id].type===t).map(id=>[id,dealW(PLANS[id])]));out.push(id);pool.splice(pool.indexOf(id),1)}
 if(n===1&&!out.some(id=>PLANS[id].type==='lair')&&out.length){const l=offerPool(G.L.maxRar).filter(id=>PLANS[id].type==='lair'),b=['skeleton','goblin'].filter(id=>l.includes(id)),q=b.length?b:l;if(q.length)out[out.length-1]=q[Math.floor(rnd()*q.length)]} // the very first hand always holds something to put minions in
 return out}
function drawOffer(){G.draws=(G.draws||0)+1;return drawAt(G.draws)}
const peekOffers=n=>Array.from({length:n},(_,i)=>drawAt((G.draws||0)+1+i)); // the next n draws, without taking them (tools)
const offerIds=()=>G.plans.filter((p,i)=>!planPlaced(i)).map(p=>p.id);
/* rebuild G.plans as placed + offered (plan indices are renumbered; placement objects are copied so undo snapshots stay valid) */
function setOffer(ids){const plans=[];G.placed=G.placed.map((q,i)=>{plans.push(G.plans[q.pi]);return Object.assign({},q,{pi:i})});G.plans=plans.concat(ids.map(id=>PLANS[id]))}
/* placements `lost` leave the map (keep = the ones that stay) */
function returnPlans(lost,keep){let cur=offerIds(),back=false;G.placed=keep;
 for(const q of lost)if(q.offer){G.pending=(G.pending||[]).concat([cur]);cur=q.offer;back=true}
 if(back)setOffer(cur)}
function advance(){G.cur=G.deck.length?mkCur(G.deck.shift(),0):null}
function snap(){if(G.noHist)return;G.hist.push({inv:(G.inv||[]).slice(),grid:G.grid.slice(),placed:G.placed.slice(),plans:G.plans.slice(),pending:(G.pending||[]).slice(),draws:G.draws,deck:G.deck.slice(),relicSite:G.relicSite,recycled:G.recycled,cur:G.cur&&{tile:G.cur.tile,rot:G.cur.rot}})}
function undoMove(){const s=G.hist.pop();if(!s)return false;G.inv=s.inv||[];G.grid=s.grid;G.placed=s.placed;G.plans=s.plans;G.pending=s.pending;G.draws=s.draws;G.deck=s.deck;G.relicSite=s.relicSite;G.recycled=s.recycled;G.found=null;G.result=null;G.cur=s.cur&&mkCur(s.cur.tile,s.cur.rot);G.dismissed=false;analyze();return true}
function edgeFree(s,d){return!s||SLOT_EDGE[d].every(i=>!s[i])}
/* G.mask (N*N): 0 buildable, VOID = not part of the map, STAIRS = under the entrance staircase. The N*N grid is only the bounding square of an irregular map. */
const VOID=1,STAIRS=2;
const maskAt=(x,y)=>x<0||y<0||x>=G.N||y>=G.N?VOID:(G.mask?G.mask[y*G.N+x]:0);
function buildable(x,y){return!maskAt(x,y)}
const isDoorEdge=f=>{const c=edgeClass(f);return c==='d'||c==='s'};
/* no door or secret door on any edge of the entrance tile, nor on a wall facing the staircase */
/* what the edge between a new tile (at x,y, edge a towards d) and its placed neighbour becomes: [mine,theirs], null if they cannot meet,
   or why a trap on the neighbour forbids it: 'door' (its wall would get a door), 'slits' (arrow slits need plain wall), 'deadend' (the boulder's way out).
   A window never costs a trap its wall: in front of arrow slits it is one-sided, like a window behind a lamp. */
function meetAt(x,y,d,a,s){
 const k=(y+DIRS[d][1])*G.N+x+DIRS[d][0],nt=G.grid[k],nd=(d+2)%4,b=nt.e[nd];let r=resolveEdge(a,b,edgeFree(s,d),edgeFree(nt.s,nd));
 if(!r||r[1]===b)return r;
 for(const q of G.placed){const p=G.plans[q.pi];if(!p||!p.site||!rectCells(q.rect).includes(k))continue;
  if(p.site==='arrows'&&nd===q.rect.side){if(r[0]==='window'&&b==='w')r=['window','w'];else if(r[1]!=='w')return isDoorEdge(r[1])?'door':'slits'}
  else if(p.site==='deadend'&&nd===q.rect.dir)return'deadend';
  else if(b!==0&&isDoorEdge(r[1]))return'door'}
 return r}
function edgeLegal(x,y,d,a,s){
 const nx=x+DIRS[d][0],ny=y+DIRS[d][1],m=maskAt(nx,ny);
 if(m===STAIRS)return!isDoorEdge(a);
 if(m)return true;
 const nt=G.grid[ny*G.N+nx];if(!nt)return true;
 const r=meetAt(x,y,d,a,s);
 return Array.isArray(r)&&!(nt.e.includes('entrance')&&(isDoorEdge(r[0])||isDoorEdge(r[1])));
}
function check(x,y,e,s){
 const N=G.N;if(!buildable(x,y)||G.grid[y*N+x])return{ok:false,bad:[]};
 if(s===undefined)s=G.cur?curSlots():null;
 const bad=[];
 for(let d=0;d<4;d++)if(!edgeLegal(x,y,d,e[d],s))bad.push(d);
 return{ok:!bad.length,bad};
}
/* composite legality with its anchor (dx=0,dy=0 corner of the rotated cells) at x,y. cells = rotated cells (G.cur.comp.cells).
   Returns {ok, blocked (a cell is off the map, on the stairs or on a tile), bad:[{x,y,d}] (cell edges that clash with a neighbour), cells:[{x,y,dx,dy}]} */
function checkComp(x,y,cells){
 const N=G.N,mine=new Set(),pos=[],bad=[];let blocked=false;
 for(const c of cells){const px=x+c.dx,py=y+c.dy;pos.push({x:px,y:py,dx:c.dx,dy:c.dy});if(!buildable(px,py)||G.grid[py*N+px])blocked=true;else mine.add(py*N+px)}
 if(blocked)return{ok:false,blocked:true,bad,cells:pos};
 for(const c of cells){const px=x+c.dx,py=y+c.dy;
  for(let d=0;d<4;d++){const nx=px+DIRS[d][0],ny=py+DIRS[d][1];if(nx>=0&&ny>=0&&nx<N&&ny<N&&mine.has(ny*N+nx))continue;if(!edgeLegal(px,py,d,c.e[d],c.s))bad.push({x:px,y:py,d})}}
 return{ok:!bad.length,blocked:false,bad,cells:pos};
}
/* does any cell of the piece touch an existing tile? (core never requires it; the UI/solver may) */
function touchesGrid(x,y,cells){const N=G.N;for(const c of cells)for(const[dx,dy]of DIRS){const nx=x+c.dx+dx,ny=y+c.dy+dy;if(nx>=0&&ny>=0&&nx<N&&ny<N&&G.grid[ny*N+nx])return true}return false}
function curEdges(){if(!G.cur)return null;const c=G.cur.comp;return c?c.cells[0].e.slice():rotEdges(G.cur.tile.e,G.cur.rot)} // composites: the anchor cell only (use G.cur.comp for drawing)
function curSlots(){if(!G.cur)return null;const c=G.cur.comp;return c?c.cells[0].s.slice():rotSlots(G.cur.tile.s,G.cur.rot)}
/* unified preview for single tiles and composites: {ok, cells:[{x,y,e,s}] (rotated, before edge resolution), bad:[{x,y,d}], blocked} */
function previewCur(x,y){
 if(!G.cur)return{ok:false,cells:[],bad:[],blocked:true};
 const c=G.cur.comp;
 if(c){const r=checkComp(x,y,c.cells);return{ok:r.ok,blocked:r.blocked,bad:r.bad,cells:c.cells.map(k=>({x:x+k.dx,y:y+k.dy,e:k.e,s:k.s}))}}
 const e=curEdges(),s=curSlots(),r=check(x,y,e,s);return{ok:r.ok,blocked:!r.ok&&!r.bad.length,bad:r.bad.map(d=>({x,y,d})),cells:[{x,y,e,s}]}}
function placeCells(list){ // list [{x,y,e,s}] already legality-checked; resolves every edge facing the existing dungeon and writes the grid
 const N=G.N,mine=new Set(list.map(c=>c.y*N+c.x)),out=[];
 for(const c of list){const ne=c.e.slice();
  for(let d=0;d<4;d++){const nx=c.x+DIRS[d][0],ny=c.y+DIRS[d][1];if(nx<0||ny<0||nx>=N||ny>=N||mine.has(ny*N+nx))continue;const k=ny*N+nx,nt=G.grid[k];if(!nt)continue;
   const nd=(d+2)%4,r=meetAt(c.x,c.y,d,c.e[d],c.s);
   ne[d]=r[0];if(r[1]!==nt.e[nd]){const te=nt.e.slice();te[nd]=r[1];G.grid[k]=Object.assign({},nt,{e:te})}}
  out.push([c.y*N+c.x,{e:ne,s:c.s.slice()}])}
 for(const[k,t]of out)G.grid[k]=t}
function placeCur(x,y){
 if(!G.cur)return false;const p=previewCur(x,y);if(!p.ok)return false;
 const had=new Set(activeRelics().map(r=>r.id));
 snap();placeCells(p.cells);advance();analyze();const got=activeRelics().find(r=>!had.has(r.id));G.found=got?got.id:null;return true}
function discardCur(){if(!G.cur)return false;snap();if(hasPower('recycle')&&(G.recycled||0)<RECYCLES){G.deck=G.deck.concat([G.cur.tile]);G.recycled=(G.recycled||0)+1}advance();analyze();return true}
function rotateCur(){if(G.cur)G.cur.rot=(G.cur.rot+1)%4}

/* ---------- analysis ---------- */
function scoreCell(t,room){
 const add=o=>{if(!o)return;room.c+=o.c||0;room.w+=o.w||0;room.b+=o.b||0;room.a+=o.a||0};
 for(const k of t.s)if(k)add(DECOR[k]);
 for(const f of t.e)if(f&&FEAT[f])add(FEAT[f]);
}
const stairs=t=>!!t.relic; // a relic takes its floor space; the entrance stairs sit outside the map, so the first tile is ordinary floor
/* avoid = cells already covered by another plan in the room (optional): every position clear of them is considered */
function findRect(room,roomOf,w,h,avoid){
 const N=G.N,os=w===h?[[w,h]]:[[w,h],[h,w]];
 if(room.cells.length<w*h)return null;
 if(!room.bb){let a=N,b=N,c=-1,d=-1;for(const i of room.cells){const x=i%N,y=(i/N)|0;a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y)}room.bb=[a,b,c,d]}
 const[bx0,by0,bx1,by1]=room.bb; // only windows inside the room's bounding box can fit
 // of all the places it fits, a room plan goes where it hugs the most wall and keeps clear of doorways, leaving the middle of the room open
 let best=null,bs=-1e9;
 for(const[rw,rh]of os)for(let y0=by0;y0+rh<=by1+1;y0++)for(let x0=bx0;x0+rw<=bx1+1;x0++){
  let ok=true;
  for(let y=y0;y<y0+rh&&ok;y++)for(let x=x0;x<x0+rw;x++){const i=y*N+x,t=G.grid[i];
   if(roomOf[i]!==room.id||(avoid&&avoid.has(i))||stairs(t)||(x<x0+rw-1&&t.e[1]!==0)||(y<y0+rh-1&&t.e[2]!==0)){ok=false;break}}
  if(!ok)continue;
  const sc=wallHug(x0,y0,rw,rh);if(sc>bs){bs=sc;best={x:x0,y:y0,w:rw,h:rh}}
 }return best;
}
/* ---- trap sites: some traps need a particular shape of wall instead of a w x h rectangle ---- */
const solidEdge=f=>f!==0&&!isDoorEdge(f)&&f!=='entrance'; // a wall of any kind (shelf, lamp, window...), not a doorway
/* cells a straight shot from cell i towards d passes over: open floor, and (arrows only) through windows */
function lineFrom(i,d,thruWindows){const N=G.N,out=[i];for(let c=i;;){const x=c%N+DIRS[d][0],y=((c/N)|0)+DIRS[d][1];if(x<0||y<0||x>=N||y>=N)break;const k=y*N+x,t=G.grid[k];if(!t)break;
  const a=G.grid[c].e[d],b=t.e[(d+2)%4];if(!((a===0&&b===0)||(thruWindows&&a==='window'&&b==='window')))break;out.push(k);c=k}return out}
/* every place in a room where a site trap could go, best first. Each is {x,y,w,h} plus side (arrows: the wall the slits are in) or dir (dead end: the open side) */
function findSites(room,roomOf,p,avoid){
 const N=G.N,out=[],inRoom=i=>roomOf[i]===room.id&&!stairs(G.grid[i])&&!(avoid&&avoid.has(i)),at=i=>({x:i%N,y:(i/N)|0});
 if(p.site==='deadend'){for(const i of room.cells){if(!inRoom(i))continue;const e=G.grid[i].e,dir=e.indexOf(0);
   if(dir<0||e.filter(solidEdge).length!==3)continue;out.push(Object.assign(at(i),{w:1,h:1,dir,score:lineFrom(i,dir).length}))}}
 else{for(const i of room.cells){if(!inRoom(i))continue;
   for(const side of(p.site==='hall'?[0,3]:[0,1,2,3])){const along=side%2?2:1,back=(along+2)%4; // run east for N/S walls, south for E/W walls
    const ok=j=>{const e=G.grid[j].e;return p.site==='hall'?solidEdge(e[side])&&solidEdge(e[(side+2)%4]):e[side]==='w'};
    const step=(j,d)=>{if(G.grid[j].e[d]!==0)return-1;const x=j%N+DIRS[d][0],y=((j/N)|0)+DIRS[d][1];if(x<0||y<0||x>=N||y>=N)return-1;const k=y*N+x;return G.grid[k]&&inRoom(k)&&ok(k)?k:-1};
    if(!ok(i))continue;if(p.site==='hall'&&step(i,back)>=0)continue; // a hallway is measured from its first tile
    const run=[i];for(let k=step(i,along);k>=0&&(p.site==='hall'||run.length<3);k=step(k,along))run.push(k);
    if(run.length<(p.site==='hall'?2:3))continue;
    const r=Object.assign(at(i),{w:along===1?run.length:1,h:along===2?run.length:1});
    if(p.site==='arrows'){r.side=side;r.score=run.reduce((a,j)=>a+lineFrom(j,(side+2)%4,true).length,0)}else r.score=run.length;
    out.push(r)}}}
 return out.sort((a,b)=>b.score-a.score)}
function rectCells(r){const out=[];for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++)out.push(y*G.N+x);return out}
/* where plan p would go in a room, clear of the cells in avoid, or null */
function planSite(room,roomOf,p,avoid){if(p.site)return findSites(room,roomOf,p,avoid)[0]||null;const d=planDims(p);return findRect(room,roomOf,d.w,d.h,avoid)}
/* a room holds at most one lair AND at most one trap (either order); every other kind of plan wants the room to itself.
   here = the placements already in the room (G.an.hosts[rid]), p = the plan that wants in */
const SHARE=['lair','trap'];
function canHost(here,p){return!here||!here.length||(SHARE.includes(p.type)&&here.every(q=>{const t=G.plans[q.pi].type;return SHARE.includes(t)&&t!==p.type}))}
const takenCells=list=>new Set((list||[]).flatMap(q=>rectCells(q.rect)));
const SITE_TEXT={hall:'hallway 2+ long',arrows:'3 tiles of plain wall',deadend:'dead end (3 walls)'};
const sizeText=p=>p.site?SITE_TEXT[p.site]:planDims(p).w+'×'+planDims(p).h+' space';
/* share of a rect's outline that is wall (0..1), minus a heavy penalty per doorway or stairway it would sit in front of */
function wallHug(x0,y0,w,h){
 let walls=0,doors=0;
 for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++){const e=G.grid[y*G.N+x].e,out=[y===y0,x===x0+w-1,y===y0+h-1,x===x0];
  for(let d=0;d<4;d++)if(out[d]&&e[d]!==0){if(e[d]==='door'||e[d]==='secret'||e[d]==='bsecret'||e[d]==='entrance')doors++;else walls++}}
 return walls/(2*(w+h))-doors}
function reach(start,adj){const seen=new Set(start),q=[...start];while(q.length){const r=q.pop();for(const n of(adj[r]||[]))if(!seen.has(n)){seen.add(n);q.push(n)}}return seen}
function analyze(){
 hatchEggs();
 const N=G.N,roomOf=new Array(N*N).fill(-1),rooms=[];
 for(let i=0;i<N*N;i++){const t=G.grid[i];if(!t)continue;if(roomOf[i]>=0)continue;
  const room={id:rooms.length,cells:[],c:0,w:0,b:0,a:0},st=[i];roomOf[i]=room.id;
  while(st.length){const j=st.pop();room.cells.push(j);const x=j%N,y=(j/N)|0,tj=G.grid[j];scoreCell(tj,room);
   for(let d=0;d<4;d++){if(tj.e[d]!==0)continue;const nx=x+DIRS[d][0],ny=y+DIRS[d][1];if(nx<0||ny<0||nx>=N||ny>=N)continue;const k=ny*N+nx;if(!G.grid[k]||roomOf[k]>=0)continue;roomOf[k]=room.id;st.push(k)}}
  room.open=room.cells.filter(j=>!stairs(G.grid[j])).length; // open floor tiles (entrance tile excluded): drives minion counts
  rooms.push(room)}
 // doors link rooms for everyone; secret doors link them for minions only
 let doors=0,secrets=0;const hAdj={},mAdj={},entr=[],doorList=[]; // doorList = ordinary doors between two DIFFERENT rooms {cell,d (1 E, 2 S),a,b (room ids)}: what a door perk can go on
 const link=(adj,a,b)=>{(adj[a]=adj[a]||[]).push(b);(adj[b]=adj[b]||[]).push(a)};
 for(let i=0;i<N*N;i++){const t=G.grid[i];if(!t)continue;const x=i%N,y=(i/N)|0;
  if(t.e.includes('entrance'))entr.push(roomOf[i]);
  for(const d of[1,2]){const nx=x+DIRS[d][0],ny=y+DIRS[d][1];if(nx>=N||ny>=N)continue;const k=ny*N+nx,nt=G.grid[k];if(!nt)continue;
   const a=t.e[d],b=nt.e[(d+2)%4];
   if(a==='door'&&b==='door'){doors++;if(roomOf[i]!==roomOf[k])doorList.push({cell:i,d,a:roomOf[i],b:roomOf[k]});link(hAdj,roomOf[i],roomOf[k]);link(mAdj,roomOf[i],roomOf[k])}
   else if(a==='secret'||b==='secret'){secrets++;link(mAdj,roomOf[i],roomOf[k])}}}
 const hero=reach(entr,hAdj),mins=reach(entr,mAdj);
 for(const r of rooms){r.hero=hero.has(r.id);r.entrance=entr.includes(r.id);r.hidden=entr.length>0&&mins.has(r.id)&&!r.hero}
 for(const room of rooms){room.fit={};for(const key in MIN){const m=MIN[key],rect=findRect(room,roomOf,m.w,m.h),lack=[];
  for(const k of SKEYS)if((m.need[k]||0)>room[k])lack.push(k);
  room.fit[key]={rect,lack,ok:!!rect&&!lack.length}}}
 // placed room plans stay valid only while their rectangle is still one open room that still meets the plan's needs
 const okRect=(r,rid)=>{for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){const i=y*N+x,t=G.grid[i];
  if(!t||roomOf[i]!==rid||stairs(t)||(x<r.x+r.w-1&&t.e[1]!==0)||(y<r.y+r.h-1&&t.e[2]!==0))return false}return true};
 const relics=[];G.grid.forEach((t,i)=>{if(t&&t.relic)relics.push({id:t.relic,cell:i,rid:roomOf[i],active:hero.has(roomOf[i])})}); // walkable from the entrance: open floor and doors only
 const keep=[],hosts={},roomAt=q=>roomOf[q.rect.y*N+q.rect.x],addHost=(rid,q)=>(hosts[rid]=hosts[rid]||[]).push(q);
 const lost=[];
 for(let pl of G.placed){const p=G.plans[pl.pi],rid=roomAt(pl),room=rooms[rid];
  const d=planDims(p);let site=null;
  if(p.site&&room){const was=pl.rect,mine=new Set(rectCells(was)), // a hallway may have grown or shrunk since it was built, but never over a lair (even one listed after it)
    avoid=takenCells((hosts[rid]||[]).concat(G.placed.filter(o=>o!==pl&&G.plans[o.pi].type==='lair'&&roomAt(o)===rid)));
   site=findSites(room,roomOf,p,avoid).find(s=>p.site==='hall'?(s.w>1)===(was.w>1)&&rectCells(s).some(i=>mine.has(i)):s.x===was.x&&s.y===was.y&&s.side===was.side);
   if(site)pl=Object.assign({},pl,{rect:site})}
  const taken=takenCells(hosts[rid]); // two rooms may have merged: the earlier plan stays put, a later one survives only if it can share
  if(room&&canHost(hosts[rid],p)&&(p.site?!!site:okRect(pl.rect,rid))&&!rectCells(pl.rect).some(i=>taken.has(i))&&SKEYS.every(k=>(d.need[k]||0)<=room[k])&&(p.anchor!=='relic'||relics.filter(r=>r.active).length>keep.filter(q=>G.plans[q.pi].anchor==='relic').length)){keep.push(pl);addHost(rid,pl)}
  else{lost.push(pl);G.recalled.push(planName(p))}}
 if(lost.length){returnPlans(lost,keep);for(const k in hosts)delete hosts[k];for(const q of G.placed)addHost(roomAt(q),q)}else G.placed=keep; // returnPlans renumbers the placements
 G.an={rooms,roomOf,exits:0,exitsOK:0,doors,secrets,hAdj,mAdj,entr,hosts,relics,windows:[],doorList};fixAnchors();if(lost.length)hatchEggs();
 for(const k in hosts)hosts[k]=hosts[k].map(q=>G.placed.find(o=>o.pi===q.pi)||q); // anchors and hatchlings replace placement objects
 for(const room of rooms){const here=hosts[room.id],taken=takenCells(here);
  room.pfit=G.plans.map(p=>{const d=planDims(p),rect=planSite(room,roomOf,p,taken),lack=[];
  for(const k of SKEYS)if((d.need[k]||0)>room[k])lack.push(k);
  const bar=planBar(p)||(p.anchor==='coffin'&&!anchorCells(p,null,room.id).length?'Needs a second room for the coffin':'');
  return{rect,lack,bar,ok:!!rect&&!lack.length&&!bar&&canHost(here,p),count:p.type==='lair'?minionCount(p,room.open):0}})}
 /* windows between two different rooms (both faces are 'window'): sight and attacks pass, movement does not. dir = from cellA towards cellB (1 E, 2 S); a/b = room ids */
 const windows=[];for(let i=0;i<N*N;i++){const t=G.grid[i];if(!t)continue;const x=i%N,y=(i/N)|0;
  for(const d of[1,2]){const nx=x+DIRS[d][0],ny=y+DIRS[d][1];if(nx>=N||ny>=N||t.e[d]!=='window')continue;const k=ny*N+nx,nt=G.grid[k];
   if(nt&&nt.e[(d+2)%4]==='window'&&roomOf[i]!==roomOf[k])windows.push({a:roomOf[i],b:roomOf[k],cellA:i,cellB:k,dir:d})}}
 G.an={rooms,roomOf,exits:0,exitsOK:0,doors,secrets,hAdj,mAdj,entr,hosts,relics,windows,doorList};
 checkPerks();
}
/* ---------- perk cards (data: PERKS in perks.js; only impl:true cards exist for the rules) ----------
   Loot the raiders did not steal goes into G.run.purse. Between rounds the shop offers 3 cards (deterministic in run seed, round, cards bought and rerolls); buy as many as the purse allows.
   G.inv = every card owned: {uid,id,on}. on = null (in the inventory) | {hid} (a lair or trap: the placement with that hid) | {cell,d} (a door) | {dungeon:true}.
   A card whose host plan or door is gone goes back to the inventory. G.inv entries are never mutated, only replaced (undo snapshots share them). */
/* every card costs the same, whatever its rarity: the price climbs with each card bought this round (50, 75, 100, 125, 150, 200, 250, 300, 350, 400, 500, then +100 each). A reroll is a flat 50g. */
const PRICE_LADDER=[50,75,100,125,150,200,250,300,350,400,500],REROLL_COST=50;
const perkPrice=n=>n<PRICE_LADDER.length?PRICE_LADDER[n]:PRICE_LADDER[PRICE_LADDER.length-1]+100*(n-PRICE_LADDER.length+1);
const PERK_KINDS={perk_rations:['goblin','ogre','dragon','drake'],perk_thick_skull:['skeleton'],perk_exploding_bones:['skeleton'],perk_army_of_dead:['skeleton'],perk_goblin_shivs:['goblin'],perk_bone_plating:['skeleton'],perk_ogre_club:['ogre'],perk_soul_scepter:['skeleton'],perk_dragonfire_gland:['dragon','drake'],
 /* perks C */perk_goblin_bombs:['goblin'],perk_reassembly:['skeleton'],perk_troll_blood:['troll'],perk_wing_buffet:['dragon','drake'],perk_mimic_chest:['mimic'],perk_ghost_tenant:['wisp','ghost'],perk_necromancer_apprentice:['skeleton'],perk_wolf_riders:['goblin']}; // lair cards limited to some minion models (plan.k)
const MAGIC=['mage','wizard','archmage','priest','cleric','archon'],LOCK_HP=36; // a magic user opens a locked door in 2 ticks; otherwise every hero takes 1 off per tick (3 heroes: 12 ticks)
const POISON_DMG=2,POISON_TICKS=3,WHET=1.4;
/* perks C: what counts as MAGIC (Hush Ward, Boiling Troll Blood, the ghost's dodge, Arcane Lock...). ONE shared tag list: magic hero classes (MAGIC), hero abilities (heroes.js AB ids),
   area spells (aoe names), minion powers (enemies.js SPEC fields); any unit with magic:true is a magic user too. Healing is always magic.
   A future magic class / spell / power only needs its tag added here. */
const MAGIC_TAGS={cls:MAGIC,ab:['ward','surge','spark','mend','undead','rites'],aoe:['Fireball','Smiting Aura','Soul Blast','Chain Spark'],mech:['leech','summon','gaze','petrify','mend','raise','scream']};
const magicUser=u=>!!u&&(MAGIC_TAGS.cls.includes(u.cls)||u.magic===true);
const allPerks=()=>typeof PERKS==='undefined'?[]:PERKS;
const perkInfo=id=>allPerks().find(p=>p.id===id);
const perkCard=uid=>(G.inv||[]).find(c=>c.uid===uid);
const perkIds=pl=>pl&&pl.hid!==undefined?(G.inv||[]).filter(c=>c.on&&c.on.hid===pl.hid).map(c=>c.id):[]; // cards on a placed lair / trap
const cardsOn=pl=>pl&&pl.hid!==undefined?(G.inv||[]).filter(c=>c.on&&c.on.hid===pl.hid):[];
const dungeonPerk=id=>(G.inv||[]).some(c=>c.id===id&&c.on&&c.on.dungeon);
const doorLocks=()=>(G.inv||[]).filter(c=>c.id==='perk_magic_lock'&&c.on&&c.on.cell!==undefined).map(c=>({uid:c.uid,cell:c.on.cell,d:c.on.d}));
const doorPerks=rid=>(G.inv||[]).filter(c=>c.on&&c.on.cell!==undefined&&G.an.doorList.some(q=>q.cell===c.on.cell&&q.d===c.on.d&&(q.a===rid||q.b===rid))); // door cards on the doors of a room
const roomCards=id=>(G.inv||[]).filter(c=>c.id===id&&c.on&&c.on.rc!==undefined&&G.grid[c.on.rc]).map(c=>G.an.roomOf[c.on.rc]); // room cards (target 'room', on={rc:cell}): ids of the rooms holding card id
function checkPerks(){if(!G.inv||!G.inv.length)return;
 G.inv=G.inv.map(c=>{const o=c.on;if(!o||o.dungeon)return c;
  if(o.rc!==undefined?!!G.grid[o.rc]:o.hid!==undefined?G.placed.some(q=>q.hid===o.hid):G.an.doorList.some(q=>q.cell===o.cell&&q.d===o.d))return c;
  const p=perkInfo(c.id);(G.perkLost=G.perkLost||[]).push(p?p.name:c.id);return{uid:c.uid,id:c.id,on:null}})}
/* placed lairs / traps a card of this kind could sit on at all (ignoring copies already there) */
function perkHosts(p){return G.placed.filter(pl=>{const q=G.plans[pl.pi];if(q.type!==p.target)return false;
 if(p.plans&&!p.plans.includes(q.id))return false; // card field plans:[ids] = only on those plans
 if(p.target==='trap')return!!(q.dmg||q.perTile||q.arrow||p.plans);if(!perkFits(p,q.k))return false;const k=PERK_KINDS[p.id];return!k||k.includes(q.k)})}
/* card field only:{type:[..],size:[..]} = lair cards limited by the minion's MIN type / size */
function perkFits(p,k){const o=p.only;if(!o)return true;const m=MIN[k]||{};return(!o.type||o.type.includes(m.type))&&(!o.size||o.size.includes(m.size))}
/* perks C: card field room:{unlit:true} = room cards that need a room without a light source (lamp, fireplace or firepit) */
const roomLit=r=>r.cells.some(i=>{const t=G.grid[i];return!!t&&(t.e.includes('lamp')||t.e.includes('fire')||(t.s||[]).includes('firepit'))});
const roomFits=(p,r)=>!(p.room&&p.room.unlit&&roomLit(r));
/* legal places for owned card uid right now: [{kind:'host',pi,room,cells} | {kind:'door',cell,d,cells:[both sides]} | {kind:'dungeon'}] */
function perkTargets(uid){
 const c=perkCard(uid),p=c&&perkInfo(c.id);if(!p||!p.impl||c.on||G.result)return[];
 if(p.target==='dungeon')return dungeonPerk(c.id)?[]:[{kind:'dungeon'}];
 if(p.target==='door')return G.an.doorList.filter(q=>!G.inv.some(o=>o.id===c.id&&o.on&&o.on.cell===q.cell&&o.on.d===q.d)).map(q=>({kind:'door',cell:q.cell,d:q.d,cells:[q.cell,q.cell+(q.d===1?1:G.N)]}));
 if(p.target==='room')return G.an.rooms.filter(r=>r.hero&&roomFits(p,r)&&!roomCards(c.id).includes(r.id)).map(r=>({kind:'room',room:r.id,rc:Math.min(...r.cells),cells:r.cells})); // perks: room cards (any room the heroes can reach)
 return perkHosts(p).filter(pl=>!perkIds(pl).includes(c.id)).map(pl=>{const room=G.an.roomOf[pl.rect.y*G.N+pl.rect.x];return{kind:'host',pi:pl.pi,room,cells:G.an.rooms[room].cells}})}
/* '' when the card can be placed right now, else why not */
function perkWhy(uid){
 const c=perkCard(uid),p=c&&perkInfo(c.id);if(!p)return'unknown card';if(c.on)return'already placed';if(G.result)return'wait for the next round';
 if(perkTargets(uid).length)return'';
 if(p.target==='dungeon')return'already active';
 if(p.target==='door')return G.an.doorList.length?'every door is already locked':'needs a door between two rooms';
 if(p.target==='room')return p.room&&p.room.unlit&&!G.an.rooms.some(r=>r.hero&&roomFits(p,r))?'needs a room without lamps, fireplaces or firepits':G.an.rooms.some(r=>r.hero)?'every room already has one':'needs a room the heroes can reach';
 if(p.target==='trap'){const tk=p.plans,tn=tk?tk.map(i=>PLANS[i]?PLANS[i].name:i).join(' or '):'trap that deals damage';return perkHosts(p).length?'every '+(tk?tn:'trap')+' already has one':'needs a '+tn}
 if(p.plans){const nm=p.plans.map(i=>PLANS[i]?planName(PLANS[i]):i).join(' or ');return perkHosts(p).length?'every '+nm+' already has one':'needs a '+nm} // card field plans:[ids] (buff rooms...)
 const o=p.only,k=PERK_KINDS[p.id],what=o?(o.size?o.size.join(' or ')+' ':'')+(o.type?o.type.join(' or ')+' ':'')+'minion lair':!k?'lair':(k.length>1?k.slice(0,-1).join(', ')+' or '+k[k.length-1]:k[0])+' lair';
 return perkHosts(p).length?'every '+what+' already has one':'needs '+(/^[aeiou]/.test(what)?'an ':'a ')+what}
/* t = one of perkTargets(uid) (a dungeon card needs none) */
function placePerk(uid,t){
 const all=perkTargets(uid),m=all.find(x=>x.kind==='dungeon'||(t&&(x.kind==='door'?x.cell===t.cell&&x.d===t.d:x.kind==='room'?t.kind==='room'&&x.room===t.room:x.pi===t.pi)));if(!m)return false;
 snap();let on={dungeon:true};
 if(m.kind==='door')on={cell:m.cell,d:m.d};
 else if(m.kind==='room')on={rc:m.rc}; // perks: room cards
 else if(m.kind==='host'){let pl=planPlaced(m.pi);if(pl.hid===undefined){const was=pl;pl=Object.assign({},was,{hid:G.run.uid=(G.run.uid||0)+1});G.placed=G.placed.map(q=>q===was?pl:q)}on={hid:pl.hid}}
 G.inv=G.inv.map(c=>c.uid===uid?{uid,id:c.id,on}:c);analyze();return true}
function removePerk(uid){const c=perkCard(uid);if(!c||!c.on||G.result)return false;snap();G.inv=G.inv.map(o=>o===c?{uid,id:c.id,on:null}:o);analyze();return true}
/* add a card to the inventory (also into the undo snapshots, so undo never takes a bought card away) */
function giveCard(id){const c={uid:G.run.uid=(G.run.uid||0)+1,id,on:null};G.inv=(G.inv||[]).concat([c]);for(const s of G.hist)s.inv=(s.inv||[]).concat([c]);return c}
/* ---- the shop: 3 distinct cards, rarity-weighted, always at least one common; later rounds allow rarer ones ---- */
function perkOffer(seed,round,bought,rerolls){
 bought=bought||0;rerolls=rerolls||0;
 const rnd=mulberry32((Math.imul(seed|0,73867)+Math.imul(round,19349663)+Math.imul(bought,8191)+Math.imul(rerolls,131071)+29)|0),cap=roundMaxRar(round),pool=allPerks().filter(p=>p.impl&&RAR[p.rarity].i<=cap),out=[];
 // every card bought this round pushes the odds toward the rarer cards (rerolls do not)
 const wOf=p=>RAR[p.rarity].w*(1+.6*bought*RAR[p.rarity].i);
 const take=list=>{const p=pick(rnd,list.map(p=>[p,wOf(p)]));out.push(p);pool.splice(pool.indexOf(p),1)};
 const com=pool.filter(p=>p.rarity==='common');if(!bought&&com.length)take(com);while(out.length<3&&pool.length)take(pool);
 return out.sort((a,b)=>RAR[a.rarity].i-RAR[b.rarity].i).map(p=>p.id)}
const shopState=()=>G.run.shop||(G.run.shop={bought:0,rerolls:0});
const shopPrice=()=>perkPrice(G.run.shop?G.run.shop.bought:0);
/* open while the purse covers the next card; it closes by itself when it does not (or when the player finishes) */
const shopPending=()=>!!(G&&G.run&&G.run.shopDone===false&&!G.result&&allPerks().length&&(G.run.purse||0)>=shopPrice());
const shopOffer=()=>{const st=shopState();return perkOffer(G.run.seed,G.run.round,st.bought,st.rerolls)};
/* '' when offer i can be bought, else why not */
function shopWhy(i){const p=perkInfo(shopOffer()[i]);if(!p)return'no such card';if(!shopPending())return'the shop is closed';
 if(p.target==='dungeon'&&(G.inv||[]).some(c=>c.id===p.id))return'you already own it';
 const short=shopPrice()-(G.run.purse||0);return short>0?'need '+short+'g more':''}
function buyPerk(i){if(shopWhy(i))return false;const p=perkInfo(shopOffer()[i]),st=shopState();G.run.purse-=shopPrice();st.bought++;st.rerolls=0;giveCard(p.id);
 if((G.run.purse||0)<shopPrice())G.run.shopDone=true;return true}
/* '' when a reroll is possible: it must leave enough for the next card */
function rerollWhy(){if(!shopPending())return'the shop is closed';const short=REROLL_COST+shopPrice()-(G.run.purse||0);return short>0?'need '+short+'g more':''}
function rerollShop(){if(rerollWhy())return false;G.run.purse-=REROLL_COST;shopState().rerolls++;return true}
function skipShop(){if(!G||!G.run||G.run.shopDone!==false)return false;G.run.shopDone=true;return true} // Finish
/* which minion of a lair of n a one-minion card picks (-1 = card not there). The game dresses the same ones. */
function perkSlots(ids,n){const lich=ids.includes('perk_soul_scepter')?0:-1;return{lich,titan:ids.includes('perk_titan_heart')?(lich===0&&n>1?1:0):-1,ration:ids.includes('perk_rations')?n-1:-1}}
/* apply a lair's cards (and the Black Banner) to minion m, number i of n */
function perkMinion(m,i,n,ids,banner){
 const has=id=>ids.includes(id),is=k=>m.k===k,at=perkSlots(ids,n);let hp=m.max,atk=m.atk;
 if(has('perk_goblin_shivs')&&is('goblin'))atk+=2;
 if(has('perk_war_drums'))m.haste=1.33; // +33% attack speed: cooldown / 1.33
 if(has('perk_bone_plating')&&is('skeleton'))hp*=1.4;
 if(i===at.lich&&is('skeleton')){hp*=4;atk*=3;m.lich=true;m.name='Bone Mage';m.icon='🔱';m.aoe={name:'Soul Blast',hits:3,share:1}}
 if(i===at.titan){hp*=3;atk*=2;m.titan=true;m.name='Titan '+m.name}
 if(i===at.ration&&PERK_KINDS.perk_rations.includes(m.k))hp*=1.1;
 if(banner){hp*=1.2;atk*=1.2}
 if(has('perk_ogre_club')&&is('ogre'))m.aoe={name:'Sweep',hits:3,share:1}; // enemies: every ogre sweeps 2 at full damage (enemies.js); the club makes it 3
 if(has('perk_dragonfire_gland')&&(is('dragon')||is('drake')))m.aoe={name:'Dragonfire',hits:99,share:.6};
 if(has('perk_armor'))m.armor=(m.armor||0)+1; // Scaleguards already have scales
 if(has('perk_poison_vials'))m.poison=true;
 if(has('perk_second_life'))m.lives=1; // gets back up once with 10 HP (raid.js REVIVE_HP)
 m.atk=Math.round(atk*100)/100;m.hp=m.max=Math.round(hp*10)/10}
/* ---------- room plans ---------- */
function planPlaced(pi){return G.placed.find(q=>q.pi===pi)}
/* rooms where plan pi could be played now: [{room,rect}] */
function planTargets(pi){if(planPlaced(pi))return[];const out=[];for(const r of G.an.rooms){const f=r.pfit[pi];if(f.ok)out.push({room:r.id,rect:f.rect})}return out}
/* a room that has been given a plan is finished: every open edge that still faces an empty tile (or the edge of the map) becomes a wall, so later tiles can never open into it and merge it with another room */
function sealRoom(rid){const N=G.N,room=G.an.rooms[rid];if(!room)return;
 for(const i of room.cells){const t=G.grid[i],x=i%N,y=(i/N)|0;let e=null;
  for(let d=0;d<4;d++){if(t.e[d]!==0)continue;const nx=x+DIRS[d][0],ny=y+DIRS[d][1];if(maskAt(nx,ny)===STAIRS||(nx>=0&&ny>=0&&nx<N&&ny<N&&G.grid[ny*N+nx]))continue;(e=e||t.e.slice())[d]='w'} // map edges and void count as empty: the grid grows next round and nothing may open into the new space
  if(e)G.grid[i]=Object.assign({},t,{e})}}
function playPlan(pi,cellIdx){
 if(G.result)return false;const rid=G.an.roomOf[cellIdx];const t=planTargets(pi).find(x=>x.room===rid);if(!t)return false;
 snap();const offer=offerIds();G.placed=G.placed.concat([{pi,rect:t.rect,offer}]);
 setOffer(G.pending&&G.pending.length?(G.pending=G.pending.slice()).pop():drawOffer()); // all three offers are replaced
 sealRoom(rid);analyze();return true}
function recallPlan(pi){const q=planPlaced(pi);if(!q||G.result)return false;snap();returnPlans([q],G.placed.filter(o=>o!==q));analyze();return true}
function autoPlay(){let n=0;for(let pi=0;pi<G.plans.length;pi++){const t=planTargets(pi);if(t.length){G.placed=G.placed.concat([{pi,rect:t[0].rect}]);sealRoom(t[0].room);analyze();n++}}return n}

/* heroRoute: plain shortest door path entrance -> deepest hero-reachable room; kept for tools and previews */
function heroRoute(){
 const A=G.an;if(!A.entr.length)return[];
 const start=A.entr[0],prev={[start]:null},depth={[start]:0},q=[start];
 while(q.length){const r=q.shift();for(const n of(A.hAdj[r]||[]))if(!(n in prev)){prev[n]=r;depth[n]=depth[r]+1;q.push(n)}}
 let target=start;for(const k in depth)if(depth[k]>depth[target])target=+k;
 const path=[];for(let r=target;r!==null;r=prev[r])path.unshift(r);return path;
}
/* ---------- the invasion: a deterministic loot raid ----------
   Invaders enter at the entrance and explore through doors (never secret doors), looting every room they reach. They know the TOTAL loot in the dungeon
   but nothing exact about the defenders: a coarse rumour (low/medium/high) plus whatever they have actually met. After each room they decide to go on or
   retreat to the entrance with their loot. Minions defend their lair room, and (smart ones) gather in ambush posts and converge on a party.
   The raid runs in real time in raid.js (seconds, positions; one old tick = one second); the numbers below (LOOT_RATE per second, RESPAWN seconds...) are its rules.
   Everything is deterministic (seeded PRNG); simulate() returns the result documented in tools/RAID_API.md. */
const THIEVES=['thief','rogue','assassin'],SMALL=['skeleton','goblin'],LOOT_UNIT=10,LOOT_RATE=5,RESPAWN=14,GUARD_NAMES=['room','adjacent','dungeon'];
const HC=(name,icon,hpW,atkW,greed,courage,lootSpeed,heal,hunts,solo,fight,o)=>Object.assign({name,icon,hpW,atkW,greed,courage,lootSpeed,heal,hunts,solo,fight},o);
/* area attacks hit up to `hits` monsters in the room, each for only `share` of the hero's normal blow: they mow down packs and struggle against one big monster */
const AOE=(name,hits,share)=>({name,hits,share});
const HERO_CLASS={
 warrior:HC('Warrior','🛡️',1.2,1,.45,.6,1,0,.2,false,1),
 berserker:HC('Berserker','🪓',1.35,1.2,.5,.9,1,0,.4,false,1,{aoe:AOE('Cleave',3,.7)}),
 knight:HC('Knight','🐴',1.5,1.15,.4,.7,1,0,.3,false,1),
 champion:HC('Champion','🏆',1.9,1.45,.35,.85,1,0,.5,false,1),
 thief:HC('Thief','🗡️',.7,.6,.85,.25,2.4,0,0,true,.5),
 rogue:HC('Rogue','🥷',.8,.8,.85,.3,2.7,0,0,true,.6),
 assassin:HC('Assassin','🔪',.8,1.5,.9,.35,3,0,0,true,.9),
 mage:HC('Mage','🔮',.6,1.7,.5,.4,1,0,.3,false,1),
 wizard:HC('Wizard','🧙',.65,2.3,.5,.45,1,0,.3,false,1,{aoe:AOE('Fireball',4,.55)}),
 archmage:HC('Archmage','🌟',.8,3,.5,.5,1,0,.3,false,1,{aoe:AOE('Fireball',6,.55)}),
 scout:HC('Scout','🏹',.8,.9,.6,.4,1.5,0,0,false,1,{scout:1}),
 archer:HC('Archer','🎯',.9,1.25,.6,.45,1.5,0,0,false,1,{scout:1}),
 ranger:HC('Ranger','🦅',1,1.6,.55,.55,1.6,0,0,false,1,{scout:1}),
 priest:HC('Priest','📿',.8,.35,.15,.55,.5,2,0,false,1),
 cleric:HC('Cleric','⛑️',1,.6,.15,.7,.5,3.5,.3,false,1,{aoe:AOE('Smiting Aura',99,.8)}),
 paladin:HC('Paladin','✨',1.3,1,.2,.95,.6,4,1,false,1),
 archon:HC('Archon','👼',1.7,1.4,.15,.98,.5,6,1,false,1,{aoe:AOE('Smiting Aura',99,.5)})};
/* attack rate: ticks between one unit's blows (default 1). A unit strikes the moment it has an enemy in its room and its last blow is `rate` ticks old; slow strikers hit proportionally harder, so damage per tick stays the same. */
const HERO_RATE={champion:2,wizard:2,archmage:2,cleric:2,archon:2},MIN_RATE={ogre:2,troll:2,dragon:3};
const DEFAULT_HEROES=['warrior','thief','paladin'];
/* normalised parties of a level: L.wave.parties = [{name,hp,atk,heroes:[classes]|kind,split,spread,delay}], or the old wave:{hp,atk} = one party of a few heroes */
function waveParties(L){const w=L.wave||{hp:50,atk:5};
 return(w.parties||[{name:w.name||'Invaders',hp:w.hp,atk:w.atk,heroes:w.heroes}]).map((p,i)=>({name:p.name||'Party '+(i+1),hp:p.hp,atk:p.atk,heroes:p.heroes||(p.kind?Array(p.n||1).fill(p.kind):DEFAULT_HEROES),split:!!p.split,spread:p.spread!==undefined?!!p.spread:!!p.split,delay:p.delay||0,
  /* ---- heroes: levels ---- */hs:p.hs||null,know:p.know||null}))} // hs: per-hero specs {name,g,cls,lvl,ab,vet,hp,atk} and know: the party's remembered cells (heroes.js); absent in hand-made waves
function guardOf(p){if(p.guard!==undefined)return p.guard;const r=RAR[p.rarity||'common'].i,m=MIN[p.k]||{};return Math.max(r>=4?2:r>=2?1:0,m.guard||0)}
function lairHoard(p){return 2+3*RAR[p.rarity||'common'].i} // loot units (b) a lair's hoard adds to its room
const hsh=(a,b)=>((Math.imul(a+7,2654435761)^Math.imul(b+13,40503))>>>0)%1000;
/* the raid itself lives in raid.js (real time, positions, seconds): simulate() runs it headless and returns the result object documented in tools/RAID_API.md
   (old shape: win, summary, lootTotal, lootStolen, lootFrac, heroesDead, heroesEscaped, lairsDestroyed, hpLeft, init, log = events, seed). Deterministic in G. */
function simulate(opts){return Raid.run(opts)}
function invade(){
 if(G.result)return G.result;
 const r=simulate();r.round=G.run?G.run.round:0;
 if(G.run){r.kept=Math.max(0,r.lootTotal-r.lootStolen);G.run.score=(G.run.score||0)+r.kept;r.score=G.run.score} // every bit of loot you keep is score
 if(G.run){const pay=r.win?Math.max(0,r.kept-(r.fee||0)):0;/* perks: r.fee = gold the Demon Pact eats from the saved loot */G.run.purse=(G.run.purse||0)+pay-(G.run.paid||0);G.run.paid=pay;r.purse=G.run.purse} // kept loot of a WON raid buys perks; undo + send again never pays twice
 if(r.win&&G.run)r.income=roundIncome(r,G.run.round,G.run.gold);G.result=r;G.won=r.win;G.lost=!r.win;return r;
}
/* ---------- campaign: a run = many rounds ----------
   Round r: the player gets a deck of tiles (single + composite) and room-plan cards, builds, then invade() runs the raid. A win (lootFrac < maxLoss, or all heroes dead)
   lets the run continue with nextRound(); a loss ends the run (score = rounds survived). See tools/CAMPAIGN.md. Everything is deterministic in (seed, round). */
const CAMP={Nstart:6,income:10,incomeStep:2,tileCost:6,extraGrow:2,pocketRound:3,pocketMin:12,pocketMax:15,stdPlans:['skeleton','goblin','spikes'],seed:11};
/* The map of round r. Round 1 is an Nstart x Nstart square with the entrance on its bottom row. Every later round the main rectangle grows 1 on all four sides plus
   extraGrow more on one random side among north/east/west (never south, where the entrance is); from pocketRound on, a blob of 12-15 cells is also stuck onto the N, E or W edge.
   The cells under the 2x3 entrance staircase stay unbuildable for good. Deterministic in (seed, r). Returns {N (bounding square side), mask (N*N: 0 buildable, VOID, STAIRS),
   org (grid position of round 1's top-left cell: old coords shift by the change in org), entrance:{x,y}, grew:{side:0|1|3, pocket:{side,cells} | null} | null} */
function roundMap(r,seed){
 const n0=CAMP.Nstart,cells=new Set(),key=(x,y)=>x+','+y,ex=Math.floor(n0/2)-1,ey=n0-1;let x0=0,y0=0,x1=n0,y1=n0,grew=null;
 const fill=()=>{for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)cells.add(key(x,y))};fill();
 for(let k=2;k<=r;k++){
  const rnd=mulberry32((Math.imul(seed||CAMP.seed,6007)+Math.imul(k,977)+3)|0),side=[0,1,3][(rnd()*3)|0],X=CAMP.extraGrow;
  x0-=1+(side===3?X:0);x1+=1+(side===1?X:0);y0-=1+(side===0?X:0);y1+=1;fill();grew={side,pocket:null};
  if(k<CAMP.pocketRound)continue;
  const ps=[0,1,3][(rnd()*3)|0],size=CAMP.pocketMin+((rnd()*(CAMP.pocketMax-CAMP.pocketMin+1))|0);
  const out=(x,y)=>y<y1-1&&(ps===0?y<y0:ps===1?x>=x1:x<x0);
  const along=(a,b)=>a+2+((rnd()*Math.max(1,b-a-4))|0);
  let sx=ps===0?along(x0,x1):ps===1?x1:x0-1,sy=ps===0?y0-1:along(y0,y1);
  while(cells.has(key(sx,sy))){sx+=DIRS[ps][0];sy+=DIRS[ps][1]} // an older pocket is there: stick out beyond it
  const blob=new Map([[key(sx,sy),[sx,sy]]]);
  while(blob.size<size){const front=new Map();
   for(const[x,y]of blob.values())for(const[dx,dy]of DIRS){const a=x+dx,b=y+dy,q=key(a,b);if(!out(a,b)||blob.has(q)||cells.has(q))continue;const f=front.get(q);if(f)f.n++;else front.set(q,{p:[a,b],n:1})}
   if(!front.size)break;const q=pick(rnd,[...front].map(([q,f])=>[q,f.n*f.n*f.n]));blob.set(q,front.get(q).p)} // favour filled-in shapes over thin tendrils
  for(const q of blob.keys())cells.add(q);grew.pocket={side:ps,cells:blob.size}}
 const pts=[...cells].map(q=>q.split(',').map(Number)),minx=Math.min(...pts.map(p=>p[0])),miny=Math.min(...pts.map(p=>p[1])),
  w=Math.max(...pts.map(p=>p[0]))-minx+1,h=Math.max(...pts.map(p=>p[1]))-miny+1,N=Math.max(w,h),ox=((N-w)>>1)-minx,oy=((N-h)>>1)-miny,mask=Array(N*N).fill(VOID);
 for(const[x,y]of pts)mask[(y+oy)*N+x+ox]=(x===ex||x===ex+1)&&y>ey&&y<=ey+3?STAIRS:0;
 return{N,mask,org:{x:ox,y:oy},entrance:{x:ex+ox,y:ey+oy},grew}}
const roundN=(r,seed)=>roundMap(r,seed).N;
const roundDeck=r=>r===1?20:Math.min(26,14+r);                           // base deck size (extra tiles are bought with gold)
const roundMaxRar=r=>Math.min(4,Math.floor((r+1)/2));                    // rarity cap of dealt plan cards
const roundMaxLoss=r=>Math.max(1,11-r)/10; // you lose if this share is looted: r1 100%, r2 90%, ... down to a 10% floor (r10+)
/* hero chains: higher tier = rarer, appears later. Healer chain priest > cleric > paladin > archon. */
const CHAINS={warrior:['warrior','knight','champion'],berserker:['berserker'],thief:['thief','rogue','assassin'],mage:['mage','wizard','archmage'],archer:['scout','archer','ranger'],healer:['priest','cleric','paladin','archon']};
const WAVE_K={hp:40,atk:4,growth:.22,r1:1.4,r2:1.1}; // per-hero party hp/atk at round 1, and growth per round
/* waves(round,seed) -> {name,hp,atk,parties:[{name,hp,atk,heroes:[class ids],split,spread,delay}]} (hp/atk totals are display sums). No Math.random. */
function waves(round,seed){
 /* ---- heroes: levels ---- */if(typeof Heroes!=='undefined')return Heroes.wave(round,seed); // named heroes with levels 1-6, abilities, promotion (heroes.js); the tier ladder below is the fallback before heroes.js is loaded
 const rnd=mulberry32(((seed||0)*7919+round*104729+17)|0),pw=(1+WAVE_K.growth*(round-1))*(round===1?WAVE_K.r1:round===2?WAVE_K.r2:1);
 const maxT=Math.min(3,1+Math.floor((round-1)/3)),healT=Math.min(4,1+Math.floor(round/2.5));
 const tier=(chain,cap)=>{const top=Math.min(CHAINS[chain].length,cap)-1;let t=top;if(top>0&&rnd()<.4)t=Math.floor(rnd()*top);return CHAINS[chain][t]};
 const spec=[];
 if(round===1)spec.push({name:'scouting party',heroes:['scout','thief']});
 else if(round===2)spec.push({name:'raiding party',heroes:['warrior','thief','priest']});
 else{
  const A=[tier('warrior',maxT),tier('healer',healT)];if(round>=4)A.push(maxT>1?CHAINS.mage[maxT-1]:'mage');if(round>=5)A.unshift('berserker'); // area attackers join from here onif(round>=8)A.push(tier('healer',healT));
  spec.push({name:'vanguard',heroes:A});
  const B=[tier('thief',maxT),tier('archer',maxT)];if(round>=7)B.push(tier('thief',maxT));
  spec.push({name:'cutpurses',heroes:B,split:true,delay:3});
  if(round>=6){const C=[healT>=4?'archon':'cleric',tier('mage',maxT),tier('warrior',maxT)];if(round>=9)C.push(tier('archer',maxT));spec.push({name:'zealots',heroes:C,delay:6,spread:true})}
 }
 const parties=spec.map(p=>{const n=p.heroes.length;return{name:p.name,hp:Math.round(n*WAVE_K.hp*pw),atk:Math.round(n*WAVE_K.atk*pw*100)/100,heroes:p.heroes,split:!!p.split,spread:p.spread!==undefined?p.spread:!!p.split,delay:p.delay||0}});
 return{name:parties.length>1?parties.length+' hostile parties':parties[0].name,hp:parties.reduce((a,p)=>a+p.hp,0),atk:Math.round(parties.reduce((a,p)=>a+p.atk,0)*100)/100,parties};
}
/* the level object (L) of round r: N, map, deck, plans (starting offer, round 1 only), wave, maxLoss, vault, start layout (round 1 only) */
function roundLevel(r,seed,solo){
 const map=roundMap(r,seed||CAMP.seed),N=map.N;
 return{name:'Round '+r,round:r,N,map,deck:roundDeck(r),seed:(seed||CAMP.seed)+r*131,runSeed:seed||CAMP.seed,plans:[],maxRar:roundMaxRar(r),
  vault:60+20*(r-1),maxLoss:roundMaxLoss(r),wave:waves(r,seed||CAMP.seed),exits:0,
  start:r===1||solo?[{x:map.entrance.x,y:map.entrance.y,e:[0,0,'entrance','w'],s:NO},{x:map.entrance.x+1,y:map.entrance.y,e:[0,0,'entrance',0],s:NO}]:[]}} // the two tiles behind the gateway
/* income of a won round: base (income + step*round) plus bonus % = % of loot that remained. Gold buys tiles for the next round (tileCost each), the rest carries over. */
function roundIncome(res,round,carry){
 const base=CAMP.income+CAMP.incomeStep*round,bonusPct=Math.round(100*(1-res.lootFrac)),gold=base+Math.floor(base*bonusPct/100),total=gold+(carry||0),tiles=Math.floor(total/CAMP.tileCost);
 return{base,bonusPct,gold,carried:carry||0,total,tiles,leftover:total-tiles*CAMP.tileCost}}
/* Build round r. carry = previous G (carry-over) or null (fresh). extra = bought extra tiles. */
function buildRound(round,seed,carry,extra,presetIndex){
 const L=roundLevel(round,seed,presetIndex!==undefined),rnd=mulberry32(L.seed*31+7),N=L.N,deck=genDeck(rnd,L,L.deck+(extra||0)),ng={
  L,N,mask:L.map.mask.slice(),org:L.map.org,grid:Array(N*N).fill(null),deck,cur:null,hist:[],won:false,lost:false,result:null,dismissed:false,levelIndex:presetIndex!==undefined?presetIndex:round-1,bump:0,noHist:false,
  plans:[],placed:[],pending:[],draws:0,recalled:[],inv:[],perkLost:[],
  run:{seed:L.runSeed,round,survived:round-1,gold:0,purse:0,paid:0,uid:0,shopDone:!carry,offset:{dx:0,dy:0},grew:null,income:null,boughtTiles:extra||0,over:false,vets:[]}};
 if(carry){
  const ox=ng.org.x-carry.org.x,oy=ng.org.y-carry.org.y; // the map grew around the dungeon: every old coordinate shifts by (ox,oy)
  for(let i=0;i<carry.N*carry.N;i++){const t=carry.grid[i];if(t)ng.grid[((i/carry.N|0)+oy)*N+(i%carry.N)+ox]=Object.assign({},t,{e:t.e.slice(),s:t.s.slice()})}
  /* what the raid took for good (result.lost, raid.js): broken eggs, a Lich whose phylactery was smashed (with the relic itself) */
  const gone=carry.result&&carry.result.lost||[],stay=carry.placed.filter(q=>!gone.some(l=>l.pi===q.pi)),shift=i=>((i/carry.N|0)+oy)*N+(i%carry.N)+ox;
  ng.gone=gone.map(l=>l.why);ng.run.smashed=(carry.run.smashed||[]).concat(gone.filter(l=>l.relic).map(l=>l.relic));
  for(const l of gone)if(l.cell!==undefined&&ng.grid[shift(l.cell)]){const t=ng.grid[shift(l.cell)]=Object.assign({},ng.grid[shift(l.cell)]);delete t.relic}
  ng.plans=stay.map(q=>carry.plans[q.pi]); // built rooms persist; the offer is drawn afresh each round
  ng.placed=stay.map((q,i)=>{const o={pi:i,offer:q.offer,hid:q.hid,rect:Object.assign({},q.rect,{x:q.rect.x+ox,y:q.rect.y+oy})};if(q.egg)o.egg=q.egg;if(q.at!==undefined)o.at=shift(q.at);return o});
  ng.inv=(carry.inv||[]).map(c=>c.on&&c.on.cell!==undefined?{uid:c.uid,id:c.id,on:{cell:((c.on.cell/carry.N|0)+oy)*N+(c.on.cell%carry.N)+ox,d:c.on.d}}:c.on&&c.on.rc!==undefined?{uid:c.uid,id:c.id,on:{rc:((c.on.rc/carry.N|0)+oy)*N+(c.on.rc%carry.N)+ox}}:c); // door cells and room-card cells shift with the map
  ng.draws=carry.draws||0;
  Object.assign(ng.run,{score:carry.run.score||0,purse:carry.run.purse||0,uid:carry.run.uid||0,gold:carry.run.gold,offset:{dx:ox,dy:oy},grew:L.map.grew,history:(carry.run.history||[]).slice()})
  /* ---- heroes: levels ---- */if(typeof Heroes!=='undefined'){ng.run.vets=Heroes.carry(carry,ox,oy,N);if(ng.run.vets.length)L.wave=Heroes.mergeVets(L.wave,ng.run.vets,round,L.runSeed)}} // escaped heroes of the won raid return (knowledge cells shifted like perk cards)
 else{for(const st of L.start)ng.grid[st.y*N+st.x]={e:st.e.slice(),s:st.s.slice()};ng.run.history=[]}
 L.lootRange=lootRange(L.deck+(extra||0),round); // loot units this round's deck is guaranteed to hold (see balanceLoot)
 G=ng;
 setOffer(L.plans.length?L.plans:drawOffer());
 ng.recycled=0;ng.found=null;ng.relicSite=placeRelicTile(mulberry32(L.seed*53+11));
 advance();analyze();return G}
/* ---- public campaign API ---- */
function newRun(seed){return buildRound(1,seed||CAMP.seed,null,0)}            // round 1 of a fresh run -> G
function runStatus(){const r=G.run,res=G.result;return{round:r.round,over:!!(res&&!res.win),won:!!(res&&res.win),score:r.round-1+(res&&res.win?1:0),income:res&&res.win?res.income:null}}
/* after a WON raid: carry the dungeon into the next round. Returns the new G (also assigned to the global G) or null if no result / lost. */
function nextRound(){
 if(!G||!G.result||!G.result.win)return null;
 const inc=G.result.income||roundIncome(G.result,G.run.round,G.run.gold),old=G,round=old.run.round+1;
 const ng=buildRound(round,old.run.seed,old,inc.tiles);
 ng.run.gold=inc.leftover;ng.run.income=inc;ng.run.history.push({round:round-1,lootFrac:Math.round(old.result.lootFrac*1000)/1000,income:inc.gold,heroesDead:old.result.heroesDead});
 return ng}
const LEVELS=[1,2,3,4,5,6,7,8].map(r=>roundLevel(r,CAMP.seed,true)); // standalone round presets for newGame(i): round i+1 with an entrance and a fresh deck (no carry-over)
if(typeof module!=='undefined')module.exports={};
