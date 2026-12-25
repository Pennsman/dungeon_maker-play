'use strict';
/* enemies.js: the minion taxonomy (type, size), the newer enemy kinds with their lair plans, the Closing Walls trap, and the generic
   status mechanics of the raid engine (stun, slow, burn, knockback, dodge, lifesteal, flying, ghosting through walls, hidden ambushers).
   Loaded after core.js (MIN, PLANS, NEWPLANS, POOL, SMALL, TR) and enemydata.js (ENEMY_DATA) and before raid.js. No DOM, no Math.random: the engine passes its seeded rnd.
   How to add a kind / how statuses work: tools/ENEMIES.md. */
var Enemies=(function(){
/* ================= data ================= */
/* The names, types, numbers, ability texts and lairs of every enemy live in enemydata.js (global ENEMY_DATA, edited on enemies.html). This file holds how they behave.
   THEMES: the enemy types players see. A type is a theme only: no shared stats or rules hang on it (perk cards and the engine use the hidden KIN type and the size). */
const DATA=ENEMY_DATA,THEMES={};for(const t of DATA.types)THEMES[t.id]={n:t.name,col:t.color};
const TYPES=['beast','undead','goblinoid','giant','demon','ooze','monster','dragon'],SIZES=['small','medium','large'];
/* the hidden type per kind (perks and the engine: undead, beasts that stay home...). Kinds not listed are plain monsters */
const KIN={skeleton:'undead',ghost:'undead',vampire:'undead',wisp:'undead',banshee:'undead',ghoul:'undead',gravecaller:'undead',lich:'undead',drake:'dragon',goblin:'goblinoid',sniper:'goblinoid',shaman:'goblinoid',ogre:'giant',troll:'giant',dragon:'dragon',imp:'demon',cube:'ooze',slime:'ooze',drip:'ooze',greatslime:'ooze',midslime:'ooze',
 rat:'beast',bat:'beast',wolf:'beast',spider:'beast',minotaur:'beast',kraken:'beast',bear:'beast',basilisk:'beast',chimera:'beast',hydra:'beast'};
/* MIN: hp1 = HP of one minion exactly as written, atk = attack per second (one blow = atk x rate); lairSpec multiplies both by MINION_BUFF.
   The first lair gives the kind its footprint and needs. look = the kind whose body a new enemy borrows until it has its own model (actors.js) */
for(const d of DATA.enemies){const l=d.lairs[0]||{w:2,h:2,need:{},per:4,extra:0,prop:''},need={};for(const k of SKEYS)if(l.need[k])need[k]=l.need[k];
 MIN[d.id]={name:d.name,icon:d.icon,w:l.w,h:l.h,need,hp1:d.hp,atk:d.atk,guard:1,per:l.per,cap:l.extra,prop:l.prop,type:KIN[d.id]||'monster',size:d.size,theme:d.type||null};if(d.many)MIN[d.id].many=d.many;if(d.look)MIN[d.id].look=d.look;MIN_RATE[d.id]=d.rate}
for(const k in MIN)if(MIN[k].size==='small'&&!SMALL.includes(k))SMALL.push(k); // Bunk Room and other 'small minion' rules
/* engine stats per kind (raid.js AK has the five originals): wind-up = dur*su s, r body radius, the mechanics (see SPEC fields in tools/ENEMIES.md).
   speed (walk factor = speed/1.5) and rate (s between blows) come from enemydata.js */
const SPEC={
 imp:{dur:.5,su:.5,r:.09,burn:{dps:1,dur:3}},
 rat:{dur:.45,su:.5,r:.07,dodge:.5},
 bat:{dur:.45,su:.5,r:.07,fly:true,flutter:.05},
 wolf:{dur:.55,su:.55,r:.12},
 spider:{dur:.6,su:.55,r:.14,web:{rng:3.5,min:.7,cd:7,slow:.5,dur:4,wind:.5}},
 mimic:{dur:.6,su:.5,r:.14,hide:true,grab:2,smart:false},
 ghost:{dur:.8,su:.55,r:.1,ghost:true,dodge:.5,fly:true},
 minotaur:{dur:.95,su:.58,r:.2,charge:{min:1.6,spd:2.2,mult:2,kb:.9,stun:1,cd:8},smart:false},
 cube:{dur:1.1,su:.6,r:.3,engulf:{stun:2.5,gold:15},smart:false},
 medusa:{dur:.8,su:.55,r:.11,gaze:{rng:4,min:0,cd:7,stun:3,wind:.6}},
 /* Undead. coffin / phyl: see stepVampire and stepLich; once = its lair never brings it back by itself */
 vampire:{dur:.55,su:.5,r:.13,leech:.5,smart:false,once:true,coffin:{flee:.25,heal:.04,fly:2.2}},
 wisp:{dur:.5,su:.5,r:.07,ghost:true,dodge:.5,fly:true,leech:1},
 banshee:{dur:.7,su:.55,r:.11,ghost:true,fly:true,scream:{cd:12,rng:4,stun:2.5}},
 ghoul:{dur:.5,su:.5,r:.12,smart:false,eat:{at:.6,heal:.5,chew:1.5,cd:6}},
 gravecaller:{dur:1,su:.6,r:.12,calm:1,raise:{k:'skeleton',cd:6,max:4}},
 lich:{dur:1,su:.6,r:.13,ranged:'bolt',rng:4,smart:false,once:true,sweep:{name:'Soul Blast',hits:3,share:.7},phyl:{hp:90,wait:6,loss:.1,max:9}},
 /* Draconic. blood = it drank the silver blood: its blows carry the dragon's element (ELEMENTS); everyone else of the type only gets the resistance */
 devotee:{dur:.6,su:.55,r:.1,earn:1.5},
 bloodspeaker:{dur:.9,su:.6,r:.11,ranged:'bolt',rng:3.5,blood:true,mend:{cd:6,hp:10}},
 scaleguard:{dur:.75,su:.55,r:.15,armor:2,blood:true},
 egg:{dur:.5,su:.5,r:.12,calm:2,smart:false,shell:true},
 drake:{dur:1.1,su:.55,r:.22,ranged:'fire',rng:2.2,blood:true},
 /* Murk */
 slime:{dur:.7,su:.55,r:.12,ooze:{r:1.3,slow:.5,dur:4}},
 gloom:{dur:.5,su:.5,r:.08,shade:{lit:.15,dark:.5}},
 dustdevil:{dur:.6,su:.5,r:.12,fly:true,flutter:.04,gust:{miss:.5}},
 drip:{dur:.65,su:.55,r:.13,hide:true,grab:1,smart:false,drop:{creep:1.1,mult:2,miss:.35,dur:4}},
 hunter:{dur:1,su:.58,r:.21,kb:.5,snuff:{miss:.5}},
 greatslime:{dur:1.1,su:.6,r:.3,smart:false,sweep:{name:'Slime Wave',hits:3,share:1},sticky:{slow:.6,dur:3},split:{k:'midslime',n:2}},
 midslime:{dur:.9,su:.58,r:.2,smart:false,sticky:{slow:.7,dur:2.5},split:{k:'slime',n:2}},
 /* Beasts */
 bear:{dur:.8,su:.55,r:.2,rage:{at:.5,mult:1.5}},
 basilisk:{dur:.8,su:.55,r:.2,petrify:{cd:15,wind:.6}},
 chimera:{dur:.85,su:.55,r:.26,smart:false,burn:{dps:3,dur:3},sweep:{name:'Three Heads',hits:2,share:1},charge:{min:1.6,spd:1.9,mult:1.5,kb:.7,stun:.8,cd:9}},
 hydra:{dur:1,su:.55,r:.3,smart:false,regen:2,heads:{n:3,max:5,share:1}},
 /* Horde */
 snapjaw:{dur:.5,su:.5,r:.12,latch:true},
 sniper:{dur:.9,su:.68,r:.09,ranged:'arrow',rng:4.5},
 shaman:{dur:.9,su:.6,r:.09,ranged:'bolt',rng:3.5,hex:{slow:.7,dur:2.5},mob:1.3},
 crawler:{dur:1.2,su:.6,r:.3,smart:false,sweep:{name:'Flailing Scrap',hits:2,share:1},charge:{min:1.6,spd:2,mult:1.5,kb:1,stun:1,cd:10},crew:{k:'goblin',n:4}},
 kobold:{dur:.5,su:.5,r:.08},
 kraken:{dur:.9,su:.6,r:.3,sweep:{name:'Tentacles',hits:2,share:1},smart:false}, // perks batch B
 dragon:{blood:true},
 // the originals: only their mechanics (their animation stats stay in raid.js AK)
 ogre:{sweep:{name:'Sweep',hits:2,share:1},kb:.8},
 troll:{regen:1,rock:{rng:3.5,min:1.2,stun:1.5,hits:4,share:1,wind:.7}}};
const BASE={skeleton:{dur:.75,su:.55,r:.1},goblin:{dur:.5,su:.5,r:.09},ogre:{dur:1.05,su:.6,r:.22},troll:{dur:.95,su:.58,r:.22},dragon:{dur:1.3,su:.55,r:.3}}, // kinds whose animation stats raid.js already has (here for the enemies that borrow their body)
 SPEED={},ABOUT={};
for(const d of DATA.enemies){SPEED[d.id]=d.speed;ABOUT[d.id]=d.ability;if(!BASE[d.id]&&!SPEC[d.id]){const b=BASE[d.look]||SPEC[d.look]||BASE.skeleton;SPEC[d.id]={dur:b.dur,su:b.su,r:b.r}}} // a new enemy: plain blows until its ability is built here
/* the dragon's element. Everyone of the Draconic type shares the resistance (res); those with the blood also carry the element in their blows (hit).
   hide = tint of the dragon itself [colour, amount] (null = the model's own red), col = colour of its breath and of the tint on its followers */
const ELEMENTS={
 fire:{n:'Fire',icon:'🔥',col:'#ff6a1a',hide:null,res:'takes half damage from fireballs',hit:'sets heroes on fire: 2 damage per second for 3 s'},
 lightning:{n:'Lightning',icon:'⚡',col:'#7ac8ff',hide:['#3a6ae0',.7],res:'takes half damage from magic bolts',hit:'arcs to one more hero nearby for half damage'},
 ice:{n:'Ice',icon:'❄️',col:'#a8e8ff',hide:['#5fb8ea',.75],res:'takes half damage from arrows',hit:'slows heroes to 60% speed for 2 s'},
 shadow:{n:'Shadow',icon:'🌑',col:'#a060ff',hide:['#1a1436',.9],res:'dodges a fifth of all attacks',hit:'clouds heroes\' eyes: they miss 30% of their blows for 3 s'},
 venom:{n:'Venom',icon:'☣️',col:'#8aff3a',hide:['#3a9a2a',.7],res:'poisons whoever strikes it up close',hit:'poisons heroes'},
 gold:{n:'Gold',icon:'🪙',col:'#ffd040',hide:['#ffc23a',.45],res:'takes 1 less damage from every hit',hit:'knocks up to 5 gold out of a hero\'s bag, back onto your floor'}};
const elementText=el=>{const e=ELEMENTS[el];return e?`${e.icon} ${e.n}: every Draconic creature in the dungeon ${e.res}. A blow from one with the blood ${e.hit}.`:''};
/* how a lair's creatures are dressed: [tint, amount, scale] or null. el = the element of the dungeon's dragon, if there is one (game.js, ui.js, plans.html) */
const lookOf=(p,el)=>{if(!p||p.type!=='lair')return null;const e=ELEMENTS[p.element||el];
 if(p.k==='dragon')return e&&e.hide?[e.hide[0],e.hide[1],p.element==='gold'?1.15:1.05]:['#000000',0,1.05];
 if(p.k==='drake')return e&&e.hide?[e.hide[0],e.hide[1],.66]:e?['#000000',0,.66]:['#c8d4e6',.7,.66];
 return e&&(MIN[p.k]||{}).theme==='dragons'&&p.k!=='egg'?[e.col,.16,1]:null};
/* put that dress on an actor (actors.js), and give a breath, bolt or spark the colour of the element */
const dress=(a,p,el)=>{const d=lookOf(p,el),e=ELEMENTS[p&&p.element||el];if(d){if(d[1])a.tint(d[0],d[1]);if(d[2]!==1){a.group.scale.multiplyScalar(d[2]);a.height*=d[2];a.radius*=d[2]}}if(e&&d&&!(p.k==='dragon'||p.k==='drake')||e&&e.hide)a.elCol=d?e.col:null;return a};
/* lair plans, and the Closing Walls trap. A lair is dealt as a card only if `dealt`; the starter lairs (CAMP.stdPlans) are in every hand's pool while they stay common */
const NEWPLANS2=[
 TR('closing_walls','Closing Walls','🗜️',1,2,{},'rare',{site:'hall',en:'walls',dps:5,dur:5,rearm:15,slow:.5,dmg:25,prop:'two spiked walls on rails',
  desc:'Needs a hallway: 2 or more tiles in a line with walls on both long sides. When a hero steps in, the walls grind shut for 5 s: 5 damage per second to every hero inside, who also move at half speed. The walls reset 15 s later.'})];
for(const d of DATA.enemies)for(const l of d.lairs){const need={};for(const k of SKEYS)if(l.need[k])need[k]=l.need[k];
 const p={id:l.id,type:'lair',k:d.id,name:l.name,icon:l.icon,w:l.w,h:l.h,need,rarity:l.rarity,desc:'',n:l.count,per:l.per,cap:l.extra,prop:l.prop};if(l.hp)p.hp1=l.hp;if(l.atk)p.atk=l.atk;if(l.look)p.look=l.look;
 if(l.element)p.element=l.element;if(l.hatches)p.hatches=l.hatches;const sp=SPEC[d.id]||{};if(sp.coffin)p.anchor='coffin';if(sp.phyl)p.anchor='relic'; // core.js: the dragon, its eggs, coffins and phylacteries
 const std=CAMP.stdPlans.indexOf(l.id);if(std>=0&&(!l.dealt||l.rarity!=='common'))CAMP.stdPlans.splice(std,1);
 if(l.dealt&&!CAMP.stdPlans.includes(l.id))NEWPLANS2.push(p);else PLANS[p.id]=p}
for(const p of NEWPLANS2){NEWPLANS.push(p);PLANS[p.id]=p;POOL.push(p.id)}
const kindInfo=k=>{const m=MIN[k]||{};return{type:m.type||'monster',size:m.size||'medium',theme:m.theme?Object.assign({id:m.theme},THEMES[m.theme]):null,about:ABOUT[k]||''}};

/* ================= the per-raid mechanics =================
   attach(R, api) is called once by Raid.create(). api = engine internals (see raid.js '---- enemies ----' block). Returns the hook object raid.js calls:
   dress(m) ready() step() held(u) pre(u,t) hit(u,tgs,d) loot(h,rid) respawn(m)   and the status API for perks: stun slow burn knock heal reveal spawn */
function attach(R,api){
 const ev=api.ev,rnd=api.rnd,M=api.M,H=api.H,now=api.now,M_max=Math.max,M_min=Math.min,hyp=Math.hypot,r1=v=>Math.round(v*10)/10,r2=v=>Math.round(v*100)/100,rd=Math.round;
 let on=false;const shots=[],walls=[],mech=[],shamans=[],devils=[],hunters=[],dark=new Set()/* rooms a Blind Hunter has emptied of light */,cureT=new Map(),fxu=new Set(),lit=[],EL=typeof dragonEl==='function'?dragonEl():null,marks=[]/* coffins and phylacteries heroes can smash */,eaten=new Map(); // mech = units with a kind mechanic; fxu = units with a live status
 const fxOf=u=>u.fx||(u.fx={stun:0,slowK:1,slowU:0,burnD:0,burnU:0,burnN:0,burnOn:false,blindU:0,blindP:0,stone:false,stoneT:0,rootU:0,slowWhy:'',kbx:0,kbz:0,kbT:0});
 /* ---- the status API (seconds). Every status ends by itself; none stack: a new one keeps the stronger / longer ---- */
 const stun=(u,s,by,why)=>{if(!u.alive)return;const f=fxOf(u),T=now();if(T+s>f.stun)f.stun=T+s;u.swing=null;if(u.anim!=='die')api.setAnim(u,'hit',M_min(.6,s));fxu.add(u);on=true;ev('status',{who:u.id,k:why||'stun',dur:r2(s),by:by?by.id:null})};
 const slow=(u,k,s,by,why)=>{if(!u.alive)return;const f=fxOf(u),T=now();if(T>=f.slowU||k<=f.slowK){f.slowK=k;f.slowWhy=why||'slow'}f.slowU=M_max(f.slowU,T+s);fxu.add(u);on=true;ev('status',{who:u.id,k:why||'slow',dur:r2(s),mult:k,by:by?by.id:null})};
 const burn=(u,dps,s,by)=>{if(!u.alive||u.el==='fire')return;const f=fxOf(u),T=now();if(T>=f.burnU)f.burnN=T+1;f.burnD=M_max(dps,T<f.burnU?f.burnD:0);f.burnU=M_max(f.burnU,T+s);fxu.add(u);on=true;
  if(!f.burnOn){f.burnOn=true;ev('status',{who:u.id,k:'burn',dur:r2(s),dps,by:by?by.id:null})}};
 /* a blinded unit misses each blow with chance p. quiet = no event (an aura refreshing itself) */
 const blind=(u,p,s,by,why)=>{if(!u.alive)return;const f=fxOf(u),T=now(),was=T<f.blindU;f.blindP=was?M_max(f.blindP,p):p;f.blindU=M_max(f.blindU,T+s);fxu.add(u);on=true;if(!was)ev('status',{who:u.id,k:why||'blind',dur:r2(s),by:by?by.id:null})};
 const roomIsLit=r=>r<0||dark.has(r)?false:lit[r]===undefined?(lit[r]=roomLit(G.an.rooms[r])):lit[r];
 const knock=(u,fx,fz,dist,by)=>{if(!u.alive||dist<=0)return;let dx=u.x-fx,dz=u.z-fz;const l=hyp(dx,dz)||1;dx/=l;dz/=l;const f=fxOf(u),D=.25;f.kbx=dx*dist/D;f.kbz=dz*dist/D;f.kbT=D;fxu.add(u);on=true;
  ev('status',{who:u.id,k:'knock',dist:r2(dist),by:by?by.id:null})};
 const heal=(u,a,why)=>{if(!u.alive||a<=0||u.hp>=u.max)return 0;const g=M_min(a,u.max-u.hp);u.hp+=g;if(why)ev('drain',{who:u.id,amount:r1(g),hp:rd(u.hp),why});return g};
 /* stone: no countdown, only a healer's cleansing ends it */
 const stoned=u=>u.fx!==null&&u.fx.stone,rooted=u=>u.fx!==null&&now()<u.fx.rootU;
 const petrify=(u,by)=>{if(!u.alive||stoned(u))return;const f=fxOf(u);f.stone=true;f.stoneT=now();u.swing=null;u.tgt=null;u.tgtId=null;api.setAnim(u,'hit',.4);fxu.add(u);on=true;ev('status',{who:u.id,k:'petrify',dur:0,by:by?by.id:null})};
 /* raid.js, once per step for every healer: every CURE_CD s it cleanses one hero in its room of every curse, poison, fire, web and slow (not of being held or knocked about) */
 const CURE_CD=8,CURABLE=['slow','web','hex','chill'];
 const canCure=h=>h.alive&&!h.out&&h.c&&h.c.heal>0&&!h.hush&&!stoned(h);
 const cure=h=>{const T=now();if(!canCure(h)||h.room<0||T<(cureT.get(h.id)||0)||(h.fx!==null&&T<h.fx.stun))return;let t=null,b=0;
  for(const x of H){if(!api.inside(x)||x.room!==h.room||x===h&&stoned(h))continue;const f=x.fx,v=f!==null&&f.stone?(T-f.stoneT>=1.5?9:0):(x.poisonLeft>0?3:0)+(f!==null?(T<f.burnU?2:0)+(T<f.slowU&&CURABLE.includes(f.slowWhy)?1.5:0)+(T<f.blindU?1:0):0);if(v>b){b=v;t=x}}
  if(!t)return;cureT.set(h.id,T+CURE_CD);const f=t.fx,was=stoned(t);t.poisonLeft=0;t.poisoned=false;if(f!==null){f.stone=false;f.burnU=0;f.burnD=0;f.burnOn=false;f.blindU=0;if(CURABLE.includes(f.slowWhy))f.slowU=0}
  ev('cleanse',{who:h.id,target:t.id,room:h.room,stone:was})};
 const held=u=>{if(u.ab!==null&&u.ab.eat)return true;const f=u.fx;if(f===null||!(f.stone||now()<f.stun))return false;if(u.swing)u.swing=null;return true};
 /* damage from a mechanic (not a normal blow): heroes may die ('why'), minions may fall */
 const hurt=(u,d,by,why)=>{if(!u.alive)return 0;if(u.side==='h'){api.hurtH(u,d,why||'monster');if(u.alive&&by)api.onHit(u,by)}else if(u.side==='m'){d=api.hurtM(u,d);api.fallM(u,why||'hero')}return d};
 /* ---- kinds ---- */
 const dress=m=>{const s=SPEC[m.k];if(SPEED[m.k])m.kf=SPEED[m.k]/1.5;if(!s)return;if(s.calm)m.calm=s.calm;if(s.armor)m.armor=s.armor;if(s.coffin)m.guard=2;if(EL&&MIN[m.k].theme==='dragons'){m.el=EL;if(EL==='gold')m.armor=(m.armor||0)+1}on=true;m.mech=s;m.ab={used:false,next:0,charging:false,grab:false,regT:1,sum:0,rage:false,heads:0};mech.push(m);
  if(!BASE[m.k]){m.dur=s.dur;m.su=s.su;m.r=s.r}
  if(s.dodge)m.dodge=s.dodge;if(s.fly)m.fly=true;if(s.ghost)m.mode=3;if(s.smart===false)m.smart=false;
  if(s.ranged){m.ranged=s.ranged;m.rng=s.rng}if(s.mob)shamans.push(m);if(s.gust)devils.push(m);if(s.snuff)hunters.push(m);if(s.shade)m.dodge=roomIsLit(m.home)?s.shade.lit:s.shade.dark;
  if(s.heads){m.ab.heads=s.heads.n;m.aoe={name:'Many Heads',hits:s.heads.n,share:s.heads.share}}
  if(m.el==='shadow')m.dodge=M_max(m.dodge,.2);
  if(s.sweep&&!m.aoe)m.aoe=Object.assign({},s.sweep);
  if(s.hide){m.hid=true;m.visible=false}};
 const ready=()=>{for(const m of mech)if(m.mech.hide){const l=api.lairs[m.lair];if(!l)continue;const q=l.rect,n=m.mech.drop?l.mins.length:1,k=n>1?(l.mins.indexOf(m)+.5)/n-.5:0,x=q.x+q.w/2+(q.w>=q.h?k*q.w:0),z=q.y+q.h/2+(q.w>=q.h?0:k*q.h);m.x=m.px=x;m.z=m.pz=z;m.homePt={x,z};m.yaw=0}else if(m.mech.coffin||m.mech.phyl)bury(m)};
 const reveal=(m,by)=>{if(!m.hid||!m.alive)return;m.hid=false;m.visible=true;m.ab.grab=true;ev('reveal',{who:m.id,room:m.room,by:by?by.id:null,x:r2(m.x),z:r2(m.z)});if(!by||!api.inside(by))return;api.engage(m,by,'hit',true);
  const dr=m.mech.drop;if(dr&&hyp(by.x-m.x,by.z-m.z)<1.2){m.ab.grab=false;const d=api.takeHit(by,r1(m.atk*m.rate*api.multAt(m.room)*dr.mult));ev('attack',{who:m.id,target:by.id,room:m.room,dmg:d,hp:M_max(0,rd(by.hp)),aoe:'Drop'}); // it lands on their head
   if(by.hp<=0)api.killHero(by,'monster');else{api.onHit(by,m);stun(by,m.mech.grab,m,'splat');blind(by,dr.miss,dr.dur,m)}}};
 const respawn=m=>{if(!m.mech)return;m.ab.eat=null;m.ab.used=false;m.ab.charging=false;m.ab.sum=0;m.ab.next=0;m.ab.latch=null;m.fx=null;if(m.ab.rage){m.ab.rage=false;m.atk/=m.mech.rage.mult}
  if(m.mech.heads&&m.ab.heads!==m.mech.heads.n){m.ab.heads=m.mech.heads.n;m.aoe.hits=m.ab.heads;ev('heads',{who:m.id,n:m.ab.heads})}if(m.mech.hide){m.hid=true;m.visible=false;m.x=m.px=m.homePt.x;m.z=m.pz=m.homePt.z}};
 /* a summoned minion (vampire bats): a lair-less minion that fights at once and never respawns */
 const spawn=(by,k,n,hpK,why)=>{const out=[],mk=MIN[k];for(let i=0;i<n;i++){const a=i/n*6.283+rnd(),x0=by.x+Math.cos(a)*.35,z0=by.z+Math.sin(a)*.35,clear=api.sees(by,{x:x0,z:z0}),x=clear?x0:by.x,z=clear?z0:by.z,
   m=api.mkMinion({id:'m'+M.length,lair:-1,k,name:mk.name,icon:mk.icon,atk:buffed(mk.atk),guard:M_max(1,by.guard),smart:false},by.home);
   m.hp=m.max=M_max(1,rd(buffed(mk.hp1||mk.hp*.5)*(hpK||1)));m.x=m.px=x;m.z=m.pz=z;m.homePt={x:by.homePt.x,z:by.homePt.z};m.home=by.home;m.base=by.home;m.idle={st:'rest',t:.5,poi:null,visit:false};
   M.push(m);R.units.push(m);out.push(m.id)}
  ev('summon',{who:by.id,k,units:out,room:by.room,why:why||'call'});return out};
 /* raid.js fallM: the Great Slime splits (and splits again), goblins tumble out of a wrecked War Crawler. The little copies of the Pet Slime card do not split further */
 const fall=m=>{const s=m.mech;if(!s)return;
  if(s.shell){const l=api.lairs[m.lair];if(l){l.alive=false;api.lost.push({pi:l.pi,why:'The heroes broke your Silverblood Egg.'})}ev('eggBroken',{who:m.id,room:m.room,x:r2(m.x),z:r2(m.z)})}
  if(s.ooze){const hit=H.filter(h=>api.inside(h)&&hyp(h.x-m.x,h.z-m.z)<=s.ooze.r&&api.sees(m,h));ev('ooze',{who:m.id,room:m.room,x:r2(m.x),z:r2(m.z),r:s.ooze.r,heroes:hit.map(h=>h.id)});for(const h of hit)slow(h,s.ooze.slow,s.ooze.dur,m,'slow')}
  if(m.pb&&m.pb.child)return;if(s.split)spawn(m,s.split.k,s.split.n,1,'split');if(s.crew)spawn(m,s.crew.k,s.crew.n,1,'crew')};
 /* raid.js strike: a living shaman spurs on the rest of the Horde, living or fighting in its room or a room joined to it (a room holds one lair, so its mob lives next door) */
 const out=u=>{if(!shamans.length||u.mech&&u.mech.mob||(MIN[u.k]||{}).theme!=='horde')return 1;for(const s of shamans)if(s.alive&&s.room>=0){const near=api.nbRoom[s.room];if(s.room===u.room||s.room===u.home||near.has(u.room)||near.has(u.home))return s.mech.mob}return 1};
 /* raid.js, when an arrow, bolt, web or stone is about to hit t: a Dust Devil in t's room blows half of them off course (whoever shot them) */
 const astray=(by,t)=>{if(!devils.length||t.room<0)return false;for(const d of devils)if(d.room===t.room&&api.inside(d)){if(rnd()>=d.mech.gust.miss)return false;ev('miss',{who:by?by.id:null,target:t.id,gust:true,x:r2(t.x),z:r2(t.z)});return true}return false};
 /* ---- abilities that need a target in range: they borrow the unit's own turn (thinkT = busy) and fly their own shots ---- */
 const startShot=(u,t,kind,wind,speed,land)=>{const T=now(),d=hyp(t.x-u.x,t.z-u.z);u.thinkT=wind;u.cd=M_max(u.cd,Math.round(u.rate/(u.haste||1)/api.DT)*api.DT);api.setAnim(u,'attack',u.dur);api.faceTo(u,t.x,t.z);
  ev('swing',{who:u.id,target:t.id,dur:u.dur,impactIn:r2(wind+d/speed),ranged:true,proj:kind});shots.push({kind,u,t,at:T+wind,speed,land,fly:null})};
 const stepShots=()=>{const T=now(),DT=api.DT;for(let i=shots.length-1;i>=0;i--){const s=shots[i];
  if(!s.fly){if(T<s.at-1e-9)continue;if(!s.u.alive){shots.splice(i,1);continue}const d=hyp(s.t.x-s.u.x,s.t.z-s.u.z);s.fly={x:s.u.x,z:s.u.z,tx:s.t.x,tz:s.t.z,left:d/s.speed};
   ev('fire',{kind:s.kind,who:s.u.id,target:s.t.id,x:r2(s.u.x),z:r2(s.u.z),toX:r2(s.t.x),toZ:r2(s.t.z),speed:s.speed});continue}
  if((s.fly.left-=DT)>0)continue;shots.splice(i,1);
  let hit=null;if(api.inside(s.t)&&hyp(s.t.x-s.fly.tx,s.t.z-s.fly.tz)<=.25+s.t.r)hit=s.t;else{let bd=1e9;for(const h of H){if(!api.inside(h))continue;const d=hyp(h.x-s.fly.tx,h.z-s.fly.tz);if(d<=.25+h.r&&d<bd){bd=d;hit=h}}}
  if(hit&&s.kind!=='gaze'&&astray(s.u,hit))continue;
  if(hit)s.land(s.u,hit,s.fly);else ev('miss',{who:s.u.id,target:s.t.id,x:r2(s.fly.tx),z:r2(s.fly.tz)})}};
 const rockLand=(u,t,f)=>{const rk=u.mech.rock,d=r1(u.atk*u.rate*api.multAt(u.room)*rk.share),tgs=[t];let n=1;
  for(const h of H){if(n>=rk.hits)break;if(h===t||!api.inside(h)||hyp(h.x-f.tx,h.z-f.tz)>1)continue;tgs.push(h);n++}
  const left=h=>M_max(0,rd(h.hp)),took=tgs.map(h=>api.takeHit?api.takeHit(h,d):(h.hp-=d,d)); // heroes.js abilities (Iron Skin, Shield Wall, Arcane Ward) via raid.js takeHit
  ev('attack',{who:u.id,target:t.id,room:t.room,dmg:took[0],hp:left(t),aoe:'Rock Throw',also:tgs.slice(1).map((h,i)=>({target:h.id,dmg:took[i+1],hp:left(h)}))});
  for(const h of tgs){if(h.hp<=0)api.killHero(h,'monster');else{api.onHit(h,u);stun(h,rk.stun,u,'stun')}}};
 const webLand=(u,t)=>{const w=u.mech.web;ev('attack',{who:u.id,target:t.id,room:t.room,dmg:0,hp:M_max(0,rd(t.hp)),aoe:'Web'});api.onHit(t,u);slow(t,w.slow,w.dur,u,'web')};
 const gazeLand=(u,t)=>{stun(t,u.mech.gaze.stun,u,'stone');api.onHit(t,u)};
 /* who can meet the Basilisk's eye: in its room or a joined one, in plain sight, not blinded and not in the dark */
 const canSee=(h,u)=>api.inside(h)&&!stoned(h)&&!(h.fx!==null&&now()<h.fx.blindU)&&!dark.has(h.room)&&!dark.has(u.room)&&(h.room===u.room||api.nbRoom[u.room]&&api.nbRoom[u.room].has(h.room))&&api.sees(h,u);
 const petrifyLand=(u,t)=>{petrify(t,u)};
 /* a Snapjaw that has bitten hangs on: its hero is rooted and the two fight it out until one of them falls (or something tears them apart) */
 const latch=(u,t)=>{u.ab.latch=t;fxOf(t);fxu.add(t);ev('status',{who:t.id,k:'snap',dur:0,by:u.id})};
 const unlatch=u=>{const t=u.ab.latch;u.ab.latch=null;if(mech.some(m=>m.alive&&m.ab.latch===t))return;if(t.fx!==null)t.fx.rootU=0;if(t.alive&&!t.out)ev('free',{who:t.id,by:u.id})};
 const stepLatch=u=>{const t=u.ab.latch;if(!u.alive||!api.inside(t)||hyp(t.x-u.x,t.z-u.z)>1.2){unlatch(u);return}
  fxOf(t).rootU=now()+api.DT*2;fxu.add(t);u.tgt=t;u.tgtId=t.id;u.unreach=0;
  if(!stoned(t)&&(!t.tgt||(!t.rng&&hyp(t.tgt.x-t.x,t.tgt.z-t.z)>.7))){t.tgt=u;t.tgtId=u.id;t.unreach=0}};
 const chargeChk=u=>{const s=u.mech,ab=u.ab,T=now(),t=u.tgt;if(!s.charge||!u.visible||u.swing||held(u))return;const c=s.charge; // decided even while the minion is still reacting (think), its first engagement is always a charge, later ones need a run-up of c.min tiles
  if(ab.charging&&(!t||!api.inside(t))){ab.charging=false}
  if(!ab.charging&&t&&api.inside(t)&&T>=ab.next&&(!ab.used||hyp(t.x-u.x,t.z-u.z)>c.min)&&api.sees(u,t)){ab.charging=true;ab.used=true;ab.next=T+c.cd;ev('charge',{who:u.id,target:t.id})}};
 /* ---- Draconic: the element in the blood ---- */
 const poison=h=>{if(!h.alive||h.side!=='h')return;h.poisonLeft=POISON_TICKS;h.poisonT=1;if(!h.poisoned){h.poisoned=true;ev('status',{who:h.id,k:'venom',dur:POISON_TICKS,by:null})}};
 const elHit=(u,tgs,d)=>{const e=u.el,t=tgs[0];
  if(e==='lightning'){let v=null,b=1.2;for(const h of H)if(!tgs.includes(h)&&api.inside(h)){const q=hyp(h.x-t.x,h.z-t.z);if(q<b&&api.sees(t,h)){b=q;v=h}}
   if(v){const x=api.takeHit(v,r1(d*.5));ev('attack',{who:u.id,target:v.id,room:v.room,dmg:x,hp:M_max(0,rd(v.hp)),aoe:'Arc'});if(v.hp<=0)api.killHero(v,'monster');else api.onHit(v,u)}return}
  for(const h of tgs){if(!h.alive)continue;
   if(e==='fire')burn(h,2,3,u);else if(e==='ice')slow(h,.6,2,u,'chill');else if(e==='shadow')blind(h,.3,3,u,'cloud');else if(e==='venom')poison(h);
   else if(e==='gold'){const a=M_min(h.carry||0,5),rid=h.room>=0?h.room:u.room;if(a>0&&rid>=0){h.carry-=a;api.loot[rid]+=a;api.pileSet(rid);ev('absorb',{who:u.id,target:h.id,amount:rd(a),room:rid,gold:true})}}}};
 /* raid.js strike: how much of hero u's blow gets through to m */
 const ward=(u,m)=>{const e=m.el;if(!e)return 1;const fb=u.aoe&&u.aoe.name==='Fireball';
  if(e==='fire')return fb?.5:1;if(e==='lightning')return u.ranged==='bolt'&&!fb?.5:1;if(e==='ice')return u.ranged==='arrow'?.5:1;if(e==='venom'&&!u.ranged)poison(u);return 1};
 /* raid.js killHero: Devotees who see a hero fall are given the blood */
 const heroDied=(h,rid)=>{for(const m of mech)if(m.mech.earn&&m.alive&&!m.ab.blood&&m.room===rid){const k=m.mech.earn;m.ab.blood=true;m.max=r1(m.max*k);m.hp=m.max;m.atk=r2(m.atk*k);ev('blood',{who:m.id,room:rid})}};
 /* ---- Undead ---- */
 const hallAt=c=>{const t=c>=0?G.grid[c]:null;if(!t||t.e.includes('entrance'))return false;const w=t.e.map(solidEdge);return w[0]&&w[2]||w[1]&&w[3]};
 /* the Ghoul: hurt, it leaves the fight for a corpse close by and eats it */
 const NOFLESH=['undead','ooze'],BLOODLESS=['mimic','gloom','dustdevil','crawler','egg'];
 const flesh=x=>x.side==='h'?!(x.fx!==null&&x.fx.stone):x.side==='m'&&!x.risen&&!NOFLESH.includes((MIN[x.k]||{}).type)&&!BLOODLESS.includes(x.k);
 const corpse=u=>{let b=null,bd=1e9;for(const x of R.units){if(x.alive||x.side==='x'||x.out||eaten.get(x)===x.deadT||!flesh(x))continue;if(x.room!==u.room&&!(api.nbRoom[u.room]&&api.nbRoom[u.room].has(x.room)))continue;const d=hyp(x.x-u.x,x.z-u.z);if(d<bd){bd=d;b=x}}return b};
 const stepEat=(u,s)=>{const ab=u.ab,T=now();
  if(!ab.eat){if(u.hp<u.max*(u.tgt?s.at:1)&&T>=ab.next&&u.room>=0&&!held(u)&&!u.swing){const c=corpse(u);if(c){ab.eat={c,d:c.deadT,t:0,until:T+7};u.swing=null;u.thinkT=0}}return}
  const e=ab.eat,c=e.c;if(c.alive||c.deadT!==e.d||eaten.get(c)===e.d||T>e.until||(u.fx!==null&&(u.fx.stone||T<u.fx.stun))){ab.eat=null;ab.next=T+1;return}
  if(e.t<=0&&hyp(c.x-u.x,c.z-u.z)>.34){api.run(u,c.x,c.z,1.2);return}
  if(e.t<=0){e.t=T+s.chew;api.faceTo(u,c.x,c.z);api.setAnim(u,'poke',s.chew);ev('eat',{who:u.id,target:c.id,room:u.room,dur:s.chew,x:r2(c.x),z:r2(c.z)});return}
  if(T>=e.t){eaten.set(c,e.d);ab.eat=null;ab.next=T+s.cd;heal(u,r1(u.max*s.heal),'corpse');ev('eaten',{who:u.id,target:c.id})}};
 /* coffins and phylacteries: the cell the placement holds (core.js q.at), or the lair itself when there is none */
 const bury=m=>{const l=api.lairs[m.lair];if(!l)return;const h=api.hosts.find(h=>h.pi===l.pi),at=h&&h.pl.at,q=l.rect,N=G.N,x=at===undefined?q.x+q.w/2:at%N+.5,z=at===undefined?q.y+q.h/2:((at/N)|0)+.5,rid=at===undefined?l.room:G.an.roomOf[at];
  const k={kind:m.mech.coffin?'coffin':'phyl',u:m,x,z,rid,cell:at,pi:l.pi,rect:at===undefined?q:{x:at%N,y:(at/N)|0,w:1,h:1},broken:false,tries:0};
  if(k.kind==='phyl'){k.hp=k.max=m.mech.phyl.hp;m.ab.returns=0;m.ab.base=null;m.ab.wait=0}marks.push(k);m.ab.mark=k;m.ab.st='rest';hide(m)};
 const hide=m=>{const k=m.ab.mark;m.hid=true;m.visible=false;m.ab.st='rest';m.x=m.px=k.x;m.z=m.pz=k.z;m.room=k.rid;m.swing=null;m.tgt=null;m.tgtId=null;m.path=null;m.thinkT=0;m.fx=null;m.ab.latch=null};
 const show=(m,room,x,z)=>{m.hid=false;m.visible=true;m.ab.st='out';m.x=m.px=x;m.z=m.pz=z;m.room=room;m.path=null;m.tgt=null;m.tgtId=null;m.job={kind:'idle',room};m.idle={st:'rest',t:.5,poi:null,visit:false};m.thinkT=.5;m.fightT=now()};
 /* the Vampire: rest (in the coffin, healing) -> out (marching on the heroes) -> bats (flying home, untouchable) -> rest ... */
 const flee=m=>{m.ab.st='bats';m.ab.since=now();m.hid=true;m.visible=false;m.swing=null;m.tgt=null;m.tgtId=null;m.thinkT=0;m.path=null;m.fx=null;m.hp=M_max(1,m.hp);ev('bats',{who:m.id,room:m.room,x:r2(m.x),z:r2(m.z)})};
 const stepVampire=(m,c)=>{const ab=m.ab,k=ab.mark,T=now();if(!k)return;
  if(ab.st==='out'){if(m.hp<=m.max*c.flee)flee(m);return}
  if(ab.st==='bats'){if(hyp(k.x-m.x,k.z-m.z)<.3||T-ab.since>25){hide(m);ev('coffin',{who:m.id,room:k.rid,state:'rest',x:r2(k.x),z:r2(k.z)})}else api.run(m,k.x,k.z,c.fly/(m.kf*1.5));return}
  m.x=m.px=k.x;m.z=m.pz=k.z;if(m.hp<m.max)m.hp=M_min(m.max,m.hp+m.max*c.heal*api.DT);
  if(m.hp>=m.max&&H.some(api.inside)){show(m,k.rid,k.x,k.z);ev('coffin',{who:m.id,room:k.rid,state:'rise',x:r2(k.x),z:r2(k.z)})}};
 /* the Lich: waits in its phylactery, appears wherever heroes stand in an undead room, and comes back from every death a tenth weaker */
 let crypts=null;const undeadRooms=()=>crypts||(crypts=new Set(api.lairs.filter(l=>l.mins[0]&&MIN[l.mins[0].k].theme==='undead').map(l=>l.room)));
 const haunt=m=>{for(const s of api.S)if(s.spawned&&s.alive&&!s.done&&s.focus>=0&&(undeadRooms().has(s.focus)||s.focus===m.ab.mark.rid))return s.focus;return-1};
 const appear=(m,r,x,z)=>{show(m,r,x,z);m.home=m.base=m.post=r;m.homePt={x,z};ev('lich',{who:m.id,state:'come',room:r,x:r2(x),z:r2(z),n:m.ab.returns})};
 const stepLich=(m,c)=>{const ab=m.ab,k=ab.mark,T=now();if(!k)return;if(!ab.base)ab.base={max:m.max,atk:m.atk};
  if(ab.st==='rest'){if(T<ab.wait)return;if(ab.returns>=c.max||k.broken){m.beast=true;appear(m,k.rid,k.x,k.z);return}const r=haunt(m);if(r>=0){const p=r===k.rid?{x:k.x,z:k.z}:api.randomPoint(r,.25);appear(m,r,p.x,p.z)}return}
  if(m.tgt)m.fightT=T;else if(!m.beast&&T-m.fightT>3){const r=haunt(m);if(r>=0&&r!==m.room&&!(api.nbRoom[m.room]&&api.nbRoom[m.room].has(r))){const p=api.randomPoint(r,.25);appear(m,r,p.x,p.z)}else m.fightT=T}};
 /* raid.js fallM: true = it did not die after all */
 const spare=m=>{if(m.mech===null||!m.ab.mark||m.ab.st!=='out')return false;const c=m.mech;
  if(c.coffin){m.hp=1;flee(m);return true}
  const ab=m.ab,k=ab.mark;if(k.broken||ab.returns>=c.phyl.max)return false;if(!ab.base)ab.base={max:m.max,atk:m.atk};
  ab.returns++;const f=1-c.phyl.loss*ab.returns;ev('lich',{who:m.id,state:'fall',room:m.room,x:r2(m.x),z:r2(m.z),n:ab.returns,left:rd(f*100)});m.max=m.hp=M_max(1,r1(ab.base.max*f));m.atk=r2(ab.base.atk*f);ab.wait=now()+c.phyl.wait;hide(m);return true};
 /* raid.js roomJob: what the squad in room rid has to smash first, and the smashing */
 const quarry=rid=>{for(const k of marks)if(k.rid===rid&&!k.broken&&k.tries<20&&(k.kind==='phyl'||k.u.alive&&k.u.ab.st==='rest'))return k;return null};
 const smash=(k,d,who)=>{const u=k.u,vamp=k.kind==='coffin';if(vamp){d=M_min(d,u.hp);u.hp-=d}else k.hp-=d;const left=vamp?u.hp:k.hp;
  ev('smash',{what:k.kind,who:who.map(h=>h.id),room:k.rid,x:r2(k.x),z:r2(k.z),dmg:r1(d),hp:M_max(0,rd(left)),max:rd(vamp?u.max:k.max)});if(left>1e-6)return;
  k.broken=true;if(vamp){u.hid=false;u.visible=true;ev('staked',{who:u.id,room:k.rid,x:r2(k.x),z:r2(k.z)});u.hp=0;api.fallM(u,'hero');return}
  const t=k.cell===undefined?null:G.grid[k.cell];api.lost.push({pi:k.pi,cell:k.cell,relic:t?t.relic:undefined,why:'The heroes smashed the phylactery: your Lich and its relic are gone for good.'});ev('phylBroken',{who:u.id,room:k.rid,x:r2(k.x),z:r2(k.z)});
  if(u.alive&&u.ab.st==='rest')u.ab.wait=0};
 const ability=u=>{if(!u.alive||!u.visible||u.thinkT>0||u.swing||held(u))return;const s=u.mech,ab=u.ab,T=now(),t=u.tgt;
  if(s.raise&&T>=ab.next){ab.kids=(ab.kids||[]).filter(m=>m.alive);if(ab.kids.length<s.raise.max){ab.next=T+s.raise.cd;api.setAnim(u,'attack',u.dur);u.thinkT=.8;const ids=spawn(u,s.raise.k,1,1,'raise');ab.kids.push(M[M.length-1]);for(const id of ids){const m=M[+id.slice(1)];m.raised=true}return}}
  if(s.mend&&T>=ab.next){let v=null,b=.8;for(const m of M)if(m!==u&&m.alive&&m.visible&&m.room>=0&&MIN[m.k].theme==='dragons'&&(m.room===u.room||api.nbRoom[u.room]&&api.nbRoom[u.room].has(m.room))&&m.hp/m.max<b){b=m.hp/m.max;v=m}
   if(v){ab.next=T+s.mend.cd;ev('mend',{who:u.id,target:v.id});heal(v,s.mend.hp,'blood')}}
  if(s.scream&&T>=ab.next){const hs=H.filter(h=>api.inside(h)&&hyp(h.x-u.x,h.z-u.z)<=s.scream.rng&&hallAt(h.cc)&&!stoned(h));if(hs.length){ab.next=T+s.scream.cd;u.thinkT=.7;api.setAnim(u,'attack',u.dur);ev('scream',{who:u.id,room:u.room,x:r2(u.x),z:r2(u.z),r:s.scream.rng,heroes:hs.map(h=>h.id)});for(const h of hs)stun(h,s.scream.stun,u,'scream');return}}
  if(s.summon&&t&&api.inside(t)){const due=ab.sum===0||(ab.sum===1&&u.hp<u.max*.5);if(due){ab.sum++;api.setAnim(u,'attack',u.dur);u.thinkT=.6;spawn(u,s.summon.k,s.summon.n,s.summon.hp);return}}
  if(s.petrify&&T>=ab.next&&u.cd<=1e-6){let v=null,b=1e9;for(const h of H)if(canSee(h,u)){const d=hyp(h.x-u.x,h.z-u.z);if(d<b){b=d;v=h}}if(v){ab.next=T+s.petrify.cd;startShot(u,v,'gaze',s.petrify.wind,8,petrifyLand);return}}
  if(!t||!api.inside(t)||u.cd>1e-6)return;const d=hyp(t.x-u.x,t.z-u.z);
  if(s.rock&&!ab.used&&d>=s.rock.min&&d<=s.rock.rng&&api.sees(u,t)){ab.used=true;startShot(u,t,'rock',s.rock.wind,3,rockLand);return}
  if(s.web&&T>=ab.next&&d>=s.web.min&&d<=s.web.rng&&!(t.fx&&T<t.fx.slowU)&&api.sees(u,t)){ab.next=T+s.web.cd;startShot(u,t,'web',s.web.wind,4,webLand);return}
  if(s.gaze&&T>=ab.next&&d<=s.gaze.rng&&!(t.fx&&T<t.fx.stun)&&api.sees(u,t)){ab.next=T+s.gaze.cd;startShot(u,t,'gaze',s.gaze.wind,8,gazeLand);return}};
 /* ---- traps run by this file (p.en): Closing Walls ---- */
 for(const h of api.hosts)if(h.p.type==='trap'&&h.p.en==='walls'){const sharp=api.perkIds(h.pl).includes('perk_whetstone')?api.WHET:1;
  walls.push({p:h.p,rid:h.rid,rect:h.pl.rect,cells:new Set(rectCells(h.pl.rect)),dps:r1(h.p.dps*sharp),state:'idle',until:0,tick:0});on=true}
 const stepWalls=()=>{const T=now();for(const w of walls){
  if(w.state==='rearm'){if(T>=w.until)w.state='idle';continue}
  const inn=H.filter(h=>api.inside(h)&&w.cells.has(h.cc));
  if(w.state==='idle'){if(!inn.length)continue;w.state='close';w.until=T+w.p.dur;w.tick=T+.5;ev('walls',{room:w.rid,plan:w.p.id,state:'close',x:r2(w.rect.x+w.rect.w/2),z:r2(w.rect.y+w.rect.h/2)})}
  if(w.state==='close'){for(const h of inn)slow(h,w.p.slow,.3,null,'squeeze');
   if(T>=w.tick-1e-9){w.tick+=1;for(const h of inn){ev('trap',{room:w.rid,squad:h.sq?h.sq.id:null,plan:w.p.id,dmg:w.p.dmg,per:w.dps,heroes:[h.id],x:r2(h.x),z:r2(h.z)});api.hurtH(h,w.dps,'trap');if(h.alive&&h.anim!=='attack')api.setAnim(h,'hit',.4)}}
   if(T>=w.until-1e-9){w.state='rearm';w.until=T+w.p.rearm;ev('walls',{room:w.rid,plan:w.p.id,state:'open'})}}}};
 /* ---- the per-step tick (raid.js calls it after the squads decide, before everyone acts) ---- */
 const step=()=>{if(!on)return;const T=now(),DT=api.DT;
  if(hunters.length){dark.clear();for(const m of hunters){const r=api.inside(m)?m.room:-1;if(r>=0){dark.add(r);if(m.ab.dark!==r)ev('dark',{who:m.id,room:r})}m.ab.dark=r}}
  // only statues are left in the dungeon: nobody will ever cleanse them
  {let st=0,free=0;for(const h of H)if(h.alive&&!h.out){if(stoned(h)&&T-h.fx.stoneT>2)st++;else free++}if(st&&!free)for(const h of H)if(h.alive&&!h.out)api.killHero(h,'stone')}
  for(const u of fxu){const f=u.fx;if(!u.alive||f===null){fxu.delete(u);continue}let live=false;
   if(f.kbT>0){f.kbT-=DT;api.moveTo(u,u.x+f.kbx*DT,u.z+f.kbz*DT);live=true}
   if(T<f.stun||f.stone||T<f.rootU)live=true;
   if(T<f.slowU)live=true;else f.slowK=1;
   if(f.burnD>0){if(T>=f.burnN-1e-9&&f.burnN<=f.burnU+1e-9){f.burnN+=1;const left=M_max(0,Math.round(f.burnU-T));hurt(u,f.burnD,null,'burn');ev('burn',{who:u.id,room:u.room,dmg:f.burnD,hp:M_max(0,rd(u.hp)),left})}
    if(T<f.burnU)live=true;else{f.burnD=0;f.burnOn=false}}
   if(T<f.blindU)live=true;
   if(!live)fxu.delete(u)}
  for(const u of mech){if(u.ab.latch)stepLatch(u);if(!u.alive)continue;const s=u.mech;
   if(s.coffin){stepVampire(u,s.coffin);if(u.hid)continue}else if(s.phyl){stepLich(u,s.phyl);if(u.hid)continue}
   if(s.shell){const l=api.lairs[u.lair];if(l&&!l.alive){u.hp=0;api.fallM(u,'hero')}continue}
   if(s.eat)stepEat(u,s.eat);
   if(u.hid&&s.drop){let t=null,b=99;for(const h of H)if(api.inside(h)&&h.room===u.room){const d=hyp(h.x-u.x,h.z-u.z);if(d<b){b=d;t=h}} // creeps along the ceiling until it hangs over a hero
    if(t&&b<.35)reveal(u,t);else if(t){const k=M_min(1,s.drop.creep*DT/b);u.x+=(t.x-u.x)*k;u.z+=(t.z-u.z)*k}continue}
   if(u.hid){for(const h of H)if(api.inside(h)&&h.room===u.room&&hyp(h.x-u.x,h.z-u.z)<.75){reveal(u,h);break}continue}
   if(s.regen){const ab=u.ab;if(u.hp<u.max){if((ab.regT-=DT)<=1e-9){ab.regT+=1;u.hp=M_min(u.max,u.hp+s.regen)}}else ab.regT=1}
   if(s.shade)u.dodge=roomIsLit(u.room)?s.shade.lit:s.shade.dark;
   if(s.rage&&!u.ab.rage&&u.hp<u.max*s.rage.at){u.ab.rage=true;u.atk*=s.rage.mult;ev('rage',{who:u.id})}
   if(s.heads&&u.ab.heads<s.heads.max){const n=s.heads.n+(u.hp<u.max*2/3?1:0)+(u.hp<u.max/3?1:0);if(n>u.ab.heads){u.ab.heads=n;u.aoe.hits=n;ev('heads',{who:u.id,n,grow:true})}}
   chargeChk(u);ability(u);
   if(s.flutter&&u.anim==='walk'){const k=Math.sin(T*9+u.idx+(+u.id.slice(1)))*s.flutter,c=Math.cos(u.yaw),sn=Math.sin(u.yaw);api.moveTo(u,u.x+c*k*DT*6,u.z-sn*k*DT*6)}}
  // walking speed factor this step: slows x charge
  for(const u of R.units){if(u.fx===null&&u.mech===null){if(u.sk!==1)u.sk=1;continue}let k=1;const f=u.fx;if(f!==null&&T<f.slowU)k*=f.slowK;if(f!==null&&T<f.rootU)k=0;if(u.ab&&u.ab.charging)k*=u.mech.charge.spd;u.sk=k}
  stepShots();if(walls.length)stepWalls()};
 /* ---- hooks inside a blow ---- */
 const SNUFF=SPEC.hunter.snuff.miss,pre=(u,t)=>{ // before a blow lands: blinded attackers and dodges (true = it missed), charge bonus
  const unlit=dark.size>0&&(dark.has(u.room)||dark.has(t.room)); // a room without light: every blow in it is a coin toss, except the hunter's own
  if(unlit&&u.side!==t.side&&!(u.mech&&u.mech.snuff)&&rnd()<SNUFF){ev('miss',{who:u.id,target:t.id,blind:true});if(u.ab&&u.ab.charging)u.ab.charging=false;return true}
  if(u.fx!==null&&now()<u.fx.blindU&&u.side!==t.side&&rnd()<u.fx.blindP){ev('miss',{who:u.id,target:t.id,blind:true});if(u.ab&&u.ab.charging)u.ab.charging=false;return true}
  if(t.dodge>0&&!(unlit&&t.mech&&t.mech.shade)/* the dark already hid it */&&u.side!==t.side&&!(t.mech&&t.mech.ghost&&api.MAGIC.includes(u.cls)&&!u.hush/* perk hook C: Hush Ward */)&&rnd()<t.dodge){ev('miss',{who:u.id,target:t.id,dodge:true});if(u.ab&&u.ab.charging)u.ab.charging=false;return true}
  if(u.ab&&u.ab.charging){u.ab.atk0=u.atk;u.atk*=u.mech.charge.mult}return false};
 const hit=(u,tgs,d)=>{const s=u.mech;if(!s)return;const ab=u.ab,t=tgs[0];
  if(ab.atk0!==undefined){u.atk=ab.atk0;ab.atk0=undefined;if(ab.charging){ab.charging=false;const c=s.charge;if(t.alive){knock(t,u.x,u.z,c.kb,u);stun(t,c.stun,u,'stun')}}}
  for(const h of tgs){if(!h.alive)continue;
   if(s.burn)burn(h,s.burn.dps,s.burn.dur,u);
   if(s.kb)knock(h,u.x,u.z,s.kb,u);
   if(s.sticky)slow(h,s.sticky.slow,s.sticky.dur,u,'slow');
   if(s.hex)slow(h,s.hex.slow,s.hex.dur,u,'hex');
   if(s.engulf){stun(h,s.engulf.stun,u,'engulf');const a=M_min(h.carry||0,s.engulf.gold),rid=h.room>=0?h.room:u.room;if(a>0&&rid>=0){h.carry-=a;api.loot[rid]+=a;api.pileSet(rid);ev('absorb',{who:u.id,target:h.id,amount:rd(a),room:rid})}}}
  if(s.grab&&ab.grab&&t.alive){ab.grab=false;stun(t,s.grab,u,'grab')}
  if(s.latch&&t.alive&&!ab.latch)latch(u,t)
  if(u.el&&(s.blood||ab.blood))elHit(u,tgs,d);
  if(s.leech)heal(u,d*tgs.length*s.leech,'leech')};
 const loot=(h,rid)=>{for(const m of mech)if(m.hid&&m.mech.hide&&!m.mech.drop&&m.room===rid)reveal(m,h)};
 return{ward,heroDied,spare,quarry,smash,marks,phylAt:c=>marks.some(k=>k.kind==='phyl'&&k.cell===c),dress,ready,step,held,pre,hit,out,fall,loot,cure,canCure,stoned,rooted,petrify,astray,dark,respawn,stun,slow,burn,blind,knock,heal,reveal,spawn,walls/* perk hook A: Crushing Walls tunes a wall (w.p, w.dps) */,get on(){return on}}}

return{attach,ELEMENTS,elementText,lookOf,dress,SPEC,ABOUT,TYPES,SIZES,THEMES,kindInfo,PLAN_IDS:NEWPLANS2.map(p=>p.id)};
})();
if(typeof module!=='undefined')module.exports={Enemies};
