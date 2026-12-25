'use strict';
/* perkfx-a.js: the perk cards of batch A (the commons and the epics) inside the raid engine. Global PerkFxA, no DOM, no Math.random (the engine's seeded rnd).
   Loaded after raid.js (index.html, plans.html, tools). raid.js calls PerkFxA.attach(R, api) once per raid, after the lairs, minions and traps are built and
   before the heroes; it returns null when none of these cards is in the dungeon, so such raids run exactly as before at no cost.
   Hooks raid.js calls (marked "perk hook A" there): pre inMul outMul hit fall heroDied loot cross held step fear.
   Card rules and numbers: tools/PERKS_NOTES.md (batch A). Events: 'perk' {card, who?, target?, room?, hits?[{id,dmg}], ...} (game.js draws them), plus status/miss/drop/squadWiped. */
var PerkFxA=(function(){
const MINE=new Set(['perk_early_riser','perk_first_bite','perk_sturdy_posts','perk_thick_skull','perk_pickpockets','perk_belly_flop','perk_warm_stew','perk_shiny_scales','perk_heavy_coins',
 'perk_slippery_floor','perk_scary_graffiti','perk_extra_spikes','perk_barbed_arrows','perk_squeaky_hinges','perk_rat_swarm','perk_tripwire','perk_bat_roost','perk_bat_screech',
 'perk_blood_frenzy','perk_turncoat','perk_collapsing_ceiling','perk_goblin_king','perk_two_heads','perk_inferno_moat','perk_mirror_door','perk_medusa','perk_minotaur','perk_vampire_lord',
 'perk_gelatinous_cube','perk_crushing_walls']);
/* the numbers (seconds, damage, multipliers) */
const K={respawn:.75,lairHp:1.6,scare:2,arrowTaken:.5,pick:2,flop:20,stew:15,dazzle:3,coins:1.35,slip:2,fear:.15,spikes:2,barbs:3,jam:.5,jamR:.5,trip:3,screech:.2,
 frenzyAtk:.25,frenzyHeal:.5,turnAt:.3,ceiling:70,ceilingDelay:1.5,blocked:10,king:5,crown:1.5,heads:1.5,spill:20,
 gaze:{cd:4,stun:5},charge:3,leech:1,engulf:{stun:4,gold:1e9},walls:{dps:8,dur:6}};
const PALADINS=['paladin','archon'];
const r1=v=>Math.round(v*10)/10,r2=v=>Math.round(v*100)/100,rd=Math.round,hyp=Math.hypot;
function attach(R,api){
 const inv=(G.inv||[]).filter(c=>c.on&&MINE.has(c.id));if(!inv.length)return null;
 const ev=api.ev,rnd=api.rnd,now=api.now,M=api.M,H=api.H,lairs=api.lairs,hosts=api.hosts,loot=api.loot,A=api.A,N=api.N,EN=api.EN,roomOf=A.roomOf;
 const st=u=>u.pa||(u.pa={}),has=(ids,id)=>ids.indexOf(id)>=0,typeOf=k=>(MIN[k]||{}).type;
 const msg=(card,o)=>ev('perk',Object.assign({card},o));
 /* ---------- lair cards (applied once, before the raid's init snapshot) ---------- */
 const frenzy=[],kings=[],screech=[],dazzle=[];
 lairs.forEach(lr=>{const host=hosts.find(h=>h.pi===lr.pi);if(!host)return;const ids=perkIds(host.pl).filter(i=>MINE.has(i));if(!ids.length)return;const ms=lr.mins;
  if(has(ids,'perk_early_riser'))lr.every=r2(lr.every*K.respawn);
  if(has(ids,'perk_sturdy_posts')){lr.max=rd(lr.max*K.lairHp);lr.hp=lr.max}
  for(const m of ms){
   if(has(ids,'perk_first_bite'))st(m).scare=true;
   if(has(ids,'perk_thick_skull')&&typeOf(m.k)==='undead')st(m).arrowHalf=true;
   if(has(ids,'perk_pickpockets')&&typeOf(m.k)==='goblinoid')st(m).pick=K.pick;
   if(has(ids,'perk_belly_flop')&&m.k==='ogre')st(m).flop=K.flop;
   if(has(ids,'perk_warm_stew')&&m.k==='troll'){m.max=r1(m.max+K.stew);m.hp=m.max}
   if(has(ids,'perk_blood_frenzy'))st(m).fr=0;
   // augmented kinds: each minion gets its own copy of the kind's mechanics (enemies.js SPEC objects are shared)
   if(has(ids,'perk_medusa')&&m.mech&&m.mech.gaze)m.mech=Object.assign({},m.mech,{gaze:Object.assign({},m.mech.gaze,K.gaze)});
   if(has(ids,'perk_minotaur')&&m.k==='minotaur'){m.guard=2;if(m.mech&&m.mech.charge)m.mech=Object.assign({},m.mech,{charge:Object.assign({},m.mech.charge,{mult:K.charge})})}
   if(has(ids,'perk_vampire_lord')&&m.k==='vampire'){if(m.mech)m.mech=Object.assign({},m.mech,{leech:K.leech});st(m).shy=true}
   if(has(ids,'perk_gelatinous_cube')&&m.mech&&m.mech.engulf)m.mech=Object.assign({},m.mech,{engulf:Object.assign({},m.mech.engulf,K.engulf)});
   if(has(ids,'perk_bat_screech')&&m.k==='bat'){st(m).screech=true;screech.push(m)}}
  if(has(ids,'perk_blood_frenzy'))frenzy.push(lr);
  if(has(ids,'perk_shiny_scales')&&ms.some(m=>typeOf(m.k)==='dragon'))dazzle.push({lr,room:lr.room,seen:new Set()});
  if(has(ids,'perk_goblin_king')){const m=ms.find(x=>x.k==='goblin');if(m){m.max=r1(m.max*K.king);m.hp=m.max;m.name='Goblin King';m.icon='👑';m.pdress='king';m.look=['#ffd23a',.45,1.3];st(m);kings.push(m)}}
  if(has(ids,'perk_two_heads')){const m=ms.find(x=>x.k==='ogre');if(m){m.max=r1(m.max*K.heads);m.hp=m.max;m.haste=(m.haste||1)*2;m.name='Two-Headed Ogre';m.pdress='heads';m.look=['#8a5a3a',.25,1.2]}}});
 if(kings.length)for(const m of M){const t=typeOf(m.k);if(t==='goblinoid'||t==='demon')st(m).crown=true} // every goblin and imp in the dungeon
 /* ---------- trap cards ---------- */
 const spill=new Map(),spilled=new Set();
 for(const h of hosts){if(h.p.type!=='trap')continue;const ids=perkIds(h.pl);if(!ids.length)continue;
  if(has(ids,'perk_extra_spikes')&&h.p.perTile&&api.halls[h.rid]){const hl=api.halls[h.rid];hl.per=r1(hl.per*(h.p.perTile+K.spikes)/h.p.perTile)} // keeps Cruel Whetstone's x1.4
  if(has(ids,'perk_barbed_arrows')&&h.p.arrow){const cells=new Set(rectCells(h.pl.rect));for(const a of api.slits)if(cells.has(a.from))a.dmg=r1(a.dmg*(h.p.arrow+K.barbs)/h.p.arrow)}
  if(has(ids,'perk_inferno_moat'))for(const q of A.doorList)if(q.a===h.rid||q.b===h.rid){const o=q.a===h.rid?q.b:q.a;if(o!==h.rid)spill.set(o,h.rid)}
  if(has(ids,'perk_crushing_walls'))for(const w of api.wallsOf())if(w.rid===h.rid&&w.p.id===h.p.id){const sharp=w.dps/w.p.dps;w.p=Object.assign({},w.p,K.walls);w.dps=r1(K.walls.dps*sharp)}}
 /* ---------- room and door cards ---------- */
 const roomsOf=id=>inv.filter(c=>c.id===id&&c.on.rc!==undefined&&G.grid[c.on.rc]).map(c=>roomOf[c.on.rc]).filter(r=>r>=0);
 const heavy=new Set(roomsOf('perk_heavy_coins')),grease=new Set(roomsOf('perk_slippery_floor')),graffiti=new Set(roomsOf('perk_scary_graffiti')),fearP=new Map();
 const rats=new Map(roomsOf('perk_rat_swarm').map(r=>[r,false])),bats=new Map(roomsOf('perk_bat_roost').map(r=>[r,false])),life=new Map(roomsOf('perk_turncoat').map(r=>[r,false]));
 const ceil=new Map(roomsOf('perk_collapsing_ceiling').map(r=>[r,{n:0,at:-1,open:-1,doors:[],done:false}]));
 const doorsOf=id=>inv.filter(c=>c.id===id&&c.on.cell!==undefined&&A.doorList.some(q=>q.cell===c.on.cell&&q.d===c.on.d)).map(c=>{const cl=c.on.cell,d=c.on.d;
  return{cell:cl,d,nb:cl+(d===1?1:N),x:cl%N+(d===1?1:.5),z:((cl/N)|0)+(d===2?1:.5),used:false,said:{}}});
 const trips=doorsOf('perk_tripwire'),hinges=doorsOf('perk_squeaky_hinges'),mirrors=doorsOf('perk_mirror_door'),tele=[],slowed=[];
 const through=(q,pc,c)=>(pc===q.cell&&c===q.nb)||(pc===q.nb&&c===q.cell);
 const farRoom=()=>{const d=api.dH(api.ent);let b=-1;for(const r of A.rooms)if(r.hero&&d[r.id]!==Infinity&&(b<0||d[r.id]>d[b]))b=r.id;return b};
 /* lair-less minions that fight at once and never respawn (Rat Problem, Bats in the Rafters) */
 const spawnPack=(k,n,rid,h,card)=>{const mk=MIN[k];if(!mk)return;const out=[];
  for(let i=0;i<n;i++){const q=api.randomPoint(rid,.3),m=api.mkMinion({id:'m'+M.length,lair:-1,k,name:mk.name,icon:mk.icon,atk:buffed(mk.atk),guard:1,smart:false},rid);
   m.hp=m.max=Math.max(1,rd(buffed(mk.hp1||mk.hp*MINION_HP)));m.x=m.px=q.x;m.z=m.pz=q.z;m.homePt={x:q.x,z:q.z};m.yaw=rnd()*6.28;m.idle={st:'rest',t:.5,poi:null,visit:false};
   M.push(m);R.units.push(m);out.push(m.id);if(h&&api.inside(h))api.engage(m,h,'hit',true)}
  msg(card,{who:out[0],target:h?h.id:null,room:rid,k,units:out})};
 /* Lifeline: the hero leaves its party (drops its loot) and a minion with its body, health and blows takes its place */
 const turn=(h,rid)=>{const s=h.sq;
  if(h.carry>0){loot[rid]+=h.carry;api.pileSet(rid);ev('drop',{who:h.id,party:h.party,room:rid,amount:rd(h.carry),x:r2(h.x),z:r2(h.z)});h.carry=0}
  h.alive=false;h.visible=false;h.gone=true;h.out=true;h.tgt=null;h.tgtId=null;h.swing=null;h.goal=null;h.state='dead';
  const m=api.mkMinion({id:'m'+M.length,lair:-1,k:h.model,name:h.name+' (turned)',icon:h.icon,atk:r2(h.atk*h.fight),guard:2,smart:false},rid);
  for(const f of['r','kf','dur','su','ranged','rng','rate','aoe'])m[f]=h[f];
  m.hp=h.hp;m.max=h.max;m.x=m.px=h.x;m.z=m.pz=h.z;m.yaw=h.yaw;m.homePt={x:h.x,z:h.z};m.idle={st:'rest',t:.3,poi:null,visit:false};m.turn=h.cls;m.pdress='turn';
  M.push(m);R.units.push(m);
  msg('perk_turncoat',{who:m.id,from:h.id,room:rid,turn:true,x:r2(h.x),z:r2(h.z)});
  if(!api.live(s).length){s.alive=false;ev('squadWiped',{squad:s.id,party:s.party,room:rid})}};
 /* Dodgy Ceiling: 70 damage shared by the heroes in the room, the doors back toward the entrance shut for heroes for 10 s */
 const collapse=(rid,cl)=>{const hs=H.filter(h=>api.inside(h)&&h.room===rid),per=hs.length?r1(K.ceiling/hs.length):0,d=api.dH(api.ent);
  cl.doors=A.doorList.filter(q=>(q.a===rid||q.b===rid)&&d[q.a===rid?q.b:q.a]<d[rid]);
  msg('perk_collapsing_ceiling',{room:rid,dmg:K.ceiling,state:'fall',hits:hs.map(h=>({id:h.id,dmg:per})),doors:cl.doors.map(q=>({cell:q.cell,d:q.d}))});
  for(const h of hs){api.hurtH(h,per,'trap');if(h.alive)api.setAnim(h,'hit',.4)}
  for(const q of cl.doors)api.blockDoor(q.cell,q.d,true);if(cl.doors.length)cl.open=now()+K.blocked};
 /* Wrong Door: the squad (all but the hero furthest back) is moved to the room farthest from the entrance */
 const teleport=t=>{const s=t.s,q=t.q,l=api.live(s).filter(h=>h.visible),far=farRoom();if(!l.length||far<0)return;
  let left=null;if(l.length>1){left=l[0];for(const h of l)if(hyp(h.x-q.x,h.z-q.z)>hyp(left.x-q.x,left.z-q.z))left=h}
  const go=l.filter(h=>h!==left),from=s.room,T=now();
  for(const h of go){const p=api.heroSpot(h,far);h.x=h.px=p.x;h.z=h.pz=p.z;h.path=null;h.goal=null;h.tgt=null;h.tgtId=null;h.swing=null;h.cc=h.cell=api.cellOf(h.x,h.z);h.room=far;h.lastIn[far]=T}
  if(s.mode!=='retreat'){s.next=far;s.target=far;s.work=null;s.think=0;s.wait=0}
  msg('perk_mirror_door',{who:go[0].id,squad:s.id,heroes:go.map(h=>h.id),left:left?left.id:null,from,to:far,x:r2(q.x),z:r2(q.z),tp:true})};
 /* ---------- hooks ---------- */
 const P={};
 P.inMul=(u,m)=>m.pa.arrowHalf&&u.ranged==='arrow'?K.arrowTaken:1; // Thick Skulls: arrows do half
 P.outMul=(u,t)=>{const p=u.pa;let k=1; // a minion's blow
  if(p.scare){p.scare=false;k*=K.scare;msg('perk_first_bite',{who:u.id,target:t.id,room:u.room})}
  if(p.fr)k*=1+p.fr;
  if(p.crown){for(const m of kings)if(m.alive){k*=K.crown;break}}
  return k};
 P.hit=(u,tgs)=>{const g=u.pa.pick;if(!g)return; // Sticky Fingers
  for(const h of tgs){if(!h.alive||!(h.carry>0))continue;const a=Math.min(g,h.carry),rid=h.room>=0?h.room:u.room;if(rid<0)continue;h.carry-=a;loot[rid]+=a;api.pileSet(rid);msg('perk_pickpockets',{who:u.id,target:h.id,amount:r1(a),room:rid})}};
 P.fall=m=>{const f=m.pa.flop;if(!f||m.room<0)return; // Belly Flop
  const hs=H.filter(h=>api.inside(h)&&h.room===m.room);if(!hs.length)return;const per=r1(f/hs.length);
  msg('perk_belly_flop',{who:m.id,room:m.room,dmg:f,hits:hs.map(h=>({id:h.id,dmg:per})),x:r2(m.x),z:r2(m.z)});
  for(const h of hs){api.hurtH(h,per,'monster');if(h.alive)api.setAnim(h,'hit',.4)}};
 P.held=u=>{if(!u.pa.shy||u.room<0)return false; // Late-Night Guest: no fighting while a paladin or archon is in the room
  for(const h of H)if(h.alive&&!h.out&&h.visible&&h.room===u.room&&PALADINS.indexOf(h.cls)>=0){const T=now();if(!(u.pa.cowT>T-4)){u.pa.cowT=T;msg('perk_vampire_lord',{who:u.id,target:h.id,room:u.room})}u.swing=null;return true}
  return false};
 if(screech.length)P.pre=(u,t)=>{if(u.side!=='h'||u.room<0)return false; // Echo Screech: 1 hero blow in 5 misses while a bat of the lair is in the room
  let on=false;for(const b of screech)if(b.alive&&b.visible&&b.room===u.room){on=true;break}
  if(!on||rnd()>=K.screech)return false;ev('miss',{who:u.id,target:t.id,screech:true});return true};
 if(frenzy.length)P.heroDied=(h,rid)=>{for(const lr of frenzy){const ms=lr.mins.filter(m=>m.alive&&m.room===rid);if(!ms.length)continue; // Blood Frenzy
  const out=[];for(const m of ms){const g=(m.max-m.hp)*K.frenzyHeal;m.hp=Math.min(m.max,m.hp+g);m.pa.fr=r2((m.pa.fr||0)+K.frenzyAtk);out.push({id:m.id,heal:r1(g),hp:rd(m.hp)})}
  msg('perk_blood_frenzy',{who:ms[0].id,room:rid,units:out,atk:r2(1+ms[0].pa.fr)})}};
 if(heavy.size||rats.size)P.loot=(h,rid,a)=>{if(rats.get(rid)===false){rats.set(rid,true);spawnPack('rat',2+api.ri(3),rid,h,'perk_rat_swarm')}return heavy.has(rid)?a/K.coins:a};
 if(graffiti.size)P.fear=s=>{const f=fearP.get(s.party);return f?K.fear*f.size:0};
 P.cross=(h,pc,c)=>{const from=pc>=0?roomOf[pc]:-1,to=c>=0?roomOf[c]:-1;
  for(const q of trips)if(!q.used&&through(q,pc,c)){q.used=true;if(EN)EN.stun(h,K.trip,null,'trip');msg('perk_tripwire',{who:h.id,room:to,x:r2(q.x),z:r2(q.z)})}
  for(const q of mirrors)if(!q.used&&through(q,pc,c)){q.used=true;tele.push({s:h.sq,q})}
  if(from===to)return;
  if(from>=0&&grease.has(from)&&EN&&h.alive){EN.stun(h,K.slip,null,'slip');msg('perk_slippery_floor',{who:h.id,room:from})}
  if(to<0||!h.alive)return;
  if(graffiti.has(to)){let f=fearP.get(h.party);if(!f)fearP.set(h.party,f=new Set());if(!f.has(to)){f.add(to);msg('perk_scary_graffiti',{who:h.id,room:to,party:h.party})}}
  if(spill.has(to)&&!spilled.has(h.id+':'+to)){spilled.add(h.id+':'+to);msg('perk_inferno_moat',{who:h.id,room:to,hits:[{id:h.id,dmg:K.spill}],x:r2(h.x),z:r2(h.z)});api.hurtH(h,K.spill,'trap');if(h.alive)api.setAnim(h,'hit',.4)}
  if(!h.alive)return;
  for(const z of dazzle)if(z.room===to&&!z.seen.has(h.id)){const d=z.lr.mins.find(m=>typeOf(m.k)==='dragon'&&m.alive&&m.visible);if(d){z.seen.add(h.id);if(EN)EN.stun(h,K.dazzle,d,'dazzle');msg('perk_shiny_scales',{who:h.id,by:d.id,room:to})}}
  if(bats.get(to)===false){bats.set(to,true);spawnPack('bat',1+api.ri(4),to,h,'perk_bat_roost')}
  const cl=ceil.get(to);if(cl&&!cl.done&&cl.at<0&&!H.some(o=>o!==h&&api.inside(o)&&o.cell>=0&&roomOf[o.cell]===to)){/* an entry = nobody was in the room a moment ago (o.cell: where o stood when last checked) */cl.n++;if(cl.n>=2)cl.at=now()+K.ceilingDelay}};
 P.step=()=>{const T=now();
  if(tele.length)for(const t of tele.splice(0))teleport(t);
  if(hinges.length){if(!(EN&&EN.on))for(const u of slowed)u.sk=1;slowed.length=0; // Stubborn Hinges: half speed in the doorway (EN.step resets u.sk every step while it is on)
   for(const h of H){if(!api.inside(h))continue;for(const q of hinges)if(Math.abs(h.x-q.x)<K.jamR&&Math.abs(h.z-q.z)<K.jamR){h.sk*=K.jam;slowed.push(h);const sq=h.sq.id;if(!(q.said[sq]>T-6)){q.said[sq]=T;msg('perk_squeaky_hinges',{who:h.id,squad:sq,x:r2(q.x),z:r2(q.z)})}break}}}
  if(life.size)for(const[rid,used]of life){if(used)continue;for(const h of H)if(api.inside(h)&&h.room===rid&&h.hp>0&&h.hp<h.max*K.turnAt){life.set(rid,true);turn(h,rid);break}}
  if(ceil.size)for(const[rid,cl]of ceil){if(cl.at>=0&&!cl.done&&T>=cl.at-1e-9){cl.done=true;collapse(rid,cl)}
   if(cl.open>0&&T>=cl.open-1e-9){cl.open=-1;for(const q of cl.doors)api.blockDoor(q.cell,q.d,false);msg('perk_collapsing_ceiling',{room:rid,state:'clear'})}}};
 return P}
return{attach,MINE,K};
})();
if(typeof module!=='undefined')module.exports={PerkFxA};
