'use strict';
/* perkfx-c.js: the rules of the batch-C perk cards (rare cards; notes in tools/PERKS_NOTES.md, section "Batch C").
   Loaded after raid.js. No DOM, no Math.random (nothing here is random). raid.js calls PerkFxC.attach(R, api) once per raid
   (hook calls are marked "perk hook C" in raid.js); attach returns null when none of these cards is in the dungeon, so a dungeon
   without them pays nothing. All numbers are in seconds. */
var PerkFxC=(function(){
const IDS=['perk_silence_ward','perk_darkness','perk_blood_price','perk_thorn_skin','perk_shield_wall','perk_goblin_bombs','perk_reassembly','perk_troll_blood',
 'perk_wing_buffet','perk_chain_lightning','perk_rearm','perk_boulder_return','perk_mimic_chest','perk_ghost_tenant','perk_necromancer_apprentice','perk_swinging_blade','perk_wolf_riders'];
/* tuning (seconds / tiles / damage) */
const K={thorns:.35,shield:.6,bombRng:3.5,bombV:3,necroEvery:8,bloodHp:1,buffetEvery:3,buffetDmg:10,buffetStun:5,buffetKb:1,chestGrab:2,chestGold:10,
 drain:2,forkHits:3,forkCd:5,slitCd:1,bladeDmg:18,exitK:2,darkK:.5,rideSpeed:2,rideHp:1.5};
const r1=v=>Math.round(v*10)/10,r2=v=>Math.round(v*100)/100,rd=Math.round,hyp=Math.hypot;
if(typeof Raid!=='undefined'&&Raid.PSPEED&&!Raid.PSPEED.bomb)Raid.PSPEED.bomb=K.bombV; // the goblin bomber's thrown bomb (tiles/s)

function attach(R,api){
 const ev=api.ev,now=api.now,M=api.M,H=api.H,lairs=api.lairs,DT=api.DT,inside=api.inside;
 const EN=()=>api.EN(); // enemies.js status API (stun, knock, heal, respawn) or null
 /* ---- which cards are where ---- */
 const lairCards=lairs.map(lr=>{const h=api.hosts.find(x=>x.pi===lr.pi);return h?api.perkIds(h.pl).filter(id=>IDS.includes(id)):[]});
 const roomsWith=id=>typeof roomCards==='function'?roomCards(id).filter(r=>r>=0):[];
 const hushR=new Set(roomsWith('perk_silence_ward')),darkR=new Set(roomsWith('perk_darkness').filter(r=>!roomLit(G.an.rooms[r]))),exitR=new Set(roomsWith('perk_blood_price'));
 const blades=new Map();for(const c of G.inv||[])if(c.id==='perk_swinging_blade'&&c.on&&c.on.cell!==undefined){const a=c.on.cell,b=a+(c.on.d===1?1:G.N);blades.set(a<b?a+':'+b:b+':'+a,{n:0,cell:c.on.cell,d:c.on.d})}
 const traps=[];for(const h of api.hosts)if(h.p.type==='trap'){const ids=api.perkIds(h.pl);if(ids.includes('perk_chain_lightning')||ids.includes('perk_rearm')||ids.includes('perk_boulder_return'))traps.push({h,ids})}
 if(!lairCards.some(l=>l.length)&&!hushR.size&&!darkR.size&&!exitR.size&&!blades.size&&!traps.length)return null;
 const fork=[],rearm=[],backB=[];
 for(const{h,ids}of traps){const rid=h.rid,objs=[api.trapAt[rid],api.halls[rid],api.boulders[rid]].filter(o=>o&&o.p===h.p).concat(api.slits.filter(a=>a.p===h.p));
  for(const o of objs){if(ids.includes('perk_chain_lightning')&&o===api.trapAt[rid]){o.pcFork=true;o.pcT=-99;fork.push(o)}
   if(ids.includes('perk_rearm')){o.pcRearm=true;rearm.push(o);if(o===api.boulders[rid])o.pcRid=rid}
   if(ids.includes('perk_boulder_return')&&o===api.boulders[rid]){o.pcBack=true;backB.push(o)}}}
 const pcOf=u=>u.pc||(u.pc={});
 const say=(card,o)=>ev('perkC',Object.assign({card},o)); // feed lines: PerkFxC.feed(e) (game.js case 'perkC')
 /* units with a per-second job */
 const bloods=[],wings=[],ghosts=[],necros=[],bodies=[];
 let secT=1;
 /* ================= raid start: dress the minions of the lairs that hold a card ================= */
 const ready=()=>{
  lairs.forEach((lr,li)=>{const ids=lairCards[li];if(!ids.length)return;const has=id=>ids.includes(id),mins=lr.mins;
   const pick=ok=>mins.find(m=>ok(m)&&!m.titan&&!m.lich&&!(m.pc&&m.pc.role))||mins.find(ok)||null;
   for(const m of mins){
    if(has('perk_thorn_skin'))pcOf(m).thorn=K.thorns;
    if(has('perk_shield_wall'))pcOf(m).shield=lr;
    if(has('perk_troll_blood')&&m.k==='troll'){pcOf(m).blood=K.bloodHp;bloods.push(m)}
    if(has('perk_wing_buffet')&&(m.k==='dragon'||m.k==='drake')){pcOf(m).wing=0;wings.push(m)}
    if(has('perk_mimic_chest')&&m.k==='mimic')pcOf(m).hungry=true;
    if(has('perk_ghost_tenant')&&(m.k==='wisp'||m.k==='ghost')){m.dodge=1;pcOf(m).tenant=true;ghosts.push(m)} // only magic users can hurt it (enemies.js: magic users ignore a ghost's dodge)
    if(has('perk_wolf_riders')&&m.k==='goblin'){const p=pcOf(m);p.ride=true;m.look=['#8a6a4a',.45,1.1];m.kf*=K.rideSpeed;m.max=m.hp=r1(m.max*K.rideHp);m.name='Wolf Rider';m.icon='🐺'}
    if(has('perk_reassembly')&&m.k==='skeleton'){pcOf(m).reasm=true;bodies.push(m)}}
   if(has('perk_reassembly')&&mins.some(m=>m.k==='skeleton'))lr.every/=2; // respawn twice as fast
   if(has('perk_goblin_bombs')){const b=pick(m=>m.k==='goblin');if(b){const p=pcOf(b);p.role='bomber';b.look=['#ff7a2a',.5,1];b.ranged='bomb';b.rng=K.bombRng;b.aoe={name:'Firework',hits:99,share:1};b.name='Goblin Bomber';b.icon='🧨'}}
   if(has('perk_necromancer_apprentice')){const n=pick(m=>m.k==='skeleton');if(n){const p=pcOf(n);p.role='necro';n.look=['#3ad08a',.6,1.1];p.t=K.necroEvery;n.magic=true;n.ranged='bolt';n.rng=K.bombRng;n.smart=false;n.name='Necromancer Apprentice';n.icon='🪄';necros.push(n);
     for(const m of mins)if(m!==n&&m.k==='skeleton'&&!bodies.includes(m)){pcOf(m).corpse=true;bodies.push(m)}}}})};
 /* ================= Hush Ward: magic is stripped from a unit while it stands in a hushed room (MAGIC_TAGS, core.js) ================= */
 const strip=(o,keys)=>{if(!o)return o;let c=null;for(const k of keys)if(o[k]){if(!c)c=Object.assign({},o);delete c[k]}return c||o};
 const mute=u=>{const p=pcOf(u);u.hush=true;p.mu={hab:u.hab,c:u.c,ward:u.ward,aoe:u.aoe,mech:u.mech};let lost=magicUser(u);
  if(u.hab){u.hab=strip(u.hab,MAGIC_TAGS.ab);if(u.hab!==p.mu.hab)lost=true}
  if(u.c&&u.c.heal){u.c=Object.assign({},u.c,{heal:0});lost=true}
  if(u.ward>0){u.ward=0;lost=true}
  if(u.aoe&&MAGIC_TAGS.aoe.includes(u.aoe.name)){u.aoe=null;lost=true}
  if(u.mech){u.mech=strip(u.mech,MAGIC_TAGS.mech);if(u.mech!==p.mu.mech)lost=true}
  if(lost)ev('status',{who:u.id,k:'hush',dur:0,by:null})};
 const unmute=u=>{const p=u.pc,m=p.mu;u.hush=false;if(!m)return;u.hab=m.hab;u.c=m.c;if(u.ward===0)u.ward=m.ward;u.aoe=m.aoe;u.mech=m.mech;p.mu=null};
 /* ================= Snuffed Candles: heroes in the dark deal half damage ================= */
 const darken=(h,on)=>{const p=pcOf(h);if(!!p.dark===on)return;p.dark=on;if(on){h.atk*=K.darkK;ev('status',{who:h.id,k:'dark',dur:0,by:null})}else h.atk/=K.darkK};
 /* ================= a skeleton gets up where it fell ================= */
 const rise=(m,x,z,card,by)=>{m.alive=true;m.gone=false;m.visible=true;m.hp=m.max;m.x=m.px=x;m.z=m.pz=z;m.room=api.roomAt(x,z);if(m.room<0)m.room=m.home;
  m.tgt=null;m.tgtId=null;m.swing=null;m.thinkT=0;m.path=null;m.job={kind:'idle',room:m.room};m.idle={st:'rest',t:.4,poi:null,visit:false};api.setAnim(m,'idle');const e=EN();if(e)e.respawn(m)};
 const step=()=>{const T=now();
  if(hushR.size)for(const u of R.units){if(u.side==='x')continue;const want=u.alive&&u.room>=0&&hushR.has(u.room);if(want!==!!u.hush){if(want)mute(u);else unmute(u)}}
  if(darkR.size)for(const h of H)darken(h,h.alive&&!h.out&&h.room>=0&&darkR.has(h.room));
  // Some Assembly Required / Unpaid Intern: remember where a skeleton fell; a lair respawn puts it back there
  for(const m of bodies){const p=m.pc;if(!m.alive){if(!p.dead){p.dead=true;p.dx=m.x;p.dz=m.z}continue}
   if(p.dead){p.dead=false;if(p.reasm&&!p.raised){const x=p.dx,z=p.dz;m.x=m.px=x;m.z=m.pz=z;m.room=api.roomAt(x,z);if(m.room<0)m.room=m.home;m.job={kind:'idle',room:m.room};
     for(let i=R.events.length-1;i>=0&&R.events[i].t>=T-1e-9;i--){const e=R.events[i];if(e.e==='respawn'&&e.who===m.id){e.x=r2(x);e.z=r2(z);e.room=m.room;break}}
     say('perk_reassembly',{who:m.id,room:m.room,x:r2(x),z:r2(z)})}p.raised=false}}
  // Unpaid Intern: every 8 s the apprentice raises one fallen skeleton of its lair where it fell
  for(const n of necros){const p=n.pc;if(!n.alive||!n.visible||n.hush){p.t=K.necroEvery;continue}
   const e=EN();if(e&&e.held(n))continue;const lr=lairs[n.lair],dead=lr.mins.find(m=>!m.alive&&m!==n&&m.pc&&m.pc.dead);
   if(!dead){p.t=K.necroEvery;continue}
   if((p.t-=DT)>1e-9)continue;p.t=K.necroEvery;dead.pc.dead=false;dead.pc.raised=false;rise(dead,dead.pc.dx,dead.pc.dz);api.faceTo(n,dead.x,dead.z);api.setAnim(n,'attack',n.dur);
   ev('respawn',{who:dead.id,lair:lr.id,room:dead.room,hp:dead.hp,x:r2(dead.x),z:r2(dead.z),by:n.id});say('perk_necromancer_apprentice',{who:n.id,target:dead.id,room:dead.room,x:r2(dead.x),z:r2(dead.z)})}
  // once a second: Boiling Troll Blood, the Restless Tenant's drain
  if((secT-=DT)<=1e-9){secT+=1;
   for(const m of bloods){if(!m.alive||m.hp>=m.max)continue;if(H.some(h=>inside(h)&&h.room===m.room&&magicUser(h)&&!h.hush))continue;m.hp=Math.min(m.max,m.hp+m.pc.blood)}
   for(const g of ghosts){if(!g.alive||!g.visible||g.hush||g.room<0)continue;const e=EN();if(e&&e.held(g))continue;let b=null,bd=1e9;
    for(const h of H){if(!inside(h)||h.room!==g.room)continue;const d=hyp(h.x-g.x,h.z-g.z);if(d<bd){bd=d;b=h}}if(!b)continue;
    const d=Math.min(K.drain,Math.max(0,b.hp));ev('attack',{who:g.id,target:b.id,room:b.room,dmg:d,hp:Math.max(0,rd(b.hp-d)),aoe:'Life Drain'});api.hurtH(b,d,'monster');if(b.alive)api.onHit(b,g);
    if(g.hp<g.max){g.hp=Math.min(g.max,g.hp+d)}}}
  // Self-Winding Gears on a Rolling Boulder: it winds itself back up and rolls again at the first retreating hero in its room
  for(const b of rearm){if(b.pcRid===undefined||!b.sprung||b.pcRe||api.rolling(b))continue;const h=H.find(x=>inside(x)&&x.room===b.pcRid&&x.sq.mode==='retreat');
   if(h){b.pcRe=true;say('perk_rearm',{who:h.id,room:b.pcRid});api.rollBoulder(b.pcRid,b,h)}}};
 /* ================= blows ================= */
 // a hero's blow landed on minions tgs (done = damage each took): Spiked Collars hit back
 const struck=(u,tgs,done)=>{for(let i=0;i<tgs.length;i++){const m=tgs[i];if(!m.pc||!m.pc.thorn||!(done[i]>0)||!u.alive)continue;const d=r1(done[i]*m.pc.thorn);if(d<=0)continue;
  ev('attack',{who:m.id,target:u.id,room:u.room,dmg:d,hp:Math.max(0,rd(u.hp-d)),aoe:'Spiked Collar'});api.hurtH(u,d,'thorns')}};
 // damage a minion is about to take: Shield Wall
 const hurtK=(m,d)=>{const p=m.pc;if(!p.shield||m.room<0)return d;let n=0;for(const o of p.shield.mins)if(o.alive&&o.visible&&o.room===m.room&&++n>=2)return d*K.shield;return d};
 // a minion's blow landed on heroes tgs: Wing Buffet (every 3rd blow), Hungry Chest (every bite grabs and swallows gold)
 const mhit=(u,tgs,d)=>{const p=u.pc;if(!p)return;const e=EN(),t=tgs[0];
  if(p.wing!==undefined&&++p.wing%K.buffetEvery===0){let w=null;for(const h of H){if(!inside(h)||h.room<0)continue;if(h.room!==u.room&&!(hyp(h.x-u.x,h.z-u.z)<=(u.rng||2.6)&&api.sees(u,h)))continue;if(!w||h.hp<w.hp||(h.hp===w.hp&&h.id<w.id))w=h}
   if(w){ev('attack',{who:u.id,target:w.id,room:w.room,dmg:K.buffetDmg,hp:Math.max(0,rd(w.hp-K.buffetDmg)),aoe:'Wing Buffet'});say('perk_wing_buffet',{who:u.id,target:w.id,room:w.room});api.hurtH(w,K.buffetDmg,'monster');
    if(w.alive&&e){e.knock(w,u.x,u.z,K.buffetKb,u);e.stun(w,K.buffetStun,u,'stun')}}}
  if(p.hungry&&t&&t.alive){if(e)e.stun(t,K.chestGrab,u,'grab');const a=Math.min(t.carry||0,K.chestGold),rid=t.room>=0?t.room:u.room;
   if(a>0&&rid>=0){t.carry-=a;api.loot[rid]+=a;api.pileSet(rid);say('perk_mimic_chest',{who:u.id,target:t.id,amount:rd(a),room:rid})}}};
 /* ================= squads, sight, leashes ================= */
 const exitK=s=>{const r=s.focus>=0?s.focus:s.room;return r>=0&&exitR.has(r)?K.exitK:1}; // No Free Exit: breaking away takes twice as long
 const dark=rid=>darkR.has(rid);
 const chase=(m,t)=>!!(m.pc.ride&&t.side==='h'&&t.sq&&t.sq.mode==='retreat'&&t.carry>0); // Wolf Riders run down raiders fleeing with loot, whatever their leash
 /* ================= traps ================= */
 // Forked Coil: when the coil is set off, its full damage hits the 3 weakest heroes in the room (then it recharges for 5 s); true = handled
 const trap=(h,tp,rid)=>{if(!tp.pcFork)return false;const T=now();if(T-tp.pcT<K.forkCd)return true;tp.pcT=T;
  const hs=H.filter(x=>inside(x)&&x.room===rid).sort((a,b)=>a.hp-b.hp||(a.id<b.id?-1:1)).slice(0,K.forkHits);
  say('perk_chain_lightning',{who:h.id,room:rid,heroes:hs.map(x=>x.id)});
  for(const x of hs){const per=r1(tp.dmg*api.trapMul(x,tp));api.knowTrap(tp,x);ev('trap',{room:rid,squad:x.sq.id,plan:tp.p.id,dmg:tp.dmg,per,heroes:[x.id],x:r2(x.x),z:r2(x.z),fork:true});api.hurtH(x,per,'trap');if(x.alive)api.onHitTrap(x)}
  return true};
 // how many heroes share a room trap / spike tile: Self-Winding Gears = none when the squad is retreating
 const split=(h,t)=>t&&t.pcRearm&&h.sq.mode==='retreat'?1:api.squadN(h);
 const slitCd=(a,h,cd)=>a.pcRearm&&h&&h.sq.mode==='retreat'?K.slitCd:cd;
 // Round Trip: the boulder reaches the wall and rolls all the way back (true = keep the runner going)
 const bounce=q=>{if(q.kind!=='boulder'||!q.b.pcBack||q.pcBack)return false;const D=DIRS[q.dir],ex=q.ox+D[0]*q.len,ez=q.oz+D[1]*q.len;
  q.pcBack=true;q.dir=(q.dir+2)%4;q.ox=ex;q.oz=ez;q.s=0;q.hit=new Set();const E=DIRS[q.dir];
  ev('fire',{kind:'boulder',plan:q.b.p.id,room:q.rid,by:q.b.by,cells:q.b.cells,dir:q.dir,x:r2(ex),z:r2(ez),toX:r2(ex+E[0]*q.len),toZ:r2(ez+E[1]*q.len),speed:q.v,back:true});
  say('perk_boulder_return',{room:q.rid});return true};
 // Swinging Blade: a hero crossing a bladed door from cell a to cell b; every other hero is hit
 const cross=(h,a,b)=>{const k=a<b?a+':'+b:b+':'+a,bl=blades.get(k);if(!bl)return;if(bl.n++%2)return;const rid=api.roomOf[b],per=r1(K.bladeDmg*api.trapMul(h,null));
  ev('trap',{room:rid,squad:h.sq.id,plan:'perk_swinging_blade',name:'Swinging Blade',dmg:K.bladeDmg,per,heroes:[h.id],x:r2(h.x),z:r2(h.z),cell:bl.cell,d:bl.d});api.hurtH(h,per,'trap');if(h.alive)api.onHitTrap(h)};
 return{ready,step,struck,hurtK,mhit,exitK,dark,chase,trap,split,slitCd,bounce,cross,K}}
/* one feed line per perkC event (game.js); nm(id) = a unit's display name */
const feed=(e,nm)=>{const w=nm(e.who),t=nm(e.target);switch(e.card){
 case'perk_reassembly':return'🧩 '+w+' <b>pulls itself back together</b> where it fell';
 case'perk_necromancer_apprentice':return'🪄 '+w+' <b>raises</b> '+t+' where it fell';
 case'perk_mimic_chest':return'📦 '+w+' swallows <b>'+e.amount+'g</b> out of '+t+'\'s bag';
 case'perk_chain_lightning':return'⚡ The <b>Forked Coil</b> lashes the '+(e.heroes||[]).length+' weakest heroes';
 case'perk_boulder_return':return'🔁 The boulder hits the wall and <b>rolls back</b>!';
 case'perk_rearm':return'⚙️ The boulder <b>winds itself back up</b>…';
 case'perk_wing_buffet':return'🪽 '+w+' <b>beats its wings</b> at '+t+' (stunned 5 s)'}return''};
return{attach,feed,IDS,K};
})();
if(typeof module!=='undefined')module.exports={PerkFxC};
