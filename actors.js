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
 GCn4=new T.ConeGeometry(1,1,4),GCn6=new T.ConeGeometry(1,1,6),GIco=new T.IcosahedronGeometry(1,0),GOct=new T.OctahedronGeometry(1,0),GSph=new T.SphereGeometry(1,8,6),GTor=new T.TorusGeometry(1,.09,4,12,PI);
const cl=x=>x<0?0:x>1?1:x,ease=x=>{x=cl(x);return x*x*(3-2*x)},mix=(a,b,f)=>a+(b-a)*f;
let glowTex=null;
function glowMap(){if(glowTex)return glowTex;const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
 g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.3,'rgba(255,255,255,.45)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return glowTex=new T.CanvasTexture(c)}

/* ---------- one draw call per creature ----------
   A builder describes a body as boxes and cones hung in a tree of groups. bake() turns that into ONE skinned mesh: every group is a bone, colours and glow are per vertex.
   The descriptions (materials, small meshes) never reach the GPU; the baked geometry is shared by all creatures of a kind until one is tinted. */
const MC={};
function M(a,hex,o){const k=hex+(o?JSON.stringify(o):'');if(MC[k])return MC[k];
 return MC[k]=new T.MeshStandardMaterial(Object.assign({color:col(hex),roughness:.82,metalness:0,flatShading:true},o||{}))}
function E(a,hex,i){return M(a,hex,{emissive:col(hex),emissiveIntensity:i,roughness:.5})}
function glow(a,hex,size,op){const m=new T.SpriteMaterial({map:glowMap(),color:new T.Color(hex),blending:T.AdditiveBlending,transparent:true,depthWrite:false,opacity:op,toneMapped:false});m.userData.op=op;a.mats.push(m);const s=new T.Sprite(m);s.scale.set(size,size,1);return s}
function add(par,geo,m,sx,sy,sz,x,y,z,rx,ry,rz){const o=new T.Mesh(geo,m);o.scale.set(sx,sy,sz);o.position.set(x,y,z);if(rx||ry||rz)o.rotation.set(rx||0,ry||0,rz||0);par.add(o);return o}
function grp(par,x,y,z){const g=new T.Group();g.position.set(x||0,y||0,z||0);par.add(g);return g}
function bone(par,m,p0,p1,th){const d=new T.Vector3(p1[0]-p0[0],p1[1]-p0[1],p1[2]-p0[2]),L=d.length();const o=add(par,GB,m,L,th,th,(p0[0]+p1[0])/2,(p0[1]+p1[1])/2,(p0[2]+p1[2])/2);o.quaternion.setFromUnitVectors(new T.Vector3(1,0,0),d.normalize());return o}
/* an orb: a bone holding a glowing ball, so it can swell while casting */
function orb(a,par,hex,r,x,y,z){const g=grp(par,x,y,z);g.scale.setScalar(r);g.userData.r=r;add(g,GSph,E(a,hex,2.2),1,1,1,0,0,0);return g}
const IDM=new T.Matrix4(),IDS=[],BAKED={};
function matInfo(m){const c=m.color,e=m.emissive,s=m.emissiveIntensity,lum=(e.r+e.g+e.b)*s;return{c,em:lum>.001?Math.max(e.r,e.g,e.b)*s/Math.max(.02,c.r,c.g,c.b):0,me:m.metalness>.2?Math.min(1,m.metalness*1.5):0}}
function bakeGeo(a,bones){
 const out=[],v=new T.Vector3();
 for(const clear of[false,true]){const P=[],C=[],A=[],I=[],W=[];
  bones.forEach((b,bi)=>{const jt=b.userData.jt,ji=jt?bones.indexOf(jt.g):0;
   for(const o of b.children){if(!o.isMesh||!!o.material.transparent!==clear)continue;o.updateMatrix();
    const g=o.geometry,ix=g.index,p=g.attributes.position,n=ix?ix.count:p.count,q=matInfo(o.material),flip=o.matrix.determinant()<0;
    for(const back of o.material.side===T.DoubleSide?[false,true]:[false])for(let i=0;i<n;i++){const j=flip!==back?i-i%3+[0,2,1][i%3]:i;v.fromBufferAttribute(p,ix?ix.getX(j):j).applyMatrix4(o.matrix);
     const low=jt&&v.y<jt.y;P.push(v.x,low?v.y-jt.y:v.y,v.z);C.push(q.c.r,q.c.g,q.c.b);A.push(q.em,q.me);I.push(low?ji:bi,0,0,0);W.push(1,0,0,0)}}});
  if(!P.length)continue;const g=Look.geo({position:[P,3],color:[C,3],aM:[A,2]});g.setAttribute('skinIndex',new T.BufferAttribute(new Uint8Array(I),4));g.setAttribute('skinWeight',new T.BufferAttribute(new Uint8Array(W),4));
  g.boundingSphere=new T.Sphere(new T.Vector3(0,a.cfg.h*.5,0),a.cfg.h+a.cfg.r+.3);out.push({g,clear})}
 return out}
function bake(a,key){
 const bones=[];a.group.traverse(o=>{if(!o.isMesh&&!o.isSprite&&o!==a.group)bones.push(o)});while(IDS.length<bones.length)IDS.push(IDM);
 const set=BAKED[key]||(BAKED[key]=bakeGeo(a,bones));
 for(const b of bones)for(let i=b.children.length-1;i>=0;i--)if(b.children[i].isMesh)b.remove(b.children[i]);
 a.skel=new T.Skeleton(bones,IDS.slice(0,bones.length));a.skins=[];a.bones=bones;
 for(const s of set){const m=Look.uber(Object.assign({skinning:true},s.clear?{transparent:true,opacity:.55,depthWrite:false}:{}),{rim:a.rim});if(s.clear)m.userData.op=.55;
  const o=new T.SkinnedMesh(s.g,m);o.bind(a.skel,IDM);o.castShadow=!s.clear;o.receiveShadow=!s.clear;a.group.add(o);a.mats.push(m);a.skins.push(o)}
}

/* ---------- humanoid rig: body(bob) > hips > legs(+knees), torso > head, arms(+elbows). Arms/legs hang along -y from their joint; what lies below the knee or elbow bends with it ---------- */
function rigH(a,o){const p=a.p;p.body=grp(a.group);p.hips=grp(p.body,0,o.hipY,0);
 p.legL=grp(p.hips,o.hipX,0,0);p.legR=grp(p.hips,-o.hipX,0,0);p.torso=grp(p.hips);
 p.head=grp(p.torso,0,o.headY,o.headZ||0);p.armL=grp(p.torso,o.shX,o.shY,o.shZ||0);p.armR=grp(p.torso,-o.shX,o.shY,o.shZ||0);
 const j=(g,y)=>{const k=grp(g,0,y,0);g.userData.jt={g:k,y};return k},kn=-(o.kn||o.hipY*.48),el=-(o.el||.075);
 p.knL=j(p.legL,kn);p.knR=j(p.legR,kn);p.elL=j(p.armL,el);p.elR=j(p.armR,el);return p}
/* weapons and shields were hung on the arm: move the ones held below the elbow onto the forearm */
function hold(a){for(const L of[a.p.armL,a.p.armR,a.p.legL,a.p.legR]){const jt=L&&L.userData.jt;if(!jt)continue;for(const o of L.children.slice())if(!o.isMesh&&o!==jt.g&&o.position.y<jt.y){jt.g.add(o);o.position.y-=jt.y}}}

/* ---------- heroes: one body plan, dressed by class ---------- */
const METAL={metalness:.55,roughness:.4};
function bHero(a,S){
 const p=rigH(a,{hipY:.17,hipX:.042,headY:S.body==='robe'?.17:.182,shY:.158,shX:S.body==='plate'?.1:.086});
 const pri=M(a,S.pri),sec=M(a,S.sec),met=M(a,S.met||'#aab4cc',METAL),metD=M(a,S.metD||'#69728a',METAL),trim=M(a,S.trim||'#e8b440',METAL),lea=M(a,S.lea||'#4a2e1e'),skin=M(a,S.skin||'#eab48e'),dark=M(a,'#17101c'),white=M(a,'#f4f0e8');
 p.head.scale.setScalar(S.hs||1.24);
 /* legs */
 for(const L of[p.legL,p.legR]){
  if(S.body==='plate'){add(L,GB,metD,.056,.1,.066,0,-.05,0);add(L,GB,met,.064,.07,.074,0,-.122,.004);add(L,GIco,trim,.02,.02,.016,0,-.085,.036);add(L,GB,metD,.068,.035,.098,0,-.154,.014)}
  else if(S.body==='robe'){add(L,GB,sec,.044,.1,.044,0,-.08,0);add(L,GB,lea,.054,.035,.082,0,-.152,.016)}
  else{add(L,GB,sec,.052,.1,.058,0,-.05,0);add(L,GB,lea,.06,.075,.066,0,-.122,.002);add(L,GB,lea,.064,.03,.092,0,-.155,.015);add(L,GB,trim,.066,.014,.072,0,-.092,.002)}}
 /* body */
 if(S.body==='plate'){add(p.torso,GB,pri,.148,.07,.11,0,.012,0);add(p.torso,GTapUp,met,.098,.13,.072,0,.105,0,0,PI/6);add(p.torso,GB,pri,.088,.17,.014,0,.058,.063);add(p.torso,GB,trim,.09,.014,.018,0,-.02,.063);add(p.torso,GB,lea,.158,.022,.118,0,.034,0);
  add(p.torso,GB,trim,.034,.028,.014,0,.034,.066);add(p.torso,GOct,trim,.024,.032,.012,0,.108,.074);add(p.torso,GC6,metD,.05,.024,.045,0,.168,0)}
 else if(S.body==='robe'){add(p.hips,GTap,pri,.1,.17,.09,0,-.06,0);add(p.hips,GC8,trim,.102,.014,.092,0,-.138,0);add(p.hips,GB,sec,.04,.15,.02,0,-.06,.072,-.14);add(p.torso,GTapUp,pri,.076,.14,.058,0,.075,0,0,PI/6);add(p.torso,GC8,trim,.066,.018,.056,0,.018,0);add(p.torso,GB,sec,.034,.12,.012,0,.082,.05);add(p.torso,GOct,trim,.018,.024,.01,0,.122,.06);
  add(p.torso,GC8,sec,.084,.024,.062,0,.142,0)}
 else if(S.body==='bare'){add(p.torso,GTapUp,skin,.098,.13,.068,0,.1,0,0,PI/6);add(p.torso,GB,skin,.05,.04,.02,.03,.122,.055);add(p.torso,GB,skin,.05,.04,.02,-.03,.122,.055);add(p.torso,GB,lea,.024,.17,.13,0,.095,0,0,0,.72);add(p.torso,GB,pri,.142,.05,.108,0,.012,0);add(p.torso,GB,lea,.15,.024,.114,0,.036,0);add(p.torso,GIco,trim,.024,.024,.014,0,.036,.06);
  add(p.torso,GIco,sec,.105,.034,.075,0,.165,-.008);for(let i=0;i<5;i++)add(p.torso,GCn4,sec,.026,.05,.026,-.08+i*.04,.14,.034,PI)}
 else{add(p.torso,GTapUp,pri,.082,.14,.06,0,.088,0,0,PI/6);add(p.torso,GTap,sec,.092,.07,.074,0,.0,0);add(p.torso,GB,lea,.15,.022,.108,0,.04,0);add(p.torso,GB,trim,.028,.026,.012,0,.04,.056);add(p.torso,GB,lea,.02,.16,.11,.012,.09,0,0,0,.6);add(p.torso,GB,lea,.036,.036,.026,.055,.018,.05)}
 /* arms */
 for(const[A,s]of[[p.armL,1],[p.armR,-1]]){
  if(S.body==='plate'){add(A,GIco,met,.054,.04,.054,s*.01,.012,0);add(A,GB,trim,.05,.01,.062,s*.012,-.012,0);add(A,GB,metD,.044,.08,.048,0,-.045,0);add(A,GB,met,.052,.06,.058,0,-.1,0);add(A,GIco,metD,.027,.026,.028,0,-.145,0)}
  else if(S.body==='robe'){add(A,GTap,pri,.036,.115,.036,0,-.055,0);add(A,GC6,trim,.037,.012,.037,0,-.108,0);add(A,GIco,skin,.022,.022,.022,0,-.13,0)}
  else if(S.body==='bare'){add(A,GIco,skin,.036,.034,.036,0,0,0);add(A,GB,skin,.044,.08,.046,0,-.045,0);add(A,GB,lea,.05,.05,.052,0,-.105,0);add(A,GIco,skin,.025,.024,.025,0,-.145,0)}
  else{add(A,GIco,lea,.036,.026,.038,s*.004,.006,0);add(A,GB,pri,.04,.08,.044,0,-.045,0);add(A,GB,lea,.044,.05,.048,0,-.1,0);add(A,GIco,skin,.021,.021,.021,0,-.138,0)}}
 /* head */
 const h=p.head,H=S.head,face=()=>{add(h,GSph,skin,.05,.052,.05,0,.045,0);add(h,GB,skin,.014,.018,.016,0,.038,.05);for(const s of[1,-1]){add(h,GB,dark,.013,.019,.008,s*.02,.05,.046);add(h,GB,white,.005,.006,.004,s*.02+.003,.055,.051)}if(S.brow!==0)for(const s of[1,-1])add(h,GB,M(a,S.hair||'#4a2a1a'),.02,.006,.01,s*.021,.067,.047,0,0,-s*.25)};
 const hair=M(a,S.hair||'#4a2a1a');
 const beard=(c,l)=>{const b=M(a,c);add(h,GCn6,b,.042,l,.03,0,.028-l/2,.026,PI);add(h,GB,b,.056,.013,.02,0,.03,.046)};
 if(H==='closed'||H==='winged'){add(h,GC8,met,.058,.08,.06,0,.042,0);add(h,GSph,met,.059,.042,.061,0,.082,0);add(h,GB,dark,.092,.014,.014,0,.052,.055);add(h,GB,dark,.01,.034,.012,0,.028,.058);add(h,GB,trim,.012,.026,.124,0,.112,0);add(h,GC8,trim,.061,.01,.063,0,.07,0);
  if(H==='winged')for(const s of[1,-1])for(let i=0;i<3;i++)add(h,GCn4,i?white:trim,.016,.1-i*.02,.008,s*(.07+i*.008),.1-i*.018,-.01-i*.014,-.35,0,-s*(.35+i*.28));
  else{add(h,GCn6,M(a,S.plume||'#d8343c'),.022,.11,.03,0,.145,-.022,-.55);add(h,GCn6,M(a,S.plume||'#d8343c'),.018,.09,.024,0,.115,-.068,-1.7)}}
 else if(H==='open'){face();add(h,GSph,met,.06,.05,.061,0,.068,-.006);add(h,GB,met,.012,.04,.012,0,.05,.054);add(h,GC8,metD,.064,.012,.066,0,.064,-.004);for(const s of[1,-1])add(h,GB,met,.012,.05,.05,s*.05,.036,-.006);add(h,GOct,trim,.012,.028,.012,0,.122,-.006)}
 else if(H==='horned'){face();beard(S.hair,.09);add(h,GSph,metD,.058,.042,.06,0,.072,-.006);add(h,GC8,trim,.061,.012,.063,0,.062,-.004);for(const s of[1,-1]){add(h,GCn6,white,.02,.07,.02,s*.075,.088,0,0,0,-s*1.2);add(h,GCn6,white,.014,.06,.014,s*.108,.125,0,0,0,-s*.15)}add(h,GCn6,hair,.03,.11,.03,0,.03,-.06,-2.6)}
 else if(H==='hood'||H==='mask'){face();if(H==='mask')add(h,GB,sec,.086,.038,.05,0,.026,.025);add(h,GIco,pri,.064,.066,.06,0,.054,-.014);add(h,GCn4,pri,.036,.08,.036,0,.106,-.044,-.7);add(h,GTor,pri,.056,.066,.09,0,.046,.03);add(h,GB,pri,.1,.03,.07,0,.004,-.012);if(S.eyes)for(const s of[1,-1])add(h,GB,E(a,S.eyes,2.4),.018,.009,.008,s*.02,.05,.053)}
 else if(H==='hat'){face();if(S.beard)beard(S.beard,S.beardL||.11);add(h,GC8,sec,.1,.012,.1,0,.085,-.008);add(h,GC8,trim,.064,.018,.064,0,.098,-.008);add(h,GCn6,pri,.064,.12,.064,0,.155,-.012,-.08);add(h,GCn6,pri,.034,.09,.034,0,.225,-.04,-.75);add(h,GOct,trim,.018,.024,.01,0,.122,.052)}
 else if(H==='crown'){face();beard(S.beard||'#f4f0f8',.15);add(h,GSph,hair,.055,.045,.054,0,.062,-.012);add(h,GB,hair,.09,.09,.03,0,.02,-.042);add(h,GC8,trim,.056,.016,.056,0,.092,-.004);for(let i=0;i<6;i++){const an=i*PI/3;add(h,GCn4,i%2?trim:E(a,S.gem||'#c89aff',1.6),.01,.036,.01,Math.sin(an)*.05,.112,Math.cos(an)*.05-.004)}}
 else if(H==='mitre'){face();add(h,GSph,white,.056,.05,.054,0,.052,-.012);add(h,GTap,pri,.058,.1,.03,0,.13,0,0,PI/6);add(h,GCn4,pri,.056,.05,.03,0,.195,0,0,PI/4);add(h,GB,trim,.014,.08,.012,0,.135,.03);add(h,GB,trim,.044,.012,.012,0,.142,.03);add(h,GC8,trim,.06,.014,.046,0,.088,0)}
 else if(H==='veil'){face();add(h,GSph,pri,.06,.058,.058,0,.056,-.014);add(h,GB,pri,.1,.08,.04,0,.008,-.036);add(h,GC8,trim,.061,.009,.059,0,.076,-.012)}
 else if(H==='cap'){face();add(h,GSph,hair,.054,.045,.053,0,.056,-.012);add(h,GCn4,pri,.075,.05,.09,0,.098,.0,0,PI/4);add(h,GB,sec,.1,.014,.12,0,.078,.006);add(h,GB,M(a,S.plume||'#e8503a'),.006,.08,.024,.04,.125,-.03,-.7,0,-.3)}
 else if(H==='stag'){face();add(h,GIco,pri,.064,.064,.06,0,.056,-.014);add(h,GB,pri,.1,.05,.06,0,.006,-.02);add(h,GCn4,pri,.036,.07,.036,0,.104,-.044,-.7);for(const s of[1,-1]){bone(h,white,[s*.03,.1,-.01],[s*.075,.165,-.02],.01);bone(h,white,[s*.075,.165,-.02],[s*.066,.215,-.01],.008);bone(h,white,[s*.06,.142,-.018],[s*.1,.16,.0],.007);bone(h,white,[s*.075,.165,-.02],[s*.115,.195,-.02],.007)}}
 else{face();add(h,GSph,hair,.056,.05,.055,0,.06,-.014);add(h,GB,hair,.09,.06,.03,0,.03,-.04);if(S.circlet)add(h,GC8,trim,.054,.01,.054,0,.074,-.004)}
 /* back */
 if(S.cape){const c=p.cape=grp(p.torso,0,.155,-.052),m=M(a,S.cape),d=M(a,S.capeIn||S.cape),n=S.capeL||.25;add(c,GTap,m,.1,n*.5,.018,0,-n*.25,0,0,PI/6);const c2=p.cape2=grp(c,0,-n*.5,0);add(c2,GTap,m,.125,n*.5,.02,0,-n*.25,0,0,PI/6);add(c2,GB,trim,.2,.012,.03,0,-n*.49,0);add(c,GB,d,.16,.03,.05,0,.004,.02)}
 if(S.quiver){add(p.torso,GC6,lea,.026,.16,.026,.035,.105,-.078,0,0,.35);add(p.torso,GC6,trim,.028,.012,.028,.01,.172,-.078,0,0,.35);for(let i=0;i<4;i++)add(p.torso,GB,i%2?M(a,S.plume||'#e8503a'):white,.014,.036,.005,-.022+i*.014,.2-i*.006,-.078+((i%2)-.5)*.014,0,0,.35)}
 if(S.wings){p.hwing=[];for(const s of[1,-1]){const w=grp(p.torso,s*.03,.14,-.055);p.hwing.push(w);for(let i=0;i<6;i++){const m=i<2?trim:white;add(w,GB,m,.034,.2-i*.018,.008,s*(.045+i*.026),.07-i*.045,-.01-i*.004,0,0,-s*(.5+i*.24))}}}
 if(S.scarf){const c=M(a,S.scarf);add(p.torso,GC8,c,.052,.034,.048,0,.17,0);const t0=p.cape=grp(p.torso,.02,.165,-.045);add(t0,GB,c,.03,.12,.01,0,-.06,0);const t1=p.cape2=grp(t0,0,-.12,0);add(t1,GB,c,.026,.12,.01,0,-.06,0)}
 /* hands */
 const blade=(arm,len,w,m,rx)=>{const g=grp(arm,0,-.145,.012);g.rotation.x=rx===undefined?-.25:rx;add(g,GB,lea,.016,.016,.06,0,0,0);add(g,GB,trim,w*3.6,.016,.018,0,0,.034);add(g,GIco,trim,.014,.014,.014,0,0,-.036);add(g,GB,m,w,.009,len,0,0,.04+len/2);add(g,GCn4,m,w*.72,w*1.7,.0065,0,0,.04+len+w*.8,PI/2);return g};
 const bright=M(a,'#e6eaf6',{metalness:.7,roughness:.3});
 if(S.wpn==='sword')blade(p.armR,S.len||.21,.024,bright);
 else if(S.wpn==='great')blade(p.armR,S.len||.3,.038,S.glowW?E(a,S.glowW,1.3):bright,-.5);
 else if(S.wpn==='dagger'||S.wpn==='daggers'){blade(p.armR,.1,.018,S.glowW?E(a,S.glowW,.9):bright,-.35);if(S.wpn==='daggers')blade(p.armL,.1,.018,S.glowW?E(a,S.glowW,.9):bright,-.35)}
 else if(S.wpn==='axes')for(const A of[p.armR,p.armL]){const g=grp(A,0,-.145,.012);g.rotation.x=-.45;add(g,GC6,lea,.011,.24,.011,0,0,.07,PI/2);add(g,GB,metD,.02,.03,.05,0,0,.165);add(g,GB,bright,.01,.1,.055,0,.05,.165,0,0,0);add(g,GCn4,bright,.06,.05,.008,0,.105,.165,0,PI/2)}
 else if(S.wpn==='mace'||S.wpn==='hammer'){const g=grp(p.armR,0,-.145,.012);g.rotation.x=-.4;add(g,GC6,lea,.012,.22,.012,0,0,.07,PI/2);if(S.wpn==='hammer'){add(g,GB,met,.07,.13,.075,0,0,.2);add(g,GB,trim,.074,.02,.08,0,.045,.2);add(g,GB,trim,.074,.02,.08,0,-.045,.2)}else{p.orb=orb(a,g,S.orb||'#ffd86a',.034,0,0,.2);for(let i=0;i<5;i++){const an=i*PI*.4;add(g,GB,trim,.012,.034,.05,Math.sin(an)*.036,Math.cos(an)*.036,.2,0,0,-an)}}}
 else if(S.wpn==='staff'){const g=p.staff=grp(p.armR,0,-.135,.0),wd=M(a,S.wood||'#6b4428');add(g,GC6,wd,.011,.42,.011,0,.05,0);add(g,GC6,trim,.016,.02,.016,0,.23,0);
  if(S.sun){for(let i=0;i<8;i++){const an=i*PI/4;add(g,GCn4,trim,.01,.036,.008,Math.sin(an)*.052,.3+Math.cos(an)*.052,0,0,0,-an)}add(g,GC8,trim,.042,.012,.042,0,.3,0,PI/2)}else for(let i=0;i<3;i++){const an=i*2.1;add(g,GCn4,S.sharp?trim:wd,.01,.07,.01,Math.cos(an)*.03,.28,Math.sin(an)*.03,Math.sin(an)*.35,0,-Math.cos(an)*.35)}
  p.orb=orb(a,g,S.orb,.034*(S.big||1),0,.3,0)}
 else if(S.wpn==='bow'){const r=S.bow||.16,b=p.bow=grp(p.armL,0,-.14,.0),wd=M(a,S.wood||'#8a5a30');add(b,GTor,wd,r,r,r,0,-.02,0,0,PI/2,PI);add(b,GB,white,.003,.003,r*2,0,-.0,0);add(b,GB,trim,.018,.018,.04,0,-.02-r,0);for(const s of[1,-1])add(b,GIco,trim,.012,.012,.012,0,-.01,s*r)}
 if(p.orb){const gl=glow(a,S.orb||'#ffd86a',.3,.6);gl.scale.setScalar(.3);p.orb.parent.add(gl);gl.position.copy(p.orb.position);p.orbGlow=gl}
 if(S.off==='kite'||S.off==='round'||S.off==='tower'){const g=grp(p.armL,.034,-.11,.03);g.rotation.y=.35;
  if(S.off==='round'){add(g,GC8,M(a,'#7a4e2c'),.082,.018,.082,0,0,0,PI/2);add(g,GC8,met,.086,.01,.086,0,0,-.004,PI/2);add(g,GIco,met,.026,.026,.02,0,0,.012);add(g,GB,pri,.03,.15,.004,0,0,.01)}
  else{const w=S.off==='tower'?.13:.12,q=S.off==='tower'?.21:.15;add(g,GB,trim,w,q,.018,0,0,0);add(g,GB,pri,w-.022,q-.022,.024,0,0,.004);add(g,GCn4,trim,w*.52,.055,.013,0,-q/2-.026,0,PI,PI/4);add(g,GOct,S.emblem?E(a,S.emblem,.9):trim,.032,.042,.012,0,.01,.018)}}
 else if(S.off==='book'){const g=grp(p.armL,0,-.14,.035);g.rotation.x=-.5;add(g,GB,sec,.09,.014,.07,0,0,0);add(g,GB,white,.08,.018,.06,0,.006,0);add(g,GB,trim,.012,.02,.072,0,0,0)}
 if(S.moons){p.moons=[];for(let i=0;i<3;i++)p.moons.push(orb(a,p.body,['#c89aff','#7ae0ff','#ffd86a'][i],.02,0,.4,0))}
}
function xHero(a,t,i,w){const p=a.p,s=a.seed;
 if(p.cape){p.cape.rotation.x=.1+.5*w+.05*Math.sin(t*1.7+s);p.cape.rotation.z=.05*Math.sin(a.walkPh)*w;if(p.cape2)p.cape2.rotation.x=.05+.22*w+.09*Math.sin(t*2.1+s-1)+.12*w*Math.sin(a.walkPh*2)}
 if(p.hwing)p.hwing.forEach((g,k)=>{const sg=k?-1:1;g.rotation.set(0,sg*(.35+.12*Math.sin(t*1.8+s)),sg*(.05+.1*Math.sin(t*1.8+s)+.15*w))});
 if(p.moons)p.moons.forEach((g,k)=>{const an=t*1.3+k*2.094;g.position.set(Math.cos(an)*.17,.36+.03*Math.sin(t*2+k*2),Math.sin(an)*.17)});
 if(a.halo){a.halo.material.opacity=(.42+.1*Math.sin(t*2.4+s))*(a.fadeK===undefined?1:a.fadeK)}}
function bSkeleton(a){
 const p=rigH(a,{hipY:.18,hipX:.04,headY:.205,shY:.17,shX:.085,el:.085,kn:.09});
 const bn=M(a,'#e6dcc2'),bd=M(a,'#c8b994'),dark=M(a,'#120a10'),eye=E(a,'#7dff9a',3),rust=M(a,'#9a7050',{metalness:.4,roughness:.6}),rag=M(a,'#4a3a5a');
 for(const L of[p.legL,p.legR]){add(L,GC6,bn,.014,.09,.014,0,-.045,0);add(L,GIco,bd,.02,.02,.02,0,-.09,0);add(L,GC6,bn,.012,.075,.012,0,-.13,0);add(L,GB,bd,.035,.018,.062,0,-.171,.016)}
 add(p.hips,GB,bd,.1,.04,.05,0,0,0);add(p.hips,GB,rag,.08,.06,.012,0,-.02,.03);
 add(p.torso,GC6,bd,.014,.18,.014,0,.09,-.02);for(let i=0;i<4;i++)add(p.torso,GB,bn,.09+i*.012,.016,.07,0,.08+i*.028,0);add(p.torso,GB,bd,.016,.1,.01,0,.11,.036);add(p.torso,GB,bn,.17,.02,.03,0,.17,-.005);
 add(p.head,GIco,bn,.06,.062,.065,0,.05,0);add(p.head,GB,dark,.022,.022,.012,.023,.055,.058);add(p.head,GB,dark,.022,.022,.012,-.023,.055,.058);add(p.head,GB,dark,.012,.016,.01,0,.03,.063);
 add(p.head,GB,eye,.012,.009,.006,.023,.055,.064);add(p.head,GB,eye,.012,.012,.006,-.023,.055,.064);
 const jaw=grp(p.head,0,.012,.0);p.jaw=jaw;add(jaw,GB,bd,.07,.022,.065,0,-.012,.02);add(jaw,GB,bn,.05,.01,.01,0,.002,.05);
 for(const A of[p.armL,p.armR]){add(A,GIco,bd,.018,.018,.018,0,0,0);add(A,GC6,bn,.011,.08,.011,0,-.04,0);add(A,GIco,bd,.015,.015,.015,0,-.085,0);add(A,GC6,bn,.01,.07,.01,0,-.12,0);add(A,GB,bd,.025,.025,.022,0,-.16,0)}
 const sw=grp(p.armR,0,-.16,.01);sw.rotation.x=-.25;add(sw,GB,M(a,'#3a2418'),.016,.016,.045,0,0,0);add(sw,GB,rust,.07,.014,.016,0,0,.025);add(sw,GB,rust,.022,.008,.17,0,0,.115);add(sw,GB,dark,.01,.009,.02,.008,0,.13);helmSk(a,p);add(p.torso,GC6,bd,.016,.07,.016,0,.2,-.008);
}
function helmSk(a,p){p.head.scale.setScalar(1.18);const ir=M(a,'#7a6a62',{metalness:.45,roughness:.5});add(p.head,GSph,ir,.068,.04,.07,0,.088,-.004);add(p.head,GC8,ir,.072,.012,.074,0,.076,-.004);add(p.head,GCn4,ir,.012,.04,.012,0,.135,-.004);
 const g=grp(p.armL,.03,-.13,.02);g.rotation.y=.4;add(g,GC8,M(a,'#5a3a24'),.072,.016,.072,0,0,0,PI/2);add(g,GC8,ir,.076,.009,.076,0,0,-.005,PI/2);add(g,GIco,ir,.022,.022,.016,0,0,.012);add(g,GB,M(a,'#7dff9a',{emissive:col('#3aff7a'),emissiveIntensity:.5}),.05,.012,.004,0,.0,.01,0,0,.8)}
function bGoblin(a){
 const p=rigH(a,{hipY:.1,hipX:.035,headY:.125,shY:.11,shX:.07,el:.05});
 const sk=M(a,'#6fae4a'),skd=M(a,'#4f8a36'),rag=M(a,'#7a4a2a'),dark=M(a,'#140c10'),eye=E(a,'#ffd23a',1.6),steel=M(a,'#c8ccd8',{metalness:.6,roughness:.35}),gold=E(a,'#ffc23a',.5),wh=M(a,'#f2ecd8');
 for(const L of[p.legL,p.legR]){add(L,GB,sk,.035,.07,.04,0,-.04,0);add(L,GB,skd,.045,.025,.072,0,-.087,.016)}
 add(p.torso,GIco,sk,.068,.062,.058,0,.06,0);add(p.torso,GB,rag,.1,.05,.08,0,.005,0);add(p.torso,GB,rag,.02,.12,.075,.02,.07,0,0,0,.7);
 add(p.head,GIco,sk,.078,.068,.075,0,.06,0);
 for(const s of[1,-1]){add(p.head,GCn4,sk,.028,.13,.016,s*.1,.075,-.01,0,0,-s*PI/2+s*.25);add(p.head,GB,eye,.024,.02,.01,s*.03,.075,.07);add(p.head,GB,dark,.008,.012,.006,s*.03,.075,.076)}
 add(p.head,GCn4,skd,.02,.07,.02,0,.05,.09,PI/2);add(p.head,GB,dark,.05,.01,.01,0,.025,.07);add(p.head,GCn4,wh,.006,.014,.006,.014,.032,.074);
 for(const A of[p.armL,p.armR]){add(A,GB,sk,.03,.09,.032,0,-.045,0);add(A,GIco,skd,.02,.02,.02,0,-.095,0)}
 const dg=grp(p.armR,0,-.1,.01);dg.rotation.x=-.4;add(dg,GB,rag,.012,.012,.03,0,0,0);add(dg,GB,steel,.014,.005,.08,0,0,.055);
 p.head.scale.setScalar(1.12);add(p.head,GTapUp,rag,.066,.04,.066,0,.115,-.006);add(p.head,GCn4,rag,.03,.07,.03,.03,.14,-.03,-.5,0,-.7);const coin=p.coin=grp(p.armL,0,-.115,.012);coin.rotation.x=PI/2;add(coin,GC8,gold,.026,.008,.026,0,0,0);
}
function bOgre(a){
 const p=rigH(a,{hipY:.27,hipX:.085,headY:.37,shY:.3,shX:.19,headZ:.03,el:.15});
 const sk=M(a,'#c48a5c'),skd=M(a,'#9a6440'),cloth=M(a,'#5a3a24'),belt=M(a,'#3a2418'),dark=M(a,'#140c10'),wh=M(a,'#efe6cc'),wood=M(a,'#6b4428'),iron=M(a,'#5a5662',{metalness:.5,roughness:.5});
 for(const L of[p.legL,p.legR]){add(L,GB,sk,.11,.14,.12,0,-.07,0);add(L,GB,skd,.1,.1,.105,0,-.18,.005);add(L,GB,skd,.12,.05,.15,0,-.245,.025)}
 add(p.torso,GIco,sk,.2,.19,.18,0,.14,.02);add(p.torso,GIco,sk,.19,.14,.14,0,.28,-.01);add(p.torso,GB,dark,.02,.02,.01,0,.13,.195);
 add(p.torso,GB,cloth,.22,.1,.2,0,.01,0);add(p.torso,GC8,belt,.2,.04,.18,0,.06,.0);add(p.torso,GIco,wh,.03,.03,.02,0,.06,.18);
 add(p.head,GIco,sk,.085,.08,.085,0,.06,0);add(p.head,GB,skd,.15,.03,.06,0,.09,.045);add(p.head,GB,dark,.02,.014,.01,.03,.075,.075);add(p.head,GB,dark,.02,.014,.01,-.03,.075,.075);
 add(p.head,GIco,skd,.026,.022,.026,0,.055,.085);add(p.head,GCn4,wh,.011,.04,.011,.035,.03,.07);add(p.head,GCn4,wh,.011,.04,.011,-.035,.03,.07);
 for(const s of[1,-1])add(p.head,GB,sk,.03,.04,.02,s*.085,.07,0);add(p.head,GCn6,cloth,.022,.08,.022,0,.15,-.01,-.4);add(p.torso,GIco,iron,.075,.05,.085,.19,.33,0,0,0,-.3);for(const z of[-.03,.03])add(p.torso,GCn4,wh,.016,.06,.016,.215,.385,z,0,0,-.35);add(p.torso,GB,belt,.03,.42,.02,0,.2,.17,-.15,0,.75);
 for(const A of[p.armL,p.armR]){add(A,GIco,sk,.07,.07,.07,0,0,0);add(A,GB,sk,.09,.14,.09,0,-.08,0);add(A,GB,skd,.1,.13,.1,0,-.2,0);add(A,GIco,sk,.06,.055,.06,0,-.29,0)}
 const cb=grp(p.armR,0,-.3,.02);cb.rotation.x=1.17;add(cb,GTapUp,wood,.055,.3,.055,0,.14,0);for(let i=0;i<4;i++){const an=i*PI/2;add(cb,GCn4,iron,.014,.04,.014,Math.cos(an)*.05,.24,Math.sin(an)*.05,Math.sin(an)*PI/2,0,-Math.cos(an)*PI/2)}
}
function bTroll(a){
 const p=rigH(a,{hipY:.25,hipX:.09,headY:.3,shY:.3,shX:.17,headZ:.07,el:.18});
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
 p.puff=grp(hd,0,-.03,.3);
 const tail=p.tail=[];let par=tor,z0=-.36;const bx=[-.6,.12,.12,.12,.15,.15];
 for(let i=0;i<6;i++){const g=grp(par,0,i?0:.02,i?-.14:z0);g.rotation.x=g.userData.bx=bx[i];const w=.15-i*.018;add(g,GB,red,w,w*.85,.16,0,0,-.07);add(g,GCn4,horn,.018,.05,.018,0,w*.45,-.07,-.5);tail.push(g);par=g}
 add(par,GOct,redD,.09,.02,.11,0,0,-.18);
 p.wings=[];for(const s of[1,-1]){const w=grp(tor,s*.12,.17,.08);p.wings.push(w);
  const P=[[0,0,.06],[.36,.06,.02],[.72,.02,-.14],[.56,0,-.4],[.32,0,-.44],[0,0,-.24]],c=[.06,0,-.1];
  bone(w,wb,[0,0,.04],P[1],.04);bone(w,wb,P[1],P[2],.03);bone(w,wb,P[1],P[3],.02);bone(w,wb,P[1],P[4],.02);add(w,GCn4,horn,.015,.05,.015,s*.74,.03,-.15,0,0,-s*PI/2);
  for(const q of P)q[0]*=s;c[0]*=s;w.children.forEach(o=>{if(o.isMesh&&o.geometry===GB){o.position.x*=s;if(s<0){const e=new T.Euler().setFromQuaternion(o.quaternion);o.quaternion.setFromEuler(new T.Euler(e.x,-e.y,-e.z))}}});
  const pos=[];for(let i=0;i<P.length-1;i++)pos.push(...c,...P[i],...P[i+1]);const mg=new T.BufferGeometry();mg.setAttribute('position',new T.Float32BufferAttribute(pos,3));mg.computeVertexNormals();mg.userData.own=true;
  const mm=new T.Mesh(mg,wm);w.add(mm);w.scale.setScalar(.95)}
}

/* ---------- per-kind config ---------- */
const KIND={
 knight:{build:a=>bHero(a,HERO_LOOK.knight.S),extra:xHero,hero:true,h:.47,r:.11,atk:'slash',dur:.75,su:.55,cad:13,bob:.016,armZ:.12,armLx:-.5,armRx:-.15,hunch:0,look:.3,speed:1.5,hitFx:'hit',fall:-1},
 mage:{build:a=>bHero(a,HERO_LOOK.mage.S),extra:xHero,hero:true,h:.5,r:.1,atk:'cast',ranged:'bolt',dur:.9,su:.6,cad:12,bob:.014,armZ:.1,armLx:-.1,armRx:-.35,hunch:0,look:.35,speed:1.5,hitFx:'magic',fall:-1},
 archer:{build:a=>bHero(a,HERO_LOOK.archer.S),extra:xHero,hero:true,h:.45,r:.1,atk:'shoot',ranged:'arrow',dur:.9,su:.68,cad:13,bob:.016,armZ:.1,armLx:-.15,armRx:-.1,hunch:.05,look:.5,speed:1.5,hitFx:'hit',fall:1},
 skeleton:{build:bSkeleton,h:.5,r:.1,atk:'slash',dur:.75,su:.55,cad:11,bob:.02,armZ:.16,armLx:-.2,armRx:-.2,hunch:.08,look:.4,speed:1.3,hitFx:'hit',crumble:true},
 goblin:{build:bGoblin,h:.34,r:.09,atk:'stab',dur:.5,su:.5,cad:16,bob:.02,armZ:.25,armLx:-.4,armRx:-.3,hunch:.28,look:.2,speed:1.5,hitFx:'hit',fall:-1,fidget:true},
 ogre:{build:bOgre,h:.8,r:.22,atk:'slam',dur:1.05,su:.6,cad:7,bob:.03,armZ:.18,armLx:-.1,armRx:-.25,hunch:.12,look:.25,speed:.95,hitFx:'dust',fall:1},
 troll:{build:bTroll,h:.85,r:.22,atk:'slam',dur:.95,su:.58,cad:7,bob:.035,armZ:.14,armLx:-.2,armRx:-.2,hunch:.45,look:.3,speed:1,hitFx:'dust',fall:1},
 dragon:{build:bDragon,dragon:true,h:.8,r:.45,atk:'breath',ranged:'fire',dur:1.3,su:.55,cad:7,speed:.9,hitFx:'fire'}};
/* ---- enemies: the newer minion kinds (enemies.js). Humanoids reuse rigH + poseH (with a per-kind c.extra), beasts/blobs/chests use rigQ + poseQ ---- */
function memb(a,par,P,c,m,s){const pos=[],Q=P.map(q=>[q[0]*s,q[1],q[2]]),C=[c[0]*s,c[1],c[2]];for(let i=0;i<Q.length-1;i++)pos.push(...C,...Q[i],...Q[i+1]);
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals();g.userData.own=true;const o=new T.Mesh(g,m);par.add(o);return o}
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
 add(p.torso,GIco,bn,.05,.05,.055,.08,-.12,.05);add(p.torso,GB,steel,.02,.012,.3,-.06,-.05,-.02,.3,.6,.4); /* swallowed gear: a helmet, a round shield, a boot and a gauntlet */
 const lea=M(a,'#6b4428'),dk=M(a,'#1a141c');add(p.torso,GSph,steel,.075,.065,.08,-.1,.1,.1);add(p.torso,GB,dk,.09,.014,.02,-.1,.085,.175);add(p.torso,GCn6,M(a,'#d8343c'),.02,.08,.03,-.1,.17,.07,-.5);
 add(p.torso,GC8,lea,.1,.02,.1,.11,.04,-.08,1.1,0,.5);add(p.torso,GIco,steel,.03,.03,.03,.12,.06,-.065);add(p.torso,GB,lea,.05,.1,.05,-.13,-.12,.1,.3,0,.2);add(p.torso,GB,lea,.05,.03,.1,-.135,-.17,.13,.3,0,.2);add(p.torso,GB,steel,.05,.08,.045,.14,.14,.12,.4,.3,-.6);
 for(let i=0;i<5;i++)add(p.torso,GC8,gold,.025,.006,.025,-.1+i*.05,-.2+i*.03,-.1+(i%2)*.12,.4*i,0,.3);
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
  if(a.one==='cheer'){p.body.position.y+=.08*Math.abs(Math.sin(a.oneT*7))*sv;p.head.rotation.x-=.4*sv}
  else if(a.one==='poke'||a.one==='warm')p.head.rotation.x+=.5*sv+.08*Math.sin(a.oneT*9)*sv;else p.head.rotation.y+=Math.sin(a.oneT*2.4)*.7*sv}
 if(c.extra)c.extra(a,t,i,w);
 if(!a.alive){const f=ease(a.deadT/.7);
  if(q.wob){p.body.scale.set(1+.4*f,Math.max(.05,1-.9*f),1+.4*f);p.body.position.y=0}
  else{p.body.rotation.z=1.5*f;if(q.hover)p.body.position.y=mix(p.body.position.y,.03,f);if(p.jaw)p.jaw.rotation.x=q.lid?-1.1*f:.4*f;p.legs.forEach(l=>{l.rotation.x*=1-f})}}
}
function bImp(a){
 const p=rigH(a,{hipY:.1,hipX:.032,headY:.118,shY:.105,shX:.065,el:.045});p.wings=[];p.tail=[];p.head.scale.setScalar(1.12);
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
 const p=rigH(a,{hipY:.26,hipX:.08,headY:.36,shY:.3,shX:.17,headZ:.04,el:.14});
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
/* ---- the enemy types Murk, Beasts, Horde and Dragons (enemies.js THEMES) ---- */
/* Murk is residue, not animals: slimes have no faces, only what they swallowed */
function bBlob(a,o){
 const p=a.p,r=o.r;p.body=grp(a.group);p.torso=grp(p.body,0,r*.62,0);p.head=grp(p.torso);p.legs=[];p.tail=[];p.wings=[];p.junk=[];
 const jel=M(a,o.c,{transparent:true,opacity:.55,depthWrite:false,roughness:.12,emissive:col(o.g),emissiveIntensity:.4}),core=M(a,o.d,{roughness:.35}),rimM=M(a,o.g,{roughness:.3}),bub=E(a,o.b,.35),bn=M(a,'#e6dcc2'),steel=M(a,'#8a8c96',{metalness:.6,roughness:.4});
 add(p.torso,GSph,jel,r,r*.78,r,0,0,0);add(p.torso,GSph,core,r*.66,r*.5,r*.66,0,-r*.18,0);add(p.torso,GC8,rimM,r*1.16,r*.12,r*1.16,0,-r*.56,0);
 for(let i=0;i<5;i++){const an=i*1.257+r;add(p.torso,GIco,core,r*.34,r*.16,r*.34,Math.sin(an)*r*.92,-r*.5,Math.cos(an)*r*.92)}
 for(let i=0;i<(o.n||6);i++){const an=i*2.4,k=.45+.4*((i*37%10)/10),j=grp(p.torso,Math.sin(an)*r*k,r*(-.1+.5*((i*53%10)/10)),Math.cos(an)*r*k);j.userData.y=j.position.y;p.junk.push(j);
  const s=r*(.1+.05*(i%3));if(i%3===0)add(j,GIco,bub,s,s,s,0,0,0);else if(i%3===1){add(j,GC6,bn,s*.35,s*3,s*.35,0,0,0,i,0,.8);add(j,GIco,bn,s*.55,s*.55,s*.55,0,0,0)}else add(j,GB,steel,s*1.7,s*.4,s*2.4,0,0,0,.5,i,.3)}
 if(o.big){const h=grp(p.torso,r*.1,r*.18,r*.3);p.junk.push(h);h.userData.y=h.position.y;add(h,GSph,bn,r*.17,r*.17,r*.18,0,0,0);for(const s of[1,-1])add(h,GB,M(a,'#120a10'),r*.06,r*.07,r*.03,s*r*.06,r*.02,r*.165);
  for(let i=0;i<4;i++){const an=i*1.7+.4;add(p.torso,GSph,rimM,r*.2,r*.14,r*.2,Math.sin(an)*r*.72,r*.42,Math.cos(an)*r*.62)}}}
function xBlob(a,t){const p=a.p;p.junk.forEach((g,k)=>{g.position.y=g.userData.y+.05*a.cfg.r*Math.sin(t*1.7+k*1.9+a.seed);g.rotation.y=t*.5+k})}
function bGloom(a){
 const p=rigQ(a,{y:.02,hy:.17,hz:0});p.wisp=[];
 const sh=M(a,'#0d0a14',{roughness:1}),sh2=M(a,'#1c1530',{transparent:true,opacity:.55,depthWrite:false}),eye=E(a,'#cfe0ff',1.6);
 add(p.torso,GCn6,sh,.075,.2,.07,0,.1,0);add(p.torso,GCn6,sh2,.12,.24,.11,0,.12,0);add(p.head,GIco,sh,.055,.055,.05,0,0,0);
 for(let i=0;i<5;i++){const an=i*1.257,g=grp(p.torso,Math.sin(an)*.055,.06+.03*(i%2),Math.cos(an)*.05);g.userData.r=[Math.cos(an)*.75,-Math.sin(an)*.75];p.wisp.push(g);add(g,GCn4,i%2?sh:sh2,.026,.17,.026,0,.08,0)}
 for(const s of[1,-1])add(p.head,GB,eye,.012,.02,.006,s*.02,.008,.047)}
function xGloom(a,t){a.p.wisp.forEach((g,k)=>{g.rotation.set(g.userData.r[0]*(.6+.35*Math.sin(t*5+k*1.4+a.seed)),0,g.userData.r[1]*(.6+.35*Math.sin(t*4.3+k*2+a.seed)))});a.p.head.position.y=.17+.02*Math.sin(t*3+a.seed)}
function bDust(a){
 const p=rigQ(a,{y:0,hy:0,hz:0});p.rings=[];const d1=M(a,'#b8a888',{transparent:true,opacity:.55,depthWrite:false}),d2=M(a,'#8a7a62'),bn=M(a,'#e6dcc2'),dark=M(a,'#140c10');
 for(let i=0;i<6;i++){const g=grp(p.torso,0,.05+i*.085,0),r=.05+i*.03;p.rings.push(g);add(g,GTapUp,d1,r*1.2,.1,r*1.2,0,0,0);
  for(let k=0;k<3;k++){const an=k*2.094+i;add(g,GB,k%2?bn:d2,.022,.02,.05+.02*(i%3),Math.sin(an)*r*1.25,.01*k,Math.cos(an)*r*1.25,0,an+PI/2,.4)}}
 const sk=grp(p.rings[5],.09,.02,.13);add(sk,GIco,bn,.05,.052,.055,0,0,0);for(const s of[1,-1])add(sk,GB,dark,.016,.018,.01,s*.018,.004,.048);add(sk,GB,bn,.04,.02,.03,0,-.045,.02)}
function xDust(a,t,i,w){a.p.rings.forEach((g,k)=>{g.rotation.y=t*(7-k*.6)+k;g.position.x=.02*k*Math.sin(t*2.4+k*.7+a.seed)*(1+w);g.position.z=.018*k*Math.cos(t*2.1+k*.6+a.seed)})}
function bDrip(a){
 const p=rigQ(a,{y:.1,hy:0,hz:0});p.junk=[];const oz=M(a,'#141a22',{roughness:.12}),oz2=M(a,'#26343a',{roughness:.15}),jel=M(a,'#3a5058',{transparent:true,opacity:.5,depthWrite:false}),gl=E(a,'#7aa8b0',.8);
 add(p.torso,GSph,oz,.13,.1,.13,0,0,0);add(p.torso,GSph,jel,.16,.12,.16,0,.01,0);add(p.torso,GCn6,oz,.06,.16,.06,0,.12,0);
 for(let i=0;i<6;i++){const an=i*1.047,L=.07+.05*(i%3);add(p.torso,GCn4,i%2?oz2:oz,.03,L,.03,Math.sin(an)*.1,-.05-L*.35,Math.cos(an)*.1,PI);if(i%2)add(p.torso,GIco,oz2,.035,.025,.035,Math.sin(an)*.13,-.04,Math.cos(an)*.13)}
 for(let i=0;i<3;i++)add(p.torso,GIco,gl,.012,.012,.012,(i-1)*.05,.03+.02*(i%2),.1);
 p.hang=grp(p.torso);add(p.hang,GC6,oz,.035,.2,.035,0,.2,0);add(p.hang,GC8,oz2,.13,.03,.13,0,.28,0);add(p.hang,GCn6,oz,.022,.2,.022,.01,-.2,0,PI)} // stuck to the ceiling, stretched and dripping
function xDrip(a){const h=a.awake===false&&a.alive,g=a.p.hang;g.scale.setScalar(h?1:.001)}
/* the Blind Hunter: pale, hunched, no eyes, arms to the floor; a pool of darkness follows it (a flat disc that is not part of the baked body) */
let darkTex=null;
function darkMap(){if(darkTex)return darkTex;const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(3,2,8,.95)');g.addColorStop(.55,'rgba(3,2,8,.7)');g.addColorStop(1,'rgba(3,2,8,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return darkTex=new T.CanvasTexture(c)}
const GPl=new T.PlaneGeometry(1,1);
function bHunter(a){
 const p=rigH(a,{hipY:.27,hipX:.075,headY:.3,shY:.29,shX:.185,headZ:.15,el:.2});
 const pl=M(a,'#cfc8c4'),pd=M(a,'#9a9098'),cr=M(a,'#4a4252'),mouth=M(a,'#1a0a12'),tooth=M(a,'#efe6d8');
 for(const L of[p.legL,p.legR]){add(L,GB,pl,.095,.15,.1,0,-.07,0);add(L,GB,pd,.08,.12,.085,0,-.185,.005);add(L,GB,pl,.11,.045,.15,0,-.248,.025)}
 add(p.torso,GIco,pl,.17,.16,.15,0,.1,0);add(p.torso,GIco,pl,.22,.15,.17,0,.27,.02);add(p.torso,GIco,pd,.15,.09,.12,0,.36,-.05);
 for(let i=0;i<5;i++)add(p.torso,GCn4,pd,.025,.07,.025,0,.12+i*.065,-.14+i*.012,-1.1);for(const[x,y,r]of[[.08,.24,.5],[-.1,.16,-.6],[.03,.09,.2]])add(p.torso,GB,cr,.012,.13,.01,x,y,.158,0,0,r);
 add(p.head,GIco,pl,.085,.08,.1,0,0,0);add(p.head,GB,pd,.12,.03,.06,0,.035,.055);for(const s of[1,-1])add(p.head,GIco,pd,.02,.012,.01,s*.035,.01,.083); // smooth skin where eyes would be
 const jaw=p.jaw=grp(p.head,0,-.035,.02);add(jaw,GB,pl,.09,.025,.09,0,-.02,.03);add(p.head,GB,mouth,.08,.03,.02,0,-.035,.08);for(let i=0;i<5;i++)add(p.head,GCn4,tooth,.007,.03,.007,-.032+i*.016,-.035,.092,PI);
 for(const A of[p.armL,p.armR]){add(A,GIco,pl,.075,.075,.075,0,0,0);add(A,GB,pl,.075,.2,.08,0,-.11,0);add(A,GB,pd,.085,.2,.09,0,-.3,0);add(A,GIco,pl,.065,.05,.07,0,-.41,.01);for(let i=0;i<3;i++)add(A,GCn4,cr,.012,.07,.012,(i-1)*.034,-.46,.035,PI*.86)}
 const m=new T.MeshBasicMaterial({map:darkMap(),transparent:true,depthWrite:false,fog:false,opacity:.8});m.userData.op=.8;a.mats.push(m);const d=a.dark=new T.Mesh(GPl,m);d.rotation.x=-PI/2;d.position.y=.012;d.scale.setScalar(2.7);d.renderOrder=1;a.group.add(d)}
function xHunter(a,t){a.dark.scale.setScalar(2.7*(1+.05*Math.sin(t*1.6+a.seed)));if(a.alive&&!a.one)a.p.head.rotation.z=.18*Math.sin(t*.9+a.seed)} // tilts its head to listen
function bBear(a){
 const p=rigQ(a,{y:.27,legs:[[.1,.15],[-.1,.15],[.1,-.16],[-.1,-.16]],hy:.05,hz:.25});
 const f=M(a,'#5a4030'),fd=M(a,'#3e2a20'),fl=M(a,'#8a6a4c'),dark=M(a,'#120c10'),wh=M(a,'#f2ecd8'),eye=E(a,'#ffb030',1.4);
 add(p.torso,GIco,f,.19,.17,.27,0,0,-.03);add(p.torso,GIco,f,.17,.16,.16,0,.07,.11);add(p.torso,GIco,fd,.11,.07,.14,0,.17,.05);add(p.torso,GIco,fd,.15,.13,.12,0,.01,-.21);
 for(const L of p.legs){add(L,GB,f,.095,.15,.11,0,-.07,0);add(L,GB,fd,.085,.1,.095,0,-.185,0);add(L,GB,fd,.1,.045,.13,0,-.245,.02);for(let i=0;i<3;i++)add(L,GCn4,wh,.009,.035,.009,(i-1)*.028,-.25,.09,PI/2)}
 add(p.head,GIco,f,.1,.09,.095,0,0,0);add(p.head,GB,fl,.065,.055,.09,0,-.02,.09);add(p.head,GB,dark,.032,.024,.014,0,.002,.137);
 for(const s of[1,-1]){add(p.head,GIco,fd,.03,.03,.018,s*.066,.075,-.01);add(p.head,GB,eye,.014,.012,.008,s*.036,.025,.082)}
 const jaw=p.jaw=grp(p.head,0,-.045,.05);add(jaw,GB,fd,.055,.018,.08,0,-.005,.04);for(const s of[1,-1]){add(jaw,GCn4,wh,.007,.026,.007,s*.018,.012,.07);add(p.head,GCn4,wh,.007,.026,.007,s*.02,-.052,.125,PI)}
 tailQ(p,p.torso,fd,1,.04,-.3,.05,.06,[-.5,0])}
function bBasilisk(a){
 const p=rigQ(a,{y:.15,legs:[[.12,.17],[-.12,.17],[.13,-.02],[-.13,-.02],[.12,-.2],[-.12,-.2]],hy:.05,hz:.3});
 const s1=M(a,'#5a7a4a'),s2=M(a,'#3c5638'),bel=M(a,'#c2b878'),cst=M(a,'#d0683a'),st=M(a,'#8a8894'),eye=E(a,'#f4ff5a',2.8),wh=M(a,'#f2ecd8'),dark=M(a,'#120c10');
 add(p.torso,GIco,s1,.13,.1,.3,0,0,0);add(p.torso,GIco,s1,.12,.1,.13,0,.02,.2);add(p.torso,GB,bel,.13,.03,.42,0,-.075,0);
 for(let i=0;i<6;i++)add(p.torso,GCn4,cst,.02,.1-.008*Math.abs(i-2),.045,0,.125,.24-i*.09,-.35);for(let i=0;i<5;i++)add(p.torso,GIco,i%2?st:s2,.045,.02,.045,(i%2?.07:-.06),.075,.16-i*.09);
 for(const L of p.legs){const s=Math.sign(L.position.x);add(L,GB,s1,.1,.045,.055,s*.04,-.01,0);add(L,GB,s2,.045,.11,.05,s*.085,-.06,0);add(L,GB,s2,.065,.025,.09,s*.085,-.125,.018)}
 add(p.head,GB,s1,.14,.08,.13,0,0,0);add(p.head,GB,s1,.1,.055,.13,0,-.01,.11);add(p.head,GB,s2,.15,.025,.06,0,.045,.02);
 for(const s of[1,-1]){add(p.head,GIco,eye,.026,.022,.022,s*.062,.032,.055);add(p.head,GB,dark,.006,.026,.008,s*.066,.034,.077);add(p.head,GCn4,cst,.03,.12,.014,s*.095,.055,-.05,-.6,0,-s*.9);add(p.head,GB,dark,.01,.008,.008,s*.025,.018,.176)}
 for(let i=0;i<3;i++)add(p.head,GCn4,cst,.018,.08-.015*i,.03,0,.075,.0-i*.04,-.5);
 const jaw=p.jaw=grp(p.head,0,-.045,.03);add(jaw,GB,bel,.09,.02,.18,0,-.006,.06);for(const s of[1,-1])for(let i=0;i<3;i++)add(jaw,GCn4,wh,.006,.024,.006,s*.036,.012,.05+i*.04);
 tailQ(p,p.torso,s1,6,0,-.28,.1,.12,[-.12,.05])}
/* a second neck for creatures with more than one head: chain of segments, a skull and a jaw. Swayed by xNecks */
function neck(a,par,o){const g=[],N=o.n||3;let q=par;for(let i=0;i<N;i++){const j=grp(q,i?0:o.x,i?0:o.y,i?o.len:o.z);if(!i)j.rotation.y=o.ry||0;g.push(j);const w=o.w*(1-i*.12);add(j,GB,o.m,w,w,o.len*1.12,0,0,o.len*.5);if(o.b)add(j,GB,o.b,w*.6,w*.25,o.len*1.05,0,-w*.45,o.len*.5);if(o.sp)add(j,GCn4,o.sp,w*.2,w*.6,w*.2,0,w*.6,o.len*.5,-.4);q=j}
 const h=grp(q,0,0,o.len);(a.p.necks=a.p.necks||[]).push({g,h,rx:o.rx,ry:o.ry||0,k:a.p.necks.length});return h}
function xNecks(a,t){const at=a.one==='attack'?ph3(a.oneT/a.cfg.dur,a.cfg.su):null;
 for(const q of a.p.necks){const s=t*1.5+a.seed+q.k*1.9,r=at?at[0]*(1-at[1]):0,l=at?at[1]*(1-at[2]):0,dead=a.alive?0:ease(a.deadT/.8);
  q.g.forEach((g,i)=>{g.rotation.x=(q.rx[i]+.07*Math.sin(s+i))*(1-dead)+(i?0:.5*dead)+(i?.12*l-.1*r:-.35*r+.55*l);g.rotation.y=(i?0:q.ry*(1-.45*l))+.12*Math.sin(s*.8+i*.9)});
  q.h.rotation.x=-q.rx.reduce((x,y)=>x+y,0)*.85*(1-.6*l)*(1-dead)+.06*Math.sin(s*1.3);if(q.jaw)q.jaw.rotation.x=.1+.08*Math.max(0,Math.sin(s*1.7))+.7*Math.max(r*.5,l)}}
function bChimera(a){
 const p=rigQ(a,{y:.31,legs:[[.1,.2],[-.1,.2],[.1,-.18],[-.1,-.18]],hy:.1,hz:.32});
 const li=M(a,'#c8904a'),ld=M(a,'#9a6830'),mane=M(a,'#7a2c1c'),mane2=M(a,'#a8442a'),goat=M(a,'#d8d0c4'),gd=M(a,'#8a8078'),horn=M(a,'#3a2e2a'),sn=M(a,'#4a8a4a'),sd=M(a,'#2e5c34'),wh=M(a,'#f2ecd8'),dark=M(a,'#140c10'),eye=E(a,'#ffb020',2),ge=E(a,'#ff5a2a',2),se=E(a,'#e8ff4a',2.2);
 add(p.torso,GIco,li,.15,.145,.3,0,0,0);add(p.torso,GIco,li,.155,.155,.15,0,.02,.18);add(p.torso,GIco,gd,.14,.14,.15,0,.005,-.18);add(p.torso,GB,ld,.12,.03,.4,0,-.125,0);
 p.legs.forEach((L,k)=>{const c=k<2?li:goat,d=k<2?ld:gd;add(L,GB,c,.085,.16,.1,0,-.07,0);add(L,GB,d,.06,.13,.07,0,-.205,0);add(L,GB,k<2?ld:horn,.085,.04,k<2?.12:.09,0,-.285,k<2?.02:0)});
 for(let i=0;i<9;i++){const an=i/9*PI*2;add(p.head,GCn4,i%2?mane:mane2,.05,.15,.04,Math.sin(an)*.105,Math.cos(an)*.105-.01,-.045,-.35*Math.cos(an),0,-an)}add(p.head,GIco,mane,.13,.13,.09,0,0,-.05);
 add(p.head,GIco,li,.09,.085,.085,0,0,.01);add(p.head,GB,wh,.07,.045,.06,0,-.025,.09);add(p.head,GB,ld,.034,.05,.08,0,.015,.085);add(p.head,GB,dark,.036,.02,.012,0,0,.128);for(const s of[1,-1])add(p.head,GB,eye,.018,.013,.008,s*.038,.028,.085);
 const jaw=p.jaw=grp(p.head,0,-.05,.05);add(jaw,GB,ld,.06,.018,.075,0,-.006,.035);for(const s of[1,-1]){add(jaw,GCn4,wh,.007,.028,.007,s*.02,.012,.062);add(p.head,GCn4,wh,.008,.032,.008,s*.022,-.055,.115,PI)}
 const gh=neck(a,p.torso,{x:0,y:.12,z:-.02,n:2,len:.1,w:.085,m:goat,b:gd,rx:[-1.05,-.1]});add(gh,GB,goat,.075,.075,.1,0,0,.04);add(gh,GB,goat,.05,.05,.07,0,-.012,.11);add(gh,GCn4,gd,.02,.07,.02,0,-.06,.1,PI);for(const s of[1,-1]){add(gh,GB,ge,.012,.014,.012,s*.037,.018,.06);bone(gh,horn,[s*.025,.035,.02],[s*.05,.12,-.03],.02);bone(gh,horn,[s*.05,.12,-.03],[s*.07,.1,-.1],.015);add(gh,GB,gd,.05,.014,.025,s*.055,.012,.01,0,0,-s*.4)}
 const sh=neck(a,p.torso,{x:0,y:.04,z:-.3,ry:PI,n:4,len:.09,w:.055,m:sn,b:sd,rx:[-.75,-.5,.6,.9]});add(sh,GB,sn,.065,.04,.08,0,0,.03);add(sh,GB,sd,.05,.02,.07,0,-.022,.035);for(const s of[1,-1]){add(sh,GB,se,.012,.01,.01,s*.026,.018,.055);add(sh,GCn4,wh,.004,.02,.004,s*.014,-.03,.066,PI)}}
function bHydra(a){
 const p=rigQ(a,{y:.24,legs:[[.17,.15],[-.17,.15],[.17,-.16],[-.17,-.16]],hy:.02,hz:.2});a.headN=3;
 const s1=M(a,'#3f8a86'),s2=M(a,'#2c625f'),bel=M(a,'#c8d49a'),fin=M(a,'#7a3a6a'),wh=M(a,'#f2ecd8'),eye=E(a,'#ffd23a',2.4),dark=M(a,'#0e0c14');
 add(p.torso,GIco,s1,.23,.18,.28,0,0,0);add(p.torso,GIco,s1,.2,.17,.15,0,.05,.14);add(p.torso,GB,bel,.22,.04,.36,0,-.145,.02);for(let i=0;i<5;i++)add(p.torso,GCn4,fin,.022,.1,.05,0,.19-.012*i,.06-i*.075,-.45);
 for(const L of p.legs){add(L,GIco,s1,.08,.1,.09,0,-.04,0);add(L,GB,s2,.075,.12,.085,0,-.14,.01);add(L,GB,s2,.11,.04,.13,0,-.215,.03);for(let i=0;i<3;i++)add(L,GCn4,wh,.01,.035,.01,(i-1)*.03,-.22,.105,PI/2)}
 const H=[[0,.08,.22,0],[.1,.07,.18,.55],[-.1,.07,.18,-.55],[.06,.14,.1,.95],[-.06,.14,.1,-.95]];
 H.forEach(([x,y,z,ry],k)=>{const up=k>2?-1.45:k?-1.2:-1.4,h=neck(a,p.torso,{x,y,z,ry,n:4,len:k?.125:.145,w:.09,m:k%2?s2:s1,b:bel,sp:fin,rx:[up,-.05,.35,.7]}),q=p.necks[k];
  add(h,GB,s1,.095,.07,.1,0,0,.04);add(h,GB,s1,.07,.045,.09,0,.002,.12);for(const s of[1,-1]){add(h,GB,eye,.02,.015,.02,s*.04,.032,.075);add(h,GCn4,fin,.02,.09,.012,s*.055,.03,.0,-.9,0,-s*.6);add(h,GB,dark,.008,.008,.006,s*.018,.02,.167);add(h,GCn4,wh,.007,.03,.007,s*.024,-.03,.145,PI)}
  q.jaw=grp(h,0,-.03,.03);add(q.jaw,GB,s2,.065,.02,.12,0,-.006,.06);for(const s of[1,-1])add(q.jaw,GCn4,wh,.006,.024,.006,s*.022,.012,.1);q.s=k<3?1:0;if(!q.s)q.g[0].scale.setScalar(.001)});
 tailQ(p,p.torso,s1,6,-.02,-.25,.11,.15,[-.1,.06])}
function xHydra(a,t){xNecks(a,t);a.p.necks.forEach((q,k)=>{const w=k<a.headN?1:0;q.s+=(w-q.s)*.09;q.g[0].scale.setScalar(Math.max(.001,q.s*(1+.25*Math.sin(PI*Math.min(1,q.s)))))})}
/* ---- Horde ---- */
function bSnapjaw(a){
 const p=rigQ(a,{y:.15,legs:[[.065,.09],[-.065,.09],[.06,-.11],[-.06,-.11]],hy:.05,hz:.13});
 const s1=M(a,'#8a8a4a'),s2=M(a,'#5e6034'),bel=M(a,'#c8b88a'),sore=M(a,'#a85a4a'),iron=M(a,'#7a7880',{metalness:.55,roughness:.45}),wh=M(a,'#f2ecd8'),eye=E(a,'#ff7a2a',2),dark=M(a,'#140c10');
 add(p.torso,GIco,s1,.09,.085,.15,0,0,-.01);add(p.torso,GIco,s1,.09,.09,.08,0,.025,.09);add(p.torso,GB,bel,.08,.03,.2,0,-.07,0);for(let i=0;i<5;i++)add(p.torso,GCn4,s2,.014,.05,.02,0,.09,.1-i*.05,-.5);add(p.torso,GIco,sore,.03,.02,.035,.06,.04,-.05);
 for(const L of p.legs){add(L,GB,s1,.05,.08,.055,0,-.035,0);add(L,GB,s2,.034,.06,.04,0,-.095,-.005);add(L,GB,s2,.055,.022,.07,0,-.135,.015)}
 add(p.torso,GC8,iron,.085,.03,.085,0,.045,.125,PI/2-.3);for(let i=0;i<6;i++){const an=i*PI/3;add(p.torso,GCn4,iron,.01,.04,.01,Math.sin(an)*.095,.045+Math.cos(an)*.09,.125,0,0,-an)}
 /* oversized crocodile muzzle with an underbite */
 add(p.head,GB,s1,.115,.07,.1,0,.02,.02);add(p.head,GB,s1,.09,.045,.15,0,.012,.13);add(p.head,GB,s2,.07,.02,.12,0,.04,.12);add(p.head,GB,dark,.05,.012,.012,0,.03,.206);
 for(const s of[1,-1]){add(p.head,GIco,s2,.022,.02,.022,s*.042,.062,.045);add(p.head,GB,eye,.014,.012,.008,s*.044,.064,.063);add(p.head,GCn4,s2,.02,.06,.012,s*.065,.05,-.02,-.8,0,-s*.7);for(let i=0;i<3;i++)add(p.head,GCn4,wh,.007,.028,.007,s*.04,-.018,.1+i*.04,PI)}
 const jaw=p.jaw=grp(p.head,0,-.022,.0);add(jaw,GB,s2,.105,.03,.21,0,-.014,.11);for(const s of[1,-1]){add(jaw,GCn4,wh,.011,.05,.011,s*.044,.02,.2);for(let i=0;i<3;i++)add(jaw,GCn4,wh,.007,.028,.007,s*.045,.012,.06+i*.045)}
 tailQ(p,p.torso,s1,4,.01,-.14,.065,.05,[-.2,.1]);
 p.chain=[];let q=grp(p.torso,0,.1,.09);for(let i=0;i<5;i++){const g=grp(q,0,i?0:0,i?-.045:0);p.chain.push(g);add(g,GB,iron,i%2?.026:.01,i%2?.01:.026,.05,0,0,-.025);q=g}}
function xSnap(a,t,i,w){a.p.chain.forEach((g,k)=>{g.rotation.x=(k?-.32:.55)+.06*Math.sin(t*6+k)*w;g.rotation.y=.3*Math.sin(t*2.2+k*.8+a.seed)*(.4+w)})}
function gob(a,o){ // a goblin body to dress up
 const p=rigH(a,{hipY:.1,hipX:.035,headY:.125,shY:.11,shX:.07,el:.05}),sk=M(a,o.sk),skd=M(a,o.skd),rag=M(a,o.rag),dark=M(a,'#140c10'),eye=E(a,o.eye||'#ffd23a',1.8),wh=M(a,'#f2ecd8');
 for(const L of[p.legL,p.legR]){add(L,GB,sk,.035,.07,.04,0,-.04,0);add(L,GB,skd,.045,.025,.072,0,-.087,.016)}
 add(p.torso,GIco,sk,.066,.062,.056,0,.06,0);add(p.torso,GTap,rag,.075,.09,.065,0,.01,0);
 add(p.head,GIco,sk,.076,.068,.074,0,.06,0);for(const s of[1,-1]){add(p.head,GCn4,sk,.028,.13,.016,s*.1,.075,-.01,0,0,-s*PI/2+s*.25);add(p.head,GB,eye,.022,.018,.01,s*.03,.072,.07);add(p.head,GB,dark,.008,.012,.006,s*.03,.072,.076)}
 add(p.head,GCn4,skd,.02,.08,.02,0,.048,.092,PI/2);add(p.head,GB,dark,.05,.01,.01,0,.025,.068);add(p.head,GCn4,wh,.006,.014,.006,-.014,.032,.074);
 for(const A of[p.armL,p.armR]){add(A,GB,sk,.03,.09,.032,0,-.045,0);add(A,GIco,skd,.02,.02,.02,0,-.095,0)}p.head.scale.setScalar(1.12);return{p,sk,skd,rag,dark,wh}}
function bSniper(a){
 const{p,rag}=gob(a,{sk:'#7aa04a',skd:'#567a34',rag:'#3a4a34',eye:'#ff9a3a'}),hood=M(a,'#2e3a2a'),wd=M(a,'#7a5230'),st=M(a,'#b8bcc8',{metalness:.6,roughness:.35}),wh=M(a,'#f4f0e8'),fe=M(a,'#c8402e');
 add(p.head,GIco,hood,.084,.07,.08,0,.082,-.018);add(p.head,GCn4,hood,.045,.12,.045,0,.12,-.075,-1.1);add(p.torso,GC8,hood,.085,.035,.075,0,.115,0);add(p.head,GC8,st,.018,.02,.018,.03,.075,.082,PI/2); // one good eye behind a spyglass
 add(p.torso,GC6,wd,.03,.15,.03,-.03,.1,-.075,0,0,-.4);for(let i=0;i<4;i++)add(p.torso,GB,i%2?fe:wh,.016,.035,.005,.0+i*.012,.18+i*.005,-.075,0,0,-.4);
 const b=p.bow=grp(p.armL,0,-.1,0);add(b,GTor,wd,.13,.13,.13,0,-.02,0,0,PI/2,PI);add(b,GB,wh,.003,.003,.26,0,0,0);add(b,GB,st,.014,.014,.03,0,-.15,0)}
function bShaman(a){
 const{p,rag}=gob(a,{sk:'#5f9a6a',skd:'#3f7450',rag:'#5a2e5e',eye:'#c86aff'}),bn=M(a,'#e6dcc2'),dark=M(a,'#120a10'),wd=M(a,'#5a3a22'),red=M(a,'#d0402e'),teal=M(a,'#3ab0a0'),paint=M(a,'#f0e8d8');
 add(p.head,GSph,bn,.07,.055,.07,0,.105,-.012);for(const s of[1,-1]){add(p.head,GB,dark,.02,.022,.012,s*.026,.112,.052);bone(p.head,bn,[s*.04,.14,-.01],[s*.1,.21,-.02],.014);bone(p.head,bn,[s*.1,.21,-.02],[s*.085,.27,-.0],.01);add(p.head,GB,paint,.026,.007,.006,s*.045,.05,.066,0,0,s*.4)}
 for(let i=0;i<5;i++)add(p.head,GCn4,[red,teal,paint][i%3],.016,.12,.006,(i-2)*.03,.17,-.05,-.4,0,-(i-2)*.3);
 for(let i=0;i<7;i++){const an=(i-3)*.42;add(p.torso,GIco,i%2?bn:red,.013,.013,.013,Math.sin(an)*.07,.092-Math.cos(an)*.018,Math.cos(an)*.06)}add(p.torso,GB,teal,.03,.11,.01,0,-.01,.064);
 const g=p.staff=grp(p.armR,0,-.095,0);add(g,GC6,wd,.01,.34,.01,0,.04,0);add(g,GIco,bn,.036,.034,.038,0,.215,0);for(const s of[1,-1]){add(g,GB,dark,.012,.014,.008,s*.014,.217,.034);add(g,GCn4,s>0?red:teal,.012,.08,.004,s*.035,.16,0,0,0,PI-s*.3)}
 p.orb=orb(a,g,'#c86aff',.02,0,.268,0);const gl=glow(a,'#c86aff',.22,.6);g.add(gl);gl.position.copy(p.orb.position);p.orbGlow=gl}
/* the War Crawler: planks, scrap and four odd wheels, cranked by the goblins inside. p.head is the ram */
function bCrawler(a){
 const p=rigQ(a,{y:.17,hy:.07,hz:.4});p.wheels=[];p.crew=[];
 const wd=M(a,'#7a5230'),w2=M(a,'#573820'),ir=M(a,'#6a6872',{metalness:.55,roughness:.5}),ru=M(a,'#9a5a34',{metalness:.4,roughness:.6}),st=M(a,'#b0b4c0',{metalness:.6,roughness:.35}),sk=M(a,'#6fae4a'),skd=M(a,'#4f8a36'),eye=E(a,'#ffd23a',1.8),red=M(a,'#b8322a'),dark=M(a,'#140c10'),fire=E(a,'#ff8a2a',2),bn=M(a,'#e6dcc2');
 add(p.torso,GB,w2,.44,.06,.72,0,0,0);for(const s of[1,-1]){for(let i=0;i<5;i++)add(p.torso,GB,i%2?wd:w2,.03,.24+.03*(i%3),.13,s*.21,.14+.01*(i%2),-.28+i*.14,0,0,s*.05*((i%3)-1));add(p.torso,GB,ru,.02,.14,.2,s*.232,.15,.1,.12);add(p.torso,GB,ir,.02,.1,.14,s*.232,.18,-.2,-.2);for(let i=0;i<3;i++)add(p.torso,GCn4,st,.025,.12,.025,s*.27,.13,-.15+i*.16,0,0,-s*PI/2)}
 for(let i=0;i<3;i++)add(p.torso,GB,i%2?w2:wd,.14,.27,.03,-.14+i*.14,.15,.35);add(p.torso,GB,wd,.42,.25,.03,0,.14,-.35);
 add(p.torso,GB,wd,.4,.03,.4,0,.285,.14,.08);add(p.torso,GB,ru,.2,.02,.2,.08,.31,.16,.1,.3);add(p.torso,GB,dark,.26,.07,.02,0,.2,.368);for(const x of[-.08,.07]){add(p.torso,GB,eye,.022,.018,.01,x-.02,.205,.38);add(p.torso,GB,eye,.022,.018,.01,x+.025,.205,.38)} // goblin eyes in the slit
 add(p.torso,GC8,ir,.05,.28,.05,.13,.4,-.05,.08,0,-.1);add(p.torso,GC8,ru,.062,.03,.062,.145,.53,-.06,.08,0,-.1);add(p.torso,GC8,fire,.04,.02,.04,.147,.545,-.062);
 const pole=grp(p.torso,-.17,.3,.02);add(pole,GC6,w2,.012,.42,.012,0,.21,0);p.cape=grp(pole,0,.38,0);add(p.cape,GB,red,.012,.13,.2,0,-.02,-.11);add(p.cape,GIco,bn,.03,.028,.012,.008,-.015,-.1);
 for(const[x,z,r]of[[.26,.23,.17],[-.26,.23,.15],[.26,-.23,.15],[-.26,-.23,.17]]){const g=grp(p.torso,x,r-.17,z);p.wheels.push(g);add(g,GC8,w2,r,.06,r,0,0,0,0,0,PI/2);add(g,GC8,ir,r*1.04,.025,r*1.04,0,0,0,0,0,PI/2);add(g,GC8,ru,r*.3,.09,r*.3,0,0,0,0,0,PI/2);for(let i=0;i<4;i++)add(g,GB,wd,.075,r*1.6,.03,0,0,0,i*PI/4)}
 for(const s of[1,-1])add(p.head,GB,ir,.025,.05,.24,s*.09,0,-.02);add(p.head,GC8,w2,.075,.26,.075,0,0,.1,PI/2);add(p.head,GC8,ir,.082,.04,.082,0,0,.04,PI/2);add(p.head,GCn6,st,.085,.16,.085,0,0,.3,PI/2);for(const s of[1,-1])add(p.head,GCn4,bn,.02,.11,.02,s*.09,.02,.2,PI/2,0,-s*.5);
 /* one cranks at the back, one keeps watch */
 const crank=p.crank=grp(p.torso,0,.2,-.4);add(crank,GC8,ir,.075,.02,.075,0,0,0,PI/2);add(crank,GB,st,.16,.016,.016,0,0,-.012);for(const s of[1,-1])add(crank,GB,w2,.018,.018,.07,s*.075,0,-.04);
 for(const[x,y,z,ry]of[[0,.2,-.24,PI],[-.04,.33,.06,0]]){const g=grp(p.torso,x,y,z);g.rotation.y=ry;p.crew.push(g);add(g,GIco,sk,.062,.06,.055,0,.03,0);const h=grp(g,0,.07,0);add(h,GIco,sk,.07,.062,.068,0,.05,0);for(const s of[1,-1]){add(h,GCn4,sk,.025,.11,.014,s*.09,.065,0,0,0,-s*PI/2+s*.25);add(h,GB,eye,.02,.016,.01,s*.027,.06,.063);add(g,GB,skd,.022,.022,.1,s*.045,.03,.06)}add(h,GCn4,skd,.017,.06,.017,0,.04,.08,PI/2);add(h,GSph,ir,.066,.04,.066,0,.085,-.004)}}
function xCrawl(a,t,i,w){const p=a.p,r=a.walkPh*1.4;p.wheels.forEach((g,k)=>g.rotation.x=r+k);p.crank.rotation.z=r*2+t*.6;p.torso.rotation.z+=.025*Math.sin(t*11+a.seed)*w+.008*Math.sin(t*9);p.torso.rotation.x+=.02*Math.sin(t*8)*w;
 p.head.rotation.set(0,0,0);let z=.4;if(a.one==='attack'){const k=ph3(a.oneT/a.cfg.dur,a.cfg.su);z+=-.14*k[0]*(1-k[1])+.2*k[1]*(1-k[2])}p.head.position.z=z;
 p.crew.forEach((g,k)=>{g.position.y=(k?.33:.2)+.02*Math.abs(Math.sin(t*(k?3:7)+k));g.rotation.y=(k?0:PI)+(k?.6*Math.sin(t*.9+a.seed):0)});p.cape.rotation.y=.25*Math.sin(t*3+a.seed)+.3*w}
/* ---- Dragons: kobolds, knee-high and very proud of their snouts ---- */
function bKobold(a){
 const p=rigH(a,{hipY:.115,hipX:.034,headY:.135,shY:.115,shX:.062,el:.05,headZ:.015});p.tail=[];
 const s1=M(a,'#b8603a'),s2=M(a,'#8a3e28'),bel=M(a,'#e0b878'),horn=M(a,'#efe0c0'),rag=M(a,'#4a5a7a'),wd=M(a,'#6b4428'),st=M(a,'#c0c4d0',{metalness:.6,roughness:.35}),eye=E(a,'#ffe04a',1.9),dark=M(a,'#140c10');
 for(const L of[p.legL,p.legR]){add(L,GB,s1,.034,.06,.045,0,-.03,.004);add(L,GB,s2,.026,.055,.03,0,-.078,-.006);add(L,GB,s2,.042,.02,.075,0,-.105,.02)}
 add(p.torso,GIco,s1,.056,.066,.05,0,.06,0);add(p.torso,GIco,bel,.036,.055,.02,0,.055,.038);add(p.torso,GTap,rag,.06,.06,.055,0,-.005,0);add(p.torso,GB,wd,.018,.13,.105,0,.06,0,0,0,.7);
 add(p.head,GIco,s1,.055,.05,.058,0,.05,0);add(p.head,GB,s1,.046,.034,.08,0,.035,.065);add(p.head,GB,bel,.036,.012,.075,0,.014,.062);for(const s of[1,-1]){add(p.head,GB,eye,.018,.018,.012,s*.032,.066,.04);add(p.head,GB,dark,.006,.014,.012,s*.034,.066,.046);add(p.head,GB,dark,.007,.007,.005,s*.013,.046,.106);add(p.head,GCn4,horn,.012,.06,.012,s*.028,.1,-.025,-.7,0,-s*.2);add(p.head,GCn4,s2,.018,.055,.008,s*.055,.05,-.015,-.3,0,-s*1.2)}
 for(let i=0;i<3;i++)add(p.head,GCn4,s2,.008,.026,.014,0,.1-i*.012,-.01-i*.024,-.5);
 for(const A of[p.armL,p.armR]){add(A,GB,s1,.024,.085,.028,0,-.042,0);add(A,GIco,s2,.017,.017,.017,0,-.09,0)}
 const g=grp(p.armR,0,-.09,.01);g.rotation.x=.75;add(g,GC6,wd,.008,.36,.008,0,.05,0);add(g,GCn4,st,.02,.07,.008,0,.26,0);add(g,GB,rag,.02,.03,.008,0,.215,0);
 const sh=grp(p.armL,.025,-.075,.02);sh.rotation.y=.4;add(sh,GC8,wd,.05,.012,.05,0,0,0,PI/2);add(sh,GIco,st,.016,.016,.012,0,0,.008);
 tailQ(p,p.hips,s1,4,0,-.035,.05,.032,[-.45,.2])}
function xKob(a,t){a.p.tail.forEach((g,k)=>{g.rotation.x=g.userData.bx;g.rotation.y=.28*Math.sin(t*4+a.seed-k*.8)})}
{const Q=(build,o)=>Object.assign({build,pose:poseQ,q:{},bob:.015,look:.3,hitFx:'hit'},o),B=(o,c)=>Q(a=>bBlob(a,o),Object.assign({q:{wob:true},bob:0,look:0,cad:6,extra:xBlob,hitFx:'magic',r:o.r,h:o.r*1.5},c));
Object.assign(KIND,{
 slime:B({r:.15,c:'#7a9a4a',d:'#3e5228',g:'#5a7a30',b:'#d0e88a',n:5},{dur:.7,su:.55,r:.12,cad:9,speed:.95}),
 midslime:B({r:.25,c:'#5a9a8a',d:'#1e4a48',g:'#2a6a62',b:'#a8f0e0',n:7},{dur:.9,su:.58,r:.2,speed:.8}),
 greatslime:B({r:.44,c:'#4a8a8a',d:'#143a40',g:'#1e5a5e',b:'#a8f0e8',n:12,big:true},{dur:1.1,su:.6,r:.3,cad:5,speed:.6}),
 gloom:Q(bGloom,{h:.28,r:.08,dur:.5,su:.5,cad:18,speed:1.8,hitFx:'magic',extra:xGloom,q:{hover:.03}}),
 dustdevil:Q(bDust,{h:.55,r:.12,dur:.6,su:.5,cad:14,bob:0,look:0,speed:2,hitFx:'dust',extra:xDust,q:{hover:.02}}),
 drip:Q(bDrip,{h:.3,r:.13,dur:.65,su:.55,cad:9,bob:0,look:0,speed:1.1,hitFx:'magic',extra:xDrip,q:{wob:true}}),
 hunter:{build:bHunter,h:.82,r:.21,atk:'slam',dur:1,su:.58,cad:7,bob:.03,armZ:.14,armLx:-.35,armRx:-.35,hunch:.5,look:.5,speed:1.15,hitFx:'dust',fall:1,extra:xHunter},
 bear:Q(bBear,{h:.5,r:.2,dur:.8,su:.55,cad:9,speed:1.5}),
 basilisk:Q(bBasilisk,{h:.32,r:.2,dur:.8,su:.55,cad:10,speed:1}),
 chimera:Q(bChimera,{h:.62,r:.26,dur:.85,su:.55,cad:9,speed:1.5,hitFx:'fire',extra:xNecks}),
 hydra:Q(bHydra,{h:.75,r:.3,dur:1,su:.55,cad:7,speed:.8,extra:xHydra}),
 snapjaw:Q(bSnapjaw,{h:.3,r:.12,dur:.5,su:.5,cad:15,bob:.022,speed:2.1,extra:xSnap}),
 sniper:{build:bSniper,h:.36,r:.09,atk:'shoot',ranged:'arrow',dur:.9,su:.68,cad:15,bob:.018,armZ:.15,armLx:-.2,armRx:-.2,hunch:.15,look:.4,speed:1.4,hitFx:'hit',fall:-1},
 shaman:{build:bShaman,h:.42,r:.09,atk:'cast',ranged:'bolt',dur:.9,su:.6,cad:14,bob:.018,armZ:.2,armLx:-.4,armRx:-.35,hunch:.2,look:.35,speed:1.3,hitFx:'magic',fall:-1},
 crawler:Q(bCrawler,{h:.75,r:.3,dur:1.2,su:.6,cad:6,bob:.01,look:0,speed:.7,hitFx:'dust',extra:xCrawl}),
 kobold:{build:bKobold,h:.33,r:.08,atk:'stab',dur:.5,su:.5,cad:17,bob:.02,armZ:.22,armLx:-.5,armRx:-.3,hunch:.2,look:.35,speed:1.7,hitFx:'hit',fall:-1,extra:xKob}});
NEWKINDS.push('slime','gloom','dustdevil','drip','hunter','greatslime','midslime','bear','basilisk','chimera','hydra','snapjaw','sniper','shaman','crawler','kobold')}
/* ---- Draconic: the people of the silver blood (enemies.js). Devotees have not drunk yet: plain cloth, brown eyes. The others have silver eyes and silvery skin ---- */
function robed(a,o){ // a person in a floor-length robe
 const p=rigH(a,{hipY:.17,hipX:.036,headY:.19,shY:.16,shX:.08}),rb=M(a,o.robe),rd=M(a,o.dark),sk=M(a,o.skin),tr=M(a,o.trim,o.metal?{metalness:.5,roughness:.4}:null),ink=M(a,'#120c12'),eye=o.eye?E(a,o.eye,o.glow||2):ink;
 for(const L of[p.legL,p.legR])add(L,GB,ink,.045,.035,.07,0,-.155,.012);
 add(p.hips,GTap,rb,.1,.17,.085,0,-.06,0);add(p.hips,GTap,rd,.106,.03,.09,0,-.13,0);add(p.torso,GTap,rb,.078,.17,.062,0,.08,0);add(p.torso,GB,tr,.02,.16,.012,0,.07,.056,.08);add(p.torso,GC8,rd,.074,.022,.06,0,.0,0);
 add(p.head,GIco,sk,.052,.058,.052,0,.045,0);for(const s of[1,-1])add(p.head,GB,eye,.013,.01,.008,s*.02,.05,.047);add(p.head,GB,ink,.02,.005,.006,0,.022,.048);
 for(const A of[p.armL,p.armR]){add(A,GTap,rb,.034,.13,.036,0,-.065,0);add(A,GTap,rd,.038,.025,.04,0,-.125,0);add(A,GIco,sk,.018,.02,.018,0,-.15,0)}
 return{p,rb,rd,sk,tr,ink,eye}}
function hood(a,p,m,d){add(p.head,GSph,m,.066,.066,.062,0,.058,-.014);add(p.head,GCn4,m,.04,.09,.04,0,.095,-.06,-.9);add(p.torso,GC8,d,.082,.03,.066,0,.165,0)}
function staffOf(a,p,wood,hex,r,h){const g=p.staff=grp(p.armR,0,-.15,0);add(g,GC6,wood,.01,h||.38,.01,0,.05,0);p.orb=orb(a,g,hex,r,0,.05+(h||.38)*.5+.04,0);const gl=glow(a,hex,.26,.6);g.add(gl);gl.position.copy(p.orb.position);p.orbGlow=gl;return g}
function bDevotee(a){
 const{p,rb,rd,tr}=robed(a,{robe:'#8a7a68',dark:'#5e5044',skin:'#c89a78',trim:'#b8a070'}),wax=M(a,'#f0e4c8'),fl=E(a,'#ffb040',2.4),clay=M(a,'#9a4a34'),st=M(a,'#a8acb8',{metalness:.5,roughness:.4});
 hood(a,p,rb,rd);add(p.torso,GOct,clay,.024,.034,.012,0,.1,.066);for(const s of[1,-1])add(p.torso,GCn4,clay,.012,.05,.006,s*.026,.115,.066,0,0,-s*1.1); // a clay dragon on a string
 const c=grp(p.armL,0,-.15,.03);add(c,GC6,wax,.014,.06,.014,0,.02,0);add(c,GOct,fl,.01,.022,.01,0,.066,0);const gl=glow(a,'#ffa040',.2,.45);c.add(gl);gl.position.y=.066;
 const d=grp(p.armR,0,-.155,.01);d.rotation.x=-.4;add(d,GB,rd,.014,.014,.05,0,0,0);add(d,GB,st,.018,.006,.11,0,0,.075)}
function bSpeaker(a){
 const{p,rd,sk,tr}=robed(a,{robe:'#aab4c6',dark:'#5a6478',skin:'#d8dde8',trim:'#eef4ff',metal:true,eye:'#eaf6ff',glow:2.6}),horn=M(a,'#eef0f4'),mem=M(a,'#8a96ac',{side:T.DoubleSide,roughness:.9}),wd=M(a,'#4a4a5a'),sv=M(a,'#e8f0ff',{metalness:.7,roughness:.25});
 for(const s of[1,-1]){bone(p.head,horn,[s*.03,.09,0],[s*.07,.15,-.03],.018);bone(p.head,horn,[s*.07,.15,-.03],[s*.06,.21,-.05],.012);add(p.head,GIco,sv,.014,.02,.008,s*.04,.025,.035)}
 add(p.head,GTapUp,rd,.058,.04,.056,0,.09,-.008);for(let i=0;i<3;i++)add(p.head,GIco,sv,.012,.012,.008,0,.075+i*.02,.05-i*.01);add(p.torso,GC8,tr,.07,.02,.06,0,.165,0);
 p.sw=[];for(const s of[1,-1]){const w=grp(p.torso,s*.03,.14,-.055);p.sw.push(w);memb(a,w,[[0,0,0],[.1,.08,-.03],[.17,.02,-.06],[.11,-.05,-.05],[.05,-.07,-.03]],[.04,0,-.02],mem,s);bone(w,horn,[0,0,0],[s*.1,.08,-.03],.014)} // the first gift of the blood: small wings
 const g=staffOf(a,p,wd,'#cfe6ff',.03,.4);for(const s of[1,-1]){bone(g,sv,[0,.24,0],[s*.045,.3,0],.012);bone(g,sv,[s*.045,.3,0],[s*.02,.36,0],.01)}}
function xSpeaker(a,t,i,w){a.p.sw.forEach((g,k)=>{const s=k?-1:1;g.rotation.set(0,s*(.35+.15*Math.sin(t*2.2+a.seed)),s*(.1+.12*Math.sin(t*2.2+a.seed)+.2*w))})}
function bScale(a){
 const p=rigH(a,{hipY:.2,hipX:.055,headY:.24,shY:.2,shX:.125,el:.09}),pl=M(a,'#b8c2d2',{metalness:.55,roughness:.35}),pd=M(a,'#6a7488',{metalness:.5,roughness:.45}),sc=M(a,'#dfe6f2',{metalness:.4,roughness:.4}),cl2=M(a,'#3a4256'),horn=M(a,'#eef0f4'),eye=E(a,'#eaf6ff',2.8),dark=M(a,'#10121a'),wd=M(a,'#4a3a34');
 for(const L of[p.legL,p.legR]){add(L,GB,pd,.065,.1,.07,0,-.045,0);add(L,GB,pl,.06,.075,.065,0,-.125,0);add(L,GB,pd,.07,.035,.1,0,-.18,.015);add(L,GCn4,horn,.014,.04,.014,0,-.09,.045,.6)}
 add(p.hips,GTap,cl2,.095,.09,.075,0,-.02,0);add(p.torso,GB,pl,.19,.16,.12,0,.12,0);add(p.torso,GB,pd,.15,.08,.1,0,.02,0);
 for(let r=0;r<3;r++)for(let i=0;i<4-r%2;i++)add(p.torso,GCn4,r%2?pd:sc,.03,.05,.012,(i-(3-r%2)/2)*.044,.17-r*.045,.066,PI,PI/4); // rows of scales
 for(const s of[1,-1]){add(p.torso,GIco,pl,.062,.045,.065,s*.125,.215,0);add(p.torso,GCn4,horn,.018,.08,.018,s*.15,.265,0,0,0,-s*.5)}
 for(let i=0;i<4;i++)add(p.torso,GCn4,sc,.018,.06,.03,0,.2-i*.05,-.072,-1.2);
 add(p.head,GIco,pl,.06,.064,.062,0,.05,0);add(p.head,GB,pd,.05,.045,.07,0,.03,.045);add(p.head,GB,dark,.078,.014,.02,0,.058,.05);for(const s of[1,-1]){add(p.head,GB,eye,.015,.009,.008,s*.021,.058,.061);bone(p.head,horn,[s*.045,.085,0],[s*.1,.13,-.05],.022);bone(p.head,horn,[s*.1,.13,-.05],[s*.1,.19,-.08],.014)}add(p.head,GCn4,sc,.012,.06,.05,0,.12,-.01);
 for(const A of[p.armL,p.armR]){add(A,GB,pd,.05,.1,.055,0,-.05,0);add(A,GB,pl,.055,.08,.06,0,-.13,0);add(A,GIco,sc,.026,.026,.026,0,-.185,0)}
 const h=grp(p.armR,0,-.18,.01);h.rotation.x=1.15;add(h,GC6,wd,.013,.46,.013,0,.05,0);add(h,GB,pl,.012,.13,.09,0,.25,.03);add(h,GCn4,pl,.025,.1,.012,0,.33,0);add(h,GCn4,pd,.02,.07,.012,0,.25,-.04,-PI/2);
 const s=grp(p.armL,.035,-.13,.03);s.rotation.y=.35;add(s,GB,pd,.13,.17,.016,0,0,0);add(s,GCn4,pd,.068,.06,.012,0,-.11,0,PI,PI/4);for(let r=0;r<3;r++)for(let i=0;i<3;i++)add(s,GCn4,r%2?pl:sc,.028,.05,.01,(i-1)*.04,.055-r*.045,.012,PI,PI/4)}
/* a Silverblood Egg on a bed of straw: it only rocks now and then */
function bEgg(a){
 const p=a.p;p.body=grp(a.group);p.torso=grp(p.body,0,.02,0);p.head=grp(p.torso,0,.14,0);const sh=M(a,'#c4ccdc',{metalness:.5,roughness:.3}),sd=M(a,'#8a94aa',{metalness:.45,roughness:.4}),v=E(a,'#e2f0ff',1.1),st=M(a,'#a88a4a'),s2=M(a,'#7a6234'),nest=grp(p.body);
 add(p.head,GSph,sh,.105,.125,.105,0,0,0);add(p.head,GSph,sh,.08,.105,.08,0,.055,0);for(let r=0;r<4;r++)for(let i=0;i<6;i++){const an=(i+r*.5)*PI/3,y=-.05+r*.05,q=.108*Math.sqrt(Math.max(.1,1-Math.pow((y+.01)/.17,2)));add(p.head,GIco,r%2?sd:sh,.034,.034,.014,Math.sin(an)*q,y,Math.cos(an)*q,0,an)}
 let q=[.05,-.07,.1];for(const n of[[.07,-.01,.095],[.03,.03,.1],[.045,.08,.075],[-.01,.12,.055]]){bone(p.head,v,q,n,.008);q=n}q=[-.09,-.05,.05];for(const n of[[-.1,.0,.03],[-.07,.05,.06],[-.06,.1,.03]]){bone(p.head,v,q,n,.007);q=n}
 const gl=glow(a,'#cfe4ff',.5,.32);p.head.add(gl);a.eggGlow=gl;for(let i=0;i<14;i++){const an=i*.9;add(nest,GB,i%2?st:s2,.14,.018,.018,Math.sin(an)*.1,.012+.01*(i%3),Math.cos(an)*.1,0,an+.4,.15*((i%3)-1))}}
function poseEgg(a,t){const p=a.p,s=a.seed,f=(t+s*3)%5,k=f<.9?Math.sin(f/.9*PI*4)*Math.sin(f/.9*PI)*.13:0,h=a.one==='hit'?Math.sin(a.oneT*26)*.16:0;p.body.position.set(0,0,0);p.torso.rotation.set(0,0,k+h);
 a.eggGlow.material.opacity=(.26+.14*Math.sin(t*2.2+s))*(a.fadeK===undefined?1:a.fadeK)}
/* ---- Undead ---- */
function bWisp(a){
 const p=rigQ(a,{y:0,hy:0,hz:0});p.fl=[];const c1=E(a,'#d8fff0',3),c2=M(a,'#6af0c8',{transparent:true,opacity:.55,depthWrite:false,emissive:col('#3ac8a0'),emissiveIntensity:1.2}),dark=M(a,'#0a2a26');
 add(p.torso,GIco,c1,.036,.04,.036,0,0,0);add(p.torso,GSph,c2,.062,.066,.062,0,0,0);add(p.torso,GCn6,c2,.055,.17,.055,0,.09,-.015,-.2);
 for(const s of[1,-1])add(p.torso,GB,dark,.013,.02,.006,s*.018,.008,.036);
 for(let i=0;i<5;i++){const g=grp(p.torso,Math.sin(i*1.257)*.04,.03,Math.cos(i*1.257)*.04);p.fl.push(g);add(g,GCn4,c2,.02,.11,.02,0,.05,0)}
 const gl=glow(a,'#5affd0',.62,.6);p.torso.add(gl)}
function xWisp(a,t,i,w){const p=a.p;p.fl.forEach((g,k)=>g.rotation.set(.35*Math.sin(t*6+k*1.9+a.seed)-.7*w,0,.35*Math.cos(t*5+k*2.3)));p.torso.position.y=.02*Math.sin(t*4+a.seed);if(a.host&&a.alive&&Math.random()<.14){const q=a.group.position;Look.Parts.emit({x:q.x,y:q.y+.3,z:q.z,vy:.12,life:.7,size:.07,color:'#6affd8',minor:true})}}
function bBanshee(a){
 const p=rigH(a,{hipY:.23,hipX:.04,headY:.21,shY:.175,shX:.08}),o={transparent:true,opacity:.55,depthWrite:false};
 const gh=M(a,'#d8f0e4',Object.assign({emissive:col('#4aa88a'),emissiveIntensity:.5},o)),gd=M(a,'#7ab0a0',o),sk=M(a,'#e4f0ea'),hair=M(a,'#f4faf6'),hd=M(a,'#b4ccc4'),dark=M(a,'#0c1a1a'),eye=E(a,'#bafff0',3);
 add(p.hips,GCn6,gd,.13,.32,.12,0,-.12,-.02,PI);for(let i=0;i<5;i++)add(p.hips,GCn4,gh,.035,.2,.03,Math.sin(i*1.26)*.07,-.17-.02*(i%2),Math.cos(i*1.26)*.06-.02,PI+.2*Math.cos(i*1.26),0,.2*Math.sin(i*1.26));
 add(p.torso,GTap,gh,.08,.18,.062,0,.08,0);add(p.torso,GB,gd,.14,.025,.055,0,.165,0);
 add(p.head,GIco,sk,.05,.062,.048,0,.045,0);for(const s of[1,-1]){add(p.head,GB,dark,.02,.024,.01,s*.019,.058,.042);add(p.head,GB,eye,.008,.008,.006,s*.019,.056,.049)}add(p.head,GSph,dark,.018,.028,.012,0,.012,.044); // the mouth never closes
 p.hr=[];add(p.head,GIco,hair,.058,.045,.056,0,.085,-.012);for(let i=0;i<7;i++){const an=PI*.62+i*.29,g=grp(p.head,Math.sin(an)*.045,.085,Math.cos(an)*.045);g.userData.r=[.5*Math.cos(an),-.35*Math.sin(an)];p.hr.push(g);add(g,GCn4,i%2?hair:hd,.022,.24,.018,0,-.11,0,PI)}
 for(const A of[p.armL,p.armR]){add(A,GTap,gh,.024,.13,.026,0,-.065,0);add(A,GB,sk,.018,.06,.018,0,-.14,0);for(let i=0;i<3;i++)add(A,GCn4,sk,.005,.04,.005,(i-1)*.01,-.185,0,PI)}
 const gl=glow(a,'#9affe0',.7,.2);p.torso.add(gl);gl.position.y=.08}
function xBanshee(a,t,i,w){xGhost(a,t,i,w);const at=a.one==='attack'?Math.sin(PI*cl(a.oneT/a.cfg.dur)):0;a.p.hr.forEach((g,k)=>{g.rotation.set(g.userData.r[0]*(.5+.9*w+2*at)-.15*Math.sin(t*2+k),0,g.userData.r[1]*(.6+1.6*at)+.12*Math.sin(t*1.7+k*1.3+a.seed))});a.p.head.rotation.x-=.45*at}
function bGhoul(a){
 const p=rigH(a,{hipY:.17,hipX:.05,headY:.2,shY:.19,shX:.105,headZ:.08,el:.12}),sk=M(a,'#a89c8c'),sd=M(a,'#6e6258'),raw=M(a,'#8a3a3a'),dark=M(a,'#140c10'),wh=M(a,'#f0e6cc'),eye=E(a,'#ffe85a',2.4),rag=M(a,'#463a32');
 for(const L of[p.legL,p.legR]){add(L,GB,sk,.05,.09,.06,0,-.035,.005);add(L,GB,sd,.036,.085,.04,0,-.115,-.005);add(L,GB,sd,.045,.022,.1,0,-.16,.025)}
 add(p.hips,GB,rag,.11,.06,.08,0,-.005,0);add(p.torso,GIco,sk,.075,.09,.07,0,.07,-.01);add(p.torso,GIco,sk,.115,.08,.08,0,.16,-.01);for(let i=0;i<4;i++){add(p.torso,GB,sd,.13-.012*i,.01,.012,0,.17-i*.03,.066-.004*i);add(p.torso,GCn4,sd,.016,.05,.016,0,.2-i*.045,-.08,-1.2)}add(p.torso,GIco,raw,.03,.04,.014,.05,.09,.058);
 add(p.head,GIco,sk,.056,.054,.062,0,.02,0);for(const s of[1,-1]){add(p.head,GB,dark,.022,.018,.012,s*.022,.034,.05);add(p.head,GB,eye,.01,.009,.006,s*.022,.034,.057);add(p.head,GCn4,sd,.014,.06,.01,s*.058,.035,-.01,0,0,-s*1.1)}add(p.head,GB,dark,.016,.012,.01,0,.014,.062);
 const jaw=p.jaw=grp(p.head,0,-.012,.012);add(jaw,GB,sd,.066,.018,.07,0,-.018,.028);add(p.head,GB,raw,.05,.02,.03,0,-.014,.042);for(let i=0;i<4;i++){add(jaw,GCn4,wh,.006,.024,.006,-.022+i*.015,-.002,.058);add(p.head,GCn4,wh,.006,.022,.006,-.022+i*.015,-.016,.06,PI)}
 for(const A of[p.armL,p.armR]){add(A,GIco,sk,.036,.036,.036,0,0,0);add(A,GB,sk,.034,.12,.036,0,-.06,0);add(A,GB,sd,.032,.11,.034,0,-.17,0);for(let i=0;i<4;i++)add(A,GCn4,wh,.007,.06,.007,(i-1.5)*.014,-.245,.012,PI*.92)}}
function bCaller(a){
 const{p,rd,tr}=robed(a,{robe:'#3a3048',dark:'#1e1828',skin:'#a8a49a',trim:'#7ac88a',eye:'#7dff9a',glow:2.6}),bn=M(a,'#e6dcc2'),bd=M(a,'#120a10'),wd=M(a,'#4a3626'),ir=M(a,'#7a7880',{metalness:.5,roughness:.5});
 hood(a,p,M(a,'#2a2238'),rd);for(let i=0;i<6;i++){const an=(i-2.5)*.5;add(p.torso,GIco,bn,.013,.015,.012,Math.sin(an)*.075,.13-Math.cos(an)*.03,Math.cos(an)*.06)}
 for(const s of[1,-1]){add(p.hips,GSph,bn,.024,.024,.024,s*.075,-.0,.05);add(p.hips,GB,bd,.008,.009,.006,s*.075-.007,.002,.074);add(p.hips,GB,bd,.008,.009,.006,s*.075+.007,.002,.074)}
 const g=staffOf(a,p,wd,'#7dff9a',.026,.42);add(g,GB,ir,.075,.1,.01,0,-.2,0);add(g,GCn4,ir,.054,.05,.008,0,-.275,0,PI,PI/4);add(g,GSph,bn,.036,.038,.038,0,.23,0);for(const s of[1,-1])add(g,GB,bd,.013,.014,.008,s*.014,.234,.035);p.orb.position.y=.3;p.orbGlow.position.y=.3} // a spade for a staff
function bLich(a){
 const p=rigH(a,{hipY:.26,hipX:.05,headY:.25,shY:.215,shX:.115,el:.1}),rb=M(a,'#4a2470'),rd=M(a,'#26123c'),bn=M(a,'#e8e0c8'),bd=M(a,'#b8ac8c'),dark=M(a,'#0c0812'),gold=M(a,'#e8c050',{metalness:.6,roughness:.3}),eye=E(a,'#b07aff',3.2),gem=E(a,'#b07aff',1.6);
 add(p.hips,GTap,rb,.14,.24,.12,0,-.1,0);for(let i=0;i<6;i++)add(p.hips,GCn4,i%2?rb:rd,.045,.12,.035,Math.sin(i*1.047)*.11,-.24,Math.cos(i*1.047)*.095,PI);add(p.hips,GB,gold,.05,.2,.012,0,-.08,.092,-.12);
 add(p.torso,GTap,rb,.105,.2,.08,0,.11,0);for(let i=0;i<3;i++)add(p.torso,GB,bn,.085-.01*i,.012,.02,0,.17-i*.03,.066);add(p.torso,GC8,gold,.1,.022,.08,0,.015,0);add(p.torso,GOct,gem,.022,.03,.014,0,.02,.08);
 for(const s of[1,-1]){add(p.torso,GIco,rd,.07,.04,.07,s*.115,.23,0);add(p.torso,GCn4,gold,.02,.07,.02,s*.145,.275,0,0,0,-s*.6)}add(p.torso,GTapUp,rd,.1,.1,.05,0,.27,-.05,-.25);
 add(p.head,GIco,bn,.058,.062,.062,0,.05,0);add(p.head,GB,dark,.024,.024,.012,.022,.055,.055);add(p.head,GB,dark,.024,.024,.012,-.022,.055,.055);add(p.head,GB,dark,.012,.016,.01,0,.03,.061);for(const s of[1,-1])add(p.head,GB,eye,.012,.012,.008,s*.022,.055,.062);
 const jaw=p.jaw=grp(p.head,0,.01,0);add(jaw,GB,bd,.06,.024,.06,0,-.012,.022);add(p.head,GC8,gold,.064,.022,.066,0,.09,0);for(let i=0;i<6;i++){const an=i*1.047;add(p.head,GCn4,gold,.014,i?.05:.08,.01,Math.sin(an)*.06,.12+(i?0:.012),Math.cos(an)*.06)}add(p.head,GOct,gem,.012,.016,.008,0,.092,.066);
 const cp=p.cape=grp(p.torso,0,.22,-.075);add(cp,GB,rd,.23,.4,.012,0,-.2,0);add(cp,GB,rb,.21,.38,.012,0,-.19,.006);
 for(const A of[p.armL,p.armR]){add(A,GTap,rb,.05,.14,.05,0,-.07,0);add(A,GC6,bn,.012,.08,.012,0,-.15,0);for(let i=0;i<3;i++)add(A,GC6,bd,.005,.04,.005,(i-1)*.012,-.205,.004)}
 const g=staffOf(a,p,M(a,'#2a2030'),'#b07aff',.036,.52);for(let i=0;i<4;i++){const an=i*PI/2;bone(g,gold,[Math.cos(an)*.012,.28,Math.sin(an)*.012],[Math.cos(an)*.05,.35,Math.sin(an)*.05],.01)}
 const gl=glow(a,'#8a4aff',.9,.22);p.torso.add(gl);gl.position.y=.1}
function xLich(a,t,i,w){const p=a.p;p.body.position.y+=.05+.02*Math.sin(t*1.8+a.seed);p.legL.rotation.x*=.2;p.legR.rotation.x*=.2;p.cape.rotation.x=.12+.35*w+.05*Math.sin(t*1.7+a.seed)}
{const P=(build,o)=>Object.assign({build,atk:'slash',dur:.75,su:.55,cad:12,bob:.015,armZ:.14,armLx:-.3,armRx:-.3,hunch:.05,look:.35,speed:1.4,hitFx:'hit',fall:-1},o),C=(build,o)=>P(build,Object.assign({atk:'cast',ranged:'bolt',dur:.9,su:.6},o));
Object.assign(KIND,{
 devotee:P(bDevotee,{h:.44,r:.1,atk:'stab',dur:.6,armLx:-.9,hunch:.14}),
 bloodspeaker:C(bSpeaker,{h:.5,r:.11,bolt:'#dcebff',armLx:-.4,extra:xSpeaker}),
 scaleguard:P(bScale,{h:.54,r:.15,atk:'slash',cad:10,armRx:-.45,armLx:-.55}),
 egg:{build:bEgg,pose:poseEgg,q:{},h:.3,r:.12,dur:.5,su:.5,cad:1,bob:0,look:0,speed:.1,hitFx:'magic'},
 drake:Object.assign({},KIND.dragon),
 wisp:{build:bWisp,pose:poseQ,q:{hover:.28},h:.42,r:.07,dur:.5,su:.5,cad:10,bob:0,look:.3,speed:1.7,hitFx:'magic',extra:null},
 banshee:P(bBanshee,{h:.52,r:.11,dur:.7,cad:9,bob:.01,armLx:-.8,armRx:-.8,hitFx:'magic',extra:xBanshee}),
 ghoul:P(bGhoul,{h:.42,r:.12,dur:.5,su:.5,cad:16,bob:.03,armLx:-.55,armRx:-.55,hunch:.55,speed:2.2}),
 gravecaller:C(bCaller,{h:.5,r:.12,dur:1,bolt:'#7dff9a',hunch:.2,armLx:-.5}),
 lich:C(bLich,{h:.66,r:.13,dur:1,bolt:'#b07aff',hitFx:'magic',extra:xLich,crumble:false})});
KIND.wisp.pose=(a,t)=>{poseQ(a,t);xWisp(a,t,1-a.walkW,a.walkW)};
NEWKINDS.push('devotee','bloodspeaker','scaleguard','egg','drake','wisp','banshee','ghoul','gravecaller','lich')}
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
  p.orb.scale.setScalar(p.orb.userData.r*(1+.9*w));p.orbGlow.material.opacity=Math.min(1,.6+.5*w);p.orbGlow.scale.setScalar(.28*(1+1.2*w))},
 shoot(a,u){const p=a.p,k=ph3(u,a.cfg.su),h=k[0]*(1-k[2]);
  p.armL.rotation.x=arc(p.armL.rotation.x,-1.55,-1.5,k);p.armR.rotation.x=arc(p.armR.rotation.x,-1.6,-.9,k);p.armR.rotation.z-=.35*k[0]*(1-k[1]);p.elR.rotation.x=-1.5*k[0]*(1-k[1]);p.elL.rotation.x=0;p.torso.rotation.y+=-.5*h;p.head.rotation.y+=.45*h},
 chop(a,u){ATK.slam(a,u);const p=a.p,k=ph3(u,a.cfg.su);p.armL.rotation.z=-.35*k[0]*(1-k[2]);p.armR.rotation.z=.2*k[0]*(1-k[2]);p.torso.rotation.y+=.25*k[1]*(1-k[2])},
 dual(a,u){const p=a.p,k=ph3(u,a.cfg.su),l=k[1]*(1-k[2]),w=k[0]*(1-k[1]);
  p.armR.rotation.x=arc(p.armR.rotation.x,-2.6,-.3,k);p.armL.rotation.x=arc(p.armL.rotation.x,-2.2,-.5,k);p.armR.rotation.z-=.5*w-.5*l;p.armL.rotation.z+=.5*w-.5*l;p.torso.rotation.y+=-.3*w+.45*l;p.torso.rotation.x+=-.15*w+.35*l;p.body.position.z+=.09*l;p.body.position.y+=.05*w},
 dualstab(a,u){const p=a.p,k=ph3(u,a.cfg.su),l=k[1]*(1-k[2]),w=k[0]*(1-k[1]);
  p.armR.rotation.x=arc(p.armR.rotation.x,.9,-1.6,k);p.armL.rotation.x=arc(p.armL.rotation.x,.5,-1.45,k);p.elR.rotation.x=p.elL.rotation.x=-1.2*w;p.body.position.y+=.045*Math.sin(PI*cl(u*1.15));p.body.position.z+=.1*l;p.torso.rotation.x+=-.1*w+.38*l;p.torso.rotation.y+=-.5*w+.35*l},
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
 const cs=Math.cos(ph);p.knL.rotation.x=Math.max(0,-cs)*1.15*w+.04*i;p.knR.rotation.x=Math.max(0,cs)*1.15*w+.04*i; // the lifted foot folds at the knee
 const at=a.one==='attack'?ph3(a.oneT/c.dur,c.su):null,eb=at?mix(-.9*at[0],-.08,at[1]*(1-at[2]))-.3*at[2]:-.32-.4*w-.05*br*i;p.elL.rotation.x=eb+sw*.2*w;p.elR.rotation.x=eb-sw*.2*w;
 p.body.rotation.z=cl(Math.abs(a.turn||0)*.25)*Math.sign(a.turn||0)*-.18*w; // lean into turns
 // per-kind idle flavour
 if(p.jaw)p.jaw.rotation.x=(Math.sin(t*.8+s)>.55?Math.max(0,Math.sin(t*22))*.3:0);
 if(p.orb&&a.one!=='attack'){const q=1+.12*Math.sin(t*4+s);p.orb.scale.setScalar(p.orb.userData.r*q);p.orbGlow.material.opacity=.5+.15*Math.sin(t*4+s);p.orbGlow.scale.setScalar(.28*q)}
 if(c.fidget&&a.alive){const f=(t+s*3)%3.6;
  if(f<.7)p.head.rotation.y+=Math.sin(f/.7*PI*2)*.7*i;
  else if(f>1.6&&f<2.3){const u=(f-1.6)/.7,hop=Math.sin(PI*u);p.body.position.y+=.03*hop*i;p.coin.position.y=-.115+.14*hop*i;p.coin.rotation.z=u*PI*4;p.armL.rotation.x-=.5*hop*i;p.head.rotation.x-=.3*hop*i}
  else{p.coin.position.y=-.115;p.coin.rotation.z=0}}
 if(a.kind==='ogre')p.torso.rotation.z+=Math.sin(t*.9+s)*.04*i;
 if(a.kind==='troll'){const sn=Math.max(0,Math.sin(t*.6+s));p.head.rotation.x-=sn*sn*sn*.35*i}
 if(c.extra)c.extra(a,t,i,w); /* enemies: per-kind flavour (wings, hover, snake hair, cape) */
 if(a.one==='attack')ATK[c.atk](a,a.oneT/c.dur);
 else if(a.one==='hit'){const v=Math.sin(PI*cl(a.oneT/.4));p.torso.rotation.x-=.4*v;p.body.position.z-=.05*v;p.head.rotation.x-=.25*v;p.armL.rotation.z+=.35*v;p.armR.rotation.z-=.35*v}
 else if(a.one){const u=cl(a.oneT/(a.oneDur||1.5)),v=Math.sin(PI*u),sv=Math.min(1,v*2.2); // sv: quick up, hold, quick down
  if(a.one==='poke'){p.armR.rotation.x-=1.45*sv+.3*Math.sin(a.oneT*10)*sv;p.armR.rotation.z+=.1*sv;p.torso.rotation.x+=.22*sv;p.head.rotation.x+=.18*sv;p.body.position.z+=.04*sv}
  else if(a.one==='look'){p.head.rotation.y+=Math.sin(a.oneT*2.4)*.75*sv;p.head.rotation.x+=.12*sv;p.torso.rotation.y+=Math.sin(a.oneT*2.4)*.15*sv;p.armR.rotation.x-=.9*sv;p.armR.rotation.z+=.35*sv} // hand to chin
  else if(a.one==='warm'){p.armL.rotation.x-=1.25*sv;p.armR.rotation.x-=1.25*sv;p.armL.rotation.z-=.25*sv;p.armR.rotation.z+=.25*sv;p.armL.rotation.y+=.18*Math.sin(a.oneT*9)*sv;p.armR.rotation.y-=.18*Math.sin(a.oneT*9)*sv;p.torso.rotation.x+=.1*sv;p.body.rotation.z+=.04*Math.sin(a.oneT*12)*sv} // hold hands out to the fire and rub them
  else if(a.one==='cheer'){const j=Math.abs(Math.sin(a.oneT*7))*sv;p.armL.rotation.x-=2.5*sv;p.armR.rotation.x-=2.5*sv;p.armL.rotation.z+=.35*sv;p.armR.rotation.z-=.35*sv;p.body.position.y+=.07*j;p.head.rotation.x-=.25*sv;p.knL.rotation.x+=.4*j;p.knR.rotation.x+=.4*j}
  else if(a.one==='think'){p.head.rotation.z+=.22*sv;p.head.rotation.y+=Math.sin(a.oneT*3)*.3*sv;p.armR.rotation.x-=.8*sv;p.armR.rotation.z+=.3*sv;p.armR.rotation.y+=.25*Math.sin(a.oneT*7)*sv}} // a quick scratch of the head
 if(p.bow)p.bow.rotation.x=-PI/2-p.armL.rotation.x-p.elL.rotation.x; // keep the bow upright
 if(p.staff)p.staff.rotation.x=-(p.armR.rotation.x+p.elR.rotation.x)*(a.one==='attack'?.62:.9);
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
 a.breath=0;
 if(a.one==='attack'){const u=a.oneT/c.dur,k=ph3(u,c.su),r=k[0]*(1-k[1]),l=k[1]*(1-k[2]);
  p.neck0.rotation.x+=-.45*r+.45*l;p.head.rotation.x+=.3*r-.3*l;p.jaw.rotation.x+=.7*Math.max(r*.3,l);p.torso.rotation.x+=.1*r-.06*l;p.body.position.z+=.08*l;
  p.wings.forEach((g,kk)=>{g.rotation.z+=(kk?-1:1)*.5*r});
  const fu=(u-(c.su-.1))/.4;if(fu>0&&fu<1)a.breath=Math.sin(PI*fu)}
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
function create(kind){const own=KIND[kind],k=own?kind:typeof MIN!=='undefined'&&MIN[kind]&&MIN[kind].look,cfg=KIND[k];if(!cfg)throw new Error('Unknown actor kind '+kind);return make(kind,cfg,k)} // an enemy added on enemies.html borrows the body named by its look
const RIM_H=new T.Color(.2,.17,.11),RIM_M=new T.Color(.12,.07,.17); // a faint edge light: warm on the raiders, violet on your minions
function make(kind,cfg,key){
 const a={kind,cfg,group:new T.Group(),p:{},mats:[],rim:{value:(cfg.hero?RIM_H:RIM_M).clone()},rim0:cfg.hero?RIM_H:RIM_M,alive:true,done:false,gone:false,host:null,height:cfg.h,radius:cfg.r,
  y0:FY,yaw:0,yawT:0,walkW:0,walkPh:0,forceWalk:false,one:null,oneT:0,struck:false,tgt:null,flash:0,deadT:0,fadeT:0,path:null,pathRes:null,seed:Math.random()*20,pieces:null};
 cfg.build(a);hold(a);bake(a,key);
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
 a.hit=(fx)=>{if(!a.alive)return;if(a.one!=='attack'){a.one='hit';a.oneT=0}a.flash=1;/* a blow taken mid-swing flashes but does not cancel the swing */if(fx&&a.host){const p=a.group.position;burst(fx,p.x,p.y+a.height*.55,p.z,a.height>.7?1.3:.85)}};
 a.interact=(kind,ms)=>{if(!a.alive||a.one==='attack'||a.one==='hit')return;a.one=kind;a.oneT=0;a.oneDur=(ms||1500)/1000}; // 'think' | 'look' | 'poke' | 'warm': short idle gestures (Actors.INTERACT lists them)
 a.kick=()=>{if(!a.alive)return;a.one='attack';a.oneT=0;a.struck=true;a.tgt=null}; // the lunge with nothing to hit: breaching a door
 a.die=()=>{if(!a.alive)return;a.alive=false;a.deadT=0;a.flash=.8;a.soul=!!a.host;endPath();if(a.one!=='hit')a.one=null;if(cfg.crumble||a.stone)crumble(a)};
 a.setState=(n)=>{if(n==='idle'){a.forceWalk=false;a.one=null}else if(n==='walk')a.forceWalk=true;else if(n==='attack')a.attack(null);else if(n==='hit')a.hit('hit');else if(n==='death'||n==='die')a.die()};
 a.update=(dt,t)=>update(a,dt,t);
 a.tint=(hex,f)=>{const c=col(hex);for(const o of a.skins){let g=o.geometry;if(!g.userData.mine){const n=new T.BufferGeometry();for(const k in g.attributes)n.setAttribute(k,k==='color'||k==='aM'?g.attributes[k].clone():g.attributes[k]);n.boundingSphere=g.boundingSphere;n.userData.mine=true;o.geometry=g=n}
   const C=g.attributes.color,E=g.attributes.aM;for(let i=0;i<C.count;i++)if(E.getX(i)<.45)C.setXYZ(i,mix(C.getX(i),c.r,f),mix(C.getY(i),c.g,f),mix(C.getZ(i),c.b,f));C.needsUpdate=true}}; // recolour everything but the glowing parts
 /* turned to stone: the pose freezes and the colours drain to grey, until petrify(false) brings them back */
 a.petrify=on=>{if(!!a.stone===!!on)return;a.stone=!!on;a.tint('#000',0);for(const o of a.skins){const C=o.geometry.attributes.color,M=o.geometry.attributes.aM;
  if(on){a.keep=(a.keep||new Map()).set(o,[C.array.slice(),M.array.slice()]);for(let i=0;i<C.count;i++){const l=.16+.5*(C.getX(i)*.3+C.getY(i)*.59+C.getZ(i)*.11);C.setXYZ(i,l,l*.99,l*.94);M.setXY(i,0,0)}}
  else{const k=a.keep.get(o);if(k){C.array.set(k[0]);M.array.set(k[1])}}C.needsUpdate=M.needsUpdate=true}};
 a.rise=()=>{a.riseT=0}; // climb out of the floor (summoned, respawned)
 a.setCarry=(gold)=>{ // a loot sack on the back that swells with the gold carried
  if(!a.sack){if(!(gold>0))return;const s=new T.Group();s.position.set(0,cfg.h*.42,-cfg.r*.85-.02);
   if(!SACK){const g=new T.Group(),bm=M(a,'#8a5e36'),gm=E(a,'#ffc23a',.7),rp=M(a,'#4a2e1a');add(g,GSph,bm,1,1.05,.9,0,0,0);add(g,GCn6,bm,.6,.6,.6,0,1.05,0,PI);add(g,GC8,rp,.42,.14,.42,0,.86,0);add(g,GOct,gm,.4,.3,.3,.1,1.3,.05,.3);add(g,GOct,gm,.3,.3,.35,-.25,1.25,0,.8,.4);g.updateMatrixWorld(true);const b=new Look.Batch({raw:true});b.addTree(g,new T.Matrix4());SACK=b.finish()[0];SACK.geometry.userData.own=false}
   const m=new T.Mesh(SACK.geometry,SACK.material);m.castShadow=true;s.add(m);const gl=glow(a,'#ffd23a',3.4,.45);gl.position.y=.6;s.add(gl);a.group.add(s);a.sack=s}
  a.sack.visible=gold>0;const k=Math.min(1,gold/300);a.sackK=.042+.05*k};
 a.dispose=()=>{for(const o of a.skins)if(o.geometry.userData.mine)o.geometry.deleteAttribute&&o.geometry.dispose();if(a.skel.dispose)a.skel.dispose();a.mats.forEach(m=>m.dispose());a.mats=[]};
 a.group.userData.actor=a;
 return a;
}
let SACK=null;
function crumble(a){
 a.group.updateMatrixWorld(true);const list=a.bones.filter(b=>b!==a.p.body&&b!==a.p.hips); // every limb is a bone: let them all drop
 for(const b of list)a.group.attach(b);
 a.pieces=list.map(o=>({o,v:new T.Vector3((Math.random()-.5)*.9,.3+Math.random()*.7,(Math.random()-.5)*.9),w:new T.Vector3((Math.random()-.5)*12,(Math.random()-.5)*12,(Math.random()-.5)*12),rest:o===a.p.head?.03:.022,lie:o===a.p.head||o===a.p.torso?0:PI/2*(Math.random()<.5?1:-1)}));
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
 const dy=Math.atan2(Math.sin(a.yawT-a.yaw),Math.cos(a.yawT-a.yaw));a.turn=(a.turn||0)+(dy-(a.turn||0))*(1-Math.exp(-dt*8));if(a.alive)a.yaw+=dy*(1-Math.exp(-dt*9));g.rotation.y=a.yaw;
 if(a.one){a.oneT+=dt;
  if(a.one==='attack'&&!a.struck&&a.oneT>=c.dur*c.su){a.struck=true;onStrike(a)}
  if(a.oneT>=(a.one==='attack'?c.dur:a.one==='hit'?.45:(a.oneDur||9)))a.one=null}
 if(!a.alive)a.deadT+=dt;
 if(a.pieces){for(const pc of a.pieces){const o=pc.o;if(pc.v.lengthSq()<1e-5&&o.position.y<=pc.rest+1e-4){if(pc.lt<.5){pc.lt+=dt;const k=1-Math.exp(-dt*14);o.rotation.x+=(pc.lie-o.rotation.x)*k;o.rotation.z*=1-k}continue}
   pc.v.y-=3.2*dt;o.position.addScaledVector(pc.v,dt);o.rotation.x+=pc.w.x*dt;o.rotation.y+=pc.w.y*dt;o.rotation.z+=pc.w.z*dt;
   if(o.position.y<pc.rest){o.position.y=pc.rest;pc.v.y=-pc.v.y*.25;pc.v.x*=.5;pc.v.z*=.5;pc.w.multiplyScalar(.4);if(Math.abs(pc.v.y)<.08){pc.v.set(0,0,0);pc.w.set(0,0,0);pc.lt=0;o.rotation.x=Math.atan2(Math.sin(o.rotation.x),Math.cos(o.rotation.x));o.rotation.z=Math.atan2(Math.sin(o.rotation.z),Math.cos(o.rotation.z))}}}}
 else if(!a.stone||!a.alive){if(c.pose)c.pose(a,t);else if(c.dragon)poseD(a,t);else poseH(a,t);if(a.alive&&a.one==='attack')lunge(a);
  if(a.riseT!==undefined){a.riseT+=dt;const u=ease(a.riseT/.55);a.p.body.position.y-=(1-u)*a.cfg.h*1.05;if(u>=1)a.riseT=undefined}
  if(a.breath>0&&a.host)breathe(a,dt)}
 if(a.sack&&a.sack.visible){const s0=a.sack.scale.x,n=s0+(a.sackK-s0)*(1-Math.exp(-dt*6));a.sack.scale.setScalar(s0===1?a.sackK*.5:n);a.sack.rotation.z=.1*Math.sin(a.walkPh)*a.walkW;if(!a.alive)a.sack.visible=false}
 if(a.flash>0){a.flash=Math.max(0,a.flash-dt*4.5);const f=a.flash;a.rim.value.copy(a.rim0).lerp(FLASH,f);for(const o of a.skins)o.material.emissive.copy(FLASH).multiplyScalar(f*.5)}
 // death: fade out (skeleton bones stay on the floor)
 const fadeAt=c.crumble||a.lie/* a corpse kept for a Ghoul */?1e9:a.stone?3.5:c.dragon?2.2:1.7;
 if(!a.alive&&a.deadT>fadeAt&&!a.gone){if(!a.fadeT){a.mats.forEach(m=>{m.transparent=true});for(const o of a.skins)o.castShadow=false;if(a.soul)Look.VFX.soul(g.position.x,a.y0+.1,g.position.z,c.hero?'#9ad0ff':'#c890ff')}a.fadeT+=dt;const o=Math.max(0,1-a.fadeT/.8);
  a.fadeK=o;a.mats.forEach(m=>m.opacity=(m.userData.op||1)*o);g.position.y=a.y0-.08*(1-o);if(o<=0){g.visible=false;a.gone=true}}
}
const FLASH=new T.Color(1.5,.5,.4);
function at2(a,s){const pa=a.path;let i=1;while(i<pa.cum.length-1&&pa.cum[i]<s)i++;const s0=pa.cum[i-1],s1=pa.cum[i],f=s1>s0?(s-s0)/(s1-s0):1;return{x:mix(pa.P[i-1].x,pa.P[i].x,f),z:mix(pa.P[i-1].z,pa.P[i].z,f)}}
const V0=new T.Vector3(),V1=new T.Vector3();
/* the dragon's breath: a stream of fire particles out of its mouth */
function breathe(a,dt){a.fxT=(a.fxT||0)+dt*110*a.breath;const p=a.p.puff.getWorldPosition(V0),n=Math.min(6,a.fxT|0);a.fxT-=n;const sx=Math.sin(a.yaw),sz=Math.cos(a.yaw);
 for(let i=0;i<n;i++){const v=Look.R(1.2,2.4),q=Look.R(-.34,.34);Look.Parts.emit({x:p.x,y:p.y,z:p.z,vx:(sx+sz*q)*v,vy:Look.R(-.7,.05),vz:(sz-sx*q)*v,life:Look.R(.3,.6),size:Look.R(.12,.24),grow:1.6,color:(a.elCol?[a.elCol,a.elCol,'#ffffff']:['#ff5a1a','#ff9a30','#ffe08a'])[i%3],g:-.5,drag:1.6})}}
const sweepCol=a=>a.cfg.hero?'#fff0c8':a.kind==='skeleton'?'#a8ffc0':a.kind==='vampire'?'#ff5a7a':a.kind==='ghost'?'#9ad8ff':a.kind==='wisp'||a.kind==='banshee'?'#8affe0':'#ffb088';
function onStrike(a){
 const c=a.cfg;if(!a.host)return;a.group.updateMatrixWorld(true);
 const q=a.group.position,sx=Math.sin(a.yaw),sz=Math.cos(a.yaw),y=a.y0+a.height*.5,r=Math.max(.24,a.radius+.2),arcAt=(tilt,k,h)=>a.host(Look.slash(q.x+sx*.05,h||y,q.z+sz*.05,a.yaw,r*k,sweepCol(a),tilt));
 if(c.atk==='slash')arcAt(.55,1.15);else if(c.atk==='chop')arcAt(1.35,1.5);else if(c.atk==='dual'){arcAt(.7,1.25);arcAt(-.7,1.25)}else if(c.atk==='stab')arcAt(1.2,.8);else if(c.atk==='dualstab'){arcAt(1,.95);arcAt(-1,.95)}
 else if(c.atk==='slam'){const x=q.x+sx*(a.radius+.16),z=q.z+sz*(a.radius+.16);Look.VFX.dust(x,FY+.04,z,1.2);a.host(Look.ring(x,FY+.03,z,.62,'#ffc890',.4));if(typeof R3!=='undefined')R3.shake(.1)}
 else if(!c.ranged&&c.pose){arcAt(1.1,.75,a.y0+a.height*.4);arcAt(-1.1,.75,a.y0+a.height*.4)} // claws and teeth
 if(!c.ranged||!a.tgt)return;
 const from=new T.Vector3();(a.p.orb||a.p.bow||a.p.puff||a.p.head).getWorldPosition(from);
 const tp=a.tgt.group.position,to=new T.Vector3(tp.x,tp.y+a.tgt.height*.55,tp.z);
 if(c.ranged==='bolt')Look.Parts.emit({x:from.x,y:from.y,z:from.z,life:.22,size:.55,color:a.elCol||c.bolt||'#7ad8ff'});
 a.host(projectile(c.ranged,from,to,a.elCol||c.bolt));
}

/* ---------- soft contact shadows under every creature: one mesh for all of them ---------- */
const blobs=(function(){
 const MAX=72,P=new Float32Array(MAX*18),A=new Float32Array(MAX*6),U=new Float32Array(MAX*12),Q=[[-1,-1],[1,1],[1,-1],[-1,-1],[-1,1],[1,1]];for(let i=0;i<MAX*6;i++){U[i*2]=Q[i%6][0];U[i*2+1]=Q[i%6][1]}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3).setUsage(T.DynamicDrawUsage));g.setAttribute('aA',new T.BufferAttribute(A,1).setUsage(T.DynamicDrawUsage));g.setAttribute('uv',new T.BufferAttribute(U,2));g.setDrawRange(0,0);
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:'attribute float aA;varying vec2 u;varying float a;void main(){u=uv;a=aA;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 u;varying float a;void main(){float d=max(0.,1.-dot(u,u));gl_FragColor=vec4(.02,.0,.04,d*a);}'}),mesh=new T.Mesh(g,m);mesh.frustumCulled=false;mesh.renderOrder=1;
 return{mesh,update(list){let n=0;for(const a of list){if(n>=MAX)break;if(!a.skins||!a.group.visible||a.gone)continue;const p=a.group.position,r=(a.radius||.12)*1.45+.02,y=p.y+.008,o=(a.pieces?Math.max(0,.6-a.deadT*.4):.62)*(a.fadeK===undefined?1:a.fadeK);
   for(let i=0;i<6;i++){const k=n*6+i;P[k*3]=p.x+Q[i][0]*r;P[k*3+1]=y;P[k*3+2]=p.z+Q[i][1]*r;A[k]=o}n++}
  g.setDrawRange(0,n*6);g.attributes.position.needsUpdate=g.attributes.aA.needsUpdate=true}}})();

/* ---------- effects ---------- */
const fxm={};
function fxMat(hex,std){const k=hex+(std?'s':'');return fxm[k]||(fxm[k]=std?new T.MeshStandardMaterial({color:col(hex),roughness:.9,flatShading:true}):new T.MeshBasicMaterial({color:col(hex),toneMapped:false}))}
function fxSprite(hex,size){const m=new T.SpriteMaterial({map:glowMap(),color:new T.Color(hex),blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false,opacity:.8});const s=new T.Sprite(m);s.scale.set(size,size,1);return s}
const NOTHING=()=>({group:new T.Group(),done:true,update(){},dispose(){}});
let spikeG=null;
/* a puff of something at a point. The sparks go straight to the shared particle system; only the spikes are an object */
function burst(kind,x,y,z,s){
 s=s||1;
 if(kind!=='spikes'){(Look.VFX[kind]||Look.VFX.hit)(x,y,z,Math.min(1.8,s)*.8);return NOTHING()}
 if(!spikeG){const b=new Look.Batch({raw:true}),root=new T.Group(),m=M(null,'#c8ccd8',METAL),d=M(null,'#7a2a30');for(let i=0;i<7;i++){const an=i/7*PI*2,r=i?.11:0,h=.22+(i%3)*.04;add(root,GCn4,m,.025,h,.025,Math.cos(an)*r,h/2,Math.sin(an)*r);add(root,GCn4,d,.012,.05,.012,Math.cos(an)*r,h-.02,Math.sin(an)*r)}root.updateMatrixWorld(true);b.addTree(root,new T.Matrix4());spikeG=b.finish()[0];spikeG.geometry.userData.own=false}
 const g=new T.Group(),o=new T.Mesh(spikeG.geometry,spikeG.material);o.castShadow=true;g.add(o);g.position.set(x,y,z);g.scale.y=.001;Look.VFX.hit(x,y+.2,z,.7,'#ffb0a0');let t=0;
 return{group:g,done:false,update(dt){t+=dt;g.scale.y=Math.max(.001,t<.08?t/.08*1.15:t<.16?1.15-(t-.08)/.08*.15:t<.5?1:1-(t-.5)/.25);if(t>.75)this.done=true},dispose(){}}}
function projectile(kind,from,to,hex){
 const g=new T.Group(),own=[];g.position.copy(from);
 const big=kind==='fire',c1=hex||(big?'#ff6a1a':'#6fd8ff');let trail=null;
 if(kind==='arrow'){const sh=new T.Mesh(GB,fxMat('#8a5a30',true));sh.scale.set(.01,.01,.22);g.add(sh);const hd=new T.Mesh(GCn4,fxMat('#e8ecf8'));hd.scale.set(.014,.036,.014);hd.rotation.x=PI/2;hd.position.z=.12;g.add(hd);const f=new T.Mesh(GB,fxMat('#eeeae0',true));f.scale.set(.03,.003,.036);f.position.z=-.09;g.add(f);trail={color:'#fff0d0',size:.05,life:.22,n:70}}
 else if(kind==='rock'){const o=new T.Mesh(GIco,fxMat('#7a7064',true));o.scale.set(.07,.06,.065);o.castShadow=true;g.add(o);trail={color:'#5a5060',size:.12,life:.4,n:30,shape:2,solid:.35}}
 else if(kind==='web'){const o=new T.Mesh(GIco,fxMat('#f2f2ee'));o.scale.setScalar(.04);g.add(o);trail={color:'#e8e8f0',size:.05,life:.35,n:60,shape:1}}
 else if(kind==='gaze'){const o=new T.Mesh(GOct,fxMat('#d8ff7a'));o.scale.set(.02,.02,.16);g.add(o);const s=fxSprite('#b0ff4a',.4);own.push(s.material);g.add(s);trail={color:'#b0ff4a',size:.1,life:.3,n:80}}
 else{const o=new T.Mesh(GIco,fxMat(big?'#ffe080':'#f4fcff'));o.scale.setScalar(big?.045:.024);g.add(o);const s=fxSprite(c1,big?.75:.42);own.push(s.material);g.add(s);trail=big?{color:hex||'#ff8a2a',size:.2,life:.4,n:75,up:.35}:{color:c1,size:.09,life:.36,n:70}}
 const d=from.distanceTo(to),dur=Math.max(.1,d/(PSPEED[kind]||4)),arcH=kind==='arrow'?d*.1:kind==='rock'?d*.25:kind==='web'?d*.12:kind==='gaze'?0:.03;let t=0,acc=0;
 const posAt=(u,v)=>v.copy(from).lerp(to,u).setY(mix(from.y,to.y,u)+arcH*4*u*(1-u));
 return{group:g,done:false,update(dt){t+=dt;const u=Math.min(1,t/dur);posAt(u,V0);g.position.copy(V0);
  if(kind==='arrow'||kind==='gaze')g.lookAt(posAt(Math.min(1,u+.05),V1));else{g.rotation.x+=dt*9;g.rotation.y+=dt*7}
  acc+=dt*trail.n;for(;acc>=1;acc--)Look.Parts.emit({x:V0.x+Look.R(-.015,.015),y:V0.y+Look.R(-.015,.015),z:V0.z+Look.R(-.015,.015),vy:trail.up||0,life:trail.life*Look.R(.6,1),size:trail.size,color:trail.color,shape:trail.shape||0,solid:trail.solid||0,minor:true});
  if(u>=1){this.done=true;if(big&&hex&&hex!=='#ff6a1a')Look.VFX.magic(to.x,to.y,to.z,1,hex);else if(big)Look.VFX.fire(to.x,to.y,to.z,.7);else if(kind==='rock')Look.VFX.dust(to.x,to.y,to.z,.9);else if(kind==='bolt')Look.VFX.magic(to.x,to.y,to.z,.6,c1)}},dispose(){own.forEach(m=>m.dispose())}};
}

/* ---------- debug: every kind in a row on the current board ---------- */
const ALL=['skeleton','goblin','ogre','troll','dragon','knight','mage','archer'];
function showcase(state){
 const N=G.N,list=[],r=Math.SQRT1_2,gap={skeleton:.3,goblin:.25,ogre:.38,troll:.38,dragon:.75,knight:.3,mage:.3,archer:.3};
 for(const[row,ks]of[[-.7,ALL.slice(0,5)],[.9,ALL.slice(5)]]){let tot=0;ks.forEach(k=>tot+=gap[k]*2);let x=-tot/2;
  for(const k of ks){x+=gap[k];const a=create(k);a.place(N/2+x*r+row*r,N/2-x*r+row*r,PI/4);list.push(a);x+=gap[k]}}
 R3.setActors(list);if(state)list.forEach(a=>a.setState(state));return list;
}
/* ---------- hero classes (core.js HERO_CLASS / CHAINS). kind: base stats and gait, S: what bHero dresses it in, s: scale (higher tiers are bigger), halo, bolt: colour of its magic ---------- */
const HERO_LOOK={
 warrior:{kind:'knight',s:.98,S:{body:'plate',head:'open',pri:'#b8323a',sec:'#7a1e26',wpn:'sword',off:'round',hair:'#6a3a1e'}},
 knight:{kind:'knight',s:1.07,S:{body:'plate',head:'closed',pri:'#2f62c8',sec:'#1e3f8a',wpn:'sword',off:'kite',plume:'#e8453c'}},
 champion:{kind:'knight',s:1.18,atk:'chop',S:{body:'plate',head:'winged',pri:'#8a2030',sec:'#5a1420',met:'#e6c25a',metD:'#9a7430',trim:'#fff0c0',wpn:'great',cape:'#c02a34'}},
 berserker:{kind:'knight',s:1.14,atk:'dual',S:{body:'bare',head:'horned',pri:'#7a4a24',sec:'#5a4030',hair:'#d8602a',wpn:'axes',metD:'#5a5662'}},
 thief:{kind:'archer',s:.9,atk:'stab',S:{body:'leather',head:'hood',pri:'#6a5236',sec:'#3e3226',wpn:'dagger'}},
 rogue:{kind:'archer',s:.98,atk:'dualstab',S:{body:'leather',head:'mask',pri:'#5a3a8a',sec:'#33244e',wpn:'daggers',cape:'#4a2e74',capeL:.17}},
 assassin:{kind:'archer',s:1.05,atk:'dualstab',S:{body:'leather',head:'mask',pri:'#26222e',sec:'#14121a',lea:'#1e1a24',trim:'#8a1420',wpn:'daggers',scarf:'#d01828',eyes:'#ff3a3a',glowW:'#ff5a5a'}},
 mage:{kind:'mage',s:.98,S:{body:'robe',head:'hat',pri:'#3458d0',sec:'#22388e',wpn:'staff',orb:'#6fd8ff',beard:'#a07850',beardL:.07,hair:'#8a6440'}},
 wizard:{kind:'mage',s:1.06,shot:'fire',S:{body:'robe',head:'hat',pri:'#7a34c8',sec:'#46207e',wpn:'staff',orb:'#ff9a3a',beard:'#ece8f2',beardL:.13,hair:'#dcd8e4',off:'book',wood:'#4a2e20'}},
 archmage:{kind:'mage',s:1.16,shot:'fire',halo:'#c8a0ff',S:{body:'robe',head:'crown',pri:'#efe8fa',sec:'#6a3ac0',wpn:'staff',orb:'#e0a0ff',sharp:true,big:1.25,beard:'#ffffff',hair:'#f0ecf8',cape:'#5a2ab0',moons:true,wood:'#d8c8f0'}},
 scout:{kind:'archer',s:.95,S:{body:'leather',head:'cap',pri:'#8a9a3a',sec:'#5a4a2a',wpn:'bow',bow:.13,quiver:true,hair:'#c8803a'}},
 archer:{kind:'archer',s:1.04,S:{body:'leather',head:'hood',pri:'#3a8a4a',sec:'#2b5a34',wpn:'bow',bow:.17,quiver:true}},
 ranger:{kind:'archer',s:1.12,S:{body:'leather',head:'stag',pri:'#1f6a48',sec:'#3a3020',wpn:'bow',bow:.2,quiver:true,cape:'#17503a',wood:'#5a3a20',trim:'#c8e07a',plume:'#c8e07a'}},
 priest:{kind:'mage',s:.95,bolt:'#ffe08a',S:{body:'robe',head:'veil',pri:'#f2ece0',sec:'#5a9ad0',wpn:'staff',sun:true,orb:'#fff0a0',hair:'#7a4a2a'}},
 cleric:{kind:'mage',s:1.04,bolt:'#ffe08a',S:{body:'robe',head:'mitre',pri:'#e8c86a',sec:'#f6f0e2',wpn:'mace',orb:'#ffe07a',off:'book',cape:'#f2ece0',capeL:.2,trim:'#b8862a'}},
 paladin:{kind:'knight',s:1.12,halo:'#ffe9a0',S:{body:'plate',head:'open',pri:'#f0e8d4',sec:'#c8a860',met:'#e4e8f2',metD:'#a8a68e',wpn:'hammer',off:'tower',emblem:'#ffd040',cape:'#3a6ad0',hair:'#e0b060'}},
 archon:{kind:'knight',s:1.24,atk:'chop',halo:'#fff0b0',S:{body:'plate',head:'long',circlet:true,pri:'#fff6e0',sec:'#e0c070',met:'#fff0c8',metD:'#c8a050',wpn:'great',glowW:'#ffe08a',wings:true,hair:'#f8e8b0'}}};
const HCFG={};
function heroCfg(cls){if(HCFG[cls])return HCFG[cls];const lk=HERO_LOOK[cls]||HERO_LOOK.knight,b=KIND[lk.kind],c=Object.assign({},b,{build:a=>bHero(a,lk.S),extra:xHero,hero:true});
 if(lk.atk){c.atk=lk.atk;c.ranged=undefined;c.dur=lk.atk==='chop'?.85:lk.atk==='dual'?.7:lk.atk==='slash'?.75:.55;c.su=.55;c.hitFx='hit'}
 if(lk.kind==='archer'&&lk.atk){c.armLx=c.armRx=-.35;c.hunch=.16;c.armZ=.2}
 if(lk.shot){c.ranged=lk.shot;c.hitFx=lk.shot}c.bolt=lk.bolt;return HCFG[cls]=c}
function createHero(cls){
 const lk=HERO_LOOK[cls]||HERO_LOOK.knight,a=make(lk.kind,heroCfg(cls),'h:'+(HERO_LOOK[cls]?cls:'knight'));
 const s=lk.s||1;if(s!==1){a.group.scale.setScalar(s);a.height*=s;a.radius*=s}
 if(lk.halo){const g=glow(a,lk.halo,.55,.42);g.position.set(0,.1,-.03);a.p.head.add(g);a.halo=g}
 a.cls=cls;return a}
return{create,createHero,HERO_LOOK,burst,projectile,blobs,showcase,KINDS:ALL.concat(NEWKINDS),NEWKINDS,FY};
})();
