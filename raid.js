'use strict';
/* raid.js: the real-time raid engine (design: tools/REALTIME_SPEC.md, exact API: tools/RAID_API.md).
   One engine for the headless result (Raid.run, used by core.js simulate()) and the live playback (Raid.create + raid.advance).
   Units have continuous positions in tile units (cell (x,y) covers x..x+1, z=y..y+1), time is in seconds, fixed step DT.
   No DOM, no three.js, no Math.random: everything comes from a seeded mulberry32, so the same dungeon + seed gives the same raid.
   Reads G and the rules in core.js (loaded first, same global scope); never mutates G. */
var Raid=(function(){
const M_floor=Math.floor,M_abs=Math.abs,M_max=Math.max,M_min=Math.min,M_round=Math.round,M_ceil=Math.ceil,M_atan2=Math.atan2,M_cos=Math.cos,M_sin=Math.sin,M_sqrt=Math.sqrt,M_imul=Math.imul; // local copies: global lookups are slow in node vm contexts
const DT=.05,RAID_CAP=240,WALK=.4375,BREACH_T=3,LOOK=.25,AOE_R=1,AURA_R=2,ESCAPE_S=4,DOOR_NEAR=.55,STEP_GAP=1.1,BREACH_MAX=12,HOME_S=3,UNREACH_S=2.5,RECENT=3,TRAP_PAD=.35,REVISIT=1.5,
 SLIT_CD=2,ARROW_V=5,BOULDER_V=3,REVIVE_HP=10,GONE_S=4,STRAGGLE_S=8,WORK_R=.6,LOOT_R=.3,MAX_STEPS=40,
 SEEK_S=8 /* a hero who cannot get to a piece of loot in this time gives up on it */,OPEN_R=.3 /* a unit opens a door this close ahead */,
 STACK_HOLD=.5 /* ambushers wait this long at a shut door before bursting it */,STACK_MAX=6 /* and no longer than this for stragglers */;
/* speed multipliers on a unit's walk speed (WALK x kind factor) */
const SPD={walk:1,chase:2,retreat:1.25,idle:.8,home:.9,post:1,converge:1.3,ambush:2,free:1.7};
/* copied from actors.js KIND (wind-up = dur*su s, body radius r, speed -> walk factor, ranged projectile) and HERO_LOOK (model, scale, shot): keep in sync */
const AK={knight:{dur:.75,su:.55,r:.11,speed:1.5},mage:{dur:.9,su:.6,r:.1,speed:1.5,ranged:'bolt'},archer:{dur:.9,su:.68,r:.1,speed:1.5,ranged:'arrow'},
 skeleton:{dur:.75,su:.55,r:.1,speed:1.3},goblin:{dur:.5,su:.5,r:.09,speed:1.5},ogre:{dur:1.05,su:.6,r:.22,speed:.95},troll:{dur:.95,su:.58,r:.22,speed:1},
 dragon:{dur:1.3,su:.55,r:.45,speed:.9,ranged:'fire',dragon:true}};
const HL={warrior:['knight',.98],knight:['knight',1.07],champion:['knight',1.2],berserker:['knight',1.14],thief:['archer',.88],rogue:['archer',.95],assassin:['archer',1.04],
 mage:['mage',.98],wizard:['mage',1.08,'fire'],archmage:['mage',1.2,'fire'],scout:['archer',.95],archer:['archer',1.04],ranger:['archer',1.14],
 priest:['mage',.92],cleric:['mage',1.02],paladin:['knight',1.12],archon:['knight',1.28]};
const PSPEED={bolt:3.2,arrow:5,fire:3.2};
const POI_ANIM={chest:'poke',vase:'poke',barrels:'poke',table:'poke',artifact:'look',bed:'look',firepit:'warm'},EDGE_ANIM={fire:'warm',book:'look',bsecret:'look',lamp:'look'};
const r1=v=>M_round(v*10)/10,r2=v=>M_round(v*100)/100,rd=Math.round,hyp=(a,b)=>M_sqrt(a*a+b*b),clamp=(v,a,b)=>v<a?a:v>b?b:v;
function defaultSeed(){const rn=G.run?G.run.round:(G.L&&G.L.round)||0,s=(G.run&&G.run.seed)||(G.L&&G.L.seed)||11;return(M_imul(s|0,7919)+M_imul(rn|0,104729)+13)|0}

function create(opts){
 opts=opts||{};
 const A=G.an,N=G.N,NS=N*N,GR=G.grid,L=G.L,roomOf=A.roomOf,rooms=A.rooms,nR=rooms.length,ent=A.entr.length?A.entr[0]:-1;
 const seed=(opts.seed!==undefined?opts.seed:defaultSeed())|0,rnd=mulberry32(seed),rr=(a,b)=>a+(b-a)*rnd(),ri=n=>M_floor(rnd()*n);
 let T=0;
 const R={t:0,done:false,units:[],lairs:[],piles:[],projectiles:[],events:[],init:null,summary:null,seed,DT,_acc:0,_drained:0};
 const ev=(e,o)=>{const x=Object.assign({t:M_round(T*1000)/1000,e},o);R.events.push(x);return x};

 /* ================= geometry (ported from the game.js steering) ================= */
 const cellC=i=>({x:i%N+.5,z:((i/N)|0)+.5});
 const nearestCell=(cells,x,z)=>{let b=cells[0],bd=1e9;for(const i of cells){const d=hyp(i%N+.5-x,((i/N)|0)+.5-z);if(d<bd){bd=d;b=i}}return b};
 const midCell=room=>{let x=0,z=0;for(const i of room.cells){x+=i%N+.5;z+=((i/N)|0)+.5}return nearestCell(room.cells,x/room.cells.length,z/room.cells.length)};
 const rectOf=new Uint8Array(NS);for(const pl of G.placed){const q=pl.rect;for(let y=q.y;y<q.y+q.h;y++)for(let x=q.x;x<q.x+q.w;x++)if(x>=0&&y>=0&&x<N&&y<N)rectOf[y*N+x]=1}
 let ec=-1,ed=0;
 if(ent>=0){for(let i=0;i<NS;i++){const t=GR[i];if(t&&roomOf[i]===ent&&t.e.includes('entrance')){ec=i;ed=t.e.indexOf('entrance');break}}if(ec<0){ec=midCell(rooms[ent]);ed=0}}
 /* the gateway: every tile with an 'entrance' edge (two side by side; hand-made test maps may have one). gw = its width, (ex0,ez0) = the middle of the doorway */
 const hasStair=ec>=0&&GR[ec].e[ed]==='entrance',sdx=DIRS[ed][0],sdz=DIRS[ed][1],gateTiles=[],isGate=new Uint8Array(NS);
 if(hasStair)for(let i=0;i<NS;i++)if(GR[i]&&GR[i].e[ed]==='entrance'){gateTiles.push(i);isGate[i]=1}
 const gw=M_max(1,gateTiles.length),avg=k=>gateTiles.reduce((a,i)=>a+cellC(i)[k],0)/gateTiles.length,c0=gateTiles.length?{x:avg('x'),z:avg('z')}:ec>=0?cellC(ec):{x:.5,z:.5},ex0=c0.x+sdx*.5,ez0=c0.z+sdz*.5;
 const lateral=(x,z)=>(x-ex0)*sdz-(z-ez0)*sdx; // across the stairs, 0 = the middle
 let breached=false;
 const sp={x:c0.x+sdx*.4,z:c0.z+sdz*.4},spYaw=M_atan2(-sdx,-sdz),stairTop=hasStair?{x:c0.x+sdx*3.3,z:c0.z+sdz*3.3}:sp,stairFoot={x:ex0-sdx*.3,z:ez0-sdz*.3};
 const ST=-2,NW=-1;
 const onStair=(x,z)=>{if(!hasStair)return false;const t=(x-ex0)*sdx+(z-ez0)*sdz,w=M_abs((x-ex0)*sdz-(z-ez0)*sdx);return t>-1e-9&&t<=3.6&&w<=gw*.5-.05};
 const stairAlong=(x,z)=>(x-ex0)*sdx+(z-ez0)*sdz;
 const cellOf=(x,z)=>{const cx=M_floor(x),cz=M_floor(z);if(cx>=0&&cz>=0&&cx<N&&cz<N&&GR[cz*N+cx])return cz*N+cx;return onStair(x,z)?ST:NW};
 // once the door is down the staircase counts as part of the entrance room: you can stand, see and fight on it
 const roomIn=c=>c>=0?roomOf[c]:c===ST&&breached?ent:-1,roomAt=(x,z)=>roomIn(cellOf(x,z));
 /* edge kinds: 0 wall, 1 open, 2 door, 3 secret, 4 window; a door with an unopened Arcane Lock reads as 5 (locked) */
 const SEC=v=>v==='secret'||v==='bsecret',WIN=v=>v==='window'||v===0;
 const EK=new Int8Array(NS*4),LK=new Uint8Array(NS*4);
 for(let i=0;i<NS;i++){const s=GR[i];if(!s)continue;const x=i%N,y=(i/N)|0;
  for(let d=0;d<4;d++){const nx=x+DIRS[d][0],ny=y+DIRS[d][1];if(nx<0||ny<0||nx>=N||ny>=N)continue;const t=GR[ny*N+nx];if(!t)continue;const e=s.e[d],f=t.e[(d+2)%4];
   EK[i*4+d]=e===0&&f===0?1:e==='door'&&f==='door'?2:SEC(e)&&SEC(f)?3:WIN(e)&&WIN(f)?4:0}}
 const nbOf=(c,d)=>{const x=c%N+DIRS[d][0],y=((c/N)|0)+DIRS[d][1];return x<0||y<0||x>=N||y>=N?-1:y*N+x};
 /* every door starts shut: nothing can be seen or shot through it, and a unit must open it before stepping through (routes still lead through).
    Once opened it stays open for the rest of the raid. strict = really moving, as opposed to planning a route. */
 const DC=new Uint8Array(NS*4);let strict=false;const doorsOpen=!!(opts.openDoors||L.openDoors); /* tests of other rules can start with every door open (and no door ambushes) */
 if(!doorsOpen)for(let i=0;i<NS*4;i++)if(EK[i]===2)DC[i]=1;
 const edgeK=(c,d)=>{const k=EK[c*4+d];return k===2&&LK[c*4+d]?5:k};
 const nbDir=(a,b)=>{const dx=b%N-a%N,dy=((b/N)|0)-((a/N)|0);return M_abs(dx)+M_abs(dy)!==1?-1:dy<0?0:dx>0?1:dy>0?2:3};
 // mode 0 hero walking, 1 minion walking (secret and locked doors too), 2 sight / attacks (windows too, no secret doors)
 const passK=(k,mode)=>k===1||k===2||((k===3||k===5)&&mode===1)||(k===4&&mode===2)||mode===3; // enemies: mode 3 = a ghost (walks through walls, never onto the stairs)
 const crossOK=(a,b,x,z,mode)=>{
  if(a===b)return true;if(a===NW||b===NW)return false;
  if(a===ST||b===ST)return breached&&!!isGate[a===ST?b:a]&&M_abs(lateral(x,z))<gw*.5-.14;
  const d=nbDir(a,b);
  if(d>=0){const k=edgeK(a,d);if(!passK(k,mode))return false;if(k===1||k===4||mode===3)return true;if(DC[a*4+d]&&(mode===2||strict))return false;const al=d%2?z:x;return M_abs(al-M_floor(al)-.5)<(mode===2?.26:.22)}
  const ax=a%N,ay=(a/N)|0,bx=b%N,by=(b/N)|0;if(M_abs(ax-bx)!==1||M_abs(ay-by)!==1)return false;
  const m1=ay*N+bx,m2=by*N+ax,ok=(u,v)=>{if(!GR[u]||!GR[v])return false;const k=edgeK(u,nbDir(u,v));return k===1||(mode===2&&k===4)||mode===3}; // a corner may only be cut when all four edges around it are open
  return ok(a,m1)&&ok(m1,b)&&ok(a,m2)&&ok(m2,b)};
 // straight-line test, sampled (only needed near the stairs, outside the grid)
 const clearS=(x0,z0,x1,z1,mode)=>{let a=cellOf(x0,z0);if(a===NW)return false;const n=M_max(1,M_ceil(hyp(x1-x0,z1-z0)/.04));
  for(let i=1;i<=n;i++){const x=x0+(x1-x0)*i/n,z=z0+(z1-z0)*i/n,b=cellOf(x,z);if(b!==a){if(!crossOK(a,b,x,z,mode))return false;a=b}}return true};
 // exact grid walk (every cell boundary the segment crosses is checked at its crossing point)
 const clear=(x0,z0,x1,z1,mode)=>{let a=cellOf(x0,z0);if(a===NW)return false;if(a===ST)return clearS(x0,z0,x1,z1,mode);
  const dx=x1-x0,dz=z1-z0;let cx=M_floor(x0),cz=M_floor(z0);const gx=M_floor(x1),gz=M_floor(z1),sx=dx>0?1:dx<0?-1:0,sz=dz>0?1:dz<0?-1:0;
  let tx=sx?((sx>0?cx+1:cx)-x0)/dx:9,tz=sz?((sz>0?cz+1:cz)-z0)/dz:9;const ix=sx?M_abs(1/dx):9,iz=sz?M_abs(1/dz):9;
  for(let g=0;(cx!==gx||cz!==gz)&&g<400;g++){let t;
   if(M_abs(tx-tz)<1e-9){t=tx;cx+=sx;cz+=sz;tx+=ix;tz+=iz}else if(tx<tz){t=tx;cx+=sx;tx+=ix}else{t=tz;cz+=sz;tz+=iz}
   if(t>1+1e-9)break;
   if(cx<0||cz<0||cx>=N||cz>=N||!GR[cz*N+cx])return clearS(x0,z0,x1,z1,mode);
   const b=cz*N+cx;if(!crossOK(a,b,x0+dx*t,z0+dz*t,mode))return false;a=b}
  return true};
 const sees=(p,q)=>clear(p.x,p.z,q.x,q.z,2);
 const wide=(p,q,mode)=>{if(!clear(p.x,p.z,q.x,q.z,mode))return false;const l=hyp(q.x-p.x,q.z-p.z);if(l<1e-6)return true;const nx=-(q.z-p.z)/l*.12,nz=(q.x-p.x)/l*.12;
  return clear(p.x+nx,p.z+nz,q.x+nx,q.z+nz,mode)&&clear(p.x-nx,p.z-nz,q.x-nx,q.z-nz,mode)};
 const nbrs=(c,mode,out)=>{out.length=0;if(c===ST){for(const k of gateTiles)out.push(k);return out}
  for(let d=0;d<4;d++){const k=nbOf(c,d);if(k>=0&&GR[k]&&passK(edgeK(c,d),mode))out.push(k)}
  if(isGate[c])out.push(ST);return out};
 const portal=(a,b)=>{if(a===ST||b===ST){const q=cellC(a===ST?b:a);return{x:q.x+sdx*.5,z:q.z+sdz*.5}}return{x:(a%N+b%N)/2+.5,z:(((a/N)|0)+((b/N)|0))/2+.5}};
 /* routes: BFS trees toward a goal cell, cached per (goal, mode) until a lock opens */
 const ix_=c=>c===ST?NS:c,trees=new Map(),nbuf=[];
 const tree=(b,mode)=>{const key=ix_(b)*4+mode;let t=trees.get(key);if(t)return t;t=new Int32Array(NS+1).fill(-9);t[ix_(b)]=b;const q=[b];
  for(let i=0;i<q.length;i++){const c=q[i];for(const n of nbrs(c,mode,nbuf))if(t[ix_(n)]===-9){t[ix_(n)]=c;q.push(n)}}
  trees.set(key,t);return t};
 const route=(px,pz,qx,qz,mode,raw)=>{const a=cellOf(px,pz);let b=cellOf(qx,qz);if(a===NW)return{pts:[{x:qx,z:qz}],ok:true};
  let t=b!==NW?tree(b,mode):null,ok=true;
  if(!t||t[ix_(a)]===-9){ok=false;const ta=tree(a,mode);let best=a,bd=1e9;for(let k=0;k<NS;k++){if(ta[k]===-9)continue;const d=hyp(k%N+.5-qx,((k/N)|0)+.5-qz);if(d<bd){bd=d;best=k}}
   if(best===ST||best<0)best=a;b=best;if(b>=0){const x=b%N,z=(b/N)|0;qx=M_min(x+.8,M_max(x+.2,qx));qz=M_min(z+.8,M_max(z+.2,qz))}t=tree(b,mode)}
  const pts=[{x:px,z:pz}];for(let c=a,g=0;c!==b&&g<NS+2;g++){const n=t[ix_(c)];if(n===-9)break;pts.push(portal(c,n));c=n}pts.push({x:qx,z:qz});
  if(raw)return{pts:pts.slice(1),ok};
  const out=[];let i=0;while(i<pts.length-1){let j=M_min(pts.length-1,i+8);for(;j>i+1;j--)if(wide(pts[i],pts[j],mode))break;out.push(pts[j]);i=j}
  return{pts:out,ok}};
 // keep a body's width off the walls of its cell (door gaps and open edges excepted)
 const clampCell=(u,x,z,mode)=>{const c=cellOf(x,z);if(c<0)return[x,z];const cx=c%N,cz=(c/N)|0,r=M_min(.3,u.r*.9);
  for(let d=0;d<4;d++){const k=nbOf(c,d),has=k>=0&&!!GR[k],kk=has?edgeK(c,d):0;
   if(breached&&isGate[c]&&d===ed&&M_abs(lateral(x,z))<gw*.5-.18)continue;
   let open=has&&passK(kk,mode),band=.22;
   if(open&&(kk===1||mode===3))continue;
   if(open){const al=d%2?z:x;if(M_abs(al-M_floor(al)-.5)<band-.04)continue}
   if(d===0)z=M_max(z,cz+r);else if(d===1)x=M_min(x,cx+1-r);else if(d===2)z=M_min(z,cz+1-r);else x=M_max(x,cx+r)}
  return[x,z]};
 const moveTo=(u,qx,qz)=>{const mode=u.mode;let x=u.x,z=u.z;
  if(M_floor(x)===M_floor(qx)&&M_floor(z)===M_floor(qz)&&x>=0&&z>=0&&x<N&&z<N&&GR[M_floor(z)*N+M_floor(x)]){const c=clampCell(u,qx,qz,mode);u.x=c[0];u.z=c[1];return true} // same cell: always clear
  if(cellOf(x,z)===NW){if(cellOf(qx,qz)!==NW){u.x=qx;u.z=qz}u.lost=(u.lost||0)+1;return true} // recovery only: nothing should ever stand nowhere
  let ok=true;strict=true;
  if(clear(x,z,qx,qz,mode)){x=qx;z=qz}
  else{ok=false;const n=M_max(2,M_ceil(hyp(qx-x,qz-z)/.06)),x0=x,z0=z;for(let i=1;i<n;i++){const nx=x0+(qx-x0)*i/n,nz=z0+(qz-z0)*i/n;if(!clear(x,z,nx,nz,mode))break;x=nx;z=nz}}
  strict=false;
  const c=clampCell(u,x,z,mode);if(cellOf(c[0],c[1])!==NW){u.x=c[0];u.z=c[1]}else{u.x=x;u.z=z}return ok};
 const followPath=(u,gx,gz,spd)=>{if(u.pinT>T)spd*=.6; // ---- heroes: levels ---- Pinning Shot
  if(!u.path||hyp(u.pfx-gx,u.pfz-gz)>.12||T>u.repl){const r=route(u.x,u.z,gx,gz,u.mode,u.stuck>2);u.path=r.pts;u.pi=0;u.reach=r.ok;u.pfx=gx;u.pfz=gz;u.repl=T+.7}
  let left=spd*DT*u.sk; // enemies: u.sk = slow / charge factor
  while(left>1e-6&&u.pi<u.path.length){const p=u.path[u.pi],dx=p.x-u.x,dz=p.z-u.z,d=hyp(dx,dz);if(d<.02){u.pi++;continue}
   if(u.mode!==3)openAhead(u,dx/d,dz/d,M_min(d,OPEN_R));
   const s=M_min(d,left),x0=u.x,z0=u.z,ok=moveTo(u,u.x+dx/d*s,u.z+dz/d*s),got=hyp(u.x-x0,u.z-z0);u.moved+=got;left-=s;u.yaw=M_atan2(dx,dz);
   if(!ok){u.stuck=(u.stuck||0)+1;u.repl=0;break}
   if(got<s*.3){u.pi++;break} // pinned against a wall margin: that waypoint is as close as we get
   u.stuck=0;if(s>=d-1e-6)u.pi++}
  return u.pi>=u.path.length};
 const openDoor=(c,d,by,burst)=>{if(!DC[c*4+d])return;const nb=nbOf(c,d);DC[c*4+d]=0;if(nb>=0)DC[nb*4+(d+2)%4]=0;ev('doorOpen',{cell:c,d,who:by?by.id:null,burst:!!burst})};
 const openAhead=(u,ux,uz,len)=>{const a=cellOf(u.x,u.z);if(a<0)return;const b=cellOf(u.x+ux*len,u.z+uz*len);if(b<0||b===a)return;const d=nbDir(a,b);if(d>=0&&DC[a*4+d])openDoor(a,d,u)};
 const faceTo=(u,x,z)=>{const dx=x-u.x,dz=z-u.z;if(dx*dx+dz*dz>1e-6)u.yaw=M_atan2(dx,dz);u.face={x,z}};

 /* ================= rooms, spots, points of interest ================= */
 const standC=[];const standOf=rid=>{if(standC[rid]===undefined){const room=rooms[rid],m=cellC(midCell(room)),free=room.cells.filter(i=>!rectOf[i]);standC[rid]=free.length?nearestCell(free,m.x,m.z):midCell(room)}return standC[rid]};
 const freeC=[];const freeCells=rid=>freeC[rid]||(freeC[rid]=(f=>f.length?f:rooms[rid].cells)(rooms[rid].cells.filter(i=>!rectOf[i]&&!GR[i].e.includes('entrance')&&!GR[i].relic)));
 const randomPoint=(rid,j)=>{const f=freeCells(rid),c=cellC(f[ri(f.length)]);j=j||.3;return{x:c.x+(rnd()-.5)*2*j,z:c.z+(rnd()-.5)*2*j}};
 const poiC=[];const poisOf=rid=>{if(poiC[rid])return poiC[rid];const out=[];
  for(const i of rooms[rid].cells){if(rectOf[i])continue;const t=GR[i],x=i%N,y=(i/N)|0;
   t.s.forEach((k,j)=>{if(k&&POI_ANIM[k])out.push({i,x:x+(j%2?.72:.28),z:y+(j>1?.72:.28),k,anim:POI_ANIM[k]})});
   t.e.forEach((f,d)=>{if(EDGE_ANIM[f])out.push({i,x:x+.5+DIRS[d][0]*.4,z:y+.5+DIRS[d][1]*.4,k:f,anim:EDGE_ANIM[f]})});
   if(t.relic)out.push({i,x:x+.5,z:y+.5,k:'relic',anim:'look'})}
  return poiC[rid]=out};
 const standBy=poi=>{const c=cellC(poi.i);let dx=c.x-poi.x,dz=c.z-poi.z;const l=hyp(dx,dz)||1;return{x:poi.x+dx/l*.24,z:poi.z+dz/l*.24}};
 const heroSpot=(h,rid)=>{const c=cellC(standOf(rid)),an=h.idx*2.4,rad=.12+.07*(h.idx%3);return{x:c.x+M_cos(an)*rad,z:c.z+M_sin(an)*rad}};
 const pileAt=rid=>{const c=cellC(standOf(rid));return{x:c.x+.3,z:c.z+.26}};
 const distRect=(x,z,q)=>hyp(M_max(q.x-x,0,x-(q.x+q.w)),M_max(q.y-z,0,z-(q.y+q.h)));
 // places just outside a rect (a lair, a prison cell) to work from, inside the given room
 const rimC={};const rimSpots=(q,rid)=>{const key=q.x+','+q.y+','+q.w+','+q.h+':'+rid;if(rimC[key])return rimC[key];const out=[];
  for(let x=q.x+.25;x<q.x+q.w;x+=.5)out.push({x,z:q.y-.28},{x,z:q.y+q.h+.28});for(let z=q.y+.25;z<q.y+q.h;z+=.5)out.push({x:q.x-.28,z},{x:q.x+q.w+.28,z});
  let ok=out.filter(p=>{const c=cellOf(p.x,p.z);return c>=0&&roomOf[c]===rid});if(!ok.length)ok=[{x:q.x+q.w/2,z:q.y+q.h/2}];return rimC[key]=ok};
 const rimFor=(h,q,rid)=>{const s=rimSpots(q,rid);let b=s[0],bd=1e9;for(let k=0;k<s.length;k++){const p=s[k],d=hyp(p.x-h.x,p.z-h.z)+((k+h.idx)%s.length)*.05;if(d<bd){bd=d;b=p}}return b};
 /* where the loot of a room actually is: chests, vases, barrels, artifacts, bookshelves, relics, lair hoards and golden monkeys; and the room's gold heap */
 const srcC=[];const srcOf=rid=>{if(srcC[rid])return srcC[rid];const out=[],add=(x,z,k,spot,rect)=>out.push({key:rid+':'+out.length,x,z,k,spot,rect});
  for(const i of rooms[rid].cells){const t=GR[i],x=i%N,y=(i/N)|0,prop=(px,pz,k)=>add(px,pz,k,standBy({i,x:px,z:pz}));
   if(!rectOf[i])t.s.forEach((k,j)=>{if(k&&DECOR[k]&&DECOR[k].b)prop(x+(j%2?.72:.28),y+(j>1?.72:.28),k)});
   t.e.forEach((f,d)=>{if(f==='book'||f==='bsecret')prop(x+.5+DIRS[d][0]*.38,y+.5+DIRS[d][1]*.38,'book')});
   if(t.relic&&!phylacteries().has(i))prop(x+.5,y+.5,'artifact')}
  for(const pl of G.placed){const p=G.plans[pl.pi],q=pl.rect;if(roomOf[q.y*N+q.x]===rid&&((p.type==='lair'&&lairHoard(p)>0)||p.idol))add(q.x+q.w/2,q.y+q.h/2,'chest',null,q)}
  return srcC[rid]=out};
 const heapC=[];const heapOf=rid=>{if(!heapC[rid]){const p=pileAt(rid);heapC[rid]={key:rid+':heap',x:p.x,z:p.z,k:'pile',spot:{x:p.x-.14,z:p.z-.12}}}return heapC[rid]};
 const spotOf=(h,s,rid)=>s.spot||rimFor(h,s.rect,rid);
 const nbRoom=[];for(let r=0;r<nR;r++)nbRoom.push(new Set());
 for(const w of A.windows||[]){nbRoom[w.a].add(w.b);nbRoom[w.b].add(w.a)}for(const k in A.hAdj)for(const n of A.hAdj[k]){nbRoom[+k].add(n);nbRoom[n].add(+k)}

 /* ================= rules (from the old tick simulation, now in seconds) ================= */
 const bfs=(adj,s)=>{const d=new Array(nR).fill(Infinity);if(s<0)return d;d[s]=0;const q=[s];for(let i=0;i<q.length;i++){const r=q[i];for(const n of(adj[r]||[]))if(d[n]===Infinity){d[n]=d[r]+1;q.push(n)}}return d};
 const dHc=[],dMc=[];const dH=r=>dHc[r]||(dHc[r]=bfs(A.hAdj,r)),dM=r=>dMc[r]||(dMc[r]=bfs(A.mAdj,r));
 const hop=(adj,dist,from,to)=>{let best=-1,bd=Infinity;const d=dist(to);for(const n of(adj[from]||[]))if(d[n]<bd||(d[n]===bd&&n<best)){bd=d[n];best=n}return best};
 const hosts=G.placed.map(pl=>({pl,pi:pl.pi,p:G.plans[pl.pi],rid:roomOf[pl.rect.y*N+pl.rect.x]}));
 const buffs=hosts.filter(r=>r.p.type==='buff').concat(activeRelics().filter(r=>PLANS[r.id].power==='crown').map(r=>({p:PLANS[r.id],rid:r.rid}))),trapAt={},halls={},slits=[],boulders={};
 for(const h of hosts)if(h.p.type==='trap'&&!h.p.en){const q=h.pl.rect, /* enemies: p.en traps (Closing Walls) run in enemies.js */sharp=perkIds(h.pl).includes('perk_whetstone')?WHET:1,up=v=>M_round(v*sharp*10)/10;
  if(h.p.site==='arrows')for(const c of rectCells(q)){const dir=(q.side+2)%4,cells=lineFrom(c,dir,true);slits.push({p:h.p,dmg:up(h.p.arrow),cells,set:new Set(cells),dir,cd:0,from:c})}
  else if(h.p.site==='deadend'){const cells=lineFrom(q.y*N+q.x,q.dir);boulders[h.rid]={p:h.p,dmg:up(h.p.dmg),cells,set:new Set(cells),dir:q.dir,by:null,sprung:false}}
  else if(h.p.site==='hall')halls[h.rid]={p:h.p,per:up(h.p.perTile),cells:new Set(rectCells(q)),len:M_max(q.w,q.h),rect:q}
  else trapAt[h.rid]={p:h.p,dmg:up(h.p.dmg||0),weaken:h.p.weaken,rect:q}}
 const cellAt={};for(const h of hosts)if(h.p.type==='prison')cellAt[h.rid]={max:h.p.lock,left:h.p.lock,pi:h.pi,rect:h.pl.rect};
 const locked=r=>cellAt[r]&&cellAt[r].left>0;
 const inScope=(b,rid)=>b.p.scope==='all'||b.rid===rid||(b.p.scope!=='room'&&(A.mAdj[rid]||[]).includes(b.rid));
 const multAt=rid=>rid<0?1:buffs.reduce((k,b)=>inScope(b,rid)?k*(b.p.mult||1):k,1+.25*((rooms[rid]||{}).a||0));
 const regenAt=rid=>rid<0?0:buffs.reduce((k,b)=>inScope(b,rid)?k+(b.p.regen||0):k,0);
 const hpmAt=(rid,mk)=>buffs.reduce((k,b)=>inScope(b,rid)&&(!b.p.small||SMALL.includes(mk))?k*(b.p.hpm||1):k,1);
 /* loot per room (gold) = props + lair hoards + the vault (deepest hero-reachable room) + relics + golden monkeys; unreachable rooms count nothing */
 const loot=rooms.map(r=>r.b*LOOT_UNIT);
 let vault=ent;if(ent>=0){const d=dH(ent);for(const r of rooms)if(r.hero&&d[r.id]!==Infinity&&d[r.id]>d[vault])vault=r.id;loot[vault]+=L.vault!==undefined?L.vault:80}
 const lost=[]/* what this raid takes for good: {pi, why, cell?, relic?} (core.js nextRound) */,phyl=phylacteries();
 const lairs=[],M=[],H=[],S=[],banner=dungeonPerk('perk_black_banner'),greed=dungeonPerk('perk_avarice'),lairIn={};
 const kindStats=(k,scale)=>{const a=AK[k]||AK.knight;return{dur:a.dur,su:a.su,r:clamp(a.r*(scale||1),.1,.3),kf:clamp(a.speed/1.5,.7,1.15),ranged:a.ranged||null,rng:a.ranged?(a.dragon?2.6:4.5):0}};
 // every unit has the same set of fields (one object shape: keeps the hot loops fast)
 const DEF={id:'',side:'',mode:0,k:'',cls:null,model:null,name:'',icon:'',party:null,pname:null,squad:null,sq:null,lair:-1,idx:0,c:null,
  px:0,pz:0,x:0,z:0,yaw:0,hp:0,max:0,atk:0,rate:1,haste:1,fight:1,aoe:null,alive:true,visible:true,gone:false,out:false,escaped:false,room:-1,cc:-1,carry:0,
  anim:'idle',animT:0,animDur:0,face:null,tgtId:null,state:'',poisoned:false,lich:false,titan:false,risen:false,hero:null,
  dur:.75,su:.55,r:.1,kf:1,ranged:null,rng:0,
  tgt:null,cd:0,swing:null,thinkT:0,path:null,pi:0,pfx:0,pfz:0,repl:0,reach:true,stuck:0,moved:0,lookT:0,lastBy:null,lastByT:-99,hitBy:null,fightT:-99,unreach:0,ignore:null,deadT:0,lost:0,
  goal:null,gspd:0,src:null,srcRoom:-1,seekT:0,badSrc:null,stack:null,weak:null,lootT:1,fireLootT:1,healT:1,poisonLeft:0,poisonT:0,delay:0,lastIn:null,hallHit:null,armed:false,cell:-1,
  home:-1,homePt:null,post:-1,base:-1,job:null,idle:null,calmT:-99,charge:-99,regT:1,lives:0,armor:0,poison:false,guard:0,smart:false,beast:false,
  /* ---- enemies (enemies.js): statuses + kind mechanics ---- */fx:null,mech:null,ab:null,sk:1,dodge:0,fly:false,hid:false,el:null/* its dragon's element */,calm:0/* 1 never fights, 2 never even moves */,raised:false,/* perk hook A: per-unit card state (perkfx-a.js), body dress for the renderer */pa:null,pdress:null,turn:null,/* perk hook C: per-unit card state (perkfx-c.js), Hush Ward flag */pc:null,hush:false,/* perk hook B: per-unit card state (perkfx-b.js), resistance (heroes), renderer dress [tint,amount,scale] */pb:null,res:0,look:null,
  /* ---- heroes: levels ---- */lvl:0,title:'',g:'',vet:0,abl:null,hab:null,cour:.5,grd:.5,tie:0,ward:0,trapM:1,lootM:1,healM:1,dmgM:1,windUsed:false,ritesUsed:false,rallied:false,rallyT:-99,tauntT:-99,pinT:-99,stab:null,surge:0,linger:0};
 const unitBase=o=>{const u=Object.assign({},DEF);for(const k in o)u[k]=o[k];return u};
 const mkMinion=(o,home)=>{const ks=kindStats(o.k,1),m=unitBase(Object.assign({side:'m',mode:1,home,room:home,post:home,base:home,job:{kind:'idle',room:home}},ks,o));
  m.rate=MIN_RATE[m.k]||1;m.beast=!!(MIN[m.k]&&MIN[m.k].type==='beast');if(EN)EN.dress(m);return m};
 /* ---- enemies: kind mechanics + statuses live in enemies.js; these are the engine internals it may use ---- */
 const EN=typeof Enemies!=='undefined'?Enemies.attach(R,{now:()=>T,DT,ev,rnd,takeHit:(h,d)=>takeHit(h,d)/* heroes: Iron Skin, Shield Wall, Arcane Ward */,M,H,lairs,hosts,loot,banner,MAGIC,WHET,perkIds,nbRoom,inside:u=>inside(u),sees:(p,q)=>sees(p,q),moveTo:(u,x,z)=>moveTo(u,x,z),
  setAnim:(u,a,d)=>setAnim(u,a,d),faceTo:(u,x,z)=>faceTo(u,x,z),hurtH:(h,d,w)=>hurtH(h,d,w),hurtM:(m,d)=>hurtM(m,d),fallM:(m,w)=>fallM(m,w),killHero:(h,w)=>killHero(h,w),onHit:(v,by)=>onHit(v,by),
  engage:(u,t,w,urg)=>engage(u,t,w,urg),mkMinion:(o,home)=>mkMinion(o,home),multAt:r=>multAt(r),pileSet:r=>pileSet(r),S,lost,randomPoint:(r,j)=>randomPoint(r,j),run:(u,x,z,k)=>followPath(u,x,z,WALK*u.kf*(k||1))}):null;
 /* ---- end enemies ---- */
 /* perk hook B: the cards of perks batch B (perkfx-b.js, tools/PERKS_NOTES.md "Batch B"). PB is null when none of them is in the dungeon (no per-step cost) */
 const PB=typeof PerkFxB!=='undefined'?PerkFxB.attach(R,{now:()=>T,DT,ev,rnd,M,H,lairs,hosts,loot,rooms,nbRoom,trapAt,halls,boulders,ent,banner,EN:()=>EN,inside:u=>inside(u),roomAt:(x,z)=>roomAt(x,z),
  multAt:r=>multAt(r),takeHit:(h,d)=>takeHit(h,d),hurtH:(h,d,w)=>hurtH(h,d,w),killHero:(h,w)=>killHero(h,w),onHit:(v,by)=>onHit(v,by),engage:(u,t,w,g)=>engage(u,t,w,g),
  mkMinion:(o,h)=>mkMinion(o,h),setAnim:(u,a,d)=>setAnim(u,a,d)}):null;
 for(const h of hosts)if(h.p.type==='lair'){const sp=PB?PB.spec(lairSpec(h.p,rooms[h.rid].open),h)/* perk hook B: Spare Bunk, Army of the Dead */:lairSpec(h.p,rooms[h.rid].open),g=guardOf(h.p),li=lairs.length;loot[h.rid]+=lairHoard(h.p)*LOOT_UNIT;
  const lr={id:'L'+li,pi:h.pi,room:h.rid,name:planName(h.p),icon:planIcon(h.p),alive:true,hp:0,max:M_round(30+sp.n*sp.hp/MINION_BUFF),timer:0,every:sp.every||h.p.respawn||RESPAWN,mins:[],rect:Object.assign({},h.pl.rect)};lr.hp=lr.max;lairs.push(lr);
  if(!lairIn[h.rid])lairIn[h.rid]=lr;
  const cards=perkIds(h.pl);
  for(let i=0;i<sp.n;i++){const m=mkMinion({id:'m'+M.length,lair:li,k:sp.k,name:MIN[sp.k].name,icon:MIN[sp.k].icon,atk:sp.atk,guard:g,smart:g>=1||sp.n>=3},h.rid);
   m.hp=m.max=M_round(sp.hp*hpmAt(h.rid,sp.k)*10)/10;perkMinion(m,i,sp.n,cards,banner);if(PB)PB.dress(m,cards); /* perk hook B */lr.mins.push(m);M.push(m)}}
 if(PB)PB.ready(); // perk hook B: the Fallen Champion at the entrance
 for(const r of A.relics||[])if(r.active&&!phyl.has(r.cell)/* a phylactery is smashed, not stolen */)loot[r.rid]+=PLANS[r.id].loot*LOOT_UNIT;
 for(const r in boulders)loot[r]+=boulders[r].p.idol*LOOT_UNIT; // the golden monkey
 /* perk hook A: the cards of perks batch A (perkfx-a.js, tools/PERKS_NOTES.md). PA is null when none of them is in the dungeon (no per-step cost) */
 const PA=typeof PerkFxA!=='undefined'?PerkFxA.attach(R,{now:()=>T,DT,ev,rnd,ri,M,H,S,lairs,hosts,halls,slits,loot,A,N,ent,dH,EN,live:s=>live(s),inside:u=>inside(u),mkMinion:(o,h)=>mkMinion(o,h),hurtH:(h,d,w)=>hurtH(h,d,w),
  onHit:(v,by)=>onHit(v,by),engage:(u,t,w,g)=>engage(u,t,w,g),setAnim:(u,a,d)=>setAnim(u,a,d),cellOf:(x,z)=>cellOf(x,z),randomPoint:(r,j)=>randomPoint(r,j),heroSpot:(h,r)=>heroSpot(h,r),pileSet:r=>pileSet(r),
  blockDoor:(c,d,on)=>blockDoor(c,d,on),wallsOf:()=>EN&&EN.walls||[]}):null;
 /* perk hook C: the cards of perks batch C (perkfx-c.js, tools/PERKS_NOTES.md "Batch C"). PC is null when none of them is in the dungeon (no per-step cost) */
 const PC=typeof PerkFxC!=='undefined'?PerkFxC.attach(R,{now:()=>T,DT,ev,M,H,lairs,hosts,perkIds,trapAt,halls,slits,boulders,loot,roomOf,EN:()=>EN,inside:u=>inside(u),sees:(p,q)=>sees(p,q),
  roomAt:(x,z)=>roomAt(x,z),setAnim:(u,a,d)=>setAnim(u,a,d),faceTo:(u,x,z)=>faceTo(u,x,z),hurtH:(h,d,w)=>hurtH(h,d,w),onHit:(v,by)=>onHit(v,by),pileSet:r=>pileSet(r),
  trapMul:(h,t)=>trapMul(h,t),knowTrap:(t,h)=>knowTrap(t,h),onHitTrap:h=>onHitTrap(h),squadN:h=>squadN(h),rollBoulder:(r,b,h)=>rollBoulder(r,b,h),rolling:b=>runners.some(q=>q.b===b)}):null;
 if(PC)PC.ready();
 const doorTrap=hasPower('doortrap'),rising=hasPower('rise'),pact=dungeonPerk('perk_grave_pact'),graves=[];
 /* Arcane Locks: two rooms are shut off from each other while EVERY door between them is a closed lock; locked doors block hero movement until opened */
 const locks=doorLocks().map(q=>({cell:q.cell,d:q.d,left:LOCK_HP,max:LOCK_HP})),gate={},pairOf=(a,b)=>a<b?a+'|'+b:b+'|'+a;
 for(const k of locks){LK[k.cell*4+k.d]=1;const nb=nbOf(k.cell,k.d);if(nb>=0)LK[nb*4+(k.d+2)%4]=1}
 if(locks.length)for(const q of A.doorList){const k=pairOf(q.a,q.b),g=gate[k]||(gate[k]={free:false,locks:[]}),l=locks.find(x=>x.cell===q.cell&&x.d===q.d);if(l)g.locks.push(l);else g.free=true}
 const shut=(a,b)=>{const g=gate[pairOf(a,b)];return g&&!g.free&&g.locks.every(l=>l.left>0)?g.locks[0]:null};
 const openLock=k=>{openDoor(k.cell,k.d,null);k.left=0;LK[k.cell*4+k.d]=0;const nb=nbOf(k.cell,k.d);if(nb>=0)LK[nb*4+(k.d+2)%4]=0;trees.clear();for(const u of R.units)u.path=null};
 /* perk hook A: block (on) / unblock a door for heroes (Dodgy Ceiling); an Arcane Lock that is still shut stays shut */
 const blockDoor=(c,d,on)=>{const nb=nbOf(c,d);if(nb<0)return;const v=on||locks.some(k=>k.left>0&&((k.cell===c&&k.d===d)||(k.cell===nb&&k.d===(d+2)%4)))?1:0;LK[c*4+d]=v;LK[nb*4+(d+2)%4]=v;trees.clear();for(const u of R.units)u.path=null};
 if(PB)PB.lootAdd(); // perk hook B: Do Not Touch Orb, Jeweled Monkey (real gold)
 for(const r of rooms)if(!r.hero)loot[r.id]=0;
 const lootInit=loot.slice(),lootTotal=loot.reduce((a,b)=>a+b,0),gold=()=>{let s=0;for(const v of loot)s+=v;return s};
 if(PB)PB.fake(); // perk hook B: Fool's Gold (added after the total: it never counts)
 const pileOf={};const pileSet=rid=>{let p=pileOf[rid];if(!p){if(loot[rid]<=0)return;const q=pileAt(rid);p=pileOf[rid]={room:rid,x:q.x,z:q.z,left:0,init:loot[rid]};R.piles.push(p)}p.left=M_max(0,rd(loot[rid]));if(p.left>p.init)p.init=p.left};
 loot.forEach((g,rid)=>{if(g>0)pileSet(rid)});
 const reachOfM=m=>m.guard>=2?99:m.guard,alertOf=m=>m.guard>=2?3:M_min(3,m.guard+1);
 /* ambush posts: for each smart minion the room (within its reach, open to heroes) where the biggest buffed pack can stand */
 const pw=m=>m.max*m.atk;
 for(const m of M){if(!m.smart||m.beast)continue;let best=null;const dm=dM(m.home);
  for(const r of rooms){if(!r.hero||dm[r.id]>M_min(reachOfM(m),2))continue;let s=0;
   for(const o of M)if(o.smart&&dM(o.home)[r.id]<=M_min(reachOfM(o),2))s+=pw(o)*multAt(r.id);
   const key=[-s,r.id===m.home?0:1,r.id];if(!best||key[0]<best.k[0]||(key[0]===best.k[0]&&(key[1]<best.k[1]||(key[1]===best.k[1]&&key[2]<best.k[2]))))best={r:r.id,k:key}}
  if(best)m.post=best.r}
 // spread the minions over their rooms at the start (everyone is already milling about)
 for(const m of M){const q=randomPoint(m.home,.3);m.x=m.px=q.x;m.z=m.pz=q.z;m.homePt={x:q.x,z:q.z};m.yaw=rnd()*6.28;m.idle={st:'rest',t:rr(.2,2.7),poi:null,visit:false};m.lookT=rr(0,LOOK)}
 if(EN)EN.ready(); // enemies: hidden mimics sit on their lair
 /* ---- heroes: levels ---- (heroes.js: party.hs = per-hero spec {name,g,cls,lvl,ab,vet,hp,atk}; hand-made waves have none: level 1, class stats, no abilities)
    personal courage/greed (free will) = class value +-0.1 seeded jitter, +0.03 courage per level, +0.05 per return; tie = seeded tie-break for the leader election */
 const heroSpec=(h,s)=>{h.tie=rnd();h.cour=h.c.courage;h.grd=h.c.greed;h.lvl=1;h.title=h.name;if(!s)return;
  h.lvl=s.lvl||1;h.vet=s.vet||0;h.g=s.g||'';h.name=s.name;h.title=s.name+' the '+h.c.name;h.max=s.hp;h.atk=s.atk;h.abl=(s.ab||[]).slice();const a=h.hab={};for(const k of h.abl)a[k]=1;
  h.cour=clamp(h.c.courage+(rnd()-.5)*.2+.03*(h.lvl-1)+.05*h.vet,0,1);h.grd=clamp(h.c.greed+(rnd()-.5)*.2,0,1);
  if(a.sprint)h.kf*=1.25;if(a.fury)h.atk=r2(h.atk*1.15);if(a.long&&h.rng)h.rng+=1.5;if(a.quick)h.haste=1.33;if(a.hoard)h.lootM=1.5;if(a.mend)h.healM=1.5;if(a.trapsense)h.trapM=.5;if(a.shield)h.dmgM=.8;
  if(a.ward)h.ward=r1(h.max*.25);if(a.backstab)h.stab=new Set()};
 /* heroes and squads */
 const parties=waveParties(L),PW=[];let nh=0;
 parties.forEach((P,pi)=>{const cls=P.heroes.map(k=>HERO_CLASS[k]),sh=cls.reduce((a,c)=>a+c.hpW,0),sa=cls.reduce((a,c)=>a+c.atkW,0),mine=[];
  P.heroes.forEach((k,i)=>{const c=cls[i],lk=HL[k]||['knight',1],ks=kindStats(lk[0],lk[1]);if(lk[2]){ks.ranged=lk[2]}
   const h=unitBase(Object.assign(ks,{id:'h'+nh,idx:nh,side:'h',mode:0,k,cls:k,model:lk[0],name:c.name,icon:c.icon,party:pi,pname:P.name,c,max:M_round(P.hp*c.hpW/sh),atk:M_round(P.atk*c.atkW/sa*100)/100,
    rate:HERO_RATE[k]||1,haste:1,fight:c.fight,aoe:c.aoe||null,visible:false,state:'wait',x:stairTop.x,z:stairTop.z,yaw:spYaw,out:false,escaped:false,weak:new Set(),lootT:1,fireLootT:1,healT:1,poisonLeft:0,poisonT:0,
    delay:0,lastIn:{},hallHit:new Set(),armed:false,cell:NW}));nh++;heroSpec(h,P.hs&&P.hs[i]);h.hp=h.max;h.px=h.x;h.pz=h.z;mine.push(h);H.push(h)});
  const groups=P.split?mine.map(h=>[h]):[mine];
  groups.forEach(g=>{const s={id:'s'+S.length,party:pi,pname:P.name,spread:P.spread,heroes:g,max0:g.reduce((a,h)=>a+h.max,0),room:-1,next:-1,focus:-1,mode:'wait',start:P.delay>0?BREACH_T+P.delay:0,
    visited:new Set(),seen:new Set(),target:-1,alive:true,spawned:false,done:false,think:0,wait:0,work:null,workT:1,huntT:1,fightT:0,push:false,moraleT:1};
   g.forEach(h=>{h.sq=s;h.squad=s.id});S.push(s)});
  const pm=M.reduce((a,m)=>a+m.atk*multAt(m.home),0)*M.reduce((a,m)=>a+m.max,0),ph=P.atk*P.hp;PW.push(pm/M_max(1,ph))});
 /* ---- heroes: levels ---- knowledge of returning veterans (cells -> today's rooms) and what this raid teaches (cells, for the next round) */
 const kRoom=c=>c>=0&&c<NS&&GR[c]?roomOf[c]:-1,KN=parties.map(()=>({rooms:new Set(),traps:new Set(),loot:new Set()}));
 const trapKey=[];for(const r in trapAt){const q=trapAt[r].rect;trapAt[r].key=q.y*N+q.x;trapKey.push(trapAt[r])}for(const r in halls){const q=halls[r].rect;halls[r].key=q.y*N+q.x;trapKey.push(halls[r])}
 for(const a of slits){a.key=a.from;trapKey.push(a)}for(const r in boulders){boulders[r].key=boulders[r].cells[0];trapKey.push(boulders[r])}
 parties.forEach((P,pi)=>{const k=P.know;if(!k)return;const tk=new Set(k.traps||[]);for(const t of trapKey)if(tk.has(t.key))(t.known||(t.known=new Set())).add(pi);
  const lootR=new Set((k.loot||[]).map(kRoom).filter(r=>r>=0&&rooms[r].hero)),seenR=new Set((k.rooms||[]).map(kRoom).filter(r=>r>=0&&rooms[r].hero));
  for(const c of k.rooms||[])KN[pi].rooms.add(c);for(const c of k.traps||[])KN[pi].traps.add(c);for(const c of k.loot||[])KN[pi].loot.add(c); // knowledge is kept for the next return
  for(const s of S)if(s.party===pi){s.kLoot=lootR;s.kEmpty=new Set([...seenR].filter(r=>!lootR.has(r)&&r!==ent))}});
 for(const s of S){s.got=new Set();s.lead=null;s.panic=false;if(!s.kLoot){s.kLoot=null;s.kEmpty=null}}
 const knowTrap=(t,h)=>{if(t.key!==undefined)KN[h.party].traps.add(t.key)};
 const trapMul=(h,t)=>h.trapM*(t&&t.known&&t.known.has(h.party)?.5:1); // Trap Sense and remembered traps: half damage each
 /* the squad leader: the highest level among the living heroes inside, ties broken by the seeded `tie`; re-elected when the leader falls, escapes or bolts */
 const leaderOf=s=>{const c=s.lead;if(c&&c.alive&&!c.out&&c.sq===s)return c;let b=null;for(const h of s.heroes)if(h.alive&&!h.out&&(!b||h.lvl>b.lvl||(h.lvl===b.lvl&&h.tie>b.tie)))b=h;
  if(b&&c&&b!==c&&s.spawned)ev('leader',{squad:s.id,who:b.id,was:c.id});s.lead=b;return b};
 const rumourOf=pi=>{const r=L.rumour||PW[pi];return r<.4?'low':r<1.1?'medium':'high'};
 const RUM={low:.15,medium:.5,high:.85};
 if(typeof PerkFxB!=='undefined')for(const h of H)h.res=PerkFxB.res(h);if(PB)PB.heroes(); // perk hook B: resistance (u.res), hero card state, Endless Night
 for(const h of H)R.units.push(h);for(const m of M)R.units.push(m);
 const initSq=S.map(s=>({id:s.id,party:s.party,heroes:s.heroes.map(h=>h.id),start:s.start,leader:(leaderOf(s)||{}).id||null}));
 const stat=u=>({kind:u.model||u.k,r:u.r,speed:r2(WALK*u.kf),rate:u.rate,cooldown:r2(u.rate/(u.haste||1)),windup:r2(u.dur*u.su),dur:u.dur,ranged:u.ranged,range:u.rng||null});
 R.lairs=lairs.map(x=>({id:x.id,pi:x.pi,room:x.room,hp:x.hp,max:x.max,alive:true,rect:x.rect,name:x.name,icon:x.icon}));
 R.init={heroes:H.map(h=>Object.assign({id:h.id,party:h.party,squad:h.sq.id,cls:h.cls,name:h.name,icon:h.icon,hp:h.max,atk:h.atk,lvl:h.lvl,title:h.title,vet:h.vet,ab:h.abl||[]},stat(h))),squads:initSq,
  monsters:M.map(m=>Object.assign({id:m.id,lair:m.lair,k:m.k,name:m.name,icon:m.icon,room:m.home,post:m.post,hp:m.max,atk:m.atk,guard:GUARD_NAMES[M_min(2,m.guard)],smart:m.smart,risen:!!m.risen,lich:!!m.lich,titan:!!m.titan,x:r2(m.x),z:r2(m.z)},stat(m))),
  locks:locks.map(k=>({cell:k.cell,d:k.d,hp:k.max})),lairs:lairs.map(x=>({id:x.id,pi:x.pi,room:x.room,hp:x.max,n:x.mins.length,rect:x.rect})),loot:lootInit,entrance:ent,vault,
  parties:parties.map((p,i)=>({name:p.name,rumour:rumourOf(i)})),stairTop,spawn:sp,stairFoot,entranceCell:ec,entranceDir:ed,hasStair,seed,cap:RAID_CAP,dt:DT,breachAt:BREACH_T};

 /* ================= helpers ================= */
 let stolen=0,deadN=0,escN=0,lairsKilled=0,nPris=0;const said=new Set();
 const live=s=>s.heroes.filter(h=>h.alive&&!h.out);
 const inside=u=>u.alive&&u.visible&&!u.gone&&!u.out&&u.room>=0;
 const hungry=()=>greed&&gold()>1e-6; // Curse of Avarice: nobody leaves while there is loot to be had
 /* ---- heroes: levels ---- squad traits = half the leader's own courage/greed, half the squad's average (personal values, see heroSpec) */
 const traits=(s,k)=>{const l=live(s),f=k==='courage'?'cour':'grd',avg=l.reduce((a,h)=>a+h[f],0)/M_max(1,l.length),ld=leaderOf(s);return ld?.5*ld[f]+.5*avg:avg};
 const danger=s=>{const P=parties[s.party],ph=P.atk*P.hp;let ps=0;for(const id of s.seen){const m=M[+id.slice(1)];if(m)ps+=m.atk*m.max}
  const exp=M_min(1,(ps/M_max(1,ph))/1.5);return M_min(1,.5*RUM[rumourOf(s.party)]+.5*exp+(PA&&PA.fear?PA.fear(s):0))}; // perk hook A: Writing on the Wall (+fear)
 const assess=s=>{const l=live(s),hpf=l.reduce((a,h)=>a+h.hp,0)/M_max(1,s.max0),hurt=1-hpf,take=l.reduce((a,h)=>a+h.carry,0)/M_max(1,lootTotal),left=gold()/M_max(1,lootTotal);
  const gr=traits(s,'greed'),co=traits(s,'courage'),sat=take/(.25+.75*gr),d=danger(s);
  const f={hurt:(1.5-co)*hurt*1.3,danger:(1-co)*d*.5,loot:.9*sat,left:-.25*left*gr};
  return{score:f.hurt+f.danger+f.loot+f.left,f,hpf,take,danger:d}};
 const reasonOf=a=>{let b='hurt',v=-1;for(const k of['hurt','danger','loot'])if(a.f[k]>v){v=a.f[k];b=k}return b==='loot'?'loaded':b==='hurt'?'hurt':'danger'};
 const impression=s=>{const ls=new Set([...s.seen].map(id=>(M[+id.slice(1)]||{}).lair));return{rumour:rumourOf(s.party),lairs:ls.size,minions:s.seen.size}};
 const frontier=s=>{let best=-1,bs=1e9;const d=dH(s.room);
  for(const r of rooms)if(r.hero&&locked(r.id)&&r.id!==s.room&&d[r.id]<bs){bs=d[r.id];best=r.id} // compelled: the prisoner's cries
  if(best>=0)return best;
  if(PB){best=PB.lure(s,d);if(best>=0)return best} // perk hook B: the Jeweled Monkey (no hero can resist it)
  if(s.kLoot)for(const r of s.kLoot)if(!s.got.has(r)&&r!==s.room&&d[r]<bs){bs=d[r];best=r} // ---- heroes: levels ---- veterans head straight for the loot they remember
  if(best>=0)return best;
  for(const r of rooms){if(!r.hero||s.visited.has(r.id)||d[r.id]===Infinity)continue;if(!(A.hAdj[r.id]||[]).some(n=>s.visited.has(n)))continue;
   let sc=d[r.id]+hsh(+s.id.slice(1),r.id)/1000;
   if(s.spread)for(const o of S)if(o!==s&&o.alive&&(o.visited.has(r.id)||o.target===r.id))sc+=4;
   if(sc<bs){bs=sc;best=r.id}}
  return best};
 const lootRoom=s=>{let best=-1,bd=Infinity;const d=dH(s.room);for(const r of rooms)if(r.hero&&r.id!==s.room&&loot[r.id]>1e-6&&d[r.id]<bd){bd=d[r.id];best=r.id}return best};
 const wayOut=from=>{if(!locks.length)return hop(A.hAdj,dH,from,ent);const open={};for(const r in A.hAdj)open[r]=A.hAdj[r].filter(n=>!shut(+r,n));
  const d=bfs(open,ent),n=hop(open,()=>d,from,ent);return n>=0?n:hop(A.hAdj,dH,from,ent)};
 const setAnim=(u,a,dur)=>{u.anim=a;u.animT=0;u.animDur=dur||0};
 const think=(u,dur)=>{dur=r2(dur||rr(.8,1.2));u.thinkT=dur;setAnim(u,'think',dur);ev('think',{who:u.id,dur});return dur};
 const dropTgt=u=>{if(u.tgt){u.fightT=T;if(u.side==='m')u.calmT=T}u.tgt=null;u.tgtId=null;u.unreach=0};
 const reachTo=(u,t)=>u.rng?u.rng:u.r+t.r+.2;
 const inReach=(u,t)=>hyp(t.x-u.x,t.z-u.z)<=reachTo(u,t)&&sees(u,t);
 const ignored=(u,t)=>u.ignore&&u.ignore[t.id]>T;
 /* beasts never leave their own room, except into the room behind one of its doors once a hero has opened that door (walked up to it or through it) */
 const opened=rooms.map(()=>new Set()),shutDoors=[];
 for(let i=0;i<NS;i++)for(const d of[1,2]){const k=nbOf(i,d);if(EK[i*4+d]===2&&k>=0&&roomOf[i]!==roomOf[k])shutDoors.push({cell:i,d,a:roomOf[i],b:roomOf[k],x:i%N+(d===1?1:.5),z:((i/N)|0)+(d===2?1:.5)})}
 const watchDoors=()=>{for(let i=shutDoors.length-1;i>=0;i--){const q=shutDoors[i];if(edgeK(q.cell,q.d)!==2||DC[q.cell*4+q.d])continue;
   if(!H.some(h=>inside(h)&&hyp(h.x-q.x,h.z-q.z)<DOOR_NEAR))continue;opened[q.a].add(q.b);opened[q.b].add(q.a);shutDoors.splice(i,1)}};
 const allowed=(m,rid)=>rid>=0&&(m.beast?rid===m.home||opened[m.home].has(rid):dM(m.home)[rid]<=M_max(1,reachOfM(m))); // a minion's leash: rooms within its guard reach (room guards: one door out)
 const hNb=rooms.map(r=>new Set(A.hAdj[r.id]||[])),timid=h=>h.hp<h.max*(.2+.3*(1-h.cour)); // a hurt, faint-hearted hero hangs back: no chasing, only what is close or hits it
 const validFoe=(u,t)=>{if(!t||!inside(t)||ignored(u,t))return false;const hitMe=u.hitBy&&T-(u.hitBy[t.id]||-99)<RECENT;
  if(u.side==='h'){if(t.room===u.room||hitMe)return true; // ---- heroes: levels ---- heroes see through doors like minions: a door-joined room (windows too for archers/mages) with line of sight (Keen Eyes: no sight needed)
   if(u.room<0||t.room<0||!(u.rng?nbRoom[u.room]:hNb[u.room]).has(t.room))return false;if(PC&&PC.dark(t.room))return false; /* perk hook C: Snuffed Candles (no seeing into a dark room) */return!!(u.hab&&u.hab.keen)||sees(u,t)}
  if(!allowed(u,t.room)&&!(u.pc!==null&&PC&&PC.chase(u,t)))return false; // perk hook C: Wolf Riders chase fleeing raiders
  return t.room===u.room||hitMe||(nbRoom[u.room]&&nbRoom[u.room].has(t.room)&&sees(u,t))};
 const engage=(u,t,why,urgent)=>{const fresh=!u.tgt;u.tgt=t;u.tgtId=t.id;u.unreach=0;if(fresh){ev('alert',{who:u.id,by:t.id,why});if(u.hab)fightAb(u);if(!urgent&&u.thinkT<=0&&T-u.fightT>2)think(u)}}; // still in the thick of it (fought < 2 s ago): no pause
 /* ---- heroes: levels ---- abilities that fire when a hero starts a fight: Taunt (every 6 s) and Rally Cry (once) */
 const fightAb=u=>{const a=u.hab;
  if(a.taunt&&T>=u.tauntT){let n=0;for(const m of M){if(n>=2)break;if(!inside(m)||!m.tgt||m.tgt===u||m.tgt.side!=='h'||hyp(m.x-u.x,m.z-u.z)>2)continue;m.tgt=u;m.tgtId=u.id;m.unreach=0;n++}
   if(n){u.tauntT=T+6;ev('ability',{who:u.id,ab:'taunt',name:'Taunt',n})}}
  if(a.rally&&!u.rallied){u.rallied=true;const l=live(u.sq).filter(x=>x.room===u.room);for(const x of l)x.rallyT=T+10;ev('ability',{who:u.id,ab:'rally',name:'Rally Cry',heroes:l.map(x=>x.id)})}};
 const look=u=>{if(u.calm)return; // perception: who can this unit see / who is it fighting
  if(EN&&EN.stoned(u)){if(u.tgt)dropTgt(u);return}
  if(u.side==='h'){const s=u.sq;if(!(EN&&EN.rooted(u)/* enemies: held in a Snapjaw's jaws, it fights whatever the squad does */)&&(s.push||s.mode==='stack'||s.mode==='wait')){if(u.tgt)dropTgt(u);return}
   if(u.room>=0)for(const m of M)if(m.alive&&m.visible&&m.room===u.room)s.seen.add(m.id)}
  const cur=u.tgt&&validFoe(u,u.tgt)?u.tgt:null;if(u.tgt&&!cur)dropTgt(u);
  if(u.pb!==null&&PB&&u.side==='m'){const f=PB.focus(u,cur);if(f&&validFoe(u,f)){if(f!==cur)engage(u,f,'seen',!!cur);return}} /* perk hook B: Pick on the Squishy One, the Fallen Champion (go for the preferred hero first) */
  if(cur&&inReach(u,cur))return;
  let best=null;
  if(u.lastBy&&T-u.lastByT<RECENT&&validFoe(u,u.lastBy))best=u.lastBy;
  else{let bd=1e9;const foes=u.side==='h'?M:H,shy=u.side==='h'&&timid(u);for(const f of foes){if(f===cur||!inside(f))continue;if(!validFoe(u,f))continue;
    let d=hyp(f.x-u.x,f.z-u.z);if(u.side==='h'){u.sq.seen.add(f.id);if(shy&&(f.room!==u.room||d>1.5))continue}else{if(f.hab&&f.hab.shadow)d+=2.5;if(u.pb!==null&&PB)d-=PB.pref(u,f)} /* perk hook B: Pick on the Squishy One, the Fallen Champion */ // Shadowstep: monsters go for someone else if they can
    if(d<bd){bd=d;best=f}}
   if(cur&&best&&hyp(cur.x-u.x,cur.z-u.z)<=hyp(best.x-u.x,best.z-u.z)+.3)best=cur}
  if(best&&best!==cur)engage(u,best,best===u.lastBy?'hit':'seen',!!cur||(u.side==='m'&&u.charge>T));};
 const onHit=(v,by)=>{if(!v.alive||v.side==='x')return;v.lastBy=by;v.lastByT=T;(v.hitBy||(v.hitBy={}))[by.id]=T;if(v.anim!=='attack'&&v.anim!=='die')setAnim(v,'hit',.4);if(v.calm)return;
  if(v.side==='h'&&(v.sq.push||v.out))return;
  if(!v.tgt){if(validFoe(v,by))engage(v,by,'hit',false)}
  else if(v.tgt!==by&&!inReach(v,v.tgt)&&validFoe(v,by)){v.tgt=by;v.tgtId=by.id;v.unreach=0}};
 const killHero=(h,why)=>{if(!h.alive){h.hp=M_max(0,h.hp);return}
  /* ---- heroes: levels ---- Last Rites: a squadmate healer in the same room saves the falling hero once per raid */
  for(const x of h.sq.heroes)if(x!==h&&x.hab&&x.hab.rites&&!x.ritesUsed&&x.alive&&!x.out&&x.room===h.room&&h.room>=0){x.ritesUsed=true;h.hp=r1(h.max*.3*(PB?PB.heal():1))/* perk hook B: Endless Night */;ev('ability',{who:x.id,ab:'rites',name:'Last Rites',target:h.id,hp:rd(h.hp)});return}
  h.hp=0;h.alive=false;h.deadT=T;setAnim(h,'die',1);deadN++;const s=h.sq,rid=h.room>=0?h.room:(s.room>=0?s.room:ent);h.tgt=null;h.tgtId=null;h.swing=null;
  if(h.carry){if(PB)PB.drop(h,rid); /* perk hook B: Fool's Gold goes back to the floor */loot[rid]+=h.carry;pileSet(rid);ev('drop',{who:h.id,party:h.party,room:rid,amount:rd(h.carry),x:r2(h.x),z:r2(h.z)});h.carry=0}
  ev('die',{who:h.id,party:h.party,squad:s.id,room:rid,why:why||'monster',x:r2(h.x),z:r2(h.z)});if(PA&&PA.heroDied)PA.heroDied(h,rid); /* perk hook A: Blood Frenzy */if(EN)EN.heroDied(h,rid);/* enemies: Devotees earn the blood */if(rising||pact)graves.push({at:T+RISE_TICKS,room:rid,hero:h.id,x:h.x,z:h.z});
  if(!live(s).length){s.alive=false;ev('squadWiped',{squad:s.id,party:s.party,room:rid})}};
 const hurtH=(h,d,why)=>{h.hp-=d;if(h.hp<=0)killHero(h,why)};
 const hurtM=(m,d,phys)=>{if(phys&&m.ab!==null&&m.ab.rage)return 0; /* enemies: enraged = immune to physical damage */if(m.pc!==null&&PC)d=PC.hurtK(m,d); /* perk hook C: Shield Wall */if(m.armor)d=M_max(.5,r1(d-m.armor));m.hp-=d;return d}; // returns the damage actually done
 /* ---- heroes: levels ---- a monster blow on a hero: Iron Skin (-1, min .5), Shield Wall (x.8), Arcane Ward absorbs first; returns the damage taken */
 const takeHit=(h,d)=>{if(h.hab){if(h.hab.iron)d=M_max(.5,d-1);if(h.dmgM!==1)d=r1(d*h.dmgM);if(h.ward>0){const a=M_min(h.ward,d);h.ward=r1(h.ward-a);d=r1(d-a)}}h.hp-=d;return d};
 const fallM=(m,why)=>{if(m.hp>0||!m.alive)return;if(EN&&EN.spare(m))return; /* enemies: the Vampire turns to bats, the Lich returns to its phylactery */
  if(m.lives>0){m.lives--;m.hp=REVIVE_HP;m.max=M_max(m.max,REVIVE_HP);ev('revive',{who:m.id,room:m.room,lair:m.lair,hp:m.hp})}
  else{if(PB&&m.pb!==null&&PB.sit(m))return; /* perk hook B: Too Stubborn to Die */m.alive=false;m.hp=0;m.deadT=T;m.tgt=null;m.tgtId=null;m.swing=null;setAnim(m,'die',1);ev('die',{who:m.id,room:m.room,lair:m.lair,why,x:r2(m.x),z:r2(m.z)});if(PA&&m.pa!==null&&PA.fall)PA.fall(m)/* perk hook A: Belly Flop */;if(EN)EN.fall(m)/* enemies: splitting slimes, the crawler's crew */;if(PB)PB.died(m,why)/* perk hook B: bones, grudge, split, demon pact */}};
 const take=(h,rid,a,underFire,src)=>{if(PA&&PA.loot)a=PA.loot(h,rid,a); /* perk hook A: Lead-Lined Coins, Rat Problem */loot[rid]-=a;if(loot[rid]<1e-6)loot[rid]=0;h.carry+=a;pileSet(rid);
  const e=ev('loot',{who:h.id,party:h.party,squad:h.sq.id,room:rid,amount:r1(a),carried:rd(h.carry),left:rd(loot[rid])});if(underFire)e.underFire=true;if(src){e.sx=r2(src.x);e.sz=r2(src.z);e.sk=src.k}
  const b=boulders[rid];if(b&&!b.by)rollBoulder(rid,b,h);if(EN)EN.loot(h,rid);if(PB)PB.take(h,rid,a)/* perk hook B: Fool's Gold, Do Not Touch Orb */}; // enemies: looting wakes a mimic

 /* ================= combat ================= */
 const extras=(u,t,hits,list)=>{const out=[];if(hits<=1)return out;const aura=u.aoe&&(u.aoe.name==='Smiting Aura'||u.aoe.room),fire=u.aoe&&u.aoe.name==='Dragonfire',c=[];
  for(const f of list){if(f===t||!inside(f))continue;let d;
   if(aura){if(f.room!==u.room)continue;d=hyp(f.x-u.x,f.z-u.z);if(d>AURA_R&&!u.aoe.room)continue} // perk hook B: aoe.room = every enemy in the attacker's room (Bound Demon)
   else if(fire){d=hyp(f.x-u.x,f.z-u.z);if(d>(u.rng||2.6)||!sees(u,f))continue}
   else{d=hyp(f.x-t.x,f.z-t.z);if(d>AOE_R||!sees(t,f))continue}
   c.push([d,f])}
  c.sort((a,b)=>a[0]-b[0]||(a[1].id<b[1].id?-1:1));for(let i=0;i<c.length&&out.length<hits-1;i++)out.push(c[i][1]);return out};
 const strike=(u,t)=>{if(!t.alive)return;if(EN&&EN.pre(u,t))return; // enemies: dodge / charge bonus
  if(PA&&PA.pre&&PA.pre(u,t))return; // perk hook A: Echo Screech (heroes miss)
  if(u.side==='h'){const aoe=u.aoe,hb=u.hab,tgs=[t].concat(extras(u,t,aoe?aoe.hits:1,M)),left=m=>M_max(0,rd(m.hp));
   /* ---- heroes: levels ---- Rally Cry x1.25, Mana Surge (every 3rd spell x2), Chain Spark (+1 target within 1 tile at half), Backstab (first blow on a monster x3), Turn Undead (x2), Pinning Shot */
   let sp=null,k=u.rallyT>T?1.25:1,stab=false;if(hb){if(hb.spark&&!aoe){sp=extras({aoe:null},t,2,M)[0]||null;if(sp)tgs.push(sp)}if(hb.surge&&u.ranged&&(++u.surge)%3===0)k*=2}
   const d=r1(u.atk*u.rate*u.fight*(aoe?aoe.share:1)*k),done=tgs.map((m,i)=>{let x=i&&m===sp?.5:1;if(m.pa!==null&&PA)x*=PA.inMul(u,m); /* perk hook A: Thick Skulls */if(PB)x*=PB.def(u,m); /* perk hook B: Endless Night shrine (-20% magic damage) */if(EN)x*=EN.ward(u,m); /* enemies: the dragon's element */
    if(hb){if(hb.undead&&((MIN[m.k]&&MIN[m.k].type==='undead')||m.risen||m.lich))x*=2;if(!i&&u.stab&&!u.stab.has(m.id)){u.stab.add(m.id);x*=3;stab=true}}return hurtM(m,x===1?d:r1(d*x),!magicUser(u)||u.hush)});
   const e=ev('attack',{who:u.id,party:u.party,target:t.id,room:t.room,dmg:done[0],hp:left(t)});if(aoe||sp){e.aoe=aoe?aoe.name:'Chain Spark';e.also=tgs.slice(1).map((m,i)=>({target:m.id,dmg:done[i+1],hp:left(m)}))}
   if(stab)e.backstab=true;if(hb&&hb.pin)t.pinT=T+2;
   for(const m of tgs){onHit(m,u);fallM(m,'hero')}if(PC)PC.struck(u,tgs,done)/* perk hook C: Spiked Collars */}
  else{const aoe=u.aoe,tgs=[t].concat(extras(u,t,aoe?aoe.hits:1,H)),d=r1((u.pb!==null&&PB?PB.atk(u,t):u.atk)/* perk hook B: Gang Mentality, Hoard Pride, Squishy */*u.rate*multAt(u.room)*(aoe?aoe.share:1)*(u.pa!==null&&PA?PA.outMul(u,t):1)*(EN?EN.out(u):1)/* enemies: the shaman's mob */),left=h=>M_max(0,rd(h.hp)); /* perk hook A: Jump Scare, Blood Frenzy, Paper Crown */
   const took=tgs.map(h=>{const x=takeHit(h,d);if(u.poison&&h.hp>0){h.poisonLeft=POISON_TICKS;h.poisonT=1;h.poisoned=true}return x});
   const e=ev('attack',{who:u.id,target:t.id,room:t.room,dmg:took[0],hp:left(t)});if(u.poison)e.poison=true;if(aoe){e.aoe=aoe.name;e.also=tgs.slice(1).map((h,i)=>({target:h.id,dmg:took[i+1],hp:left(h)}))}
   for(const h of tgs){if(h.hp<=0)killHero(h,'monster');else onHit(h,u)}if(EN)EN.hit(u,tgs,d);if(u.pa!==null&&PA)PA.hit(u,tgs,d)/* perk hook A: Sticky Fingers */;if(u.pc!==null&&PC)PC.mhit(u,tgs,d)/* perk hook C: Wing Buffet, Hungry Chest */;if(PB)PB.hit(u,tgs,d)/* perk hook B: leech, webs, waking nappers, the Fallen Champion */}}; // enemies: burn, knockback, lifesteal, engulf...
 const startSwing=(u,t)=>{const wind=r2(u.dur*u.su),dist=hyp(t.x-u.x,t.z-u.z);u.swing={t,left:wind};u.cd=M_max(1,M_round(u.rate/(u.haste||1)/DT))*DT-1e-9; setAnim(u,'attack',u.dur);faceTo(u,t.x,t.z); // cooldown in whole steps (War Drums 1/1.33 -> 0.75 s)
  ev('swing',{who:u.id,target:t.id,dur:u.dur,impactIn:r2(wind+(u.ranged?dist/PSPEED[u.ranged]:0)),ranged:!!u.ranged,proj:u.ranged||null})};
 const release=u=>{const t=u.swing.t;u.swing=null;
  if(!u.ranged){if(t.alive&&inside(t)&&hyp(t.x-u.x,t.z-u.z)<=reachTo(u,t)+.15)strike(u,t);else ev('miss',{who:u.id,target:t.id});return}
  const sp=PSPEED[u.ranged],d=hyp(t.x-u.x,t.z-u.z);
  R.projectiles.push({kind:u.ranged,owner:u,side:u.side,target:t,x:u.x,z:u.z,tx:t.x,tz:t.z,vx:(t.x-u.x)/M_max(d,1e-6)*sp,vz:(t.z-u.z)/M_max(d,1e-6)*sp,left:d/sp});
  ev('fire',{kind:u.ranged,who:u.id,target:t.id,x:r2(u.x),z:r2(u.z),toX:r2(t.x),toZ:r2(t.z),speed:sp})};
 const stepProjectiles=()=>{const P=R.projectiles;for(let i=P.length-1;i>=0;i--){const p=P[i];p.left-=DT;
  if(p.left>0){p.x+=p.vx*DT;p.z+=p.vz*DT;continue}
  p.x=p.tx;p.z=p.tz;P.splice(i,1);
  let hit=null;const t=p.target;if(inside(t)&&hyp(t.x-p.x,t.z-p.z)<=.2+t.r)hit=t;
  else{let bd=1e9;for(const f of(p.side==='h'?M:H)){if(!inside(f))continue;const d=hyp(f.x-p.x,f.z-p.z);if(d<=.2+f.r&&d<bd){bd=d;hit=f}}}
  if(hit&&EN&&EN.astray(p.owner,hit))continue; // enemies: Dust Devils
  if(hit)strike(p.owner,hit);else ev('miss',{who:p.owner.id,target:t.id,x:r2(p.x),z:r2(p.z)})}};

 /* ================= traps ================= */
 const along=(dir,x,z,ox,oz)=>(x-ox)*DIRS[dir][0]+(z-oz)*DIRS[dir][1];
 const runners=[]; // arrows from slits and rolling boulders: travel along a line of cells, hit whoever's position they pass
 const slitAt=new Map();slits.forEach(a=>{for(const c of a.cells){let l=slitAt.get(c);if(!l)slitAt.set(c,l=[]);l.push(a)}});
 const stepSlits=()=>{if(!slits.length)return;for(const a of slits){a.best=null;if(a.cd>0)a.cd-=DT}
  for(const h of H){if(!inside(h))continue;const l=slitAt.get(h.cc);if(!l)continue;
   for(const a of l){if(a.cd>0)continue;const c=cellC(a.cells[0]),d=along(a.dir,h.x,h.z,c.x,c.z);if(!a.best||d<a.bd){a.best=h;a.bd=d}}}
  for(const a of slits){const best=a.best;if(!best)continue;a.best=null;
   const c=cellC(a.cells[0]),ox=c.x-DIRS[a.dir][0]*.45,oz=c.z-DIRS[a.dir][1]*.45;a.cd=PC?PC.slitCd(a,best,SLIT_CD):SLIT_CD; /* perk hook C: Self-Winding Gears */const end=cellC(a.cells[a.cells.length-1]),L2=along(a.dir,end.x,end.z,ox,oz)+.45;
   runners.push({kind:'arrow',a,ox,oz,dir:a.dir,s:0,len:L2,v:ARROW_V,hit:new Set(),done:false,aim:best.id});
   ev('fire',{kind:'arrow',plan:a.p.id,from:a.from,dir:a.dir,x:r2(ox),z:r2(oz),toX:r2(ox+DIRS[a.dir][0]*L2),toZ:r2(oz+DIRS[a.dir][1]*L2),speed:ARROW_V,target:best.id})}};
 const rollBoulder=(rid,b,h)=>{b.by=h.id;b.sprung=true;const c=cellC(b.cells[0]),ox=c.x-DIRS[b.dir][0]*.25,oz=c.z-DIRS[b.dir][1]*.25,end=cellC(b.cells[b.cells.length-1]),len=along(b.dir,end.x,end.z,ox,oz)+.4;
  runners.push({kind:'boulder',b,rid,ox,oz,dir:b.dir,s:0,len,v:BOULDER_V,hit:new Set(),heroes:[],monsters:[]});
  ev('fire',{kind:'boulder',plan:b.p.id,room:rid,by:h.id,cells:b.cells,dir:b.dir,x:r2(ox),z:r2(oz),toX:r2(ox+DIRS[b.dir][0]*len),toZ:r2(oz+DIRS[b.dir][1]*len),speed:BOULDER_V})};
 const stepRunners=()=>{for(let i=runners.length-1;i>=0;i--){const q=runners[i],s0=q.s;q.s=M_min(q.len,q.s+q.v*DT);
  if(q.kind==='arrow'){let hit=null,hd=1e9;
   for(const h of H){if(!inside(h)||!q.a.set.has(h.cc))continue;const d=along(q.dir,h.x,h.z,q.ox,q.oz);if(d>s0-.15&&d<=q.s+h.r&&d<hd){hd=d;hit=h}}
   if(hit){runners.splice(i,1);if(EN&&EN.astray(null,hit))continue;const at=cellOf(hit.x,hit.z),dm=r1(q.a.dmg*trapMul(hit,q.a));knowTrap(q.a,hit);ev('arrow',{room:hit.room,squad:hit.sq.id,plan:q.a.p.id,hero:hit.id,dmg:dm,from:q.a.from,at,dir:q.dir,x:r2(hit.x),z:r2(hit.z),hp:M_max(0,rd(hit.hp-dm))});hurtH(hit,dm,'trap');if(hit.alive)onHitTrap(hit);continue}
   if(q.s>=q.len){runners.splice(i,1);ev('miss',{who:null,plan:q.a.p.id,target:q.aim,x:r2(q.ox+DIRS[q.dir][0]*q.len),z:r2(q.oz+DIRS[q.dir][1]*q.len)})}continue}
  // boulder: crushes every hero and minion whose position it passes
  for(const u of R.units){if(u.side==='x'||!inside(u)||u.fly||q.hit.has(u)||!q.b.set.has(u.cc))continue; /* enemies: fliers / ghosts */const d=along(q.dir,u.x,u.z,q.ox,q.oz);if(d>q.s+u.r||d<-.5)continue;
   q.hit.add(u);const dmg=u.side==='h'?r1(q.b.dmg*trapMul(u,q.b)):hurtM(u,u.pb!==null&&PB?PB.trapDmg(u,q.b.dmg):q.b.dmg,true)/* perk hook B: Second Chin */;if(u.side==='h'){q.heroes.push(u);u.hp-=dmg;knowTrap(q.b,u)}
   else q.monsters.push({target:u.id,dmg,hp:M_max(0,rd(u.hp))});
   ev('crush',{who:u.id,room:q.rid,plan:q.b.p.id,dmg,hp:M_max(0,rd(u.hp))});
   if(u.side==='h'){if(u.hp<=0)killHero(u,'trap');else onHitTrap(u)}else fallM(u,'trap')}
  if(q.s>=q.len){if(PC&&PC.bounce(q))continue; /* perk hook C: Round Trip */runners.splice(i,1);boulderDone(q)}}};
 const boulderDone=q=>ev('boulder',{room:q.rid,plan:q.b.p.id,by:q.b.by,cells:q.b.cells,dir:q.dir,dmg:q.b.dmg,heroes:q.heroes.map(h=>h.id),monsters:q.monsters});
 const onHitTrap=h=>{if(h.anim!=='attack')setAnim(h,'hit',.4)};
 const squadN=h=>M_max(1,live(h.sq).length);
 // a hero entering a cell: thorn-key doors, spike halls (per tile), room traps (stepping into the trap's rect, once per visit)
 const trapCheck=h=>{const c=h.cc,pc=h.cell;h.cell=c;const rid=c>=0?roomOf[c]:-1;if(PA&&c!==pc&&PA.cross)PA.cross(h,pc,c); // perk hook A: door / room cards (a hero crossed from cell pc to c)
  if(PC&&c!==pc&&c>=0&&pc>=0)PC.cross(h,pc,c); // perk hook C: Swinging Blade
  if(c!==pc&&c>=0){
   const fresh=rid>=0&&(pc<0||roomOf[pc]!==rid)&&T-(h.lastIn[rid]||-99)>REVISIT;
   if(fresh){h.hallHit.clear();h.armed=true;
    /* ---- heroes: levels ---- a remembered room trap / spike hall is disarmed by a thief of the knowing party the moment its squad walks in */
    for(const t of[trapAt[rid],halls[rid]])if(t&&!t.off&&t.known&&t.known.has(h.party)){const th=live(h.sq).find(x=>THIEVES.includes(x.cls));if(th){t.off=true;ev('disarm',{who:th.id,squad:h.sq.id,room:rid,plan:t.p.id})}}
    if(doorTrap&&pc>=0){const d=nbDir(pc,c);if(d>=0&&EK[pc*4+d]===2){const per=r1(DOOR_DMG/squadN(h)*h.trapM);ev('trap',{room:rid,squad:h.sq.id,plan:'relic_thorns',dmg:DOOR_DMG,per,heroes:[h.id],x:r2(h.x),z:r2(h.z)});hurtH(h,per,'trap');if(h.alive)onHitTrap(h)}}}
   const hall=halls[rid];
   if(h.alive&&hall&&!hall.off&&hall.cells.has(c)&&!h.hallHit.has(c)){h.hallHit.add(c);const per=r1(hall.per/(PC?PC.split(h,hall):squadN(h))*trapMul(h,hall)); /* perk hook C: Self-Winding Gears */knowTrap(hall,h);
    ev('trap',{room:rid,squad:h.sq.id,plan:hall.p.id,dmg:r1(hall.per*hall.len),tile:hall.per,per,cell:c,heroes:[h.id],x:r2(h.x),z:r2(h.z)});hurtH(h,per,'trap');if(h.alive)onHitTrap(h);if(PB)PB.trap(h,hall,rid)/* perk hook B: Living Stones */}}
  if(rid>=0)h.lastIn[rid]=T;
  const tp=rid>=0&&trapAt[rid];
  if(h.alive&&tp&&!tp.off&&h.armed&&distRect(h.x,h.z,tp.rect)<=TRAP_PAD){h.armed=false;knowTrap(tp,h);
   if(tp.dmg&&!(PC&&PC.trap(h,tp,rid))){const per=r1(tp.dmg/(PC?PC.split(h,tp):squadN(h))*trapMul(h,tp)); /* perk hook C: Forked Coil, Self-Winding Gears */ev('trap',{room:rid,squad:h.sq.id,plan:tp.p.id,dmg:tp.dmg,per,heroes:[h.id],x:r2(h.x),z:r2(h.z)});hurtH(h,per,'trap');if(h.alive)onHitTrap(h)}
   if(h.alive&&tp.weaken&&!h.weak.has(tp.p.id+rid)){h.weak.add(tp.p.id+rid);h.atk*=tp.weaken;ev('weaken',{room:rid,squad:h.sq.id,plan:tp.p.id,mult:tp.weaken,who:h.id})}
   if(PB)PB.trap(h,tp,rid)}}; // perk hook B: Stoked Coals, Living Stones

 /* ================= heroes: squads ================= */
 const setGoal=(h,p,spd)=>{h.goal=p;h.gspd=spd};
 const hold=h=>{h.goal=null};
 const stairPt=(t,lat)=>({x:ex0+sdx*t+sdz*lat,z:ez0+sdz*t-sdx*lat});
 let nStack=0;
 const spawn=s=>{s.spawned=true;const pre=!breached&&(hasStair||T<BREACH_T);s.mode=pre?'stack':'explore';s.next=pre?-1:ent;
  s.heroes.forEach((h,i)=>{h.state='inside';const n=pre?nStack++:i,lat=(n%2?1:-1)*(gw>1?.38:.2),p=hasStair?stairPt(2.9,lat):stairTop;
   h.x=h.px=p.x;h.z=h.pz=p.z;h.delay=(n>>1)*STEP_GAP;h.visible=h.delay<=0;h.stack=pre&&hasStair?stairPt(.38,lat):null;
   h.yaw=spYaw;h.cell=cellOf(h.x,h.z)});
  ev('spawn',{squad:s.id,party:s.party,name:s.pname,room:ent,heroes:s.heroes.map(h=>h.id),leader:(leaderOf(s)||{}).id||null});
  /* ---- heroes: levels ---- returning veterans announce themselves; what they remember about plain rooms is not explored again */
  for(const h of s.heroes)if(h.vet)ev('veteran',{who:h.id,name:h.name,title:h.title,lvl:h.lvl,vet:h.vet,cls:h.cls,squad:s.id});
  if(s.kEmpty)for(const r of s.kEmpty)s.visited.add(r)};
 const learn=s=>{if(!live(s).some(h=>h.c.scout||(h.hab&&h.hab.keen)))return;for(const n of(A.hAdj[s.room]||[]))for(const m of M)if(m.alive&&m.visible&&m.room===n&&!(PC&&PC.dark(n)))s.seen.add(m.id)}; // perk hook C: Snuffed Candles
 const arrive=s=>{s.room=s.next;s.next=-1;s.wait=0;s.visited.add(s.room);const l=live(s);for(const h of l){h.lootT=1;h.linger=0}
  s.got.add(s.room);const kc=standOf(s.room),kn=KN[s.party];kn.rooms.add(kc);if(lootInit[s.room]>0)kn.loot.add(kc); // ---- heroes: levels ---- remembered for next time
  ev('enter',{who:s.id,squad:s.id,party:s.party,heroes:l.map(h=>h.id),room:s.room});learn(s);if(PA&&PA.arrive)PA.arrive(s)}; // perk hook A
 const moveSquad=(s,to,why)=>{s.next=to;ev('move',{who:s.id,squad:s.id,party:s.party,heroes:live(s).map(h=>h.id),from:s.room,to,why})};
 const decide=s=>{const l=live(s);if(!l.length)return;
  const a=assess(s);let fr=frontier(s);if(greed){if(!hungry())fr=-1;else if(fr<0)fr=lootRoom(s)}
  const go=fr>=0&&(greed||a.score<=1||(!!locked(fr)&&a.hpf>.35)||(PB!==null&&PB.lured(fr))/* perk hook B: Jeweled Monkey */),reason=fr<0?'nothing left':reasonOf(a);
  ev('decide',{who:(leaderOf(s)||l[0]).id,squad:s.id,party:s.party,room:s.room,choice:go?'continue':'retreat',reason:go?'loot remains':reason,score:r2(a.score),hp:r2(a.hpf),carried:rd(l.reduce((x,h)=>x+h.carry,0)),lootLeft:rd(gold()),lootTotal,danger:r2(a.danger),impression:impression(s)});
  if(go){s.target=fr;const n=hop(A.hAdj,dH,s.room,fr);if(n<0)return;const k=shut(s.room,n);if(k){s.work={lock:k,to:n,why:'explore'};s.workT=1}else moveSquad(s,n,'explore')}
  else retreat(s)};
 const retreat=s=>{s.mode='retreat';s.think=0;s.work=null;const to=s.room>=0?wayOut(s.room):-1;ev('move',{who:s.id,squad:s.id,party:s.party,heroes:live(s).map(h=>h.id),from:s.room,to,why:'retreat'});for(const h of live(s))h.state='retreat'};
 const split=(s,h,reason)=>{s.heroes=s.heroes.filter(x=>x!==h);
  const n={id:'s'+S.length,party:s.party,pname:s.pname,spread:s.spread,heroes:[h],max0:h.max,room:h.room>=0?h.room:s.room,next:-1,focus:h.room,mode:'retreat',start:s.start,visited:new Set(s.visited),seen:new Set(s.seen),
   target:-1,alive:true,spawned:true,done:false,think:0,wait:0,work:null,workT:1,huntT:1,fightT:0,push:true,moraleT:1,got:new Set(s.got),lead:h,kLoot:s.kLoot,kEmpty:null,panic:false};
  S.push(n);h.sq=n;h.squad=n.id;h.state='retreat';dropTgt(h);
  ev('flee',{who:h.id,party:h.party,squad:n.id,from:s.id,room:n.room,reason,carried:rd(h.carry)})};
 const morale=(s,fighting)=>{if(s.mode!=='explore'||hungry())return;const l=live(s);if(!l.length)return;
  /* ---- heroes: levels ---- free will: any follower (never the leader) may bolt alone on its own courage/greed; thieves at 1.3, everyone else at 1.7 */
  const ld=leaderOf(s);
  for(const h of l){if(h===ld||l.length<2)continue;const hurt=1-h.hp/h.max,tk=h.carry/M_max(1,lootTotal),sc=(1.5-h.cour)*hurt*1.3+.9*tk/(.25+.75*h.grd)+(fighting?.15:0);
   if(sc>(h.c.solo?1.3:1.7)){split(s,h,tk>hurt?'loaded':'hurt');break}}
  const l2=live(s);if(!l2.length)return;const a=assess(s),co=traits(s,'courage');
  if(fighting&&a.hpf<(1-co)*.45+.03){retreatFlee(s,a,l2)}};
 const retreatFlee=(s,a,l)=>{s.mode='retreat';s.panic=true;s.think=0;s.work=null;for(const h of l)h.state='retreat';ev('flee',{who:l[0].id,squad:s.id,party:s.party,room:s.room,reason:'morale',hp:r2(a.hpf),carried:rd(l.reduce((x,h)=>x+h.carry,0))})};
 const lockSpot=(k,rid,h)=>{const x=k.cell%N+(k.d===1?1:.5),z=((k.cell/N)|0)+(k.d===2?1:.5),side=roomOf[k.cell]===rid?-.32:.32,lat=((h.idx%3)-1)*.16;
  return k.d===1?{x:x+side,z:z+lat}:{x:x+lat,z:z+side}};
 const lockJob=(s,l)=>{const w=s.work,k=w.lock;
  if(k.left>0){for(const h of l)setGoal(h,lockSpot(k,s.room,h),SPD.walk);
   if((s.workT-=DT)>0)return;s.workT+=1;
   const c=lockSpot(k,s.room,{idx:1}),here=l.filter(h=>!h.tgt&&h.thinkT<=0&&hyp(h.x-c.x,h.z-c.z)<=.75);if(!here.length)return;
   const magic=here.filter(h=>(magicUser(h)&&!h.hush)/* perk hook C: Hush Ward */||(h.hab&&h.hab.picks)),who=magic.length?magic:here,method=magic.length?'magic':'bash'; // Master Lockpick opens it like a mage
   k.left=M_max(0,k.left-(magic.length?k.max/2:who.length));for(const h of who){faceTo(h,c.x,c.z);setAnim(h,magic.length?'attack':'attack',h.dur)}
   ev('lockWork',{squad:s.id,party:s.party,room:s.room,to:w.to,cell:k.cell,d:k.d,who:who.map(h=>h.id),method,left:k.left,max:k.max});
   if(!k.left){ev('lockOpen',{squad:s.id,party:s.party,room:s.room,to:w.to,cell:k.cell,d:k.d,method});openLock(k)}return}
  s.work=null;moveSquad(s,w.to,w.why)};
 const prisonJob=(s,l)=>{const c=cellAt[s.room];for(const h of l)setGoal(h,rimFor(h,c.rect,s.room),SPD.walk);
  if((s.workT-=DT)>0)return;s.workT+=1;
  const here=l.filter(h=>!h.tgt&&h.thinkT<=0&&distRect(h.x,h.z,c.rect)<=WORK_R);if(!here.length)return;
  const pick=here.filter(h=>THIEVES.includes(h.cls)),who=pick.length?pick:here,method=pick.length?'pick':'bust';
  c.left=M_max(0,c.left-(pick.length?who.reduce((a,h)=>a+(h.hab&&h.hab.picks?10:5),0):who.length*3)); // Master Lockpick: twice as fastfor(const h of who){faceTo(h,c.rect.x+.5,c.rect.y+.5);setAnim(h,method==='bust'?'attack':'poke',method==='bust'?h.dur:.9)}
  ev('unlock',{squad:s.id,party:s.party,room:s.room,who:who.map(h=>h.id),method,left:c.left,max:c.max});
  if(!c.left){ev('freed',{squad:s.id,party:s.party,room:s.room,pi:c.pi,method,who:'p'+nPris});freePrisoner(c)}};
 const freePrisoner=c=>{const p=unitBase({id:'p'+(nPris++),side:'x',mode:0,k:'prisoner',name:'Prisoner',icon:'🧍',r:.1,kf:1,dur:.5,su:.5,x:c.rect.x+.5,z:c.rect.y+.5,max:1,hp:1,state:'free',goal:stairTop,gspd:SPD.free,rate:1});
  p.px=p.x;p.pz=p.z;p.room=roomAt(p.x,p.z);R.units.push(p)};
 const lootSources=rid=>srcOf(rid).concat([heapOf(rid)]);
 const srcC2=[];const pickSrc=(h,rid)=>{if(h.src&&h.srcRoom===rid&&!(h.badSrc&&h.badSrc.has(h.src.key)))return h.src;let best=null,bd=Infinity;
  const all=srcC2[rid]||(srcC2[rid]=lootSources(rid));for(const s of all){if(h.badSrc&&h.badSrc.has(s.key))continue;const p=spotOf(h,s,rid);let d=hyp(p.x-h.x,p.z-h.z);for(const o of H)if(o!==h&&o.alive&&!o.out&&o.src===s)d+=1.5;if(d<bd){bd=d;best=s}}
  h.srcRoom=rid;h.seekT=0;return h.src=best};
 const lootStep=(h,rid)=>{const s=pickSrc(h,rid),p=s?spotOf(h,s,rid):heroSpot(h,rid);setGoal(h,p,SPD.walk);
  if(h.tgt||h.thinkT>0)return;
  if(s&&hyp(h.x-p.x,h.z-p.z)>LOOT_R){if((h.seekT+=DT)>SEEK_S){(h.badSrc||(h.badSrc=new Set())).add(s.key);h.src=null}return} // every piece out of reach: take it from where you stand
  h.seekT=0;if((h.lootT-=DT)>0)return;h.lootT+=1;const a=M_min(loot[rid],h.c.lootSpeed*LOOT_RATE*h.lootM),at=s||heapOf(rid);if(a>0){faceTo(h,at.x,at.z);setAnim(h,'poke',.8);take(h,rid,a,false,at)}};
 const roomJob=(s,l)=>{const r=s.room,lr=lairIn[r]&&lairIn[r].alive?lairIn[r]:lairs.find(x=>x.alive&&x.room===r),hunters=lr?l.filter(h=>h.c.hunts>=.5):[];let busy=false;
  /* enemies: a coffin with its vampire inside, a Lich's phylactery: everyone drops what they are doing and smashes it */
  const mk=EN?EN.quarry(r):null;if(mk){for(const h of l)setGoal(h,rimFor(h,mk.rect,r),SPD.walk);
   if((s.huntT-=DT)<=0){s.huntT+=1;const here=l.filter(h=>!h.tgt&&h.thinkT<=0&&distRect(h.x,h.z,mk.rect)<=WORK_R);if(!here.length)mk.tries++;
    else{let d=0;for(const h of here){d+=h.atk*2.5;faceTo(h,mk.rect.x+mk.rect.w/2,mk.rect.y+mk.rect.h/2);setAnim(h,'attack',h.dur)}EN.smash(mk,d,here)}}return true}
  if(lr&&hunters.length){busy=true;for(const h of hunters)setGoal(h,rimFor(h,lr.rect,r),SPD.walk);
   if((s.huntT-=DT)<=0){s.huntT+=1;const here=hunters.filter(h=>!h.tgt&&h.thinkT<=0&&distRect(h.x,h.z,lr.rect)<=WORK_R);
    if(here.length){let d=0;for(const h of here){d+=h.atk*2.5;faceTo(h,lr.rect.x+lr.rect.w/2,lr.rect.y+lr.rect.h/2);setAnim(h,'attack',h.dur)}lr.hp-=d;
     ev('attackLair',{who:here.map(h=>h.id),squad:s.id,lair:lr.id,room:r,dmg:r1(d),hp:M_max(0,rd(lr.hp))});
     if(lr.hp<=0){lr.alive=false;lairsKilled++;ev('lairDestroyed',{lair:lr.id,room:r,squad:s.id})}}}}
  const looters=lr&&lr.alive&&hunters.length?l.filter(h=>h.c.hunts<.5):l;
  if(loot[r]>1e-6){busy=true;for(const h of looters)lootStep(h,r)}
  else for(const h of looters)setGoal(h,heroSpot(h,r),SPD.walk);
  return busy};
 const squadStep=s=>{
  if(!s.alive||s.done)return;
  if(!s.spawned){if(T>=s.start&&ent>=0)spawn(s);else return}
  let l=live(s);if(!l.length){s.done=true;return}
  /* enemies: statues. A squad waits by a petrified friend while one of its healers can still cleanse it, otherwise it goes on without it */
  let statue=null;if(EN){statue=l.find(EN.stoned)||null;if(statue){l=l.filter(h=>!EN.stoned(h));if(!l.length)return}}
  s.focus=-1;for(const h of l)if(h.visible&&h.room>=0){s.focus=h.room;break}
  if(s.mode==='stack'){for(const h of l)setGoal(h,h.stack||stairFoot,SPD.walk);if(breached){s.mode='explore';s.next=ent}else return}
  if(s.mode==='retreat'&&hungry()){s.mode='explore';s.push=false;s.next=-1;s.room=s.focus>=0?s.focus:ent;for(const h of l)h.state='inside'} // loot turned up again: the curse drags them back
  const fighting=l.some(h=>h.tgt);
  if(fighting){s.fightT+=DT;if(s.mode==='retreat'&&s.fightT>=ESCAPE_S*(PC?PC.exitK(s):1)/* perk hook C: No Free Exit */&&!s.push){s.push=true;for(const h of l)dropTgt(h)}}else if(s.mode!=='retreat')s.fightT=0;
  if((s.moraleT-=DT)<=0){s.moraleT+=1;morale(s,fighting)}
  if(!s.alive||s.done)return;
  if(s.mode==='retreat'){const l2=live(s);if(fighting&&!s.push){for(const h of l2)if(!h.tgt)hold(h);return}
   for(const h of l2){if(!s.push&&!s.panic&&h.hp>h.max*.5&&h.grd>=.6&&!h.tgt&&h.room>=0&&h.linger<LINGER_S&&loot[h.room]>1e-6&&pileOf[h.room]){lingerStep(h);continue} // a greedy hero grabs a last handful on the way out
    setGoal(h,stairTop,SPD.retreat)}return}
  if(fighting){s.think=0;s.wait=0;for(const h of l)if(!h.tgt)hold(h);return}
  if(statue&&s.mode!=='stack'){const c=l.find(EN.canCure);if(c&&(s.cureT=(s.cureT||0)+DT)<20){for(const h of l)if(h===c&&h.room!==statue.room)setGoal(h,{x:statue.x,z:statue.z},SPD.walk);else hold(h);return}}else s.cureT=0;
  if(s.think>0){s.think-=DT;for(const h of l)hold(h);if(s.think<=0)decide(s);return}
  if(s.next>=0){let n=0,m=0;const lg=[];for(const h of l){if(lingers(h,s)){lingerStep(h);lg.push(h);continue}m++;if(h.room===s.next&&h.cc!==ST)n++} // on the stairs is not yet in the room // ---- heroes: levels ---- greedy followers linger over a pile (max 5 s, next room only)
   if(m&&n*2>=m)arrive(s);else{for(const h of l)if(!lg.includes(h))setGoal(h,heroSpot(h,s.next),SPD.walk);return}}
  const r=s.room;if(r<0)return;
  let w=l;for(const h of l)if(h.room!==r&&lingers(h,s)){lingerStep(h);if(w===l)w=l.slice();w.splice(w.indexOf(h),1)}
  if(!w.length)return;
  if(s.work){lockJob(s,w);return}
  if(locked(r)){prisonJob(s,w);return}
  if(roomJob(s,w))return;
  const away=w.filter(h=>h.room!==r);if(away.length&&(s.wait+=DT)<STRAGGLE_S)return;
  s.wait=0;s.think=think(leaderOf(s)||w[0],1);for(const h of l)hold(h)};
 /* ---- heroes: levels ---- free will while the squad moves on: a greedy hero (own greed >= .6) keeps looting the pile of its room for up to LINGER_S s,
    as long as that room is the squad's room or next to it; then it follows (cohesion) */
 const LINGER_S=5;
 const lingers=(h,s)=>h.grd>=.6&&!h.tgt&&h.room>=0&&h.room!==s.next&&h.linger<LINGER_S&&loot[h.room]>1e-6&&!!pileOf[h.room]&&(h.room===s.room||hNb[s.next>=0?s.next:s.room].has(h.room));
 const lingerStep=h=>{h.linger+=DT;lootStep(h,h.room)};

 /* ================= minions: guarding, converging, ambushing, idle life ================= */
 const nearestHero=(m,s)=>{let b=null,bd=1e9;for(const h of s.heroes){if(!inside(h)||(m.beast&&!allowed(m,h.room)))continue;const d=hyp(h.x-m.x,h.z-m.z);if(d<bd){bd=d;b=h}}return b};
 const setJob=(m,kind,room,sq)=>{const j=m.job;if(j.kind===kind&&j.room===room){j.sq=sq;return}
  const nj={kind,room,sq};if(kind==='post'){const q=randomPoint(room,.3);nj.gx=q.x;nj.gz=q.z}else if(kind==='home'){nj.gx=m.homePt.x;nj.gz=m.homePt.z}
  m.job=nj;m.idle=null;if(kind!=='idle')ev('move',{who:m.id,from:m.room,to:room,why:kind})};
 /* the shut (or secret) door a minion will come through into room f; null if its way in is open */
 const burst=new Set(),stacks=new Map(),edgeKey=(c,d)=>d===1||d===2?c*4+d:nbOf(c,d)*4+(d+2)%4;
 const shutEdge=(c,d)=>DC[c*4+d]===1||(EK[c*4+d]===3&&!burst.has(edgeKey(c,d)));
 const doorInto=(m,f)=>{let c=cellOf(m.x,m.z);if(c<0||roomOf[c]===f)return null;const goal=midCell(rooms[f]),t=tree(goal,1);
  for(let g=0;c!==goal&&g<NS;g++){const n=t[c];if(n<0)break;const d=nbDir(c,n);if(d>=0&&roomOf[n]===f)return shutEdge(c,d)?{cell:c,d,key:c*4+d}:null;c=n}return null};
 const doorOf=m=>{const j=m.job;if(j.door===undefined){j.door=doorInto(m,j.room);j.ready=false}return j.door};
 const stackUp=m=>{if(doorsOpen)return false;const j=m.job;doorOf(m);
  const q=j.door;if(!q)return false;if(!shutEdge(q.cell,q.d)){stacks.delete(q.key);j.door=null;return false}
  const mates=M.filter(x=>x.alive&&x.job.kind==='ambush'&&!x.tgt&&(doorOf(x)||0).key===q.key),n=M_max(0,mates.indexOf(m));
  const dx=DIRS[q.d][0],dz=DIRS[q.d][1],back=.3+.24*((n/3)|0),lat=((n%3)-1)*.2,gx=q.cell%N+.5+dx*(.5-back)-dz*lat,gz=((q.cell/N)|0)+.5+dz*(.5-back)+dx*lat;
  if(!j.ready){if(followPath(m,gx,gz,WALK*m.kf*SPD.ambush)||hyp(m.x-gx,m.z-gz)<.12||m.stuck>40){m.stuck=0;j.ready=true}}else faceTo(m,q.cell%N+.5+dx*.5,((q.cell/N)|0)+.5+dz*.5);
  if(!j.ready)return true;
  let st=stacks.get(q.key);if(!st||T-st.seen>1)stacks.set(q.key,st={first:T,at:-1,seen:T});st.seen=T;
  if(st.at<0&&(T-st.first>=STACK_MAX||mates.every(x=>x.job.ready)))st.at=T+STACK_HOLD;
  if(st.at>=0&&T>=st.at-1e-9){stacks.delete(q.key);if(DC[q.cell*4+q.d])openDoor(q.cell,q.d,m,true);else{burst.add(edgeKey(q.cell,q.d));ev('doorOpen',{cell:q.cell,d:q.d,who:m.id,burst:true,secret:true})}
   for(const x of mates){x.charge=T+6;x.thinkT=0;x.job.door=null}ev('burst',{cell:q.cell,d:q.d,room:j.room,monsters:mates.map(x=>x.id)})}
  return true};
 const hear=m=>{if(m.calm)return;
  if(m.beast){const s=S.find(s=>s.spawned&&s.alive&&!s.done&&s.heroes.some(h=>inside(h)&&allowed(m,h.room))); // no posts, no ambushes: it goes for a hero it may reach, else it stays home
   if(s)setJob(m,'chase',m.home,s);else if(m.job.kind==='chase'||(m.room!==m.home&&m.job.kind!=='home')){m.base=m.home;setJob(m,'home',m.home)}return}
  let eng=null,eD=1e9,alert=false;const dm=dM(m.room),dh=dM(m.home);
  for(const s of S){if(!s.spawned||!s.alive||s.done||s.focus<0)continue;const f=s.focus;
   if(dh[f]<=reachOfM(m)&&dm[f]<eD){eng=s;eD=dm[f]}if(dh[f]<=alertOf(m))alert=true}
  if(eng){const f=eng.focus;
   if(!m.smart){setJob(m,'chase',f,eng);return}
   if(dM(m.room)[f]<=1){const grp=M.filter(x=>inside(x)&&x.smart&&!x.tgt&&x.job.kind!=='ambush'&&dM(x.home)[f]<=reachOfM(x)&&dM(x.room)[f]<=1);
    const key='amb'+eng.id+'>'+f;if(grp.length>1&&!said.has(key)){said.add(key);ev('ambush',{room:f,squad:eng.id,monsters:grp.map(x=>x.id)})}
    for(const x of grp){x.charge=T+6;setJob(x,'ambush',f,eng)}if(!grp.includes(m))setJob(m,'ambush',f,eng);return}
   const key=eng.id+'>'+f;if(!said.has(key)){const pack=M.filter(x=>x.alive&&x.smart&&dM(x.home)[f]<=reachOfM(x));if(pack.length>1){said.add(key);ev('ambushGather',{room:f,squad:eng.id,phase:'converge',monsters:pack.map(x=>x.id)})}}
   setJob(m,'converge',f,eng);return}
  if(alert&&m.smart&&m.room!==m.post&&m.base!==m.post){const key='post'+m.post;if(!said.has(key)){said.add(key);ev('ambushGather',{room:m.post,phase:'post',monsters:M.filter(x=>x.alive&&x.smart&&x.post===m.post).map(x=>x.id)})}setJob(m,'post',m.post);return}
  const k=m.job.kind;
  if(k==='chase'||k==='converge'||k==='ambush'){m.calmT=M_max(m.calmT,T-.01);setJob(m,'idle',m.room)}
  if(!alert&&m.job.kind==='idle'&&(m.base!==m.home||(m.room!==m.home&&!(m.idle&&m.idle.visit)))&&T-m.calmT>HOME_S){m.base=m.home;setJob(m,'home',m.home)}};
 const between=[];for(let i=0;i<NS;i++)for(const d of[1,2]){const k=nbOf(i,d);if((EK[i*4+d]===2||EK[i*4+d]===3)&&k>=0&&roomOf[i]!==roomOf[k])between.push({e:i*4+d,a:roomOf[i],b:roomOf[k]})}
 const joined=(a,b)=>between.some(q=>((q.a===a&&q.b===b)||(q.a===b&&q.b===a))&&!DC[q.e]);
 const pickIdle=m=>{const I=m.idle,base=m.base,nb=(m.beast?[]:A.mAdj[base]||[]).filter(n=>!rooms[n].entrance&&rooms[n].open>0&&n!==base&&joined(base,n)),r=rnd();I.poi=null;I.visit=false;let g;
  if(m.room!==base){g=randomPoint(base,.25);I.visit=true} // the visit is over: back home
  else if(r<1/7&&nb.length){const n=nb[ri(nb.length)],pois=poisOf(n);I.visit=true;if(pois.length&&rnd()<.6){I.poi=pois[ri(pois.length)];g=standBy(I.poi)}else g=randomPoint(n,.25);ev('visit',{who:m.id,room:n})}
  else if(r<.6&&poisOf(base).length){const pois=poisOf(base);I.poi=pois[ri(pois.length)];g=standBy(I.poi)}
  else g=randomPoint(base,.3);
  I.gx=g.x;I.gz=g.z;I.st='go';think(m)};
 const mill=m=>{if(m.calm===2)return;const I=m.idle||(m.idle={st:'rest',t:rr(.5,2),poi:null,visit:false});
  if(I.st==='rest'){if((I.t-=DT)<=0)pickIdle(m)}
  else if(I.st==='go'){if(followPath(m,I.gx,I.gz,WALK*m.kf*SPD.idle)||(m.stuck>40)){m.stuck=0;
    if(I.poi){I.st='act';const dur=r2(rr(1.8,3.6));faceTo(m,I.poi.x,I.poi.z);setAnim(m,I.poi.anim,dur);ev(I.poi.anim,{who:m.id,dur,x:r2(I.poi.x),z:r2(I.poi.z),k:I.poi.k});I.t=dur+.4}
    else{I.st='rest';I.t=rr(1.2,4)}}}
  else if(I.st==='act'){if((I.t-=DT)<=0){I.st='rest';I.t=rr(.6,2.4)}}};

 /* ================= unit actions (one per step) ================= */
 const act=u=>{
  if(EN&&EN.held(u))return; // enemies: stunned (a swing in progress is lost)
  if(u.pb!==null&&PB&&PB.held(u))return; // perk hook B: asleep (Plush Beds nap, the Ancient Wyrm's first 30 s)
  if(u.pa!==null&&PA&&PA.held&&PA.held(u))return; // perk hook A: Late-Night Guest (a vampire will not fight near a paladin)
  if(u.swing){if((u.swing.left-=DT)<=0)release(u);return}
  if(u.thinkT>0){u.thinkT-=DT;return}
  if(u.side==='x'){if(followPath(u,u.goal.x,u.goal.z,WALK*u.gspd)||hyp(u.x-stairTop.x,u.z-stairTop.z)<.3){u.alive=false;u.visible=false;u.gone=true;u.state='gone';ev('leave',{who:u.id})}return}
  const t=u.tgt;
  if(t){if(!t.alive||!inside(t)){dropTgt(u)}
   else{const d=hyp(t.x-u.x,t.z-u.z);
    if(d<=reachTo(u,t)&&sees(u,t)){faceTo(u,t.x,t.z);u.unreach=0;if(u.cd<=1e-6)startSwing(u,t);return}
    followPath(u,t.x,t.z,WALK*u.kf*SPD.chase);
    if(!u.reach){if((u.unreach+=DT)>UNREACH_S){(u.ignore||(u.ignore={}))[t.id]=T+5;dropTgt(u)}}else u.unreach=0;
    return}}
  if(u.side==='h'){
   if(u.sq.mode==='retreat'&&(hyp(u.x-stairTop.x,u.z-stairTop.z)<.35||(hasStair&&cellOf(u.x,u.z)===ST&&stairAlong(u.x,u.z)>=2.7))){escape(u);return}
   if(u.goal&&hyp(u.goal.x-u.x,u.goal.z-u.z)>.06)followPath(u,u.goal.x,u.goal.z,WALK*u.kf*u.gspd);return}
  // minions
  const j=u.job;
  if(j.kind==='chase'||j.kind==='converge'||j.kind==='ambush'){const h=j.sq&&nearestHero(u,j.sq);if(!h){setJob(u,'idle',u.room);return}if(j.kind==='ambush'&&stackUp(u))return;followPath(u,h.x,h.z,WALK*u.kf*SPD[j.kind==='chase'?'converge':j.kind]);return}
  if(j.kind==='post'||j.kind==='home'){if(followPath(u,j.gx,j.gz,WALK*u.kf*SPD[j.kind])||u.stuck>40){u.stuck=0;u.base=j.room;setJob(u,'idle',j.room);u.idle={st:'rest',t:rr(.6,2),poi:null,visit:false}}return}
  mill(u)};
 const escape=h=>{h.out=true;h.escaped=true;h.visible=false;h.state='escaped';h.tgt=null;h.tgtId=null;stolen+=h.carry-(PB?PB.fakeOut(h):0)/* perk hook B: Fool's Gold is never stolen */;escN++;ev('escape',{who:h.id,party:h.party,squad:h.sq.id,loot:rd(h.carry)});
  const s=h.sq;if(!live(s).length)s.done=true};

 /* ================= the step ================= */
 const U=R.units,V=[];let VX=new Float64Array(64),VZ=new Float64Array(64),VR=new Float64Array(64);
 const step=()=>{
  if(R.done)return;
  T=M_round((T+DT)*1e6)/1e6;R.t=T;
  for(const u of U){u.px=u.x;u.pz=u.z;u.moved=0;if(u.cd>0)u.cd-=DT;
   if(u.animDur>0){u.animT+=DT;if(u.animT>=u.animDur&&u.alive){u.anim='idle';u.animT=0;u.animDur=0}}
   if(!u.alive&&!u.gone&&T-u.deadT>=GONE_S&&u.side!=='x')u.gone=true;
   if(u.delay>0){u.delay-=DT;if(u.delay<=0)u.visible=true}}
  // the raiders stack up on the door at the foot of the stairs and kick it in
  if(!breached&&S.some(s=>s.spawned)&&(hasStair?T>=BREACH_MAX||H.some(h=>h.alive&&h.visible&&h.sq.spawned&&stairAlong(h.x,h.z)<=.5):T>=BREACH_T)){breached=true;ev('breach',{room:ent,squads:S.filter(s=>s.spawned).map(s=>s.id)})}
  // lairs respawn minions while they stand
  for(const lr of lairs){if(!lr.alive)continue;let dead=null;for(const m of lr.mins)if(!m.alive&&(m.pb===null||!m.pb.sit)/* perk hook B: a sitting troll is not dead */&&!(m.mech!==null&&m.mech.once)/* enemies: a staked vampire, a finished Lich */){dead=m;break}
   if(dead){if((lr.timer+=DT)>=lr.every-1e-9){const m=dead;m.alive=true;m.gone=false;m.visible=true;m.hp=m.max;m.x=m.px=m.homePt.x;m.z=m.pz=m.homePt.z;m.room=m.home;m.base=m.home;m.tgt=null;m.tgtId=null;m.swing=null;m.thinkT=0;m.path=null;
     m.job={kind:'idle',room:m.home};m.idle={st:'rest',t:rr(.3,1),poi:null,visit:false};setAnim(m,'idle');lr.timer=0;if(EN)EN.respawn(m);ev('respawn',{who:m.id,lair:lr.id,room:m.home,hp:m.hp,x:r2(m.x),z:r2(m.z)})}}else lr.timer=0}
  // the Bone Chalice: the fallen get up again on your side, where they fell
  for(let i=graves.length-1;i>=0;i--){const g=graves[i];if(T<g.at-1e-9)continue;graves.splice(i,1);
   const m=mkMinion({id:'m'+M.length,lair:-1,k:'skeleton',name:rising?'Risen Hero':'Pact Skeleton',icon:'💀',atk:buffed(rising?4:2)/* Grave Pact: half the Bone Chalice's */,guard:2,smart:false,risen:true,hero:g.hero},g.room);m.hp=m.max=buffed((rising?16:8)*MINION_HP);perkMinion(m,0,1,[],banner);
   m.x=m.px=g.x;m.z=m.pz=g.z;m.homePt={x:g.x,z:g.z};m.idle={st:'rest',t:rr(.5,1.5),poi:null,visit:false};M.push(m);U.push(m);ev('rise',{who:m.id,hero:g.hero,room:g.room,hp:m.hp,x:r2(g.x),z:r2(g.z),pact:!rising})}
  // poison, healing, regeneration (all once a second)
  for(const h of H){if(!h.alive||h.out)continue;
   if(h.poisonLeft>0&&(h.poisonT-=DT)<=0){h.poisonT+=1;h.poisonLeft--;h.hp-=POISON_DMG;h.poisoned=h.poisonLeft>0;ev('poison',{who:h.id,room:h.room,dmg:POISON_DMG,hp:M_max(0,rd(h.hp)),left:h.poisonLeft});if(h.hp<=0){killHero(h,'poison');continue}}
   if(h.tgt&&h.c.fight<1&&h.c.lootSpeed>0&&h.room>=0&&loot[h.room]>1e-6&&(h.fireLootT-=DT)<=0){const at=(srcC2[h.room]||(srcC2[h.room]=lootSources(h.room))).find(s=>{const p=spotOf(h,s,h.room);return hyp(h.x-p.x,h.z-p.z)<=LOOT_R+.2});
    if(at){h.fireLootT+=1;take(h,h.room,M_min(loot[h.room],h.c.lootSpeed*LOOT_RATE*h.lootM*(h.hab&&h.hab.fingers?1:.5)),true,at)}} // thieves steal mid-fight, if they are beside something, at half speed (Light Fingers: full)
   if(h.hab&&h.hab.wind&&!h.windUsed&&h.hp<h.max*.3){h.windUsed=true;const g=r1(M_min(h.max*.4*(PB?PB.heal():1)/* perk hook B: Endless Night */,h.max-h.hp));h.hp+=g;ev('ability',{who:h.id,ab:'wind',name:'Second Wind',amount:g,hp:rd(h.hp)})} // ---- heroes: levels ----
   if(EN&&h.c.heal){EN.cure(h);if(EN.stoned(h))continue}
   if(h.c.heal&&(h.healT-=DT)<=0){h.healT+=1;if(h.room>=0&&(M.some(m=>inside(m)&&m.room===h.room)||H.some(x=>x.tgt&&x.room===h.room&&inside(x)))){let w=null;
     for(const x of H)if(inside(x)&&x.room===h.room&&x.hp<x.max&&(!w||x.hp/x.max<w.hp/w.max))w=x;
     if(w){const g=M_min(h.c.heal*h.healM,w.max-w.hp);w.hp+=g;ev('heal',{who:h.id,target:w.id,room:h.room,amount:r1(g),hp:rd(w.hp)})}}}}
  for(const m of M){if(!m.alive)continue;if((m.regT-=DT)<=0){m.regT+=1;const rg=regenAt(m.room);if(rg&&m.hp<m.max&&(m.tgt||T-m.lastByT<2))m.hp=M_min(m.max,m.hp+rg)}}
  if(shutDoors.length)watchDoors();
  // perception (each unit looks around 4 times a second)
  for(const u of U){if(u.side==='x'||!inside(u))continue;if((u.lookT-=DT)<=0){u.lookT+=LOOK;look(u);if(u.side==='m'&&!u.tgt)hear(u)}}
  // squads decide what their heroes are doing
  for(let i=0;i<S.length;i++)squadStep(S[i]);
  if(EN)EN.step(); // enemies: statuses (burn, knockback...), abilities (rock, web, gaze, summon, charge), Closing Walls
  if(PA)PA.step(); // perk hook A: timed / area cards (after the statuses set u.sk, before everyone acts)
  if(PB)PB.step(); // perk hook B: rooms entered, moss, living stones, wyrm, stubborn trolls, the Fallen Champion, the kraken
  if(PC)PC.step(); // perk hook C: Hush Ward / Snuffed Candles room flags, raised skeletons, troll blood, ghost drain, rewound boulders
  // everyone acts
  for(const u of U){if(!u.alive||!u.visible||u.out)continue;if(u.side==='h'&&!u.sq.spawned)continue;act(u)}
  // bodies do not overlap: a gentle push apart (wall-checked), not on the stairs
  if(VX.length<U.length){VX=new Float64Array(U.length*2);VZ=new Float64Array(U.length*2);VR=new Float64Array(U.length*2)}
  let nv=0;for(const u of U)if(inside(u)&&u.side!=='x'){V[nv]=u;VX[nv]=u.x;VZ[nv]=u.z;VR[nv]=u.r;nv++}
  for(let i=0;i<nv;i++)for(let j=i+1;j<nv;j++){const mm=(VR[i]+VR[j])*.85;let dx=VX[j]-VX[i];if(dx>=mm||-dx>=mm)continue;let dz=VZ[j]-VZ[i];if(dz>=mm||-dz>=mm)continue;
   const a=V[i],b=V[j];dx=b.x-a.x;dz=b.z-a.z;const d=hyp(dx,dz);
   if(d>=mm)continue;const ux=d>1e-6?dx/d:1,uz=d>1e-6?dz/d:0,k=M_min(.02,(mm-d)*.25),wi=a.swing?0:1,wj=b.swing?0:1;
   if(wi)moveTo(a,a.x-ux*k,a.z-uz*k);if(wj)moveTo(b,b.x+ux*k,b.z+uz*k)}
  if(PB)PB.pin(); // perk hook B: webbed heroes stay in their room
  for(const u of U){if(!u.alive){if(u.hp!==0)u.hp=0;continue}const c=u.cc=cellOf(u.x,u.z);u.room=roomIn(c)}
  stepProjectiles();stepSlits();stepRunners();
  for(const u of U){if(!u.alive)continue;
   if(u.moved>DT*.05){if(u.anim==='idle'||u.anim==='walk'||u.anim==='think'&&u.thinkT<=0){u.anim='walk';u.animDur=0}}else if(u.anim==='walk')u.anim='idle';
   if(u.side==='h'){if(u.visible&&!u.out)trapCheck(u);if(u.alive&&!u.out)u.state=!u.sq.spawned?'wait':u.tgt?'fighting':u.sq.mode==='retreat'?'retreat':'inside'}
   else if(u.side==='m')u.state=u.tgt?'fighting':u.job.kind}
  for(const h of H)if(!h.alive)h.state='dead';else if(h.out)h.state='escaped';
  for(let i=0;i<R.lairs.length;i++){const a=R.lairs[i],b=lairs[i];a.hp=M_max(0,rd(b.hp));a.alive=b.alive}
  if(S.every(s=>!s.alive||s.done)||T>=RAID_CAP-1e-9)finish()};
 const finish=()=>{
  for(const q of runners)if(q.kind==='boulder')boulderDone(q);runners.length=0;
  for(const h of H)if(h.alive&&!h.out){stolen+=h.carry-(PB?PB.fakeOut(h):0)/* perk hook B */;h.out=true;ev('timeout',{who:h.id,loot:rd(h.carry)})}
  const frac=lootTotal?stolen/lootTotal:0,maxLoss=L.maxLoss!==undefined?L.maxLoss:.5,allDead=H.every(h=>!h.alive);
  const win=allDead||(lootTotal>0&&frac<maxLoss-.002); // an empty dungeon has nothing to guard: invaders simply walk off
  R.summary={win,lootTotal,lootStolen:rd(stolen),lootFrac:M_round(frac*1000)/1000,maxLoss,heroesTotal:H.length,heroesDead:deadN,heroesEscaped:escN,lairsDestroyed:lairsKilled,ticks:rd(T),seconds:r2(T)};
  /* ---- heroes: levels ---- survivors (escaped or still inside at the cap) of named waves come back next round with their party's knowledge (cells) */
  const kArr=pi=>{const k=KN[pi];return{rooms:[...k.rooms],traps:[...k.traps],loot:[...k.loot]}};
  R.vets=H.filter(h=>h.alive&&h.abl&&h.sq.spawned).map(h=>({name:h.name,g:h.g,cls:h.cls,lvl:h.lvl,vet:h.vet,ab:h.abl.slice(),know:kArr(h.party)}));
  R._frac=frac;ev('end',R.summary);R.done=true};
 R.step=step;
 R.advance=dt=>{R._acc+=dt;let n=0;while(R._acc>=DT-1e-9&&n<MAX_STEPS&&!R.done){step();R._acc-=DT;n++}if(n>=MAX_STEPS)R._acc=M_min(R._acc,DT);return n};
 R.drain=()=>{const out=R.events.slice(R._drained);R._drained=R.events.length;return out};
 R.unit=id=>U.find(u=>u.id===id)||null;
 R.geo={cellOf,roomAt,sees,clear:(p,q,mode)=>clear(p.x,p.z,q.x,q.z,mode==='m'?1:mode==='s'?2:0),onStair,ST,NW,stairTop,stairFoot,spawn:sp}; // read-only helpers (mode 'h' | 'm' | 's')
 R.loot=rid=>loot[rid]||0;
/* gold the raiders hold right now: already carried out + in the bags of heroes still inside (Fool's Gold never counts) */
R.captured=()=>H.reduce((t,h)=>h.alive&&!h.out?t+M_max(0,h.carry-(h.pb?h.pb.fake:0)):t,stolen);
 R.result=()=>{const s=R.summary;return{win:s.win,summary:s,lootTotal,lootStolen:s.lootStolen,lootFrac:R._frac,heroesDead:deadN,heroesEscaped:escN,lairsDestroyed:lairsKilled,
  hpLeft:rd(H.reduce((a,h)=>a+(h.alive?h.hp:0),0)),init:R.init,log:R.events,events:R.events,seed,seconds:s.seconds,vets:R.vets||[],lost,fee:PB?PB.fee():0/* perk hook B: Demon Pact eats saved loot */}};
 if(ent<0||!H.length)finish();
 return R}

function run(opts){const R=create(opts);for(let g=0;!R.done&&g<RAID_CAP/DT+10;g++)R.step();return R.result()}
return{create,run,DT,RAID_CAP,WALK,BREACH_T,SPD,AK,HL,PSPEED};
})();
if(typeof module!=='undefined')module.exports={Raid};
