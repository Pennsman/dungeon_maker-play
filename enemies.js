'use strict';
/* enemies.js: the minion taxonomy (type, size), the newer enemy kinds with their lair plans, the Closing Walls trap, and the generic
   status mechanics of the raid engine (stun, slow, burn, knockback, dodge, lifesteal, flying, ghosting through walls, hidden ambushers).
   Loaded after core.js (MIN, PLANS, NEWPLANS, POOL, SMALL, LR, TR) and before raid.js. No DOM, no Math.random: the engine passes its seeded rnd.
   How to add a kind / how statuses work: tools/ENEMIES.md. */
var Enemies=(function(){
/* ================= data ================= */
/* TYPES and SIZES every MIN kind carries (core.js sets them on the five original kinds) */
const TYPES=['beast','undead','goblinoid','giant','demon','ooze','monster','dragon'],SIZES=['small','medium','large'];
/* new minion kinds. hp1 = HP of one minion exactly as written (lairSpec does not halve it); atk = attack per second (one blow = atk x rate) */
const NEWK={
 imp:{name:'Imp',icon:'😈',w:2,h:2,need:{w:1,b:1},hp:6,atk:2.5,guard:1,per:2,cap:4,prop:'a nest of imps',type:'demon',size:'small'},
 rat:{name:'Giant Rat',icon:'🐀',w:1,h:1,need:{b:1},hp1:2,atk:4,guard:1,per:1,cap:5,prop:'a gnawed grain sack',type:'beast',size:'small'},
 bat:{name:'Bat',icon:'🦇',w:1,h:2,need:{},hp1:3,atk:2,guard:1,per:2,cap:3,prop:'a dripping roost',type:'beast',size:'small'},
 wolf:{name:'Wolf',icon:'🐺',w:2,h:2,need:{c:2,w:1},hp1:12,atk:4,guard:1,per:3,cap:2,prop:'a den of bones and fur',type:'beast',size:'medium'},
 spider:{name:'Giant Spider',icon:'🕷️',w:2,h:2,need:{b:2},hp1:16,atk:4,guard:1,per:4,cap:1,prop:'a web-choked nest',type:'beast',size:'medium'},
 mimic:{name:'Mimic',icon:'📦',w:1,h:1,need:{b:3},hp1:30,atk:8,guard:1,per:2,cap:0,prop:'a chest that is not a chest',type:'monster',size:'medium'},
 ghost:{name:'Ghost',icon:'👻',w:2,h:2,need:{c:2,b:2},hp1:18,atk:5,guard:1,per:4,cap:1,prop:'a haunted gallery',type:'undead',size:'medium'},
 minotaur:{name:'Minotaur',icon:'🐂',w:3,h:3,need:{c:3,b:4},hp1:55,atk:9,guard:1,per:4,cap:0,prop:'a bull pen with a broken gate',type:'beast',size:'large'},
 cube:{name:'Gelatinous Cube',icon:'🧊',w:3,h:3,need:{w:2,b:5},hp1:100,atk:6,guard:1,per:4,cap:0,prop:'a slick, dissolving pit',type:'ooze',size:'large'},
 medusa:{name:'Medusa',icon:'🐍',w:2,h:3,need:{c:3,b:6},hp1:40,atk:7,guard:1,per:4,cap:0,prop:'a garden of stone heroes',type:'monster',size:'medium'},
 vampire:{name:'Vampire Lord',icon:'🧛',w:3,h:2,need:{c:4,b:8,a:1},hp1:70,atk:11,guard:1,per:4,cap:0,prop:'a crypt with a velvet coffin',type:'undead',size:'medium'},
 /* perks batch B: the kraken (Something in the Water augments it) */kraken:{name:'Kraken',icon:'🐙',w:2,h:2,need:{c:2,b:3},hp1:60,atk:8,guard:1,per:4,cap:0,prop:'a dark flooded pool',type:'beast',size:'large'}};
for(const k in NEWK)if(!MIN[k])MIN[k]=NEWK[k];
for(const k in MIN)if(MIN[k].size==='small'&&!SMALL.includes(k))SMALL.push(k); // Bunk Room and other 'small minion' rules
/* engine stats per kind (raid.js AK has the five originals): wind-up = dur*su s, r body radius, speed (walk factor = speed/1.5, NOT clamped for these),
   rate = s between blows, plus the mechanics (see SPEC fields in tools/ENEMIES.md) */
const SPEC={
 imp:{dur:.5,su:.5,r:.09,speed:1.5,burn:{dps:1,dur:3}},
 rat:{dur:.45,su:.5,r:.07,speed:1.9,dodge:.5},
 bat:{dur:.45,su:.5,r:.07,speed:2.4,fly:true,flutter:.05},
 wolf:{dur:.55,su:.55,r:.12,speed:2.4},
 spider:{dur:.6,su:.55,r:.14,speed:1.6,web:{rng:3.5,min:.7,cd:7,slow:.5,dur:4,wind:.5}},
 mimic:{dur:.6,su:.5,r:.14,speed:1.1,hide:true,grab:2,smart:false},
 ghost:{dur:.8,su:.55,r:.1,speed:1.4,ghost:true,dodge:.5,fly:true},
 minotaur:{dur:.95,su:.58,r:.2,speed:1.3,rate:2,charge:{min:1.6,spd:2.2,mult:2,kb:.9,stun:1,cd:8},smart:false},
 cube:{dur:1.1,su:.6,r:.3,speed:.6,rate:2,engulf:{stun:2.5,gold:15},smart:false},
 medusa:{dur:.8,su:.55,r:.11,speed:1.2,gaze:{rng:4,min:0,cd:7,stun:3,wind:.6}},
 vampire:{dur:.75,su:.55,r:.13,speed:1.5,leech:.5,summon:{k:'bat',n:3,hp:.5}},
 kraken:{dur:.9,su:.6,r:.3,speed:.45,rate:1.5,sweep:{name:'Tentacles',hits:2,share:1},smart:false}, // perks batch B
 // the originals: only their mechanics (their animation stats stay in raid.js AK)
 ogre:{sweep:{name:'Sweep',hits:2,share:1},kb:.8},
 troll:{regen:1,rock:{rng:3.5,min:1.2,stun:1.5,hits:4,share:1,wind:.7}}};
const BASE=['skeleton','goblin','ogre','troll','dragon']; // kinds whose animation stats raid.js already has
/* one-line ability text per kind (cards, review page) */
const ABOUT={
 skeleton:'Plain undead soldiers.',goblin:'Cheap, quick little thieves.',
 ogre:'Sweeping blow: hits its target and one more hero beside it at full damage, knocking them back.',
 troll:'Regenerates 1 HP every second. Opens a fight by hurling a boulder (range 3.5): area damage and a 1.5 s stun.',
 dragon:'Breathes fire from range.',
 imp:'Wings (but cannot fly). Every hit sets the hero on fire: 1 damage per second for 3 s.',
 rat:'Arrives in packs; dodges half of all attacks.',
 bat:'Flies fast and erratically; boulders and spikes pass beneath it.',
 wolf:'Runs down fleeing heroes: the fastest thing in the dungeon.',
 spider:'Spits webs from range (3.5): the hero moves at half speed for 4 s. Every 7 s.',
 mimic:'Looks like a treasure chest until a hero loots its room or comes close; its first bite holds the hero for 2 s.',
 ghost:'Drifts through walls; non-magic attacks pass through it half the time. Boulders pass through it.',
 minotaur:'Charges a hero it spots more than 1.6 tiles away: double damage, knockback and a 1 s stun.',
 cube:'Slow. Its hits engulf the hero for 2.5 s and dissolve up to 15 gold from their bag back onto the floor.',
 medusa:'Stone gaze (range 4, every 7 s): the hero she stares at is turned to stone for 3 s.',
 vampire:'Drinks 50% of the damage it deals. Calls 3 bats when a fight starts and 3 more below half health.',
 kraken:'Lurks in its flooded pool: slow and huge, its tentacles lash its target and one more hero beside it at full damage.'};
/* lair plans for the new kinds (rarities spread common..legendary) and the Closing Walls trap */
const NEWPLANS2=[
 LR('rat_nest','Rat Nest','🐀',1,1,{b:1},'common',{k:'rat',n:3,prop:'a gnawed grain sack',desc:''}),
 LR('bat_roost','Bat Roost','🦇',1,2,{},'common',{k:'bat',n:3,prop:'a dripping roost'}),
 LR('wolf_den','Wolf Den','🐺',2,2,{c:2,w:1},'uncommon',{k:'wolf',n:2,prop:'a den of bones and fur'}),
 LR('spider_nest','Spider Nest','🕷️',2,2,{b:2},'uncommon',{k:'spider',n:1,prop:'a web-choked nest'}),
 LR('mimic_hoard','Mimic Hoard','📦',1,1,{b:3},'rare',{k:'mimic',n:1,prop:'a lonely treasure chest'}),
 LR('haunted_gallery','Haunted Gallery','👻',2,2,{c:2,b:2},'rare',{k:'ghost',n:1,prop:'portraits whose eyes follow you'}),
 LR('minotaur_pen','Minotaur Pen','🐂',3,3,{c:3,b:4},'rare',{k:'minotaur',n:1,prop:'a bull pen with a broken gate'}),
 LR('cube_pit','Gelatinous Cube','🧊',3,3,{w:2,b:5},'epic',{k:'cube',n:1,prop:'a slick, dissolving pit'}),
 LR('medusa_garden','Medusa\'s Garden','🐍',2,3,{c:3,b:6},'epic',{k:'medusa',n:1,prop:'a garden of stone heroes'}),
 LR('vampire_crypt','Vampire Crypt','🧛',3,2,{c:4,b:8,a:1},'legendary',{k:'vampire',n:1,prop:'a crypt with a velvet coffin'}),
 LR('kraken_pool','Kraken Pool','🐙',2,2,{c:2,b:3},'rare',{k:'kraken',n:1,prop:'a dark flooded pool'}), // perks batch B
 TR('closing_walls','Closing Walls','🗜️',1,2,{},'rare',{site:'hall',en:'walls',dps:5,dur:5,rearm:15,slow:.5,dmg:25,prop:'two spiked walls on rails',
  desc:'Needs a hallway: 2 or more tiles in a line with walls on both long sides. When a hero steps in, the walls grind shut for 5 s: 5 damage per second to every hero inside, who also move at half speed. The walls reset 15 s later.'})];
for(const p of NEWPLANS2){if(PLANS[p.id])continue;NEWPLANS.push(p);PLANS[p.id]=p;POOL.push(p.id)}
const kindInfo=k=>{const m=MIN[k]||{};return{type:m.type||'monster',size:m.size||'medium',about:ABOUT[k]||''}};

/* ================= the per-raid mechanics =================
   attach(R, api) is called once by Raid.create(). api = engine internals (see raid.js '---- enemies ----' block). Returns the hook object raid.js calls:
   dress(m) ready() step() held(u) pre(u,t) hit(u,tgs,d) loot(h,rid) respawn(m)   and the status API for perks: stun slow burn knock heal reveal spawn */
function attach(R,api){
 const ev=api.ev,rnd=api.rnd,M=api.M,H=api.H,now=api.now,M_max=Math.max,M_min=Math.min,hyp=Math.hypot,r1=v=>Math.round(v*10)/10,r2=v=>Math.round(v*100)/100,rd=Math.round;
 let on=false;const shots=[],walls=[],mech=[],fxu=new Set(); // mech = units with a kind mechanic; fxu = units with a live status
 const fxOf=u=>u.fx||(u.fx={stun:0,slowK:1,slowU:0,burnD:0,burnU:0,burnN:0,burnOn:false,kbx:0,kbz:0,kbT:0});
 /* ---- the status API (seconds). Every status ends by itself; none stack: a new one keeps the stronger / longer ---- */
 const stun=(u,s,by,why)=>{if(!u.alive)return;const f=fxOf(u),T=now();if(T+s>f.stun)f.stun=T+s;u.swing=null;if(u.anim!=='die')api.setAnim(u,'hit',M_min(.6,s));fxu.add(u);on=true;ev('status',{who:u.id,k:why||'stun',dur:r2(s),by:by?by.id:null})};
 const slow=(u,k,s,by,why)=>{if(!u.alive)return;const f=fxOf(u),T=now();if(T>=f.slowU||k<=f.slowK){f.slowK=k}f.slowU=M_max(f.slowU,T+s);fxu.add(u);on=true;ev('status',{who:u.id,k:why||'slow',dur:r2(s),mult:k,by:by?by.id:null})};
 const burn=(u,dps,s,by)=>{if(!u.alive)return;const f=fxOf(u),T=now();if(T>=f.burnU)f.burnN=T+1;f.burnD=M_max(dps,T<f.burnU?f.burnD:0);f.burnU=M_max(f.burnU,T+s);fxu.add(u);on=true;
  if(!f.burnOn){f.burnOn=true;ev('status',{who:u.id,k:'burn',dur:r2(s),dps,by:by?by.id:null})}};
 const knock=(u,fx,fz,dist,by)=>{if(!u.alive||dist<=0)return;let dx=u.x-fx,dz=u.z-fz;const l=hyp(dx,dz)||1;dx/=l;dz/=l;const f=fxOf(u),D=.25;f.kbx=dx*dist/D;f.kbz=dz*dist/D;f.kbT=D;fxu.add(u);on=true;
  ev('status',{who:u.id,k:'knock',dist:r2(dist),by:by?by.id:null})};
 const heal=(u,a,why)=>{if(!u.alive||a<=0||u.hp>=u.max)return 0;const g=M_min(a,u.max-u.hp);u.hp+=g;if(why)ev('drain',{who:u.id,amount:r1(g),hp:rd(u.hp),why});return g};
 const held=u=>{const f=u.fx;if(f===null||!(now()<f.stun))return false;if(u.swing)u.swing=null;return true};
 /* damage from a mechanic (not a normal blow): heroes may die ('why'), minions may fall */
 const hurt=(u,d,by,why)=>{if(!u.alive)return 0;if(u.side==='h'){api.hurtH(u,d,why||'monster');if(u.alive&&by)api.onHit(u,by)}else if(u.side==='m'){d=api.hurtM(u,d);api.fallM(u,why||'hero')}return d};
 /* ---- kinds ---- */
 const dress=m=>{const s=SPEC[m.k];if(!s)return;on=true;m.mech=s;m.ab={used:false,next:0,charging:false,grab:false,regT:1,sum:0};mech.push(m);
  if(!BASE.includes(m.k)){m.dur=s.dur;m.su=s.su;m.r=s.r;m.kf=s.speed/1.5;if(s.rate)m.rate=s.rate}
  if(s.dodge)m.dodge=s.dodge;if(s.fly)m.fly=true;if(s.ghost)m.mode=3;if(s.smart===false)m.smart=false;
  if(s.sweep&&!m.aoe)m.aoe=Object.assign({},s.sweep);
  if(s.hide){m.hid=true;m.visible=false}};
 const ready=()=>{for(const m of mech)if(m.mech.hide){const l=api.lairs[m.lair];if(!l)continue;const q=l.rect,x=q.x+q.w/2,z=q.y+q.h/2;m.x=m.px=x;m.z=m.pz=z;m.homePt={x,z};m.yaw=0}};
 const reveal=(m,by)=>{if(!m.hid||!m.alive)return;m.hid=false;m.visible=true;m.ab.grab=true;ev('reveal',{who:m.id,room:m.room,by:by?by.id:null,x:r2(m.x),z:r2(m.z)});if(by&&api.inside(by))api.engage(m,by,'hit',true)};
 const respawn=m=>{if(!m.mech)return;m.ab.used=false;m.ab.charging=false;m.ab.sum=0;m.ab.next=0;m.fx=null;if(m.mech.hide){m.hid=true;m.visible=false;m.x=m.px=m.homePt.x;m.z=m.pz=m.homePt.z}};
 /* a summoned minion (vampire bats): a lair-less minion that fights at once and never respawns */
 const spawn=(by,k,n,hpK)=>{const out=[],mk=MIN[k];for(let i=0;i<n;i++){const a=i/n*6.283+rnd(),x=by.x+Math.cos(a)*.35,z=by.z+Math.sin(a)*.35,
   m=api.mkMinion({id:'m'+M.length,lair:-1,k,name:mk.name,icon:mk.icon,atk:buffed(mk.atk),guard:M_max(1,by.guard),smart:false},by.home);
   m.hp=m.max=M_max(1,rd(buffed(mk.hp1||mk.hp*.5)*(hpK||1)));m.x=m.px=x;m.z=m.pz=z;m.homePt={x:by.homePt.x,z:by.homePt.z};m.home=by.home;m.base=by.home;m.idle={st:'rest',t:.5,poi:null,visit:false};
   M.push(m);R.units.push(m);out.push(m.id)}
  ev('summon',{who:by.id,k,units:out,room:by.room});return out};
 /* ---- abilities that need a target in range: they borrow the unit's own turn (thinkT = busy) and fly their own shots ---- */
 const startShot=(u,t,kind,wind,speed,land)=>{const T=now(),d=hyp(t.x-u.x,t.z-u.z);u.thinkT=wind;u.cd=M_max(u.cd,Math.round(u.rate/(u.haste||1)/api.DT)*api.DT);api.setAnim(u,'attack',u.dur);api.faceTo(u,t.x,t.z);
  ev('swing',{who:u.id,target:t.id,dur:u.dur,impactIn:r2(wind+d/speed),ranged:true,proj:kind});shots.push({kind,u,t,at:T+wind,speed,land,fly:null})};
 const stepShots=()=>{const T=now(),DT=api.DT;for(let i=shots.length-1;i>=0;i--){const s=shots[i];
  if(!s.fly){if(T<s.at-1e-9)continue;if(!s.u.alive){shots.splice(i,1);continue}const d=hyp(s.t.x-s.u.x,s.t.z-s.u.z);s.fly={x:s.u.x,z:s.u.z,tx:s.t.x,tz:s.t.z,left:d/s.speed};
   ev('fire',{kind:s.kind,who:s.u.id,target:s.t.id,x:r2(s.u.x),z:r2(s.u.z),toX:r2(s.t.x),toZ:r2(s.t.z),speed:s.speed});continue}
  if((s.fly.left-=DT)>0)continue;shots.splice(i,1);
  let hit=null;if(api.inside(s.t)&&hyp(s.t.x-s.fly.tx,s.t.z-s.fly.tz)<=.25+s.t.r)hit=s.t;else{let bd=1e9;for(const h of H){if(!api.inside(h))continue;const d=hyp(h.x-s.fly.tx,h.z-s.fly.tz);if(d<=.25+h.r&&d<bd){bd=d;hit=h}}}
  if(hit)s.land(s.u,hit,s.fly);else ev('miss',{who:s.u.id,target:s.t.id,x:r2(s.fly.tx),z:r2(s.fly.tz)})}};
 const rockLand=(u,t,f)=>{const rk=u.mech.rock,d=r1(u.atk*u.rate*api.multAt(u.room)*rk.share),tgs=[t];let n=1;
  for(const h of H){if(n>=rk.hits)break;if(h===t||!api.inside(h)||hyp(h.x-f.tx,h.z-f.tz)>1)continue;tgs.push(h);n++}
  const left=h=>M_max(0,rd(h.hp)),took=tgs.map(h=>api.takeHit?api.takeHit(h,d):(h.hp-=d,d)); // heroes.js abilities (Iron Skin, Shield Wall, Arcane Ward) via raid.js takeHit
  ev('attack',{who:u.id,target:t.id,room:t.room,dmg:took[0],hp:left(t),aoe:'Rock Throw',also:tgs.slice(1).map((h,i)=>({target:h.id,dmg:took[i+1],hp:left(h)}))});
  for(const h of tgs){if(h.hp<=0)api.killHero(h,'monster');else{api.onHit(h,u);stun(h,rk.stun,u,'stun')}}};
 const webLand=(u,t)=>{const w=u.mech.web;ev('attack',{who:u.id,target:t.id,room:t.room,dmg:0,hp:M_max(0,rd(t.hp)),aoe:'Web'});api.onHit(t,u);slow(t,w.slow,w.dur,u,'web')};
 const gazeLand=(u,t)=>{stun(t,u.mech.gaze.stun,u,'stone');api.onHit(t,u)};
 const chargeChk=u=>{const s=u.mech,ab=u.ab,T=now(),t=u.tgt;if(!s.charge||!u.visible||u.swing||held(u))return;const c=s.charge; // decided even while the minion is still reacting (think), its first engagement is always a charge, later ones need a run-up of c.min tiles
  if(ab.charging&&(!t||!api.inside(t))){ab.charging=false}
  if(!ab.charging&&t&&api.inside(t)&&T>=ab.next&&(!ab.used||hyp(t.x-u.x,t.z-u.z)>c.min)&&api.sees(u,t)){ab.charging=true;ab.used=true;ab.next=T+c.cd;ev('charge',{who:u.id,target:t.id})}};
 const ability=u=>{if(!u.alive||!u.visible||u.thinkT>0||u.swing||held(u))return;const s=u.mech,ab=u.ab,T=now(),t=u.tgt;
  if(s.summon&&t&&api.inside(t)){const due=ab.sum===0||(ab.sum===1&&u.hp<u.max*.5);if(due){ab.sum++;api.setAnim(u,'attack',u.dur);u.thinkT=.6;spawn(u,s.summon.k,s.summon.n,s.summon.hp);return}}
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
  for(const u of fxu){const f=u.fx;if(!u.alive||f===null){fxu.delete(u);continue}let live=false;
   if(f.kbT>0){f.kbT-=DT;api.moveTo(u,u.x+f.kbx*DT,u.z+f.kbz*DT);live=true}
   if(T<f.stun)live=true;
   if(T<f.slowU)live=true;else f.slowK=1;
   if(f.burnD>0){if(T>=f.burnN-1e-9&&f.burnN<=f.burnU+1e-9){f.burnN+=1;const left=M_max(0,Math.round(f.burnU-T));hurt(u,f.burnD,null,'burn');ev('burn',{who:u.id,room:u.room,dmg:f.burnD,hp:M_max(0,rd(u.hp)),left})}
    if(T<f.burnU)live=true;else{f.burnD=0;f.burnOn=false}}
   if(!live)fxu.delete(u)}
  for(const u of mech){if(!u.alive)continue;const s=u.mech;
   if(u.hid){for(const h of H)if(api.inside(h)&&h.room===u.room&&hyp(h.x-u.x,h.z-u.z)<.75){reveal(u,h);break}continue}
   if(s.regen){const ab=u.ab;if(u.hp<u.max){if((ab.regT-=DT)<=1e-9){ab.regT+=1;u.hp=M_min(u.max,u.hp+s.regen)}}else ab.regT=1}
   chargeChk(u);ability(u);
   if(s.flutter&&u.anim==='walk'){const k=Math.sin(T*9+u.idx+(+u.id.slice(1)))*s.flutter,c=Math.cos(u.yaw),sn=Math.sin(u.yaw);api.moveTo(u,u.x+c*k*DT*6,u.z-sn*k*DT*6)}}
  // walking speed factor this step: slows x charge
  for(const u of R.units){if(u.fx===null&&u.mech===null){if(u.sk!==1)u.sk=1;continue}let k=1;const f=u.fx;if(f!==null&&T<f.slowU)k*=f.slowK;if(u.ab&&u.ab.charging)k*=u.mech.charge.spd;u.sk=k}
  stepShots();if(walls.length)stepWalls()};
 /* ---- hooks inside a blow ---- */
 const pre=(u,t)=>{ // before a blow lands: dodge (true = it missed), charge bonus
  if(t.dodge>0&&u.side!==t.side&&!(t.mech&&t.mech.ghost&&api.MAGIC.includes(u.cls)&&!u.hush/* perk hook C: Hush Ward */)&&rnd()<t.dodge){ev('miss',{who:u.id,target:t.id,dodge:true});if(u.ab&&u.ab.charging)u.ab.charging=false;return true}
  if(u.ab&&u.ab.charging){u.ab.atk0=u.atk;u.atk*=u.mech.charge.mult}return false};
 const hit=(u,tgs,d)=>{const s=u.mech;if(!s)return;const ab=u.ab,t=tgs[0];
  if(ab.atk0!==undefined){u.atk=ab.atk0;ab.atk0=undefined;if(ab.charging){ab.charging=false;const c=s.charge;if(t.alive){knock(t,u.x,u.z,c.kb,u);stun(t,c.stun,u,'stun')}}}
  for(const h of tgs){if(!h.alive)continue;
   if(s.burn)burn(h,s.burn.dps,s.burn.dur,u);
   if(s.kb)knock(h,u.x,u.z,s.kb,u);
   if(s.engulf){stun(h,s.engulf.stun,u,'engulf');const a=M_min(h.carry||0,s.engulf.gold),rid=h.room>=0?h.room:u.room;if(a>0&&rid>=0){h.carry-=a;api.loot[rid]+=a;api.pileSet(rid);ev('absorb',{who:u.id,target:h.id,amount:rd(a),room:rid})}}}
  if(s.grab&&ab.grab&&t.alive){ab.grab=false;stun(t,s.grab,u,'grab')}
  if(s.leech)heal(u,d*tgs.length*s.leech,'leech')};
 const loot=(h,rid)=>{for(const m of mech)if(m.hid&&m.room===rid)reveal(m,h)};
 return{dress,ready,step,held,pre,hit,loot,respawn,stun,slow,burn,knock,heal,reveal,spawn,walls/* perk hook A: Crushing Walls tunes a wall (w.p, w.dps) */,get on(){return on}}}

return{attach,SPEC,ABOUT,TYPES,SIZES,NEWK,kindInfo,PLAN_IDS:NEWPLANS2.map(p=>p.id)};
})();
if(typeof module!=='undefined')module.exports={Enemies};
