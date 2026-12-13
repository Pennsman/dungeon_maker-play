'use strict';
/* Creature actors: chunky low-poly minions and heroes built from three.js primitives, with procedural animation.
   Actors.create(kind) -> actor. Minions: skeleton goblin ogre troll dragon (+ the enemies.js kinds: imp rat bat wolf spider mimic cube ghost minotaur medusa vampire). Heroes: knight mage archer (+ createHero(cls) for the 16 campaign classes).
   Board units (1 = one grid cell, grid x -> X, grid y -> Z), y up. A model faces +z at yaw 0; actor.group stands on the floor (y=FY).
   actor: place(x,z,yaw) face(x,z) walkPath(pts,{speed,delay,trim,hidden})->Promise attack(target)->ms until impact
          hit(fxKind) die() setState('idle'|'walk'|'attack'|'hit'|'death') update(dt,t) dispose()
   Effects (projectiles, bursts) are actor-like {group,update,done,dispose}; actors spawn them through actor.host (set by R3.addActor/setActors). */
const Actors=(function(){
const T=THREE,FY=.07,PI=Math.PI,SPEED_K=.5; // every unit walks at half its old pace (stride animation slows with it)
const col=h=>new T.Color(h).convertSRGBToLinear();
const GB=new T.BoxGeometry(1,1,1),GC6=new T.CylinderGeometry(1,1,1,6),GC8=new T.CylinderGeometry(1,1,1,8),GTap=new T.CylinderGeometry(.62,1,1,6),GTapUp=new T.CylinderGeometry(1,.55,1,6),
 GCn4=new T.ConeGeometry(1,1,4),GCn6=new T.ConeGeometry(1,1,6),GIco=new T.IcosahedronGeometry(1,0),GOct=new T.OctahedronGeometry(1,0),GSph=new T.SphereGeometry(1,8,6),GTor=new T.TorusGeometry(1,.09,4,10,PI);
const cl=x=>x<0?0:x>1?1:x,ease=x=>{x=cl(x);return x*x*(3-2*x)},mix=(a,b,f)=>a+(b-a)*f;
let glowTex=null;
function glowMap(){if(glowTex)return glowTex;const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
 g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.3,'rgba(255,255,255,.45)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return glowTex=new T.CanvasTexture(c)}

/* ---------- per-actor materials (cloned per actor so hit flashes and death fades stay local) ---------- */
function M(a,hex,o){const k=hex+(o?JSON.stringify(o):'');if(a.mc[k])return a.mc[k];
 const m=new T.MeshStandardMaterial(Object.assign({color:col(hex),roughness:.82,metalness:0,flatShading:true},o||{}));m.userData.e0=m.emissive.clone();m.userData.ei=m.emissiveIntensity;a.mats.push(m);a.std.push(m);return a.mc[k]=m}
function E(a,hex,i){return M(a,hex,{emissive:col(hex),emissiveIntensity:i,roughness:.5})}
function H(a,hex){const k='h'+hex;if(a.mc[k])return a.mc[k];const m=new T.MeshBasicMaterial({color:col(hex),toneMapped:false});a.mats.push(m);return a.mc[k]=m}
function glow(a,hex,size,op){const m=new T.SpriteMaterial({map:glowMap(),color:new T.Color(hex),blending:T.AdditiveBlending,transparent:true,depthWrite:false,opacity:op,toneMapped:false});m.userData.op=op;a.mats.push(m);const s=new T.Sprite(m);s.scale.set(size,size,1);return s}
function add(par,geo,m,sx,sy,sz,x,y,z,rx,ry,rz){const o=new T.Mesh(geo,m);o.scale.set(sx,sy,sz);o.position.set(x,y,z);if(rx||ry||rz)o.rotation.set(rx||0,ry||0,rz||0);o.castShadow=true;o.receiveShadow=true;par.add(o);return o}
function grp(par,x,y,z){const g=new T.Group();g.position.set(x||0,y||0,z||0);par.add(g);return g}
function bone(par,m,p0,p1,th){const d=new T.Vector3(p1[0]-p0[0],p1[1]-p0[1],p1[2]-p0[2]),L=d.length();const o=add(par,GB,m,L,th,th,(p0[0]+p1[0])/2,(p0[1]+p1[1])/2,(p0[2]+p1[2])/2);o.quaternion.setFromUnitVectors(new T.Vector3(1,0,0),d.normalize());return o}
/* merge the static meshes of every part group per material: a creature ends up with ~10-20 draw calls */
function mergeParts(root){
 const groups=[];root.traverse(o=>{if(!o.isMesh&&!o.isSprite)groups.push(o)});
 for(const g of groups){const buckets=new Map();
  for(const o of g.children){if(!o.isMesh||o.userData.keep)continue;const k=o.material.uuid+(o.castShadow?1:0);let b=buckets.get(k);if(!b)buckets.set(k,b=[]);b.push(o)}
  for(const list of buckets.values()){if(list.length<2)continue;
   const gs=list.map(o=>{o.updateMatrix();const ge=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();ge.applyMatrix4(o.matrix);return ge});
   let n=0;gs.forEach(ge=>n+=ge.attributes.position.count);const P=new Float32Array(n*3),N=new Float32Array(n*3);let off=0;
   for(const ge of gs){P.set(ge.attributes.position.array,off*3);N.set(ge.attributes.normal.array,off*3);off+=ge.attributes.position.count;ge.dispose()}
   const mg=new T.BufferGeometry();mg.setAttribute('position',new T.BufferAttribute(P,3));mg.setAttribute('normal',new T.BufferAttribute(N,3));
   mg.computeBoundingBox();const c=new T.Vector3();mg.boundingBox.getCenter(c);mg.translate(-c.x,-c.y,-c.z);mg.computeBoundingSphere();mg.userData.own=true;
   const m=new T.Mesh(mg,list[0].material);m.position.copy(c);m.castShadow=list[0].castShadow;m.receiveShadow=true;g.add(m);list.forEach(o=>g.remove(o))}}
}

/* ---------- humanoid rig: body(bob) > hips > legs, torso > head, arms. Arms/legs hang along -y from their joint ---------- */
function rigH(a,o){const p=a.p;p.body=grp(a.group);p.hips=grp(p.body,0,o.hipY,0);
 p.legL=grp(p.hips,o.hipX,0,0);p.legR=grp(p.hips,-o.hipX,0,0);p.torso=grp(p.hips);
 p.head=grp(p.torso,0,o.headY,o.headZ||0);p.armL=grp(p.torso,o.shX,o.shY,o.shZ||0);p.armR=grp(p.torso,-o.shX,o.shY,o.shZ||0);return p}

function bKnight(a){
 const p=rigH(a,{hipY:.17,hipX:.042,headY:.2,shY:.165,shX:.097});
 const steel=M(a,'#a7b0c6',{metalness:.55,roughness:.4}),dsteel=M(a,'#6a7288',{metalness:.5,roughness:.45}),blue=M(a,'#2f62c8'),gold=M(a,'#e0b040',{metalness:.5,roughness:.4}),leather=M(a,'#4a2e1e'),dark=M(a,'#14101a'),red=M(a,'#d8343c');
 for(const L of[p.legL,p.legR]){add(L,GB,dsteel,.056,.1,.066,0,-.05,0);add(L,GB,steel,.062,.07,.072,0,-.12,.004);add(L,GB,leather,.066,.035,.092,0,-.155,.014)}
 add(p.torso,GB,blue,.145,.06,.105,0,.02,0);add(p.torso,GB,steel,.15,.12,.1,0,.1,0);add(p.torso,GB,blue,.085,.15,.014,0,.065,.053);add(p.torso,GB,leather,.156,.022,.108,0,.035,0);
 add(p.torso,GB,gold,.03,.026,.012,0,.035,.056);add(p.torso,GOct,gold,.022,.028,.01,0,.105,.062);add(p.torso,GC6,dsteel,.035,.03,.035,0,.17,0);
 add(p.head,GC8,steel,.062,.085,.062,0,.045,0);add(p.head,GSph,steel,.063,.042,.063,0,.087,0);add(p.head,GB,dark,.092,.013,.012,0,.052,.06);add(p.head,GB,dark,.012,.04,.012,0,.03,.061);
 add(p.head,GB,gold,.012,.03,.13,0,.115,0);add(p.head,GCn6,red,.024,.1,.024,0,.15,-.03,-.6);
 for(const[A,s]of[[p.armL,1],[p.armR,-1]]){add(A,GIco,steel,.048,.034,.05,s*.008,.01,0);add(A,GB,dsteel,.044,.09,.05,0,-.045,0);add(A,GB,steel,.05,.06,.056,0,-.1,0);add(A,GB,dsteel,.05,.035,.056,0,-.14,0)}
 const sw=grp(p.armR,0,-.15,.01);sw.rotation.x=-.25;add(sw,GB,leather,.016,.016,.05,0,0,0);add(sw,GB,gold,.08,.015,.016,0,0,.028);add(sw,GB,M(a,'#e2e6f0',{metalness:.7,roughness:.3}),.02,.008,.21,0,0,.14);add(sw,GCn4,M(a,'#e2e6f0',{metalness:.7,roughness:.3}),.014,.035,.006,0,0,.262,PI/2);add(sw,GIco,gold,.014,.014,.014,0,0,-.03);
 const sh=grp(p.armL,.035,-.1,.03);add(sh,GB,gold,.13,.16,.018,0,0,.0);add(sh,GB,blue,.11,.14,.022,0,0,.004);add(sh,GCn4,blue,.06,.05,.012,0,-.09,.004,PI,PI/4);add(sh,GOct,gold,.03,.04,.012,0,.01,.02);
}
function bMage(a){
 const p=rigH(a,{hipY:.16,hipX:.035,headY:.16,shY:.135,shX:.08});
 const robe=M(a,'#3050c0'),robeD=M(a,'#22388e'),gold=M(a,'#e0b040',{metalness:.4,roughness:.45}),skin=M(a,'#eab894'),beard=M(a,'#ece8f2'),dark=M(a,'#1a1220'),wood=M(a,'#6b4428');
 for(const L of[p.legL,p.legR]){add(L,GB,robeD,.04,.1,.04,0,-.08,0);add(L,GB,dark,.05,.035,.075,0,-.145,.015)}
 add(p.hips,GTap,robe,.095,.17,.085,0,-.065,0);add(p.hips,GC8,gold,.098,.014,.088,0,-.142,0);
 add(p.torso,GB,robe,.12,.13,.085,0,.07,0);add(p.torso,GB,gold,.125,.02,.09,0,.025,0);add(p.torso,GB,gold,.025,.11,.01,0,.08,.044);
 add(p.head,GIco,skin,.05,.052,.05,0,.04,0);add(p.head,GB,skin,.016,.026,.02,0,.04,.052);add(p.head,GB,dark,.012,.012,.008,.02,.055,.046);add(p.head,GB,dark,.012,.012,.008,-.02,.055,.046);
 add(p.head,GCn6,beard,.046,.11,.035,0,-.02,.03,PI);add(p.head,GB,beard,.06,.014,.02,0,.025,.05);
 add(p.head,GC8,robeD,.088,.012,.088,0,.088,-.008);add(p.head,GC8,gold,.064,.016,.064,0,.1,-.008);add(p.head,GCn6,robe,.064,.13,.064,0,.16,-.008);add(p.head,GCn6,robe,.03,.08,.03,0,.245,-.033,-.8);add(p.head,GOct,gold,.016,.022,.008,0,.13,.05);
 for(const A of[p.armL,p.armR]){add(A,GTap,robe,.035,.11,.035,0,-.055,0);add(A,GIco,skin,.021,.021,.021,0,-.12,0)}
 const st=grp(p.armR,0,-.12,.0);p.staff=st;add(st,GC6,wood,.011,.44,.011,0,.06,0);for(let i=0;i<3;i++){const an=i*2.1;add(st,GCn4,wood,.008,.05,.008,Math.cos(an)*.018,.29,Math.sin(an)*.018,Math.sin(an)*.4,0,-Math.cos(an)*.4)}
 const orb=add(st,GSph,E(a,'#6fd8ff',2.2),.034,.034,.034,0,.31,0);orb.userData.keep=true;orb.castShadow=false;p.orb=orb;const gl=glow(a,'#6fd8ff',.28,.6);gl.position.set(0,.31,0);st.add(gl);p.orbGlow=gl;
}
function bArcher(a){
 const p=rigH(a,{hipY:.16,hipX:.04,headY:.18,shY:.15,shX:.085});
 const green=M(a,'#3f8a3a'),greenD=M(a,'#2b5a2a'),brown=M(a,'#5a3e2a'),boot=M(a,'#3a271a'),skin=M(a,'#e3b08e'),dark=M(a,'#120c14'),wood=M(a,'#8a5a30'),white=M(a,'#eeeae0');
 for(const L of[p.legL,p.legR]){add(L,GB,brown,.05,.1,.055,0,-.05,0);add(L,GB,boot,.058,.07,.07,0,-.13,.006);add(L,GB,boot,.064,.02,.074,0,-.095,.006)}
 add(p.torso,GB,green,.13,.12,.09,0,.08,0);add(p.torso,GB,greenD,.135,.05,.095,0,.015,0);add(p.torso,GB,brown,.138,.02,.098,0,.04,0);add(p.torso,GB,brown,.02,.14,.098,.02,.08,0,0,0,.6);
 add(p.torso,GB,greenD,.14,.2,.014,0,.065,-.055);
 add(p.torso,GC6,wood,.024,.15,.024,.035,.11,-.07,0,0,.35);for(let i=0;i<3;i++)add(p.torso,GB,i===1?M(a,'#d8343c'):white,.012,.03,.004,.06+i*.008-.008,.19-i*.004,-.07,0,0,.35);
 add(p.head,GIco,skin,.048,.05,.048,0,.04,.008);add(p.head,GB,dark,.012,.01,.008,.019,.048,.053);add(p.head,GB,dark,.012,.01,.008,-.019,.048,.053);
 add(p.head,GIco,greenD,.062,.062,.06,0,.052,-.012);add(p.head,GCn4,greenD,.04,.08,.04,0,.11,-.045,-.6);add(p.head,GB,greenD,.1,.03,.05,0,.02,-.02);
 for(const A of[p.armL,p.armR]){add(A,GB,green,.04,.08,.045,0,-.04,0);add(A,GB,brown,.044,.05,.048,0,-.1,0);add(A,GIco,skin,.02,.02,.02,0,-.135,0)}
 const bow=grp(p.armL,0,-.14,0);p.bow=bow;const arc=add(bow,GTor,wood,.16,.16,.16,0,-.02,0,0,PI/2,PI);arc.scale.set(.16,.16,.16);add(bow,GB,white,.003,.003,.32,0,0,0);
}
function bSkeleton(a){
 const p=rigH(a,{hipY:.18,hipX:.04,headY:.215,shY:.17,shX:.085});
 const bn=M(a,'#e6dcc2'),bd=M(a,'#c8b994'),dark=M(a,'#120a10'),eye=E(a,'#7dff9a',3),rust=M(a,'#9a7050',{metalness:.4,roughness:.6}),rag=M(a,'#4a3a5a');
 for(const L of[p.legL,p.legR]){add(L,GC6,bn,.014,.09,.014,0,-.045,0);add(L,GIco,bd,.02,.02,.02,0,-.09,0);add(L,GC6,bn,.012,.075,.012,0,-.13,0);add(L,GB,bd,.035,.018,.062,0,-.171,.016)}
 add(p.hips,GB,bd,.1,.04,.05,0,0,0);add(p.hips,GB,rag,.08,.06,.012,0,-.02,.03);
 add(p.torso,GC6,bd,.014,.18,.014,0,.09,-.02);for(let i=0;i<4;i++)add(p.torso,GB,bn,.09+i*.012,.016,.07,0,.08+i*.028,0);add(p.torso,GB,bd,.016,.1,.01,0,.11,.036);add(p.torso,GB,bn,.17,.02,.03,0,.17,-.005);
 add(p.head,GIco,bn,.06,.062,.065,0,.05,0);add(p.head,GB,dark,.022,.022,.012,.023,.055,.058);add(p.head,GB,dark,.022,.022,.012,-.023,.055,.058);add(p.head,GB,dark,.012,.016,.01,0,.03,.063);
 const e1=add(p.head,GB,eye,.009,.009,.006,.023,.055,.064);const e2=add(p.head,GB,eye,.009,.009,.006,-.023,.055,.064);e1.castShadow=e2.castShadow=false;
 const jaw=grp(p.head,0,.012,.0);p.jaw=jaw;add(jaw,GB,bd,.07,.022,.065,0,-.012,.02);add(jaw,GB,bn,.05,.01,.01,0,.002,.05);
 for(const A of[p.armL,p.armR]){add(A,GIco,bd,.018,.018,.018,0,0,0);add(A,GC6,bn,.011,.08,.011,0,-.04,0);add(A,GIco,bd,.015,.015,.015,0,-.085,0);add(A,GC6,bn,.01,.07,.01,0,-.12,0);add(A,GB,bd,.025,.025,.022,0,-.16,0)}
 const sw=grp(p.armR,0,-.16,.01);sw.rotation.x=-.25;add(sw,GB,M(a,'#3a2418'),.016,.016,.045,0,0,0);add(sw,GB,rust,.07,.014,.016,0,0,.025);add(sw,GB,rust,.022,.008,.17,0,0,.115);add(sw,GB,dark,.01,.009,.02,.008,0,.13);
}
function bGoblin(a){
 const p=rigH(a,{hipY:.1,hipX:.035,headY:.13,shY:.11,shX:.07});
 const sk=M(a,'#6fae4a'),skd=M(a,'#4f8a36'),rag=M(a,'#7a4a2a'),dark=M(a,'#140c10'),eye=E(a,'#ffd23a',1.6),steel=M(a,'#c8ccd8',{metalness:.6,roughness:.35}),gold=E(a,'#ffc23a',.5),wh=M(a,'#f2ecd8');
 for(const L of[p.legL,p.legR]){add(L,GB,sk,.035,.07,.04,0,-.04,0);add(L,GB,skd,.045,.025,.072,0,-.087,.016)}
 add(p.torso,GIco,sk,.068,.062,.058,0,.06,0);add(p.torso,GB,rag,.1,.05,.08,0,.005,0);add(p.torso,GB,rag,.02,.12,.075,.02,.07,0,0,0,.7);
 add(p.head,GIco,sk,.078,.068,.075,0,.06,0);
 for(const s of[1,-1]){add(p.head,GCn4,sk,.028,.13,.016,s*.1,.075,-.01,0,0,-s*PI/2+s*.25);add(p.head,GB,eye,.024,.02,.01,s*.03,.075,.07);add(p.head,GB,dark,.008,.012,.006,s*.03,.075,.076)}
 add(p.head,GCn4,skd,.02,.07,.02,0,.05,.09,PI/2);add(p.head,GB,dark,.05,.01,.01,0,.025,.07);add(p.head,GCn4,wh,.006,.014,.006,.014,.032,.074);
 for(const A of[p.armL,p.armR]){add(A,GB,sk,.03,.09,.032,0,-.045,0);add(A,GIco,skd,.02,.02,.02,0,-.095,0)}
 const dg=grp(p.armR,0,-.1,.01);dg.rotation.x=-.4;add(dg,GB,rag,.012,.012,.03,0,0,0);add(dg,GB,steel,.014,.005,.08,0,0,.055);
 const coin=add(p.armL,GC8,gold,.024,.007,.024,0,-.115,.012,PI/2);coin.userData.keep=true;p.coin=coin;
}
function bOgre(a){
 const p=rigH(a,{hipY:.27,hipX:.085,headY:.37,shY:.3,shX:.19,headZ:.03});
 const sk=M(a,'#c48a5c'),skd=M(a,'#9a6440'),cloth=M(a,'#5a3a24'),belt=M(a,'#3a2418'),dark=M(a,'#140c10'),wh=M(a,'#efe6cc'),wood=M(a,'#6b4428'),iron=M(a,'#5a5662',{metalness:.5,roughness:.5});
 for(const L of[p.legL,p.legR]){add(L,GB,sk,.11,.14,.12,0,-.07,0);add(L,GB,skd,.1,.1,.105,0,-.18,.005);add(L,GB,skd,.12,.05,.15,0,-.245,.025)}
 add(p.torso,GIco,sk,.2,.19,.18,0,.14,.02);add(p.torso,GIco,sk,.19,.14,.14,0,.28,-.01);add(p.torso,GB,dark,.02,.02,.01,0,.13,.195);
 add(p.torso,GB,cloth,.22,.1,.2,0,.01,0);add(p.torso,GC8,belt,.2,.04,.18,0,.06,.0);add(p.torso,GIco,wh,.03,.03,.02,0,.06,.18);
 add(p.head,GIco,sk,.085,.08,.085,0,.06,0);add(p.head,GB,skd,.15,.03,.06,0,.09,.045);add(p.head,GB,dark,.02,.014,.01,.03,.075,.075);add(p.head,GB,dark,.02,.014,.01,-.03,.075,.075);
 add(p.head,GIco,skd,.026,.022,.026,0,.055,.085);add(p.head,GCn4,wh,.011,.04,.011,.035,.03,.07);add(p.head,GCn4,wh,.011,.04,.011,-.035,.03,.07);
 for(const s of[1,-1])add(p.head,GB,sk,.03,.04,.02,s*.085,.07,0);add(p.head,GCn6,cloth,.02,.05,.02,0,.14,0);
 for(const A of[p.armL,p.armR]){add(A,GIco,sk,.07,.07,.07,0,0,0);add(A,GB,sk,.09,.14,.09,0,-.08,0);add(A,GB,skd,.1,.13,.1,0,-.2,0);add(A,GIco,sk,.06,.055,.06,0,-.29,0)}
 const cb=grp(p.armR,0,-.3,.02);cb.rotation.x=1.17;add(cb,GTapUp,wood,.055,.3,.055,0,.14,0);for(let i=0;i<4;i++){const an=i*PI/2;add(cb,GCn4,iron,.014,.04,.014,Math.cos(an)*.05,.24,Math.sin(an)*.05,Math.sin(an)*PI/2,0,-Math.cos(an)*PI/2)}
}
function bTroll(a){
 const p=rigH(a,{hipY:.25,hipX:.09,headY:.3,shY:.3,shX:.17,headZ:.07});
 const sk=M(a,'#6f8f7c'),skd=M(a,'#4e6a5a'),belly=M(a,'#8aa890'),moss=M(a,'#3e5a2a'),cloth=M(a,'#4a3a2a'),wh=M(a,'#efe6cc'),eye=E(a,'#ffb030',1.8),dark=M(a,'#140c10');
 for(const L of[p.legL,p.legR]){add(L,GB,sk,.1,.13,.11,0,-.06,0);add(L,GB,skd,.09,.1,.1,0,-.165,.01);add(L,GB,skd,.13,.05,.16,0,-.225,.035)}
 add(p.torso,GIco,sk,.2,.17,.2,0,.22,-.03);add(p.torso,GIco,belly,.15,.14,.13,0,.09,.04);add(p.torso,GB,moss,.12,.05,.1,.04,.35,-.08,.3,.2);add(p.torso,GB,moss,.08,.04,.08,-.07,.31,-.13,.4);
 add(p.torso,GB,cloth,.2,.08,.18,0,.0,.0);
 add(p.head,GIco,sk,.1,.085,.11,0,.02,0);add(p.head,GIco,belly,.036,.034,.06,0,.0,.11);add(p.head,GB,skd,.17,.03,.05,0,.05,.07);
 for(const s of[1,-1]){add(p.head,GB,eye,.02,.014,.01,s*.04,.032,.098);add(p.head,GCn4,wh,.012,.045,.012,s*.05,-.035,.085);add(p.head,GCn4,sk,.025,.11,.015,s*.12,.03,-.01,0,0,-s*(PI/2-.3))}
 add(p.head,GB,dark,.08,.01,.01,0,-.045,.095);add(p.head,GCn6,moss,.035,.07,.035,0,.1,-.02,-.3);
 for(const A of[p.armL,p.armR]){add(A,GIco,sk,.07,.07,.07,0,0,0);add(A,GB,sk,.08,.18,.08,0,-.1,0);add(A,GB,skd,.09,.17,.09,0,-.26,0);add(A,GIco,sk,.065,.052,.072,0,-.37,.01);
  for(let i=0;i<3;i++)add(A,GCn4,wh,.01,.04,.01,(i-1)*.03,-.41,.05,PI*.8)}
}
/* dragon: torso with 4 legs, 2-segment neck, head + jaw, segmented tail, bone-and-membrane wings */
function bDragon(a){
 const p=a.p;p.body=grp(a.group);const tor=p.torso=grp(p.body,0,.38,0);
 const red=M(a,'#b8322a'),redD=M(a,'#7a1e1e'),bel=M(a,'#e3a84a'),belD=M(a,'#b8782e'),horn=M(a,'#efe0c0'),wh=M(a,'#f6f0e0'),eye=E(a,'#ffd23a',2.2),dark=M(a,'#140808');
 const wb=M(a,'#6a1a1e',{side:T.DoubleSide}),wm=M(a,'#a32c36',{side:T.DoubleSide,roughness:.92});
 add(tor,GIco,red,.25,.205,.37,0,0,0);add(tor,GIco,red,.21,.2,.2,0,.04,.2);add(tor,GIco,red,.2,.18,.2,0,0,-.24);
 add(tor,GB,bel,.2,.06,.46,0,-.17,.03);for(let i=0;i<4;i++)add(tor,GB,belD,.205,.062,.014,0,-.17,-.15+i*.11);
 for(let i=0;i<6;i++)add(tor,GCn4,horn,.03,.08,.03,0,.2-Math.abs(i-2)*.012,.28-i*.11,-.4);
 const legs=[];for(const[x,z]of[[.15,.22],[-.15,.22],[.16,-.24],[-.16,-.24]]){const L=grp(tor,x,-.08,z);legs.push(L);
  add(L,GIco,red,.09,.12,.1,0,-.04,0);add(L,GB,redD,.08,.16,.09,0,-.17,.02);add(L,GB,redD,.12,.05,.15,0,-.275,.05);for(let i=0;i<3;i++)add(L,GCn4,horn,.012,.04,.012,(i-1)*.035,-.285,.14,PI/2)}
 p.legs=legs;
 const n0=p.neck0=grp(tor,0,.1,.3);add(n0,GB,red,.14,.14,.2,0,0,.08);add(n0,GB,bel,.08,.03,.18,0,-.07,.08);add(n0,GCn4,horn,.025,.07,.025,0,.09,.06,-.4);
 const n1=p.neck1=grp(n0,0,0,.17);add(n1,GB,red,.13,.13,.18,0,0,.08);add(n1,GB,bel,.075,.03,.16,0,-.065,.08);add(n1,GCn4,horn,.022,.06,.022,0,.085,.06,-.4);
 const hd=p.head=grp(n1,0,0,.17);
 add(hd,GB,red,.18,.14,.18,0,.02,.04);add(hd,GB,red,.13,.09,.17,0,0,.18);add(hd,GB,redD,.19,.04,.07,0,.09,.09);
 for(const s of[1,-1]){add(hd,GB,dark,.02,.015,.01,s*.035,.035,.266);add(hd,GB,eye,.035,.026,.02,s*.08,.055,.11);add(hd,GB,dark,.008,.026,.022,s*.093,.055,.11);
  add(hd,GCn6,horn,.03,.18,.03,s*.06,.13,-.06,-1.15,0,-s*.25);add(hd,GCn4,horn,.02,.08,.02,s*.1,0,-.02,0,0,-s*1.2);
  for(const z of[.2,.25])add(hd,GCn4,wh,.009,.03,.009,s*.045,-.055,z,PI)}
 const jaw=p.jaw=grp(hd,0,-.05,.06);add(jaw,GB,redD,.12,.04,.2,0,-.02,.1);for(const s of[1,-1])add(jaw,GCn4,wh,.009,.03,.009,s*.04,.01,.17);
 const pf=p.puff=grp(hd,0,-.03,.29);pf.visible=false;p.flames=[];
 for(const[r,h,c,z]of[[.065,.26,'#ff4a12',.13],[.048,.2,'#ff9a26',.1],[.028,.13,'#fff2a0',.065]]){const f=add(pf,GCn6,H(a,c),r,h,r,0,0,z,PI/2);f.castShadow=false;f.userData.keep=true;p.flames.push(f)}
 const pg=glow(a,'#ff7a20',.8,.7);pg.position.z=.12;pf.add(pg);
 const tail=p.tail=[];let par=tor,z0=-.36;const bx=[-.6,.12,.12,.12,.15,.15];
 for(let i=0;i<6;i++){const g=grp(par,0,i?0:.02,i?-.14:z0);g.rotation.x=g.userData.bx=bx[i];const w=.15-i*.018;add(g,GB,red,w,w*.85,.16,0,0,-.07);add(g,GCn4,horn,.018,.05,.018,0,w*.45,-.07,-.5);tail.push(g);par=g}
 add(par,GOct,redD,.09,.02,.11,0,0,-.18);
 p.wings=[];for(const s of[1,-1]){const w=grp(tor,s*.12,.17,.08);p.wings.push(w);
  const P=[[0,0,.06],[.36,.06,.02],[.72,.02,-.14],[.56,0,-.4],[.32,0,-.44],[0,0,-.24]],c=[.06,0,-.1];
  bone(w,wb,[0,0,.04],P[1],.04);bone(w,wb,P[1],P[2],.03);bone(w,wb,P[1],P[3],.02);bone(w,wb,P[1],P[4],.02);add(w,GCn4,horn,.015,.05,.015,s*.74,.03,-.15,0,0,-s*PI/2);
  for(const q of P)q[0]*=s;c[0]*=s;w.children.forEach(o=>{if(o.isMesh&&o.geometry===GB){o.position.x*=s;if(s<0){const e=new T.Euler().setFromQuaternion(o.quaternion);o.quaternion.setFromEuler(new T.Euler(e.x,-e.y,-e.z))}}});
  const pos=[];for(let i=0;i<P.length-1;i++)pos.push(...c,...P[i],...P[i+1]);const mg=new T.BufferGeometry();mg.setAttribute('position',new T.Float32BufferAttribute(pos,3));mg.computeVertexNormals();mg.userData.own=true;
  const mm=new T.Mesh(mg,wm);mm.castShadow=true;mm.userData.keep=true;w.add(mm);w.scale.setScalar(.95)}
}

/* ---------- per-kind config ---------- */
const KIND={
 knight:{build:bKnight,h:.47,r:.11,atk:'slash',dur:.75,su:.55,cad:13,bob:.016,armZ:.12,armLx:-.5,armRx:-.15,hunch:0,look:.3,speed:1.5,hitFx:'hit',fall:-1},
 mage:{build:bMage,h:.5,r:.1,atk:'cast',ranged:'bolt',dur:.9,su:.6,cad:12,bob:.014,armZ:.1,armLx:-.1,armRx:-.35,hunch:0,look:.35,speed:1.5,hitFx:'magic',fall:-1},
 archer:{build:bArcher,h:.45,r:.1,atk:'shoot',ranged:'arrow',dur:.9,su:.68,cad:13,bob:.016,armZ:.1,armLx:-.15,armRx:-.1,hunch:.05,look:.5,speed:1.5,hitFx:'hit',fall:1},
 skeleton:{build:bSkeleton,h:.5,r:.1,atk:'slash',dur:.75,su:.55,cad:11,bob:.02,armZ:.16,armLx:-.2,armRx:-.2,hunch:.08,look:.4,speed:1.3,hitFx:'hit',crumble:true},
 goblin:{build:bGoblin,h:.34,r:.09,atk:'stab',dur:.5,su:.5,cad:16,bob:.02,armZ:.25,armLx:-.4,armRx:-.3,hunch:.28,look:.2,speed:1.5,hitFx:'hit',fall:-1,fidget:true},
 ogre:{build:bOgre,h:.8,r:.22,atk:'slam',dur:1.05,su:.6,cad:7,bob:.03,armZ:.18,armLx:-.1,armRx:-.25,hunch:.12,look:.25,speed:.95,hitFx:'dust',fall:1},
 troll:{build:bTroll,h:.85,r:.22,atk:'slam',dur:.95,su:.58,cad:7,bob:.035,armZ:.14,armLx:-.2,armRx:-.2,hunch:.45,look:.3,speed:1,hitFx:'dust',fall:1},
 dragon:{build:bDragon,dragon:true,h:.8,r:.45,atk:'breath',ranged:'fire',dur:1.3,su:.55,cad:7,speed:.9,hitFx:'fire'}};
/* ---- enemies: the newer minion kinds (enemies.js). Humanoids reuse rigH + poseH (with a per-kind c.extra), beasts/blobs/chests use rigQ + poseQ ---- */
function memb(a,par,P,c,m,s){const pos=[],Q=P.map(q=>[q[0]*s,q[1],q[2]]),C=[c[0]*s,c[1],c[2]];for(let i=0;i<Q.length-1;i++)pos.push(...C,...Q[i],...Q[i+1]);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals();g.userData.own=true;const o=new T.Mesh(g,m);o.castShadow=true;o.userData.keep=true;par.add(o);return o}
function rigQ(a,o){const p=a.p;p.body=grp(a.group);p.torso=grp(p.body,0,o.y,0);p.legs=[];for(const[x,z]of o.legs||[])p.legs.push(grp(p.torso,x,o.ly||0,z));p.head=grp(p.torso,0,o.hy||0,o.hz||0);p.tail=[];p.wings=[];return p}
function tailQ(p,par,m,n,y,z,len,th,bx,geo){let g0=par;for(let i=0;i<n;i++){const g=grp(g0,0,i?0:y,i?-len:z);g.rotation.x=g.userData.bx=i?bx[1]:bx[0];const k=1-i/(n+1);add(g,geo||GB,m,th*k,th*k,len,0,0,-len/2);p.tail.push(g);g0=g}return g0}
function bRat(a){
 const p=rigQ(a,{y:.075,legs:[[.035,.05],[-.035,.05],[.035,-.05],[-.035,-.05]],hy:.02,hz:.085});
 const fur=M(a,'#7a6a5e'),furD=M(a,'#54463c'),pink=M(a,'#e0a0a0'),eye=E(a,'#ff3a2a',1.8),wh=M(a,'#f2ecd8'),dark=M(a,'#140c10');
 add(p.torso,GIco,fur,.07,.06,.1,0,0,-.01);add(p.torso,GIco,furD,.06,.052,.065,0,.012,-.07);add(p.torso,GIco,fur,.045,.04,.05,0,0,.06);
 for(const L of p.legs){add(L,GB,furD,.018,.055,.022,0,-.03,0);add(L,GB,pink,.022,.012,.032,0,-.067,.008)}
 add(p.head,GCn6,fur,.042,.1,.042,0,0,.03,PI/2);add(p.head,GIco,pink,.012,.01,.012,0,0,.082);
 for(const s of[1,-1]){add(p.head,GB,eye,.012,.012,.008,s*.022,.02,.035);add(p.head,GC8,pink,.022,.006,.022,s*.03,.04,-.005,PI/2,0,s*.4)}
 const jaw=p.jaw=grp(p.head,0,-.018,.02);add(jaw,GB,furD,.028,.01,.05,0,-.004,.03);add(jaw,GB,wh,.012,.012,.004,0,.006,.056);
 tailQ(p,p.torso,pink,5,.0,-.1,.045,.014,[-.25,.14])}
function bWolf(a){
 const p=rigQ(a,{y:.17,legs:[[.05,.1],[-.05,.1],[.05,-.1],[-.05,-.1]],hy:.07,hz:.15});
 const fur=M(a,'#7c7c84'),furD=M(a,'#55555e'),furL=M(a,'#b8b4b0'),eye=E(a,'#ffb030',1.8),dark=M(a,'#141016'),wh=M(a,'#f2ecd8');
 add(p.torso,GB,fur,.12,.11,.25,0,0,-.01);add(p.torso,GIco,fur,.085,.085,.09,0,.015,.1);add(p.torso,GIco,furL,.06,.06,.06,0,-.03,.12);add(p.torso,GB,furD,.07,.03,.2,0,.06,-.02);
 for(const L of p.legs){add(L,GB,fur,.04,.1,.05,0,-.05,0);add(L,GB,furD,.03,.07,.035,0,-.13,0);add(L,GB,furD,.04,.02,.05,0,-.165,.01)}
 add(p.head,GB,fur,.09,.08,.09,0,0,0);add(p.head,GB,furL,.05,.045,.08,0,-.015,.07);add(p.head,GB,dark,.02,.016,.012,0,0,.112);
 for(const s of[1,-1]){add(p.head,GB,eye,.016,.012,.008,s*.028,.018,.046);add(p.head,GCn4,furD,.022,.05,.016,s*.03,.06,-.015)}
 const jaw=p.jaw=grp(p.head,0,-.035,.03);add(jaw,GB,furD,.044,.014,.07,0,-.004,.04);for(const s of[1,-1])add(jaw,GCn4,wh,.005,.016,.005,s*.014,.01,.07);
 tailQ(p,p.torso,fur,3,.03,-.12,.08,.05,[-.7,.22])}
function bSpider(a){
 const p=rigQ(a,{y:.1,hy:0,hz:.08});
 const ch=M(a,'#2a2030'),chL=M(a,'#4a3a58'),mark=E(a,'#d02030',.6),eye=E(a,'#ff2a2a',2.2),fang=M(a,'#d8ccb0');
 add(p.torso,GIco,ch,.075,.055,.085,0,0,.02);add(p.torso,GIco,ch,.12,.1,.14,0,.035,-.13);add(p.torso,GIco,chL,.1,.03,.12,0,.08,-.13);add(p.torso,GOct,mark,.03,.012,.045,0,.125,-.13);
 for(const s of[1,-1])for(let j=0;j<4;j++){const L=grp(p.torso,s*.04,0,.045-j*.032);L.rotation.y=L.userData.by=(s>0?0:PI)+(j-1.5)*.42;L.userData.s=s;p.legs.push(L);
  bone(L,chL,[0,0,0],[.09,.07,0],.016);bone(L,ch,[.09,.07,0],[.17,-.1,0],.013)}
 for(const s of[1,-1])for(const[x,y]of[[.014,.02],[.03,.012]])add(p.head,GB,eye,.01,.01,.008,s*x,y,.02);
 const jaw=p.jaw=grp(p.head,0,-.015,.025);for(const s of[1,-1])add(jaw,GCn4,fang,.008,.035,.008,s*.012,-.012,.006,PI)}
function bBat(a){
 const p=rigQ(a,{y:0,hy:.03,hz:.04});
 const fur=M(a,'#3a2c38'),furD=M(a,'#241a24'),mem=M(a,'#5a3a50',{side:T.DoubleSide,roughness:.9}),eye=E(a,'#ff4a3a',2),wh=M(a,'#f2ecd8');
 add(p.torso,GIco,fur,.045,.05,.055,0,0,0);add(p.torso,GIco,furD,.035,.035,.04,0,-.03,-.02);
 add(p.head,GIco,fur,.035,.032,.035,0,0,0);for(const s of[1,-1]){add(p.head,GCn4,furD,.014,.045,.01,s*.02,.04,-.005,0,0,-s*.25);add(p.head,GB,eye,.01,.01,.006,s*.014,.008,.032)}
 const jaw=p.jaw=grp(p.head,0,-.012,.02);add(jaw,GB,furD,.02,.008,.02,0,0,.01);for(const s of[1,-1])add(jaw,GCn4,wh,.003,.012,.003,s*.006,-.004,.02,PI);
 for(const s of[1,-1]){const w=grp(p.torso,s*.03,.012,0);p.wings.push(w);memb(a,w,[[0,0,.02],[.1,.03,.01],[.19,0,-.02],[.15,-.005,-.07],[.09,0,-.05],[0,0,-.03]],[.04,0,-.01],mem,s);bone(w,furD,[0,0,.01],[s*.1,.03,.01],.01);bone(w,furD,[s*.1,.03,.01],[s*.19,0,-.02],.008)}}
function bMimic(a){
 const p=a.p;p.body=grp(a.group);p.torso=grp(p.body);p.head=grp(p.torso);p.legs=[];p.tail=[];p.wings=[];
 const wood=M(a,'#7a4a26'),woodD=M(a,'#4a2a14'),gold=M(a,'#e0b040',{metalness:.5,roughness:.4}),wh=M(a,'#f2ecd8'),tongue=M(a,'#c0304a'),eye=E(a,'#ffe03a',2.2),dark=M(a,'#140808');
 add(p.torso,GB,wood,.22,.11,.15,0,.055,0);add(p.torso,GB,dark,.19,.012,.12,0,.108,0);for(const x of[-.08,.08])add(p.torso,GB,gold,.018,.115,.155,x,.056,0);add(p.torso,GB,gold,.03,.035,.012,0,.09,.078);
 for(let i=0;i<5;i++)add(p.torso,GCn4,wh,.009,.03,.009,-.08+i*.04,.12,.06);
 add(p.torso,GB,tongue,.05,.012,.13,0,.112,.04,-.15);
 const lid=p.jaw=grp(p.torso,0,.11,-.075);add(lid,GB,wood,.22,.03,.15,0,.015,.075);add(lid,GC8,woodD,.075,.22,.075,0,.03,.075,0,0,PI/2);
 for(const x of[-.08,.08])add(lid,GC8,gold,.078,.018,.078,x,.03,.075,0,0,PI/2);for(let i=0;i<5;i++)add(lid,GCn4,wh,.009,.03,.009,-.08+i*.04,-.012,.135,PI);
 for(const s of[1,-1]){const e1=add(lid,GB,eye,.022,.016,.01,s*.05,.05,.15);e1.castShadow=false}}
function bCube(a){
 const p=a.p;p.body=grp(a.group);p.torso=grp(p.body,0,.25,0);p.head=grp(p.torso);p.legs=[];p.tail=[];p.wings=[];
 const jel=M(a,'#5ad06a',{transparent:true,opacity:.5,depthWrite:false,roughness:.15,emissive:col('#1a6a2a'),emissiveIntensity:.35});jel.userData.op=.5;
 const bn=M(a,'#e6dcc2'),gold=E(a,'#ffc23a',.4),steel=M(a,'#b8bcc8',{metalness:.6,roughness:.35}),bub=M(a,'#a8f0a0',{transparent:true,opacity:.6,depthWrite:false});bub.userData.op=.6;
 const j=add(p.torso,GB,jel,.5,.5,.5,0,0,0);j.castShadow=false;
 add(p.torso,GIco,bn,.05,.05,.055,.08,-.12,.05);add(p.torso,GB,steel,.02,.012,.3,-.06,-.05,-.02,.3,.6,.4);for(let i=0;i<5;i++)add(p.torso,GC8,gold,.025,.006,.025,-.1+i*.05,-.2+i*.03,-.1+(i%2)*.12,.4*i,0,.3);
 for(let i=0;i<6;i++){const b=add(p.torso,GIco,bub,.025+.01*(i%3),.025+.01*(i%3),.025+.01*(i%3),Math.sin(i*2.1)*.17,-.15+i*.06,Math.cos(i*1.7)*.17);b.castShadow=false}}
function poseQ(a,t){
 const p=a.p,c=a.cfg,q=c.q||{},w=a.walkW,i=1-w,ph=a.walkPh,s=a.seed,br=Math.sin(t*2.4+s);
 p.body.position.set(0,Math.abs(Math.sin(ph))*c.bob*w+(q.hover?q.hover+.03*Math.sin(t*3+s):0),0);p.body.rotation.set(0,0,0);p.body.scale.set(1,1,1);
 p.torso.rotation.set(.03*br*i,0,0);p.torso.scale.set(1+.02*br*i,1+.03*br*i,1);
 p.legs.forEach((l,k)=>{if(q.legs===8){const off=(k%2?PI:0)+((k>>1)%2?PI:0),sw=Math.sin(ph+off);l.rotation.set(0,l.userData.by+sw*.3*w,l.userData.s*Math.max(0,sw)*.25*w)}else l.rotation.set(Math.sin(ph+[0,PI,PI,0][k%4])*.6*w,0,0)});
 p.head.rotation.set(.05*br*i,Math.sin(t*.7+s)*(c.look||0)*i,0);
 if(p.jaw)p.jaw.rotation.x=q.lid?(!a.awake?0:-.3-.12*Math.max(0,Math.sin(t*5+s))):.06*Math.max(0,Math.sin(t*1.3+s));
 p.tail.forEach((g,k)=>{g.rotation.x=g.userData.bx;g.rotation.y=Math.sin(t*3+s-k*.7)*(.15+.12*w)});
 p.wings.forEach((g,k)=>{const sg=k?-1:1;g.rotation.set(0,0,sg*Math.sin(t*16+s)*.75)});
 if(q.wob){const k=.04*Math.sin(t*3+s)+.07*w*Math.sin(ph*2);p.body.scale.set(1+k,1-k,1+k)}
 if(a.one==='attack'){const u=a.oneT/c.dur,k=ph3(u,c.su),r=k[0]*(1-k[1]),l=k[1]*(1-k[2]);
  p.head.rotation.x+=-.45*r+.55*l;if(p.jaw)p.jaw.rotation.x+=(q.lid?-1.3:.8)*Math.max(r*.6,l);p.body.position.z+=-.04*r+.1*l;
  if(q.lid)p.body.position.y+=.06*Math.sin(PI*cl(u));if(q.wob){p.body.scale.z*=1+.3*l;p.body.scale.y*=1-.15*r}
  if(q.legs===8){p.legs[0].rotation.z+=.6*r;p.legs[1].rotation.z-=.6*r}}
 else if(a.one==='hit'){const v=Math.sin(PI*cl(a.oneT/.4));p.body.position.z-=.05*v;p.head.rotation.x-=.3*v;if(q.wob)p.body.scale.x*=1+.15*v}
 else if(a.one){const u=cl(a.oneT/(a.oneDur||1.5)),sv=Math.min(1,Math.sin(PI*u)*2.2);
  if(a.one==='poke'||a.one==='warm')p.head.rotation.x+=.5*sv+.08*Math.sin(a.oneT*9)*sv;else p.head.rotation.y+=Math.sin(a.oneT*2.4)*.7*sv}
 if(!a.alive){const f=ease(a.deadT/.7);
  if(q.wob){p.body.scale.set(1+.4*f,Math.max(.05,1-.9*f),1+.4*f);p.body.position.y=0}
  else{p.body.rotation.z=1.5*f;if(q.hover)p.body.position.y=mix(p.body.position.y,.03,f);if(p.jaw)p.jaw.rotation.x=q.lid?-1.1*f:.4*f;p.legs.forEach(l=>{l.rotation.x*=1-f})}}
}
function bImp(a){
 const p=rigH(a,{hipY:.1,hipX:.032,headY:.12,shY:.105,shX:.065});p.wings=[];p.tail=[];
 const sk=M(a,'#c8402e'),skd=M(a,'#8a2418'),horn=M(a,'#2a1a14'),eye=E(a,'#ffe03a',2),mem=M(a,'#5a1a22',{side:T.DoubleSide,roughness:.9}),dark=M(a,'#140808'),wh=M(a,'#f2ecd8');
 for(const L of[p.legL,p.legR]){add(L,GB,sk,.03,.07,.035,0,-.04,0);add(L,GB,horn,.035,.02,.045,0,-.087,.01)}
 add(p.torso,GIco,sk,.06,.06,.05,0,.055,0);add(p.torso,GB,dark,.08,.04,.065,0,.0,0);
 add(p.head,GIco,sk,.065,.06,.065,0,.055,0);
 for(const s of[1,-1]){add(p.head,GCn4,horn,.015,.065,.015,s*.035,.115,-.005,0,0,-s*.35);add(p.head,GCn4,skd,.018,.05,.01,s*.065,.06,-.005,0,0,-s*1.3);add(p.head,GB,eye,.018,.014,.008,s*.024,.065,.058)}
 add(p.head,GB,dark,.04,.008,.01,0,.03,.06);for(const s of[1,-1])add(p.head,GCn4,wh,.005,.012,.005,s*.012,.027,.062,PI);
 for(const A of[p.armL,p.armR]){add(A,GB,sk,.025,.08,.028,0,-.04,0);add(A,GIco,skd,.018,.018,.018,0,-.088,0)}
 for(const s of[1,-1]){const w=grp(p.torso,s*.025,.09,-.035);p.wings.push(w);memb(a,w,[[0,0,0],[.09,.06,-.01],[.16,.02,-.04],[.12,-.03,-.06],[.06,-.02,-.05],[0,-.02,-.02]],[.03,0,-.02],mem,s);bone(w,horn,[0,0,0],[s*.09,.06,-.01],.008);bone(w,horn,[s*.09,.06,-.01],[s*.16,.02,-.04],.006)}
 const tl=tailQ(p,p.hips,skd,3,.0,-.03,.045,.012,[-1.1,.35]);add(tl,GCn4,horn,.018,.03,.006,0,0,-.05,-PI/2)}
function xImp(a,t,i,w){const p=a.p,f=a.one==='attack'?14:4;p.wings.forEach((g,k)=>{const sg=k?-1:1;g.rotation.set(0,sg*(.35+.3*Math.sin(t*f+a.seed)),sg*.15)});p.tail.forEach((g,k)=>{g.rotation.x=g.userData.bx;g.rotation.y=Math.sin(t*2.5+a.seed-k)*.3})}
function bGhost(a){
 const p=rigH(a,{hipY:.2,hipX:.04,headY:.2,shY:.17,shX:.085});
 const gh=M(a,'#bfe0ff',{transparent:true,opacity:.55,depthWrite:false,emissive:col('#4a88e0'),emissiveIntensity:.6});gh.userData.op=.55;const ghD=M(a,'#8ab0e0',{transparent:true,opacity:.45,depthWrite:false});ghD.userData.op=.45;
 const eye=E(a,'#9af0ff',3),dark=M(a,'#101830');
 add(p.hips,GCn6,ghD,.11,.26,.11,0,-.1,-.01,PI);add(p.hips,GCn6,gh,.06,.16,.06,.04,-.15,-.04,PI+.3);add(p.hips,GCn6,gh,.06,.14,.06,-.05,-.15,-.03,PI-.3);
 add(p.torso,GTap,gh,.09,.18,.07,0,.08,0);add(p.torso,GB,ghD,.16,.03,.06,0,.16,0);
 add(p.head,GIco,gh,.06,.065,.06,0,.05,0);add(p.head,GCn6,ghD,.07,.09,.07,0,.08,-.01);for(const s of[1,-1]){add(p.head,GB,dark,.022,.026,.01,s*.022,.055,.052);const e1=add(p.head,GB,eye,.008,.008,.006,s*.022,.055,.058);e1.castShadow=false}
 add(p.head,GB,dark,.02,.03,.01,0,.02,.056);
 for(const A of[p.armL,p.armR]){add(A,GTap,gh,.022,.14,.022,0,-.07,0);add(A,GCn4,ghD,.02,.05,.02,0,-.16,0,PI)}}
function xGhost(a,t,i,w){const p=a.p;p.body.position.y+=.06+.025*Math.sin(t*2+a.seed);p.legL.rotation.x*=.2;p.legR.rotation.x*=.2;p.torso.rotation.z+=Math.sin(t*1.3+a.seed)*.06}
function bMinotaur(a){
 const p=rigH(a,{hipY:.26,hipX:.08,headY:.36,shY:.3,shX:.17,headZ:.04});
 const fur=M(a,'#6a4028'),furD=M(a,'#4a2a18'),hoof=M(a,'#2a1a14'),horn=M(a,'#efe6cc'),gold=M(a,'#e0b040',{metalness:.5,roughness:.4}),cloth=M(a,'#8a2a20'),eye=E(a,'#ff3a2a',1.8),dark=M(a,'#140c10'),
  steel=M(a,'#a8acb8',{metalness:.6,roughness:.35}),wood=M(a,'#5a3a20');
 for(const L of[p.legL,p.legR]){add(L,GB,fur,.1,.14,.11,0,-.07,0);add(L,GB,furD,.08,.1,.09,0,-.18,-.01);add(L,GB,hoof,.09,.05,.11,0,-.24,.01)}
 add(p.torso,GIco,fur,.19,.17,.16,0,.13,.0);add(p.torso,GIco,fur,.2,.14,.15,0,.27,-.01);add(p.torso,GIco,furD,.12,.08,.06,0,.32,-.12);
 add(p.torso,GB,cloth,.2,.09,.17,0,.0,0);add(p.torso,GC8,dark,.19,.035,.17,0,.05,0);add(p.torso,GIco,gold,.03,.03,.02,0,.05,.17);
 add(p.head,GB,fur,.11,.1,.11,0,.05,0);add(p.head,GB,furD,.08,.065,.07,0,.025,.08);add(p.head,GB,dark,.05,.012,.01,0,.025,.116);add(p.head,GC8,gold,.022,.006,.022,0,.0,.12,PI/2);
 for(const s of[1,-1]){add(p.head,GB,eye,.018,.012,.01,s*.035,.07,.056);add(p.head,GCn6,horn,.024,.13,.024,s*.1,.11,0,0,0,-s*1.05);add(p.head,GCn4,horn,.014,.06,.014,s*.15,.18,0,0,0,-s*.2);add(p.head,GB,fur,.04,.02,.03,s*.07,.07,-.02)}
 for(const A of[p.armL,p.armR]){add(A,GIco,fur,.07,.07,.07,0,0,0);add(A,GB,fur,.08,.14,.08,0,-.08,0);add(A,GB,furD,.085,.13,.085,0,-.2,0);add(A,GIco,fur,.055,.05,.055,0,-.28,0)}
 const ax=grp(p.armR,0,-.29,.02);ax.rotation.x=1.2;add(ax,GC6,wood,.016,.42,.016,0,.12,0);for(const s of[1,-1])add(ax,GB,steel,.015,.13,.1,0,.28,s*.06);add(ax,GIco,steel,.025,.025,.025,0,.33,0)}
function bMedusa(a){
 const p=rigH(a,{hipY:.18,hipX:.03,headY:.17,shY:.145,shX:.08});p.hair=[];
 const sc=M(a,'#3f8a5a'),scD=M(a,'#2a6040'),bel=M(a,'#c8c07a'),sk=M(a,'#9ac08a'),gold=M(a,'#e0b040',{metalness:.5,roughness:.4}),eye=E(a,'#ffe03a',2.5),sn=M(a,'#4aa05a'),dark=M(a,'#140c10');
 add(p.hips,GIco,sc,.07,.08,.065,0,-.05,0);add(p.hips,GIco,sc,.07,.06,.075,0,-.12,-.03);add(p.hips,GB,bel,.05,.1,.02,0,-.09,.05);
 for(let i=0;i<6;i++){const an=i*.75,k=1-i*.13;add(p.hips,GIco,i%2?scD:sc,.06*k,.035*k,.065*k,Math.sin(an)*.07,-.165,-.07-Math.cos(an)*.05-i*.015)}add(p.hips,GCn4,scD,.015,.06,.015,.05,-.17,-.2,-PI/2);
 add(p.torso,GB,sk,.095,.12,.07,0,.07,0);add(p.torso,GB,gold,.1,.03,.075,0,.1,0);add(p.torso,GB,gold,.1,.02,.075,0,.015,0);add(p.torso,GOct,gold,.02,.03,.01,0,.06,.04);
 add(p.head,GIco,sk,.05,.055,.05,0,.045,0);for(const s of[1,-1]){const e1=add(p.head,GB,eye,.014,.01,.008,s*.02,.05,.046);e1.castShadow=false}add(p.head,GB,dark,.02,.006,.008,0,.025,.048);
 for(let i=0;i<8;i++){const an=i/8*PI*2-PI/2,h=grp(p.head,Math.cos(an)*.035,.075,Math.sin(an)*.035-.005);h.rotation.set(Math.sin(an)*.9,0,-Math.cos(an)*.9);h.userData.r=[h.rotation.x,h.rotation.z];p.hair.push(h);
  add(h,GC6,sn,.008,.07,.008,0,.035,0);add(h,GIco,scD,.013,.01,.016,0,.072,.006)}
 for(const A of[p.armL,p.armR]){add(A,GTap,sk,.026,.11,.026,0,-.055,0);add(A,GIco,sk,.018,.018,.018,0,-.12,0);add(A,GC8,gold,.028,.012,.028,0,-.08,0)}}
function xMedusa(a,t,i,w){const p=a.p;p.legL.rotation.x=p.legR.rotation.x=0;p.body.rotation.z+=Math.sin(a.walkPh)*.06*w;p.hair.forEach((h,k)=>{h.rotation.x=h.userData.r[0]+Math.sin(t*4+k*1.3+a.seed)*.25;h.rotation.z=h.userData.r[1]+Math.cos(t*3.3+k)*.2})}
function bVampire(a){
 const p=rigH(a,{hipY:.17,hipX:.04,headY:.2,shY:.165,shX:.09});
 const blk=M(a,'#1a1420'),red=M(a,'#8a1020'),sk=M(a,'#e8dcd8'),hair=M(a,'#100c14'),eye=E(a,'#ff2a2a',2.5),gold=M(a,'#e0b040',{metalness:.5,roughness:.4}),wh=M(a,'#f8f4ee');
 for(const L of[p.legL,p.legR]){add(L,GB,blk,.045,.13,.05,0,-.07,0);add(L,GB,hair,.05,.04,.07,0,-.15,.01)}
 add(p.torso,GB,blk,.13,.15,.09,0,.08,0);add(p.torso,GB,red,.05,.12,.012,0,.09,.046);add(p.torso,GB,wh,.025,.04,.012,0,.14,.048);add(p.torso,GOct,gold,.018,.024,.01,0,.105,.054);
 const cp=p.cape=grp(p.torso,0,.16,-.05);add(cp,GB,red,.2,.3,.01,0,-.15,.004);add(cp,GB,blk,.21,.31,.01,0,-.15,-.005);add(cp,GB,red,.17,.08,.01,0,.04,.01,-.3);add(cp,GB,blk,.18,.085,.01,0,.04,0,-.3);
 add(p.head,GIco,sk,.05,.056,.05,0,.045,0);add(p.head,GIco,hair,.054,.035,.054,0,.075,-.008);add(p.head,GCn4,hair,.014,.03,.01,0,.06,.045,PI);
 for(const s of[1,-1]){const e1=add(p.head,GB,eye,.014,.008,.008,s*.02,.05,.046);e1.castShadow=false;add(p.head,GCn4,wh,.004,.014,.004,s*.009,.02,.046,PI);add(p.head,GCn4,sk,.012,.03,.008,s*.05,.055,0,0,0,-s*1.2)}
 for(const A of[p.armL,p.armR]){add(A,GB,blk,.04,.13,.045,0,-.065,0);add(A,GIco,sk,.02,.02,.02,0,-.14,0);add(A,GCn4,wh,.004,.02,.004,0,-.16,.01,PI)}}
function xVamp(a,t,i,w){a.p.cape.rotation.x=.08+.3*w+.04*Math.sin(t*1.7+a.seed)}
/* perks batch B: the kraken, a bulbous mantle rising out of its pool with six curling tentacles (tail chains, swayed by poseQ) */
function bKraken(a){
 const p=rigQ(a,{y:.1,hy:.12,hz:.06});
 const sk=M(a,'#7a2a5a'),skD=M(a,'#4a1a3a'),skL=M(a,'#b8608a'),eye=E(a,'#ffd23a',2.2),dark=M(a,'#140810');
 add(p.torso,GIco,sk,.2,.17,.2,0,.02,0);add(p.torso,GIco,skD,.16,.2,.16,0,.14,-.04);add(p.torso,GIco,skL,.12,.05,.12,0,-.06,.04);
 for(const s of[1,-1]){add(p.head,GIco,skL,.045,.045,.03,s*.06,0,.07);const e1=add(p.head,GB,eye,.03,.022,.012,s*.06,0,.088);e1.castShadow=false;add(p.head,GB,dark,.008,.022,.006,s*.06,0,.095)}
 for(let i=0;i<6;i++){const g=grp(p.torso,0,-.04,0);g.rotation.y=i/6*Math.PI*2+.5;tailQ(p,g,i%2?skD:sk,5,0,-.12,.07,.05,[.25,-.2])}}

Object.assign(KIND,{
 imp:{build:bImp,h:.32,r:.09,atk:'stab',dur:.5,su:.5,cad:16,bob:.02,armZ:.25,armLx:-.4,armRx:-.3,hunch:.25,look:.25,speed:1.5,hitFx:'fire',fall:-1,extra:xImp},
 rat:{build:bRat,pose:poseQ,q:{},h:.16,r:.07,dur:.45,su:.5,cad:22,bob:.012,look:.4,speed:1.9,hitFx:'hit'},
 bat:{build:bBat,pose:poseQ,q:{hover:.3},h:.45,r:.07,dur:.45,su:.5,cad:20,bob:0,look:.5,speed:2.4,hitFx:'hit'},
 wolf:{build:bWolf,pose:poseQ,q:{},h:.36,r:.12,dur:.55,su:.55,cad:14,bob:.025,look:.35,speed:2.4,hitFx:'hit'},
 spider:{build:bSpider,pose:poseQ,q:{legs:8},h:.24,r:.14,dur:.6,su:.55,cad:18,bob:.01,look:.2,speed:1.6,hitFx:'hit'},
 mimic:{build:bMimic,pose:poseQ,q:{lid:true},h:.3,r:.14,dur:.6,su:.5,cad:12,bob:.03,look:0,speed:1.1,hitFx:'hit'},
 cube:{build:bCube,pose:poseQ,q:{wob:true},h:.55,r:.3,dur:1.1,su:.6,cad:6,bob:0,look:0,speed:.6,hitFx:'magic'},
 ghost:{build:bGhost,h:.5,r:.1,atk:'slash',dur:.8,su:.55,cad:9,bob:.01,armZ:.1,armLx:-1.1,armRx:-1.1,hunch:.1,look:.4,speed:1.4,hitFx:'magic',fall:-1,extra:xGhost},
 minotaur:{build:bMinotaur,h:.85,r:.2,atk:'slam',dur:.95,su:.58,cad:8,bob:.03,armZ:.16,armLx:-.15,armRx:-.25,hunch:.15,look:.3,speed:1.3,hitFx:'dust',fall:1},
 medusa:{build:bMedusa,h:.52,r:.11,atk:'slash',dur:.8,su:.55,cad:10,bob:.01,armZ:.18,armLx:-.3,armRx:-.3,hunch:.05,look:.45,speed:1.2,hitFx:'hit',fall:1,extra:xMedusa},
 vampire:{build:bVampire,h:.5,r:.1,atk:'slash',dur:.75,su:.55,cad:12,bob:.014,armZ:.12,armLx:-.2,armRx:-.2,hunch:0,look:.3,speed:1.5,hitFx:'magic',fall:-1,extra:xVamp}});
KIND.kraken={build:bKraken,pose:poseQ,q:{},h:.45,r:.3,dur:.9,su:.6,cad:6,bob:.01,look:.3,speed:.45,hitFx:'hit'}; // perks batch B
const NEWKINDS=['imp','rat','bat','wolf','spider','mimic','cube','ghost','minotaur','medusa','vampire','kraken'];
/* ---- end enemies ---- */

/* ---------- animation ---------- */
const ph3=(u,su)=>{const w=su-.14;return[ease(u/w),ease((u-w)/.14),ease((u-su)/(1-su))]};
const arc=(base,up,down,k)=>base+(up-base)*k[0]+(down-up)*k[1]+(base-down)*k[2];
const ATK={
 slash(a,u){const p=a.p,k=ph3(u,a.cfg.su),l=k[1]*(1-k[2]),w=k[0]*(1-k[1]);
  p.armR.rotation.x=arc(p.armR.rotation.x,-2.7,-.35,k);p.armR.rotation.z-=.2*w;p.torso.rotation.y+=-.35*w+.3*l;p.torso.rotation.x+=.22*l;p.body.position.z+=.07*l;p.armL.rotation.x-=.3*l},
 stab(a,u){const p=a.p,k=ph3(u,a.cfg.su),l=k[1]*(1-k[2]);
  p.armR.rotation.x=arc(p.armR.rotation.x,.9,-1.6,k);p.body.position.y+=.045*Math.sin(PI*cl(u*1.15));p.body.position.z+=.08*l;p.torso.rotation.x+=.3*l;p.torso.rotation.y+=-.3*k[0]*(1-k[1])+.2*l},
 cast(a,u){const p=a.p,k=ph3(u,a.cfg.su),w=k[0]*(1-k[2]),l=k[1]*(1-k[2]);
  p.armR.rotation.x=arc(p.armR.rotation.x,-2.3,-1.25,k);p.armL.rotation.x=arc(p.armL.rotation.x,-1.1,-1.5,k);p.torso.rotation.x+=-.12*k[0]*(1-k[1])+.15*l;p.body.position.z+=.03*l;
  p.orb.scale.setScalar(.034*(1+.9*w));p.orbGlow.material.opacity=Math.min(1,.6+.5*w);p.orbGlow.scale.setScalar(.28*(1+1.2*w))},
 shoot(a,u){const p=a.p,k=ph3(u,a.cfg.su),h=k[0]*(1-k[2]);
  p.armL.rotation.x=arc(p.armL.rotation.x,-1.55,-1.5,k);p.armR.rotation.x=arc(p.armR.rotation.x,-1.6,-.9,k);p.armR.rotation.z-=.35*k[0]*(1-k[1]);p.torso.rotation.y+=-.5*h;p.head.rotation.y+=.45*h},
 slam(a,u){const p=a.p,k=ph3(u,a.cfg.su),l=k[1]*(1-k[2]),w=k[0]*(1-k[1]);
  p.armR.rotation.x=arc(p.armR.rotation.x,-2.9,-.45,k);p.armL.rotation.x=arc(p.armL.rotation.x,-2.9,-.45,k);p.torso.rotation.x+=-.28*w+.5*l;p.body.position.y-=.035*l;p.body.position.z+=.06*l;p.head.rotation.x-=.2*w}};
function poseH(a,t){
 const p=a.p,c=a.cfg,w=a.walkW,i=1-w,ph=a.walkPh,sw=Math.sin(ph),s=a.seed,br=Math.sin(t*2.2+s);
 p.body.position.set(0,Math.abs(Math.cos(ph))*c.bob*w,0);p.body.rotation.set(0,0,0);
 p.legL.rotation.set(sw*.8*w,0,0);p.legR.rotation.set(-sw*.8*w,0,0);
 p.torso.rotation.set(c.hunch+.1*w+.02*br*i,sw*.12*w,Math.sin(t*1.1+s)*.025*i);p.torso.scale.set(1+.015*br*i,1+.025*br*i,1+.015*br*i);
 p.head.rotation.set(-c.hunch*.6-.04*br*i,Math.sin(t*.55+s*2)*c.look*i,0);
 p.armL.rotation.set(c.armLx*(1-.5*w)-sw*.6*w+.04*br*i,0,c.armZ+.03*br*i);
 p.armR.rotation.set(c.armRx*(1-.5*w)+sw*.6*w-.04*br*i,0,-c.armZ-.03*br*i);
 // per-kind idle flavour
 if(p.jaw)p.jaw.rotation.x=(Math.sin(t*.8+s)>.55?Math.max(0,Math.sin(t*22))*.3:0);
 if(p.orb&&a.one!=='attack'){const q=1+.12*Math.sin(t*4+s);p.orb.scale.setScalar(.034*q);p.orbGlow.material.opacity=.5+.15*Math.sin(t*4+s);p.orbGlow.scale.setScalar(.28*q)}
 if(c.fidget&&a.alive){const f=(t+s*3)%3.6;
  if(f<.7)p.head.rotation.y+=Math.sin(f/.7*PI*2)*.7*i;
  else if(f>1.6&&f<2.3){const u=(f-1.6)/.7,hop=Math.sin(PI*u);p.body.position.y+=.03*hop*i;p.coin.position.y=-.115+.14*hop*i;p.coin.rotation.z=u*PI*4;p.armL.rotation.x-=.5*hop*i;p.head.rotation.x-=.3*hop*i}
  else{p.coin.position.y=-.115;p.coin.rotation.z=0}}
 if(a.kind==='ogre')p.torso.rotation.z+=Math.sin(t*.9+s)*.04*i;
 if(a.kind==='troll'){const sn=Math.max(0,Math.sin(t*.6+s));p.head.rotation.x-=sn*sn*sn*.35*i}
 if(a.kind==='archer'&&p.bow)p.bow.rotation.x=0;
 if(c.extra)c.extra(a,t,i,w); /* enemies: per-kind flavour (wings, hover, snake hair, cape) */
 if(a.one==='attack')ATK[c.atk](a,a.oneT/c.dur);
 else if(a.one==='hit'){const v=Math.sin(PI*cl(a.oneT/.4));p.torso.rotation.x-=.4*v;p.body.position.z-=.05*v;p.head.rotation.x-=.25*v;p.armL.rotation.z+=.35*v;p.armR.rotation.z-=.35*v}
 else if(a.one){const u=cl(a.oneT/(a.oneDur||1.5)),v=Math.sin(PI*u),sv=Math.min(1,v*2.2); // sv: quick up, hold, quick down
  if(a.one==='poke'){p.armR.rotation.x-=1.45*sv+.3*Math.sin(a.oneT*10)*sv;p.armR.rotation.z+=.1*sv;p.torso.rotation.x+=.22*sv;p.head.rotation.x+=.18*sv;p.body.position.z+=.04*sv}
  else if(a.one==='look'){p.head.rotation.y+=Math.sin(a.oneT*2.4)*.75*sv;p.head.rotation.x+=.12*sv;p.torso.rotation.y+=Math.sin(a.oneT*2.4)*.15*sv;p.armR.rotation.x-=.9*sv;p.armR.rotation.z+=.35*sv} // hand to chin
  else if(a.one==='warm'){p.armL.rotation.x-=1.25*sv;p.armR.rotation.x-=1.25*sv;p.armL.rotation.z-=.25*sv;p.armR.rotation.z+=.25*sv;p.armL.rotation.y+=.18*Math.sin(a.oneT*9)*sv;p.armR.rotation.y-=.18*Math.sin(a.oneT*9)*sv;p.torso.rotation.x+=.1*sv;p.body.rotation.z+=.04*Math.sin(a.oneT*12)*sv} // hold hands out to the fire and rub them
  else if(a.one==='think'){p.head.rotation.z+=.22*sv;p.head.rotation.y+=Math.sin(a.oneT*3)*.3*sv;p.armR.rotation.x-=.8*sv;p.armR.rotation.z+=.3*sv;p.armR.rotation.y+=.25*Math.sin(a.oneT*7)*sv}} // a quick scratch of the head
 if(a.kind==='archer')p.bow.rotation.x=-PI/2-p.armL.rotation.x; // keep the bow upright
 if(!a.alive){const d=a.deadT,f=ease(d/.7)+.07*Math.sin(PI*cl((d-.7)/.25)),dir=c.fall||-1;
  p.body.rotation.x=dir*1.45*f;p.body.position.y+=c.h*.08*f;p.legL.rotation.x+=.25*f;p.legR.rotation.x-=.1*f;p.armL.rotation.z+=1.1*f;p.armR.rotation.z-=1.1*f;p.head.rotation.x+=.3*f*dir;p.torso.rotation.x*=1-f}
}
function poseD(a,t){
 const p=a.p,c=a.cfg,w=a.walkW,i=1-w,ph=a.walkPh,s=a.seed,br=Math.sin(t*1.6+s);
 p.body.position.set(0,Math.abs(Math.cos(ph))*.03*w,0);p.body.rotation.set(0,0,0);
 p.torso.rotation.set(-.03*br*i,Math.sin(ph)*.05*w,Math.sin(ph)*.04*w);p.torso.scale.set(1+.03*br*i,1+.03*br*i,1);
 const off=[0,PI,PI,0];p.legs.forEach((l,k)=>l.rotation.set(Math.sin(ph+off[k])*.55*w,0,0));
 p.neck0.rotation.set(-.6+.04*br,Math.sin(t*.45+s)*.25*i,0);p.neck1.rotation.set(-.3,Math.sin(t*.45+s-.6)*.15*i,0);p.head.rotation.set(.85-.04*br,Math.sin(t*.7+s)*.2*i,0);
 p.jaw.rotation.x=.05+.05*Math.max(0,Math.sin(t*.9+s));
 const st=Math.pow(Math.max(0,Math.sin(t*.33+s)),8)*.6,f=i*.2*Math.sin(t*1.4+s)+w*.3*Math.sin(t*5);
 p.wings.forEach((g,k)=>{const sg=k?-1:1;g.rotation.set(0,sg*(.8-st*.7),sg*(.22+f+st*.8))});
 p.wings.forEach(g=>g.scale.setScalar(.95*(1-.6*w))); // tuck the wings in while walking so doorways don't clip
 p.tail.forEach((g,k)=>{g.rotation.x=g.userData.bx;g.rotation.y=Math.sin(t*1.7+s-k*.6)*(.12+k*.03)*(1-.6*w+w*.0)*(1+w*.2)});
 p.puff.visible=false;
 if(a.one==='attack'){const u=a.oneT/c.dur,k=ph3(u,c.su),r=k[0]*(1-k[1]),l=k[1]*(1-k[2]);
  p.neck0.rotation.x+=-.45*r+.45*l;p.head.rotation.x+=.3*r-.3*l;p.jaw.rotation.x+=.7*Math.max(r*.3,l);p.torso.rotation.x+=.1*r-.06*l;p.body.position.z+=.08*l;
  p.wings.forEach((g,kk)=>{g.rotation.z+=(kk?-1:1)*.5*r});
  const fu=(u-(c.su-.1))/.4;if(fu>0&&fu<1){p.puff.visible=true;const g=Math.sin(PI*fu);p.puff.scale.set(.5+g,.5+g,.3+1.4*g);p.flames.forEach((fl,j)=>fl.rotation.y=t*10+j)}}
 else if(a.one&&a.one!=='hit'){const u=cl(a.oneT/(a.oneDur||1.5)),sv=Math.min(1,Math.sin(PI*u)*2.2);
  if(a.one==='poke'){p.neck0.rotation.x+=.55*sv+.08*Math.sin(a.oneT*8)*sv;p.head.rotation.x+=.3*sv;p.jaw.rotation.x+=.15*sv} // lowers its head to sniff it
  else if(a.one==='warm'){p.wings.forEach((g,kk)=>{g.rotation.z+=(kk?-1:1)*.35*sv});p.neck0.rotation.x+=.3*sv;p.body.position.y+=.01*sv*Math.sin(a.oneT*6);p.head.rotation.x+=.2*sv}
  else{p.head.rotation.y+=Math.sin(a.oneT*2.2)*.7*sv;p.neck0.rotation.y+=Math.sin(a.oneT*2.2)*.3*sv}}
 else if(a.one==='hit'){const v=Math.sin(PI*cl(a.oneT/.45));p.body.position.z-=.06*v;p.neck0.rotation.x-=.35*v;p.jaw.rotation.x+=.3*v;p.torso.rotation.z+=.1*v;p.wings.forEach((g,kk)=>{g.rotation.z+=(kk?-1:1)*.4*v})}
 if(!a.alive){const f=ease(a.deadT/1.1);p.body.position.y=-.2*f;p.torso.rotation.z=.9*f;p.legs.forEach((l,k)=>l.rotation.z=(k%2?-1:1)*.5*f);
  p.neck0.rotation.x=mix(p.neck0.rotation.x,.35,f);p.head.rotation.x=mix(p.head.rotation.x,.3,f);p.jaw.rotation.x=mix(p.jaw.rotation.x,.4,f);
  p.wings.forEach((g,k)=>{g.rotation.z=mix(g.rotation.z,(k?-1:1)*-.1,f)});p.tail.forEach(g=>g.rotation.y*=1-f)}
}

/* ---------- actor ---------- */
function create(kind){
 const cfg=KIND[kind];if(!cfg)throw new Error('Unknown actor kind '+kind);
 const a={kind,cfg,group:new T.Group(),p:{},mats:[],std:[],mc:{},alive:true,done:false,gone:false,host:null,height:cfg.h,radius:cfg.r,
  y0:FY,yaw:0,yawT:0,walkW:0,walkPh:0,forceWalk:false,one:null,oneT:0,struck:false,tgt:null,flash:0,deadT:0,fadeT:0,path:null,pathRes:null,seed:Math.random()*20,pieces:null};
 cfg.build(a);mergeParts(a.group);
 a.place=(x,z,yaw,y)=>{a.y0=FY+(y||0);a.group.position.set(x,a.y0,z);if(yaw!=null)a.yaw=a.yawT=yaw;a.group.rotation.y=a.yaw;return a};
 a.face=(x,z)=>{const p=a.group.position,dx=x-p.x,dz=z-p.z;if(dx*dx+dz*dz>1e-6)a.yawT=Math.atan2(dx,dz)};
 a.walkPath=(pts,o)=>{o=o||{};if(a.pathRes){const r=a.pathRes;a.pathRes=null;r()}
  const p0=a.group.position,P=[{x:p0.x,z:p0.z}];for(const q of pts){const l=P[P.length-1];if(Math.hypot(q.x-l.x,q.z-l.z)>.01)P.push({x:q.x,z:q.z})}
  const cum=[0];for(let i=1;i<P.length;i++)cum.push(cum[i-1]+Math.hypot(P[i].x-P[i-1].x,P[i].z-P[i-1].z));
  const L=cum[cum.length-1],end=Math.max(0,L-(o.trim||0));
  if(!a.alive||end<.01){if(P.length>1)a.face(P[P.length-1].x,P[P.length-1].z);a.path=null;return Promise.resolve()}
  a.y0=FY;a.path={P,cum,L,end,s:0,delay:o.delay||0,speed:(o.speed||cfg.speed)*SPEED_K};if(o.hidden&&a.path.delay>0)a.group.visible=false;
  return new Promise(res=>a.pathRes=res)};
 const at=(s)=>{const pa=a.path;let i=1;while(i<pa.cum.length-1&&pa.cum[i]<s)i++;const s0=pa.cum[i-1],s1=pa.cum[i],f=s1>s0?(s-s0)/(s1-s0):1;return{x:mix(pa.P[i-1].x,pa.P[i].x,f),z:mix(pa.P[i-1].z,pa.P[i].z,f)}};
 const endPath=()=>{a.path=null;if(a.pathRes){const r=a.pathRes;a.pathRes=null;r()}};
 a.attack=(tg)=>{if(!a.alive)return 0;a.one='attack';a.oneT=0;a.struck=false;a.tgt=tg||null;if(tg)a.face(tg.group.position.x,tg.group.position.z);
  let ms=cfg.dur*cfg.su*1000;if(cfg.ranged&&tg){const d=a.group.position.distanceTo(tg.group.position);ms+=d/PSPEED[cfg.ranged]*1000}return ms};
 a.hit=(fx)=>{if(!a.alive)return;if(a.one!=='attack'){a.one='hit';a.oneT=0}a.flash=1;/* a blow taken mid-swing flashes but does not cancel the swing */if(fx&&a.host){const p=a.group.position;a.host(burst(fx,p.x,p.y+a.height*.55,p.z,a.height>.7?1.5:1))}};
 a.interact=(kind,ms)=>{if(!a.alive||a.one==='attack'||a.one==='hit')return;a.one=kind;a.oneT=0;a.oneDur=(ms||1500)/1000}; // 'think' | 'look' | 'poke' | 'warm': short idle gestures (Actors.INTERACT lists them)
 a.kick=()=>{if(!a.alive)return;a.one='attack';a.oneT=0;a.struck=true;a.tgt=null}; // the lunge with nothing to hit: breaching a door
 a.die=()=>{if(!a.alive)return;a.alive=false;a.deadT=0;a.flash=.8;endPath();if(a.one!=='hit')a.one=null;if(cfg.crumble)crumble(a)};
 a.setState=(n)=>{if(n==='idle'){a.forceWalk=false;a.one=null}else if(n==='walk')a.forceWalk=true;else if(n==='attack')a.attack(null);else if(n==='hit')a.hit('hit');else if(n==='death'||n==='die')a.die()};
 a.update=(dt,t)=>update(a,dt,t);
 a.tint=(hex,f)=>{const c=col(hex);for(const m of a.mats)if(m.color&&!m.isSpriteMaterial&&!m.isMeshBasicMaterial)m.color.lerp(c,f)}; // class colours for heroes
 a.setCarry=(gold)=>{ // a loot sack on the back that swells with the gold carried
  if(!a.sack){const s=new T.Group();s.position.set(0,cfg.h*.42,-cfg.r*.85);
   const bm=new T.MeshStandardMaterial({color:col('#7a5230'),roughness:.9,flatShading:true}),gm=new T.MeshStandardMaterial({color:col('#ffc23a'),emissive:col('#c88a10'),emissiveIntensity:.7,metalness:.6,roughness:.35,flatShading:true});a.mats.push(bm,gm);
   const bag=new T.Mesh(GSph,bm);bag.scale.set(1,1.1,.9);s.add(bag);const top=new T.Mesh(GOct,gm);top.scale.set(.55,.4,.55);top.position.y=.85;s.add(top);
   const gl=glow(a,'#ffd23a',3.2,.5);gl.position.y=.3;s.add(gl);a.group.add(s);a.sack=s}
  a.sack.visible=gold>0;const k=Math.min(1,gold/300);a.sack.scale.setScalar(.035+.05*k)};
 a.dispose=()=>{a.group.traverse(o=>{if(o.geometry&&o.geometry.userData.own)o.geometry.dispose()});a.mats.forEach(m=>m.dispose());a.mats=[];a.std=[]};
 a.group.userData.actor=a;
 return a;
}
function crumble(a){
 a.group.updateMatrixWorld(true);const ms=[];a.p.body.traverse(o=>{if(o.isMesh)ms.push(o)});
 a.pieces=ms.map(o=>{a.group.attach(o);if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();const r=o.geometry.boundingSphere.radius*Math.max(o.scale.x,o.scale.y,o.scale.z);
  return{o,v:new T.Vector3((Math.random()-.5)*.7,.3+Math.random()*.6,(Math.random()-.5)*.7),w:new T.Vector3((Math.random()-.5)*12,(Math.random()-.5)*12,(Math.random()-.5)*12),rest:Math.min(.03,Math.max(.006,r*.35))}});
 a.group.remove(a.p.body);
}
const PSPEED={bolt:3.2,arrow:5,fire:3.2,rock:3,web:4,gaze:8}; // enemies: rock (troll), web (spider), gaze (medusa)
/* the readable attack tell shared by every kind: lean back during the wind-up, snap forward at the strike, settle */
function lunge(a){
 const c=a.cfg,u=cl(a.oneT/c.dur),v=(u-c.su)/(1-c.su),k=u<c.su?-ease(u/c.su):v<.25?-1+2*(v/.25):1-ease((v-.25)/.75),b=a.p.body,amp=c.dragon?.5:1;
 b.rotation.x+=k*.45*amp;b.position.z+=k*(k<0?.09:.17)*amp;if(k>0)b.position.y+=k*.05*amp;
}
function update(a,dt,t){
 const c=a.cfg,g=a.group;
 if(a.path){const pa=a.path;
  if(pa.delay>0){pa.delay-=dt;if(pa.delay<=0)g.visible=true}
  else{pa.s=Math.min(pa.end,pa.s+pa.speed*dt);const q=at2(a,pa.s);g.position.x=q.x;g.position.z=q.z;const n=at2(a,Math.min(pa.L,pa.s+.06));if(Math.hypot(n.x-q.x,n.z-q.z)>1e-4)a.yawT=Math.atan2(n.x-q.x,n.z-q.z);
   if(pa.s>=pa.end){a.path=null;if(a.pathRes){const r=a.pathRes;a.pathRes=null;r()}}}}
 if(!a.gone&&a.fadeT===0){const up=window.stairGround?window.stairGround(g.position.x,g.position.z):0;g.position.y+=(a.y0+up-g.position.y)*(1-Math.exp(-dt*(up?20:8)))} // step down off a prop when walking away
 const moving=!!(a.path&&a.path.delay<=0)||a.forceWalk;
 a.walkW+=((moving&&a.alive?1:0)-a.walkW)*(1-Math.exp(-dt*10));a.walkPh+=dt*c.cad*.65*SPEED_K*Math.min(1,a.walkW*1.5);
 const dy=Math.atan2(Math.sin(a.yawT-a.yaw),Math.cos(a.yawT-a.yaw));if(a.alive)a.yaw+=dy*(1-Math.exp(-dt*9));g.rotation.y=a.yaw;
 if(a.one){a.oneT+=dt;
  if(a.one==='attack'&&!a.struck&&a.oneT>=c.dur*c.su){a.struck=true;onStrike(a)}
  if(a.oneT>=(a.one==='attack'?c.dur:a.one==='hit'?.45:(a.oneDur||9)))a.one=null}
 if(!a.alive)a.deadT+=dt;
 if(a.pieces){for(const pc of a.pieces){const o=pc.o;if(pc.v.lengthSq()<1e-5&&o.position.y<=pc.rest+1e-4)continue;
   pc.v.y-=3.2*dt;o.position.addScaledVector(pc.v,dt);o.rotation.x+=pc.w.x*dt;o.rotation.y+=pc.w.y*dt;o.rotation.z+=pc.w.z*dt;
   if(o.position.y<pc.rest){o.position.y=pc.rest;pc.v.y=-pc.v.y*.25;pc.v.x*=.5;pc.v.z*=.5;pc.w.multiplyScalar(.4);if(Math.abs(pc.v.y)<.08){pc.v.set(0,0,0);pc.w.set(0,0,0)}}}}
 else{if(c.pose)c.pose(a,t);else if(c.dragon)poseD(a,t);else poseH(a,t);if(a.alive&&a.one==='attack')lunge(a)}
 if(a.flash>0){a.flash=Math.max(0,a.flash-dt*4);const f=a.flash;for(const m of a.std){m.emissive.copy(m.userData.e0).multiplyScalar(m.userData.ei).lerp(FLASH,f*.85);m.emissiveIntensity=1;if(f===0){m.emissive.copy(m.userData.e0);m.emissiveIntensity=m.userData.ei}}}
 // death: fade out (skeleton bones stay on the floor)
 const fadeAt=c.crumble?1e9:c.dragon?2.2:1.7;
 if(!a.alive&&a.deadT>fadeAt&&!a.gone){if(!a.fadeT){a.mats.forEach(m=>{m.transparent=true;m.depthWrite=false})}a.fadeT+=dt;const o=Math.max(0,1-a.fadeT/.8);
  a.mats.forEach(m=>m.opacity=(m.userData.op||1)*o);g.position.y=a.y0-.08*(1-o);if(o<=0){g.visible=false;a.gone=true}}
}
const FLASH=new T.Color(1,.25,.2);
function at2(a,s){const pa=a.path;let i=1;while(i<pa.cum.length-1&&pa.cum[i]<s)i++;const s0=pa.cum[i-1],s1=pa.cum[i],f=s1>s0?(s-s0)/(s1-s0):1;return{x:mix(pa.P[i-1].x,pa.P[i].x,f),z:mix(pa.P[i-1].z,pa.P[i].z,f)}}
function onStrike(a){
 const c=a.cfg;if(!a.host)return;a.group.updateMatrixWorld(true);
 if(c.atk==='slam'){const v=new T.Vector3(0,0,c.r+.12).applyAxisAngle(new T.Vector3(0,1,0),a.yaw).add(a.group.position);a.host(burst('dust',v.x,FY+.02,v.z,1.3))}
 if(!c.ranged||!a.tgt)return;
 const from=new T.Vector3();
 if(a.kind==='mage')a.p.orb.getWorldPosition(from);else if(a.kind==='archer')a.p.bow.getWorldPosition(from);else a.p.puff.getWorldPosition(from);
 const tp=a.tgt.group.position,to=new T.Vector3(tp.x,tp.y+a.tgt.height*.55,tp.z);
 a.host(projectile(c.ranged,from,to));
}

/* ---------- effects ---------- */
const fxm={};
function fxMat(hex,std){const k=hex+(std?'s':'');return fxm[k]||(fxm[k]=std?new T.MeshStandardMaterial({color:col(hex),roughness:.9,flatShading:true}):new T.MeshBasicMaterial({color:col(hex),toneMapped:false}))}
const fxGlow={};
function fxSprite(hex,size){const m=new T.SpriteMaterial({map:glowMap(),color:new T.Color(hex),blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false,opacity:.8});const s=new T.Sprite(m);s.scale.set(size,size,1);return s}
const BURST={hit:{n:7,c:['#fff2c0','#ffd060','#ffffff'],sp:1.3,up:.5,sz:.03,life:.35,gr:2.5},
 magic:{n:10,c:['#9af0ff','#6fd8ff','#ffffff'],sp:1,up:.3,sz:.03,life:.5,gr:0,gl:'#6fd8ff'},
 fire:{n:14,c:['#ff4a12','#ff9a26','#ffd060'],sp:.7,up:.9,sz:.05,life:.6,gr:-.6,gl:'#ff7a20'},
 dust:{n:9,c:['#6a5a80','#4e4060','#8a7aa0'],sp:.9,up:.25,sz:.05,life:.6,gr:.6,std:true,grow:true}};
function burst(kind,x,y,z,s){
 s=s||1;const g=new T.Group();g.position.set(x,y,z);const P=[];const own=[];
 if(kind==='spikes'){const m=fxMat('#b8bcc8',true);for(let i=0;i<7;i++){const an=i/7*PI*2,r=i?.11:0,o=new T.Mesh(GCn4,m);o.position.set(Math.cos(an)*r,0,Math.sin(an)*r);o.scale.set(.025,.001,.025);o.castShadow=true;g.add(o);P.push(o)}
  let t=0;return{group:g,done:false,update(dt){t+=dt;const h=t<.1?t/.1:t<.5?1:Math.max(0,1-(t-.5)/.25);P.forEach((o,i)=>{const hh=Math.max(.001,h*(.22+(i%3)*.04));o.scale.y=hh;o.position.y=hh/2});if(t>.8)this.done=true},dispose(){}}}
 const b=BURST[kind]||BURST.hit;
 for(let i=0;i<b.n;i++){const o=new T.Mesh(b.grow?GIco:GB,fxMat(b.c[i%b.c.length],b.std));o.castShadow=false;const sz=b.sz*s*(.6+Math.random()*.8);o.scale.setScalar(sz);g.add(o);
  const an=Math.random()*PI*2,sp=b.sp*s*(.4+Math.random()*.6);P.push({o,v:new T.Vector3(Math.cos(an)*sp,b.up*s*(.3+Math.random()),Math.sin(an)*sp),life:b.life*(.6+Math.random()*.4),s0:sz})}
 let gl=null;if(b.gl){gl=fxSprite(b.gl,.6*s);own.push(gl.material);g.add(gl)}
 let t=0;return{group:g,done:false,update(dt){t+=dt;let alive=0;
  for(const q of P){const k=1-t/q.life;if(k<=0){q.o.visible=false;continue}alive++;q.o.position.addScaledVector(q.v,dt);q.v.y-=b.gr*dt;q.o.scale.setScalar(q.s0*(b.grow?(1+t*2.5)*k:k));q.o.rotation.x+=dt*6}
  if(gl)gl.material.opacity=Math.max(0,.8*(1-t/.35));if(!alive)this.done=true},dispose(){own.forEach(m=>m.dispose())}};
}
function projectile(kind,from,to){
 const g=new T.Group(),own=[];g.position.copy(from);
 if(kind==='arrow'){const sh=new T.Mesh(GB,fxMat('#8a5a30',true));sh.scale.set(.008,.008,.2);g.add(sh);const hd=new T.Mesh(GCn4,fxMat('#c8ccd8',true));hd.scale.set(.012,.03,.012);hd.rotation.x=PI/2;hd.position.z=.11;g.add(hd);
  for(const r of[0,PI/2]){const f=new T.Mesh(GB,fxMat('#eeeae0',true));f.scale.set(.025,.002,.03);f.rotation.z=r;f.position.z=-.09;g.add(f)}}
 /* ---- enemies: thrown rock, web glob, gaze beam ---- */
 else if(kind==='rock'){const o=new T.Mesh(GIco,fxMat('#7a7064',true));o.scale.set(.07,.06,.065);o.castShadow=true;g.add(o)}
 else if(kind==='web'){const o=new T.Mesh(GIco,fxMat('#f2f2ee'));o.scale.setScalar(.035);g.add(o);for(let i=0;i<3;i++){const f=new T.Mesh(GB,fxMat('#e8e8e0'));f.scale.set(.004,.004,.12);f.rotation.set(i,i*1.3,0);g.add(f)}const s=fxSprite('#ffffff',.25);own.push(s.material);g.add(s)}
 else if(kind==='gaze'){const o=new T.Mesh(GOct,fxMat('#d8ff7a'));o.scale.set(.018,.018,.14);g.add(o);const s=fxSprite('#b0ff4a',.4);own.push(s.material);g.add(s)}
 else{const big=kind==='fire',c1=big?'#ff6a1a':'#6fd8ff',c2=big?'#ffe080':'#e8fcff';
  const o=new T.Mesh(GIco,fxMat(c1));o.scale.setScalar(big?.07:.035);g.add(o);const i=new T.Mesh(GIco,fxMat(c2));i.scale.setScalar(big?.04:.02);g.add(i);const s=fxSprite(c1,big?.7:.35);own.push(s.material);g.add(s)}
 const d=from.distanceTo(to),dur=Math.max(.1,d/(PSPEED[kind]||4)),arcH=kind==='arrow'?d*.1:kind==='rock'?d*.25:kind==='web'?d*.12:kind==='gaze'?0:.03,tmp=new T.Vector3();let t=0;
 const posAt=u=>tmp.copy(from).lerp(to,u).setY(mix(from.y,to.y,u)+arcH*4*u*(1-u));
 return{group:g,done:false,update(dt){t+=dt;const u=Math.min(1,t/dur);const p=posAt(u).clone();g.position.copy(p);
  if(kind==='arrow'||kind==='gaze')g.lookAt(posAt(Math.min(1,u+.05)).clone());else{g.rotation.x+=dt*9;g.rotation.y+=dt*7}
  if(u>=1)this.done=true},dispose(){own.forEach(m=>m.dispose())}};
}

/* ---------- debug: every kind in a row on the current board ---------- */
const ALL=['skeleton','goblin','ogre','troll','dragon','knight','mage','archer'];
function showcase(state){
 const N=G.N,list=[],r=Math.SQRT1_2,gap={skeleton:.3,goblin:.25,ogre:.38,troll:.38,dragon:.75,knight:.3,mage:.3,archer:.3};
 for(const[row,ks]of[[-.7,ALL.slice(0,5)],[.9,ALL.slice(5)]]){let tot=0;ks.forEach(k=>tot+=gap[k]*2);let x=-tot/2;
  for(const k of ks){x+=gap[k];const a=create(k);a.place(N/2+x*r+row*r,N/2-x*r+row*r,PI/4);list.push(a);x+=gap[k]}}
 R3.setActors(list);if(state)list.forEach(a=>a.setState(state));return list;
}
/* ---------- hero classes (core.js HERO_CLASS / CHAINS): tinted + scaled variants of the three hero models. Higher tiers are bigger and brighter.
   look = {kind (base model), tint:[hex,amount], s (scale), halo (glow colour)} ---------- */
const HERO_LOOK={
 warrior:{kind:'knight',tint:['#c0343a',.5],s:.98},knight:{kind:'knight',tint:['#2a58c8',.4],s:1.07},champion:{kind:'knight',tint:['#e8b83a',.55],s:1.2},
 berserker:{kind:'knight',tint:['#a8501a',.7],s:1.14},
 thief:{kind:'archer',tint:['#2c2640',.75],s:.88},rogue:{kind:'archer',tint:['#3a2f58',.8],s:.95},assassin:{kind:'archer',tint:['#0c0810',.92],s:1.04},
 mage:{kind:'mage',s:.98},wizard:{kind:'mage',tint:['#8a3ad0',.55],s:1.08,shot:'fire'},archmage:{kind:'mage',tint:['#f0e4ff',.6],s:1.2,halo:'#c8a0ff',shot:'fire'},
 scout:{kind:'archer',s:.95},archer:{kind:'archer',tint:['#3a8a4a',.5],s:1.04},ranger:{kind:'archer',tint:['#1f6a38',.62],s:1.14},
 priest:{kind:'mage',tint:['#f2eee2',.75],s:.92},cleric:{kind:'mage',tint:['#f4d98a',.6],s:1.02},paladin:{kind:'knight',tint:['#f4e6a8',.6],s:1.12,halo:'#ffe9a0'},archon:{kind:'knight',tint:['#fff6d0',.78],s:1.28,halo:'#fff0b0'}};
function createHero(cls){
 const lk=HERO_LOOK[cls]||{kind:'knight'},a=create(lk.kind);if(lk.tint)a.tint(lk.tint[0],lk.tint[1]);
 if(lk.shot)a.cfg=Object.assign({},a.cfg,{ranged:lk.shot,hitFx:lk.shot});
 const s=lk.s||1;if(s!==1){a.group.scale.setScalar(s);a.height*=s;a.radius*=s}
 if(lk.halo){const g=glow(a,lk.halo,.5*s+.2,.55);g.position.set(0,a.cfg.h*1.18,0);a.group.add(g)}
 a.cls=cls;return a}
return{create,createHero,HERO_LOOK,burst,projectile,showcase,KINDS:ALL.concat(NEWKINDS),NEWKINDS,FY};
})();
