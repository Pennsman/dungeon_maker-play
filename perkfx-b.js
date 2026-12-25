'use strict';
/* perkfx-b.js: the rules of the batch-B perk cards (uncommon + legendary, plus the rare Leeching Fangs) for the raid engine.
   No DOM, no Math.random (the engine passes its seeded rnd). Loaded after raid.js. Notes: tools/PERKS_NOTES.md (batch B).
   raid.js calls PerkFxB.attach(R,api) once per raid. It returns null when no batch-B card is in play (then no hook costs anything),
   otherwise the hook object raid.js calls at the '/* perk hook B ... *\/' places. PerkFxB.feed(e) words the 'perkB' events for game.js. */
var PerkFxB=(function(){
const MINE=new Set(['perk_extra_bunk','perk_leech_fangs','perk_leeching_fangs','perk_bodyguards','perk_long_leash','perk_goblin_pack','perk_exploding_bones','perk_ogre_hide',
 'perk_troll_grudge','perk_hoard_pride','perk_decoy_gold','perk_healing_moss','perk_deep_pit_coals','perk_thick_fumes','perk_double_idol','perk_biting_door','perk_web_spinner',
 'perk_slime_pet','perk_endless_night','perk_living_dungeon','perk_army_of_dead','perk_ancient_wyrm','perk_troll_immortal','perk_demon_pact','perk_death_knight',
 'perk_kraken_pool','perk_doomsday_orb']);
/* numbers (seconds, damage, gold) */
const N={leech:.3,squish:1.15,squishPref:3,squishReach:4,gang:.5,bones:4,hide:1.3,hideTrap:.5,grudge:.15,hoard:20,fake:50,moss:2,coalDps:5,coalS:3,fumes:.7,monkeyGold:50,monkeyDmg:30,
 nap:5,napGap:10,stones:10,armyN:2,armyRate:3,wyrmSleep:30,wyrmK:1.5,sitS:8,demonHp:300,demonAtk:37.5,demonPerHp:3,demonPerAtk:1.5,demonFee:100,
 dkHp:225,dkAtk:30,dkBack:30,dkGrow:1.2,dkPref:6,lashCd:4,lashN:4,lashPull:1,orbGold:300,orbDmg:100,nightHeal:.5,nightDef:.8};
const MAGIC_C=['mage','wizard','archmage'],HOLY=['priest','cleric','paladin','archon'];
/* resistance (mental fortitude) 0..1: sleep, charm, confusion, greed, illusions. A check is rnd() < res => resisted */
function res(h){const c=h.cls||h.k,b=HOLY.includes(c)?.5:MAGIC_C.includes(c)?.45:.25;return Math.min(.85,b+.04*Math.max(0,(h.lvl||1)-1))}
const kindIs=(k,o)=>{const m=(typeof MIN!=='undefined'&&MIN[k])||{};return(!o.type||o.type.includes(m.type))&&(!o.size||o.size.includes(m.size))};

function attach(R,api){
 const inv=(G.inv||[]).filter(c=>c.on&&MINE.has(c.id));if(!inv.length)return null;
 const ev=api.ev,rnd=api.rnd,M=api.M,H=api.H,U=R.units,lairs=api.lairs,loot=api.loot,rooms=api.rooms,nbRoom=api.nbRoom,trapAt=api.trapAt,halls=api.halls,boulders=api.boulders,
  now=api.now,DT=api.DT,M_min=Math.min,M_max=Math.max,hyp=Math.hypot,r1=v=>Math.round(v*10)/10,r2=v=>Math.round(v*100)/100,rd=Math.round;
 const ids=new Set(inv.map(c=>c.id)),has=id=>ids.has(id);
 const inRooms=id=>new Set(typeof roomCards==='function'?roomCards(id).filter(r=>r>=0&&rooms[r]):[]);
 const P=u=>u.pb||(u.pb={});
 const EN=()=>api.EN();
 /* ---- where the cards are ---- */
 const fakeRooms=inRooms('perk_decoy_gold'),mossRooms=inRooms('perk_healing_moss'),bedRooms=inRooms('perk_biting_door'),orbRooms=inRooms('perk_doomsday_orb'),stoneRooms=new Set();
 for(const r of inRooms('perk_living_dungeon')){stoneRooms.add(r);for(const n of nbRoom[r]||[])stoneRooms.add(n)}
 const shrine=new Set(),demons=[],lures=[];let fee=0;
 for(const h of api.hosts){const cards=perkIds(h.pl);if(!cards.length)continue;
  if(h.p.type==='buff'&&cards.includes('perk_endless_night')){shrine.add(h.rid);for(const n of(G.an.mAdj[h.rid]||[]))shrine.add(n)}
  if(h.p.type==='trap'){const t=trapAt[h.rid];
   if(t&&cards.includes('perk_deep_pit_coals'))t.pbCoals=true;
   if(t&&cards.includes('perk_thick_fumes')&&t.weaken)t.weaken=N.fumes;
   const b=boulders[h.rid];if(b&&cards.includes('perk_double_idol')){b.dmg=r1(b.dmg+N.monkeyDmg);b.jewel=true;lures.push({rid:h.rid,b})}
   if(cards.includes('perk_demon_pact'))demons.push({rid:h.rid,rect:h.pl.rect,n:0,up:null})}}
 const night=shrine.size>0;
 /* ---- per-unit state ---- */
 const krakens=[],wyrms=[],sitters=[],dks=[],pins=[],rearms=[],fakeIn={};
 let mossT=1,strongT=-1,strong=null,orbDone=new Set();
 const isMagic=h=>(typeof MAGIC!=='undefined'?MAGIC:[]).includes(h.cls);
 const squishy=h=>h.side==='h'&&(isMagic(h)||(h.c&&h.c.heal>0));
 const roomAt=u=>api.roomAt(u.x,u.z);
 const strongest=()=>{const T=now();if(strongT===T)return strong;strongT=T;strong=null;let bs=-1;for(const h of H){if(!api.inside(h))continue;const s=h.max*h.atk+h.lvl*.01;if(s>bs){bs=s;strong=h}}return strong};
 /* ---- lair setup ---- */
 const spec=(sp,h)=>{const cards=perkIds(h.pl);if(!cards.length)return sp;
  if(cards.includes('perk_army_of_dead')&&kindIs(sp.k,{type:['undead'],size:['small']})){sp.n*=N.armyN;sp.every=(h.p.respawn||RESPAWN)/N.armyRate}
  if(cards.includes('perk_extra_bunk')&&kindIs(sp.k,{size:['small','medium']}))sp.n+=1;
  return sp};
 const dress=(m,cards)=>{if(!cards.length)return;const c=id=>cards.includes(id),k=m.k;
  if(c('perk_leech_fangs')&&kindIs(k,{type:['undead']}))P(m).leech=(P(m).leech||0)+N.leech;
  if(c('perk_leeching_fangs'))P(m).leech=(P(m).leech||0)+N.leech;
  if(c('perk_bodyguards'))P(m).squish=true;
  if(c('perk_long_leash')&&kindIs(k,{type:['beast']}))m.guard=2;
  if(c('perk_goblin_pack')&&kindIs(k,{type:['goblinoid']}))P(m).gang=true;
  if(c('perk_exploding_bones')&&kindIs(k,{type:['undead'],size:['small']}))P(m).bones=true;
  if(c('perk_ogre_hide')&&k==='ogre'){m.hp=m.max=r1(m.max*N.hide);P(m).trapK=N.hideTrap}
  if(c('perk_troll_grudge')&&k==='troll'){const p=P(m);p.grudge=0;p.g0={max:m.max,atk:m.atk}}
  if(c('perk_troll_immortal')&&k==='troll')P(m).immortal=true;
  if(c('perk_hoard_pride')&&kindIs(k,{type:['dragon']}))P(m).hoard=true;
  if(c('perk_web_spinner')&&k==='spider')P(m).web=true;
  if(c('perk_slime_pet')&&kindIs(k,{type:['ooze']}))P(m).split=true;
  if(c('perk_ancient_wyrm')&&kindIs(k,{type:['dragon']})){P(m).sleepU=N.wyrmSleep;m.guard=2;wyrms.push(m)}
  if(c('perk_kraken_pool')&&k==='kraken'){P(m).lashT=0;krakens.push(m)}};
 /* ---- dungeon-wide units: the Fallen Champion at the entrance ---- */
 const mkUnit=(o,home,x,z,hp,early)=>{const m=api.mkMinion(Object.assign({id:'m'+M.length,lair:-1,smart:false},o),home);m.hp=m.max=hp;
  if(x!==undefined){m.x=m.px=x;m.z=m.pz=z;m.homePt={x,z}}m.idle={st:'rest',t:.5,poi:null,visit:false};M.push(m);if(!early)U.push(m);return m}; // early: before raid.js lists M in R.units
 const ready=()=>{
  if(has('perk_death_knight')&&api.ent>=0){const m=mkUnit({k:'skeleton',name:'Fallen Champion',icon:'⚔️',atk:N.dkAtk,guard:2},api.ent,undefined,undefined,N.dkHp,true);
   perkMinion(m,0,1,[],api.banner);m.r=.14;m.kf=1;m.look=['#2a1a3a',.7,1.5];const p=P(m);p.dk=true;p.back=0;dks.push(m)}};
 /* ---- heroes ---- */
 const heroes=()=>{for(const h of H){h.pb={fake:0,napU:0,pin:null,last:-1,bed:{}};if(night)h.healM*=N.nightHeal}};
 /* ---- loot ---- */
 const lootAdd=()=>{for(const r of orbRooms)if(rooms[r].hero)loot[r]+=N.orbGold;for(const l of lures)loot[l.rid]+=N.monkeyGold};
 const fake=()=>{for(const r of fakeRooms)if(rooms[r].hero){loot[r]+=N.fake;fakeIn[r]=(fakeIn[r]||0)+N.fake}};
 const take=(h,rid,a)=>{const f=fakeIn[rid];if(f>0&&h.pb){const k=M_min(f,a);fakeIn[rid]=f-k;h.pb.fake+=k}
  if(orbRooms.has(rid)&&!orbDone.has(rid)){orbDone.add(rid);ev('perkB',{k:'orb',who:h.id,room:rid,dmg:N.orbDmg,hp:M_max(0,rd(h.hp-N.orbDmg)),x:r2(h.x),z:r2(h.z)});api.hurtH(h,N.orbDmg,'trap')}};
 const drop=(h,rid)=>{if(h.pb&&h.pb.fake>0){fakeIn[rid]=(fakeIn[rid]||0)+M_min(h.pb.fake,h.carry);h.pb.fake=0}};
 const fakeOut=h=>{if(!h.pb)return 0;const f=M_min(h.pb.fake,h.carry);if(f>0)ev('perkB',{k:'fools',who:h.id,amount:rd(f)});h.pb.fake=0;return f};
 /* ---- combat ---- */
 const pref=(u,f)=>{const p=u.pb;let k=0;if(p.squish&&squishy(f))k+=N.squishPref;if(p.dk&&f===strongest())k+=N.dkPref;return k};
 /* the hero a minion goes for first: the strongest one (Fallen Champion), else the nearest healer / magic user in its room (Squishy One) */
 const focus=(u,cur)=>{const p=u.pb;if(p.dk){const s=strongest();if(s)return s}
  if(p.squish&&u.room>=0){if(cur&&squishy(cur)&&api.inside(cur))return cur;let b=null,bd=N.squishReach;for(const h of H){if(!h.alive||!api.inside(h)||!squishy(h))continue;const d=hyp(h.x-u.x,h.z-u.z);if(d<bd&&(h.room===u.room||d<N.squishReach)){bd=d;b=h}}return b}
  return null};
 const atk=(u,t)=>{const p=u.pb;if(p===null)return u.atk;let a=u.atk;
  if(p.gang){let n=0;for(const o of M)if(o!==u&&o.alive&&o.tgt&&o.room===u.room&&kindIs(o.k,{type:['goblinoid']}))n++;a+=N.gang*n}
  if(p.hoard)a+=Math.floor((loot[u.home]||0)/N.hoard);
  if(p.squish&&squishy(t))a*=N.squish;
  return a};
 const def=(h,m)=>night&&shrine.has(m.room)&&isMagic(h)?N.nightDef:1;
 const heal=()=>night?N.nightHeal:1;
 const trapDmg=(u,d)=>u.pb!==null&&u.pb.trapK?r1(d*u.pb.trapK):d;
 const hit=(u,tgs,d)=>{const p=u.pb,T=now();
  for(const h of tgs)if(h.pb&&h.pb.napU>T){h.pb.napU=0;api.setAnim(h,'hit',.4);ev('perkB',{k:'wake',who:h.id,by:u.id})}
  if(p===null)return;
  if(p.leech&&u.alive&&u.hp<u.max){const g=M_min(u.max-u.hp,d*tgs.length*p.leech);if(g>0){u.hp+=g;ev('drain',{who:u.id,amount:r1(g),hp:rd(u.hp),why:'leech'})}}
  if(p.web&&!p.webUsed){const t=tgs[0];if(t.alive&&t.pb&&!t.pb.pin&&t.room>=0){p.webUsed=true;t.pb.pin={by:u,room:t.room};pins.push(t);ev('perkB',{k:'pin',who:t.id,by:u.id,room:t.room})}}
  if(p.dk)for(const h of tgs)if(!h.alive&&!h.pb.dkd){h.pb.dkd=true;u.max=r1(u.max*N.dkGrow);u.hp=M_min(u.max,r1(u.hp*N.dkGrow));u.atk=r2(u.atk*N.dkGrow);ev('perkB',{k:'grow',who:u.id,victim:h.id,hp:rd(u.hp),max:u.max,atk:u.atk})}};
 /* ---- minions falling ---- */
 const defeat=m=>{const p=m.pb;if(p===null||p.grudge===undefined)return;p.grudge++;m.max=r1(p.g0.max*(1+N.grudge*p.grudge));m.atk=r2(p.g0.atk*(1+N.grudge*p.grudge));ev('perkB',{k:'grudge',who:m.id,n:p.grudge,max:m.max,atk:m.atk})};
 const sit=m=>{const p=m.pb;if(p===null||!p.immortal)return false;const lr=lairs[m.lair];if(!lr||!lr.alive)return false;const T=now();
  m.alive=false;m.hp=0;m.deadT=T;m.tgt=null;m.tgtId=null;m.swing=null;api.setAnim(m,'die',1);p.sit=true;p.upT=T+N.sitS;defeat(m);if(!sitters.includes(m))sitters.push(m);
  ev('perkB',{k:'sit',who:m.id,room:m.room,dur:N.sitS,x:r2(m.x),z:r2(m.z)});return true};
 const died=(m,why)=>{const p=m.pb,T=now();
  for(const d of demons)if(!d.up)d.n++;
  if(p===null)return;defeat(m);p.webUsed=false;
  if(p.bones){const hs=H.filter(h=>api.inside(h)&&h.room===m.room&&m.room>=0);if(hs.length){const took=hs.map(h=>{api.hurtH(h,N.bones,'monster');return N.bones});
   ev('attack',{who:m.id,target:hs[0].id,room:m.room,dmg:took[0],hp:M_max(0,rd(hs[0].hp)),aoe:'Bone Shards',also:hs.slice(1).map((h,i)=>({target:h.id,dmg:took[i+1],hp:M_max(0,rd(h.hp))}))})}}
  if(p.split&&!p.child){const out=[];for(const s of[-1,1]){const c=mkUnit({k:m.k,name:'Little '+m.name,icon:m.icon,atk:r2(m.atk*.5),guard:M_max(1,m.guard)},m.home,m.x+s*.18,m.z,M_max(1,r1(m.max*.5)));
    c.homePt={x:m.homePt.x,z:m.homePt.z};c.r=M_max(.1,m.r*.7);c.look=[null,0,.7];P(c).child=true;out.push(c.id);if(m.lastBy&&api.inside(m.lastBy))api.engage(c,m.lastBy,'hit',true)}
   ev('perkB',{k:'split',who:m.id,units:out,room:m.room,x:r2(m.x),z:r2(m.z)})}
  if(p.dk)p.back=T+N.dkBack};
 /* ---- statuses that hold a unit (sleep, nap) ---- */
 const held=u=>{const p=u.pb,T=now();return p.napU>T||p.sleepU>T};
 /* ---- heroes walking into card rooms ---- */
 const enter=(h,r)=>{const T=now(),p=h.pb;
  if(bedRooms.has(r)&&T-(p.bed[r]||-99)>N.napGap){p.bed[r]=T;
   if(rnd()<h.res)ev('perkB',{k:'resist',who:h.id,room:r,res:r2(h.res)});
   else{p.napU=T+N.nap;h.swing=null;api.setAnim(h,'think',N.nap);ev('status',{who:h.id,k:'sleep',dur:N.nap,by:null})}}
  for(const d of demons)if(!d.up&&d.rid===r)summon(d,h)};
 const summon=(d,h)=>{const q=d.rect,x=q.x+q.w/2,z=q.y+q.h/2,hp=N.demonHp+N.demonPerHp*d.n;
  const m=mkUnit({k:'imp',name:'Bound Demon',icon:'👿',atk:N.demonAtk+N.demonPerAtk*d.n,guard:1},d.rid,x,z,hp);
  m.r=.25;m.kf=.8;m.dur=1;m.su=.6;m.rate=2;m.aoe={name:'Hellfire',hits:99,share:1,room:true};m.look=['#5a0a1a',.55,2.4];d.up=m;fee+=N.demonFee;
  ev('perkB',{k:'demon',who:m.id,room:d.rid,hp,atk:m.atk,fed:d.n,x:r2(x),z:r2(z)});api.engage(m,h,'seen',true)};
 /* ---- traps ---- */
 const trap=(h,t,rid)=>{const T=now();
  if(t.pbCoals&&h.alive){const e=EN();if(e)e.burn(h,N.coalDps,N.coalS,null)}
  if(stoneRooms.has(rid)&&!rearms.some(q=>q.h===h&&q.t===t))rearms.push({h,t,rid,at:T+N.stones})};
 const lure=(s,d)=>{let best=-1,bd=1e9;for(const l of lures){if(l.b.by||loot[l.rid]<=1e-6||l.rid===s.room||!(d[l.rid]<bd))continue;bd=d[l.rid];best=l.rid}return best};
 const lured=r=>lures.some(l=>l.rid===r&&!l.b.by);
 /* ---- once per step ---- */
 const step=()=>{const T=now();
  // heroes walking into rooms with cards on them (beds, demon pacts)
  if(bedRooms.size||demons.length)for(const h of H){if(!api.inside(h)){continue}if(h.room!==h.pb.last){h.pb.last=h.room;if(h.room>=0)enter(h,h.room)}}
  // healing moss: minions in a fight heal 2 HP a second
  if(mossRooms.size&&(mossT-=DT)<=1e-9){mossT+=1;for(const m of M)if(m.alive&&m.visible&&mossRooms.has(m.room)&&m.hp<m.max&&(m.tgt||T-m.lastByT<2)){const g=M_min(N.moss,m.max-m.hp);m.hp+=g;ev('heal',{who:m.id,target:m.id,room:m.room,amount:r1(g),hp:rd(m.hp)})}}
  // living stones: traps re-arm 10 s after they fired
  for(let i=rearms.length-1;i>=0;i--){const q=rearms[i];if(T<q.at-1e-9)continue;rearms.splice(i,1);if(!q.h.alive||q.h.out)continue;
   if(q.t===halls[q.rid])q.h.hallHit.clear();else q.h.armed=true;ev('perkB',{k:'rearm',room:q.rid,plan:q.t.p.id,who:q.h.id})}
  if(stoneRooms.size)for(const r of stoneRooms){const b=boulders[r];if(!b||!b.by)continue;if(!b.pbAt)b.pbAt=T+N.stones;else if(T>=b.pbAt-1e-9){b.by=null;b.sprung=false;b.pbAt=0;ev('perkB',{k:'rearm',room:r,plan:b.p.id})}}
  // the ancient wyrm wakes up
  for(const m of wyrms){const p=m.pb;if(p.sleepU&&T>=p.sleepU-1e-9){p.sleepU=0;const add=m.max*(N.wyrmK-1);m.max=r1(m.max*N.wyrmK);if(m.alive)m.hp=M_min(m.max,r1(m.hp+add));m.atk=r2(m.atk*N.wyrmK);ev('perkB',{k:'wake',who:m.id,hp:rd(m.hp),max:m.max,atk:m.atk,wyrm:true})}}
  // stubborn trolls get up
  for(const m of sitters){const p=m.pb;if(!p.sit)continue;const lr=lairs[m.lair];if(!lr.alive){p.sit=false;ev('die',{who:m.id,room:m.room,lair:m.lair,why:'hero',x:r2(m.x),z:r2(m.z)});continue}
   if(T>=p.upT-1e-9){p.sit=false;m.alive=true;m.gone=false;m.visible=true;m.hp=r1(m.max/2);m.swing=null;m.thinkT=0;m.path=null;m.cd=0;m.fx=null;api.setAnim(m,'idle');ev('perkB',{k:'getup',who:m.id,room:m.room,hp:rd(m.hp),x:r2(m.x),z:r2(m.z)})}}
  // the Fallen Champion comes back to the entrance
  for(const m of dks){const p=m.pb;if(m.alive||!p.back||T<p.back-1e-9)continue;p.back=0;m.alive=true;m.gone=false;m.visible=true;m.hp=m.max;m.x=m.px=m.homePt.x;m.z=m.pz=m.homePt.z;m.room=m.home;m.base=m.home;
   m.tgt=null;m.tgtId=null;m.swing=null;m.thinkT=0;m.path=null;m.fx=null;m.job={kind:'idle',room:m.home};m.idle={st:'rest',t:.3,poi:null,visit:false};api.setAnim(m,'idle');ev('perkB',{k:'return',who:m.id,room:m.home,hp:rd(m.hp),x:r2(m.x),z:r2(m.z)})}
  // the kraken's tentacles reach into every adjoining room
  for(const m of krakens){const p=m.pb;if(!m.alive||!api.inside(m)||T<p.lashT||(m.fx&&T<m.fx.stun)||m.room<0)continue;const nb=nbRoom[m.room],c=[];
   for(const h of H)if(api.inside(h)&&(h.room===m.room||nb.has(h.room)))c.push([hyp(h.x-m.x,h.z-m.z),h]);if(!c.length)continue;
   c.sort((a,b)=>a[0]-b[0]||(a[1].id<b[1].id?-1:1));const tg=c.slice(0,N.lashN).map(x=>x[1]),d=r1(m.atk*api.multAt(m.room));p.lashT=T+N.lashCd;
   const took=tg.map(h=>api.takeHit(h,d));ev('attack',{who:m.id,target:tg[0].id,room:tg[0].room,dmg:took[0],hp:M_max(0,rd(tg[0].hp)),aoe:'Tentacle Lash',also:tg.slice(1).map((h,i)=>({target:h.id,dmg:took[i+1],hp:M_max(0,rd(h.hp))}))});
   const e=EN();for(const h of tg){if(h.hp<=0)api.killHero(h,'monster');else{api.onHit(h,m);if(e)e.knock(h,2*h.x-m.x,2*h.z-m.z,N.lashPull,m)}}}};
 /* webbed heroes cannot leave their room while the spider lives (called after movement, before rooms are recomputed) */
 const pin=()=>{for(let i=pins.length-1;i>=0;i--){const h=pins[i],q=h.pb.pin;
  if(!h.alive||h.out||!q){pins.splice(i,1);continue}
  if(!q.by.alive){h.pb.pin=null;pins.splice(i,1);ev('perkB',{k:'unpin',who:h.id,by:q.by.id});continue}
  if(roomAt(h)!==q.room){h.x=h.px;h.z=h.pz}}};
 /* ---- api for raid.js ---- */
 const self={spec,dress,ready,heroes,lootAdd,fake,take,drop,fakeOut,pref,focus,atk,def,heal,trapDmg,hit,sit,died,held,step,pin,trap,lure,lured,fee:()=>fee,N};
 return self}

/* feed lines for game.js ('perkB' events). nm(unit id) -> the unit's display name */
function feed(e,nm){switch(e.k){
 case'orb':return'🔮 '+nm(e.who)+' touches the <b>Do Not Touch Orb</b>: '+e.dmg+' damage!';
 case'fools':return'🎭 '+e.amount+'g of '+nm(e.who)+'\'s haul is <b>Fool\'s Gold</b>';
 case'wake':return e.wyrm?'🐲 '+nm(e.who)+' <b>wakes</b>, ancient and furious (+50% health and attack)':'💤 '+nm(e.who)+' is jolted awake';
 case'pin':return'🕸 '+nm(e.who)+' is <b>stuck in the web</b> until the spider dies';
 case'unpin':return'🕸 '+nm(e.who)+' tears free of the web';
 case'grow':return'⚔️ '+nm(e.who)+' grows stronger on '+nm(e.victim)+'\'s fall';
 case'grudge':return'😤 '+nm(e.who)+' <b>holds a grudge</b> (+'+Math.round(e.n*15)+'%)';
 case'sit':return'♾️ '+nm(e.who)+' <b>sits down</b>, too stubborn to die';
 case'getup':return'♾️ '+nm(e.who)+' <b>gets back up</b>';
 case'split':return'🟢 '+nm(e.who)+' <b>splits in two</b>';
 case'resist':return'🛏️ '+nm(e.who)+' resists the plush beds';
 case'demon':return'👿 A <b>Bound Demon</b> is summoned'+(e.fed?' (fed by '+e.fed+' fallen minions)':'');
 case'rearm':return'👁️ The living stones <b>reset</b> a trap';
 case'return':return'⚔️ '+nm(e.who)+' <b>returns</b> to the entrance';
 default:return''}}
return{attach,feed,res,resists:(u,rnd)=>rnd()<(u.res||0),MINE,N_:null};
})();
if(typeof module!=='undefined')module.exports={PerkFxB};
