'use strict';
/* three.js renderer. One WebGL canvas covers the window; the board and the two tile "cards" are drawn into scissored viewports.
   Everything static is baked by Look.Batch: the dungeon is a handful of 5x5-cell chunks (walls sink in the vertex shader, so turning the view costs nothing),
   every room prop is a few meshes, every creature is one skinned mesh. Medium and high quality add a bloom + grade pass. Quality lives in look.js. */
const R3=(function(){
const T=THREE,Q=Look.Q,{UBER,WALL,GHOST,HELDW,GLOW,FLAME,Batch,Parts,VFX}=Look;
let renderer,stageEl,cardEls={},board=null,cards={},cam,cardCam,raycaster=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),0);
let viewNs=10,azTarget=Math.PI/4,azCur=Math.PI/4,zoom=1,zoomT=1,time=0,panX=0,panZ=0,panTX=0,panTZ=0,tScale=1,viewN=10;
let shadowDirty=true,frameNo=0,shakeA=0,lost=false,intro=0;
const TH=0.14,TALL=0.95,LOW=0.14,FY=.07; // FY: top of the floor flagstones (props stand on it)

/* ---------- materials & geometry ---------- (mat/emis/hot only carry a colour: Batch bakes it into the vertices) */
const col=Look.col;
const matCache={};
function mat(hex,o){const k=hex+(o?JSON.stringify(o):'');return matCache[k]||(matCache[k]=new T.MeshStandardMaterial(Object.assign({color:col(hex),roughness:.88,metalness:0,flatShading:true},o||{})))}
function emis(hex,i){const k='e'+hex+i;return matCache[k]||(matCache[k]=new T.MeshStandardMaterial({color:col(hex),emissive:col(hex),emissiveIntensity:i,roughness:.6,flatShading:true}))}
function hot(hex){const k='h'+hex;if(matCache[k])return matCache[k];const m=new T.MeshBasicMaterial({color:col(hex),toneMapped:false});m.userData.hex=hex;return matCache[k]=m} // flames: unshaded, not tone-mapped
const VC=UBER,TC=()=>Look.theme.cur;
const BOOKC=['#b04a5a','#4a7bb0','#c9a24a','#5aa06a','#8a5ab0','#d9d0c0','#a0522d'];
const UB=new T.BoxGeometry(1,1,1),UC=new T.CylinderGeometry(1,1,1,10),UO=new T.OctahedronGeometry(1),UCone=new T.ConeGeometry(1,1,4),UFl=new T.ConeGeometry(1,1,5),USph=new T.SphereGeometry(1,8,6),UHalf=new T.CircleGeometry(1,12,0,Math.PI),UTorus=new T.TorusGeometry(1,.32,5,10,Math.PI),URing=new T.TorusGeometry(1,.25,4,10);
const UBarrel=new T.LatheGeometry([[0,0],[.86,0],[.95,.18],[1,.5],[.95,.82],[.86,1],[0,1]].map(p=>new T.Vector2(p[0],p[1])),10);
function hf(x,y,z,s){const h=Math.sin(x*127.1+y*311.7+z*74.7+s*19.19)*43758.5453;return h-Math.floor(h)}
const ROCKS=[];
for(let s=0;s<10;s++){const g=new T.BoxGeometry(1,1,1);const p=g.attributes.position,j=.13;
 for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i);p.setXYZ(i,x+(hf(x,y,z,s)-.5)*j,y+(hf(y,z,x,s+3)-.5)*j,z+(hf(z,x,y,s+7)-.5)*j)}
 g.computeVertexNormals();ROCKS.push(g)}
function mesh(g,m,sx,sy,sz,x,y,z,shadow){const o=new T.Mesh(g,m);o.scale.set(sx,sy,sz);o.position.set(x,y,z);o.castShadow=shadow!==false;o.receiveShadow=true;return o}
const glow=(color,size,op)=>Look.glowMesh(color,size,op),pool=(color,size,op,vertical)=>Look.glowMesh(color,size,op,!!vertical);
function newB(){return{anims:[],sources:[],walls:[]}}
/* candle flames etc. are written as {k:'flame',o:cone}: swap the cone for a GPU flame; glows flicker in their shader. Leaves only the anims the CPU must run. */
function gpuAnims(list){const out=[];for(const a of list){
 if(a.k==='flame'){const o=a.o,f=Look.flameMesh([[0,0,a.base.x,a.base.y,o.material.userData.hex||'#ffc04a']],0,a.ph);f.position.set(o.position.x,a.y0,o.position.z);o.parent.add(f);o.parent.remove(o)}
 else if(a.k==='glow'&&a.o.material===GLOW)continue;else out.push(a)}return out}
/* replace the static meshes under root by one mesh per material */
function bake(root,skip,opt){root.updateMatrixWorld(true);const b=new Batch(opt),used=b.addTree(root,new T.Matrix4().copy(root.matrixWorld).invert(),skip);for(const o of used)o.parent.remove(o);const out=b.finish();out.forEach(m=>root.add(m));return out}

/* ---------- vertex-coloured chunky box builder (merged static geometry) ---------- */
const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)};
const FACES=[[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3],[0,2,3,1],[4,5,7,6]];
function GB(){return{p:[],c:[]}}
function gbBox(b,sx,sy,sz,x,y,z,color,jit,rng,shade,topLift){
 const v=[];
 for(let i=0;i<8;i++){const up=i&2;v.push([x+((i&1)?sx:-sx)/2+(rng()-.5)*jit,y+(up?sy:-sy)/2+(rng()-.5)*jit*(up?1:.25),z+((i&4)?sz:-sz)/2+(rng()-.5)*jit])}
 for(let f=0;f<6;f++){const q=FACES[f],lift=f===3?(topLift||1):1;if(f===2&&!b.under)continue; // undersides are never seen
  for(const k of[q[0],q[1],q[2],q[0],q[2],q[3]]){const p=v[k];b.p.push(p[0],p[1],p[2]);const s=(shade?shade(p[0],p[1],p[2]):1)*lift;b.c.push(color.r*s,color.g*s,color.b*s)}}
}
function gbGeo(b){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));g.computeVertexNormals();g.computeBoundingSphere();return g}
const cLin={};
function vary(hex,rng,amt){const k=cLin[hex]||(cLin[hex]=col(hex)),c=k.clone(),f=1+(rng()-.5)*amt;c.r*=f*(1+(rng()-.5)*.1);c.g*=f;c.b*=f*(1+(rng()-.5)*.1);return c}
/* walls: courses of jittered bricks over a recessed mortar core. Cached per depth theme */
const NC=6,CH=TALL/NC,geoCache={};
const wallShade=(x,y)=>(.36+.64*ss(-.02,.42,y))*(.92+.18*y/TALL);
const WIN_HW=.25,WIN_LO=2,WIN_HI=5; // a window wall leaves courses WIN_LO..WIN_HI-1 open for |x|<WIN_HW
function wallVariant(k,win){
 const key=TC().id+(win?'w':'b')+k;if(geoCache[key])return geoCache[key];
 const rng=mulberry32(k*977+31),b=GB(),W=TC().wall,mortar=col(TC().mortar),moss=col(TC().moss),mossy=k%3===0;
 for(let i=0;i<NC;i++){const y0=i*CH,hole=win&&i>=WIN_LO&&i<WIN_HI,spans=hole?[[-.515,-WIN_HW],[WIN_HW,.515]]:[[-.515,.515]];
  for(const[a,z]of spans)gbBox(b,z-a,CH,TH-.035,(a+z)/2,y0+CH/2,TH/2,mortar,0,rng,wallShade);
  let x=-.515-(i%2?.09+rng()*.08:rng()*.04);
  while(x<.515){const bw=.2+rng()*.17;
   for(const[a,z]of spans){const x0=Math.max(x,a),x1=Math.min(x+bw,z);
    if(x1-x0>.05){const proud=rng()<.16?.018:0,c=vary(W[(rng()*W.length)|0],rng,.34);if(mossy&&i<2&&rng()<.5)c.lerp(moss,.55);
     gbBox(b,x1-x0-.017,CH-.02,TH+.008+rng()*.02+proud*2,(x0+x1)/2,y0+CH/2,TH/2+(rng()-.5)*.014,c,.022,rng,wallShade,1.16)}}
   x+=bw}}
 return geoCache[key]=gbGeo(b);
}
function capVariant(k){
 const key=TC().id+'c'+k;if(geoCache[key])return geoCache[key];
 const rng=mulberry32(k*131+5),b=GB(),C=TC().cap,moss=col(TC().moss);let x=-.52;
 const ws=[.3+rng()*.1,.3+rng()*.1];ws.push(1.04-ws[0]-ws[1]);
 ws.forEach(bw=>{const hh=.1+rng()*.05,c=vary(C[(rng()*C.length)|0],rng,.2);if(rng()<.14)c.lerp(moss,.5);gbBox(b,bw-.014,hh,TH+.06+rng()*.03,x+bw/2,hh/2-.012,TH/2+(rng()-.5)*.012,c,.032,rng,(x,y)=>y>hh*.4?1:.62,1.12);x+=bw});
 return geoCache[key]=gbGeo(b);
}
/* floors: irregular flagstones on a dark grout bed, baked darkening along walled edges; now and then a cracked slab, a worn patch, moss or rubble */
function floorGeo(v,mask){
 const key=TC().id+'f'+v+'_'+mask;if(geoCache[key])return geoCache[key];
 const F=TC().floor,rng=mulberry32(v*7919+11),b=GB(),flip=rng()<.5,moss=col(TC().moss);
 const ao=(x,y,z)=>{let f=1;const ds=[z,1-x,1-z,x];for(let d=0;d<4;d++)if(mask>>d&1)f*=.34+.66*ss(.0,.42,ds[d]);return f};
 const put=(sx,sy,sz,x,y,z,c,j,tl)=>flip?gbBox(b,sz,sy,sx,z,y,x,c,j,rng,ao,tl):gbBox(b,sx,sy,sz,x,y,z,c,j,rng,ao,tl);
 put(.995,.03,.995,.5,.015,.5,col(TC().grout),0);
 const rows=rng()<.4?3:4,M=.012,G2=.0095;let z=M;
 for(let r=0;r<rows;r++){const rh=r===rows-1?1-M-z:(1-2*M)/rows+(rng()-.5)*.08;
  const n=2+((rng()*2.2)|0);let x=M;
  for(let s=0;s<n;s++){const sw=s===n-1?1-M-x:(1-2*M)/n+(rng()-.5)*.1,h=.041+rng()*.015,c=vary(F[(rng()*F.length)|0],rng,.3);if(rng()<.1)c.lerp(moss,.4);
   if(rng()<.13&&sw>.22){const f=.35+rng()*.3,w1=(sw-2*G2)*f,w2=(sw-2*G2)*(1-f)-.008; // cracked in two
    put(w1,h,rh-2*G2,x+G2+w1/2,.024+h/2,z+rh/2,c,.018,1.1);put(w2,h*.86,rh-2*G2,x+G2+w1+.008+w2/2,.024+h*.43,z+rh/2,c,.022,1.08)}
   else put(sw-2*G2,h,rh-2*G2,x+sw/2,.024+h/2,z+rh/2,c,.014,1.1);x+=sw}
  z+=rh}
 const peb=rng()<.45?2:0;for(let i=0;i<peb;i++){const s=.022+rng()*.022;put(s,s*.6,s*1.3,.12+rng()*.76,FY+s*.2,.12+rng()*.76,vary(TC().wall[1],rng,.3),.012)}
 return geoCache[key]=gbGeo(b);
}

/* ---------- fire pieces ---------- */
const FLAMES=[[0,0,.1,.3,'#ff3a0e'],[-.065,.015,.065,.2,'#ff5a14'],[.065,.01,.065,.22,'#ff5a14'],[0,.03,.07,.21,'#ff9a26'],[-.025,.045,.04,.13,'#ffd060'],[.02,.05,.03,.09,'#fff2c0']];
function flames(B,g,x,y,z,s,seed){const f=Look.flameMesh(FLAMES.map(q=>[q[0]*s,q[1]*s,q[2]*s,q[3]*s,q[4]]),6,seed||1);f.position.set(x,y,z);g.add(f)}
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
function fDoor(B,g,seed,root,d){
 archFrame(g,seed);
 const dk=mat('#060309',{roughness:1});g.add(mesh(UB,dk,.42,.62,.01,0,.31,TH+.005,false));g.add(mesh(UHalf,dk,.21,.21,.4,0,.62,TH+.006,false)); // the dark doorway behind the leaf
 const leaf=doorLeaf();leaf.position.set(-.21,0,TH);leaf.userData.tag=d;g.add(leaf);
}
/* hinged on its left edge */
function doorLeaf(){
 const wd=['#8a5a3a','#7a4e30','#946240','#80553a'],ir=mat(IRON,{roughness:.45,metalness:.6}),leaf=new T.Group(),put=o=>{o.position.x+=.21;o.position.z-=TH;leaf.add(o)};
 for(let i=0;i<4;i++)put(mesh(UB,mat(wd[i]),.098,.62,.05,-.155+i*.103,.31,TH+.025));
 put(mesh(UHalf,mat(wd[0]),.21,.21,1,0,.62,TH+.052,false));
 for(const y of[.14,.48]){put(mesh(UB,ir,.43,.035,.06,0,y,TH+.03,false));for(const x of[-.15,-.05,.05,.15])put(mesh(UB,ir,.018,.018,.018,x,y,TH+.062,false))}
 put(mesh(URing,mat('#c9a24a',{metalness:.6,roughness:.35}),.035,.035,.035,.12,.3,TH+.065,false));
 put(mesh(UB,ir,.03,.03,.02,.12,.34,TH+.055,false));return leaf;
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
 {const p=pool('#7ab0ff',.75,.3,true);p.position.set(0,ym,TH/2+.05);g.add(p)}
}
const FB={lamp:fLamp,fire:fFire,book:fBook,bsecret:fBook,entrance:fEntrance,door:fDoor,secret:fSecret,window:fWindow};

/* ---------- walls, floors, items, tiles ---------- */
function buildWall(B,d,f,implied,seed){
 const root=new T.Group(),w={root,dir:d,implied};
 const part=(g,h)=>{g.userData.h=h;root.add(g);return g};
 if(implied){const body=mesh(ROCKS[seed%10],mat('#8a7aa8'),1.03,.2,TH,0,.1,TH/2,false);body.position.y=.1;root.add(body);B.walls.push(w);return w}
 const body=new T.Mesh(wallVariant(seed%16,f==='window'),VC);body.castShadow=body.receiveShadow=true;part(body,1+d);
 const cap=new T.Mesh(capVariant((seed>>3)%12),VC);cap.castShadow=cap.receiveShadow=true;part(cap,5+d);
 if(f&&f!=='w'&&FB[f]){const g=part(new T.Group(),9+d);FB[f](B,g,seed,root,d);
  if(f==='fire'){const on=part(new T.Group(),0);for(const o of g.children.slice())if(o.userData.fx)on.add(o);const gh=part(new T.Group(),13+d);logs(gh,0,FY+.035,TH+.2,1)} // seen from behind: only the fire, over the low wall
  else{const gh=part(new T.Group(),13+d);FB[f](newB(),gh,seed,root,d)}} // a lowered wall keeps a see-through door so it can still be found
 B.walls.push(w);
 return w;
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
  g.children.forEach(o=>o.castShadow=false);g.rotation.y=(seed%2)*Math.PI/2;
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
  const w=buildWall(B,d,f,f===0,seed*5+d+1);w.root.position.set(WALL_POS[d][0],0,WALL_POS[d][2]);w.root.rotation.y=WALL_ROT[d];w.root.userData.dir=d;g.add(w.root)}
 g.decor=new T.Group();g.add(g.decor);
 for(let i=0;i<4;i++)if(tile.s[i]){const it=buildItem(B,tile.s[i],seed*7+i);it.position.set(.25+(i%2)*.5,FY,.25+(i>>1)*.5);g.decor.add(it)}
 B.anims=gpuAnims(B.anims);return g;
}
/* ---------- the entrance: a 2x3 staircase leading down to the gateway. It sits wholly outside the map; its bottom step meets the two entrance tiles. ---------- */
const STAIR_LEN=3,STAIR_RISE=1.05;
function buildStairs(W){ // W = width in tiles (the gateway's)
 const g=new T.Group(),n=15,step=STAIR_LEN/n,cs=['#5a4a74','#665682','#51426a'],side=mat('#433560'),cap=mat('#8c7aac'),runner=mat('#8e1f3a'),trim=mat('#d9a441'),in_=W-.22,edge=W/2-.06,rr=mulberry32(77);
 for(let i=0;i<n;i++){const h=FY+STAIR_RISE*i/(n-1),z=(i+.5)*step,base=-.7; // +z = away from the map, climbing
  g.add(mesh(UB,mat(cs[i%3]),in_,h-base,step*1.02,0,(h+base)/2,z));
  g.add(mesh(UB,cap,in_+.02,.018,.035,0,h+.004,z-step/2+.018,false));
  g.add(mesh(UB,runner,W*.3,.008,step,0,h+.012,z,false));for(const s of[-1,1])g.add(mesh(UB,trim,.025,.009,step,s*W*.142,h+.0135,z,false));
  for(const x of[-edge,edge]){g.add(mesh(UB,side,.12,h-base+.17,step*1.02,x,(h+.17+base)/2,z));g.add(mesh(UB,cap,.14,.03,step*1.04,x,h+.18,z,false))}}
 const top=FY+STAIR_RISE,LZ=STAIR_LEN+.75;
 // the landing: a rock ledge the raiders arrive on, with rubble falling away under it
 for(let i=0;i<4;i++)for(let j=0;j<3;j++)g.add(mesh(ROCKS[(i*3+j)%10],mat(cs[(i+j)%3]),W/3.2,.16,.4,-W/2+.27+i*(W-.1)/3.6,top-.06,STAIR_LEN+.2+j*.42));
 for(let i=0;i<16;i++){const o=mesh(ROCKS[i%10],mat(['#3a2e54','#443662','#32284a'][i%3]),.55+rr()*.5,.7+rr()*.5,.5+rr()*.45,(rr()-.5)*(W+.4),top-.55-rr()*.9,STAIR_LEN+.25+rr()*1.15);o.rotation.y=rr()*3;g.add(o)}
 for(const x of[-edge-.05,edge+.05]){
  g.add(mesh(UB,side,.2,.85,.2,x,top+.4,STAIR_LEN+.02));g.add(mesh(UB,cap,.27,.08,.27,x,top+.86,STAIR_LEN+.02));g.add(mesh(UC,mat(IRON,{metalness:.5}),.11,.07,.11,x,top+.93,STAIR_LEN+.02));flames(null,g,x,top+.95,STAIR_LEN+.02,.75,x*9+20);
  const gl=glow('#ff9a3a',1.5,.55);gl.position.set(x,top+1.05,STAIR_LEN+.02);g.add(gl);
  const pl=pool('#ff7a2a',1.9,.3);pl.position.set(x*.8,top+.03,LZ-.3);g.add(pl);
  g.add(mesh(UB,side,.16,.5,.16,x,.24,.1));g.add(mesh(UB,cap,.2,.05,.2,x,.5,.1));flames(null,g,x,.52,.1,.4,x*5+40);const g2=glow('#ff6a3a',.9,.45);g2.position.set(x,.62,.1);g.add(g2)}
 const fp=pool('#ff5a3a',W*1.2,.3);fp.position.set(0,FY+.03,-.35);g.add(fp);
 // the gateway at the foot of the stairs: one great door two spaces across, hinged on the floor so a kick drops it flat into the dungeon
 const wd=['#9a6440','#85532f','#a46c46','#8c5a36'],ir=mat(IRON,{roughness:.45,metalness:.6}),brass=mat('#c9a24a',{metalness:.6,roughness:.35}),door=new T.Group();door.position.set(0,FY+.02,.06);
 const span=W-.26,planks=Math.round(span/.145),pw=span/planks;
 for(let i=0;i<planks;i++)door.add(mesh(UB,mat(wd[i%4]),pw*.97,.72,.055,-span/2+pw*(i+.5),.36,0));
 for(const y of[.14,.56]){door.add(mesh(UB,ir,span+.02,.045,.075,0,y,0,false));for(let x=-span/2+.09;x<span/2;x+=.17)door.add(mesh(UB,ir,.022,.022,.095,x,y,0,false))}
 door.add(mesh(UB,ir,.035,.72,.072,0,.36,0,false)); // where the two leaves meet
 for(const x of[-.1,.1])door.add(mesh(UB,brass,.045,.07,.095,x,.35,0,false));
 door.userData.leaf=true;g.add(door);g.userData.door=door;
 const post=W/2-.07;
 for(const x of[-post,post]){g.add(mesh(UB,side,.15,.92,.2,x,FY+.46,.06));g.add(mesh(UB,cap,.2,.07,.24,x,FY+.94,.06))}
 g.add(mesh(UB,cap,W,.12,.17,0,FY+.84,.06));g.add(mesh(UB,brass,.13,.18,.19,0,FY+.85,.06,false)); // lintel and keystone
 pSkull(g,0,FY+.92,.08,1.1,0);
 bake(g);bake(door);door.rotation.x=doorOpen?DOOR_FLAT:0;
 return g}
let doorOpen=false;const DOOR_FLAT=-1.53;
/* room doors: the leaf on the opener's side swings into its room, the other side's copy is taken away so the doorway reads as open.
   The closed leaves are vertex ranges inside the chunks: opening one collapses its range and puts a separate, turning leaf in its place. */
const openLeaves=new Map(); // "cell:d" -> {g (turning group) | null, cell, d, to, v}
const chunkOf=cell=>board.chunks.get(chunkKey(cell));
function leafRange(cell,d,hide){const ch=chunkOf(cell);if(!ch)return false;let hit=false;
 for(const m of ch.meshes)for(const q of m.userData.tags||[])if(q.tag===cell+':'+d){hit=true;const P=m.geometry.attributes.position,a=P.array,i0=q.start*3,n=q.n*3;
  if(hide&&!q.save){q.save=a.slice(i0,i0+n);a.fill(-50,i0,i0+n)}else if(!hide&&q.save){a.set(q.save,i0);q.save=null}P.needsUpdate=true}
 return hit}
function openDoor(cell,d,burst){if(!board)return;const N=board.N;shadowDirty=true;
 const one=(c,k,turns)=>{const key=c+':'+k;if(openLeaves.has(key)||!leafRange(c,k,true))return;let g=null;
  if(turns){const x=c%N,y=(c/N)|0,w=new T.Group();w.position.set(x+WALL_POS[k][0],0,y+WALL_POS[k][2]);w.rotation.y=WALL_ROT[k];g=doorLeaf();bake(g);w.add(g);board.scene.add(w);
   if(burst){const p=w.localToWorld(new T.Vector3(0,.35,TH+.1));VFX.dust(p.x,p.y,p.z,.8);shake(.05)}}
  openLeaves.set(key,{g,cell:c,d:k,to:-1.75,v:burst?14:5})};
 one(cell,d,true);one(cell+DIRS[d][0]+DIRS[d][1]*N,(d+2)%4,false)}
function closeDoors(){for(const q of openLeaves.values()){if(q.g){q.g.parent.parent&&q.g.parent.parent.remove(q.g.parent);disposeOwn(q.g)}if(board)leafRange(q.cell,q.d,false)}openLeaves.clear();shadowDirty=true}
function setDoor(open){doorOpen=!!open;const d=board&&board.stairs&&board.stairs.userData.door;if(d&&!open)d.rotation.x=0}
function animDoor(dt){for(const q of openLeaves.values())if(q.g){if(q.g.rotation.y>q.to){q.g.rotation.y=Math.max(q.to,q.g.rotation.y-dt*q.v);shadowDirty=true}q.g.visible=Look.H.value[q.d]>.5}
 const d=board.stairs&&board.stairs.userData.door;if(d&&doorOpen&&d.rotation.x>DOOR_FLAT){d.rotation.x=Math.max(DOOR_FLAT,d.rotation.x-dt*(2+9*Math.min(1,-d.rotation.x)));shadowDirty=true;
  if(d.rotation.x<=DOOR_FLAT){const p=board.stairs.localToWorld(new T.Vector3(0,FY,-.35));VFX.dust(p.x,p.y+.05,p.z,1.5);shake(.16)}}}
function syncStairs(){
 const N=G.N,gate=[];G.grid.forEach((t,i)=>{if(t&&t.e.includes('entrance'))gate.push(i)});
 const key=gate.join(',')+TC().id;if(board.stairs&&board.stairKey===key)return;window.stairGround=null;
 if(board.stairs){board.scene.remove(board.stairs);disposeOwn(board.stairs);board.stairs=null}
 if(!gate.length)return;board.stairKey=key;
 const W=gate.length,d=G.grid[gate[0]].e.indexOf('entrance'),[dx,dz]=DIRS[d],mid=f=>gate.reduce((a,i)=>a+f(i),0)/W+.5,ex=mid(i=>i%N)+dx*.5,ez=mid(i=>(i/N)|0)+dz*.5;
 const g=buildStairs(W);g.position.set(ex,0,ez);g.rotation.y=Math.atan2(dx,dz);board.scene.add(g);board.stairs=g;shadowDirty=true;
 g.updateMatrixWorld(true);board.stairSrc=[[-1,STAIR_LEN],[1,STAIR_LEN]].map(([s,z],i)=>({p:g.localToWorld(new T.Vector3(s*(W/2),FY+STAIR_RISE+1.1,z)),kind:'fire',i:1.7,d:4,ph:i*3}));
 // how high actors stand when they are out on the staircase
 window.stairGround=(x,z)=>{const t=(x-ex)*dx+(z-ez)*dz,w=Math.abs((x-ex)*dz-(z-ez)*dx);return t>0&&w<W/2+.1?Math.min(1,t/(STAIR_LEN-.1))*STAIR_RISE:0};
}
function disposeOwn(g){g.traverse(o=>{if(o.geometry&&o.geometry.userData.own)o.geometry.dispose()})}

/* ---------- scenes ---------- */
function makeLights(scene,n,shadows,size){
 const th=TC(),hemi=new T.HemisphereLight(th.sky,th.gnd,th.hemi);scene.add(hemi);
 const sun=new T.DirectionalLight(th.sun,th.sunI);sun.position.set(-size*.5,size*1.3,size*.35);sun.target.position.set(0,0,0);
 if(shadows){sun.castShadow=true;sun.shadow.mapSize.set(Q.shadow,Q.shadow);const c=sun.shadow.camera;c.left=-size*.8;c.right=size*.8;c.top=size*.8;c.bottom=-size*.8;c.near=.5;c.far=size*4;sun.shadow.bias=-.0006;sun.shadow.normalBias=.02;sun.shadow.radius=2.5}
 scene.add(sun);scene.add(sun.target);
 const L={sun,hemi,scene,pool:[]};poolSize(L,n);return L;
}
function poolSize(L,n){while(L.pool.length>n){const l=L.pool.pop();L.scene.remove(l)}while(L.pool.length<n){const l=new T.PointLight(0xff8a30,0,4,2);l.userData={s:null,f:0};L.scene.add(l);L.pool.push(l)}}
const bgCache={};
function gradientBg(a,b,c2){const k=[a,b,c2].join();if(bgCache[k])return bgCache[k];const c=document.createElement('canvas');c.width=256;c.height=256;const x=c.getContext('2d'),g=x.createRadialGradient(128,120,6,128,128,190);g.addColorStop(0,a);g.addColorStop(.55,b);g.addColorStop(1,c2);x.fillStyle=g;x.fillRect(0,0,256,256);const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;return bgCache[k]=t}

/* the cavern around the dungeon: broken ground, stalagmites, ruined pillars, glowing crystals and drifting mist, in the colours of this depth */
function buildEnv(N,has,lim,gate){
 const th=TC(),env=new T.Group(),rng=mulberry32(N*733+19),cx=(lim.x0+lim.x1)/2,cz=(lim.z0+lim.z1)/2,R0=N*1.25+13;
 const away=(x,z)=>{const dx=Math.max(lim.x0-x,0,x-lim.x1),dz=Math.max(lim.z0-z,0,z-lim.z1);return Math.hypot(dx,dz)};
 const n2=(x,z)=>Math.sin(x*.9+z*.4)*.5+Math.sin(z*1.3-x*.7)*.3+Math.sin(x*2.3+z*1.9)*.2;
 const hAt=(x,z)=>{const a=away(x,z);return -.95+n2(x,z)*.22*Math.min(1,a+.3)+Math.max(0,a-5)*.13+Math.max(0,a-5)*n2(x*.6,z*.6)*.12};
 const P=[],C=[],gc=th.ground.map(h=>col(h).multiplyScalar(.5)),RN=20,SN=44,at=[];
 for(let i=0;i<=RN;i++){const r=R0*Math.pow(i/RN,1.25);for(let j=0;j<=SN;j++){const a=(j%SN)/SN*6.2832+(i%2)*.07,jr=i&&i<RN?(hf(i,j%SN,1,3)-.5)*R0/RN*.6:0,x=cx+Math.cos(a)*(r+jr),z=cz+Math.sin(a)*(r+jr);at.push([x,hAt(x,z)+(hf(i,j%SN,5,2)-.5)*.16,z])}}
 const tri=(a,b,c,k)=>{const co=gc[(hf(a,b,c,k)*gc.length)|0],f=.8+.45*hf(c,a,b,k);for(const q of[a,b,c]){P.push(...at[q]);C.push(co.r*f,co.g*f,co.b*f)}};
 for(let i=0;i<RN;i++)for(let j=0;j<SN;j++){const a=i*(SN+1)+j,b=a+1,c=a+SN+1,d=c+1;tri(a,b,d,1);tri(a,d,c,2)}
 const gg=new T.BufferGeometry();gg.setAttribute('position',new T.Float32BufferAttribute(P,3));gg.setAttribute('color',new T.Float32BufferAttribute(C,3));gg.computeVertexNormals();gg.userData.own=true;const gm=new T.Mesh(gg,VC);gm.receiveShadow=true;gm.castShadow=false;env.add(gm);
 const free=(x,z)=>!gate||!(z>gate.z-.5&&Math.abs(x-gate.x)<2.6); // keep the staircase clear
 const spot=(a0,a1)=>{for(let k=0;k<30;k++){const a=rng()*6.283,r=(N/2+a0+rng()*(a1-a0))*(.9+rng()*.5),x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r,w=away(x,z);if(w>a0&&w<a1&&free(x,z))return[x,hAt(x,z),z]}return null};
 const K=Q.detail,put=(g,m,sx,sy,sz,x,y,z,ry,rx,rz)=>{const o=mesh(g,m,sx,sy,sz,x,y,z,false);o.rotation.set(rx||0,ry||0,rz||0);env.add(o);return o};
 for(let i=0;i<(26+N*2)*K;i++){const p=spot(.9,9);if(!p)continue;const s=.18+rng()*.5;put(ROCKS[i%10],mat(th.spire[i%3]),s*1.3,s,s*1.1,p[0],p[1]+s*.25,p[2],rng()*6,rng()*.5,rng()*.5)}
 for(let i=0;i<(16+N)*K;i++){const p=spot(1.6,10);if(!p)continue;const h=.7+rng()*rng()*2.6,r=.16+h*.12; // stalagmite clusters
  for(let k=0;k<3;k++){const f=k?.35+rng()*.35:1;put(UFl,mat(th.spire[(i+k)%3]),r*f,h*f,r*f,p[0]+(k?(rng()-.5)*r*4:0),p[1]+h*f/2-.1,p[2]+(k?(rng()-.5)*r*4:0),rng()*6,(rng()-.5)*.14,(rng()-.5)*.14)}}
 for(let i=0;i<5*K;i++){const p=spot(1.4,6);if(!p)continue;const n=2+(rng()*4|0),s=.34;put(ROCKS[i],mat(th.curb[0]),s*1.5,.16,s*1.5,p[0],p[1]+.05,p[2]);for(let k=0;k<n;k++)put(ROCKS[(i+k)%10],mat(th.curb[k%4]),s,.3,s,p[0]+(rng()-.5)*.03,p[1]+.25+k*.29,p[2],rng());
  put(ROCKS[i],mat(th.curb[1]),s,.8,s,p[0]+.7,p[1]+.15,p[2]+.3,rng()*3,1.5)}
 for(let i=0;i<(9+N*.7)*K;i++){const p=spot(1,7);if(!p)continue;const c=th.crystal[i%3],s=.5+rng()*.9; // crystals
  for(let k=0;k<4;k++){const h=(.55-k*.1)*s,a=k*1.9+i;put(UO,emis(c,.4),.09*s,h,.09*s,p[0]+Math.cos(a)*.13*s*(k?1:0),p[1]+h*.55,p[2]+Math.sin(a)*.13*s*(k?1:0),a,Math.sin(a)*.35*(k?1:0),Math.cos(a)*.35*(k?1:0))}
  const gl=glow(c,1.5*s,.3);gl.position.set(p[0],p[1]+.35*s,p[2]);env.add(gl);const fp=pool(c,2.4*s,.22);fp.position.set(p[0],p[1]+.08,p[2]);env.add(fp)}
 for(let i=0;i<12;i++){const p=spot(.2,8);if(!p)continue;const m=pool(th.mist,5+rng()*5,.1);m.position.set(p[0],p[1]+.35,p[2]);env.add(m)}
 bake(env);return env}
/* dust motes hanging in the torchlight: drift entirely in the shader */
function makeMotes(N,lim){const n=Q.motes;if(!n||Look.reduced())return null;const P=[],S=[];for(let i=0;i<n;i++){P.push(lim.x0+Math.random()*(lim.x1-lim.x0),Math.random()*2.4,lim.z0+Math.random()*(lim.z1-lim.z0));S.push(Math.random()*100)}
 const m=new T.ShaderMaterial({uniforms:{t:Look.time,px:Parts.px,c:{value:new T.Color(TC().crystal[1]).lerp(new T.Color('#ffd9a0'),.6)}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:'attribute float aS;uniform float t,px;varying float a;void main(){vec3 p=position;p.y=mod(p.y+t*.05*(1.+fract(aS)),2.4);p.x+=sin(t*.3+aS)*.3;p.z+=cos(t*.23+aS*1.7)*.3;a=(.35+.35*sin(t*1.3+aS*3.))*smoothstep(0.,.4,p.y)*smoothstep(2.4,1.7,p.y);vec4 q=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;gl_PointSize=max(1.5,.03*px/-q.z);}',
  fragmentShader:'uniform vec3 c;varying float a;void main(){float d=length(gl_PointCoord*2.-1.);gl_FragColor=vec4(c*a*max(0.,1.-d),1.);}'}),
  o=new T.Points(Look.geo({position:[P,3],aS:[S,1]}),m);o.frustumCulled=false;o.renderOrder=5;return o}

const CHUNK=5,chunkKey=i=>((i%board.N)/CHUNK|0)+','+(((i/board.N)|0)/CHUNK|0);
function dropBoard(){if(!board)return;endFlash();openLeaves.clear();if(beaconG&&beaconG.parent)beaconG.parent.remove(beaconG);if(Parts.pts.parent)Parts.pts.parent.remove(Parts.pts);
 board.scene.traverse(o=>{if(o.geometry&&o.geometry.userData.own)o.geometry.dispose()});if(board.lights.sun.shadow.map)board.lights.sun.shadow.map.dispose()}
function newBoard(){
 doorOpen=false;const th=Look.theme.cur=Look.themeOf(G.run?G.run.round:1);dropBoard();
 const N=G.N,scene=new T.Scene();scene.background=new T.Color(th.fog).convertSRGBToLinear();scene.fog=new T.Fog(scene.background.getHex(),10,40);scene.fog.color.copy(scene.background);
 const L=makeLights(scene,Q.lights,true,N);L.sun.position.set(N/2-N*.5,N*1.3,N/2+N*.35);L.sun.target.position.set(N/2,0,N/2);
 const frame=new T.Group();scene.add(frame);
 // the map can be any shape: slab, rim and curb follow the cells that exist (G.mask)
 const mask=G.mask?G.mask.slice():Array(N*N).fill(0),has=(x,y)=>x>=0&&y>=0&&x<N&&y<N&&mask[y*N+x]!==VOID;
 const rng=mulberry32(N*31+7),b=GB(),lim={x0:N,x1:0,z0:N,z1:0},bed=col(th.grout),fade=(x,y)=>.35+.65*ss(-1.1,0,y);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){if(!has(x,y))continue;
  lim.x0=Math.min(lim.x0,x);lim.x1=Math.max(lim.x1,x+1);lim.z0=Math.min(lim.z0,y);lim.z1=Math.max(lim.z1,y+1);
  // bare plots: packed earth with a few embedded stones, so an empty map still has texture
  gbBox(b,1,.9,1,x+.5,-.452,y+.5,bed.clone().multiplyScalar(1.5),0,rng);
  for(let i=0;i<4;i++){const s=.2+rng()*.2,px=x+(i%2)*.5+.06+rng()*.38,pz=y+(i>>1)*.5+.06+rng()*.38;if(rng()<.75)gbBox(b,s,.02,s*(.7+rng()*.5),Math.min(x+.97-s/2,Math.max(x+.03+s/2,px)),.0,Math.min(y+.96-s/2,Math.max(y+.04+s/2,pz)),vary(th.floor[(rng()*5)|0],rng,.4).multiplyScalar(.42),.03,rng)}
  // chunky curb stones along every outer edge, over a crumbling cliff
  for(let side=0;side<4;side++){if(has(x+DIRS[side][0],y+DIRS[side][1]))continue;const sx=DIRS[side][0],sz=DIRS[side][1],lay=(len,h,w,off,cy,m,c,j,lift)=>sx?gbBox(b,w,h,len,x+.5+sx*(.5+off),cy,y+m,c,j,rng,fade,lift):gbBox(b,len,h,w,x+m,cy,y+.5+sz*(.5+off),c,j,rng,fade,lift);
   let t=-.02;while(t<.98){const e=Math.min(1.02,t+.35+rng()*.3),m=(t+e)/2,len=e-t-.03,h=.12+rng()*.09;lay(len,h,.26,.13,h/2-.04,m,vary(th.curb[(rng()*4)|0],rng,.25),.045,1.2);t=e}
   for(let k=0;k<3;k++){let u=-.05;while(u<.98){const e=Math.min(1.05,u+.3+rng()*.35),m=(u+e)/2;lay(e-u-.015,.3+rng()*.05,.3,.05+rng()*.14+k*.03,-.2-k*.29,m,vary(th.spire[(rng()*3)|0],rng,.35),.07);u=e}}}}
 {const m=new T.Mesh(gbGeo(b),VC);m.geometry.userData.own=true;m.receiveShadow=true;m.castShadow=false;frame.add(m)}
 let gx=0,gz=0,gn=0;for(let i=0;i<N*N;i++)if(mask[i]===STAIRS){gx+=i%N+.5;gz=Math.max(gz,0);gn++}
 let gz0=N;for(let i=0;i<N*N;i++)if(mask[i]===STAIRS)gz0=Math.min(gz0,(i/N)|0);if(!gn)G.grid.forEach((t,i)=>{if(t&&t.e.includes('entrance')){gx+=i%N+.5;gn++;gz0=((i/N)|0)+1}});
 const env=buildEnv(N,has,lim,gn?{x:gx/gn,z:gz0}:null);scene.add(env);const motes=makeMotes(N,lim);if(motes)scene.add(motes);
 scene.add(Parts.pts);Parts.clear();
 board={scene,N,mask,lim,frame,env,theme:th,grow:null,lights:L,tiles:new Map(),chunks:new Map(),cov:new Set(),sources:[],cursor:null,cursorKey:'',tokens:[],tokG:new T.Group(),hi:new T.Group(),route:new T.Group(),plots:new T.Group(),drops:[],fresh:true,lightT:0};
 scene.add(board.tokG,board.hi,board.route,board.plots);viewNs=N;shadowDirty=true;
}
/* the run moved to a bigger grid: rebuild the board, keep the camera on the same dungeon spot (old coords + offset), and let the floor slab / curb grow outward from the old footprint */
function growBoard(oldN,dx,dy){
 const keepX=oldN/2+panX+dx,keepZ=oldN/2+panZ+dy;
 newBoard();const N=board.N;
 panX=keepX-N/2;panZ=keepZ-N/2;panTX=panTZ=0;viewNs=oldN;
 if(N>oldN){const s0=oldN/N;board.grow={t:0,s0,px:dx/(1-s0),pz:dy/(1-s0)};applyGrow(0)}
}
function applyGrow(u){const g=board.grow,f=board.frame;if(!g)return;const e=u*u*(3-2*u),s=g.s0+(1-g.s0)*e;f.scale.set(s,1,s);f.position.set(g.px*(1-s),0,g.pz*(1-s));board.plots.visible=u>=1;if(u>=1){board.grow=null;f.scale.set(1,1,1);f.position.set(0,0,0)}}
function tileSig(i){const t=G.grid[i];if(!t)return'';const N=G.N,x=i%N,y=(i/N)|0;let m='';for(let d=0;d<4;d++){const nx=x+DIRS[d][0],ny=y+DIRS[d][1];m+=(nx>=0&&ny>=0&&nx<N&&ny<N&&G.grid[ny*N+nx])?1:0}return t.e.join(',')+'|'+t.s.join(',')+'|'+m}
/* a tile is baked once (stone, and separately its furniture, which a room plan can cover), then its chunk is merged from the baked pieces */
function bakeTile(i,sig){const N=board.N,x=i%N,y=(i/N)|0,B=newB(),nb=[0,1,2,3].map(d=>{const nx=x+DIRS[d][0],ny=y+DIRS[d][1];return nx>=0&&ny>=0&&nx<N&&ny<N&&!!G.grid[ny*N+nx]});
 const g=buildTile(B,G.grid[i],nb,(x*73856093^y*19349663)&0xfffff);g.position.set(x,0,y);g.updateMatrixWorld(true);
 const src=B.sources.map(s=>({p:s.root.localToWorld(new T.Vector3(s.x,s.y,s.z)),kind:s.kind,i:s.i,d:s.d,ph:s.ph,color:s.color,dir:s.root.userData.dir,decor:s.root.userData.dir===undefined}));
 const inv=new T.Matrix4().copy(g.matrixWorld).invert(),one=(root,skip)=>{const b=new Batch({wall:true});b.addTree(root,inv,skip);return b.finish()};
 return{sig,i,x,y,stone:one(g,new Set([g.decor])),decor:one(g.decor),src,new:true}}
const freeTile=t=>[...t.stone,...t.decor].forEach(m=>m.geometry.dispose());
function rebuildChunk(k){const old=board.chunks.get(k);if(old)for(const m of old.meshes){board.scene.remove(m);m.geometry.dispose()}
 const b=new Batch({wall:true}),mx=new T.Matrix4();let n=0;
 for(const t of board.tiles.values()){if(t.chunk!==k||t.drop)continue;n++;mx.makeTranslation(t.x,0,t.y);for(const m of t.stone)b.add(m,mx,0,undefined,t.i+':');if(!board.cov.has(t.i))for(const m of t.decor)b.add(m,mx,0)}
 if(!n){board.chunks.delete(k);return}const meshes=b.finish();meshes.forEach(m=>board.scene.add(m));board.chunks.set(k,{meshes});
 for(const q of openLeaves.values())if(chunkKey(q.cell)===k)leafRange(q.cell,q.d,true)}
function syncBoard(){
 const N=G.N,dirty=new Set(),added=[];syncStairs();
 for(let i=0;i<N*N;i++){const sig=tileSig(i),old=board.tiles.get(i);
  if(old&&old.sig===sig||!old&&!sig)continue;
  if(old){if(old.drop)endDrop(old,true);freeTile(old);board.tiles.delete(i);dirty.add(old.chunk)}
  if(sig){const t=bakeTile(i,sig);t.chunk=chunkKey(i);board.tiles.set(i,t);dirty.add(t.chunk);if(!old)added.push(t)}}
 if(!dirty.size)return;
 if(!board.fresh&&added.length&&added.length<=6&&!Look.reduced())added.forEach((t,k)=>startDrop(t,k*.05)); // a freshly placed piece falls into its slot
 board.fresh=false;for(const k of dirty)rebuildChunk(k);
 const empty=[];for(let i=0;i<N*N;i++)if(!board.mask[i]&&!G.grid[i])empty.push(i);clearG(board.plots);if(empty.length)board.plots.add(Look.cellsMesh(empty,N,TC().cap[1],.16,.022,2));
 collectLights();shadowDirty=true;
}
function startDrop(t,delay){const g=new T.Group();[...t.stone,...(board.cov.has(t.i)?[]:t.decor)].forEach(m=>g.add(new T.Mesh(m.geometry,m.material)));g.children.forEach(m=>{m.castShadow=m.material===WALL;m.receiveShadow=true;if(m.castShadow)m.customDepthMaterial=Look.WALLD;m.frustumCulled=false});g.position.set(t.x,1.5,t.y);g.visible=false;board.scene.add(g);t.drop={g,t:-delay};board.drops.push(t)}
function endDrop(t,quiet){board.scene.remove(t.drop.g);t.drop=null;board.drops=board.drops.filter(o=>o!==t);if(!quiet){rebuildChunk(t.chunk);VFX.land(t.x+.5,t.y+.5,TC().curb[2]);shake(.035);if(R3.onLand)R3.onLand()}}
function animDrops(dt){for(const t of board.drops.slice()){const d=t.drop;d.t+=dt;if(d.t<0)continue;d.g.visible=true;const u=Math.min(1,d.t/.26);d.g.position.y=1.5*(1-u*u);d.g.rotation.z=.05*(1-u);shadowDirty=true;if(u>=1)endDrop(t)}}
function collectLights(){board.sources=[];for(const t of board.tiles.values())for(const s of t.src)if(!s.decor||!board.cov.has(t.i))board.sources.push(s);assignLights(true)}
/* the few real point lights go to the fires and lamps nearest to where the camera looks; the rest keep their painted glow */
function assignLights(now){
 const b=board,cx=b.N/2+panX,cz=b.N/2+panZ,r=2+viewNs*.55/zoom,all=b.sources.concat(b.propSrc||[],b.stairSrc||[]);
 const score=s=>{const d=Math.hypot(s.p.x-cx,s.p.z-cz);return(s.i*(s.kind==='fire'?1.5:1))/(1+Math.pow(d/r,2)*2.2)*(s.vis&&!s.vis()?0:1)};
 const want=all.map(s=>[score(s),s]).filter(q=>q[0]>0).sort((p,q)=>q[0]-p[0]).slice(0,b.lights.pool.length).map(q=>q[1]),set=new Set(want),have=new Set();
 for(const l of b.lights.pool){const s=l.userData.s;if(s&&set.has(s)&&!have.has(s)){have.add(s);l.userData.out=false}else l.userData.out=true}
 const left=want.filter(s=>!have.has(s));
 for(const l of b.lights.pool)if(l.userData.out&&(now||l.userData.f<=.02||!l.userData.s)){const s=left.shift()||null;l.userData.s=s;l.userData.out=false;l.userData.f=now?1:0;if(!s){l.intensity=0;continue}l.position.copy(s.p);l.distance=s.d*1.15;l.color.setHex(s.color||0xff8a30)}
}

/* ---------- darkness: a Blind Hunter sucks the light out of its room ----------
   setDark([{key,x,z,cells,k}]) every frame: key = the room, x,z = the hunter, cells = the room's cells, k = how dark (0-1).
   Shadows stretch over the floor from the hunter to every light of the room (TENDRIL). The moment one touches its light, that light goes out and what is left of it streams back
   into the hunter, while the dark itself creeps outward. What the dark covers is kept in one small texture (Look.DK) that every board material reads, so torches, windows, glowing props and
   spells all go out alike. When the hunter leaves or falls, the lights come back. */
const DS=4,TSEG=26,REACH=3.6,CREEP=2.1;
let dkRooms=new Map(),dkBuf=null,dkW=0,dkBoard=null,tendG=null;
const TENDRIL=()=>new T.ShaderMaterial({uniforms:{t:Look.time,a:{value:new T.Vector2()},b:{value:new T.Vector3()},g:{value:0},op:{value:1},s:{value:Math.random()*20},w:{value:.16}},transparent:true,depthWrite:false,side:T.DoubleSide,
 vertexShader:`uniform vec2 a;uniform vec3 b;uniform float t,g,s,w;varying vec2 u;varying float vG;
  void main(){float k=position.x*g;u=vec2(position.x,position.y);vG=k;vec2 d=b.xz-a;float L=max(.001,length(d));vec2 n=vec2(-d.y,d.x)/L;
   float bend=sin(k*L*3.1-t*2.6+s)*.09+sin(k*L*6.7+t*3.7+s*2.)*.04;bend*=smoothstep(0.,.25,k)*smoothstep(1.02,.7,k)*min(1.,L);
   float wide=w*(1.1-.72*position.x)*(1.+.22*sin(k*L*9.-t*7.+s));vec2 p=a+d*k+n*(bend+position.y*wide);
   gl_Position=projectionMatrix*viewMatrix*vec4(p.x,.1+(b.y-.1)*smoothstep(.86,1.,k),p.y,1.);gl_Position.z-=.0008*gl_Position.w;}`,
 fragmentShader:`uniform float t,op,s;varying vec2 u;varying float vG;
  void main(){float e=abs(u.y),wisp=.5+.5*sin(vG*34.-t*9.+s+u.y*4.),edge=smoothstep(1.,.35+.3*wisp,e),tip=smoothstep(1.,.93,u.x)*smoothstep(0.,.05,u.x),al=edge*tip*op;if(al<.01)discard;
   float rim=smoothstep(.3,.75,e)*(.55+.45*wisp);gl_FragColor=vec4(vec3(.012,.006,.03)+vec3(.10,.05,.24)*rim,al*.93);}`});
let tendGeo=null;
function ribbon(){if(tendGeo)return tendGeo;const P=[];for(let i=0;i<TSEG;i++)for(const[a,v]of[[0,-1],[1,-1],[1,1],[0,-1],[1,1],[0,1]])P.push((i+a)/TSEG,v,0);tendGeo=new T.BufferGeometry();tendGeo.setAttribute('position',new T.Float32BufferAttribute(P,3));return tendGeo}
function dropDark(){for(const r of dkRooms.values())for(const q of r.tend){if(q.o.parent)q.o.parent.remove(q.o);q.o.material.dispose()}dkRooms.clear();Look.DK.k.value.y=0;dkBoard=null}
const darkAt=(x,z)=>{if(!dkRooms.size)return 0;const i=Math.floor((x+1)*DS),j=Math.floor((z+1)*DS);return i<0||j<0||i>=dkW||j>=dkW?0:dkBuf[j*dkW+i]/255};
function setDark(list){
 if(!board)return;if(dkBoard!==board||dkW!==(board.N+2)*DS){if(!list.length&&!dkRooms.size)return;dropDark();dkBoard=board;const w=(board.N+2)*DS;
  if(w!==dkW){dkW=w;dkBuf=new Uint8Array(w*w);Look.DK.map.value.dispose();const t=new T.DataTexture(dkBuf,w,w,T.LuminanceFormat);t.minFilter=t.magFilter=T.LinearFilter;Look.DK.map.value=t}else dkBuf.fill(0);Look.DK.map.value.needsUpdate=true;Look.DK.k.value.x=board.N+2}
 for(const r of dkRooms.values())r.on=false;
 for(const q of list){let r=dkRooms.get(q.key);
  if(!r){r={cells:q.cells,tex:[],rad:0,tend:[],k:q.k};for(const c of q.cells){const cx=c%board.N,cz=(c/board.N)|0;for(let j=0;j<DS;j++)for(let i=0;i<DS;i++)r.tex.push({i:((cz+1)*DS+j)*dkW+(cx+1)*DS+i,x:cx+(i+.5)/DS,z:cz+(j+.5)/DS,v:0})}dkRooms.set(q.key,r)}
  if(!r.live){r.rad=0;r.ox=q.x;r.oz=q.z;for(const o of r.tend){o.o.parent&&o.o.parent.remove(o.o);o.o.material.dispose()}r.tend=[];r.live=true; // it has just walked in: reach for every light
   const set=new Set(q.cells),N=board.N,ls=board.sources.concat(board.propSrc||[]).filter(s=>set.has(Math.floor(s.p.z)*N+Math.floor(s.p.x))).map(s=>({s,d:Math.hypot(s.p.x-q.x,s.p.z-q.z)})).sort((a,b)=>a.d-b.d).slice(0,10);
   // a fireplace sits inside its wall: the patches of wall right behind a light belong to the dark too
   const have=new Set(r.tex.map(e=>e.i));for(const l of ls){const p=l.s.p,i0=Math.floor((p.x+1)*DS),j0=Math.floor((p.z+1)*DS);for(let j=j0-2;j<=j0+2;j++)for(let i=i0-2;i<=i0+2;i++){const x=(i+.5)/DS-1,z=(j+.5)/DS-1,q2=j*dkW+i;if(i<0||j<0||i>=dkW||j>=dkW||have.has(q2)||Math.hypot(x-p.x,z-p.z)>.5)continue;have.add(q2);r.tex.push({i:q2,x,z,v:0})}}
   for(const l of ls){const m=TENDRIL(),o=new T.Mesh(ribbon(),m);o.frustumCulled=false;o.renderOrder=2;m.uniforms.b.value.copy(l.s.p);m.uniforms.w.value=.12+Math.random()*.08;board.scene.add(o);r.tend.push({o,s:l.s,d:Math.max(.5,l.d),g:0,out:false})}}
  r.on=true;r.k=q.k;r.x=q.x;r.z=q.z}}
function animDark(dt){
 if(!dkRooms.size)return;if(dkBoard!==board){dropDark();return}Look.DK.k.value.y=1;let any=false;
 for(const[key,r]of dkRooms){let max=0;if(!r.on)r.live=false;else r.rad+=CREEP*dt;
  for(const q of r.tend){const u=q.o.material.uniforms;u.a.value.set(r.x,r.z);
   if(r.on){q.g=Math.min(1,q.g+dt*REACH/q.d);u.g.value=q.g;u.op.value=Math.min(1,q.g*5)*(q.out?.72+.2*Math.sin(Look.time.value*2.4+u.s.value):1);
    if(q.g>=1&&!q.out){q.out=true;const p=q.s.p,c='#'+new T.Color(q.s.color||0xff9a40).getHexString(),dx=r.x-p.x,dz=r.z-p.z;
     for(let i=0;i<16;i++){const life=.45+Math.random()*.5;Parts.emit({x:p.x+(Math.random()-.5)*.12,y:p.y+(Math.random()-.5)*.14,z:p.z+(Math.random()-.5)*.12,vx:dx/life,vy:(.32-p.y)/life,vz:dz/life,life,size:.05+Math.random()*.06,color:i%4?c:'#ffffff',shape:i%2,delay:i*.022})}}}
   else u.op.value=Math.max(0,u.op.value-dt*2.5)}
  const up=1-Math.exp(-dt*6),down=dt*.9;let ch=false;
  for(const e of r.tex){let w=0;if(r.on){const d=Math.hypot(e.x-r.ox,e.z-r.oz);w=Math.max(0,Math.min(1,(r.rad-d)/.6));if(w<1)for(const q of r.tend)if(q.out){const f=1.25-Math.hypot(e.x-q.s.p.x,e.z-q.s.p.z)/.55;if(f>w)w=Math.min(1,f)}w*=r.k}
   const v=w>e.v?e.v+(w-e.v)*up:Math.max(w,e.v-down);if(v!==e.v){e.v=v;const b=Math.round(v*255);if(dkBuf[e.i]!==b){dkBuf[e.i]=b;ch=true}}if(e.v>max)max=e.v}
  if(ch)any=true;
  if(!r.on&&max<=.002){for(const q of r.tend){q.o.parent&&q.o.parent.remove(q.o);q.o.material.dispose()}dkRooms.delete(key)}}
 if(any)Look.DK.map.value.needsUpdate=true;if(!dkRooms.size)Look.DK.k.value.y=0}

/* hover cursor / ghost tile */
function clearG(g){while(g.children.length){const o=g.children[0];g.remove(o);if(o.geometry&&o.geometry.userData.own)o.geometry.dispose();if(o.material&&o.material.isShaderMaterial&&o.material!==GLOW&&o.material!==FLAME)o.material.dispose()}}
function clearCursor(){if(board.cursor){board.scene.remove(board.cursor);clearG(board.cursor);board.cursor=null}}
function setCursor(info){ // info: null | {ok, cells:[{x,y,e,s,bad:[d]}]} (one cell for a single tile, several for a composite piece)
 const key=info?info.ok+'|'+info.cells.map(c=>[c.x,c.y,c.bad.join(''),c.e.join(','),c.s.join(',')].join(':')).join('|'):'';
 if(key===board.cursorKey)return;board.cursorKey=key;clearCursor();if(!info)return;
 const N=G.N,g=new T.Group(),src=new T.Group(),mine=new Set(info.cells.map(c=>c.y*N+c.x)),c=info.ok?'#6fe39a':'#ff5a5a',bad=mat('#ff3b3b',{emissive:col('#ff3b3b'),emissiveIntensity:1.6});
 for(const k of info.cells){
  const nb=[0,1,2,3].map(d=>{const nx=k.x+DIRS[d][0],ny=k.y+DIRS[d][1];return nx>=0&&ny>=0&&nx<N&&ny<N&&(!!G.grid[ny*N+nx]||mine.has(ny*N+nx))});
  const tg=buildTile(newB(),{e:k.e,s:k.s},nb,(k.x*73856093^k.y*19349663)&0xfffff);tg.position.set(k.x,.02,k.y);src.add(tg);
  for(const d of k.bad){const h=d%2===0;src.add(mesh(UB,bad,h?.96:.08,.1,h?.08:.96,k.x+(d===1?1:d===3?0:.5),.3,k.y+(d===0?0:d===2?1:.5),false))}}
 src.updateMatrixWorld(true);const b=new Batch({wall:true,mat:HELDW});b.addTree(src,new T.Matrix4());b.finish().forEach(m=>{m.castShadow=false;m.frustumCulled=false;g.add(m)});
 g.add(Look.cellsMesh([...mine],N,c,.95,.1,0));board.cursor=g;board.scene.add(g);
}
function setHighlight(cells){clearG(board.hi);if(cells&&cells.length)board.hi.add(Look.cellsMesh(cells,G.N,'#ffc85a',.75,.095,0));shadowDirty=true}
function setRoute(spec){ // spec: {hero:[cells],hidden:[cells]} or null
 clearG(board.route);if(!spec)return;
 if(spec.hero.length)board.route.add(Look.cellsMesh(spec.hero,G.N,'#ff5a3a',.6,.1,1));if(spec.hidden.length)board.route.add(Look.cellsMesh(spec.hidden,G.N,'#9a6aff',.8,.1,1));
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
 vampire_crypt(P,g,L,S,rr,seed){ // a high seat on a dais, a red carpet, candelabra and a blood chalice. The coffin itself stands in another room
  box(g,STONE,1,.08,.6,0,.04,-S*.24);box(g,'#3a2030',.44,.3,.34,0,.23,-S*.24);box(g,'#8a1024',.34,.06,.3,0,.4,-S*.22);box(g,'#3a2030',.44,.8,.08,0,.6,-S*.24-.18);box(g,'#8a1024',.32,.44,.02,0,.68,-S*.24-.135);for(const x of[-.2,.2]){box(g,'#3a2030',.07,.2,.34,x,.46,-S*.24);cone(g,'#d9a441',.045,.16,x,1.07,-S*.24-.18)}lit(g,'#ff2040',.05,.07,.02,0,.95,-S*.24-.13,UO);box(g,'#6a0e1e',.42,.012,S*.6,0,.006,S*.14);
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
/* ---- lairs of the enemy types Murk, Beasts, Horde and Dragons ---- */
const oozePool=(P,g,rx,rz,x,z,dark,skin,rr,n)=>{const o=cyl(g,dark,1,.012,x,.008,z);o.scale.x=rx;o.scale.z=rz;const s=lit(g,skin,rx*.82,.006,rz*.82,x,.016,z,UC);for(let i=0;i<n;i++){const b=lit(g,skin,.035,.03,.035,x+(rr()-.5)*rx*1.2,.025,z+(rr()-.5)*rz*1.2,USph);P.anims.push({k:'bub',o:b,y0:.025,s:.05,sp:.3+rr()*.4,ph:rr()})}return s};
const rocks=(g,n,rx,rz,cols,s,rr,skip)=>{for(let i=0;i<n;i++){const a=i/n*6.28;if(skip&&skip(a))continue;const o=mesh(ROCKS[i%10],mat(cols[i%cols.length]),s*(1+rr()*.5),s*(.7+rr()*.5),s,Math.cos(a)*rx,s*.3,Math.sin(a)*rz);o.rotation.y=-a;g.add(o)}};
Object.assign(PROPB,{
 sewer_sump(P,g,L,S,rr,seed){ // a rusted pipe spilling into a scummy puddle, a loose grate
  oozePool(P,g,L*.36,S*.36,.1,.04,'#26301c','#6a8a3a',rr,6);const pp=cyl(g,'#6a4a3a',.14,.42,-L*.4,.16,-.1);pp.rotation.z=1.57;const rim=cyl(g,'#8a5a40',.17,.06,-L*.4+.2,.16,-.1);rim.rotation.z=1.57;const hole=cyl(g,'#0c0a10',.115,.02,-L*.4+.232,.16,-.1);hole.rotation.z=1.57;
  lit(g,'#7a9a40',.09,.012,.14,-L*.4+.3,.03,-.1);const gr=new T.Group();gr.position.set(L*.33,.03,-.26);gr.rotation.set(.12,.5,.06);g.add(gr);for(let i=0;i<4;i++){box(gr,IRON,.3,.02,.022,0,0,-.11+i*.073);box(gr,IRON,.022,.02,.26,-.13+i*.087,.004,0)}
  for(let i=0;i<5;i++)ball(g,'#5a7a30',.03+rr()*.03,(rr()-.5)*L*.8,.02,(rr()-.5)*S*.8,.02);floor(P,g,'#a0d050',1.3,0,0,.16,seed);
 },
 gloom_corner(P,g,L,S,rr,seed){ // snuffed candles and a broken lantern under a pool of black
  const d=cyl(g,'#050308',1,.045,0,.006,0);d.scale.x=L*.42;d.scale.z=S*.42;for(let i=0;i<9;i++){const a=i/9*6.28+rr();const o=cone(g,'#0a0712',.05+rr()*.03,.16+rr()*.18,Math.cos(a)*L*.38,.08,Math.sin(a)*S*.38);o.rotation.z=(rr()-.5)*.6}
  for(const[x,z]of[[-L*.36,-.28],[-L*.3,-.34],[L*.32,.3]]){cyl(g,'#b8ac98',.03,.1,x,.05,z);cyl(g,'#1a141c',.005,.03,x,.11,z)}
  const ln=new T.Group();ln.position.set(L*.3,.07,-.24);ln.rotation.z=1.35;g.add(ln);cyl(ln,IRON,.07,.02,0,-.08,0);cyl(ln,IRON,.07,.02,0,.08,0);for(let i=0;i<4;i++){const a=i*1.57;cyl(ln,IRON,.008,.16,Math.cos(a)*.06,0,Math.sin(a)*.06)}
 },
 dust_hollow(P,g,L,S,rr,seed){ // drifts of grit with bones swept into a spiral
  cyl(g,'#6a5c48',.86,.04,0,.004,0);for(let i=0;i<34;i++){const a=i*.42,r=.12+i*.021,o=box(g,i%4?'#a89878':'#e0d6c0',.12,.02,.035,Math.cos(a)*r,.03,Math.sin(a)*r,-a-1.5);o.rotation.z=(rr()-.5)*.2}
  for(const[x,z,s]of[[-.6,-.6,.22],[.62,.55,.18],[.6,-.62,.14]]){const o=mesh(ROCKS[(seed+1)%10],mat('#98886a'),s*1.6,s*.5,s*1.2,x,.02,z);g.add(o)}pSkull(g,-.52,.08,-.5,1,.6);pSkull(g,.6,.04,.5,.9,-2);pHeap(g,-.6,.55,.16,8,rr,2);
 },
 weeping_ceiling(P,g,L,S,rr,seed){ // a cracked stone beam on two posts, black ooze hanging from it, drops and a puddle below
  for(const x of[-L*.46,L*.46]){box(g,'#4a4258',.1,.94,.13,x,.47,0);box(g,'#5e5470',.17,.07,.2,x,.035,0);box(g,'#5e5470',.14,.05,.18,x,.94,0)}box(g,'#3e374c',L*1.02,.1,.18,0,1.01,0);
  for(let i=0;i<9;i++){const h=.08+rr()*.2,o=cone(g,i%3?'#10151c':'#26343a',.035+rr()*.02,h,(i-4)*L*.095,.96-h/2,(rr()-.5)*.1);o.rotation.x=Math.PI}
  oozePool(P,g,L*.34,S*.26,0,.04,'#0a0e14','#2c4048',rr,5);for(let i=0;i<4;i++)ball(g,'#1a242c',.025,(rr()-.5)*L*.7,.015,(rr()-.2)*S*.5,.012);
 },
 hunter_den(P,g,L,S,rr,seed){ // a ring of dead candles, claw marks and a heap of torches it has put out
  const d=cyl(g,'#08060c',1,.045,0,.005,0);d.scale.x=L*.42;d.scale.z=S*.42;
  for(let i=0;i<16;i++){const a=i/16*6.28,h=.06+rr()*.16;cyl(g,i%3?'#a89c90':'#8a8078',.03,h,Math.cos(a)*L*.41,h/2,Math.sin(a)*S*.4);cyl(g,'#120c14',.005,.03,Math.cos(a)*L*.41,h+.012,Math.sin(a)*S*.4)}
  for(let i=0;i<7;i++){const o=cyl(g,WOOD2,.018,.4,-L*.28+rr()*.2,.03+i*.018,-S*.24+rr()*.12);o.rotation.z=1.57;o.rotation.y=rr()*3;ball(g,'#17121a',.035,o.position.x+.18*Math.cos(o.rotation.y),o.position.y,o.position.z-.18*Math.sin(o.rotation.y))}
  for(let k=0;k<2;k++)for(let i=0;i<3;i++)box(g,'#cfc8c4',.34,.006,.014,L*.24+k*.06,.032,S*.12+i*.05-k*.34,.5+k*.5);pHeap(g,L*.32,-S*.26,.18,9,rr,2);
 },
 slime_well(P,g,L,S,rr,seed){ // a big stone well brimming over, buckets and bones caught in the overflow
  oozePool(P,g,1.25,1.2,0,0,'#0e2a2c','#2a7a72',rr,9);for(let i=0;i<14;i++){const a=i/14*6.28,b=box(g,i%2?'#5a5268':'#6a6078',.36,.2+.04*(i%3),.2,Math.cos(a)*.84,.11,Math.sin(a)*.84,-a+1.57);b.rotation.z=(rr()-.5)*.06}lit(g,'#1f5f58',.72,.02,.72,0,.2,0,UC);
  for(let i=0;i<5;i++){const a=i*1.3+.4;ball(g,'#2a7a72',.12,Math.cos(a)*.86,.16,Math.sin(a)*.86,.14);ball(g,'#2a7a72',.13,Math.cos(a)*1.04,.03,Math.sin(a)*1.04,.05)}
  const bk=cyl(g,WOOD,.11,.17,1.12,.1,.8);bk.rotation.z=1.2;const bh=cyl(g,IRON,.115,.02,1.17,.12,.8);bh.rotation.z=1.2;for(const x of[-1.28,1.28])cyl(g,'#3e374c',.07,.9,x,.45,-1.2);strand(g,'#7a6a50',-1.28,.86,-1.2,1.28,.86,-1.2,.03);strand(g,'#c8b890',.1,.86,-1.2,.1,.35,-1.0,.012);
  sword(g,-1,.9,.5);pSkull(g,.95,.02,-.85,1,.4);floor(P,g,'#5af0d8',2.6,0,0,.16,seed);
 },
 bear_cave(P,g,L,S,rr,seed){ // a hollow under leaning slabs, leaves, bones and claw-marked stone
  rocks(g,12,.84,.84,['#4a4650','#5a5560','#403a46'],.17,rr,a=>a>1&&a<2.2);for(const[x,z,h,r]of[[-.5,-.78,.75,.25],[.05,-.88,.9,-.05],[.55,-.76,.7,-.3]]){const o=mesh(ROCKS[(seed+(x*9|0)+9)%10],mat('#524d5a'),.34,h,.2,x,h*.38,z);o.rotation.z=r;g.add(o)}
  for(let i=0;i<34;i++){const o=box(g,['#8a5a2a','#a87434','#6a4a24','#7a7a34'][i%4],.07,.008,.045,(rr()-.5)*1.1,.01+rr()*.02,(rr()-.4)*1,rr()*3);o.rotation.z=(rr()-.5)*.5}
  for(let i=0;i<3;i++)box(g,'#cfc8c4',.02,.24,.012,.0+i*.05,.5,-.75).rotation.z=.3;pHeap(g,.5,.42,.13,7,rr,1);box(g,'#c8583a',.16,.05,.07,-.5,.04,.45,.6);
 },
 basilisk_burrow(P,g,L,S,rr,seed){ // a hole in a mound, victims turned to stone, cracked eggs
  statue(g,-L*.34,S*.12,.7,1);statue(g,L*.36,-S*.2,-.6,0);const m=mesh(ROCKS[seed%10],mat('#5a5444'),.95,.5,.6,0,.1,-S*.3);g.add(m);ball(g,'#0c0a0c',.24,.02,.14,-S*.09,.18);
  for(const[x,z,r]of[[-.1,.5,.3],[.45,.42,1.2],[-.55,-.35,2]]){const o=box(g,'#8a8498',.08,.07,.26,x,.04,z,r);o.rotation.z=.4;ball(g,'#8a8498',.045,x+.12*Math.sin(r),.045,z+.12*Math.cos(r))}
  for(const[x,z]of[[.7,.3],[.82,.2],[.76,.42]])ball(g,'#d8dca0',.065,x,.07,z,.085);cyl(g,'#8a7a50',.16,.03,.76,.015,.31);floor(P,g,'#e8ff5a',1.6,0,.1,.14,seed);
 },
 chimera_crag(P,g,L,S,rr,seed){ // a stepped, scorched rock with embers in its cracks
  for(const[x,z,s,h]of[[-.75,-.85,.65,.55],[.0,-1.05,.7,.8],[.8,-.8,.6,.45],[1.12,.1,.35,.25],[-1.15,.05,.32,.22]]){const o=mesh(ROCKS[(seed+(x*7|0)+14)%10],mat(h>.5?'#3e3238':'#4a3c40'),s,h,s*.8,x,h*.35,z);o.rotation.y=rr()*3;g.add(o)}
  for(let i=0;i<14;i++)lit(g,i%2?'#ff7a2a':'#ffb040',.09+rr()*.12,.006,.018,(rr()-.5)*2,.012,(rr()-.35)*1.7).rotation.y=rr()*3;
  for(let i=0;i<8;i++){const o=cyl(g,'#1a1214',.09+rr()*.1,.008,(rr()-.5)*2.1,.005,(rr()-.3)*1.8);o.scale.z*=.6}pHeap(g,.75,.75,.25,12,rr,2);pSkull(g,-.7,.02,.7,1.2,.5);statue(g,-1.15,.85,.6,1);floor(P,g,'#ff7a2a',2.6,0,0,.22,seed);
 },
 hydra_pool(P,g,L,S,rr,seed){ // a black lake among toppled pillars and reeds
  oozePool(P,g,1.28,1.2,0,0,'#0a1a22','#1c4a58',rr,8);rocks(g,16,1.3,1.24,['#36424a','#2c363e'],.15,rr,a=>a>1.2&&a<1.9);
  for(const[x,z,h]of[[-1.2,-1.15,.95],[1.2,-1.15,.6]]){cyl(g,'#6a6678',.13,h,x,h/2,z);box(g,'#7a7488',.34,.07,.34,x,.035,z);for(let i=0;i<3;i++)cyl(g,'#5c586a',.137,.02,x,.15+i*.2,z)}box(g,'#7a7488',.34,.08,.34,-1.2,.98,-1.15);
  const f=cyl(g,'#6a6678',.13,.8,.95,.12,.95);f.rotation.z=1.45;f.rotation.y=.6;for(let i=0;i<12;i++){const s=i%2?1:-1,x=s*(1.05+rr()*.3),z=.2+rr()*.8;strand(g,'#4a7a4a',x,0,z,x+(rr()-.5)*.14,.3+rr()*.25,z,.014)}
  pSkull(g,-.95,.04,1.05,1.3,.3);sword(g,-.6,1.1,.6);pCoins(g,.5,1.1,.2,8,rr);floor(P,g,'#3ac0d8',3,0,0,.26,seed);
 },
 snapjaw_kennel(P,g,L,S,rr,seed){ // a stake with chains, gnawed planks and a bone bowl
  cyl(g,WOOD2,.06,.42,0,.21,-.22);cyl(g,IRON,.075,.05,0,.33,-.22);for(const s of[1,-1])for(let i=0;i<7;i++){const u=i/6,o=box(g,'#7a7880',i%2?.075:.03,.02,i%2?.03:.075,s*(.05+u*L*.32),.3*Math.pow(1-u,2)+.012,-.22+u*.3,s*.6);o.castShadow=false}
  for(const x of[-L*.42,L*.42]){for(let i=0;i<3;i++){const o=box(g,i%2?WOOD:WOOD2,.05,.3+rr()*.12,.13,x,.17,-.3+i*.17);o.rotation.x=(rr()-.5)*.15}box(g,WOOD,.03,.05,.55,x*1.03,.2,-.13)}
  cyl(g,'#5a4a48',.13,.06,L*.18,.03,.3);cyl(g,'#8a2a24',.11,.01,L*.18,.06,.3);pHeap(g,-L*.22,.32,.1,6,rr,1);for(let i=0;i<8;i++)box(g,'#a89058',.13,.01,.02,(rr()-.5)*L*.7,.008,(rr()-.5)*.7,rr()*3);
 },
 sniper_perch(P,g,L,S,rr,seed){ // stacked crates with a plank platform, an arrow-riddled target
  for(const[x,y,z,s,r]of[[-.55,0,-.55,.42,.1],[-.1,0,-.62,.38,-.15],[-.5,.42,-.56,.34,.35],[.62,0,.55,.3,.5]]){box(g,WOOD,s,s,s,x,y+s/2,z,r);for(const k of[-1,1]){const b=box(g,WOOD2,s*1.03,s*.12,s*1.03,x,y+s/2+k*s*.42,z,r)}}box(g,WOOD,.75,.04,.3,-.3,.79,-.56,.12);
  const t=new T.Group();t.position.set(.55,.42,-.6);t.rotation.y=-.4;g.add(t);for(const[r,c,z]of[[.26,'#e8dcc8',0],[.19,'#c8402e',.012],[.12,'#e8dcc8',.024],[.055,'#c8402e',.036]]){const o=cyl(t,c,r,.03,0,0,z);o.rotation.x=1.57}for(const s of[1,-1]){const o=cyl(t,WOOD2,.02,.5,s*.12,-.2,-.06);o.rotation.x=.25}for(const[x,y]of[[.02,.03],[-.09,.1],[.13,-.07]]){const o=cyl(t,'#8a6a3a',.007,.2,x,y,.12);o.rotation.x=1.5;box(t,'#f4f0e8',.03,.03,.04,x,y,.21)}
  const q=cyl(g,'#5a3a24',.08,.26,-.7,.13,.2);for(let i=0;i<5;i++){cyl(g,'#8a6a3a',.006,.22,-.7+(rr()-.5)*.08,.3,.2+(rr()-.5)*.08);box(g,i%2?'#c8402e':'#f4f0e8',.02,.05,.006,-.7+(rr()-.5)*.08,.4,.2+(rr()-.5)*.08)}pCoins(g,.1,.4,.16,7,rr);
 },
 shaman_hut(P,g,L,S,rr,seed){ // a bubbling pot over embers beside a pole hung with skulls and feathers
  for(let i=0;i<3;i++){const a=i*2.09+.5;strand(g,WOOD2,-L*.2+Math.cos(a)*.22,0,Math.sin(a)*.2,-L*.2,.56,0,.022)}ball(g,'#2a2630',.17,-L*.2,.2,0,.15);cyl(g,'#3a3440',.18,.03,-L*.2,.29,0);const br=lit(g,'#b04aff',.145,.012,.145,-L*.2,.305,0,UC);for(let i=0;i<5;i++){const o=lit(g,'#d89aff',.03,.03,.03,-L*.2+(rr()-.5)*.16,.31,(rr()-.5)*.16,USph);P.anims.push({k:'bub',o,y0:.31,s:.04,sp:.5+rr()*.4,ph:rr()})}
  for(let i=0;i<5;i++){lit(g,'#ff7a2a',.05,.02,.05,-L*.2+(rr()-.5)*.24,.02,(rr()-.5)*.24)}cyl(g,WOOD,.025,.95,L*.3,.47,-.2);box(g,WOOD,.42,.03,.03,L*.3,.76,-.2);pSkull(g,L*.3,.93,-.2,1.1,.3);for(const[x,c]of[[-.17,'#d0402e'],[-.06,'#f0e8d8'],[.07,'#3ab0a0'],[.18,'#d0402e']]){strand(g,'#c8b890',L*.3+x,.75,-.2,L*.3+x,.6,-.2,.006);box(g,c,.04,.13,.008,L*.3+x,.53,-.2)}
  pSkull(g,L*.36,0,.24,.8,-.4);pCandle(P,g,L*.18,0,.3,.1,.022,seed,'#e0d2b4',.4);floor(P,g,'#c86aff',1.6,-L*.2,0,.24,seed);
 },
 crawler_yard(P,g,L,S,rr,seed){ // a goblin scrapyard: spare wheels, plate heaps, a ramp and a tool bench
  cyl(g,'#2e2824',1.2,.04,0,.004,0);const wh=(x,y,z,r,rx,ry)=>{const w=new T.Group();w.position.set(x,y,z);w.rotation.set(rx,ry,0);g.add(w);cyl(w,WOOD2,r,.05,0,0,0);cyl(w,IRON,r*1.06,.025,0,0,0);cyl(w,'#9a5a34',r*.3,.08,0,0,0);for(let i=0;i<3;i++)box(w,WOOD,r*1.8,.065,.035,0,0,0,i*1.047)};
  wh(-1.15,.24,-1.12,.24,1.25,.3);wh(-.72,.05,-1.15,.2,0,0);wh(-.72,.11,-1.13,.17,.05,.5);for(let i=0;i<16;i++){const o=box(g,['#6a6872','#9a5a34','#7a5230','#55525e'][i%4],.12+rr()*.25,.025,.1+rr()*.16,.85+(rr()-.5)*.6,.03+i*.014,-1.05+(rr()-.5)*.4,rr()*3);o.rotation.z=(rr()-.5)*.7}
  const rp=box(g,WOOD,.55,.03,.7,1.15,.1,.55);rp.rotation.x=-.28;for(let i=0;i<4;i++)box(g,WOOD2,.5,.03,.03,1.15,.05+i*.045,.32+i*.15);box(g,WOOD,.62,.05,.28,-1.1,.32,.8,1.4);for(const z of[.55,1.05])box(g,WOOD2,.05,.3,.2,-1.1,.15,z);const hm=cyl(g,WOOD2,.014,.22,-1.08,.37,.75);hm.rotation.x=1.5;box(g,IRON,.06,.06,.11,-1.08,.38,.64);
  cyl(g,'#8a5a34',.14,.32,-.1,.16,-1.2);lit(g,'#ff8a2a',.11,.02,.11,-.1,.325,-1.2,UC);for(let i=0;i<4;i++){const o=cyl(g,'#17121a',.1+rr()*.1,.006,(rr()-.5)*1.5,.026,(rr()-.3)*1.4);o.scale.z*=.7}floor(P,g,'#ff9a3a',2.2,-.1,-.9,.26,seed);
 },
 kobold_den(P,g,L,S,rr,seed){ // a clay dragon idol on a box, candles, a few proud coins and straw beds
  box(g,WOOD,.34,.16,.24,0,.08,-.26);const d=new T.Group();d.position.set(0,.16,-.26);g.add(d);const c='#c8582e';ball(d,c,.08,0,.07,0,.07);const nk=box(d,c,.05,.16,.05,0,.16,.05);nk.rotation.x=.4;box(d,c,.06,.05,.12,0,.24,.11);for(const s of[1,-1]){const w=box(d,'#8a3420',.16,.012,.11,s*.13,.14,-.02);w.rotation.z=s*.55;cone(d,'#efe0c0',.012,.06,s*.022,.29,.06);lit(d,'#ffe04a',.012,.012,.01,s*.031,.25,.13)}
  for(const x of[-.25,.25])pCandle(P,g,x,0,-.24,.1,.02,seed+x*9,'#e0d2b4',.45);pCoins(g,0,.02,.16,9,rr);pGem(g,.12,.03,0,.03,GEMC[seed%3]);for(const x of[-L*.33,L*.33]){for(let i=0;i<14;i++)box(g,i%2?'#c8a850':'#a88838',.2,.014,.02,x+(rr()-.5)*.16,.012+rr()*.03,.12+(rr()-.5)*.36,rr()*3);box(g,['#4a5a7a','#7a4a3a'][x>0?1:0],.2,.03,.16,x,.045,.18,rr())}
 }});
Object.assign(PROP_LABEL_Y,{sewer_sump:.6,gloom_corner:.6,dust_hollow:.75,weeping_ceiling:1.15,hunter_den:1.05,slime_well:1.1,bear_cave:.95,basilisk_burrow:.85,chimera_crag:1.05,hydra_pool:1.2,snapjaw_kennel:.65,sniper_perch:1.05,shaman_hut:1.1,crawler_yard:1.15,kobold_den:.7});
/* ---- Draconic and Undead (enemies.js): lairs, the Vampire's coffin and the Lich's phylactery ---- */
const straw=(g,x,z,r,n,rr)=>{for(let i=0;i<n;i++){const a=i/n*6.28,o=box(g,i%2?'#c8a850':'#a88838',.24,.03,.03,x+Math.cos(a)*r*(.75+rr()*.3),.02+rr()*.05,z+Math.sin(a)*r*(.75+rr()*.3),-a+1.2+rr()*.7);o.rotation.z=(rr()-.5)*.3}};
const dragonIdol=(g,x,y,z,s,c,eye)=>{const d=new T.Group();d.position.set(x,y,z);d.scale.setScalar(s);g.add(d);ball(d,c,.09,0,.09,0,.1);const nk=box(d,c,.05,.2,.05,0,.22,.04);nk.rotation.x=.35;box(d,c,.07,.055,.14,0,.33,.11);for(const q of[1,-1]){const w=box(d,c,.2,.014,.13,q*.16,.2,-.03);w.rotation.z=q*.6;cone(d,'#eef0f4',.013,.08,q*.026,.39,.05);lit(d,eye,.014,.014,.01,q*.036,.34,.14)}return d};
const grave=(g,x,z,ry,rr,open)=>{const k=new T.Group();k.position.set(x,0,z);k.rotation.y=ry;g.add(k);if(open){box(k,'#0c0810',.26,.012,.5,0,.006,0);for(let i=0;i<9;i++)ball(k,i%2?'#4a3828':'#5a4634',.06+rr()*.05,.24+rr()*.1,.02,(i-4)*.075,.05)}else{const m=mesh(UHemi,mat('#4a3828'),.15,.07,.27,0,0,0);k.add(m)}
 box(k,'#6a627a',.2,.26,.05,0,.13,-.33);const t=cyl(k,'#6a627a',.1,.05,0,.26,-.33);t.rotation.x=1.571;box(k,'#4a4458',.1,.02,.012,0,.2,-.302);box(k,'#4a4458',.02,.09,.012,0,.19,-.302);return k};
/* what each dragon's hoard is made of and what burns around it: [glow, rock, dark rock, gem] */
const wyrm=(c,rock,dark,gem,dress)=>function(P,g,L,S,rr,seed){const q=L/4,gm=goldM();
 for(let i=0;i<18;i++){const a=i/18*6.28,o=mesh(ROCKS[i%10],mat(i%2?rock:dark),.42,.2+rr()*.24,.32,Math.cos(a)*1.35*q,.12,Math.sin(a)*1.35*q);o.rotation.y=-a;g.add(o)}
 cyl(g,dark,1.2*q,.03,0,.015,0);g.add(mesh(UHemi,gm,.62*q,.2,.5*q,0,.02,0));pCoins(g,0,0,1.05*q,46,rr,(x,z)=>{const u=x/(.62*q),v=z/(.5*q),k=1-u*u-v*v;return.03+(k>0?.2*Math.sqrt(k):0)});
 for(let i=0;i<8;i++){const a=rr()*6.28,d=.2+rr()*.7;pGem(g,Math.cos(a)*d*q,.06,Math.sin(a)*d*q,.05+rr()*.02,gem)}pSkull(g,.75*q,.03,.6*q,1.1,-.8);pSkull(g,-.8*q,.03,.35*q,1,.9);
 dress(P,g,q,rr,seed);aura(P,g,c,2.6,0,.75,0,seed);floor(P,g,c,3.6*q,0,0,.3,seed)};
const chapel=(P,g,x,z,s,seed)=>{box(g,'#5a6478',.5*s,.16,.3*s,x,.08,z);box(g,'#8a94aa',.56*s,.04,.34*s,x,.18,z)};
Object.assign(PROPB,{
 devotee_cloister(P,g,L,S,rr,seed){ // prayer mats before a little clay dragon, an empty silver cup out of reach
  box(g,WOOD,.3,.2,.22,L*.34,.1,0);dragonIdol(g,L*.34,.2,0,.75,'#a85a3a','#ffb040').rotation.y=-1.571;
  for(const x of[-L*.32,-L*.08])for(const z of[-S*.22,S*.22]){box(g,z>0?'#6a5a48':'#5a4a5a',.24,.02,.2,x,.01,z);ball(g,'#8a7a68',.05,x-.05,.035,z,.03)}
  for(const z of[-.3,.3])pCandle(P,g,L*.32,0,z*S,.14,.024,seed+z*9,'#f0e4c8',.5);cyl(g,'#c8d4e6',.03,.05,L*.42,.44,S*.2);box(g,WOOD2,.1,.4,.1,L*.42,.2,S*.2);floor(P,g,'#ffb060',1.5,L*.2,0,.22,seed)},
 speaking_chamber(P,g,L,S,rr,seed){ // a basin of silver blood under a dragon's jaw, script burned into the floor
  cyl(g,'#3a4256',.72,.02,0,.01,0);for(let i=0;i<10;i++){const a=i*.628;lit(g,'#a8c8f0',.09,.006,.03,Math.cos(a)*.62,.024,Math.sin(a)*.62).rotation.y=-a}
  cyl(g,'#6a7488',.1,.26,0,.13,0);cyl(g,'#8a94aa',.26,.08,0,.3,0);lit(g,'#e6f2ff',.22,.012,.22,0,.345,0,UC);for(let i=0;i<4;i++){const o=lit(g,'#ffffff',.03,.02,.03,(rr()-.5)*.24,.355,(rr()-.5)*.24,USph);P.anims.push({k:'bub',o,y0:.355,s:.03,sp:.5+rr()*.4,ph:rr()})}
  dragonIdol(g,0,.02,-S*.36,1.35,'#8a94aa','#eaf6ff');for(const x of[-L*.36,L*.36]){cyl(g,'#5a6478',.05,.5,x,.25,-S*.3);pCandle(P,g,x,.5,-S*.3,.1,.022,seed+x*5,'#eef0f4',.5);box(g,'#3a4256',.2,.08,.2,x,.04,S*.3);box(g,'#d8c8a0',.14,.02,.1,x,.09,S*.3,.4)}
  aura(P,g,'#bcd8ff',1.3,0,.55,0,seed);floor(P,g,'#bcd8ff',2,0,0,.28,seed)},
 scale_barracks(P,g,L,S,rr,seed){ // cots, an armour stand of silver scales, shields on a rack
  for(const z of[-.3,.3])bed(g,-L*.22,0,z*S,'#4a5670');cyl(g,WOOD2,.025,.5,L*.2,.25,-S*.26);box(g,'#b8c2d2',.24,.24,.14,L*.2,.42,-S*.26);for(let r=0;r<3;r++)for(let i=0;i<4;i++)cone(g,r%2?'#6a7488':'#dfe6f2',.03,.06,L*.2+(i-1.5)*.055,.48-r*.06,-S*.26+.075).rotation.x=Math.PI;ball(g,'#b8c2d2',.08,L*.2,.63,-S*.26);for(const s of[1,-1]){const h=cone(g,'#eef0f4',.02,.14,L*.2+s*.09,.7,-S*.27);h.rotation.z=-s*.6}
  box(g,WOOD,.5,.05,.08,L*.26,.42,S*.3);for(const x of[.04,.46])box(g,WOOD2,.05,.42,.05,L*.26-.25+x,.21,S*.3);for(const x of[-.13,.13])shield(g,L*.26+x,.28,S*.3+.05,'#8a94aa');for(const x of[-.02,.06]){cyl(g,WOOD,.012,.75,L*.44+x,.37,0);cone(g,'#dfe6f2',.03,.12,L*.44+x,.8,0)}
  pBrazier(P,g,L*.02,0,.62,seed)},
 egg_clutch(P,g,L,S,rr,seed){ // a nest of straw and silver thread; the egg itself stands in it (actors.js)
  cyl(g,'#3a3040',.72,.02,0,.01,0);straw(g,0,0,.46,26,rr);straw(g,0,0,.34,18,rr);for(let i=0;i<7;i++){const a=i*.9+.4,o=mesh(ROCKS[i%10],mat(i%2?'#54606e':'#3e4654'),.2,.14+rr()*.12,.16,Math.cos(a)*.76,.07,Math.sin(a)*.76);g.add(o)}
  for(let i=0;i<6;i++){const a=i*1.05;lit(g,'#d8e8ff',.12,.008,.012,Math.cos(a)*.55,.06,Math.sin(a)*.55).rotation.y=-a+1.4}for(const x of[-L*.36,L*.36])pCandle(P,g,x,0,S*.34,.12,.024,seed+x*5,'#eef0f4',.5);dragonIdol(g,-L*.34,0,-S*.34,.8,'#7a8498','#eaf6ff').rotation.y=.7;
  aura(P,g,'#cfe4ff',1.3,0,.35,0,seed);floor(P,g,'#cfe4ff',2,0,0,.3,seed)},
 drake_roost(P,g,L,S,rr,seed){ // the same nest after the hatching: shards of silver shell, gnawed bones
  cyl(g,'#2a2028',.74,.02,0,.01,0);straw(g,0,0,.56,22,rr);for(let i=0;i<9;i++){const a=i*.7,o=mesh(ROCKS[i%10],mat(i%2?'#54606e':'#3e4654'),.2,.16+rr()*.14,.16,Math.cos(a)*.8,.08,Math.sin(a)*.8);g.add(o)}
  for(let i=0;i<7;i++){const a=rr()*6.28,d=.3+rr()*.3,o=mesh(UHemi,mat('#c4ccdc',{metalness:.45,roughness:.35}),.07+rr()*.04,.06,.07,Math.cos(a)*d,.05,Math.sin(a)*d);o.rotation.set(rr()*2.4,rr()*6,rr());g.add(o)}
  for(let i=0;i<5;i++)pBone(g,(rr()-.5)*.9,.03,(rr()-.5)*.9,.16+rr()*.08,0,rr()*3,0);pSkull(g,L*.3,0,S*.28,1,-.7);pCoins(g,-L*.26,S*.26,.16,8,rr);aura(P,g,'#cfe4ff',1.2,0,.45,0,seed);floor(P,g,'#cfe4ff',2,0,0,.24,seed)},
 storm_dragon:wyrm('#5ab0ff','#3a4a6a','#1e2840','#7ac8ff',(P,g,q,rr,seed)=>{for(const[x,z]of[[-1,-1],[1,-1],[1,1],[-1,1]]){cyl(g,'#6a7488',.05,.9,x*1.2*q,.45,z*1.2*q);ball(g,'#c8803a',.09,x*1.2*q,.95,z*1.2*q);cyl(g,'#c8803a',.1,.03,x*1.2*q,.6,z*1.2*q);cyl(g,'#c8803a',.1,.03,x*1.2*q,.45,z*1.2*q);aura(P,g,'#7ac8ff',.7,x*1.2*q,1,z*1.2*q,seed+x*3+z)}}),
 frost_dragon:wyrm('#a8e8ff','#a8c8dc','#5a7a94','#d8f8ff',(P,g,q,rr,seed)=>{for(let i=0;i<14;i++){const a=i*.45,h=.3+rr()*.6,o=mesh(UCone,mat('#c8ecff',{emissive:col('#3a90c0'),emissiveIntensity:.35,roughness:.2}),.08+rr()*.05,h,.08,Math.cos(a)*1.3*q,h/2,Math.sin(a)*1.3*q);o.rotation.set((rr()-.5)*.5,0,-Math.cos(a)*.35);g.add(o)}}),
 shadow_dragon:wyrm('#8a4aff','#2a2040','#120c1e','#a060ff',(P,g,q,rr,seed)=>{for(let i=0;i<8;i++){const a=i*.785,o=cone(g,'#0e0a18',.09,1+rr()*.3,Math.cos(a)*1.3*q,.5,Math.sin(a)*1.3*q);o.rotation.set(-Math.sin(a)*-.45,0,Math.cos(a)*.45);if(i%2)lit(g,'#a060ff',.02,.05,.02,Math.cos(a)*1.1*q,.95,Math.sin(a)*1.1*q,UO)}}),
 venom_dragon:wyrm('#8aff3a','#4a5a34','#263018','#a8ff4a',(P,g,q,rr,seed)=>{for(const[x,z,r]of[[-.95,.8,.3],[1,-.7,.36],[.9,.95,.22]]){lit(g,'#6ae02a',r*q,.01,r*q,x*q,.035,z*q,UC);for(let i=0;i<3;i++){const o=lit(g,'#c8ff7a',.05,.04,.05,x*q+(rr()-.5)*r,.05,z*q+(rr()-.5)*r,USph);P.anims.push({k:'bub',o,y0:.05,s:.06,sp:.4+rr()*.4,ph:rr()})}}for(let i=0;i<6;i++){const a=i*1.05+.3;cyl(g,'#c8b898',.035,.24,Math.cos(a)*1.3*q,.2,Math.sin(a)*1.3*q);const m=mesh(UHemi,mat('#7a3a8a'),.13,.1,.13,Math.cos(a)*1.3*q,.3,Math.sin(a)*1.3*q);g.add(m)}}),
 wisp_hollow(P,g,L,S,rr,seed){ // a cracked, half-drowned hollow with cold lanterns
  cyl(g,'#1a2a30',.4,.012,0,.006,0).scale.x=L*.42;for(const x of[-L*.36,L*.36]){cyl(g,'#4a4458',.025,.5,x,.25,-S*.24);box(g,'#4a4458',.16,.02,.02,x+(x>0?-.07:.07),.5,-S*.24);const lx=x+(x>0?-.14:.14);box(g,'#2a2436',.08,.1,.08,lx,.42,-S*.24);lit(g,'#7affd8',.045,.06,.045,lx,.42,-S*.24);aura(P,g,'#5affd0',.7,lx,.42,-S*.24,seed+x*7)}
  for(let i=0;i<9;i++)cone(g,i%2?'#3a5a4a':'#2a4438',.018,.2+rr()*.16,(rr()-.5)*L*.8,.1,S*(.1+rr()*.3)).rotation.z=(rr()-.5)*.5;pSkull(g,-L*.08,0,S*.2,.9,.5);floor(P,g,'#5affd0',1.7,0,0,.3,seed)},
 banshee_vault(P,g,L,S,rr,seed){ // a cracked vault, a veiled mirror, wilted flowers
  sarcophagus(g,-L*.2,-S*.22,0);const m=new T.Group();m.position.set(L*.28,0,-S*.3);m.rotation.y=-.35;g.add(m);box(m,'#5a5470',.36,.7,.05,0,.4,0);lit(m,'#a8ffe8',.28,.58,.01,0,.41,.03);box(m,'#2a2436',.02,.56,.012,.02,.41,.036).rotation.z=.5;box(m,'#d8e4dc',.2,.4,.02,-.12,.6,.04).rotation.z=.12;
  for(const x of[-L*.34,L*.3]){cyl(g,'#6a627a',.05,.12,x,.06,S*.28);for(let i=0;i<4;i++){strand(g,'#4a5a44',x,.1,S*.28,x+(rr()-.5)*.22,.26+rr()*.1,S*.28+(rr()-.5)*.16,.012);ball(g,'#8a6a8a',.026,x+(rr()-.5)*.2,.3,S*.28+(rr()-.5)*.14)}}
  for(let i=0;i<5;i++)box(g,'#0c0a14',.3+rr()*.3,.006,.015,(rr()-.5)*L*.7,.004,(rr()-.3)*S*.6,rr()*3);floor(P,g,'#8affe0',2,0,0,.28,seed);aura(P,g,'#8affe0',1.1,L*.24,.5,-S*.2,seed)},
 ghoul_larder(P,g,L,S,rr,seed){ // hooks, a butcher's block and what is left of dinner
  cyl(g,'#2e1616',.7,.012,0,.006,0);for(const x of[-L*.38,L*.38])box(g,WOOD2,.06,.95,.06,x,.47,-S*.32);box(g,WOOD2,L*.84,.06,.06,0,.95,-S*.32);for(const x of[-.35,0,.35]){strand(g,'#8a8894',x,.93,-S*.32,x,.68,-S*.32,.01);const o=ball(g,x?'#8a4a40':'#a05a4a',.09,x,.55,-S*.32,.16);o.scale.z=.06;box(g,'#efe0c8',.02,.12,.02,x,.36,-S*.32)}
  cyl(g,WOOD,.2,.22,L*.24,.11,S*.16);box(g,'#c8ccd8',.16,.1,.012,L*.24,.28,S*.16,.5);box(g,WOOD2,.09,.025,.025,L*.24+.11,.31,S*.13,.5);pHeap(g,-L*.24,S*.18,.26,14,rr,3);for(let i=0;i<4;i++)cyl(g,'#4a1418',.06+rr()*.07,.004,(rr()-.5)*L*.7,.014,(rr()-.3)*S*.6);floor(P,g,'#c04a3a',1.8,0,0,.22,seed)},
 open_graves(P,g,L,S,rr,seed){ // two graves dug up, one still waiting, a lantern and a spade
  grave(g,-L*.3,.05,0,rr,true);grave(g,0,.05,.05,rr,true);grave(g,L*.3,.05,-.06,rr,false);cyl(g,WOOD2,.016,.6,L*.14,.3,S*.32).rotation.z=.2;box(g,'#7a7880',.11,.14,.014,L*.14+.06,.06,S*.32);
  pSkull(g,-L*.14,0,S*.32,1,.3);for(let i=0;i<6;i++)pBone(g,-L*.3+(rr()-.5)*.6,.03,S*.34+(rr()-.5)*.14,.15,0,rr()*3,0);cyl(g,'#3a3a4a',.03,.55,-L*.44,.27,-S*.36);lit(g,'#7dff9a',.05,.08,.05,-L*.44,.58,-S*.36);aura(P,g,'#7dff9a',1,-L*.44,.58,-S*.36,seed);floor(P,g,'#5aff8a',2.4,0,0,.24,seed)},
 lich_sanctum(P,g,L,S,rr,seed){ // a ritual circle, a lectern with a chained book, black candles on skulls
  cyl(g,'#1a1026',1.15,.016,0,.008,0);const ring=mesh(URune,emis('#8a4aff',1.4),1.05,1.05,1,0,.02,0,false);ring.rotation.x=-1.571;g.add(ring);for(let i=0;i<5;i++){const a=i*1.2566-1.571,b=a+2.513;strand(g,'#6a3ac0',Math.cos(a)*1.02,.02,Math.sin(a)*1.02,Math.cos(b)*1.02,.02,Math.sin(b)*1.02,.014);pSkull(g,Math.cos(a)*1.05,.01,Math.sin(a)*1.05,.9,-a+1.571);pCandle(P,g,Math.cos(a)*1.05,.13,Math.sin(a)*1.05,.08,.02,seed+i,'#2a2036',.45)}
  box(g,'#3a2a50',.4,.1,.3,0,.05,-S*.36);box(g,'#4a3a60',.1,.42,.1,0,.3,-S*.36);const bk=new T.Group();bk.position.set(0,.55,-S*.35);bk.rotation.x=.4;g.add(bk);box(bk,'#2a1438',.42,.04,.28,0,0,0);for(const s of[1,-1])box(bk,'#e8dcc0',.18,.03,.24,s*.095,.03,0).rotation.z=s*.08;lit(bk,'#b07aff',.1,.005,.012,-.09,.055,-.05);lit(bk,'#b07aff',.12,.005,.012,.09,.055,.03);
  for(const x of[-L*.4,L*.4]){for(let i=0;i<4;i++)box(g,['#5a2a3a','#2a3a5a','#3a4a2a','#4a3a5a'][i],.22,.05,.16,x,.025+i*.05,S*.36,rr());cyl(g,'#3a2e4c',.09,1,x,.5,-S*.38);lit(g,'#b07aff',.06,.1,.06,x,1.07,-S*.38,UO)}
  aura(P,g,'#9a5aff',2,0,.6,0,seed);floor(P,g,'#8a4aff',3,0,0,.3,seed)},
 coffin(P,g,L,S,rr,seed){ // the Vampire's own coffin, shut. game.js opens the lid (the 'lid' group) while he is out
  box(g,'#3a3048',.86,.05,.5,0,.025,0);box(g,'#2a1418',.72,.2,.3,0,.15,0);box(g,'#8a1024',.64,.03,.23,0,.245,0);for(const x of[-.3,.3])box(g,'#d9a441',.03,.21,.31,x,.15,0);
  const l=new T.Group();l.name='lid';l.userData.sub=true;l.position.set(0,.26,-.16);g.add(l);box(l,'#3a1a20',.76,.05,.34,0,.025,.16);box(l,'#d9a441',.03,.02,.24,-.06,.056,.16);box(l,'#d9a441',.16,.02,.03,-.12,.056,.16);
  for(const x of[-.38,.38])pCandle(P,g,x,0,.32,.1,.02,seed+x*9,'#8a1024',.4);floor(P,g,'#ff1030',1.1,0,0,.3,seed)},
 phylactery(P,g,L,S,rr,seed){ // a claimed relic bound to the Lich: chains, runes and a cage of bone around it
  const ring=mesh(URune,emis('#8a4aff',1.4),.4,.4,1,0,.02,0,false);ring.rotation.x=-1.571;g.add(ring);for(let i=0;i<4;i++){const a=i*1.571+.785,x=Math.cos(a)*.34,z=Math.sin(a)*.34;box(g,'#2a2036',.1,.1,.1,x,.05,z,a);strand(g,BONEC,x,.08,z,x*.75,.5,z*.75,.03);strand(g,BONEC,x*.75,.5,z*.75,0,.8,0,.024);strand(g,'#8a8894',x,.12,z,x*.2,.36,z*.2,.012)}lit(g,'#b07aff',.05,.09,.05,0,.86,0,UO);
  aura(P,g,'#9a5aff',1,0,.55,0,seed);floor(P,g,'#8a4aff',1.2,0,0,.36,seed)}
});
Object.assign(PROP_LABEL_Y,{devotee_cloister:.7,speaking_chamber:.9,scale_barracks:.9,egg_clutch:.7,drake_roost:.7,storm_dragon:1.2,frost_dragon:1.2,shadow_dragon:1.3,venom_dragon:1,wisp_hollow:.7,banshee_vault:.95,ghoul_larder:1.1,open_graves:.8,lich_sanctum:1.2,coffin:.6,phylactery:1});
Object.assign(PROP_LABEL_Y,{elder_dragon:1.5,bone_throne:1.4,banner_hall:1.3,skeleton_legion:1.35,soul_siphon:1.15,lightning_coil:1.2,troll_cavern:1.05,armory:1.05,forge:1.15,infirmary:1.1});
}
function buildProp(p){
 const P={anims:[],sources:[]},L=Math.max(p.w,p.h),S=Math.min(p.w,p.h),seed=((p.x*7349)^(p.y*1931)^(p.w*31+p.h))&0xffff,rr=mulberry32(seed+77);
 const root=new T.Group(),g=new T.Group();root.add(g);root.position.set(p.x+p.w/2,FY,p.y+p.h/2);if(p.h>p.w)g.rotation.y=Math.PI/2;
 if(p.side!==undefined)g.rotation.y=[0,-Math.PI/2,Math.PI,Math.PI/2][p.side]; // wall-mounted: local -z faces that wall
 if(p.dir!==undefined)g.rotation.y=[Math.PI,Math.PI/2,0,-Math.PI/2][p.dir];  // facing: local +z points that way
 PROPB[p.plan](P,g,L,S,rr,seed);
 P.anims=gpuAnims(P.anims);const skip=new Set(P.anims.map(a=>a.o)),subs=[];
 g.traverse(o=>{if(o.userData.sub)subs.push(o)});for(const o of subs)skip.add(o); // parts the raid moves on their own (cell door, captive, boulder, spikes)
 for(const o of skip)if(!o.isMesh)bake(o,skip);
 const flat=bake(g,skip);root.updateMatrixWorld(true);
 const src=P.sources.map(s=>({p:s.root.localToWorld(new T.Vector3(s.x,s.y,s.z)),kind:s.kind,i:s.i,d:s.d,ph:s.ph,color:s.color,vis:()=>root.visible}));
 return{g:root,P,src,flat};
}
function disposeProp(o){o.traverse(m=>{if(m.geometry&&m.geometry.userData.own)m.geometry.dispose();if(m.material&&(m.isSprite||m.userData.keep))m.material.dispose()})}
/* set pieces that stand still share one mesh per material and per 8x8 block of the map; one that moves (rising, wobbling, collapsing) draws itself again until the board is reset */
const blockOf=q=>(q.x>>3)+','+(q.y>>3),still=e=>{const g=e.g;return e.rise===undefined&&g.visible&&g.scale.x===1&&g.scale.y===1&&g.rotation.z===0&&g.rotation.y===0};
function flattenProps(){if(!board.props)return;const F=board.flat||(board.flat=new Map()),dirty=new Set(board.flatGone);board.flatGone=[];
 for(const e of board.props.values()){const ok=still(e);if(!ok&&e.merged)e.loose=true;const want=ok&&!e.loose;if(want!==!!e.merged){e.merged=want;e.block=blockOf(e.rect);dirty.add(e.block)}}
 for(const k of dirty){const old=F.get(k);if(old)for(const m of old){board.propG.remove(m);m.geometry.dispose()}
  const b=new Batch();let n=0;for(const e of board.props.values())if(e.block===k){for(const m of e.flat){m.visible=!e.merged;if(e.merged){m.updateMatrixWorld(true);b.add(m,m.matrixWorld,0);n++}}}
  if(!n){F.delete(k);continue}const out=b.finish();out.forEach(m=>board.propG.add(m));F.set(k,out);for(const e of board.props.values())if(e.block===k&&e.merged)for(const m of e.flat)m.geometry.dispose()} // frees the single copies on the GPU; they upload again if the piece comes loose
 if(dirty.size)shadowDirty=true}
let propBoard=null;
function setProps(list){ // [{plan,x,y,w,h,icon?}] rects in grid cells
 if(!board)return;
 const first=propBoard!==board;
 if(first){propBoard=board;board.props=new Map();board.propG=new T.Group();board.scene.add(board.propG);board.propA=[];board.propSrc=[];board.flatGone=[]}
 const want=new Map();for(const p of list||[])if(PROPB[p.plan])want.set([p.plan,p.x,p.y,p.w,p.h,p.icon||'',p.side,p.dir].join(','),p);
 let changed=false;
 for(const[k,e]of board.props)if(!want.has(k)){if(e.block)board.flatGone.push(e.block);board.propG.remove(e.g);disposeProp(e.g);board.props.delete(k);changed=true}
 for(const[k,p]of want)if(!board.props.has(k)){const e=buildProp(p);e.rect=p;board.props.set(k,e);board.propG.add(e.g);changed=true;
  if(!first&&!Look.reduced()){e.rise=0;e.g.scale.setScalar(.001);VFX.sparkle(p.x+p.w/2,.1,p.y+p.h/2,'#c89aff',10+p.w*p.h*5,Math.max(p.w,p.h)*.45);R3.addActor(Look.ring(p.x+p.w/2,.12,p.y+p.h/2,Math.max(p.w,p.h)*.8,'#b07aff',.6))}}
 if(changed){board.propA=[];board.propSrc=[];for(const e of board.props.values()){board.propA.push(...e.P.anims);board.propSrc.push(...e.src)}}
 // tile furniture covered by a prop rect leaves its chunk
 const cov=new Set();if(PROP_HIDE_DECOR)for(const p of want.values())for(let y=p.y;y<p.y+p.h;y++)for(let x=p.x;x<p.x+p.w;x++)cov.add(y*G.N+x);
 const old=board.cov,dirty=new Set();board.cov=cov;for(const t of board.tiles.values())if(old.has(t.i)!==cov.has(t.i)&&t.decor.length)dirty.add(t.chunk);for(const k of dirty)rebuildChunk(k);
 if(changed||dirty.size){collectLights();shadowDirty=true}
}
function animRise(dt){if(board.props)for(const e of board.props.values())if(e.rise!==undefined){e.rise+=dt/.5;const u=Math.min(1,e.rise),k=1+2.2*Math.pow(u-1,3)+1.2*Math.pow(u-1,2);e.g.scale.setScalar(Math.max(.001,k));shadowDirty=true;if(u>=1){e.g.scale.setScalar(1);delete e.rise}}}
function propAt(cx,cy,plan){ // root group of the room-plan prop covering grid cell (cx,cy)
 if(!board||!board.props)return null;for(const e of board.props.values()){const q=e.rect;if(q&&(!plan||q.plan===plan)&&cx>=q.x&&cx<q.x+q.w&&cy>=q.y&&cy<q.y+q.h)return e.g}return null}
function propReset(){if(board&&board.props)for(const e of board.props.values()){e.loose=false;e.g.scale.set(1,1,1);e.g.rotation.set(0,0,0);e.g.position.y=FY;e.g.visible=true;e.g.traverse(o=>{if(o.name==='captive'||o.name==='idol'||o.name==='boulderRock')o.visible=true;if(o.name==='cellDoor')o.rotation.y=0;if(o.name==='lid')o.rotation.x=0;if(o.name==='wallA'||o.name==='wallB')o.position.z=o.userData.z0})}} /* enemies: Closing Walls open again */
function animProps(list,t,dt){
 for(const a of list){
  if(a.k==='glow')a.o.material.opacity=a.o.userData.op*(.8+.2*Math.sin(t*8+a.ph)+.06*Math.sin(t*21+a.ph));
  else if(a.k==='spin'){a.o.rotation.y+=dt*a.sp;a.o.position.y=a.y0+Math.sin(t*2+a.ph)*a.amp}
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
 const own=!renderer;if(own){if(!shot){shot=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});shot.outputEncoding=T.sRGBEncoding;shot.toneMapping=T.ACESFilmicToneMapping;shot.toneMappingExposure=1.4}
 shot.setPixelRatio(1);shot.setSize(W,H,false)}
 const w=o.w,h=o.h,scene=new T.Scene();scene.background=gradientBg(...(o.bg||['#3a2a50','#241b2e','#160f1e']));
 const L=makeLights(scene,6,false,3);L.sun.intensity=.95;
 if(o.floor!==false)for(let x=0;x<w;x++)for(let y=0;y<h;y++){const f=mesh(UB,mat((x+y)%2?'#4a3b64':'#544270'),.97,.08,.97,x-w/2+.5,FY-.04,y-h/2+.5);scene.add(f)}
 for(const d of o.walls||[]){const back=d===0||d===3,t=back?.6:.14,lr=d%2,len=lr?h:w;
  scene.add(mesh(UB,mat('#6a56a0'),lr?.12:len+.12,t,lr?len+.12:.12,lr?(d===1?1:-1)*(w/2+.05):0,FY+t/2,lr?0:(d===2?1:-1)*(h/2+.05)))}
 let e=null;if(o.plan&&PROPB[o.plan]){e=buildProp({plan:o.plan,x:-w/2,y:-h/2,w,h,side:o.side,dir:o.dir});scene.add(e.g)}
 for(const a of o.actors||[]){scene.add(a.group);a.update(.016,1.3)}
 if(e){animProps(e.P.anims,1.3,.016);for(const a of e.P.anims)if(a.k==='spikes')a.o.position.y=0} // bubbles take their size from the animation; spikes shown raised
 scene.updateMatrixWorld(true);
 const src=e?e.src:[];
 L.pool.forEach((l,i)=>{const s=src[i];if(!s)return;l.position.copy(s.p);l.distance=s.d;l.intensity=s.i;l.color.setHex(s.color||0xff8a30)});
 if(!src.length){const l=L.pool[0];l.position.set(.4,1.4,.8);l.distance=5;l.intensity=1.2;l.color.setHex(0xffc080)}
 const cam=new T.PerspectiveCamera(30,W/H,.1,60),az=o.az!==undefined?o.az:.55,el=o.el!==undefined?o.el:.68,R=Math.hypot(w,h)/2+.15,dist=Math.max(R/Math.sin(15*Math.PI/180)*.86/Math.min(1,W/H*.85),2.9)/(o.zoom||1);
 cam.position.set(Math.sin(az)*Math.cos(el)*dist,Math.sin(el)*dist+.2,Math.cos(az)*Math.cos(el)*dist);cam.lookAt(0,FY+.22,0);
 let url;if(own){shot.render(scene,cam);url=shot.domElement.toDataURL('image/png')}
 else{const ms=renderer.capabilities.isWebGL2,rt=ms?new T.WebGLMultisampleRenderTarget(W,H,{format:T.RGBAFormat}):new T.WebGLRenderTarget(W,H,{format:T.RGBAFormat});rt.texture.encoding=T.sRGBEncoding;
  const sd=renderer.shadowMap.needsUpdate;renderer.shadowMap.needsUpdate=true;renderer.setRenderTarget(rt);renderer.clear(true,true,true);renderer.render(scene,cam);renderer.shadowMap.needsUpdate=sd;
  const px=new Uint8Array(W*H*4);renderer.readRenderTargetPixels(rt,0,0,W,H,px);renderer.setRenderTarget(null);rt.dispose();
  const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d'),im=x.createImageData(W,H);for(let y=0;y<H;y++)im.data.set(px.subarray((H-1-y)*W*4,(H-y)*W*4),y*W*4);for(let i=3;i<im.data.length;i+=4)im.data[i]=255;x.putImageData(im,0,0);url=c.toDataURL('image/jpeg',.86)}
 if(L.sun.shadow&&L.sun.shadow.map)L.sun.shadow.map.dispose();
 if(e)disposeProp(e.g);
 return url}

/* cards: a single tile shown in its own viewport */
function makeCard(){
 const scene=new T.Scene();scene.background=gradientBg('#4a3868','#2a1f3c','#150e20');
 const L=makeLights(scene,2,false,1.6);L.sun.position.set(-1.5,2.4,.7);L.sun.target.position.set(0,0,0);L.sun.intensity*=1.5;L.hemi.intensity*=1.25;
 const pivot=new T.Group();scene.add(pivot);
 return{scene,lights:L,pivot,key:'',spin:0,pop:1};
}
function setCard(name,item){ // item: G.cur-like {tile,rot,comp?}|null
 const c=cards[name]||(cards[name]=makeCard()),cp=item&&item.comp;
 const key=(item?(cp?'C'+cp.id:item.tile.e.join(',')+'|'+item.tile.s.join(','))+'|'+item.rot:'')+TC().id;
 if(key===c.key)return;
 const sameTile=item&&c.base===item.tile;c.key=key;c.base=item&&item.tile;
 disposeOwn(c.pivot);while(c.pivot.children.length)c.pivot.remove(c.pivot.children[0]);
 c.pivot.scale.setScalar(1);c.size=1;c.lights.pool.forEach(l=>{l.intensity=0;l.userData.s=null});if(!item)return;
 const B=newB(),src=new T.Group();c.pivot.rotation.y=0;c.pivot.updateMatrixWorld(true);
 if(cp){const cs=cp.cells,w=cp.w,h=cp.h,at=(dx,dy)=>cs.some(k=>k.dx===dx&&k.dy===dy);
  for(const k of cs){const nb=[at(k.dx,k.dy-1),at(k.dx+1,k.dy),at(k.dx,k.dy+1),at(k.dx-1,k.dy)],g=buildTile(B,{e:k.e,s:k.s},nb,(k.dx*131+k.dy*31+cp.id.length*17)&0xffff);g.position.set(k.dx-w/2,0,k.dy-h/2);src.add(g)}
  c.size=Math.min(1,1.5/Math.max(w,h))}
 else{const e=rotEdges(item.tile.e,item.rot),s=rotSlots(item.tile.s,item.rot);
  const g=buildTile(B,{e,s},null,(item.tile.e.join('').length*131+item.rot*17+(item.tile.s.join('').length))&0xffff);g.position.set(-.5,0,-.5);src.add(g)}
 src.updateMatrixWorld(true);const b=new Batch({wall:true});b.addTree(src,new T.Matrix4());b.finish().forEach(m=>{m.castShadow=false;m.frustumCulled=false;c.pivot.add(m)});
 c.spin=sameTile?Math.PI/2:0;c.pop=sameTile||Look.reduced()?1:0;c.pivot.scale.setScalar(c.size);
 const order=B.sources.slice().sort((p,q)=>(p.kind==='fire'?0:1)-(q.kind==='fire'?0:1)),v=new T.Vector3();
 c.lights.pool.forEach((l,i)=>{const s2=order[i];if(!s2)return;v.set(s2.x,s2.y,s2.z);s2.root.localToWorld(v);l.position.copy(v).multiplyScalar(c.size);l.distance=s2.d;l.color.setHex(s2.color||0xff8a30);l.userData.s=s2;l.userData.f=1});
}

/* ===================== CREATURE ACTORS (actors.js) =====================
   Animated minions/heroes + their effects live in a per-board group; a new board drops them. Actors expose {group,update(dt,t),done?,dispose?}. */
let actBoard=null;
function actRoot(){if(actBoard!==board){if(actBoard&&actBoard.actors)actBoard.actors.forEach(a=>a.dispose&&a.dispose());actBoard=board;board.actors=[];board.actG=new T.Group();board.scene.add(board.actG)}return board.actG}
function setActors(list){ // replace the board's actors with list (removed ones are disposed)
 if(!board)return;const g=actRoot(),keep=new Set(list||[]);
 for(const a of board.actors)if(!keep.has(a)){g.remove(a.group);if(a.dispose)a.dispose()}
 board.actors=(list||[]).slice();for(const a of board.actors){a.host=addActor;if(a.group.parent!==g)g.add(a.group)}shadowDirty=true
}
function addActor(a){if(!board)return a;const g=actRoot();a.host=addActor;board.actors.push(a);g.add(a.group);return a}
/* a crowd keeps only its soft contact shadows: real ones would redraw the whole dungeon into the shadow map every frame */
const castActors=()=>Q.actorShadow&&!!board.actors&&board.actors.length>0&&board.actors.length<=30;
function updateActors(dt,t){if(!board||!board.actors)return;const l=board.actors,cast=castActors();
 for(const a of l)if(a.skins&&a.cast!==cast&&!a.fadeT){a.cast=cast;for(const o of a.skins){if(o.userData.cs===undefined)o.userData.cs=o.castShadow;o.castShadow=cast&&o.userData.cs}shadowDirty=true}
 for(let i=l.length-1;i>=0;i--){const a=l[i];a.update(dt,t);if(a.done){l.splice(i,1);board.actG.remove(a.group);if(a.dispose)a.dispose()}}
 const b=Actors.blobs;if(b.mesh.parent!==board.actG)board.actG.add(b.mesh);b.update(l)}
/* ===================== end CREATURE ACTORS ===================== */

/* ---------- per-frame ---------- */
function flicker(pool,t,dt,dk){for(const l of pool){const s=l.userData.s;if(!s){l.intensity=0;continue}
 l.userData.f+=((l.userData.out?0:1)-l.userData.f)*(1-Math.exp(-dt*7));const h=s.dir===undefined?1:Look.H.value[s.dir]/TALL; // a lowered wall's lamp or fire dims so it doesn't flood the floor
 l.intensity=.95*l.userData.f*s.i*(.84+.13*Math.sin(t*9+s.ph)+.06*Math.sin(t*23+s.ph*3))*(s.dir===undefined?1:s.kind==='fire'?.6+.4*h:.15+.85*h)*(dk?1-darkAt(l.position.x,l.position.z):1)}}
/* the two walls between the camera and the room sink; one height per compass direction, shared by the board, the ghost tile and the cards */
function wallsUpdate(az,dt){
 const hx=Math.sin(az),hz=Math.cos(az),k=1-Math.exp(-dt*9),h=Look.H.value;
 for(let d=0;d<4;d++){const target=DIRS[d][0]*hx+DIRS[d][1]*hz>.2?LOW:TALL,n=h[d]+(target-h[d])*k;if(Math.abs(n-h[d])>.0005){h[d]=n;shadowDirty=true}else h[d]=target}
}
function shake(a){if(!Look.reduced())shakeA=Math.min(.35,Math.max(shakeA,a))}
function update(dt,t){
 time=t;Look.time.value=t%3600;const diff=Math.atan2(Math.sin(azTarget-azCur),Math.cos(azTarget-azCur));azCur+=diff*(1-Math.exp(-dt*7));
 zoom+=(zoomT-zoom)*(1-Math.exp(-dt*9));panX+=(panTX-panX)*(1-Math.exp(-dt*3.2));panZ+=(panTZ-panZ)*(1-Math.exp(-dt*3.2));
 shakeA*=Math.exp(-dt*7);intro+=(0-intro)*(1-Math.exp(-dt*2.2));
 if(!board)return;
 viewNs+=(board.N-viewNs)*(1-Math.exp(-dt*2.6));if(Math.abs(board.N-viewNs)<.003)viewNs=board.N;
 if(board.grow){board.grow.t+=dt/1.1;applyGrow(Math.min(1,board.grow.t));shadowDirty=true}
 wallsUpdate(azCur,dt);animDoor(dt);animDrops(dt);animRise(dt);flattenProps();if((board.lightT-=dt)<0){board.lightT=.2;assignLights()}animDark(dt*tScale);flicker(board.lights.pool,t,dt,true);
 if(board.cursor)board.cursor.position.y=.05+.025*Math.sin(t*4);
 if(board.propA)animProps(board.propA,t,dt);
 updateActors(dt*tScale,t);Parts.update(dt*Math.max(1,tScale*.8));animBeacon(t);animFlash(dt);
 for(const c of Object.values(cards)){flicker(c.lights.pool,t,dt);c.spin*=Math.exp(-dt*12);c.pop=Math.min(1,c.pop+dt*4);const u=c.pop-1;c.pivot.rotation.y=c.spin+u*u*1.2;c.pivot.scale.setScalar(Math.max(.01,(c.size||1)*(1+2.2*u*u*u+1.2*u*u)))}
}
/* the relic beacon: a column of gold light with sparks rising from an empty cell ({x,y} or null) */
let beaconG=null;
function makeBeacon(){
 const g=new T.Group(),m=new T.ShaderMaterial({uniforms:{t:Look.time},transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec2 u;uniform float t;void main(){float s=.6+.4*sin(u.x*25.+t*1.4)*sin(u.x*11.-t*.9);gl_FragColor=vec4(vec3(1.,.72,.2)*pow(1.-u.y,1.7)*s*.42,1.);\n#include <encodings_fragment>\n}'});
 for(const[r,h]of[[.36,1.6],[.2,2.6]]){const o=new T.Mesh(new T.CylinderGeometry(r*.8,r,h,24,1,true),m);o.position.y=h/2;o.renderOrder=3;g.add(o)}
 const disc=new T.Mesh(new T.RingGeometry(.3,.42,32),new T.MeshBasicMaterial({color:0xffc83a,transparent:true,opacity:.8,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide,toneMapped:false}));disc.rotation.x=-Math.PI/2;disc.position.y=.05;g.add(disc);
 const p=pool('#ffb030',1.6,.5);p.position.y=.04;g.add(p);g.userData={disc,next:0};return g}
function setBeacon(c){if(!board)return;if(!beaconG)beaconG=makeBeacon();if(!c){beaconG.visible=false;return}
 if(beaconG.parent!==board.scene)board.scene.add(beaconG);beaconG.position.set(c.x+.5,0,c.y+.5);beaconG.visible=true}
function animBeacon(t){if(!beaconG||!beaconG.visible||beaconG.parent!==(board&&board.scene))return;const u=beaconG.userData;u.disc.scale.setScalar(1+.12*Math.sin(t*3));
 if(t>u.next){u.next=t+.09;const a=Math.random()*6.28;Parts.emit({x:beaconG.position.x+Math.cos(a)*.28,y:.1,z:beaconG.position.z+Math.sin(a)*.28,vy:.8+Math.random()*.6,life:1.5,size:.07,color:'#ffd070',shape:1,minor:true})}}
/* "this is the room it would go in": the floor of those cells lights up and tiny purple sparks rise from all over it, for about a second */
const FLASH_T=1;
let flash=null;
function endFlash(){if(!flash)return;if(flash.o.parent)flash.o.parent.remove(flash.o);flash.o.geometry.dispose();flash.o.material.dispose();flash=null}
function flashCells(cells){
 endFlash();if(!board||!cells||!cells.length)return;
 const N=G.N,o=Look.cellsMesh(cells,N,'#a05aff',1.2,FY+.035,0);board.scene.add(o);flash={o,age:0};
 const n=Math.max(4,Math.min(26,(180/cells.length)|0));for(const c of cells)for(let i=0;i<n;i++)Parts.emit({x:c%N+Math.random(),y:FY+.04,z:((c/N)|0)+Math.random(),vy:.4+Math.random()*.8,life:.45+Math.random()*.45,size:.045+Math.random()*.03,color:'#c890ff',shape:1,delay:Math.random()*.35,minor:true});
}
function animFlash(dt){if(!flash)return;flash.age+=dt;const a=flash.age;if(a>=FLASH_T||flash.o.parent!==board.scene){endFlash();return}flash.o.material.uniforms.op.value=1.2*Math.min(1,a/.12)*Math.min(1,(FLASH_T-a)/.45)}

/* ---------- picture: scene -> (post) -> screen ---------- */
/* bloom + grade. The scene is drawn into an 8-bit sRGB target (works on every phone), so the passes run in display space */
let post=null;
function makePost(){
 const quad=new T.Mesh(new T.PlaneGeometry(2,2)),scene=new T.Scene(),cam2=new T.OrthographicCamera(-1,1,1,-1,0,1);quad.frustumCulled=false;scene.add(quad);
 const vs='varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',sm=(un,fs)=>new T.ShaderMaterial({uniforms:un,vertexShader:vs,fragmentShader:fs,depthTest:false,depthWrite:false,toneMapped:false});
 const opt={minFilter:T.LinearFilter,magFilter:T.LinearFilter,format:T.RGBAFormat,depthBuffer:false,stencilBuffer:false},rt=()=>new T.WebGLRenderTarget(4,4,opt);
 const ms=renderer.capabilities.isWebGL2&&Q.msaa>0,main=ms?new T.WebGLMultisampleRenderTarget(4,4,{format:T.RGBAFormat,stencilBuffer:false}):new T.WebGLRenderTarget(4,4,{minFilter:T.LinearFilter,magFilter:T.LinearFilter,format:T.RGBAFormat,stencilBuffer:false});
 if(ms)main.samples=Q.msaa;main.texture.encoding=T.sRGBEncoding;
 const bright=sm({m:{value:null},px:{value:new T.Vector2()}},'varying vec2 u;uniform sampler2D m;uniform vec2 px;void main(){vec3 c=(texture2D(m,u+px*vec2(-1.,-1.)).rgb+texture2D(m,u+px*vec2(1.,-1.)).rgb+texture2D(m,u+px*vec2(-1.,1.)).rgb+texture2D(m,u+px).rgb)*.25;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.66,1.05,l),1.);}');
 const blur=sm({m:{value:null},d:{value:new T.Vector2()}},'varying vec2 u;uniform sampler2D m;uniform vec2 d;void main(){vec3 c=texture2D(m,u).rgb*.227;c+=(texture2D(m,u+d*1.385).rgb+texture2D(m,u-d*1.385).rgb)*.316;c+=(texture2D(m,u+d*3.231).rgb+texture2D(m,u-d*3.231).rgb)*.0703;gl_FragColor=vec4(c,1.);}');
 const mix=sm({m:{value:null},b1:{value:null},b2:{value:null},t:Look.time,tint:{value:new T.Color()},red:{value:0}},`varying vec2 u;uniform sampler2D m,b1,b2;uniform float t,red;uniform vec3 tint;
  void main(){vec3 c=texture2D(m,u).rgb,g=texture2D(b1,u).rgb*.3+texture2D(b2,u).rgb*.42;c=c+g*(1.-c*.55);
   float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.1);c=mix(c,c*c*(3.-2.*c),.28);c+=tint*.035*(1.-l);
   vec2 q=u*2.-1.;float v=dot(q*vec2(.82,.74),q*vec2(.82,.74));c*=1.-.58*smoothstep(.25,1.35,v);c=mix(c,vec3(.55,.03,.04),red*smoothstep(.3,1.3,v)*.7);
   float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);gl_FragColor=vec4(c+(n-.5)/160.,1.);}`);
 return{scene,cam:cam2,quad,main,a:rt(),b:rt(),c:rt(),d:rt(),bright,blur,mix,w:0,h:0};
}
function dropPost(){if(!post)return;for(const k of['main','a','b','c','d'])post[k].dispose();for(const k of['bright','blur','mix'])post[k].dispose();post=null}
function pass(m,rt){post.quad.material=m;renderer.setRenderTarget(rt);renderer.render(post.scene,post.cam)}
let vig=null;
function vignette(){
 if(vig)return vig;
 const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),g=x.createRadialGradient(64,60,20,64,64,92);g.addColorStop(0,'rgba(10,4,16,0)');g.addColorStop(.6,'rgba(10,4,16,.14)');g.addColorStop(1,'rgba(6,2,10,.7)');x.fillStyle=g;x.fillRect(0,0,128,128);
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,0,1),q=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
 scene.add(q);return vig={scene,cam};
}
let hurt=0;
function vp(rect){const H=innerHeight;renderer.setViewport(rect.left,H-rect.bottom,rect.width,rect.height);renderer.setScissor(rect.left,H-rect.bottom,rect.width,rect.height)}
const tgt=new T.Vector3();
function place(camera,target,dist,elev,az){camera.position.set(target.x+Math.sin(az)*Math.cos(elev)*dist,target.y+Math.sin(elev)*dist,target.z+Math.cos(az)*Math.cos(elev)*dist);camera.lookAt(target)}
function draw(){
 if(lost)return;frameNo++;
 renderer.setRenderTarget(null);renderer.setScissorTest(false);renderer.setClearColor(0x000000,0);renderer.clear(true,true,true);
 if(board){
  const r=stageEl.getBoundingClientRect();if(r.width>0&&r.height>0){
   const N=board.N,a=r.width/r.height,t2=Math.tan(cam.fov*Math.PI/360),elev=.86-intro*.34;
   const Nv=viewNs+2.1,dist=Math.max((Nv+1.4)/2*1.12/t2,(Nv*1.42)/2*1.06/(t2*a))/zoom*(1+intro*.35);
   cam.aspect=a;cam.updateProjectionMatrix();viewN=N;const s=shakeA/Math.max(1,zoom*.6);
   place(cam,tgt.set(N/2+panX,.25,N/2+panZ+1.15*(1-Math.min(1,Math.max(0,(a-1)*1.5)))),dist,elev,azCur+intro*.5);
   if(s>.002){cam.position.x+=Math.sin(time*61)*s*.5;cam.position.y+=Math.sin(time*73+1)*s*.6;cam.rotateZ(Math.sin(time*53)*s*.03)}
   const fd=Math.hypot(cam.position.x-N/2,cam.position.y,cam.position.z-N/2); // fog is measured from the board centre so the light never depends on zoom or pan
   board.scene.fog.near=fd+N*.1;board.scene.fog.far=fd+N*1.15+13;
   renderer.shadowMap.needsUpdate=(shadowDirty||castActors())&&(shadowDirty||frameNo%Q.shadowEvery===0);if(renderer.shadowMap.needsUpdate)shadowDirty=false;
   const pr=renderer.getPixelRatio()*Q.scale,w=Math.max(8,Math.round(r.width*pr)),h=Math.max(8,Math.round(r.height*pr));Parts.px.value=(Q.post?h:r.height*renderer.getPixelRatio())/(2*t2);
   if(Q.post){if(!post)post=makePost();const p=post;
    if(p.w!==w||p.h!==h){p.w=w;p.h=h;p.main.setSize(w,h);const q=(rt,k)=>rt.setSize(Math.max(2,Math.round(w/k)),Math.max(2,Math.round(h/k)));q(p.a,4);q(p.b,4);q(p.c,10);q(p.d,10)}
    renderer.setRenderTarget(p.main);renderer.clear(true,true,true);renderer.render(board.scene,cam);
    p.bright.uniforms.m.value=p.main.texture;p.bright.uniforms.px.value.set(1/w,1/h);pass(p.bright,p.a);
    const bl=(src,dst,x,y)=>{p.blur.uniforms.m.value=src.texture;p.blur.uniforms.d.value.set(x/src.width,y/src.height);pass(p.blur,dst)};
    bl(p.a,p.b,1,0);bl(p.b,p.a,0,1);bl(p.a,p.d,1,0);bl(p.d,p.c,0,1);bl(p.c,p.d,1.6,0);bl(p.d,p.c,0,1.6);
    const u=p.mix.uniforms;u.m.value=p.main.texture;u.b1.value=p.a.texture;u.b2.value=p.c.texture;u.tint.value.set(board.theme.mist);u.red.value=hurt;
    renderer.setRenderTarget(null);renderer.setScissorTest(true);vp(r);pass(p.mix,null)}
   else{renderer.setScissorTest(true);vp(r);renderer.render(board.scene,cam);const v=vignette();renderer.render(v.scene,v.cam)}
   hurt*=.95}}
 renderer.setScissorTest(true);
 if(!document.body.classList.contains('raid')&&!document.body.classList.contains('modal'))for(const name of['cur','next']){Look.DK.k.value.y=0;const c=cards[name],el=cardEls[name];if(!c||!el)continue;const r=el.getBoundingClientRect();if(r.width<2)continue;
  cardCam.aspect=r.width/r.height;cardCam.updateProjectionMatrix();place(cardCam,tgt.set(0,.25,0),(name==='cur'?3.75:4.4)*Math.max(1,1.05/cardCam.aspect),.86,azCur);
  vp(r);renderer.render(c.scene,cardCam)}
 drawFloats();
}
/* floating combat numbers: DOM labels pinned to a world position, rising and fading */
const floats=[];
function floatText(x,y,z,text,color,size){
 if(text==='miss'&&floats.some(f=>f.el.textContent===text&&performance.now()-f.born<450&&Math.hypot(f.p.x-x,f.p.z-z)<.7))return; // one is enough in a scrum
 if(floats.length>26){floats.shift().el.remove()}
 const el=document.createElement('div');el.textContent=text;el.className='float';el.style.fontSize=(size||20)+'px';el.style.color=color||'#ff6a4a';
 document.body.appendChild(el);floats.push({el,p:new T.Vector3(x,y,z),dx:(Math.random()-.5)*26,born:performance.now()});
}
function drawFloats(){
 if(!floats.length||!stageEl)return;const r=stageEl.getBoundingClientRect(),now=performance.now(),v=new T.Vector3();
 for(let i=floats.length-1;i>=0;i--){const f=floats[i],age=(now-f.born)/1000;
  if(age>1.05||!board){f.el.remove();floats.splice(i,1);continue}
  v.copy(f.p).project(cam);const e=1-Math.pow(1-age/1.05,3),sx=r.left+(v.x*.5+.5)*r.width+f.dx*e,sy=r.top+(-v.y*.5+.5)*r.height-44*e,sc=age<.1?.4+age/.1*1.05:age<.24?1.45-(age-.1)/.14*.45:1;
  f.el.style.transform='translate('+sx+'px,'+sy+'px) translate(-50%,-50%) scale('+sc+')';f.el.style.opacity=age>.65?Math.max(0,1-(age-.65)/.4):1}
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
 renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(Q.dpr,devicePixelRatio||1));
 renderer.outputEncoding=T.sRGBEncoding;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.3;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;renderer.autoClear=false;
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;if(R3.onLost)R3.onLost(true)});canvas.addEventListener('webglcontextrestored',()=>{lost=false;dropPost();shadowDirty=true;if(R3.onLost)R3.onLost(false)});
 cam=new T.PerspectiveCamera(28,1,.1,800);cardCam=new T.PerspectiveCamera(30,1,.1,50);resize();
}
function resize(){if(renderer){renderer.setPixelRatio(Math.min(Q.dpr,devicePixelRatio||1));renderer.setSize(innerWidth,innerHeight,true)}}
/* the quality tier or the resolution scale changed */
function applyQuality(){if(!renderer)return;dropPost();resize();if(!board)return;const s=board.lights.sun.shadow;poolSize(board.lights,Q.lights);s.mapSize.set(Q.shadow,Q.shadow);if(s.map){s.map.dispose();s.map=null}assignLights(true);shadowDirty=true}
function pick(cx,cy){
 if(!board)return null;const r=stageEl.getBoundingClientRect();if(cx<r.left||cx>r.right||cy<r.top||cy>r.bottom)return null;
 const ndc=new T.Vector2((cx-r.left)/r.width*2-1,-((cy-r.top)/r.height*2-1));cam.updateMatrixWorld();raycaster.setFromCamera(ndc,cam);
 const p=new T.Vector3();if(!raycaster.ray.intersectPlane(plane,p))return null;
 const x=Math.floor(p.x),y=Math.floor(p.z);return(x<0||y<0||x>=board.N||y>=board.N||board.mask[y*board.N+x])?null:{x,y};
}
return{setDark,snapshot,init,resize,newBoard,growBoard,syncBoard,setCursor,setHighlight,flashCells,setRoute,shake,applyQuality,hurt(){hurt=1},intro(){if(!Look.reduced())intro=1},showPlots(v){if(board)board.plots.visible=v&&!board.grow},get camAz(){return azCur},get info(){return renderer.info},setTokens,setBeacon,setDoor,openDoor,closeDoors,hasProp,setProps,propAt,propReset,setActors,addActor,floatText,toScreen,get _board(){return board},setCard,update,draw,pick,
 turn(d){azTarget+=d*Math.PI/2},zoomBy(f){zoomT=Math.min(maxZoom(),Math.max(.5,zoomT*f))},
 rotateBy(a){azTarget+=a;azCur+=a},
 panPx(x0,y0,x1,y1){const a=groundAt(x0,y0),b=groundAt(x1,y1);if(!a||!b)return;panBy(a.x-b.x,a.z-b.z,true)},
 focusOn(x,z,zm){if(!board)return;const N=board.N;[panTX,panTZ]=clampPan(x-N/2,z-N/2-1.15/* draw() aims this far south of the pan, for the overview: cancel it so x,z lands mid-screen */);if(zm)zoomT=Math.min(maxZoom(),Math.max(.5,zm))},
 resetView(){panTX=panTZ=0;zoomT=1},setTimeScale(s){tScale=s},get zoomNow(){return zoomT},get fitZoom(){return 1},get view(){return Math.round(((azTarget-Math.PI/4)/(Math.PI/2)))}};
})();
