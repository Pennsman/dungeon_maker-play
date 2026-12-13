'use strict';
/* three.js renderer. One WebGL canvas covers the window; the board and the two tile "cards" are drawn into scissored viewports. */
const R3=(function(){
const T=THREE;
let renderer,stageEl,cardEls={},board=null,cards={},cam,cardCam,raycaster=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),0);
let viewNs=10,azTarget=Math.PI/4,azCur=Math.PI/4,zoom=1,zoomT=1,time=0,panX=0,panZ=0,panTX=0,panTZ=0,tScale=1,viewN=10;
const TH=0.14,TALL=0.95,LOW=0.14,FY=.07; // FY: top of the floor flagstones (props stand on it)

/* ---------- materials & geometry ---------- */
const col=h=>new T.Color(h).convertSRGBToLinear();
const matCache={};
function mat(hex,o){const k=hex+(o?JSON.stringify(o):'');return matCache[k]||(matCache[k]=new T.MeshStandardMaterial(Object.assign({color:col(hex),roughness:.88,metalness:0,flatShading:true},o||{})))}
function emis(hex,i){const k='e'+hex+i;return matCache[k]||(matCache[k]=new T.MeshStandardMaterial({color:col(hex),emissive:col(hex),emissiveIntensity:i,roughness:.6,flatShading:true}))}
function basic(hex){const k='b'+hex;return matCache[k]||(matCache[k]=new T.MeshBasicMaterial({color:col(hex)}))}
function hot(hex){const k='h'+hex;return matCache[k]||(matCache[k]=new T.MeshBasicMaterial({color:col(hex),toneMapped:false}))} // flames: unshaded, not tone-mapped
const VC=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.92,metalness:0,flatShading:true});
const WALLC=['#4c3482','#573d90','#443074','#5f4698','#50397e','#402b6c'],CAPC=['#7a62b4','#866ec0','#6e56a6','#9078c8'],FLOORC=['#43326a','#4d3a76','#3a2a5e','#544282','#463466'];
const BOOKC=['#b04a5a','#4a7bb0','#c9a24a','#5aa06a','#8a5ab0','#d9d0c0','#a0522d'];
const UB=new T.BoxGeometry(1,1,1),UC=new T.CylinderGeometry(1,1,1,10),UO=new T.OctahedronGeometry(1),UCone=new T.ConeGeometry(1,1,4),UFl=new T.ConeGeometry(1,1,5),USph=new T.SphereGeometry(1,8,6),UHalf=new T.CircleGeometry(1,12,0,Math.PI),UTorus=new T.TorusGeometry(1,.32,5,10,Math.PI),URing=new T.TorusGeometry(1,.25,4,10);
const UBarrel=new T.LatheGeometry([[0,0],[.86,0],[.95,.18],[1,.5],[.95,.82],[.86,1],[0,1]].map(p=>new T.Vector2(p[0],p[1])),10);
function hf(x,y,z,s){const h=Math.sin(x*127.1+y*311.7+z*74.7+s*19.19)*43758.5453;return h-Math.floor(h)}
const ROCKS=[];
for(let s=0;s<10;s++){const g=new T.BoxGeometry(1,1,1);const p=g.attributes.position,j=.13;
 for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i);p.setXYZ(i,x+(hf(x,y,z,s)-.5)*j,y+(hf(y,z,x,s+3)-.5)*j,z+(hf(z,x,y,s+7)-.5)*j)}
 g.computeVertexNormals();ROCKS.push(g)}
const GHOSTW=new T.MeshStandardMaterial({color:col('#8a7aa8'),transparent:true,opacity:.3,roughness:1,depthWrite:false});
function mesh(g,m,sx,sy,sz,x,y,z,shadow){const o=new T.Mesh(g,m);o.scale.set(sx,sy,sz);o.position.set(x,y,z);o.castShadow=shadow!==false;o.receiveShadow=true;return o}
function radTex(stops){const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);stops.forEach(s=>g.addColorStop(s[0],s[1]));x.fillStyle=g;x.fillRect(0,0,64,64);return new T.CanvasTexture(c)}
let glowTex=null,poolTex=null;
function glow(color,size,op){
 if(!glowTex)glowTex=radTex([[0,'rgba(255,255,255,1)'],[.3,'rgba(255,255,255,.4)'],[1,'rgba(255,255,255,0)']]);
 const s=new T.Sprite(new T.SpriteMaterial({map:glowTex,color:new T.Color(color),blending:T.AdditiveBlending,transparent:true,depthWrite:false,opacity:op,toneMapped:false}));
 s.scale.set(size,size,1);s.userData.op=op;return s;
}
/* flat additive light pool painted onto the floor / wall around a light source */
function pool(color,size,op,vertical){
 if(!poolTex)poolTex=radTex([[0,'rgba(255,255,255,.9)'],[.25,'rgba(255,255,255,.5)'],[.6,'rgba(255,255,255,.14)'],[1,'rgba(255,255,255,0)']]);
 const m=new T.MeshBasicMaterial({map:poolTex,color:new T.Color(color),blending:T.AdditiveBlending,transparent:true,depthWrite:false,opacity:op,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
 const o=new T.Mesh(new T.PlaneGeometry(size,size),m);o.geometry.userData.own=true;if(!vertical)o.rotation.x=-Math.PI/2;o.userData.op=op;o.userData.keep=true;o.renderOrder=2;return o;
}
function newB(){return{anims:[],sources:[],walls:[]}}

/* ---------- vertex-coloured chunky box builder (merged static geometry) ---------- */
const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};
const FACES=[[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3],[0,2,3,1],[4,5,7,6]];
function GB(){return{p:[],c:[]}}
function gbBox(b,sx,sy,sz,x,y,z,color,jit,rng,shade,topLift){
 const v=[];
 for(let i=0;i<8;i++){const up=i&2;v.push([x+((i&1)?sx:-sx)/2+(rng()-.5)*jit,y+(up?sy:-sy)/2+(rng()-.5)*jit*(up?1:.25),z+((i&4)?sz:-sz)/2+(rng()-.5)*jit])}
 for(let f=0;f<6;f++){const q=FACES[f],lift=f===3?(topLift||1):1;
  for(const k of[q[0],q[1],q[2],q[0],q[2],q[3]]){const p=v[k];b.p.push(p[0],p[1],p[2]);const s=(shade?shade(p[0],p[1],p[2]):1)*lift;b.c.push(color.r*s,color.g*s,color.b*s)}}
}
function gbGeo(b){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));g.computeVertexNormals();g.computeBoundingSphere();return g}
function vary(hex,rng,amt){const c=col(hex),f=1+(rng()-.5)*amt;c.r*=f*(1+(rng()-.5)*.1);c.g*=f;c.b*=f*(1+(rng()-.5)*.1);return c}
/* walls: courses of jittered bricks over a recessed mortar core; vertices ordered by course so drawRange can drop whole courses */
const NC=6,CH=TALL/NC,WALLV=[],CAPV=[];
const wallShade=(x,y)=>(.42+.58*ss(-.02,.36,y))*(.92+.16*y/TALL);
const WIN_HW=.25,WIN_LO=2,WIN_HI=5; // a window wall leaves courses WIN_LO..WIN_HI-1 open for |x|<WIN_HW
function wallVariant(k,win){
 const key=(win?'w':'')+k;if(WALLV[key])return WALLV[key];
 const rng=mulberry32(k*977+31),b=GB(),ends=[],mortar=col('#1f1329');
 for(let i=0;i<NC;i++){const y0=i*CH,hole=win&&i>=WIN_LO&&i<WIN_HI,spans=hole?[[-.515,-WIN_HW],[WIN_HW,.515]]:[[-.515,.515]];
  for(const[a,z]of spans)gbBox(b,z-a+(hole?0:0),CH,TH-.035,(a+z)/2,y0+CH/2,TH/2,mortar,0,rng,wallShade);
  let x=-.515-(i%2?.09+rng()*.08:rng()*.04);
  while(x<.515){const bw=.2+rng()*.16;
   for(const[a,z]of spans){const x0=Math.max(x,a),x1=Math.min(x+bw,z);
    if(x1-x0>.05)gbBox(b,x1-x0-.017,CH-.02,TH+.008+rng()*.02,(x0+x1)/2,y0+CH/2,TH/2+(rng()-.5)*.014,vary(WALLC[(rng()*WALLC.length)|0],rng,.22),.02,rng,wallShade,1.12)}
   x+=bw}
  ends.push(b.p.length/3)}
 return WALLV[key]={geo:gbGeo(b),ends};
}
function capVariant(k){
 if(CAPV[k])return CAPV[k];
 const rng=mulberry32(k*131+5),b=GB();let x=-.52;
 const ws=[.3+rng()*.1,.3+rng()*.1];ws.push(1.04-ws[0]-ws[1]);
 ws.forEach(bw=>{const hh=.1+rng()*.04;gbBox(b,bw-.014,hh,TH+.06+rng()*.03,x+bw/2,hh/2-.012,TH/2+(rng()-.5)*.01,vary(CAPC[(rng()*CAPC.length)|0],rng,.18),.03,rng,null,1.18);x+=bw});
 return CAPV[k]=gbGeo(b);
}
/* floors: irregular flagstones on a dark grout bed, baked darkening along walled edges */
const FLOORV={};
function floorGeo(v,mask){
 const key=v+'_'+mask;if(FLOORV[key])return FLOORV[key];
 const rng=mulberry32(v*7919+11),b=GB(),flip=rng()<.5;
 const ao=(x,y,z)=>{let f=1;const ds=[z,1-x,1-z,x];for(let d=0;d<4;d++)if(mask>>d&1)f*=.36+.64*ss(.02,.36,ds[d]);return f};
 const put=(sx,sy,sz,x,y,z,c,j,tl)=>flip?gbBox(b,sz,sy,sx,z,y,x,c,j,rng,ao,tl):gbBox(b,sx,sy,sz,x,y,z,c,j,rng,ao,tl);
 put(.99,.03,.99,.5,.015,.5,col('#170e1f'),0);
 const rows=rng()<.4?3:4,M=.014,G2=.011;let z=M;
 for(let r=0;r<rows;r++){const rh=r===rows-1?1-M-z:(1-2*M)/rows+(rng()-.5)*.08;
  const n=2+((rng()*2.2)|0);let x=M;
  for(let s=0;s<n;s++){const sw=s===n-1?1-M-x:(1-2*M)/n+(rng()-.5)*.1,h=.043+rng()*.012;
   put(sw-2*G2,h,rh-2*G2,x+sw/2,.024+h/2,z+rh/2,vary(FLOORC[(rng()*FLOORC.length)|0],rng,.24),.014,1.1);x+=sw}
  z+=rh}
 const peb=rng()<.5?1:0;for(let i=0;i<peb;i++){const s=.025+rng()*.02;put(s,s*.5,s*1.3,.12+rng()*.76,FY+s*.2,.12+rng()*.76,vary('#5a4a72',rng,.3),.012)}
 return FLOORV[key]=gbGeo(b);
}
/* merge static meshes of a prop/feature group per material (cuts draw calls a lot) */
function mergeStatic(g,skip){
 g.updateMatrixWorld(true);
 const inv=new T.Matrix4().copy(g.matrixWorld).invert(),buckets=new Map(),m4=new T.Matrix4();
 g.traverse(o=>{if(!o.isMesh||skip.has(o)||o.userData.keep||o.material.vertexColors)return;const k=o.material.uuid+(o.castShadow?'s':'n');let b=buckets.get(k);if(!b)buckets.set(k,b={m:o.material,cs:o.castShadow,list:[]});b.list.push(o)});
 for(const b of buckets.values()){if(b.list.length<2)continue;
  let n=0;const gs=b.list.map(o=>{m4.multiplyMatrices(inv,o.matrixWorld);const ge=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();ge.applyMatrix4(m4);n+=ge.attributes.position.count;return ge});
  const P=new Float32Array(n*3),N=new Float32Array(n*3);let off=0;
  for(const ge of gs){P.set(ge.attributes.position.array,off*3);N.set(ge.attributes.normal.array,off*3);off+=ge.attributes.position.count;ge.dispose()}
  const mg=new T.BufferGeometry();mg.setAttribute('position',new T.BufferAttribute(P,3));mg.setAttribute('normal',new T.BufferAttribute(N,3));mg.userData.own=true;
  const o=new T.Mesh(mg,b.m);o.castShadow=b.cs;o.receiveShadow=true;g.add(o);b.list.forEach(x=>x.parent.remove(x))}
}

/* ---------- fire pieces ---------- */
const FLAMES=[[0,0,.1,.3,'#ff3a0e'],[-.065,.015,.065,.2,'#ff5a14'],[.065,.01,.065,.22,'#ff5a14'],[0,.03,.07,.21,'#ff9a26'],[-.025,.045,.04,.13,'#ffd060'],[.02,.05,.03,.09,'#fff2c0']];
function flames(B,g,x,y,z,s,seed){
 FLAMES.forEach((f,i)=>{const o=mesh(UFl,hot(f[4]),f[2]*s,f[3]*s,f[2]*s,x+f[0]*s,y+f[3]*s/2,z+f[1]*s,false);o.rotation.y=i;g.add(o);B.anims.push({k:'flame',o,ph:seed+i*1.37,base:o.scale.clone(),y0:y})});
 for(let i=0;i<5;i++){const e=mesh(UB,hot(i%2?'#ffb347':'#ff7a2a'),1,1,1,x,y,z,false);g.add(e);B.anims.push({k:'ember',o:e,x:x+(hf(i,seed,1,2)-.5)*.14*s,y:y+.05,z:z+(hf(i,seed,3,4)-.5)*.08*s,r:.45*s+.1,sp:.35+hf(i,seed,5,6)*.3,ph:hf(i,seed,7,8),s:.018*s})}
}
function logs(g,x,y,z,s){
 const bark=mat('#3e2414'),cut=mat('#8a5a34');
 for(const[dx,ry]of[[-.04,.35],[.04,-.35],[0,1.57]]){const l=mesh(UC,bark,.032*s,.3*s,.032*s,x+dx*s,y,z,true);l.rotation.z=Math.PI/2;l.rotation.y=ry;g.add(l)}
}

/* ---------- wall features (local space: x along the wall, z out of the interior face, y up) ---------- */
const IRON='#241c2a';
function rock(g,m,sx,sy,sz,x,y,z,i){g.add(mesh(ROCKS[i%10],m,sx,sy,sz,x,y,z))}
function fLamp(B,g,seed,root){
 const ir=mat(IRON,{roughness:.5,metalness:.5});
 g.add(mesh(UB,ir,.08,.1,.02,0,.8,TH+.01));g.add(mesh(UB,ir,.025,.025,.2,0,.8,TH+.11));g.add(mesh(UB,ir,.012,.07,.012,0,.76,TH+.2));
 const ly=.62,lz=TH+.2;
 g.add(mesh(UCone,ir,.085,.07,.085,0,ly+.115,lz));g.add(mesh(UB,ir,.12,.018,.12,0,ly+.08,lz));g.add(mesh(UB,ir,.11,.022,.11,0,ly-.08,lz));
 for(const[x,z]of[[-1,-1],[1,-1],[-1,1],[1,1]])g.add(mesh(UB,ir,.014,.15,.014,x*.048,ly,lz+z*.048));
 g.add(mesh(UB,emis('#ffb347',2.6),.07,.12,.07,0,ly,lz,false));
 const gl=glow('#ffa040',1.1,.55);gl.position.set(0,ly,lz+.02);g.add(gl);B.anims.push({k:'glow',o:gl,ph:seed});
 const wp=pool('#ff8a2a',.9,.22,true);wp.position.set(0,ly-.02,TH+.012);g.add(wp);B.anims.push({k:'glow',o:wp,ph:seed});
 const fp=pool('#ff7a24',1.1,.14);fp.position.set(0,FY+.012,TH+.42);g.add(fp);B.anims.push({k:'glow',o:fp,ph:seed});
 B.sources.push({root,x:0,y:ly,z:TH+.3,kind:'lamp',i:1.6,d:2.7,ph:seed});
}
function fFire(B,g,seed,root){
 const st=[mat('#7a5a94'),mat('#6c4e86'),mat('#866aa0')],dark=mat('#0c050c',{roughness:1}),rr=mulberry32(seed+3);
 g.add(mesh(ROCKS[seed%10],mat('#6e5582'),.94,.05,.34,0,FY-.005,TH+.15));
 for(const sx of[-1,1])for(let i=0;i<3;i++)rock(g,st[(i+(sx>0))%3],.17+rr()*.03,.2,.24,sx*(.31+(rr()-.5)*.02),.13+i*.205,TH+.1,seed+i*3+(sx>0?1:0));
 rock(g,st[0],.84,.13,.26,0,.72,TH+.1,seed+5);rock(g,st[2],.12,.15,.27,0,.72,TH+.11,seed+6);
 g.add(mesh(ROCKS[(seed+7)%10],mat('#a888b8'),.98,.055,.32,0,.815,TH+.13));
 g.add(mesh(UB,dark,.46,.6,.1,0,.34,TH+.05,false));
 g.add(mesh(UB,emis('#ff4a10',.7),.42,.16,.02,0,.16,TH+.105,false));
 g.add(mesh(UB,emis('#ff5a14',1.6),.34,.025,.16,0,FY+.01,TH+.2,false));
 logs(g,0,FY+.035,TH+.2,1);
 flames(B,g,0,FY+.04,TH+.2,1.05,seed);
 // mantle trinkets
 g.add(mesh(UC,mat('#e8dcc8'),.018,.06,.018,-.3,.87,TH+.13));g.add(mesh(UFl,hot('#ffc04a'),.012,.03,.012,-.3,.915,TH+.13,false));
 g.add(mesh(USph,mat('#5a8a6a'),.04,.035,.04,.27,.86,TH+.13));
 const gl=glow('#ff7a20',1.7,.55);gl.position.set(0,.28,TH+.32);g.add(gl);B.anims.push({k:'glow',o:gl,ph:seed});
 const fp=pool('#ff6a1a',1.8,.26);fp.position.set(0,FY+.014,TH+.55);g.add(fp);B.anims.push({k:'glow',o:fp,ph:seed+1});
 B.sources.push({root,x:0,y:.3,z:TH+.36,kind:'fire',i:2.6,d:3.6,ph:seed});
}
function fBook(B,g,seed){
 const wood=mat('#6b4428'),dk=mat('#4a2c18'),rr=mulberry32(seed+99);
 g.add(mesh(UB,mat('#24160e'),.76,.8,.04,0,.47,TH+.02));
 g.add(mesh(UB,wood,.05,.86,.17,-.39,.47,TH+.085));g.add(mesh(UB,wood,.05,.86,.17,.39,.47,TH+.085));
 g.add(mesh(UB,dk,.88,.05,.2,0,.915,TH+.1));g.add(mesh(UB,dk,.82,.07,.18,0,FY+.03,TH+.09));
 for(let k=1;k<4;k++)g.add(mesh(UB,wood,.8,.03,.17,0,FY+.04+k*.255,TH+.085));
 for(let r=0;r<3;r++){let x=-.35;const by=FY+.055+r*.255;
  while(x<.32){const bw=.03+rr()*.03,bh=.12+rr()*.08;if(rr()<.08){x+=.05;continue}
   const lean=rr()<.12&&x>-.3?.25:0,b=mesh(UB,mat(BOOKC[(rr()*BOOKC.length)|0]),bw,bh,.1+rr()*.03,x+bw/2,by+bh/2,TH+.085);b.rotation.z=lean;g.add(b);x+=bw+.004+(lean?.03:0)}}
 g.add(mesh(UC,mat('#e8dcc8'),.02,.06,.02,-.25,.97,TH+.09));g.add(mesh(UFl,hot('#ffc04a'),.012,.03,.012,-.25,1.015,TH+.09,false));
 g.add(mesh(USph,mat('#e0d6c8'),.045,.04,.04,.22,.96,TH+.1));
}
function archFrame(g,seed){
 const st=[mat('#7e5e98'),mat('#6e508a'),mat('#8a6aa4')],rr=mulberry32(seed+17);
 for(const sx of[-1,1])for(let i=0;i<3;i++)rock(g,st[(i+(sx>0))%3],.11,.2,.18,sx*(.265+(rr()-.5)*.015),.11+i*.205,TH+.08,seed+i+(sx>0?4:0));
 for(let i=0;i<7;i++){const a=Math.PI*(i+.5)/7,r=.265,o=mesh(ROCKS[(seed+i)%10],st[i%3],.11,.1,.19,Math.cos(a)*r,.62+Math.sin(a)*r,TH+.08);o.rotation.z=a-Math.PI/2;g.add(o)}
 g.add(mesh(ROCKS[(seed+2)%10],mat('#6e5582'),.62,.04,.26,0,FY-.005,TH+.13));
}
function fEntrance(B,g,seed,root){
 entranceArch(B,g,seed);
 const ir=mat(IRON,{roughness:.5,metalness:.5}),red=mat('#9a2a3e'),gold=mat('#d9a441');
 for(const x of[-.15,-.075,0,.075,.15])g.add(mesh(UB,ir,.014,.26,.014,x,.74,TH+.06,false));g.add(mesh(UB,ir,.36,.02,.016,0,.64,TH+.06,false));
 for(const sx of[-1,1]){g.add(mesh(UB,red,.14,.4,.015,sx*.42,.62,TH+.012));g.add(mesh(UB,gold,.15,.02,.02,sx*.42,.82,TH+.015));const tip=mesh(UCone,red,.07,.06,.01,sx*.42,.39,TH+.012);tip.rotation.z=Math.PI;g.add(tip);
  g.add(mesh(UO,gold,.03,.04,.01,sx*.42,.66,TH+.022,false))}
 const gl=glow('#ff4a3a',1.2,.5);gl.position.set(0,.4,TH+.2);g.add(gl);B.anims.push({k:'glow',o:gl,ph:seed});
 const fp=pool('#ff3a2a',1.4,.3);fp.position.set(0,FY+.014,TH+.45);g.add(fp);B.anims.push({k:'glow',o:fp,ph:seed});
 B.sources.push({root,x:0,y:.4,z:TH+.3,kind:'lamp',i:1.6,d:3.4,ph:seed,color:0xff4a3a});
}
function entranceArch(B,g,seed){
 archFrame(g,seed);const dk=mat('#060309',{roughness:1});
 g.add(mesh(UB,dk,.42,.62,.03,0,.31,TH+.015,false));g.add(mesh(UHalf,dk,.21,.21,1,0,.62,TH+.031,false));
 const sc=['#2a2036','#3e3050','#54446a','#6a5a84'];
 for(let i=0;i<4;i++){const z=TH+.035+i*.07,h=FY+.2-i*.05;g.add(mesh(UB,mat(sc[i]),.36,h,.07,0,h/2,z));g.add(mesh(UB,mat(i===3?'#a890c4':'#7a6898'),.37,.014,.02,0,h,z+.03,false))}
 for(const sx of[-1,1])g.add(mesh(ROCKS[(seed+sx+5)%10],mat('#4a3a5e'),.05,.16,.3,sx*.2,FY+.06,TH+.17));
 const gl=glow('#ffb86a',.7,.16);gl.position.set(0,.4,TH+.04);g.add(gl);
}
function fDoor(B,g,seed){
 archFrame(g,seed);const wd=['#8a5a3a','#7a4e30','#946240','#80553a'],ir=mat(IRON,{roughness:.45,metalness:.6});
 const dk=mat('#060309',{roughness:1});g.add(mesh(UB,dk,.42,.62,.01,0,.31,TH+.005,false));g.add(mesh(UHalf,dk,.21,.21,.4,0,.62,TH+.006,false)); // the dark doorway behind the leaf
 const leaf=new T.Group(),put=o=>{o.userData.keep=true;o.position.x+=.21;o.position.z-=TH;leaf.add(o)};leaf.name='doorLeaf';leaf.position.set(-.21,0,TH);g.add(leaf); // hinged on its left edge
 for(let i=0;i<4;i++)put(mesh(UB,mat(wd[i]),.098,.62,.05,-.155+i*.103,.31,TH+.025));
 put(mesh(UHalf,mat(wd[0]),.21,.21,1,0,.62,TH+.052,false));
 for(const y of[.14,.48]){put(mesh(UB,ir,.43,.035,.06,0,y,TH+.03,false));for(const x of[-.15,-.05,.05,.15])put(mesh(UB,ir,.018,.018,.018,x,y,TH+.062,false))}
 put(mesh(URing,mat('#c9a24a',{metalness:.6,roughness:.35}),.035,.035,.035,.12,.3,TH+.065,false));
 put(mesh(UB,ir,.03,.03,.02,.12,.34,TH+.055,false));
}
function fSecret(B,g,seed){
 const m=emis('#9a6aff',1.1);
 g.add(mesh(UB,m,.012,.6,.01,-.2,.3,TH+.016,false));g.add(mesh(UB,m,.012,.6,.01,.2,.3,TH+.016,false));g.add(mesh(UB,m,.4,.012,.01,0,.6,TH+.016,false));
 const r=mesh(UO,m,.03,.03,.01,0,.36,TH+.018,false);g.add(r);
 const gl=glow('#9a6aff',.6,.3);gl.position.set(0,.36,TH+.05);g.add(gl);B.anims.push({k:'glow',o:gl,ph:seed});
 const wp=pool('#8a5aff',.8,.25,true);wp.position.set(0,.33,TH+.013);g.add(wp);B.anims.push({k:'glow',o:wp,ph:seed});
}
/* barred window: stone frame, iron bars and a faint pane around the opening wallVariant leaves in the wall */
function fWindow(B,g,seed){
 const st=mat('#8a6aa4'),ir=mat('#8f8aa6',{roughness:.45,metalness:.55}),y0=WIN_LO*CH,y1=WIN_HI*CH,h=y1-y0,ym=(y0+y1)/2,w=WIN_HW*2;
 g.add(mesh(UB,st,w+.14,.055,TH+.09,0,y0,TH/2+.01));g.add(mesh(UB,st,w+.12,.06,TH+.07,0,y1,TH/2+.01));
 for(const sx of[-1,1])g.add(mesh(UB,st,.05,h,TH+.05,sx*(WIN_HW+.01),ym,TH/2+.008));
 for(const x of[-.13,0,.13])g.add(mesh(UB,ir,.028,h,.028,x,ym,TH/2));
 g.add(mesh(UB,ir,w,.028,.034,0,ym,TH/2));
 g.add(mesh(UB,mat('#9ac8ff',{transparent:true,opacity:.14,depthWrite:false,emissive:col('#4a78c8'),emissiveIntensity:.5}),w,h,.006,0,ym,TH/2-.02,false));
}
const FB={lamp:fLamp,fire:fFire,book:fBook,bsecret:fBook,entrance:fEntrance,door:fDoor,secret:fSecret,window:fWindow};

/* ---------- walls, floors, items, tiles ---------- */
function buildWall(B,d,f,implied,seed){
 const root=new T.Group(),w={root,dir:d,implied,h:implied?.2:TALL,feat:null,body:null,capGrp:null,outer:DIRS[d]};
 if(implied){
  const body=new T.Mesh(ROCKS[seed%10],GHOSTW);body.scale.set(1.03,1,TH);body.position.z=TH/2;root.add(body);w.body=body;
 }else{
  const v=wallVariant(seed%16,f==='window'),geo=new T.BufferGeometry();geo.setAttribute('position',v.geo.attributes.position);geo.setAttribute('color',v.geo.attributes.color);geo.setAttribute('normal',v.geo.attributes.normal);geo.boundingSphere=v.geo.boundingSphere;
  const body=new T.Mesh(geo,VC);body.castShadow=body.receiveShadow=true;root.add(body);w.body=body;w.ends=v.ends;
  const cap=new T.Mesh(capVariant((seed>>3)%12),VC);cap.castShadow=cap.receiveShadow=true;root.add(cap);w.capGrp=cap;
  if(f&&f!=='w'&&FB[f]){const g=new T.Group();root.add(g);w.feat=g;FB[f](B,g,seed,root)
   if(f==='fire'){ // seen from behind: no see-through frame (it read as a doorway), only the fire lighting up past the low wall
    const gh=new T.Group();root.add(gh);gh.visible=false;w.ghost=gh;logs(gh,0,FY+.035,TH+.2,1);flames(B,gh,0,FY+.04,TH+.2,1.15,seed);
    const gl=glow('#ff8a24',1.3,.75);gl.position.set(0,.3,TH+.12);gh.add(gl);B.anims.push({k:'glow',o:gl,ph:seed});const fp=pool('#ff6a1a',1.5,.38);fp.position.set(0,FY+.014,TH+.45);gh.add(fp);B.anims.push({k:'glow',o:fp,ph:seed+1})}
   else{const gh=new T.Group();root.add(gh);FB[f](newB(),gh,seed,root);gh.visible=false;w.ghost=gh;gh.traverse(o=>{if(o.isSprite||(o.isMesh&&o.material.isMeshBasicMaterial)||(o.isMesh&&(o.material.transparent||o.material.blending===T.AdditiveBlending))){o.visible=false;return}if(o.isMesh){o.castShadow=false;o.receiveShadow=false;const m=o.material.clone();m.transparent=true;m.opacity=.5;m.depthWrite=false;o.material=m}})}}
 }
 B.walls.push(w);
 return w;
}
function applyWall(w){
 if(w.implied){w.body.scale.y=w.h;w.body.position.y=w.h/2;return}
 const k=Math.min(NC,Math.max(1,Math.ceil(w.h/CH-.03)));w.body.geometry.setDrawRange(0,w.ends[k-1]);w.body.scale.y=w.h/(k*CH);w.capGrp.position.y=w.h;
 if(w.feat){const s=Math.min(1,Math.max(0,(w.h-LOW)/(TALL-LOW)));w.root.userData.lit=s;w.feat.scale.setScalar(Math.max(s,.001));w.feat.visible=s>.03
  if(w.ghost)w.ghost.visible=s<.5} // a lowered wall keeps a see-through door so it can still be found
}
function buildFloor(seed,mask){const m=new T.Mesh(floorGeo(seed%12,mask),VC);m.receiveShadow=true;return m}
function bx(g,hex,sx,sy,sz,x,y,z,o){const m=mesh(UB,mat(hex,o),sx,sy,sz,x,y,z);g.add(m);return m}
function buildItem(B,kind,seed){
 const g=new T.Group(),rr=mulberry32(seed+13);
 if(kind==='bed'){
  const fr='#6e4228';
  bx(g,fr,.44,.06,.3,0,.07,0);for(const[x,z]of[[-.2,-.13],[.2,-.13],[-.2,.13],[.2,.13]])bx(g,fr,.035,.07,.035,x,.035,z);
  bx(g,'#7e4e30',.035,.24,.3,-.22,.14,0);bx(g,fr,.03,.15,.3,.22,.1,0);
  for(const z of[-.15,.15]){bx(g,'#5a3420',.045,.28,.045,-.22,.14,z);bx(g,'#d9a441',.03,.03,.03,-.22,.295,z)}
  bx(g,'#d6c8de',.4,.05,.27,0,.12,0);bx(g,'#a8364b',.27,.04,.285,.075,.135,0);bx(g,'#d9a441',.025,.042,.288,-.06,.136,0);bx(g,'#8a2a3e',.05,.045,.29,.18,.13,0);
  bx(g,'#f0e6f2',.09,.045,.19,-.15,.16,0);
  g.rotation.y=(seed%4)*Math.PI/2;
 }else if(kind==='table'){
  const pl=['#a8703f','#9a6436','#b07a48'];
  for(let i=0;i<3;i++)bx(g,pl[i],.44,.035,.098,0,.3,-.1+i*.1);
  for(const[x,z]of[[-.18,-.11],[.18,-.11],[-.18,.11],[.18,.11]])bx(g,'#5e3a22',.035,.28,.035,x,.14,z);
  bx(g,'#5e3a22',.38,.04,.02,0,.26,-.11);bx(g,'#5e3a22',.38,.04,.02,0,.26,.11);
  for(const sx of[-1,1]){const st=new T.Group();st.position.set(sx*.3,0,(rr()-.5)*.1);g.add(st);st.add(mesh(UC,mat('#8a5a34'),.06,.025,.06,0,.17,0));for(let i=0;i<3;i++){const a=i*2.1+rr();st.add(mesh(UB,mat('#5e3a22'),.016,.17,.016,Math.cos(a)*.04,.085,Math.sin(a)*.04))}}
  g.add(mesh(UC,mat('#e8dcc8'),.018,.07,.018,.08,.355,.03));const fl=mesh(UFl,hot('#ffc04a'),.014,.035,.014,.08,.405,.03,false);g.add(fl);B.anims.push({k:'flame',o:fl,ph:seed,base:fl.scale.clone(),y0:.39});
  g.add(mesh(UC,mat('#cfc2d4'),.05,.008,.05,-.1,.322,-.03));g.add(mesh(UC,mat('#8a6a4a'),.022,.045,.022,-.03,.34,.06));
  const gl=glow('#ffb347',.35,.35);gl.position.set(.08,.41,.03);g.add(gl);B.anims.push({k:'glow',o:gl,ph:seed});
  g.rotation.y=(seed%2)*Math.PI/2;
 }else if(kind==='chest'){
  const wd='#7a4e2c',gd=mat('#d9a441',{metalness:.5,roughness:.4});
  bx(g,wd,.34,.15,.22,0,.075,0);bx(g,'#8a5a34',.34,.05,.22,0,.175,0);bx(g,'#8a5a34',.34,.05,.16,0,.215,0);
  for(const x of[-.12,.12]){g.add(mesh(UB,gd,.03,.2,.235,x,.1,0));}
  g.add(mesh(UB,gd,.05,.06,.02,0,.16,.115));
  for(let i=0;i<7;i++)g.add(mesh(UC,gd,.03,.008+i%2*.005,.03,-.3+(i%3)*.035,.006+Math.floor(i/3)*.01,.1+(i%2)*.04));
  g.rotation.y=(seed%4)*Math.PI/2;
 }else if(kind==='vase'){
  const sv=mat('#d6dbe8',{metalness:.55,roughness:.3});
  bx(g,'#7e7090',.17,.04,.17,0,.02,0);bx(g,'#6a5a80',.12,.2,.12,0,.14,0);bx(g,'#7e7090',.17,.035,.17,0,.255,0);
  g.add(mesh(UBarrel,sv,.075,.17,.075,0,.272,0));g.add(mesh(UC,sv,.035,.07,.035,0,.43,0));g.add(mesh(UC,sv,.055,.015,.055,0,.5,0));
  for(const sx of[-1,1])g.add(mesh(URing,sv,.045,.045,.045,sx*.075,.36,0));
  g.rotation.y=(seed%4)*Math.PI/2;
 }else if(kind==='artifact'){
  bx(g,'#2a1f3a',.2,.05,.2,0,.025,0);bx(g,'#3a2c50',.13,.16,.13,0,.13,0);bx(g,'#2a1f3a',.19,.035,.19,0,.225,0);
  const orb=mesh(UO,emis('#7affc8',1.5),.075,.1,.075,0,.37,0,false);g.add(orb);
  const rg=mesh(URing,emis('#ffd86a',1.1),.13,.13,.13,0,.37,0,false);rg.rotation.x=Math.PI/2.4;g.add(rg);
  const gl=glow('#7affc8',.8,.55);gl.position.set(0,.37,0);g.add(gl);B.anims.push({k:'glow',o:gl,ph:seed});
  const fp=pool('#7affc8',.9,.25);fp.position.set(0,.01,0);g.add(fp);B.anims.push({k:'glow',o:fp,ph:seed+2});
 }else if(kind==='rug'){
  bx(g,'#d9a441',.46,.012,.4,0,.006,0,undefined);bx(g,'#a8364b',.4,.016,.34,0,.008,0);bx(g,'#6a2a5a',.3,.018,.24,0,.009,0);bx(g,'#d9a441',.12,.02,.12,0,.01,0).rotation.y=Math.PI/4;
  for(let i=0;i<7;i++)for(const sx of[-1,1])bx(g,'#e8d8b0',.03,.006,.012,sx*.245,.004,-.15+i*.05);
  g.traverse(o=>{if(o.isMesh)o.castShadow=false});g.rotation.y=(seed%2)*Math.PI/2;
 }else if(kind==='barrels'){
  const wood=['#7a4e2c','#8a5a34'],hoop=mat('#2a1a10',{metalness:.4,roughness:.5});
  for(const[x,z,s]of[[-.07,-.05,1],[.1,.06,.85]]){const r=.11*s,h=.26*s;
   g.add(mesh(UBarrel,mat(wood[s<1?1:0]),r,h,r,x,0,z));for(const y of[.18,.82])g.add(mesh(UC,hoop,r*1.0,.02,r*1.0,x,h*y,z));g.add(mesh(UC,mat('#a06a3a'),r*.86,.01,r*.86,x,h+.004,z))}
  const cr=new T.Group();cr.position.set(-.1,0,.14);cr.rotation.y=.4;g.add(cr);cr.add(mesh(UB,mat('#94683c'),.12,.12,.12,0,.06,0));
  for(const y of[.015,.105])cr.add(mesh(UB,mat('#5e3a22'),.125,.02,.125,0,y,0));
  g.rotation.y=(seed%4)*Math.PI/2;
 }else if(kind==='firepit'){
  for(let i=0;i<10;i++){const a=i/10*Math.PI*2+rr()*.2;g.add(mesh(ROCKS[i],mat(i%2?'#4e3e62':'#5c4a70'),.09+rr()*.03,.07+rr()*.03,.08,Math.cos(a)*.18,.035,Math.sin(a)*.18))}
  g.add(mesh(UC,mat('#1a1018'),.15,.012,.15,0,.006,0,false));g.add(mesh(UC,emis('#ff5a14',1.6),.11,.02,.11,0,.012,0,false));
  logs(g,0,.03,0,.9);
  flames(B,g,0,.035,0,1,seed);
  const gl=glow('#ff7a20',1.3,.55);gl.position.set(0,.2,0);g.add(gl);B.anims.push({k:'glow',o:gl,ph:seed});
  const fp=pool('#ff6a1a',1.5,.28);fp.position.set(0,.01,0);g.add(fp);B.anims.push({k:'glow',o:fp,ph:seed+1});
  B.sources.push({root:g,x:0,y:.25,z:0,kind:'fire',i:2.3,d:3.3,ph:seed});
 }
 return g;
}
const WALL_POS=[[.5,0,0],[1,0,.5],[.5,0,1],[0,0,.5]],WALL_ROT=[0,-Math.PI/2,Math.PI,Math.PI/2];
function buildTile(B,tile,nb,seed){
 const g=new T.Group();let mask=0;for(let d=0;d<4;d++)if(tile.e[d]!==0)mask|=1<<d;
 g.add(buildFloor(seed,mask));
 for(let d=0;d<4;d++){const f=tile.e[d];if((f===0&&nb&&nb[d])||f==='entrance')continue; // the entrance edge opens onto the stairs
  const w=buildWall(B,d,f,f===0,seed*5+d+1);w.root.position.set(WALL_POS[d][0],0,WALL_POS[d][2]);w.root.rotation.y=WALL_ROT[d];g.add(w.root);applyWall(w)}
 const skip=new Set(B.anims.map(a=>a.o));
 for(const w of B.walls)if(w.feat)mergeStatic(w.feat,skip);
 for(let i=0;i<4;i++)if(tile.s[i]){const it=buildItem(B,tile.s[i],seed*7+i);B.anims.forEach(a=>skip.add(a.o));mergeStatic(it,skip);it.position.set(.25+(i%2)*.5,FY,.25+(i>>1)*.5);it.userData.decor=true;g.add(it)}
 return g;
}
/* ---------- the entrance: a 2x3 staircase leading down to the gateway. It sits wholly outside the map; its bottom step meets the two entrance tiles. ---------- */
const STAIR_LEN=3,STAIR_RISE=1.05;
function buildStairs(W){ // W = width in tiles (the gateway's)
 const g=new T.Group(),n=15,step=STAIR_LEN/n,cs=['#4e3e66','#5a4874','#463860'],side=mat('#33264a'),cap=mat('#7a6898'),runner=mat('#7a1a32'),in_=W-.22,edge=W/2-.06;
 for(let i=0;i<n;i++){const h=FY+STAIR_RISE*i/(n-1),z=(i+.5)*step,base=-.6; // +z = away from the map, climbing
  g.add(mesh(UB,mat(cs[i%3]),in_,h-base,step*1.02,0,(h+base)/2,z));
  g.add(mesh(UB,cap,in_+.02,.018,.035,0,h+.004,z-step/2+.018,false));
  g.add(mesh(UB,runner,W*.3,.008,step,0,h+.012,z,false));
  for(const x of[-edge,edge]){g.add(mesh(UB,side,.12,h-base+.17,step*1.02,x,(h+.17+base)/2,z));g.add(mesh(UB,cap,.14,.025,step*1.02,x,h+.18,z,false))}}
 const top=FY+STAIR_RISE;
 for(const x of[-edge,edge]){g.add(mesh(UB,side,.17,.75,.17,x,top+.37,STAIR_LEN-.05));g.add(mesh(UB,cap,.22,.07,.22,x,top+.78,STAIR_LEN-.05));
  g.add(mesh(UFl,hot('#ffc04a'),.06,.17,.06,x,top+.9,STAIR_LEN-.05,false));const gl=glow('#ff9a3a',.9,.55);gl.position.set(x,top+.92,STAIR_LEN-.05);g.add(gl);
  g.add(mesh(UB,side,.15,.45,.15,x,.22,.08));g.add(mesh(UFl,hot('#ff6a4a'),.045,.12,.045,x,.52,.08,false));const g2=glow('#ff4a3a',.7,.45);g2.position.set(x,.54,.08);g.add(g2)}
 const fp=pool('#ff5a3a',W*1.2,.3);fp.position.set(0,FY+.03,-.35);g.add(fp);
 // the gateway at the foot of the stairs: one great door two spaces across, hinged on the floor so a kick drops it flat into the dungeon
 const wd=['#9a6440','#85532f','#a46c46','#8c5a36'],ir=mat(IRON,{roughness:.45,metalness:.6}),brass=mat('#c9a24a',{metalness:.6,roughness:.35}),door=new T.Group();door.position.set(0,FY+.02,.06);
 const span=W-.26,planks=Math.round(span/.145),pw=span/planks;
 for(let i=0;i<planks;i++)door.add(mesh(UB,mat(wd[i%4]),pw*.97,.72,.055,-span/2+pw*(i+.5),.36,0));
 for(const y of[.14,.56]){door.add(mesh(UB,ir,span+.02,.045,.075,0,y,0,false));for(let x=-span/2+.09;x<span/2;x+=.17)door.add(mesh(UB,ir,.022,.022,.095,x,y,0,false))}
 door.add(mesh(UB,ir,.035,.72,.072,0,.36,0,false)); // where the two leaves meet
 for(const x of[-.1,.1])door.add(mesh(UB,brass,.045,.07,.095,x,.35,0,false));
 door.rotation.x=doorOpen?DOOR_FLAT:0;g.add(door);g.userData.door=door;
 const post=W/2-.07;
 for(const x of[-post,post]){g.add(mesh(UB,side,.13,.9,.18,x,FY+.45,.06));g.add(mesh(UB,cap,.18,.07,.22,x,FY+.92,.06))}
 g.add(mesh(UB,cap,W,.1,.15,0,FY+.83,.06));g.add(mesh(UB,brass,.12,.16,.17,0,FY+.84,.06,false)); // lintel and keystone
 return g}
let doorOpen=false;const DOOR_FLAT=-1.53;
/* room doors: the leaf on the opener's side swings into its room, the other side's copy is taken away so the doorway reads as open */
const openLeaves=new Map(); // leaf -> {to: swing angle, v: speed}
const leafAt=(cell,d)=>{const t=board&&board.tiles.get(cell),w=t&&t.B.walls.find(w=>w.dir===d);return w?w.root.getObjectByName('doorLeaf'):null};
function openDoor(cell,d,burst){const a=leafAt(cell,d),N=board.N,b=leafAt(cell+DIRS[d][0]+DIRS[d][1]*N,(d+2)%4);if(a)openLeaves.set(a,{to:-1.75,v:burst?14:5});if(b){b.visible=false;openLeaves.set(b,{to:0,v:0})}}
function closeDoors(){for(const l of openLeaves.keys()){l.rotation.y=0;l.visible=true}openLeaves.clear()}
function setDoor(open){doorOpen=!!open;const d=board&&board.stairs&&board.stairs.userData.door;if(d&&!open)d.rotation.x=0}
function animDoor(dt){for(const[l,q]of openLeaves)if(l.rotation.y>q.to)l.rotation.y=Math.max(q.to,l.rotation.y-dt*q.v);
 const d=board.stairs&&board.stairs.userData.door;if(d&&doorOpen&&d.rotation.x>DOOR_FLAT)d.rotation.x=Math.max(DOOR_FLAT,d.rotation.x-dt*(2+9*Math.min(1,-d.rotation.x)))}
function syncStairs(){
 const N=G.N,gate=[];G.grid.forEach((t,i)=>{if(t&&t.e.includes('entrance'))gate.push(i)});window.stairGround=null;
 if(board.stairs){board.scene.remove(board.stairs);disposeOwn(board.stairs);board.stairs=null}
 if(!gate.length)return;
 const W=gate.length,d=G.grid[gate[0]].e.indexOf('entrance'),[dx,dz]=DIRS[d],mid=f=>gate.reduce((a,i)=>a+f(i),0)/W+.5,ex=mid(i=>i%N)+dx*.5,ez=mid(i=>(i/N)|0)+dz*.5;
 const g=buildStairs(W);g.position.set(ex,0,ez);g.rotation.y=Math.atan2(dx,dz);board.scene.add(g);board.stairs=g;
 // how high actors stand when they are out on the staircase
 window.stairGround=(x,z)=>{const t=(x-ex)*dx+(z-ez)*dz,w=Math.abs((x-ex)*dz-(z-ez)*dx);return t>0&&w<W/2+.1?Math.min(1,t/(STAIR_LEN-.1))*STAIR_RISE:0};
}
function disposeOwn(g){g.traverse(o=>{if(o.geometry&&o.geometry.userData.own)o.geometry.dispose()})}
function ghostify(g,tint){
 const mats=[];
 g.traverse(o=>{if(o.isMesh&&o.material&&o.material!==GHOSTW){const m=o.material.clone();m.transparent=true;m.opacity=.74*(o.material.opacity||1);m.depthWrite=false;o.material=m;o.castShadow=false;mats.push(m)}});
 return mats;
}

/* ---------- scenes ---------- */
function makeLights(scene,n,shadows,size){
 scene.add(new T.HemisphereLight(0x6a58b8,0x160c22,.36));
 const sun=new T.DirectionalLight(0x9c88ff,.4);sun.position.set(-size*.5,size*1.3,size*.35);sun.target.position.set(0,0,0);
 if(shadows){sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);const c=sun.shadow.camera;c.left=-size*.85;c.right=size*.85;c.top=size*.85;c.bottom=-size*.85;c.near=.5;c.far=size*4;sun.shadow.bias=-.0006;sun.shadow.normalBias=.02;sun.shadow.radius=3}
 scene.add(sun);scene.add(sun.target);
 const pool=[];for(let i=0;i<n;i++){const l=new T.PointLight(0xff8a30,0,4,2);scene.add(l);pool.push(l)}
 return{sun,pool};
}
function gradientBg(a,b,c2){const c=document.createElement('canvas');c.width=256;c.height=256;const x=c.getContext('2d'),g=x.createRadialGradient(128,120,6,128,128,190);g.addColorStop(0,a||'#33244a');g.addColorStop(.55,b||'#170f22');g.addColorStop(1,c2||'#07040b');x.fillStyle=g;x.fillRect(0,0,256,256);const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;return t}
let vig=null;
function vignette(){
 if(vig)return vig;
 const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),g=x.createRadialGradient(64,60,20,64,64,92);g.addColorStop(0,'rgba(10,4,16,0)');g.addColorStop(.6,'rgba(10,4,16,.18)');g.addColorStop(1,'rgba(6,2,10,.78)');x.fillStyle=g;x.fillRect(0,0,128,128);
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,0,1),q=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
 scene.add(q);return vig={scene,cam};
}
function newBoard(){
 doorOpen=false;
 if(board){for(const t of board.tiles.values())disposeOwn(t.group);board.frame.traverse(o=>{if(o.geometry)o.geometry.dispose()})}
 const N=G.N,scene=new T.Scene();scene.background=gradientBg();scene.fog=new T.Fog(0x0d0814,10,40);
 const L=makeLights(scene,12,true,N);L.sun.position.set(N/2-N*.5,N*1.3,N/2+N*.35);L.sun.target.position.set(N/2,0,N/2);
 const frame=new T.Group();scene.add(frame);
 // the map can be any shape: slab, rim and curb follow the cells that exist (G.mask), one merged mesh each
 const mask=G.mask?G.mask.slice():Array(N*N).fill(0),has=(x,y)=>x>=0&&y>=0&&x<N&&y<N&&mask[y*N+x]!==VOID;
 const rng=mulberry32(N*31+7),b=GB(),cs=['#3a2a4c','#33243f','#42305a','#2e2038'],sb=GB(),rb=GB(),pts=[],lim={x0:N,x1:0,z0:N,z1:0};
 const base=(buf,x,y,pad,h,cy,c)=>{const l=has(x-1,y)?0:pad,r=has(x+1,y)?0:pad,u=has(x,y-1)?0:pad,d=has(x,y+1)?0:pad;gbBox(buf,1+l+r,h,1+u+d,x+.5+(r-l)/2,cy,y+.5+(d-u)/2,c,0,rng)};
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){if(!has(x,y))continue;
  lim.x0=Math.min(lim.x0,x);lim.x1=Math.max(lim.x1,x+1);lim.z0=Math.min(lim.z0,y);lim.z1=Math.max(lim.z1,y+1);
  base(sb,x,y,.25,.5,-.25,col('#1c1426'));base(rb,x,y,.55,.3,-.55,col('#120b18'));
  if(!mask[y*N+x])pts.push(x,.004,y,x+1,.004,y, x+1,.004,y,x+1,.004,y+1, x+1,.004,y+1,x,.004,y+1, x,.004,y+1,x,.004,y); // no grid lines under the stairs: nothing can be built there
  // chunky curb stones along every outer edge
  for(let side=0;side<4;side++){if(has(x+DIRS[side][0],y+DIRS[side][1]))continue;let t=0;while(t<.98){const e=Math.min(1,t+.35+rng()*.3),m=(t+e)/2,len=e-t-.03,h=.1+rng()*.07,cc=vary(cs[(rng()*4)|0],rng,.2);
    if(side===0)gbBox(b,len,h,.24,x+m,h/2-.04,y-.13,cc,.04,rng,null,1.15);else if(side===1)gbBox(b,.24,h,len,x+1.13,h/2-.04,y+m,cc,.04,rng,null,1.15);
    else if(side===2)gbBox(b,len,h,.24,x+m,h/2-.04,y+1.13,cc,.04,rng,null,1.15);else gbBox(b,.24,h,len,x-.13,h/2-.04,y+m,cc,.04,rng,null,1.15);t=e}}}
 for(const[buf,cast]of[[sb,false],[rb,false],[b,true]]){const m=new T.Mesh(gbGeo(buf),VC);m.receiveShadow=true;m.castShadow=cast;frame.add(m)}
 const lg=new T.BufferGeometry();lg.setAttribute('position',new T.Float32BufferAttribute(pts,3));
 frame.add(new T.LineSegments(lg,new T.LineBasicMaterial({color:0x7a64a0,transparent:true,opacity:.22})));
 board={scene,N,mask,lim,frame,grow:null,lights:L,tiles:new Map(),walls:[],anims:[],sources:[],cursor:null,cursorKey:'',ghostMats:[],ghostB:null,tokens:[],tokG:new T.Group(),hi:new T.Group(),route:new T.Group(),azSeen:-1};
 scene.add(board.tokG);scene.add(board.hi);scene.add(board.route);viewNs=N;
}
/* the run moved to a bigger grid: rebuild the board, keep the camera on the same dungeon spot (old coords + offset), and let the floor slab / curb grow outward from the old footprint */
function growBoard(oldN,dx,dy){
 const keepX=oldN/2+panX+dx,keepZ=oldN/2+panZ+dy;
 newBoard();const N=board.N;
 panX=keepX-N/2;panZ=keepZ-N/2;panTX=panTZ=0;viewNs=oldN;
 if(N>oldN){const s0=oldN/N;board.grow={t:0,s0,px:dx/(1-s0),pz:dy/(1-s0)};applyGrow(0)}
}
function applyGrow(u){const g=board.grow,f=board.frame;if(!g)return;const e=u*u*(3-2*u),s=g.s0+(1-g.s0)*e;f.scale.set(s,1,s);f.position.set(g.px*(1-s),0,g.pz*(1-s));if(u>=1){board.grow=null;f.scale.set(1,1,1);f.position.set(0,0,0)}}
function tileSig(i){const t=G.grid[i];if(!t)return'';const N=G.N,x=i%N,y=(i/N)|0;let m='';for(let d=0;d<4;d++){const nx=x+DIRS[d][0],ny=y+DIRS[d][1];m+=(nx>=0&&ny>=0&&nx<N&&ny<N&&G.grid[ny*N+nx])?1:0}return t.e.join(',')+'|'+t.s.join(',')+'|'+m}
function syncBoard(){
 const N=G.N;let changed=false;
 syncStairs();
 for(let i=0;i<N*N;i++){const sig=tileSig(i),old=board.tiles.get(i);
  if(old&&old.sig===sig)continue;changed=true;
  if(old){board.scene.remove(old.group);disposeOwn(old.group);board.tiles.delete(i)}
  if(sig){const x=i%N,y=(i/N)|0,B=newB(),nb=[0,1,2,3].map(d=>{const nx=x+DIRS[d][0],ny=y+DIRS[d][1];return nx>=0&&ny>=0&&nx<N&&ny<N&&!!G.grid[ny*N+nx]});
   const g=buildTile(B,G.grid[i],nb,(x*73856093^y*19349663)&0xfffff);g.position.set(x,0,y);board.scene.add(g);board.tiles.set(i,{sig,group:g,B})}}
 if(changed){board.walls=[];board.anims=[];board.sources=[];for(const t of board.tiles.values()){board.walls.push(...t.B.walls);board.anims.push(...t.B.anims);board.sources.push(...t.B.sources)}assignLights(board)}
}
function assignLights(b){
 b.scene.updateMatrixWorld(true);
 const order=b.sources.filter(s=>s.root.visible!==false).concat(b.propSrc||[]).sort((a,c)=>(a.kind==='fire'?0:1)-(c.kind==='fire'?0:1));
 const v=new T.Vector3();
 b.lights.pool.forEach((l,i)=>{const s=order[i];if(!s){l.userData.s=null;l.intensity=0;return}
  v.set(s.x,s.y,s.z);s.root.localToWorld(v);l.position.copy(v);l.distance=s.d;l.userData.s=s;l.intensity=s.i;l.color.setHex(s.color||0xff8a30)});
}

/* hover cursor / ghost tile */
function clearCursor(){
 if(board.cursor){board.scene.remove(board.cursor);disposeOwn(board.cursor);board.cursor=null}
 board.ghostMats.forEach(m=>m.dispose());board.ghostMats=[];board.ghostB=null;
}
function setCursor(info){ // info: null | {ok, cells:[{x,y,e,s,bad:[d]}]} (one cell for a single tile, several for a composite piece)
 const key=info?info.ok+'|'+info.cells.map(c=>[c.x,c.y,c.bad.join(''),c.e.join(','),c.s.join(',')].join(':')).join('|'):'';
 if(key===board.cursorKey)return;board.cursorKey=key;clearCursor();if(!info)return;
 const N=G.N,B=newB(),g=new T.Group(),mine=new Set(info.cells.map(c=>c.y*N+c.x)),
  c=info.ok?'#6fe39a':'#ff6b6b',m=new T.MeshBasicMaterial({color:col(c),toneMapped:false}),bm=new T.MeshBasicMaterial({color:0xff3b3b,toneMapped:false}),tm=new T.MeshBasicMaterial({color:col(c),transparent:true,opacity:.2,depthWrite:false,toneMapped:false}),e=.035;
 for(const k of info.cells){
  const nb=[0,1,2,3].map(d=>{const nx=k.x+DIRS[d][0],ny=k.y+DIRS[d][1];return nx>=0&&ny>=0&&nx<N&&ny<N&&(!!G.grid[ny*N+nx]||mine.has(ny*N+nx))}),cg=new T.Group();
  const tg=buildTile(B,{e:k.e,s:k.s},nb,(k.x*73856093^k.y*19349663)&0xfffff);board.ghostMats.push(...ghostify(tg));cg.add(tg);cg.position.set(k.x,0,k.y);
  for(const[sx,sz,px,pz]of[[1,e,.5,e/2],[1,e,.5,1-e/2],[e,1,e/2,.5],[e,1,1-e/2,.5]]){const o=new T.Mesh(UB,m);o.scale.set(sx,.02,sz);o.position.set(px,.09,pz);cg.add(o)}
  {const f=new T.Mesh(UB,tm);f.scale.set(.98,.012,.98);f.position.set(.5,.095,.5);cg.add(f)}
  for(const d of k.bad){const o=new T.Mesh(UB,bm),h=d%2===0;o.scale.set(h?1:.07,.12,h?.07:1);o.position.set(d===1?1:d===3?0:.5,.1,d===0?0:d===2?1:.5);cg.add(o)}
  g.add(cg)}
 board.ghostMats.push(m,bm,tm);board.cursor=g;board.ghostB=B;board.scene.add(g);
}
function overlay(group,cells,hex,op,y){
 while(group.children.length)group.remove(group.children[0]);
 const m=new T.MeshBasicMaterial({color:col(hex),transparent:true,opacity:op,depthWrite:false,toneMapped:false});
 for(const c of cells){const o=new T.Mesh(UB,m);o.scale.set(.96,.01,.96);o.position.set((c%G.N)+.5,y,((c/G.N)|0)+.5);group.add(o)}
}
function setHighlight(cells){overlay(board.hi,cells||[],'#ffc85a',.24,.09)}
function setRoute(spec){ // spec: {hero:[cells],hidden:[cells]} or null
 while(board.route.children.length)board.route.remove(board.route.children[0]);
 if(!spec)return;
 const add=(cells,hex,op)=>{const m=new T.MeshBasicMaterial({color:col(hex),transparent:true,opacity:op,depthWrite:false,toneMapped:false});for(const c of cells){const o=new T.Mesh(UB,m);o.scale.set(.9,.01,.9);o.position.set((c%G.N)+.5,.1,((c/G.N)|0)+.5);board.route.add(o)}};
 add(spec.hero,'#ff4a4a',.3);add(spec.hidden,'#9a6aff',.4);
}
const emojiTex={};
function emojiSprite(icon){
 if(!emojiTex[icon]){const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.font='96px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(icon,64,70);const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;emojiTex[icon]=t}
 const s=new T.Sprite(new T.SpriteMaterial({map:emojiTex[icon],transparent:true,fog:false}));s.scale.set(.8,.8,1);return s;
}
function setTokens(list){ // [{icon,x,z}] in board coordinates
 const g=board.tokG;while(g.children.length)g.remove(g.children[0]);board.tokens=[];
 list.forEach((t,i)=>{const s=emojiSprite(t.icon);s.position.set(t.x,.55,t.z);g.add(s);
  const sh=new T.Mesh(new T.CircleGeometry(.22,14),new T.MeshBasicMaterial({color:0x000000,transparent:true,opacity:.35,depthWrite:false}));sh.rotation.x=-Math.PI/2;sh.position.set(t.x,.1,t.z);g.add(sh);
  board.tokens.push({s,y:.55,ph:i})});
}

/* ===================== ROOM-PLAN PROPS (R3.setProps) =====================
   setProps([{plan,x,y,w,h,icon?}]) fills each placed plan's rect (grid cells) with low-poly props.
   Each prop is built in a local frame centred on the rect: x along the long side (L cells), z across (S cells),
   y up from the floor top (FY). Static meshes are merged per material; flames/glows/bubbles stay separate for animation. */
const PROP_LABELS=false; // small floating emoji label over each prop (off: the props read on their own)
const PROP_HIDE_DECOR=true; // tile furniture under a plan's rect is hidden (it still counts for room stats) so props don't clip into it
const UHemi=new T.SphereGeometry(1,10,5,0,Math.PI*2,0,Math.PI/2),UClub=new T.CylinderGeometry(1,.42,1,7),UCoin=new T.CylinderGeometry(1,1,1,7),UMound=new T.ConeGeometry(1,1,7),URune=new T.RingGeometry(.9,1,40,1);
const UPot=new T.LatheGeometry([[0,0],[.5,.02],[.82,.16],[1,.42],[.97,.7],[.86,.84],[.92,.9],[.9,.98],[.8,.98],[.78,.88]].map(p=>new T.Vector2(p[0],p[1])),12);
const BONEC='#e4d6b8',BONE2='#c4b28c',GEMC=['#ff3a5a','#3affa0','#4aa0ff','#c060ff','#ffd040'];
const goldM=()=>mat('#d49a2e',{emissive:col('#6a3606'),emissiveIntensity:.3,metalness:.3,roughness:.42});
function pBone(g,x,y,z,len,rx,ry,rz,hex){const b=new T.Group(),m=mat(hex||BONEC);b.position.set(x,y,z);b.rotation.set(rx||0,ry||0,rz||0);
 const sh=mesh(UC,m,.015,len,.015,0,0,0);sh.rotation.z=Math.PI/2;b.add(sh);
 for(const sx of[-1,1])for(const sz of[-1,1])b.add(mesh(USph,m,.022,.02,.022,sx*len/2,0,sz*.014));g.add(b);return b}
function pSkull(g,x,y,z,s,ry){const k=new T.Group(),m=mat(BONEC),d=mat('#140a14',{roughness:1});k.position.set(x,y,z);k.rotation.y=ry||0;k.scale.setScalar(s);
 k.add(mesh(USph,m,.075,.068,.085,0,.07,0));k.add(mesh(UB,m,.07,.035,.06,0,.025,.04));
 for(const sx of[-1,1])k.add(mesh(UB,d,.026,.024,.012,sx*.028,.072,.08,false));k.add(mesh(UB,d,.012,.016,.01,0,.045,.083,false));
 g.add(k);return k}
function pHeap(g,x,z,r,n,rr,sk){
 const H=r*.4,sy=d=>H*Math.sqrt(Math.max(0,1-d*d/(r*r))); // bones lie on a low mound of bone litter
 g.add(mesh(UHemi,mat('#7a6c58'),r*.92,H,r*.92,x,0,z));
 for(let i=0;i<n;i++){const a=rr()*Math.PI*2,d=Math.sqrt(rr())*r*1.05;pBone(g,x+Math.cos(a)*d,sy(d)+.012,z+Math.sin(a)*d,.13+rr()*.12,(rr()-.5)*.7,rr()*Math.PI,(rr()-.5)*.7,rr()<.3?BONE2:BONEC)}
 for(let i=0;i<(sk||0);i++){const a=rr()*6.28,d=rr()*r*.5;pSkull(g,x+Math.cos(a)*d,sy(d)-.02,z+Math.sin(a)*d,.9+rr()*.3,rr()*6.28)}}
function pCandle(P,g,x,y,z,h,r,ph,wax,gl){g.add(mesh(UC,mat(wax||'#e8dcc8'),r,h,r,x,y+h/2,z));
 const f=mesh(UFl,hot('#ffc04a'),r*.8,r*2.4,r*.8,x,y+h+r*1.2,z,false);g.add(f);P.anims.push({k:'flame',o:f,ph,base:f.scale.clone(),y0:y+h});
 if(gl){const s=glow('#ffb347',gl,.42);s.position.set(x,y+h+r*1.4,z);g.add(s);P.anims.push({k:'glow',o:s,ph})}}
function pCoins(g,cx,cz,r,n,rr,surf){const m=goldM();
 for(let i=0;i<n;i++){const a=rr()*6.28,d=Math.sqrt(rr())*r,x=cx+Math.cos(a)*d,z=cz+Math.sin(a)*d,y=surf?surf(x,z):.004;const c=mesh(UCoin,m,.032,.008,.032,x,y+.004,z);c.rotation.set((rr()-.5)*.9,0,(rr()-.5)*.9);g.add(c)}}
function pGem(g,x,y,z,s,hex){const o=mesh(UO,emis(hex,.9),s*.8,s,s*.8,x,y+s*.6,z);o.rotation.set(x*3,x*7+z*5,z*3);g.add(o)}
function pChest(P,g,x,z,ry,s,open,seed){
 const c=new T.Group(),w=mat('#7a4a2a'),w2=mat('#4e2e1a'),bd=mat('#d9a441',{metalness:.3,roughness:.4});c.position.set(x,0,z);c.rotation.y=ry;c.scale.setScalar(s);g.add(c);
 c.add(mesh(UB,w,.34,.17,.22,0,.085,0));c.add(mesh(UB,w2,.35,.02,.23,0,.01,0));
 for(const b of[-.12,.12])c.add(mesh(UB,bd,.03,.175,.226,b,.0875,0));
 if(open){const lid=new T.Group();lid.position.set(0,.17,-.11);lid.rotation.x=-1.95;c.add(lid);
  lid.add(mesh(UB,w,.34,.05,.22,0,.025,.11));for(const b of[-.12,.12])lid.add(mesh(UB,bd,.03,.055,.226,b,.025,.11));
  const gm=goldM();c.add(mesh(UHemi,gm,.15,.07,.09,0,.165,0));
  for(let i=0;i<5;i++){const o=mesh(UCoin,gm,.03,.008,.03,(i-2)*.05,.2+((i*7)%3)*.01,(i%2-.5)*.06);o.rotation.x=.4*(i%2?1:-1);c.add(o)}
  pGem(c,.06,.19,.02,.03,'#ff3a5a');
  const gl=glow('#ffd060',.55,.35);gl.position.set(0,.26,0);c.add(gl);P.anims.push({k:'glow',o:gl,ph:seed});
 }else{c.add(mesh(UB,w,.34,.07,.22,0,.205,0));for(const b of[-.12,.12])c.add(mesh(UB,bd,.03,.075,.226,b,.205,0));c.add(mesh(UB,bd,.05,.06,.02,0,.16,.115))}
 return c}
function pBrazier(P,g,x,z,s,seed){const ir=mat(IRON,{roughness:.55,metalness:.45});
 for(let i=0;i<3;i++){const a=i*2.094;g.add(mesh(UB,ir,.025*s,.3*s,.025*s,x+Math.cos(a)*.09*s,.15*s,z+Math.sin(a)*.09*s))}
 g.add(mesh(UPot,ir,.16*s,.1*s,.16*s,x,.27*s,z));g.add(mesh(UC,emis('#ff5a14',1.6),.13*s,.01,.13*s,x,.355*s,z,false));
 flames(P,g,x,.36*s,z,.8*s,seed);
 const gl=glow('#ff8a30',1.1*s,.5);gl.position.set(x,.5*s,z);g.add(gl);P.anims.push({k:'glow',o:gl,ph:seed});
 const fp=pool('#ff6a1a',1.4*s,.22);fp.position.set(x,.012,z);g.add(fp);P.anims.push({k:'glow',o:fp,ph:seed+1});
 P.sources.push({root:g,x,y:.5*s,z,kind:'fire',i:1.8,d:3,ph:seed})}
function pPillar(P,g,x,z,drums,rr,seed){
 const st=['#4a3c58','#3e3250','#544464'],ch=mat('#1e1620',{roughness:1});
 g.add(mesh(UC,mat('#170e18',{roughness:1}),.3,.004,.3,x,.002,z,false)); // scorch mark
 g.add(mesh(ROCKS[seed%10],mat('#3a2e48'),.34,.1,.34,x,.05,z));
 let y=.1;for(let i=0;i<drums;i++){const h=.16+rr()*.03,top=i===drums-1,s=.24-i*.008;g.add(mesh(ROCKS[(seed+i)%10],top&&drums<4?ch:mat(st[(i+seed)%3]),s,h,s,x+(rr()-.5)*.015,y+h/2,z+(rr()-.5)*.015));y+=h}
 if(drums>=4){g.add(mesh(ROCKS[(seed+5)%10],mat('#2c2232'),.32,.08,.32,x,y+.04,z));return}
 // broken top: charred stump with smouldering embers
 for(let i=0;i<3;i++)g.add(mesh(UB,emis(i%2?'#ff7a1a':'#ff4a10',1.4),.04,.02,.03,x+(rr()-.5)*.13,y+.003,z+(rr()-.5)*.13,false));
 const gl=glow('#ff6a1a',.45,.45);gl.position.set(x,y+.05,z);g.add(gl);P.anims.push({k:'glow',o:gl,ph:seed});
 const fd=mesh(ROCKS[(seed+3)%10],ch,.22,.17,.22,x+(x>0?-.3:.3),.11,z+(z>0?-.12:.12));fd.rotation.set(Math.PI/2,rr(),0);g.add(fd)}

const PROPB={
 skeleton(P,g,L,S,rr,seed){ // bone rack + a cracked cot
  const wd=mat('#5e3a22'),wd2=mat('#4a2c18'),cot=new T.Group();cot.position.set(-L/4+.02,0,0);cot.rotation.y=(rr()-.5)*.12;g.add(cot);
  for(const z of[-.15,.15])cot.add(mesh(UB,wd,.74,.045,.04,0,.17,z));
  for(const x of[-.35,.35])cot.add(mesh(UB,wd2,.04,.05,.34,x,.17,0));
  for(const[x,z]of[[-.33,-.15],[-.33,.15],[.33,-.15],[.33,.15]])cot.add(mesh(UB,wd2,.04,.17,.04,x,.085,z));
  const c1=mesh(UB,mat('#8a7458'),.34,.02,.28,-.18,.19,0);c1.rotation.z=-.07;cot.add(c1);
  const c2=mesh(UB,mat('#76624a'),.31,.02,.28,.18,.165,0);c2.rotation.z=.16;cot.add(c2); // torn, sagging half
  const rag=mesh(ROCKS[seed%10],mat('#4e4060'),.26,.03,.3,-.2,.215,.02);rag.rotation.y=.2;cot.add(rag);
  pSkull(cot,-.27,.2,0,.8,Math.PI/2);
  const rk=new T.Group();rk.position.set(L/4,0,-.14);g.add(rk);
  for(const x of[-.28,.28]){rk.add(mesh(UB,wd,.05,.62,.05,x,.31,0));rk.add(mesh(UB,wd2,.1,.04,.2,x,.02,0))}
  rk.add(mesh(UB,wd,.68,.04,.05,0,.6,0));rk.add(mesh(UB,wd,.62,.035,.04,0,.34,0));
  for(let i=0;i<5;i++){const len=.17+rr()*.06;pBone(rk,-.2+i*.1,.58-len/2-.02,.035,len,0,0,Math.PI/2+(rr()-.5)*.15,i%2?BONE2:BONEC)}
  pBone(rk,-.1,.37,0,.3,0,0,0);pBone(rk,.13,.375,.01,.26,0,.15,0,BONE2);
  pSkull(rk,-.21,.62,0,.85,.3);pSkull(rk,.04,.62,0,.95,-.2);pSkull(rk,.22,.62,0,.72,.1);
  pHeap(g,L/4+.05,.2,.17,9,rr,1);
  pCandle(P,g,-.02,0,.24,.06,.022,seed,'#d8ccb4',.5);pCandle(P,g,.05,0,.3,.035,.02,seed+2,'#d8ccb4',0);
  P.sources.push({root:g,x:0,y:.35,z:.2,kind:'lamp',i:.9,d:2.2,ph:seed,color:0xffa050});
 },
 goblin(P,g,L,S,rr,seed){ // stolen-treasure nest
  const nx=-.12,nz=.08,straw=['#8a7040','#6e5a34','#7a4a3a','#5a5a32'],gm=goldM();
  for(let i=0;i<16;i++){const a=i/16*6.28+rr()*.2,r=.42+rr()*.05,o=mesh(ROCKS[i%10],mat(straw[i%4]),.2,.07+rr()*.04,.11,nx+Math.cos(a)*r,.04,nz+Math.sin(a)*r);o.rotation.y=-a+Math.PI/2;g.add(o)}
  g.add(mesh(UC,mat('#3e2c22'),.42,.02,.42,nx,.01,nz,false));
  g.add(mesh(UHemi,gm,.3,.15,.27,nx,0,nz));
  const surf=(x,z)=>{const u=(x-nx)/.3,v=(z-nz)/.27,q=1-u*u-v*v;return q>0?.15*Math.sqrt(q):.022};
  pCoins(g,nx,nz,.34,22,rr,surf);
  pGem(g,nx+.05,surf(nx+.05,nz-.04)-.02,nz-.04,.04,GEMC[0]);pGem(g,nx-.1,surf(nx-.1,nz+.08)-.02,nz+.08,.035,GEMC[1]);pGem(g,nx+.12,surf(nx+.12,nz+.1)-.02,nz+.1,.03,GEMC[2]);
  g.add(mesh(UC,gm,.04,.008,.04,nx+.02,.15,nz+.02));g.add(mesh(UC,gm,.01,.05,.01,nx+.02,.18,nz+.02));g.add(mesh(UC,gm,.035,.05,.035,nx+.02,.225,nz+.02)); // goblet on top
  pChest(P,g,.5,-.5,-.6,.95,true,seed);pChest(P,g,-.52,.55,.5,.8,false,seed+1);
  for(const[x,z]of[[.58,.18],[.18,-.64],[-.62,-.3]]){g.add(mesh(UMound,gm,.11,.08,.11,x,.04,z));pCoins(g,x,z,.15,5,rr)}
  pCandle(P,g,-.52,.2,.55,.09,.022,seed,'#e0d2b4',.4);
  pCandle(P,g,.12,0,-.28,.12,.02,seed+1,'#d8c8a8',.45);pCandle(P,g,.2,0,-.22,.07,.018,seed+2,'#e8dcc8',0);pCandle(P,g,-.64,0,-.58,.1,.02,seed+3,'#d8c8a8',.38);
  g.add(mesh(USph,mat('#7a6040'),.12,.14,.11,.6,.13,.56));g.add(mesh(UC,mat('#5a4428'),.04,.04,.04,.6,.27,.56));
  const gl=glow('#ffc040',1.1,.3);gl.position.set(nx,.3,nz);g.add(gl);P.anims.push({k:'glow',o:gl,ph:seed});
  const fp=pool('#ffb040',1.6,.16);fp.position.set(nx,.024,nz);g.add(fp);P.anims.push({k:'glow',o:fp,ph:seed+2});
  P.sources.push({root:g,x:0,y:.4,z:0,kind:'lamp',i:1.3,d:2.8,ph:seed,color:0xffb050});
 },
 ogre(P,g,L,S,rr,seed){ // giant log bed with furs, and a spiked club
  const bx0=-.15,bz0=-.2,BW=1.9,BD=1.3,log=mat('#5a3a22'),log2=mat('#6e4a2c');
  const lg=(x,y,z,len,r,ax)=>{const o=mesh(UC,ax==='y'?log:log2,r,len,r,x,y,z);if(ax==='x')o.rotation.z=Math.PI/2;else if(ax==='z')o.rotation.x=Math.PI/2;g.add(o)};
  const hx=bx0-BW/2,fx=bx0+BW/2;
  for(const z of[bz0-BD/2,bz0+BD/2]){lg(hx,.32,z,.64,.065,'y');lg(fx,.2,z,.4,.06,'y');pSkull(g,hx,.64,z,1.1,Math.PI/2);lg(bx0,.2,z,BW,.05,'x')}
  lg(fx,.2,bz0,BD,.05,'z');lg(fx,.33,bz0,BD,.045,'z');for(const y of[.2,.32,.44,.56])lg(hx,y,bz0,BD,.045,'z');
  g.add(mesh(UB,mat('#8a7044'),BW-.08,.12,BD-.08,bx0,.24,bz0));
  const furC=['#7a5a3a','#5c4632','#8a6a4a','#4a3a2c','#6a4e36','#9a7a56'];
  for(let i=0;i<6;i++){const o=mesh(ROCKS[(seed+i)%10],mat(furC[i]),.66+rr()*.2,.06,.5+rr()*.15,bx0-.5+(i%3)*.5+(rr()-.5)*.1,.31+i*.008,bz0-.3+((i/3)|0)*.55+(rr()-.5)*.08);o.rotation.y=(rr()-.5)*.6;g.add(o)}
  const pelt=new T.Group();pelt.position.set(bx0+.35,.36,bz0+.05);pelt.rotation.y=.3;g.add(pelt);
  pelt.add(mesh(ROCKS[(seed+4)%10],mat('#b08a50'),.8,.05,.62,0,0,0));for(let i=0;i<4;i++)pelt.add(mesh(UB,mat('#3a2a1e'),.06,.012,.5,-.27+i*.18,.03,0,false));
  g.add(mesh(UB,mat('#c8b898'),.3,.12,.56,hx+.25,.37,bz0-.02));
  const cg=new T.Group();cg.position.set(.38,.1,.95);cg.rotation.set(0,.35,Math.PI/2);g.add(cg);
  cg.add(mesh(UClub,mat('#6a4428'),.1,.95,.1,0,0,0));cg.add(mesh(UC,mat('#3a2418'),.05,.12,.05,0,-.34,0));
  for(let i=0;i<8;i++){const a=i*.785+(i%2)*.4,sg=new T.Group();sg.position.y=.16+(i%3)*.11;sg.rotation.y=-a;cg.add(sg);const sp=mesh(UCone,mat('#cfc6d8',{metalness:.3,roughness:.4}),.025,.07,.025,.095,0,0);sp.rotation.z=-Math.PI/2;sg.add(sp)}
  pBrazier(P,g,1.02,-1.0,1.1,seed);
  pHeap(g,1.02,.25,.17,7,rr,0);
  pBone(g,.95,.07,.72,.3,0,.6,0);g.add(mesh(USph,mat('#8a3a2a'),.09,.07,.07,.86,.07,.78)); // gnawed meat leg
 },
 troll(P,g,L,S,rr,seed){ // bone cauldron over a fire, heaps of bones
  const cx=.05,cz=-.05;
  for(let i=0;i<9;i++){const a=i/9*6.28+rr()*.15;g.add(mesh(ROCKS[i],mat(i%2?'#4e3e62':'#5c4a70'),.17,.14+rr()*.03,.15,cx+Math.cos(a)*.5,.07,cz+Math.sin(a)*.5))}
  g.add(mesh(UC,mat('#1a1018'),.44,.012,.44,cx,.006,cz,false));g.add(mesh(UC,emis('#ff5a14',1.6),.3,.02,.3,cx,.012,cz,false));
  logs(g,cx,.03,cz,1.3);flames(P,g,cx,.035,cz,1.25,seed);for(let k=0;k<3;k++){const a=k*2.094+.5;flames(P,g,cx+Math.cos(a)*.4,.03,cz+Math.sin(a)*.4,.55,seed+k*7)}
  const ir=mat('#2a222e',{roughness:.6,metalness:.35});g.add(mesh(UPot,ir,.48,.5,.48,cx,.17,cz));
  for(const s of[-1,1]){const h=mesh(URing,ir,.07,.07,.07,cx+s*.47,.56,cz);h.rotation.y=Math.PI/2;g.add(h)}
  g.add(mesh(UC,emis('#4e5c1e',.18),.38,.02,.38,cx,.6,cz,false));
  for(let i=0;i<6;i++){const a=rr()*6.28,d=rr()*.28,b=mesh(USph,emis('#8a9a3a',.4),1,1,1,cx+Math.cos(a)*d,.61,cz+Math.sin(a)*d,false);g.add(b);P.anims.push({k:'bub',o:b,y0:.61,s:.03+rr()*.025,sp:.6+rr()*.6,ph:rr()})}
  pBone(g,cx+.14,.72,cz-.06,.36,0,.5,1.05);pBone(g,cx-.12,.7,cz+.1,.3,.4,-.3,-.95,BONE2);pSkull(g,cx-.06,.56,cz-.14,1,.8);
  const ld=new T.Group();ld.position.set(cx+.2,.62,cz+.18);ld.rotation.set(.5,0,-.5);g.add(ld);ld.add(mesh(UC,mat('#5a3a22'),.018,.8,.018,0,.2,0));
  pHeap(g,-.95,-.9,.32,18,rr,2);pHeap(g,.95,.92,.3,15,rr,2);pHeap(g,-.98,.88,.2,8,rr,1);
  const rib=new T.Group();rib.position.set(.92,0,-.88);rib.rotation.y=.6;g.add(rib);pBone(rib,0,.03,0,.5,0,0,0,BONE2);
  for(let i=0;i<5;i++){const r=mesh(UTorus,mat(BONEC),.11-Math.abs(i-2)*.012,.13-Math.abs(i-2)*.015,.08,-.16+i*.08,.03,0);r.rotation.y=Math.PI/2;rib.add(r)}
  pSkull(rib,.32,0,0,1.15,Math.PI/2);
  const gl=glow('#ff7a20',1.1,.4);gl.position.set(cx,.12,cz+.2);g.add(gl);P.anims.push({k:'glow',o:gl,ph:seed});
  const fp=pool('#ff6a1a',2.2,.28);fp.position.set(cx,.012,cz);g.add(fp);P.anims.push({k:'glow',o:fp,ph:seed+1});
  P.sources.push({root:g,x:cx,y:.35,z:cz+.3,kind:'fire',i:2.4,d:3.4,ph:seed});
 },
 dragon(P,g,L,S,rr,seed){ // gold hoard mound with gems & coins, scorched pillars
  const gm=goldM(),M=[[0,.05,.95,.4,.8],[.6,-.55,.45,.22,.4],[-.6,.55,.42,.2,.45],[-.45,-.5,.3,.14,.3]];
  const surf=(x,z)=>{let y=.004;for(const[mx,mz,rx,h,rz]of M){const u=(x-mx)/rx,v=(z-mz)/rz,q=1-u*u-v*v;if(q>0)y=Math.max(y,h*Math.sqrt(q))}return y};
  for(const[mx,mz,rx,h,rz]of M)g.add(mesh(UHemi,gm,rx,h,rz,mx,0,mz));
  pCoins(g,0,0,1.15,90,rr,surf);
  for(let i=0;i<12;i++){const a=rr()*6.28,d=Math.sqrt(rr())*.9,x=Math.cos(a)*d,z=Math.sin(a)*d;pGem(g,x,surf(x,z)-.015,z,.035+rr()*.025,GEMC[i%5])}
  for(const[x,z]of[[.45,.35],[-.3,-.2],[.75,-.25]]){const y=surf(x,z)-.01;g.add(mesh(UC,gm,.035,.01,.035,x,y+.005,z));g.add(mesh(UC,gm,.01,.06,.01,x,y+.04,z));g.add(mesh(UC,gm,.04,.05,.04,x,y+.095,z))}
  const cr=new T.Group();cr.position.set(-.08,.39,.05);cr.rotation.set(.15,0,-.1);g.add(cr);
  const ring=mesh(URing,gm,.08,.08,.12,0,.02,0);ring.rotation.x=Math.PI/2;cr.add(ring);for(let i=0;i<6;i++){const a=i*1.047;cr.add(mesh(UCone,gm,.018,.05,.018,Math.cos(a)*.08,.06,Math.sin(a)*.08))}
  pGem(cr,0,.0,.08,.025,GEMC[0]);
  const sw=new T.Group(),sil=mat('#c8c8d8',{metalness:.5,roughness:.3});sw.position.set(.3,.28,-.12);sw.rotation.set(.2,.4,.28);g.add(sw);
  sw.add(mesh(UB,sil,.04,.5,.012,0,.1,0));sw.add(mesh(UB,gm,.17,.03,.04,0,.36,0));sw.add(mesh(UB,mat('#3a2418'),.025,.12,.025,0,.44,0));sw.add(mesh(USph,gm,.025,.025,.025,0,.51,0));
  const sh=mesh(UC,mat('#8a2a3a'),.19,.03,.19,-.82,.2,-.12);sh.rotation.set(0,0,1.25);g.add(sh);const bs=mesh(UC,gm,.06,.035,.06,-.805,.2,-.12);bs.rotation.z=1.25;g.add(bs);
  pPillar(P,g,-1.1,-1.1,4,rr,seed);pPillar(P,g,1.1,-1.08,3,rr,seed+1);pPillar(P,g,-1.08,1.1,2,rr,seed+2);
  for(const[x,z,s]of[[1.05,1.05,.5],[.2,1.1,.3],[1.1,.3,.35]])g.add(mesh(UC,mat('#170e18',{roughness:1}),s,.004,s*.8,x,.002,z,false));
  const gl=glow('#ffc040',2.2,.16);gl.position.set(0,.55,0);g.add(gl);P.anims.push({k:'glow',o:gl,ph:seed});
  const fp=pool('#ffb040',3.0,.14);fp.position.set(0,.014,0);g.add(fp);P.anims.push({k:'glow',o:fp,ph:seed+1});
  P.sources.push({root:g,x:0,y:1.3,z:.3,kind:'lamp',i:1.3,d:3.8,ph:seed,color:0xffb040});
 },
 shrine(P,g,L,S,rr,seed){ // dark altar, candles, glowing rune circle
  const rm=new T.MeshBasicMaterial({color:col('#b04aff'),transparent:true,opacity:.7,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  for(const s of[.76,.5]){const r=new T.Mesh(URune,rm);r.rotation.x=-Math.PI/2;r.scale.setScalar(s);r.position.y=.01;r.userData.keep=true;r.userData.op=.7;r.renderOrder=2;g.add(r);if(s>.6)P.anims.push({k:'glow',o:r,ph:seed})}
  const rn=emis('#c070ff',1.5);
  for(let i=0;i<12;i++){const a=i/12*6.28,r=.6,x=Math.cos(a)*r,z=Math.sin(a)*r,q=new T.Group();q.position.set(x,.008,z);q.rotation.y=-a;g.add(q);
   q.add(mesh(UB,rn,.012,.008,.08,0,0,0,false));q.add(mesh(UB,rn,.012,.008,.05,(i%3-1)*.022,0,.012*(i%2?1:-1),false).rotateY(i%2?.6:-.6))}
  const rp=pool('#a050ff',1.9,.22);rp.position.y=.012;g.add(rp);P.anims.push({k:'glow',o:rp,ph:seed+3});
  g.add(mesh(UB,mat('#33264a'),.9,.06,.6,0,.03,0));g.add(mesh(UB,mat('#3e2e58'),.7,.06,.44,0,.09,0));
  g.add(mesh(ROCKS[seed%10],mat('#2a1e3a'),.46,.28,.28,0,.26,0));g.add(mesh(UB,mat('#54426e'),.56,.05,.36,0,.425,0));
  g.add(mesh(UB,mat('#7a1a32'),.16,.012,.37,0,.455,0));g.add(mesh(UB,mat('#7a1a32'),.16,.17,.012,0,.37,.185));g.add(mesh(UB,mat('#d9a441'),.16,.012,.014,0,.29,.187));
  pSkull(g,0,.45,0,.9,0);
  const orb=mesh(UO,emis('#c070ff',1.8),.06,.09,.06,0,.7,0,false);g.add(orb);P.anims.push({k:'spin',o:orb,y0:.7,amp:.03,sp:1.3,ph:seed});
  const og=glow('#b060ff',.8,.5);og.position.set(0,.7,0);g.add(og);P.anims.push({k:'glow',o:og,ph:seed+1});
  pCandle(P,g,-.21,.45,-.1,.12,.02,seed,'#2a2030',.32);pCandle(P,g,.2,.45,-.1,.09,.02,seed+1,'#2a2030',0);pCandle(P,g,.22,.45,.08,.05,.018,seed+2,'#2a2030',.25);
  for(let i=0;i<6;i++){const a=(i+.5)/6*6.28,x=Math.cos(a)*.78,z=Math.sin(a)*.78;pCandle(P,g,x,0,z,.1+((i*5)%3)*.04,.022,seed+i*3,'#2e2236',.32);if(i%2)pCandle(P,g,x+.05,0,z-.04,.05,.018,seed+i*3+1,'#2e2236',0)}
  P.sources.push({root:g,x:0,y:.6,z:.15,kind:'lamp',i:1.4,d:2.8,ph:seed,color:0xff9a50});
  P.sources.push({root:g,x:0,y:.25,z:0,kind:'lamp',i:.8,d:2,ph:seed+2,color:0xa060ff});
 },
 prison(P,g,L,S,rr,seed){ // a one-tile barred cell; the 'cellDoor' and 'captive' groups are moved by the raid playback
  const iron=mat('#8a86a0',{roughness:.45,metalness:.55}),dark=mat('#3a3040',{roughness:.6,metalness:.4}),R=.34,H=.62;
  g.add(mesh(UB,mat('#241a30'),R*2+.08,.03,R*2+.08,0,.015,0));
  for(const x of[-R,R])for(const z of[-R,R])g.add(mesh(UB,dark,.06,H,.06,x,H/2,z));
  for(let i=1;i<6;i++){const o=-R+i*R/3;for(const[x,z]of[[o,-R],[-R,o],[R,o]])g.add(mesh(UB,iron,.022,H,.022,x,H/2,z))}
  for(const[x,z,w,d]of[[0,-R,R*2,.04],[0,R,R*2,.04],[-R,0,.04,R*2],[R,0,.04,R*2]])g.add(mesh(UB,dark,w,.04,d,x,H,z));
  const door=new T.Group();door.userData.sub=true;door.name='cellDoor';door.position.set(-R,0,R);g.add(door);
  for(let i=1;i<6;i++)door.add(mesh(UB,iron,.022,H-.06,.022,i*R/3,H/2,0));
  door.add(mesh(UB,dark,R*2-.04,.04,.03,R,H*.55,0));door.add(mesh(UB,mat('#d9a441',{metalness:.6}),.07,.09,.05,R*1.7,H*.45,.02));
  const c=new T.Group();c.userData.sub=true;c.name='captive';g.add(c);
  c.add(mesh(UCone,mat('#8a6a4a'),.24,.3,.24,0,.18,-.06));c.add(mesh(UB,mat('#d8a880'),.13,.13,.13,0,.39,-.06));c.add(mesh(UB,mat('#4a3020'),.15,.05,.15,0,.47,-.06));
  P.sources.push({root:g,x:0,y:.75,z:0,kind:'lamp',i:.7,d:1.5,ph:seed,color:0xffc070});
 },
 relic(P,g,L,S,rr,seed){ // a floating gem over a gold-trimmed pedestal
  g.add(mesh(UB,mat('#33264a'),.42,.06,.42,0,.03,0));g.add(mesh(UB,mat('#54426e'),.24,.26,.24,0,.19,0));g.add(mesh(UB,mat('#d9a441',{metalness:.7,roughness:.35}),.34,.05,.34,0,.34,0));
  const gem=mesh(UO,emis('#ffd23a',1.8),.12,.18,.12,0,.58,0,false);g.add(gem);P.anims.push({k:'spin',o:gem,y0:.58,amp:.04,sp:1.4,ph:seed});
  const gl=glow('#ffc83a',1.1,.6);gl.position.set(0,.58,0);g.add(gl);P.anims.push({k:'glow',o:gl,ph:seed});
  P.sources.push({root:g,x:0,y:.6,z:0,kind:'lamp',i:1.2,d:2.2,ph:seed,color:0xffc040});
 },
 spikes(P,g,L,S,rr,seed){ // spike plates (spikes retract & stab on a cycle) down the whole length of the hallway
  const ir=mat('#3a3040',{roughness:.5,metalness:.45}),stl=mat('#b0a8c4',{roughness:.35,metalness:.35}),pl=mat('#3a3046',{roughness:.6,metalness:.35}),blood=mat('#7a1020',{roughness:.5}),sg=new T.Group();sg.userData.sub=true;g.add(sg);
  const n=Math.max(1,Math.round(L));
  for(let c=0;c<n;c++){const cx=c-(n-1)/2;
   for(const x of[cx-.23,cx+.23])for(const z of[-.18,.18]){g.add(mesh(UB,pl,.38,.022,.32,x,.011,z));
    for(const[a,b]of[[-1,-1],[1,-1],[-1,1],[1,1]])g.add(mesh(UB,ir,.025,.012,.025,x+a*.16,.026,z+b*.135,false));
    for(let i=0;i<3;i++)for(let j=0;j<3;j++){const sx=x+(i-1)*.11,sz=z+(j-1)*.095,h=.12+rr()*.05;g.add(mesh(UB,mat('#0c080e'),.03,.003,.03,sx,.0235,sz,false));
     sg.add(mesh(UCone,stl,.034,h,.034,sx,.022+h/2,sz));if(rr()<.25)sg.add(mesh(UCone,blood,.014,.04,.014,sx,.022+h-.018,sz,false))}}
   const fp=pool('#ff3a2a',.75,.22);fp.position.set(cx,.034,0);g.add(fp);P.anims.push({k:'glow',o:fp,ph:seed+c})}
  pSkull(g,(n-1)/2,.0,.36,.8,2.2);
  P.anims.push({k:'spikes',o:sg,ph:hf(seed,1,2,3)});
  P.sources.push({root:g,x:0,y:.3,z:0,kind:'lamp',i:.6,d:1.4,ph:seed,color:0xff3a2a});
 },
 pit(P,g,L,S,rr,seed){ // flame pit ring with animated fire and ember glow
  const st=['#4e3e62','#5c4a70','#463858'];
  for(let i=0;i<16;i++){const a=i/16*6.28+rr()*.1,o=mesh(ROCKS[i%10],mat(st[i%3]),.2+rr()*.04,.12+rr()*.05,.16,Math.cos(a)*.66,.06,Math.sin(a)*.66);o.rotation.y=-a;g.add(o)}
  for(let i=0;i<12;i++){const a=i/12*6.28+.2,o=mesh(ROCKS[(i+3)%10],mat('#2a1e2c',{roughness:1}),.13,.06,.1,Math.cos(a)*.51,.03,Math.sin(a)*.51);o.rotation.y=-a;g.add(o)}
  g.add(mesh(UC,mat('#0a0406',{roughness:1}),.5,.012,.5,0,.006,0,false));g.add(mesh(UC,emis('#ff4a10',1.8),.42,.02,.42,0,.012,0,false));g.add(mesh(UC,emis('#ffb040',2.2),.2,.024,.2,0,.014,0,false));
  for(let i=0;i<14;i++){const a=rr()*6.28,d=.12+rr()*.28;g.add(mesh(ROCKS[i%10],i%3?mat('#2a1418'):emis('#ff6a1a',.9),.06,.03,.05,Math.cos(a)*d,.025,Math.sin(a)*d,false))}
  flames(P,g,0,.02,0,1.9,seed);for(let k=0;k<4;k++){const a=k*1.571+.4;flames(P,g,Math.cos(a)*.27,.02,Math.sin(a)*.27,.9,seed+k*5)}
  for(const[hex,s]of[['#ff5a14',1],['#ffc04a',.55]]){const o=mesh(UFl,hot(hex),.14*s,1,.14*s,0,.02,0,false);g.add(o);P.anims.push({k:'gout',o,base:new T.Vector3(.14*s,.9*s+.1,.14*s),y0:.02,ph:hf(seed,4,5,6)})}
  const gl=glow('#ff6a20',2.4,.6);gl.position.set(0,.35,0);g.add(gl);P.anims.push({k:'glow',o:gl,ph:seed});
  const g2=glow('#ffb040',1,.5);g2.position.set(0,.15,0);g.add(g2);P.anims.push({k:'glow',o:g2,ph:seed+2});
  const fp=pool('#ff5a14',2.6,.32);fp.position.y=.016;g.add(fp);P.anims.push({k:'glow',o:fp,ph:seed+1});
  P.sources.push({root:g,x:0,y:.35,z:0,kind:'fire',i:2.8,d:3.8,ph:seed});
 }};
const hasProp=id=>!!PROPB[id];
let roundRock=null;
const PROP_LABEL_Y={skeleton:.95,goblin:.7,ogre:.95,troll:1.05,dragon:1.15,shrine:1.0,spikes:.55,pit:.9,prison:.85,relic:.95};
/* ---- one distinct set piece per room plan. Coordinates: rect centre, long side along x (L cells), short side S ---- */
{
const box=(g,c,sx,sy,sz,x,y,z,ry)=>{const o=mesh(UB,mat(c),sx,sy,sz,x,y,z);if(ry)o.rotation.y=ry;g.add(o);return o};
const cyl=(g,c,r,h,x,y,z)=>{const o=mesh(UC,mat(c),r,h,r,x,y,z);g.add(o);return o};
const cone=(g,c,r,h,x,y,z)=>{const o=mesh(UCone,mat(c),r,h,r,x,y,z);g.add(o);return o};
const ball=(g,c,r,x,y,z,sy)=>{const o=mesh(USph,mat(c),r,sy||r,r,x,y,z);g.add(o);return o};
const lit=(g,c,sx,sy,sz,x,y,z,geo)=>{const o=mesh(geo||UB,emis(c,1.5),sx,sy,sz,x,y,z,false);g.add(o);return o};
const aura=(P,g,c,size,x,y,z,ph)=>{const s=glow(c,size,.5);s.position.set(x,y,z);g.add(s);P.anims.push({k:'glow',o:s,ph});P.sources.push({root:g,x,y,z,kind:'lamp',i:1,d:2.4,ph,color:new T.Color(c).getHex()})};
const floor=(P,g,c,size,x,z,op,ph)=>{const p=pool(c,size,op||.35);p.position.set(x||0,.02,z||0);g.add(p);P.anims.push({k:'glow',o:p,ph})};
const WOOD='#6e4426',WOOD2='#4a2c18',IRON='#8a86a0',DARK='#2a2036',STONE='#54466a',RED='#8a1e2e',CLOTH='#7a6ab0';
const spin=(P,o,sp,amp,ph)=>P.anims.push({k:'spin',o,y0:o.position.y,amp:amp||0,sp,ph});
const bed=(g,x,y,z,c)=>{box(g,WOOD2,.56,.06,.28,x,y+.09,z);for(const a of[-.26,.26])box(g,WOOD,.04,.16,.28,x+a,y+.08,z);box(g,c,.42,.05,.24,x+.04,y+.14,z);box(g,'#e8e0d0',.12,.06,.2,x-.19,y+.15,z)};
const sword=(g,x,y,z)=>{box(g,'#d0d4e0',.03,.34,.012,x,y+.1,z);box(g,'#d9a441',.11,.025,.03,x,y-.07,z);box(g,WOOD,.025,.09,.025,x,y-.12,z)};
const shield=(g,x,y,z,c)=>{const o=cyl(g,c,.11,.035,x,y,z);o.rotation.x=Math.PI/2;ball(g,'#d9a441',.03,x,y,z+.03)};
const sarcophagus=(g,x,z,ry)=>{const k=new T.Group();k.position.set(x,0,z);k.rotation.y=ry;g.add(k);box(k,STONE,.66,.18,.32,0,.09,0);box(k,'#6a5a82',.7,.06,.36,0,.21,0);box(k,'#8a7aa4',.4,.04,.14,.02,.26,0);ball(k,'#8a7aa4',.065,-.24,.27,0)};
Object.assign(PROPB,{
 imp_nest(P,g,L,S,rr,seed){ // a ring of charred twigs, red eggs and embers
  for(let i=0;i<18;i++){const a=i/18*6.28,o=box(g,i%2?'#2e1a14':'#4a2a1a',.26,.05,.05,Math.cos(a)*.42,.05+rr()*.07,Math.sin(a)*.42,-a+1.57);o.rotation.z=(rr()-.5)*.5}
  for(const[x,z,s]of[[0,0,.13],[.19,.08,.09],[-.15,.13,.1],[-.07,-.17,.08]]){ball(g,'#a02a2a',s,x,s*1.1,z,s*1.35);lit(g,'#ff7a20',s*.25,s*.6,s*.25,x+s*.5,s*1.3,z+s*.7,UO)}
  flames(P,g,.5,0,-.45,.6,seed);floor(P,g,'#ff4a20',1.6,0,0,.3,seed);aura(P,g,'#ff5a20',1,0,.35,0,seed);
 },
 bone_crypt(P,g,L,S,rr,seed){ // three stone sarcophagi and grave candles
  for(let i=-1;i<=1;i++)sarcophagus(g,i*L*.28,0,1.57+(rr()-.5)*.1);
  for(const x of[-L*.14,L*.14])pCandle(P,g,x,0,.5,.16,.025,seed+x*9,'#e0d2b4',.4);pSkull(g,L*.4,0,.45,1,-.5);pHeap(g,-L*.4,-.45,.18,8,rr,1);
  floor(P,g,'#7ae0ff',2,0,0,.18,seed);
 },
 goblin_warren(P,g,L,S,rr,seed){ // hide tents, a campfire and a pile of stolen coin
  for(const[x,z,c]of[[-L*.3,-S*.25,'#7a5a34'],[L*.3,-S*.22,'#5a6a34'],[-L*.28,S*.25,'#6a3a30']]){const o=cone(g,c,.36,.5,x,.25,z);o.rotation.y=.78;box(g,'#140c0c',.14,.22,.04,x,.11,z+.23);box(g,WOOD,.025,.16,.025,x,.55,z)}
  for(let i=0;i<8;i++){const a=i*.785;cyl(g,STONE,.05,.06,Math.cos(a)*.2,.03,Math.sin(a)*.2)}flames(P,g,0,.02,0,1,seed);aura(P,g,'#ff8a30',1.2,0,.3,0,seed);
  g.add(mesh(UHemi,goldM(),.24,.13,.2,L*.28,0,S*.24));pCoins(g,L*.28,S*.24,.34,16,rr);pChest(P,g,L*.12,S*.34,.4,.8,false,seed);
 },
 skeleton_legion(P,g,L,S,rr,seed){ // ranks of standing spears, shields and a tattered standard
  for(const z of[-S*.26,S*.26]){box(g,WOOD2,L*.62,.06,.1,0,.2,z);for(let i=0;i<6;i++){const x=(i-2.5)*L*.11;cyl(g,WOOD,.012,.7,x,.35,z);cone(g,IRON,.035,.12,x,.76,z);if(i%2===0)shield(g,x,.2,z+.07,'#5a2a30')}}
  cyl(g,WOOD2,.025,1,-L*.4,.5,0);box(g,RED,.02,.4,.34,-L*.4,.74,.17);pSkull(g,-L*.4,1,0,1,0);pHeap(g,L*.38,0,.22,10,rr,2);floor(P,g,'#7ae0ff',2.2,0,0,.15,seed);
 },
 ogre_hall(P,g,L,S,rr,seed){ // a long feasting table with a roast, benches and tankards
  box(g,WOOD,L*.62,.07,.46,0,.32,0);for(const x of[-L*.27,L*.27])for(const z of[-.17,.17])box(g,WOOD2,.08,.29,.08,x,.145,z);
  for(const z of[-.45,.45]){box(g,WOOD2,L*.55,.05,.16,0,.17,z);for(const x of[-L*.24,L*.24])box(g,WOOD,.06,.15,.12,x,.075,z)}
  ball(g,'#a0522a',.17,0,.46,0,.11);for(const x of[-.2,.2])cyl(g,'#e8dcc8',.025,.16,x,.46,0).rotation.z=1.57;
  for(const x of[-L*.24,-L*.12,L*.13,L*.25]){cyl(g,'#8a6a3a',.05,.1,x,.41,(rr()-.5)*.25);pBone(g,x+.1,.37,.1,.14,0,rr()*3,0)}
  for(const x of[-L*.4,L*.4]){cyl(g,WOOD,.16,.3,x,.15,-S*.2);cyl(g,IRON,.17,.03,x,.22,-S*.2)}
  pCandle(P,g,-.3,.36,.1,.12,.025,seed,'#d8ccb4',.5);pCandle(P,g,.32,.36,-.1,.1,.025,seed+2,'#d8ccb4',.5);
 },
 troll_cavern(P,g,L,S,rr,seed){ // boulders, stalagmites, a mossy pool and bones
  for(let i=0;i<9;i++){const a=i/9*6.28,x=Math.cos(a)*L*.38,z=Math.sin(a)*S*.38,s=.2+rr()*.22;const o=mesh(ROCKS[i%10],mat(i%3?'#4a4458':'#3e5238'),s,s*.9,s,x,s*.35,z);g.add(o);if(i%2)cone(g,'#6a6278',.08,.4+rr()*.3,x*.8,.3,z*.8)}
  cyl(g,'#1e3a30',.42,.02,0,.012,0);lit(g,'#3ae08a',.3,.008,.3,0,.026,0,UC);pHeap(g,L*.18,S*.14,.24,12,rr,2);pHeap(g,-L*.2,-S*.1,.18,8,rr,1);aura(P,g,'#3ae08a',1.4,0,.3,0,seed);
 },
 drake_roost(P,g,L,S,rr,seed){ // a scorched nest of rock with big eggs and fire
  for(let i=0;i<14;i++){const a=i/14*6.28,o=mesh(ROCKS[i%10],mat(i%2?'#2a1a1a':'#3e2420'),.28,.18+rr()*.16,.2,Math.cos(a)*.72,.1,Math.sin(a)*.72);o.rotation.y=-a;g.add(o)}
  cyl(g,'#180c0c',.66,.03,0,.015,0);for(const[x,z]of[[-.2,.1],[.08,-.16],[.22,.17]]){ball(g,'#3a8a5a',.13,x,.16,z,.18);lit(g,'#c0ff7a',.025,.06,.025,x,.28,z+.09,UO)}
  for(let k=0;k<4;k++){const a=k*1.571+.7;flames(P,g,Math.cos(a)*L*.38,0,Math.sin(a)*S*.38,.8,seed+k)}floor(P,g,'#ff6a20',2.6,0,0,.3,seed);aura(P,g,'#ff6a20',1.8,0,.5,0,seed);
 },
 elder_dragon(P,g,L,S,rr,seed){ // a mountain of gold between four carved pillars
  const gm=goldM();g.add(mesh(UHemi,gm,L*.3,.34,S*.3,0,0,0));pCoins(g,0,0,L*.4,70,rr);
  for(let i=0;i<9;i++){const a=rr()*6.28,d=rr()*L*.22;pGem(g,Math.cos(a)*d,.22,Math.sin(a)*d,.07,GEMC[i%3])}
  for(const x of[-L*.4,L*.4])for(const z of[-S*.4,S*.4]){box(g,STONE,.24,.1,.24,x,.05,z);cyl(g,'#6a5a82',.08,.85,x,.52,z);box(g,'#d9a441',.2,.07,.2,x,.97,z);flames(P,g,x,1,z,.7,seed+x*7+z)}
  pChest(P,g,L*.24,S*.22,-.7,1.2,true,seed);aura(P,g,'#ffc83a',2.6,0,.7,0,seed);floor(P,g,'#ffc83a',3.4,0,0,.3,seed);
 },
 training_yard(P,g,L,S,rr,seed){ // straw dummies, an archery target, a sand ring
  cyl(g,'#8a7450',.72,.015,0,.008,0);
  for(const[x,z]of[[-.4,-.15],[.15,.3]]){cyl(g,WOOD2,.03,.5,x,.25,z);box(g,WOOD,.42,.05,.05,x,.4,z);cyl(g,'#c8a85a',.11,.24,x,.36,z);ball(g,'#d8bc70',.09,x,.58,z)}
  const t=new T.Group();t.position.set(.42,0,-.36);t.rotation.y=-.6;g.add(t);for(const a of[-.14,.14])box(t,WOOD,.04,.4,.04,a,.2,-.03);
  for(const[r,c,k]of[[.23,'#e8e0d0',0],[.16,RED,1],[.08,'#e8e0d0',2],[.035,RED,3]]){cyl(t,c,r,.04,0,.42,k*.008).rotation.x=1.57}
  pCandle(P,g,-.55,0,.5,.1,.025,seed,'#e0d2b4',.4);
 },
 bunk_room(P,g,L,S,rr,seed){ // two bunk beds and a footlocker
  for(const z of[-.38,.38]){bed(g,-.12,0,z,CLOTH);bed(g,-.12,.36,z,RED);for(const x of[-.38,.14])for(const a of[-.13,.13])box(g,WOOD2,.045,.62,.045,x,.31,z+a);for(let i=0;i<3;i++)box(g,WOOD,.03,.03,.14,.18,.12+i*.14,z)}
  pChest(P,g,.5,0,-1.57,.85,false,seed);pCandle(P,g,.5,.15,0,.1,.022,seed,'#e0d2b4',.45);
 },
 armory(P,g,L,S,rr,seed){ // weapon wall, shield stand and an armour dummy
  for(const z of[-.45,.45]){box(g,WOOD,.9,.05,.06,0,.46,z);box(g,WOOD2,.9,.05,.1,0,.08,z);for(const x of[-.45,.45])box(g,WOOD2,.06,.56,.07,x,.28,z)}
  for(let i=0;i<5;i++)sword(g,-.32+i*.16,.3,-.4);
  for(let i=0;i<3;i++)shield(g,-.26+i*.26,.3,.5,['#8a1e2e','#2e4a8a','#6a5a20'][i]);
  cyl(g,WOOD2,.03,.3,.0,.15,0);box(g,IRON,.24,.24,.15,0,.4,0);ball(g,IRON,.09,0,.62,0);cone(g,RED,.04,.12,0,.76,0);for(const a of[-.16,.16])ball(g,'#6a6680',.06,a,.49,0);
  box(g,WOOD,.2,.18,.2,.55,.09,0);for(let i=0;i<4;i++)cyl(g,WOOD,.01,.46,.5+i*.035,.35,(i%2)*.05).rotation.z=-.15+i*.07;
  aura(P,g,'#ffb060',.7,0,.8,0,seed);
 },
 forge(P,g,L,S,rr,seed){ // brick furnace, anvil, quench barrel
  box(g,'#6a3a30',.5,.42,.6,-L*.3,.21,0);box(g,'#5a2e26',.26,.5,.3,-L*.3,.66,0);lit(g,'#ff6a1a',.04,.2,.34,-L*.3+.26,.18,0);flames(P,g,-L*.3+.3,.06,0,.6,seed);
  box(g,WOOD2,.2,.18,.2,.12,.09,0);box(g,'#3a3846',.14,.08,.14,.12,.22,0);box(g,'#5a5868',.36,.08,.17,.12,.3,0);cone(g,'#5a5868',.06,.16,.37,.3,0).rotation.z=-1.57;
  const h=box(g,WOOD,.24,.03,.03,.06,.37,.03,.5);box(g,IRON,.07,.07,.11,.17,.37,-.03,.5);
  cyl(g,WOOD,.16,.28,L*.32,.14,.3);cyl(g,'#2a5a8a',.13,.01,L*.32,.285,.3);for(let i=0;i<4;i++)box(g,IRON,.2,.035,.05,L*.3,.02+i*.035,-.32,(i%2)*.2);
  aura(P,g,'#ff7a20',1.8,-L*.2,.4,0,seed);floor(P,g,'#ff6a1a',2,-L*.2,0,.3,seed);
 },
 infirmary(P,g,L,S,rr,seed){ // white cots, a red-cross banner and potions
  for(const z of[-.38,.38])bed(g,-.2,0,z,'#dce8e4');
  box(g,WOOD,.26,.28,.5,.42,.14,0);for(let i=0;i<4;i++){const c=['#ff4a6a','#4ae08a','#5ab0ff','#ff4a6a'][i];lit(g,c,.04,.055,.04,.42,.34,-.17+i*.11,USph);cyl(g,'#e8e0d0',.014,.05,.42,.41,-.17+i*.11)}
  cyl(g,WOOD2,.02,.8,.62,.4,0);box(g,'#e8e4dc',.03,.3,.3,.62,.68,0);box(g,'#d02a2a',.045,.2,.06,.62,.68,0);box(g,'#d02a2a',.045,.06,.2,.62,.68,0);
  aura(P,g,'#7affb0',1.2,0,.5,0,seed);
 },
 blood_font(P,g,L,S,rr,seed){ // a stone basin brimming red, with a floating drop and spikes
  cyl(g,STONE,.18,.26,0,.13,0);cyl(g,'#6a5a82',.44,.12,0,.32,0);lit(g,'#c01024',.37,.02,.37,0,.385,0,UC);
  const d=lit(g,'#ff2040',.07,.12,.07,0,.75,0,UO);spin(P,d,1.2,.06,seed);
  for(let i=0;i<6;i++){const a=i*1.047;cone(g,'#3a2a48',.07,.55,Math.cos(a)*.7,.27,Math.sin(a)*.7)}for(const x of[-L*.36,L*.36])pCandle(P,g,x,0,0,.2,.03,seed+x*5,'#6a1420',.45);
  aura(P,g,'#ff2040',1.5,0,.6,0,seed);floor(P,g,'#ff1030',2.2,0,0,.35,seed);
 },
 banner_hall(P,g,L,S,rr,seed){ // a row of war banners around a war drum
  for(let i=0;i<4;i++){const x=(i-1.5)*L*.24,z=(i%2?1:-1)*S*.26;cyl(g,WOOD2,.022,.95,x,.47,z);box(g,'#d9a441',.34,.03,.03,x,.9,z);box(g,i%2?RED:'#3a2a8a',.28,.44,.025,x,.66,z);lit(g,'#ffd23a',.05,.07,.015,x,.7,z+.025,UO);cone(g,'#d9a441',.035,.09,x,1,z)}
  cyl(g,RED,.24,.24,0,.16,0);cyl(g,'#e0cfa8',.23,.03,0,.295,0);for(let i=0;i<8;i++){const a=i*.785;box(g,'#d9a441',.02,.22,.02,Math.cos(a)*.245,.16,Math.sin(a)*.245)}
  aura(P,g,'#ff9a40',1,0,.7,0,seed);
 },
 ritual_circle(P,g,L,S,rr,seed){ // glowing runes, black candles and a spinning shard
  for(const r of[.95,.65]){const o=new T.Mesh(URune,emis('#c04aff',1.7));o.rotation.x=-Math.PI/2;o.scale.set(r,r,1);o.position.y=.02;g.add(o)}
  for(let i=0;i<5;i++){const a=i*1.2566,b=a+2.5133,x1=Math.cos(a)*.65,z1=Math.sin(a)*.65,x2=Math.cos(b)*.65,z2=Math.sin(b)*.65;const o=lit(g,'#c04aff',Math.hypot(x2-x1,z2-z1),.008,.02,(x1+x2)/2,.018,(z1+z2)/2);o.rotation.y=-Math.atan2(z2-z1,x2-x1);pCandle(P,g,Math.cos(a)*.95,0,Math.sin(a)*.95,.18,.03,seed+i,'#1a1020',.4)}
  const o=lit(g,'#d07aff',.14,.3,.14,0,.65,0,UO);spin(P,o,1.8,.08,seed);aura(P,g,'#b04aff',1.8,0,.65,0,seed);
 },
 bone_throne(P,g,L,S,rr,seed){ // a throne built of bones on a stepped dais
  box(g,STONE,1.1,.08,.9,0,.04,0);box(g,'#6a5a82',.8,.08,.66,0,.12,-.04);
  const bn='#d8ccb0';box(g,bn,.4,.2,.34,0,.26,-.08);box(g,bn,.46,.66,.08,0,.62,-.27);box(g,RED,.28,.04,.26,0,.38,-.06);
  for(const x of[-.23,.23]){box(g,bn,.07,.14,.36,x,.43,-.07);pSkull(g,x,.5,.1,.9,0);cone(g,bn,.05,.3,x,1.08,-.27)}pSkull(g,0,.96,-.25,1.3,0);
  pHeap(g,-.5,.28,.2,10,rr,2);pHeap(g,.5,.24,.18,8,rr,1);for(const x of[-.62,.62])pCandle(P,g,x,0,-.3,.4,.03,seed+x*3,'#e0d2b4',.5);
 },
 arrow_slits(P,g,L,S,rr,seed){ // three stone slit blocks set into a wall (local -z), arrows nocked and a trip plate in front of each
  for(let c=-1;c<=1;c++){
   box(g,STONE,.7,.4,.1,c,.2,-.39);box(g,'#6a5a82',.76,.06,.14,c,.43,-.39);box(g,'#6a5a82',.76,.04,.14,c,.02,-.39);
   box(g,'#0c0810',.4,.09,.02,c,.24,-.333);lit(g,'#ff5a3a',.38,.014,.012,c,.19,-.326);
   for(const a of[-.1,.1]){box(g,WOOD,.016,.016,.16,c+a,.245,-.27);const h=cone(g,'#d0d4e0',.03,.08,c+a,.245,-.16);h.rotation.x=Math.PI/2}
   box(g,'#5a4a6e',.24,.025,.2,c,.013,.04);box(g,'#d9a441',.1,.008,.07,c,.03,.04)}
  for(let i=0;i<4;i++){const x=(rr()-.5)*2.4,z=.18+rr()*.22,a=(rr()<.5?-1:1)*.7;const s=cyl(g,WOOD,.009,.24,x,.09,z);s.rotation.z=a;box(g,'#e8e0d0',.045,.055,.012,x-Math.sin(a)*.11,.09+Math.cos(a)*.11,z)}
  floor(P,g,'#ff5a3a',1.8,0,-.2,.16,seed);
 },
 boulder(P,g,L,S,rr,seed){ // a golden monkey on a stone pedestal (facing +z, the open side) with the boulder waiting behind it
  const rock=new T.Group();rock.userData.sub=true;rock.name='boulderRock';g.add(rock);
  if(!roundRock){roundRock=new T.IcosahedronGeometry(1,1);const p=roundRock.attributes.position;for(let i=0;i<p.count;i++){const k=1+.1*Math.sin(p.getX(i)*11+p.getY(i)*7+p.getZ(i)*9);p.setXYZ(i,p.getX(i)*k,p.getY(i)*k,p.getZ(i)*k)}roundRock.computeVertexNormals()}
  rock.add(mesh(roundRock,mat('#8a7e96'),.29,.3,.22,0,.3,-.25));
  box(g,WOOD2,.62,.05,.08,0,.025,-.05);
  box(g,'#33264a',.36,.06,.36,0,.03,.17);box(g,'#6a5a82',.22,.2,.22,0,.16,.17);box(g,'#7a6a94',.3,.05,.3,0,.285,.17);box(g,'#d9a441',.31,.016,.31,0,.255,.17);
  const idol=new T.Group();idol.userData.sub=true;idol.name='idol';idol.position.set(0,.31,.17);g.add(idol);
  const gm=goldM(),gb=(sx,sy,sz,x,y,z,geo)=>{const o=mesh(geo||USph,gm,sx,sy,sz,x,y,z);idol.add(o);return o};
  gb(.085,.095,.075,0,.09,0);gb(.072,.068,.066,0,.215,.012);                       // body, head
  for(const a of[-.078,.078])gb(.032,.036,.018,a,.225,.005);                          // ears
  gb(.042,.03,.03,0,.195,.068);                                                      // muzzle
  for(const a of[-.025,.025])idol.add(mesh(USph,emis('#ff3a2a',1.6),.011,.011,.008,a,.232,.074,false)); // ruby eyes
  for(const a of[-1,1]){const arm=gb(.026,.12,.026,a*.085,.1,.04,UB);arm.rotation.z=a*.35;arm.rotation.x=-.45;gb(.045,.028,.06,a*.07,.015,.065)} // arms, feet
  for(let i=0;i<7;i++){const t=i/6*4.2;gb(.022,.022,.022,.075+Math.sin(t)*.055,.045+(1-Math.cos(t))*.045,-.07)} // curled tail
  const gl=glow('#ffc83a',.75,.45);gl.position.set(0,.15,.04);idol.add(gl);P.anims.push({k:'glow',o:gl,ph:seed});
  floor(P,g,'#ffc83a',.95,0,.17,.22,seed);
  P.sources.push({root:g,x:0,y:.65,z:.25,kind:'lamp',i:1,d:1.8,ph:seed,color:0xffc040});
 },
 poison_vent(P,g,L,S,rr,seed){ // iron grates leaking bubbling green gas
  for(const x of[-L*.24,L*.24]){cyl(g,'#3a3846',.28,.03,x,.015,0);lit(g,'#5aff4a',.22,.008,.22,x,.035,0,UC);for(let i=-2;i<=2;i++)box(g,IRON,.03,.02,.46-Math.abs(i)*.08,x+i*.085,.05,0);
   for(let i=0;i<6;i++){const o=lit(g,'#8aff5a',.04,.03,.04,x+(rr()-.5)*.35,.09+rr()*.2,(rr()-.5)*.35,USph);P.anims.push({k:'bub',o,y0:o.position.y,s:.06,sp:.5+rr()*.5,ph:rr()})}
   const s=glow('#4aff3a',.9,.45);s.position.set(x,.3,0);g.add(s);P.anims.push({k:'glow',o:s,ph:seed+x})}
  pSkull(g,0,0,.3,.9,.6);floor(P,g,'#4aff3a',1.8,0,0,.28,seed);
 },
 lava_moat(P,g,L,S,rr,seed){ // a channel of lava with stepping stones
  box(g,'#1a0a08',L*.82,.02,S*.46,0,.012,0);lit(g,'#ff5a10',L*.78,.012,S*.4,0,.027,0);
  for(let i=0;i<12;i++){const o=lit(g,'#ffb030',.06,.03,.06,(rr()-.5)*L*.7,.04,(rr()-.5)*S*.34,USph);P.anims.push({k:'bub',o,y0:.04,s:.07,sp:.3+rr()*.4,ph:rr()})}
  for(let i=-1;i<=1;i++)g.add(mesh(ROCKS[(i+4)%10],mat('#3a2e34'),.22,.1,.22,i*L*.24,.07,i*.06));
  for(const z of[-S*.27,S*.27])for(let i=0;i<9;i++)g.add(mesh(ROCKS[i%10],mat('#2e2026'),.18,.1,.12,(i-4)*L*.095,.05,z));
  for(const x of[-L*.2,L*.23])flames(P,g,x,.03,0,.6,seed+x*5);aura(P,g,'#ff5a10',2,0,.4,0,seed);floor(P,g,'#ff4a10',2.6,0,0,.3,seed);
 },
 lightning_coil(P,g,L,S,rr,seed){ // a copper coil crackling under a floating orb
  box(g,DARK,.5,.1,.5,0,.05,0);cyl(g,'#6a6678',.07,.7,0,.45,0);
  for(let i=0;i<6;i++){const o=new T.Mesh(UTorus,mat('#d07a3a'));o.rotation.x=Math.PI/2;o.scale.setScalar(.2-i*.018);o.position.y=.18+i*.095;g.add(o)}
  const orb=lit(g,'#8ae0ff',.12,.12,.12,0,.9,0,USph);spin(P,orb,3,.02,seed);
  for(const[x,z]of[[-.65,-.2],[.65,.2]]){cyl(g,IRON,.03,.4,x,.2,z);lit(g,'#8ae0ff',.05,.05,.05,x,.43,z,USph);const s=glow('#8ae0ff',.5,.5);s.position.set(x,.45,z);g.add(s);P.anims.push({k:'glow',o:s,ph:seed+x*9})}
  aura(P,g,'#7ad0ff',1.6,0,.9,0,seed);floor(P,g,'#5ab0ff',2,0,0,.25,seed);
 },
 cursed_idol(P,g,L,S,rr,seed){ // a squat horned idol with burning eyes
  box(g,STONE,.7,.1,.6,0,.05,0);box(g,'#3a4a3a',.36,.34,.3,0,.27,0);box(g,'#4a5e48',.3,.28,.28,0,.58,0);
  for(const x of[-.13,.13]){const h=cone(g,'#d8ccb0',.055,.28,x*1.35,.82,0);h.rotation.z=x>0?-.5:.5;lit(g,'#d0ff3a',.035,.025,.02,x*.55,.62,.15);box(g,'#3a4a3a',.1,.1,.22,x*1.7,.2,.1)}
  box(g,'#140c10',.14,.04,.02,0,.51,.15);for(const x of[-.5,.5])pCandle(P,g,x,0,.25,.14,.028,seed+x*4,'#1a2010',.4);pSkull(g,.2,.1,.24,.8,-.3);aura(P,g,'#a0ff3a',1.3,0,.65,.1,seed);
 },
 soul_siphon(P,g,L,S,rr,seed){ // a caged cyan wisp drawing in orbiting motes
  cyl(g,DARK,.34,.1,0,.05,0);for(let i=0;i<4;i++){const a=i*1.571+.78,p=cone(g,'#6a6680',.05,.8,Math.cos(a)*.28,.45,Math.sin(a)*.28);p.rotation.z=Math.cos(a)*.3;p.rotation.x=-Math.sin(a)*.3}
  const o=lit(g,'#4affe0',.13,.17,.13,0,.62,0,UO);spin(P,o,2.2,.08,seed);
  for(let i=0;i<8;i++){const a=i*.785,m=lit(g,'#a0fff0',.025,.025,.025,Math.cos(a)*.55,.25+(i%3)*.18,Math.sin(a)*.55,UO);spin(P,m,3,.12,i)}
  aura(P,g,'#4affe0',1.6,0,.65,0,seed);floor(P,g,'#2ae0c0',2,0,0,.28,seed);
 }});
/* ---- enemies: set pieces for the enemies.js lairs and the Closing Walls trap ---- */
const strand=(g,c,x1,y1,z1,x2,y2,z2,th)=>{const d=new T.Vector3(x2-x1,y2-y1,z2-z1),L=d.length(),o=mesh(UB,mat(c),L,th||.008,th||.008,(x1+x2)/2,(y1+y2)/2,(z1+z2)/2,false);o.quaternion.setFromUnitVectors(new T.Vector3(1,0,0),d.normalize());g.add(o);return o};
const statue=(g,x,z,ry,pose)=>{const k=new T.Group();k.position.set(x,0,z);k.rotation.y=ry;g.add(k);const st='#8a8494',sd='#6a6474';box(k,sd,.24,.06,.24,0,.03,0);
 for(const a of[-.05,.05])box(k,st,.06,.2,.07,a,.16,0);box(k,st,.16,.2,.1,0,.36,0);ball(k,st,.06,0,.52,0);box(k,sd,.17,.03,.11,0,.27,0);
 const arm=box(k,st,.05,.18,.05,.11,.4+(pose?.08:0),pose?.05:0);arm.rotation.x=pose?-1.2:-.2;box(k,st,.05,.16,.05,-.11,.36,0);if(pose)box(k,'#9a94a4',.02,.24,.01,.11,.5,.17).rotation.x=-1.2;else{const s=cyl(k,sd,.08,.02,-.14,.34,.05);s.rotation.x=1.57}};
Object.assign(PROPB,{
 rat_nest(P,g,L,S,rr,seed){ // a gnawed grain sack spilling grain, straw and droppings
  ball(g,'#a08a5a',.16,-.12,.14,-.08,.15);box(g,'#7a6640',.05,.05,.05,-.12,.3,-.08,.4);for(let i=0;i<14;i++)box(g,'#d8c080',.025,.012,.018,-.05+rr()*.3,.008,-.02+rr()*.25,rr()*3);
  for(let i=0;i<12;i++){const a=i/12*6.28,o=box(g,i%2?'#b89a50':'#9a7a40',.18,.02,.03,Math.cos(a)*.3,.012,Math.sin(a)*.3,-a+rr());o.rotation.z=(rr()-.5)*.2}
  pHeap(g,.22,-.2,.09,5,rr,1);for(let i=0;i<6;i++)ball(g,'#2a1e18',.012,(rr()-.5)*.6,.008,(rr()-.5)*.6);
 },
 bat_roost(P,g,L,S,rr,seed){ // a dead perch tree over a dripping guano puddle
  for(const x of[-L*.3,L*.3]){cyl(g,'#3a2a20',.04,.9,x,.45,-.1);box(g,'#3a2a20',.03,.03,.3,x,.75,-.05,.4)}box(g,'#4a3626',L*.66,.04,.04,0,.86,-.1);
  for(let i=0;i<5;i++)strand(g,'#4a3626',(i-2)*L*.12,.86,-.1,(i-2)*L*.12+(rr()-.5)*.1,.7,-.05,.012);
  for(let i=0;i<4;i++)cyl(g,'#c8c4b0',.08+rr()*.1,.008,(rr()-.5)*L*.6,.005,(rr()-.5)*.4);floor(P,g,'#7a5aa0',1.6,0,0,.2,seed);
 },
 wolf_den(P,g,L,S,rr,seed){ // a ring of rocks, pelts and a gnawed carcass
  for(let i=0;i<11;i++){const a=i/11*6.28,o=mesh(ROCKS[i%10],mat(i%2?'#4a4458':'#5a5266'),.2+rr()*.08,.14+rr()*.06,.16,Math.cos(a)*.75,.07,Math.sin(a)*.75);o.rotation.y=-a;g.add(o)}
  for(const[x,z,c]of[[-.2,.1,'#8a8a90'],[.2,-.15,'#6a5a4a']]){const o=mesh(ROCKS[(seed+3)%10],mat(c),.34,.03,.26,x,.02,z);o.rotation.y=rr()*3;g.add(o)}
  box(g,'#7a2a24',.22,.08,.12,.05,.05,.3,.3);for(let i=0;i<4;i++){const o=cyl(g,'#e8dcc8',.012,.18,-.05+i*.05,.09,.3);o.rotation.z=1.2}pHeap(g,-.35,-.3,.16,9,rr,2);
 },
 spider_nest(P,g,L,S,rr,seed){ // web sheets strung between posts, cocoons and egg sacs
  const wc='#e4e4ec',posts=[[-.7,-.7],[.7,-.7],[.7,.7],[-.7,.7]];for(const[x,z]of posts)cyl(g,'#3a2e44',.03,.8,x,.4,z);
  for(let i=0;i<4;i++){const[a,b]=[posts[i],posts[(i+1)%4]];for(let k=0;k<3;k++)strand(g,wc,a[0],.3+k*.22,a[1],b[0],.3+k*.22,b[1],.006);strand(g,wc,a[0],.78,a[1],0,.05,0,.006)}
  for(let i=0;i<10;i++){const a=i/10*6.28;strand(g,wc,0,.02,0,Math.cos(a)*.6,.02,Math.sin(a)*.6,.006)}for(const r of[.2,.4,.58])for(let i=0;i<10;i++){const a=i/10*6.28,b=a+.628;strand(g,wc,Math.cos(a)*r,.02,Math.sin(a)*r,Math.cos(b)*r,.02,Math.sin(b)*r,.005)}
  for(const[x,z]of[[-.45,.2],[.4,-.3],[.15,.5]]){const o=ball(g,'#d8d4c8',.07,x,.32,z,.16);o.rotation.z=.2;strand(g,wc,x,.48,z,x*.9,.8,z*.9,.006)}
  for(let i=0;i<5;i++)ball(g,'#c8c8a0',.04,-.3+i*.05,.03,-.45+(i%2)*.04);floor(P,g,'#9a6aff',1.8,0,0,.15,seed);
 },
 mimic_hoard(P,g,L,S,rr,seed){ // a few scattered coins and a gem around where the "chest" sits
  pCoins(g,0,0,.38,14,rr);pGem(g,.3,.04,-.25,.04,GEMC[seed%3]);pCandle(P,g,-.32,0,-.3,.12,.022,seed,'#e0d2b4',.4);
 },
 haunted_gallery(P,g,L,S,rr,seed){ // portraits on the back wall, a candelabrum, an overturned chair and a cold glow
  for(let i=0;i<3;i++){const x=(i-1)*.55;box(g,'#5a3a1a',.36,.46,.04,x,.6,-.86);box(g,['#3a2a4a','#2a3a4a','#4a2a2a'][i],.3,.4,.01,x,.6,-.835);ball(g,'#d8c8b0',.06,x,.66,-.83,.08);for(const a of[-.025,.025])lit(g,'#9af0ff',.01,.008,.005,x+a,.68,-.826)}
  cyl(g,'#8a7a50',.02,.6,.5,.3,.3);for(const a of[-.1,0,.1])pCandle(P,g,.5+a,.6,.3,.08,.015,seed+a*9,'#cfe8ff',.35);
  const ch=new T.Group();ch.position.set(-.4,.1,.35);ch.rotation.set(1.4,.5,0);g.add(ch);box(ch,WOOD,.2,.03,.2,0,0,0);box(ch,WOOD,.2,.25,.03,0,.12,-.09);for(const a of[-.08,.08])box(ch,WOOD2,.02,.18,.02,a,-.1,.08);
  floor(P,g,'#7ab0ff',2.2,0,0,.28,seed);aura(P,g,'#8ac8ff',1.2,0,.5,0,seed);
 },
 minotaur_pen(P,g,L,S,rr,seed){ // a fenced dirt pen with a broken gate, hay and an axe in a stump
  cyl(g,'#5a4430',1.15,.012,0,.006,0);
  for(let i=0;i<14;i++){const a=i/14*6.28;if(i===3||i===4)continue;cyl(g,WOOD2,.035,.5,Math.cos(a)*1.25,.25,Math.sin(a)*1.25);const b=a+6.28/14;if(i!==2)strand(g,WOOD,Math.cos(a)*1.25,.38,Math.sin(a)*1.25,Math.cos(b)*1.25,.38,Math.sin(b)*1.25,.035)}
  const gate=box(g,WOOD,.5,.3,.03,Math.cos(1.57)*1.3+.1,.15,Math.sin(1.57)*1.3,.8);gate.rotation.z=.5;
  for(const[x,z]of[[-.6,-.5],[-.4,-.7]]){box(g,'#c8a850',.4,.18,.24,x,.09,z,rr());}
  cyl(g,WOOD2,.14,.2,.6,.1,-.5);const ax=new T.Group();ax.position.set(.6,.2,-.5);ax.rotation.z=.4;g.add(ax);cyl(ax,WOOD,.015,.4,0,.18,0);for(const s of[1,-1])box(ax,'#a8acb8',.012,.12,.1,0,.32,s*.05);
  pHeap(g,.5,.6,.2,10,rr,2);pSkull(g,-.2,0,.7,1,.4);
 },
 cube_pit(P,g,L,S,rr,seed){ // a slick green pool with half-dissolved armour and bones
  cyl(g,'#1e3a24',1.1,.015,0,.008,0);lit(g,'#5ae070',1.0,.006,1.0,0,.02,0,UC);
  for(let i=0;i<10;i++){const o=lit(g,'#a8ff9a',.05,.04,.05,(rr()-.5)*1.6,.03,(rr()-.5)*1.6,USph);P.anims.push({k:'bub',o,y0:.03,s:.06,sp:.4+rr()*.4,ph:rr()})}
  ball(g,'#7a7a88',.08,-.4,.05,.3,.06);box(g,'#6a6a78',.16,.03,.2,.3,.02,-.4,.6);sword(g,.5,.12,.3);pSkull(g,-.6,0,-.3,1,.8);pHeap(g,.1,.5,.15,6,rr,1);
  floor(P,g,'#5aff6a',3,0,0,.3,seed);aura(P,g,'#6aff7a',1.6,0,.4,0,seed);
 },
 medusa_garden(P,g,L,S,rr,seed){ // petrified heroes among cracked pillars and a mossy fountain
  statue(g,-L*.3,-S*.22,.4,1);statue(g,L*.3,S*.2,-2.6,0);statue(g,L*.05,-S*.32,0,0);
  for(const x of[-L*.4,L*.4]){cyl(g,'#7a7488',.09,.7,x,.35,S*.3);box(g,'#8a8494',.22,.06,.22,x,.72,S*.3)}const br=cyl(g,'#7a7488',.09,.35,-L*.1,.06,S*.32);br.rotation.z=1.57;
  cyl(g,'#5a5466',.32,.12,L*.12,.06,0);lit(g,'#4ae0a0',.28,.01,.28,L*.12,.125,0,UC);floor(P,g,'#5aff9a',2,0,0,.2,seed);aura(P,g,'#ffe03a',.9,L*.12,.5,0,seed);
 },
 vampire_crypt(P,g,L,S,rr,seed){ // an open velvet-lined coffin on a dais, candelabra and a blood chalice
  box(g,STONE,1.1,.08,.6,0,.04,0);const cf=new T.Group();cf.position.set(0,.08,0);g.add(cf);box(cf,'#2a1418',.8,.18,.32,0,.09,0);box(cf,'#9a1024',.72,.04,.25,0,.17,0);box(cf,'#e8dcd8',.16,.05,.18,-.27,.19,0);
  const lid=box(g,'#2a1418',.8,.04,.32,.1,.25,-.36);lid.rotation.x=-1.1;box(g,'#d9a441',.04,.02,.2,.1,.27,-.34).rotation.x=-1.1;
  for(const x of[-L*.38,L*.38]){cyl(g,'#3a2a20',.02,.55,x,.28,-S*.3);for(const a of[-.07,0,.07])pCandle(P,g,x+a,.55,-S*.3,.08,.014,seed+x*7+a,'#e8dcd8',.4)}
  cyl(g,'#d9a441',.05,.1,L*.3,.13,S*.25);lit(g,'#c01024',.04,.01,.04,L*.3,.18,S*.25,UC);for(const x of[-L*.42,L*.42])cyl(g,'#4a3a5e',.1,.9,x,.45,S*.35);
  floor(P,g,'#ff1030',2.4,0,0,.3,seed);aura(P,g,'#ff2040',1.3,0,.55,0,seed);
 },
 closing_walls(P,g,L,S,rr,seed){ // two spiked walls on iron rails along the hallway; game.js slides the 'wallA'/'wallB' groups in while they grind
  for(const z of[-.42,.42])box(g,IRON,L*.96,.02,.04,0,.01,z);for(let i=0;i<Math.round(L*3);i++)box(g,'#3a3046',.04,.01,.86,(i+.5-L*1.5)/3,.006,0);
  for(const[nm,z,s]of[['wallA',-.36,1],['wallB',.36,-1]]){const w=new T.Group();w.name=nm;w.userData.sub=true;w.position.z=z;w.userData.z0=z;g.add(w);
   box(w,'#4a3e5a',L*.94,.5,.06,0,.25,0);box(w,'#6a5a82',L*.96,.05,.08,0,.52,0);for(let i=0;i<Math.round(L*4);i++)for(const y of[.14,.34]){const c=cone(w,'#c8ccd8',.025,.1,(i+.5-L*2)/4,y,s*.07);c.rotation.x=s*Math.PI/2}}
  floor(P,g,'#ff5a3a',1.2,0,0,.12,seed);
 }});
Object.assign(PROP_LABEL_Y,{rat_nest:.6,bat_roost:1.05,wolf_den:.8,spider_nest:1,mimic_hoard:.6,haunted_gallery:1,minotaur_pen:1.15,cube_pit:.9,medusa_garden:1.05,vampire_crypt:1,closing_walls:.8});
/* ---- perks batch B: the kraken's flooded pool, and the Jeweled Monkey (the boulder idol with one ruby and one sapphire eye) ---- */
Object.assign(PROPB,{
 kraken_pool(P,g,L,S,rr,seed){ // a dark flooded pit ringed with slick rocks, bubbles rising, a broken oar
  cyl(g,'#0e1a2a',.92,.015,0,.008,0);lit(g,'#2a6aa0',.82,.006,.82,0,.02,0,UC);
  for(let i=0;i<12;i++){const a=i/12*6.28,o=mesh(ROCKS[i%10],mat(i%2?'#2a3a44':'#344650'),.16+rr()*.06,.1+rr()*.05,.14,Math.cos(a)*.9,.05,Math.sin(a)*.9);o.rotation.y=-a;g.add(o)}
  for(let i=0;i<7;i++){const o=lit(g,'#8ad0ff',.035,.03,.035,(rr()-.5)*1.1,.03,(rr()-.5)*1.1,USph);P.anims.push({k:'bub',o,y0:.03,s:.05,sp:.3+rr()*.4,ph:rr()})}
  const oar=cyl(g,'#5a3a20',.015,.6,.55,.04,-.55);oar.rotation.z=1.5;oar.rotation.y=.7;
  floor(P,g,'#3a9aff',2.2,0,0,.22,seed);
 },
 boulder_jewel(P,g,L,S,rr,seed){PROPB.boulder(P,g,L,S,rr,seed);let idol=null;g.traverse(o=>{if(o.name==='idol')idol=o});if(!idol)return;
  const eyes=idol.children.filter(o=>o.isMesh&&o.scale.x<.012&&o.position.y>.23);eyes.sort((a,b)=>a.position.x-b.position.x);if(eyes[1])eyes[1].material=emis('#3a8aff',2);
  for(const[x,y,z,c]of[[-.05,.1,.072,'#ff3a5a'],[.05,.1,.072,'#3a8aff'],[0,.06,.075,'#3aff8a']])idol.add(mesh(USph,emis(c,1.4),.014,.014,.01,x,y,z,false));
 }});
Object.assign(PROP_LABEL_Y,{kraken_pool:.8,boulder_jewel:.95});
Object.assign(PROP_LABEL_Y,{elder_dragon:1.5,bone_throne:1.4,banner_hall:1.3,skeleton_legion:1.35,soul_siphon:1.15,lightning_coil:1.2,troll_cavern:1.05,armory:1.05,forge:1.15,infirmary:1.1});
}
function buildProp(p){
 const P={anims:[],sources:[]},L=Math.max(p.w,p.h),S=Math.min(p.w,p.h),seed=((p.x*7349)^(p.y*1931)^(p.w*31+p.h))&0xffff,rr=mulberry32(seed+77);
 const root=new T.Group(),g=new T.Group();root.add(g);root.position.set(p.x+p.w/2,FY,p.y+p.h/2);if(p.h>p.w)g.rotation.y=Math.PI/2;
 if(p.side!==undefined)g.rotation.y=[0,-Math.PI/2,Math.PI,Math.PI/2][p.side]; // wall-mounted: local -z faces that wall
 if(p.dir!==undefined)g.rotation.y=[Math.PI,Math.PI/2,0,-Math.PI/2][p.dir];  // facing: local +z points that way
 PROPB[p.plan](P,g,L,S,rr,seed);
 const skip=new Set(P.anims.map(a=>a.o)),subs=[];
 g.traverse(o=>{if(o.userData.sub)subs.push(o)});
 for(const s of subs){mergeStatic(s,skip);s.children.forEach(c=>skip.add(c))}
 mergeStatic(g,skip);
 if(PROP_LABELS&&p.icon){const s=emojiSprite(p.icon);s.scale.set(.3,.3,1);s.material.opacity=.85;s.position.set(0,PROP_LABEL_Y[p.plan]||1,0);s.renderOrder=3;root.add(s)}
 return{g:root,P};
}
function disposeProp(o){o.traverse(m=>{if(m.geometry&&m.geometry.userData.own)m.geometry.dispose();if(m.material&&(m.isSprite||m.userData.keep))m.material.dispose()})}
let propBoard=null;
function setProps(list){ // [{plan,x,y,w,h,icon?}] rects in grid cells
 if(!board)return;
 if(propBoard!==board){if(propBoard&&propBoard.props)for(const e of propBoard.props.values())disposeProp(e.g);
  propBoard=board;board.props=new Map();board.propG=new T.Group();board.scene.add(board.propG);board.propA=[];board.propSrc=[]}
 const want=new Map();for(const p of list||[])if(PROPB[p.plan])want.set([p.plan,p.x,p.y,p.w,p.h,p.icon||'',p.side,p.dir].join(','),p);
 let changed=false;
 for(const[k,e]of board.props)if(!want.has(k)){board.propG.remove(e.g);disposeProp(e.g);board.props.delete(k);changed=true}
 for(const[k,p]of want)if(!board.props.has(k)){const e=buildProp(p);e.rect=p;board.props.set(k,e);board.propG.add(e.g);changed=true}
 if(changed){board.propA=[];board.propSrc=[];for(const e of board.props.values()){board.propA.push(...e.P.anims);board.propSrc.push(...e.P.sources)}}
 // hide tile furniture covered by a prop rect (re-applied every call: syncBoard may have rebuilt tiles)
 const cov=new Set();if(PROP_HIDE_DECOR)for(const p of want.values())for(let y=p.y;y<p.y+p.h;y++)for(let x=p.x;x<p.x+p.w;x++)cov.add(y*G.N+x);
 let vis=false;for(const[i,t]of board.tiles)for(const c of t.group.children)if(c.userData.decor){const v=!cov.has(i);if(c.visible!==v){c.visible=v;vis=true}}
 if(changed||vis)assignLights(board);
}
function propAt(cx,cy){ // root group of the room-plan prop covering grid cell (cx,cy)
 if(!board||!board.props)return null;for(const e of board.props.values()){const q=e.rect;if(q&&cx>=q.x&&cx<q.x+q.w&&cy>=q.y&&cy<q.y+q.h)return e.g}return null}
function propReset(){if(board&&board.props)for(const e of board.props.values()){e.g.scale.set(1,1,1);e.g.rotation.set(0,0,0);e.g.position.y=FY;e.g.visible=true;e.g.traverse(o=>{if(o.name==='captive'||o.name==='idol'||o.name==='boulderRock')o.visible=true;if(o.name==='cellDoor')o.rotation.y=0;if(o.name==='wallA'||o.name==='wallB')o.position.z=o.userData.z0})}} /* enemies: Closing Walls open again */
function animProps(list,t,dt){
 animate(list,t,dt);
 for(const a of list){
  if(a.k==='spin'){a.o.rotation.y+=dt*a.sp;a.o.position.y=a.y0+Math.sin(t*2+a.ph)*a.amp}
  else if(a.k==='bub'){const l=(t*a.sp+a.ph)%1,s=a.s*Math.sin(l*Math.PI)+.001;a.o.scale.set(s,s*.7,s);a.o.position.y=a.y0+l*.025}
  else if(a.k==='spikes'){const p=(t/3.4+a.ph)%1;a.o.position.y=p<.72?0:p<.8?-(p-.72)/.08*.17:p<.95?-.17:-.17*(1-(p-.95)/.05)}
  else if(a.k==='gout'){const p=(t*.3+a.ph)%1,u=p<.18?Math.sin(p/.18*Math.PI):0;a.o.visible=u>.02;a.o.scale.set(a.base.x*(.6+.4*u),a.base.y*u+.001,a.base.z*(.6+.4*u));a.o.position.y=a.y0+a.o.scale.y/2;a.o.rotation.y+=dt*3}
 }
}
/* ===================== end ROOM-PLAN PROPS ===================== */

/* ---- a still picture of a room plan's set piece (and creatures), for plans.html. Returns a PNG data URL.
   o = {plan (prop id), w, h, side?, dir?, walls:[sides 0-3 of the footprint that are walled], actors:[placed actors, centre of the room = 0,0], az? (camera angle)} */
let shot=null;
function snapshot(o,W,H){
 if(!shot){shot=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});shot.outputEncoding=T.sRGBEncoding;shot.toneMapping=T.ACESFilmicToneMapping;shot.toneMappingExposure=1.55}
 shot.setPixelRatio(1);shot.setSize(W,H,false);
 const w=o.w,h=o.h,scene=new T.Scene();scene.background=gradientBg('#3a2a50','#241b2e','#160f1e');
 const L=makeLights(scene,6,false,3);L.sun.intensity=.75;scene.add(new T.HemisphereLight(0x9a8ac8,0x2a1c3a,.4));
 for(let x=0;x<w;x++)for(let y=0;y<h;y++){const f=mesh(UB,mat((x+y)%2?'#3a2d52':'#42335c'),.97,.08,.97,x-w/2+.5,FY-.04,y-h/2+.5);scene.add(f)}
 for(const d of o.walls||[]){const back=d===0||d===3,t=back?.6:.14,lr=d%2,len=lr?h:w;
  scene.add(mesh(UB,mat('#6a56a0'),lr?.12:len+.12,t,lr?len+.12:.12,lr?(d===1?1:-1)*(w/2+.05):0,FY+t/2,lr?0:(d===2?1:-1)*(h/2+.05)))}
 let e=null;if(o.plan&&PROPB[o.plan]){e=buildProp({plan:o.plan,x:-w/2,y:-h/2,w,h,side:o.side,dir:o.dir});scene.add(e.g)}
 for(const a of o.actors||[]){scene.add(a.group);a.update(.016,1.3)}
 if(e){animProps(e.P.anims,1.3,.016);for(const a of e.P.anims)if(a.k==='spikes')a.o.position.y=0} // flames and bubbles take their size from the animation; spikes shown raised
 scene.updateMatrixWorld(true);
 const src=e?e.P.sources:[],v=new T.Vector3();
 L.pool.forEach((l,i)=>{const s=src[i];if(!s)return;v.set(s.x,s.y,s.z);s.root.localToWorld(v);l.position.copy(v);l.distance=s.d;l.intensity=s.i;l.color.setHex(s.color||0xff8a30)});
 if(!src.length){const l=L.pool[0];l.position.set(.4,1.4,.8);l.distance=5;l.intensity=1.2;l.color.setHex(0xffc080)}
 const cam=new T.PerspectiveCamera(30,W/H,.1,60),az=o.az!==undefined?o.az:.55,el=.68,R=Math.hypot(w,h)/2+.15,dist=Math.max(R/Math.sin(15*Math.PI/180)*.86/Math.min(1,W/H*.85),2.9);
 cam.position.set(Math.sin(az)*Math.cos(el)*dist,Math.sin(el)*dist+.2,Math.cos(az)*Math.cos(el)*dist);cam.lookAt(0,FY+.22,0);
 shot.render(scene,cam);const url=shot.domElement.toDataURL('image/png');
 if(e)disposeProp(e.g);
 return url}

/* cards: a single tile shown in its own viewport */
function makeCard(){
 const scene=new T.Scene();scene.background=gradientBg('#3a2a50','#241b2e','#160f1e');
 const L=makeLights(scene,2,false,1.6);L.sun.position.set(-1.5,2.4,.7);L.sun.target.position.set(0,0,0);
 const pivot=new T.Group();scene.add(pivot);
 return{scene,lights:L,pivot,key:'',B:null,walls:[],anims:[],spin:0,rot:0};
}
function setCard(name,item){ // item: G.cur-like {tile,rot,comp?}|null
 const c=cards[name]||(cards[name]=makeCard()),cp=item&&item.comp;
 const key=item?(cp?'C'+cp.id:item.tile.e.join(',')+'|'+item.tile.s.join(','))+'|'+item.rot:'';
 if(key===c.key)return;
 const sameTile=item&&c.base===item.tile;c.key=key;c.base=item&&item.tile;
 while(c.pivot.children.length){const o=c.pivot.children[0];disposeOwn(o);c.pivot.remove(o)}
 c.walls=[];c.anims=[];c.B=null;c.pivot.scale.setScalar(1);if(!item)return;
 const B=newB();
 if(cp){const cs=cp.cells,w=cp.w,h=cp.h,at=(dx,dy)=>cs.some(k=>k.dx===dx&&k.dy===dy);
  for(const k of cs){const nb=[at(k.dx,k.dy-1),at(k.dx+1,k.dy),at(k.dx,k.dy+1),at(k.dx-1,k.dy)],g=buildTile(B,{e:k.e,s:k.s},nb,(k.dx*131+k.dy*31+cp.id.length*17)&0xffff);g.position.set(k.dx-w/2,0,k.dy-h/2);c.pivot.add(g)}
  c.pivot.scale.setScalar(Math.min(1,1.5/Math.max(w,h)*1.0))}
 else{const e=rotEdges(item.tile.e,item.rot),s=rotSlots(item.tile.s,item.rot);
  const g=buildTile(B,{e,s},null,(item.tile.e.join('').length*131+item.rot*17+(item.tile.s.join('').length))&0xffff);g.position.set(-.5,0,-.5);c.pivot.add(g)}
 c.B=B;c.walls=B.walls;c.anims=B.anims;c.spin=sameTile?Math.PI/2:0;
 c.scene.updateMatrixWorld(true);
 const order=B.sources.slice().sort((a,b)=>(a.kind==='fire'?0:1)-(b.kind==='fire'?0:1)),v=new T.Vector3();
 c.lights.pool.forEach((l,i)=>{const s2=order[i];if(!s2){l.intensity=0;return}v.set(s2.x,s2.y,s2.z);s2.root.localToWorld(v);l.position.copy(v);l.distance=s2.d;l.intensity=s2.i;l.userData.s=s2;l.color.setHex(s2.color||0xff8a30)});
}

/* ===================== CREATURE ACTORS (actors.js) =====================
   Animated minions/heroes + their effects live in a per-board group; a new board drops them. Actors expose {group,update(dt,t),done?,dispose?}. */
let actBoard=null;
function actRoot(){if(actBoard!==board){if(actBoard&&actBoard.actors)actBoard.actors.forEach(a=>a.dispose&&a.dispose());actBoard=board;board.actors=[];board.actG=new T.Group();board.scene.add(board.actG)}return board.actG}
function setActors(list){ // replace the board's actors with list (removed ones are disposed)
 if(!board)return;const g=actRoot(),keep=new Set(list||[]);
 for(const a of board.actors)if(!keep.has(a)){g.remove(a.group);if(a.dispose)a.dispose()}
 board.actors=(list||[]).slice();for(const a of board.actors){a.host=addActor;if(a.group.parent!==g)g.add(a.group)}
}
function addActor(a){if(!board)return a;const g=actRoot();a.host=addActor;board.actors.push(a);g.add(a.group);return a}
function updateActors(dt,t){if(!board||!board.actors)return;const l=board.actors;
 for(let i=l.length-1;i>=0;i--){const a=l[i];a.update(dt,t);if(a.done){l.splice(i,1);board.actG.remove(a.group);if(a.dispose)a.dispose()}}}
/* ===================== end CREATURE ACTORS ===================== */

/* ---------- per-frame ---------- */
function animate(list,t,dt){
 for(const a of list){
  if(a.k==='flame'){const f=.8+.26*Math.sin(t*9+a.ph)+.12*Math.sin(t*17.3+a.ph*2);a.o.scale.set(a.base.x*(.92+.1*f),a.base.y*f,a.base.z*(.92+.1*f));a.o.position.y=a.y0+a.o.scale.y/2;a.o.rotation.y+=dt*2.4}
  else if(a.k==='glow'){a.o.material.opacity=a.o.userData.op*(.8+.2*Math.sin(t*8+a.ph)+.06*Math.sin(t*21+a.ph))}
  else if(a.k==='ember'){const l=(t*a.sp+a.ph)%1,s=a.s*(1-l*.8);a.o.position.set(a.x+Math.sin(t*2.3+a.ph*9)*.04*l,a.y+l*a.r,a.z+Math.cos(t*1.7+a.ph*5)*.02*l);a.o.scale.set(s,s,s)}
 }
}
function flicker(pool,t){for(const l of pool){const s=l.userData.s;if(s)l.intensity=s.i*(.84+.16*Math.sin(t*9+s.ph)+.07*Math.sin(t*23+s.ph*3))*(s.root&&s.root.userData&&s.root.userData.lit!==undefined?(s.kind==='fire'?.6+.4*s.root.userData.lit:.15+.85*s.root.userData.lit):1)/* a lowered wall's lamp or fire dims so it doesn't flood the floor */}}
function wallsUpdate(walls,az,dt){
 const hx=Math.sin(az),hz=Math.cos(az),k=1-Math.exp(-dt*9);
 for(const w of walls){if(w.implied)continue;const dot=w.outer[0]*hx+w.outer[1]*hz,target=dot>.2?LOW:TALL;
  const nh=w.h+(target-w.h)*k;if(Math.abs(nh-w.h)>.0005){w.h=nh;applyWall(w)}}
}
function update(dt,t){
 time=t;const diff=Math.atan2(Math.sin(azTarget-azCur),Math.cos(azTarget-azCur));azCur+=diff*(1-Math.exp(-dt*7));
 zoom+=(zoomT-zoom)*(1-Math.exp(-dt*9));panX+=(panTX-panX)*(1-Math.exp(-dt*3.2));panZ+=(panTZ-panZ)*(1-Math.exp(-dt*3.2));
 if(!board)return;
 viewNs+=(board.N-viewNs)*(1-Math.exp(-dt*2.6));if(Math.abs(board.N-viewNs)<.003)viewNs=board.N;
 if(board.grow){board.grow.t+=dt/1.1;applyGrow(Math.min(1,board.grow.t))}
 animDoor(dt);wallsUpdate(board.walls,azCur,dt);animate(board.anims,t,dt);flicker(board.lights.pool,t);
 if(board.ghostB){wallsUpdate(board.ghostB.walls,azCur,dt);animate(board.ghostB.anims,t,dt)}
 board.tokens.forEach(k=>{k.s.position.y=k.y+Math.sin(t*3+k.ph)*.04});
 if(board.propA)animProps(board.propA,t,dt);
 updateActors(dt*tScale,t);animBeacon(t);animFlash(dt);
 for(const c of Object.values(cards)){wallsUpdate(c.walls,azCur,dt);animate(c.anims,t,dt);flicker(c.lights.pool,t);c.spin*=Math.exp(-dt*12);c.pivot.rotation.y=c.spin}
}
/* the relic beacon: a column of gold light with sparks rising from an empty cell ({x,y} or null) */
let beaconG=null;
function makeBeacon(){
 const g=new T.Group(),add=o=>new T.MeshBasicMaterial({color:0xffc83a,transparent:true,opacity:o,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,toneMapped:false});
 [[.34,.7,.16],[.22,1.4,.13],[.11,2.2,.16]].forEach(([r,h,o])=>{const m=new T.Mesh(new T.CylinderGeometry(r*.7,r,h,20,1,true),add(o));m.position.y=h/2;g.add(m)});
 const disc=new T.Mesh(new T.RingGeometry(.28,.42,28),add(.8));disc.rotation.x=-Math.PI/2;disc.position.y=.02;g.add(disc);
 const sg=new T.OctahedronGeometry(.035),sm=add(.95),sparks=[];for(let i=0;i<16;i++){const m=new T.Mesh(sg,sm);g.add(m);sparks.push(m)}
 g.userData={sparks,disc};return g}
function setBeacon(c){if(!board)return;if(!beaconG)beaconG=makeBeacon();if(!c){beaconG.visible=false;return}
 if(beaconG.parent!==board.scene)board.scene.add(beaconG);beaconG.position.set(c.x+.5,0,c.y+.5);beaconG.visible=true}
function animBeacon(t){if(!beaconG||!beaconG.visible)return;const u=beaconG.userData;u.disc.scale.setScalar(1+.12*Math.sin(t*3));
 u.sparks.forEach((m,i)=>{const k=(t*.38+i/16)%1,a=i*2.4+t*.7,r=.26*(1-k*.5);m.position.set(Math.cos(a)*r,k*2,Math.sin(a)*r);m.scale.setScalar(1-k*.85);m.rotation.y=t*3+i})}
/* "this is the room it would go in": the floor of those cells lights up and tiny purple sparks rise from all over it, for about a second */
const FLASH_T=1,SPARKS=40; // seconds, sparks per cell
let flash=null;
function endFlash(){if(!flash)return;if(flash.g.parent)flash.g.parent.remove(flash.g);for(const o of[flash.floor,flash.pts]){o.geometry.dispose();o.material.dispose()}flash=null}
function flashCells(cells){
 endFlash();if(!board||!cells||!cells.length)return;
 const N=G.N,pos=[],spark=[];
 for(const c of cells){const x=c%N,z=(c/N)|0;
  pos.push(x,0,z, x,0,z+1, x+1,0,z+1, x,0,z, x+1,0,z+1, x+1,0,z);
  for(let i=0;i<SPARKS;i++){const born=Math.random()*.4;spark.push({x:x+Math.random(),z:z+Math.random(),born,life:(.55+Math.random()*.45)*(FLASH_T-born),rise:.35+Math.random()*.75,ph:Math.random()*7})}}
 const add={blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false,fog:false};
 const fg=new T.BufferGeometry();fg.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 const floor=new T.Mesh(fg,new T.MeshBasicMaterial(Object.assign({color:col('#9a4aff'),opacity:0,side:T.DoubleSide},add)));floor.position.y=FY+.025;
 const pg=new T.BufferGeometry();pg.setAttribute('position',new T.BufferAttribute(new Float32Array(spark.length*3),3));pg.setAttribute('color',new T.BufferAttribute(new Float32Array(spark.length*3),3));
 const pts=new T.Points(pg,new T.PointsMaterial(Object.assign({map:glowTex,size:5.5*renderer.getPixelRatio(),sizeAttenuation:false,vertexColors:true},add)));pts.frustumCulled=false;
 const g=new T.Group();g.add(floor,pts);board.scene.add(g);flash={g,floor,pts,spark,age:0,rgb:new T.Color('#d49aff')};animFlash(0);
}
function animFlash(dt){
 if(!flash)return;flash.age+=dt;const a=flash.age;if(a>=FLASH_T||flash.g.parent!==board.scene){endFlash();return}
 flash.floor.material.opacity=.34*Math.min(1,a/.12)*Math.min(1,(FLASH_T-a)/.45);
 const g=flash.pts.geometry,p=g.attributes.position,c=g.attributes.color,rgb=flash.rgb;
 flash.spark.forEach((s,i)=>{const u=(a-s.born)/s.life,on=u>0&&u<1,f=on?Math.min(1,u*5)*(1-u)*(.75+.25*Math.sin(a*30+s.ph))*1.2:0; // additive: black = invisible
  p.setXYZ(i,s.x,FY+.03+(on?s.rise*u*(2-u):0),s.z);c.setXYZ(i,rgb.r*f,rgb.g*f,rgb.b*f)});
 p.needsUpdate=c.needsUpdate=true;
}
function vp(rect){const H=innerHeight;renderer.setViewport(rect.left,H-rect.bottom,rect.width,rect.height);renderer.setScissor(rect.left,H-rect.bottom,rect.width,rect.height)}
function place(camera,target,dist,elev,az){camera.position.set(target.x+Math.sin(az)*Math.cos(elev)*dist,target.y+Math.sin(elev)*dist,target.z+Math.cos(az)*Math.cos(elev)*dist);camera.lookAt(target)}
function draw(){
 renderer.setScissorTest(false);renderer.setClearColor(0x000000,0);renderer.clear(true,true,true);renderer.setScissorTest(true);
 if(board){
  const r=stageEl.getBoundingClientRect();if(r.width>0&&r.height>0){
   const N=board.N,a=r.width/r.height,t2=Math.tan(cam.fov*Math.PI/360),elev=.86;
   const Nv=viewNs+2.1,dist=Math.max((Nv+1.4)/2*1.12/t2,(Nv*1.42)/2*1.06/(t2*a))/zoom*1.0;
   cam.aspect=a;cam.updateProjectionMatrix();viewN=N;place(cam,new T.Vector3(N/2+panX,.25,N/2+panZ+1.15),dist,elev,azCur);
   const fd=cam.position.distanceTo(new T.Vector3(N/2,0,N/2)); // fog is measured from the board centre so the light never depends on zoom or pan
   board.scene.fog.near=fd-N*.2;board.scene.fog.far=fd+N*2.2;
   vp(r);renderer.render(board.scene,cam);const v=vignette();renderer.render(v.scene,v.cam)}}
 for(const name of['cur','next']){const c=cards[name],el=cardEls[name];if(!c||!el)continue;const r=el.getBoundingClientRect();if(r.width<2)continue;
  cardCam.aspect=r.width/r.height;cardCam.updateProjectionMatrix();place(cardCam,new T.Vector3(0,.25,0),name==='cur'?4.1:5.2,.95,azCur);
  vp(r);renderer.render(c.scene,cardCam)}
 drawFloats();
}
/* floating combat numbers: DOM labels pinned to a world position, rising and fading */
const floats=[];
function floatText(x,y,z,text,color,size){
 const el=document.createElement('div');el.textContent=text;
 el.style.cssText='position:fixed;left:0;top:0;pointer-events:none;z-index:30;font:800 '+(size||20)+'px system-ui,sans-serif;color:'+(color||'#ff6a4a')+';text-shadow:0 0 3px #000,0 2px 4px #000;white-space:nowrap;will-change:transform,opacity';
 document.body.appendChild(el);floats.push({el,p:new T.Vector3(x,y,z),age:0,born:performance.now()});
}
function drawFloats(){
 if(!floats.length||!stageEl)return;const r=stageEl.getBoundingClientRect(),now=performance.now(),v=new T.Vector3();
 for(let i=floats.length-1;i>=0;i--){const f=floats[i],age=(now-f.born)/1000;
  if(age>1.1||!board){f.el.remove();floats.splice(i,1);continue}
  v.copy(f.p);v.y+=age*.35;v.project(cam);const sx=r.left+(v.x*.5+.5)*r.width,sy=r.top+(-v.y*.5+.5)*r.height,sc=age<.12?.6+age/.12*.6:1.2-Math.min(.2,(age-.12)*.3);
  f.el.style.transform='translate('+sx+'px,'+sy+'px) translate(-50%,-50%) scale('+sc+')';f.el.style.opacity=age>.7?Math.max(0,1-(age-.7)/.4):1}
}
function toScreen(x,y,z){ // world point -> viewport pixels (null if off the board view)
 if(!board||!stageEl)return null;const r=stageEl.getBoundingClientRect(),v=new T.Vector3(x,y,z).project(cam);
 return{x:r.left+(v.x*.5+.5)*r.width,y:r.top+(-v.y*.5+.5)*r.height,ok:v.z<1}}
function groundAt(cx,cy){if(!board)return null;const r=stageEl.getBoundingClientRect();cam.updateMatrixWorld();
 const ndc=new T.Vector2((cx-r.left)/r.width*2-1,-((cy-r.top)/r.height*2-1)),rc=new T.Raycaster();rc.setFromCamera(ndc,cam);const p=new T.Vector3();return rc.ray.intersectPlane(plane,p)?p:null}
/* keep the view target over the real map (its bounding box, plus the stairs to the south) */
function clampPan(px,pz){const h=viewN/2,l=(board&&board.lim)||{x0:0,x1:viewN,z0:0,z1:viewN};return[Math.min(l.x1-h,Math.max(l.x0-h,px)),Math.min(Math.max(l.z1+2.6,l.z0+1)-h,Math.max(l.z0-h,pz))]}
function panBy(dx,dz,imm){[panTX,panTZ]=clampPan(panTX+dx,panTZ+dz);if(imm){panX=panTX;panZ=panTZ}}
const maxZoom=()=>Math.max(3,(board?board.N:0)/4); // big maps can still be zoomed in to a few tiles
function init(canvas,stage,cardMap){
 stageEl=stage;cardEls=cardMap;
 renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));
 renderer.outputEncoding=T.sRGBEncoding;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.25;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.autoClear=false;
 cam=new T.PerspectiveCamera(28,1,.1,800);cardCam=new T.PerspectiveCamera(30,1,.1,50);resize();
}
function resize(){if(renderer)renderer.setSize(innerWidth,innerHeight,true)}
function pick(cx,cy){
 if(!board)return null;const r=stageEl.getBoundingClientRect();if(cx<r.left||cx>r.right||cy<r.top||cy>r.bottom)return null;
 const ndc=new T.Vector2((cx-r.left)/r.width*2-1,-((cy-r.top)/r.height*2-1));cam.updateMatrixWorld();raycaster.setFromCamera(ndc,cam);
 const p=new T.Vector3();if(!raycaster.ray.intersectPlane(plane,p))return null;
 const x=Math.floor(p.x),y=Math.floor(p.z);return(x<0||y<0||x>=board.N||y>=board.N||board.mask[y*board.N+x])?null:{x,y};
}
return{snapshot,init,resize,newBoard,growBoard,syncBoard,setCursor,setHighlight,flashCells,setRoute,setTokens,setBeacon,setDoor,openDoor,closeDoors,hasProp,setProps,propAt,propReset,setActors,addActor,floatText,toScreen,get _board(){return board},setCard,update,draw,pick,
 turn(d){azTarget+=d*Math.PI/2},zoomBy(f){zoomT=Math.min(maxZoom(),Math.max(.5,zoomT*f))},
 rotateBy(a){azTarget+=a;azCur+=a},
 panPx(x0,y0,x1,y1){const a=groundAt(x0,y0),b=groundAt(x1,y1);if(!a||!b)return;panBy(a.x-b.x,a.z-b.z,true)},
 focusOn(x,z,zm){if(!board)return;const N=board.N;[panTX,panTZ]=clampPan(x-N/2,z-N/2-1.15/* draw() aims this far south of the pan, for the overview: cancel it so x,z lands mid-screen */);if(zm)zoomT=Math.min(maxZoom(),Math.max(.5,zm))},
 resetView(){panTX=panTZ=0;zoomT=1},setTimeScale(s){tScale=s},get zoomNow(){return zoomT},get fitZoom(){return 1},get view(){return Math.round(((azTarget-Math.PI/4)/(Math.PI/2)))}};
})();
