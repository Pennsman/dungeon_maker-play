'use strict';
/* Look: everything the renderer (render3d.js) and the creatures (actors.js) share.
   - quality tiers + the automatic governor (phones differ by a factor of 20 in GPU power)
   - depth themes: the palette of walls, floors, cavern and light changes as the run goes deeper
   - the batching materials: UBER (vertex colour + per-vertex emissive/metal), WALL (UBER + walls that sink in the shader), FLAME and GLOW.
     Batch merges any number of meshes into one mesh per material, which is what keeps the draw calls phone-sized.
   - Parts: one particle system for every spark, puff and ember; Arcs: slashes and shockwaves
   Load order: three, look, actors, render3d. */
const Look=(function(){
const T=THREE,PI=Math.PI;
const col=h=>new T.Color(h).convertSRGBToLinear();
const time={value:0}; // seconds, shared by every shader

/* ---------- quality ---------- */
const TIERS={
 low:{dpr:1.25,lights:3,shadow:1024,shadowEvery:4,actorShadow:false,post:false,parts:260,detail:.55,motes:0},
 medium:{dpr:1.75,lights:5,shadow:1024,shadowEvery:2,actorShadow:true,post:true,msaa:4,parts:520,detail:.8,motes:50},
 high:{dpr:2,lights:8,shadow:2048,shadowEvery:1,actorShadow:true,post:true,msaa:4,parts:1000,detail:1,motes:110}};
const store={get(k,d){try{const v=localStorage.getItem('dm.'+k);return v===null?d:v}catch(e){return d}},set(k,v){try{localStorage.setItem('dm.'+k,v)}catch(e){}},del(k){try{localStorage.removeItem('dm.'+k)}catch(e){}}};
const coarse=typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches;
function guess(){const mem=navigator.deviceMemory||4,cores=navigator.hardwareConcurrency||4;if(!coarse)return'high';return mem<=3||cores<=4?'low':'medium'}
const Q={mode:'auto',tier:'high',scale:1};
function applyTier(t){Q.tier=t;Object.assign(Q,{msaa:0},TIERS[t])}
function setMode(m){Q.mode=TIERS[m]?m:'auto';Q.scale=1;applyTier(Q.mode==='auto'?(TIERS[store.get('autoTier','')]?store.get('autoTier',''):guess()):Q.mode);store.set('quality',Q.mode)}
setMode(store.get('quality','auto'));
/* governor (auto mode only): slow frames first lower the resolution, then the tier; the tier is remembered for the next launch */
const gov={sum:0,n:0,skip:60};
function govern(dt,onChange){
 if(Q.mode!=='auto'||document.hidden)return;if(gov.skip>0){gov.skip--;return}
 if(dt>.2)return;gov.sum+=dt;if(++gov.n<75)return;const ms=gov.sum/gov.n*1000;gov.sum=gov.n=0;
 if(ms<=25)return;gov.skip=40;
 if(Q.scale>.72){Q.scale=Math.max(.7,Q.scale*.86);onChange(false)}
 else{const next={high:'medium',medium:'low'}[Q.tier];if(next){Q.scale=1;applyTier(next);store.set('autoTier',next);onChange(true)}}}
const reduced=()=>store.get('motion','')==='less'||(store.get('motion','')===''&&typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion:reduce)').matches);

/* ---------- depth themes ---------- hue/sat: where the props' violet stonework is moved to */
const THEMES=[
 {id:'vault',name:'The Violet Vaults',hue:.72,sat:.62,wall:['#64568c','#6e6098','#5a4d80','#776aa2','#685a92','#544878'],cap:['#9a8cc6','#a89ad2','#8c7eba','#b4a6da'],floor:['#574a70','#62557c','#4d4166','#6b5e86','#5b4f76'],mortar:'#2e2440',grout:'#1f172c',curb:['#51456e','#483d64','#5b4e7a','#413759'],
  sky:0xa79ae6,gnd:0x33203e,hemi:.45,sun:0xd2c8ff,sunI:.50,fog:'#120d20',ground:['#2a2342','#33295040'.slice(0,7),'#1f1a33','#3a2f58'],moss:'#3a4a6a',crystal:['#8a5aff','#5ad0ff','#d070ff'],spire:['#382e54','#443862','#2e2646'],mist:'#5a48a0'},
 {id:'moss',name:'The Mossy Catacombs',hue:.40,sat:.42,wall:['#5c7468','#667f72','#52695e','#6f897a','#5f7a68','#4b6156'],cap:['#93b09a','#a0bca4','#84a28e','#abc6ac'],floor:['#566456','#606f5e','#4b594d','#6a7866','#58685a'],mortar:'#22302a',grout:'#17201c',curb:['#46594e','#3d4e45','#506456','#36463e'],
  sky:0x9ad8c0,gnd:0x26301c,hemi:.45,sun:0xe0ffe6,sunI:.5,fog:'#0a1614',ground:['#1e342e','#264036','#182a26','#305042'],moss:'#5a7a3a',crystal:['#5affb0','#b0ff5a','#5ad0c0'],spire:['#2c443c','#365046','#243830'],mist:'#3a8a6a'},
 {id:'ember',name:'The Ember Deeps',hue:.02,sat:.40,wall:['#7c5850','#88635a','#704e48','#946e62','#805a52','#664640'],cap:['#c09080','#cc9e8a','#b08272','#d8aa94'],floor:['#66504c','#725a54','#5a4643','#7c645c','#6a544f'],mortar:'#30201c',grout:'#221512',curb:['#5e443e','#523a36','#6a4e46','#48322e'],
  sky:0xffb89a,gnd:0x401810,hemi:.42,sun:0xffe0c8,sunI:.5,fog:'#190b0a',ground:['#3a201c','#482822','#2c1816','#5a3028'],moss:'#6a3020',crystal:['#ff7a3a','#ffb03a','#ff4a3a'],spire:['#4a2c28','#583630','#3a2220'],mist:'#a04420'},
 {id:'frost',name:'The Frozen Halls',hue:.57,sat:.45,wall:['#5e7a98','#6886a4','#546e8a','#7292b0','#6080a0','#4c647e'],cap:['#a8c8e2','#b6d4ea','#98bad6','#c4e0f2'],floor:['#546a82','#5e758e','#4a5e74','#688098','#586e86'],mortar:'#22303e',grout:'#16202c',curb:['#48607a','#3f556c','#526c86','#374a5e'],
  sky:0xb0dcff,gnd:0x1e2c48,hemi:.48,sun:0xe6f4ff,sunI:.51,fog:'#0a121e',ground:['#223448','#2a4058','#1a2838','#365270'],moss:'#7aa0c0',crystal:['#7ae0ff','#b0f0ff','#6a9aff'],spire:['#304a64','#3c5a78','#283c52'],mist:'#5a90c0'},
 {id:'royal',name:'The Gilded Abyss',hue:.88,sat:.45,wall:['#744c6c','#80567a','#684460','#8a6084','#785070','#5e3c56'],cap:['#d0a070','#dcae7c','#c09264','#e6ba88'],floor:['#5e4458','#6a4e64','#523a4e','#745870','#624860'],mortar:'#2c1a28',grout:'#1e101c',curb:['#5a3e54','#4e344a','#66485e','#442c40'],
  sky:0xffc0e6,gnd:0x3a1830,hemi:.42,sun:0xffe8d0,sunI:.50,fog:'#160a16',ground:['#341e36','#402644','#281628','#522f56'],moss:'#8a5a30',crystal:['#ffc04a','#ff6ab0','#ff9a5a'],spire:['#462a46','#543454','#362036'],mist:'#a04a80'}];
const themeOf=round=>THEMES[Math.floor(((round||1)-1)/2)%THEMES.length];
const theme={cur:THEMES[0]};
/* violet stone colours baked into props follow the theme's stone hue */
const hsl={};
function themed(c){const t=theme.cur;if(t.id==='vault')return c;c.getHSL(hsl);if(hsl.h>.64&&hsl.h<.84&&hsl.s>.08&&hsl.s<.62)c.setHSL(t.hue,Math.min(1,hsl.s*t.sat*1.7),Math.min(1,hsl.l*1.08));return c}

/* ---------- shared materials ---------- */
const H={value:[.95,.95,.95,.95]}; // current height of the walls facing N,E,S,W
/* aH codes (d = 0-3 for N,E,S,W): 1+d wall body (clamped to the height), 5+d cap (rides on top), 9+d wall feature (sinks, then vanishes), 13+d the feature's see-through ghost (only while the wall is low) */
const WALL_V=`if(aH>12.5){if(uH[int(aH-12.5)]>.5)transformed=vec3(0.,-50.,0.);}
else if(aH>8.5){float hh=uH[int(aH-8.5)];if(hh<.2)transformed=vec3(0.,-50.,0.);else transformed.y=min(transformed.y,hh+.12);}
else if(aH>4.5)transformed.y+=uH[int(aH-4.5)];else if(aH>.5)transformed.y=min(transformed.y,uH[int(aH-.5)]);`;
const RIM0={value:new T.Color(0,0,0)};
/* darkness: a light level per patch of floor (4 x 4 per cell, one cell of margin), read by every board material. A Blind Hunter drinks the light of its room (render3d.js setDark).
   uDk = [cells across incl. the margin, 1 while some room is dark] */
const DK={map:{value:null},k:{value:new T.Vector2(1,0)}},DK_V='varying vec2 vDk;\n',DK_F='varying vec2 vDk;uniform sampler2D uDkM;uniform vec2 uDk;float dkAt(){return uDk.y>0.?texture2D(uDkM,(vDk+1.)/uDk.x).r:0.;}\n';
{const t=new T.DataTexture(new Uint8Array(16),4,4,T.LuminanceFormat);t.needsUpdate=true;DK.map.value=t}
const dkU=u=>Object.assign(u,{uDkM:DK.map,uDk:DK.k});
function patchUber(m,o){o=o||{};
 m.onBeforeCompile=s=>{
  dkU(s.uniforms);s.uniforms.uRim=o.rim||RIM0;if(o.wall)s.uniforms.uH=H;
  s.vertexShader=DK_V+'attribute vec2 aM;varying vec2 vM;\n'+(o.wall?'attribute float aH;uniform float uH[4];\n':'')+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvM=aM;'+(o.wall?WALL_V:'')).replace('#include <project_vertex>','#include <project_vertex>\nvDk=(modelMatrix*vec4(transformed,1.)).xz;');
  s.fragmentShader=DK_F+'varying vec2 vM;uniform vec3 uRim;\n'+s.fragmentShader
   .replace('#include <metalnessmap_fragment>','float metalnessFactor=vM.y*.55;')
   .replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(roughness,.36,vM.y);')
   .replace('#include <emissivemap_fragment>',`float em=vM.x;totalEmissiveRadiance+=vColor*em;
    totalEmissiveRadiance+=vColor*vM.y*(.12+.5*pow(max(0.,normal.y),2.)); // metal has no environment to reflect: fake a sky glint
    totalEmissiveRadiance+=uRim*pow(1.-max(0.,dot(normalize(vViewPosition),normal)),2.6);
    diffuseColor.rgb*=1.-.5*min(1.,em);
    float dk=dkAt();totalEmissiveRadiance*=1.-dk*.96;`)
   .replace('#include <tonemapping_fragment>','gl_FragColor.rgb=mix(gl_FragColor.rgb,dot(gl_FragColor.rgb,vec3(.3,.59,.11))*vec3(.62,.6,1.),dk*.65)*(1.-.84*dk);\n#include <tonemapping_fragment>')};
 m.customProgramCacheKey=()=>'uber'+(o.wall?'w':'');return m}
const uber=(o,p)=>patchUber(new T.MeshStandardMaterial(Object.assign({color:0xffffff,vertexColors:true,roughness:.86,metalness:0,flatShading:true},o||{})),p);
const UBER=uber(),WALL=uber({roughness:.9},{wall:true}),
 GHOST=uber({transparent:true,opacity:.42,depthWrite:false},{wall:true}),HELD=uber({transparent:true,opacity:.82}),HELDW=uber({transparent:true,opacity:.82},{wall:true});
const WALLD=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
WALLD.onBeforeCompile=s=>{s.uniforms.uH=H;s.vertexShader='attribute float aH;uniform float uH[4];\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+WALL_V)};

/* flames: every tongue (and ember) of every fire near it lives in one mesh, animated on the GPU. aO = foot of the tongue, aS = seed (negative: an ember) */
const FLAME=new T.ShaderMaterial({uniforms:dkU({t:time}),vertexColors:true,side:T.DoubleSide,vertexShader:DK_V+`attribute vec3 aO;attribute float aS;uniform float t;varying vec3 vC;
 void main(){vec3 p=position;vC=color;vDk=(modelMatrix*vec4(aO,1.)).xz;
  if(aS>=0.){float f=.86+.24*sin(t*9.+aS)+.11*sin(t*17.3+aS*2.);p.y*=f;p.x+=sin(t*6.+aS*1.7)*.2*p.y;p.z+=cos(t*5.+aS)*.12*p.y;p+=aO;}
  else{float k=-aS,l=fract(t*(.32+.3*fract(k*7.1))+k);p=p*(1.-l*.85)+aO+vec3(sin(t*2.3+k*9.)*.05*l,l*.62,cos(t*1.7+k*5.)*.04*l);}
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
 fragmentShader:DK_F+`varying vec3 vC;void main(){float d=dkAt();if(d>.93)discard;gl_FragColor=vec4(vC*(1.-d),1.);
 #include <encodings_fragment>
 }`});
/* glows: soft additive light, either a billboard (aT.x=0, aT.y = size) or a patch painted on a floor / wall (aT.x=1) */
const GLOW=new T.ShaderMaterial({uniforms:dkU({t:time,uH:H}),vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,vertexShader:DK_V+`attribute vec3 aT;uniform float t;uniform float uH[4];varying vec3 vC;varying vec2 vU;varying float vF;
 void main(){vU=uv;vDk=(modelMatrix*vec4(position,1.)).xz;vF=mod(aT.x,2.);vC=color*(.84+.13*sin(t*7.+aT.z)+.05*sin(t*19.+aT.z*2.));if(aT.x>1.5)vC*=smoothstep(.2,.9,uH[int(aT.x*.5-.75)]);vec4 q=modelViewMatrix*vec4(position,1.);
  if(vF<.5)q.xy+=uv*aT.y*.5*length(modelMatrix[1].xyz);
  gl_Position=projectionMatrix*q;if(vF>.5)gl_Position.z-=.0006*gl_Position.w;}`,
 fragmentShader:DK_F+`varying vec3 vC;varying vec2 vU;varying float vF;void main(){float d=max(0.,1.-length(vU));float a=vF<.5?d*d*d+.12*d*d:d*d;gl_FragColor=vec4(vC*a*(1.-dkAt()),1.);}`});
const QUAD=[[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]];
function geo(attrs){const g=new T.BufferGeometry();for(const k in attrs)g.setAttribute(k,new T.BufferAttribute(attrs[k][0]instanceof Float32Array?attrs[k][0]:new Float32Array(attrs[k][0]),attrs[k][1]));g.userData.own=true;return g}
/* a glow (op = strength 0-1). vertical=undefined: billboard; false: patch on the floor; true: patch on a wall facing +z */
function glowMesh(hex,size,op,vertical){
 const c=new T.Color(hex),P=[],U=[],C=[],A=[],flat=vertical!==undefined,seed=Math.random()*6.28;
 for(const[u,v]of QUAD){if(!flat)P.push(0,0,0);else if(vertical)P.push(u*size/2,v*size/2,0);else P.push(u*size/2,0,-v*size/2);U.push(u,v);C.push(c.r*op,c.g*op,c.b*op);A.push(flat?1:0,size,seed)}
 const m=new T.Mesh(geo({position:[P,3],uv:[U,2],color:[C,3],aT:[A,3]}),GLOW);m.castShadow=false;m.renderOrder=3;m.userData.fx=true;return m}
/* a fire: tongues = [dx,dz,radius,height,colour,lift]; embers = how many sparks rise from it */
function flameMesh(tongues,embers,seed){
 const P=[],C=[],O=[],S=[],cone=new T.ConeGeometry(1,1,5).toNonIndexed().attributes.position,push=(x,y,z,c,o,s)=>{P.push(x,y,z);C.push(c.r,c.g,c.b);O.push(o[0],o[1],o[2]);S.push(s)};
 tongues.forEach((f,i)=>{const c=col(f[4]),o=[f[0],f[5]||0,f[1]];for(let k=0;k<cone.count;k++)push(cone.getX(k)*f[2],(cone.getY(k)+.5)*f[3],cone.getZ(k)*f[2],c,o,Math.abs(seed)%50+i*1.37)});
 for(let i=0;i<embers;i++){const c=col(i%2?'#ffc060':'#ff7a2a'),r=.008+.005*((i*7)%3),o=[Math.sin(i*2.4)*.07,.06,Math.cos(i*3.1)*.05],s=-(.01+((i*.37+seed*.013)%1+1)%1);
  for(const[u,v]of QUAD)push(u*r,v*r,u*r*.4,c,o,s)}
 const m=new T.Mesh(geo({position:[P,3],color:[C,3],aO:[O,3],aS:[S,1]}),FLAME);m.castShadow=false;m.userData.fx=true;return m}

/* ---------- Batch: many meshes in, one mesh per material out ---------- */
const v3=new T.Vector3(),nm=new T.Matrix3(),m3=new T.Matrix3();
const canUber=m=>m.isMeshStandardMaterial&&!m.transparent&&!m.map&&m.side===T.FrontSide||m.isMeshBasicMaterial&&!m.transparent&&!m.map&&!m.vertexColors;
const SPEC={uber:[['position',3],['normal',3],['color',3],['aM',2]],wall:[['position',3],['normal',3],['color',3],['aM',2],['aH',1]],flame:[['position',3],['color',3],['aO',3],['aS',1]],glow:[['position',3],['uv',2],['color',3],['aT',3]],plain:[['position',3],['normal',3]]};
const kindOf=m=>m===UBER||m===HELD?'uber':m===WALL||m===HELDW||m===GHOST?'wall':m===FLAME?'flame':m===GLOW?'glow':canUber(m)?'uber':'plain';
class Batch{
 constructor(opt){this.b=new Map();this.opt=opt||{}}
 /* o: Mesh, matrix: its transform in the batch's space, h: wall height code, tag: name of this vertex range, pre: prefix for the tags an already merged mesh carries.
    opt.wall: everything opaque goes into one mesh of the sinking-wall material (opt.mat) */
 add(o,matrix,h,tag,pre){
  const m=o.material;let kind=kindOf(m);h=h||0;if(this.opt.wall&&kind==='uber')kind='wall';
  const out=kind==='wall'?(m===GHOST||h>12?GHOST:this.opt.mat||WALL):kind==='uber'?(m===HELD?m:this.opt.mat||UBER):m,cs=o.castShadow&&out!==GHOST,key=kind+out.uuid+(cs?1:0);
  let b=this.b.get(key);if(!b)this.b.set(key,b={kind,mat:out,cs,parts:[],n:0,ro:o.renderOrder});
  const g=o.geometry,n=g.index?g.index.count:g.attributes.position.count,tags=o.userData.tags?o.userData.tags.map(q=>({tag:(pre||'')+q.tag,start:q.start,n:q.n})):tag!==undefined?[{tag:(pre||'')+tag,start:0,n}]:null;
  b.parts.push({g,m,mx:matrix.clone(),n,h,tags});b.n+=n}
 addTree(root,inv,skip,pre){const mx=new T.Matrix4(),used=[],self=this;
  (function walk(o,h,tag){if(o!==root&&(o.userData.leaf||(skip&&skip.has(o))))return;if(o.userData.h!==undefined)h=o.userData.h;if(o.userData.tag!==undefined)tag=o.userData.tag;
   if(o.isMesh&&!o.userData.keep&&!(h>12&&(o.userData.fx||o.material.isMeshBasicMaterial||o.material.transparent))){mx.multiplyMatrices(inv,o.matrixWorld);self.add(o,mx,h,tag,pre);used.push(o)}
   for(const c of o.children)walk(c,h,tag)})(root,0,undefined);return used}
 finish(){const out=[];
  for(const b of this.b.values()){const spec=SPEC[b.kind],arr={};for(const[k,s]of spec)arr[k]=new Float32Array(b.n*s);let off=0;const tags=[];
   for(const p of b.parts){const g=p.g,A=g.attributes,ix=g.index,e=p.mx.elements;nm.getNormalMatrix(p.mx);if(p.tags)for(const q of p.tags)tags.push({tag:q.tag,start:off+q.start,n:q.n});const N=nm.elements,flip=p.mx.determinant()<0;
    let cr=1,cg=1,cb=1,em=0,me=0;
    if((b.kind==='uber'||b.kind==='wall')&&!A.color){const m=p.m,c=m.color.clone();if(m.isMeshBasicMaterial){em=m.toneMapped?1:1.5}else{const ec=m.emissive,s=m.emissiveIntensity;const lum=(ec.r+ec.g+ec.b)*s;if(lum>.001){em=Math.max(ec.r,ec.g,ec.b)*s/Math.max(.02,c.r,c.g,c.b)}me=m.metalness>.2?Math.min(1,m.metalness*1.5):0}
     if(em<.01&&!this.opt.raw)themed(c);cr=c.r;cg=c.g;cb=c.b}
    for(let i=0;i<p.n;i++){const j=flip?(i-i%3+[0,2,1][i%3]):i,k=ix?ix.getX(j):j,o=off+i,x=A.position.getX(k),y=A.position.getY(k),z=A.position.getZ(k),P=arr.position;
     if(b.kind==='flame'){P[o*3]=e[0]*x+e[4]*y+e[8]*z;P[o*3+1]=e[1]*x+e[5]*y+e[9]*z;P[o*3+2]=e[2]*x+e[6]*y+e[10]*z;
      const a=A.aO.getX(k),q=A.aO.getY(k),c=A.aO.getZ(k),O=arr.aO;O[o*3]=e[0]*a+e[4]*q+e[8]*c+e[12];O[o*3+1]=e[1]*a+e[5]*q+e[9]*c+e[13];O[o*3+2]=e[2]*a+e[6]*q+e[10]*c+e[14];arr.aS[o]=A.aS.getX(k)}
     else{P[o*3]=e[0]*x+e[4]*y+e[8]*z+e[12];P[o*3+1]=e[1]*x+e[5]*y+e[9]*z+e[13];P[o*3+2]=e[2]*x+e[6]*y+e[10]*z+e[14]}
     if(arr.normal){const a=A.normal.getX(k),q=A.normal.getY(k),c=A.normal.getZ(k);let nx=N[0]*a+N[3]*q+N[6]*c,ny=N[1]*a+N[4]*q+N[7]*c,nz=N[2]*a+N[5]*q+N[8]*c;const l=1/(Math.hypot(nx,ny,nz)||1);arr.normal[o*3]=nx*l;arr.normal[o*3+1]=ny*l;arr.normal[o*3+2]=nz*l}
     if(arr.color){if(A.color){arr.color[o*3]=A.color.getX(k);arr.color[o*3+1]=A.color.getY(k);arr.color[o*3+2]=A.color.getZ(k)}else{arr.color[o*3]=cr;arr.color[o*3+1]=cg;arr.color[o*3+2]=cb}}
     if(arr.aM){if(A.aM){arr.aM[o*2]=A.aM.getX(k);arr.aM[o*2+1]=A.aM.getY(k)}else{arr.aM[o*2]=em;arr.aM[o*2+1]=me}}
     if(arr.aH)arr.aH[o]=A.aH?A.aH.getX(k):p.h;
     if(arr.uv){arr.uv[o*2]=A.uv.getX(k);arr.uv[o*2+1]=A.uv.getY(k)}
     if(arr.aT){arr.aT[o*3]=A.aT.getX(k)+(p.h>8&&p.h<13&&A.aT.getX(k)<1.5?2*(p.h-8):0);arr.aT[o*3+1]=A.aT.getY(k)*(A.aT.getX(k)%2<.5?Math.hypot(e[4],e[5],e[6]):1);arr.aT[o*3+2]=A.aT.getZ(k)}}
    off+=p.n}
   const at={};for(const[k,s]of spec)at[k]=[arr[k],s];const m=new T.Mesh(geo(at),b.mat);if(tags.length)m.userData.tags=tags;m.castShadow=b.cs;m.receiveShadow=b.kind==='uber'||b.kind==='wall'||b.kind==='plain';m.renderOrder=b.ro;if(b.kind==='wall')m.customDepthMaterial=WALLD;if(b.kind==='flame'||b.kind==='glow')m.userData.fx=true;
   m.geometry.computeBoundingSphere();if(b.kind==='flame'){const O=arr.aO,bs=m.geometry.boundingSphere,bb=new T.Box3();for(let i=0;i<O.length;i+=3)bb.expandByPoint(v3.set(O[i],O[i+1],O[i+2]));bb.getBoundingSphere(bs);bs.radius+=.8}else if(b.kind==='glow')m.geometry.boundingSphere.radius+=1.5;
   out.push(m)}
  return out}
}

/* ---------- particles: one draw call for all of them. Premultiplied blending: a=0 adds light, a=1 covers (smoke, dust) ---------- */
const Parts=(function(){
 const MAX=1000,pos=new Float32Array(MAX*3),colr=new Float32Array(MAX*4),siz=new Float32Array(MAX*2),L=[];
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));g.setAttribute('aC',new T.BufferAttribute(colr,4).setUsage(T.DynamicDrawUsage));g.setAttribute('aS',new T.BufferAttribute(siz,2).setUsage(T.DynamicDrawUsage));g.setDrawRange(0,0);
 const px={value:800};
 const m=new T.ShaderMaterial({uniforms:dkU({px}),transparent:true,depthWrite:false,blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
  vertexShader:DK_V+`attribute vec4 aC;attribute vec2 aS;uniform float px;varying vec4 vC;varying float vK;void main(){vC=aC;vK=aS.y;vDk=position.xz;vec4 q=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*q;gl_PointSize=clamp(aS.x*px/-q.z,1.,220.);}`,
  fragmentShader:DK_F+`varying vec4 vC;varying float vK;void main(){vec2 p=gl_PointCoord*2.-1.;float d=length(p),a;
   if(vK<.5){a=max(0.,1.-d);a=a*a*1.6;}else if(vK<1.5){a=max(0.,1.-abs(p.x)*1.6-abs(p.y)*1.6);a=min(1.,a*3.);}else{a=smoothstep(1.,.25,d)*.75;}
   if(a<.01)discard;gl_FragColor=vec4(vC.rgb*a*(1.-.6*dkAt()),vC.a*a);}`});
 const pts=new T.Points(g,m);pts.frustumCulled=false;pts.renderOrder=6;
 /* o:{x,y,z,vx,vy,vz,life,size,color,grow,g (gravity),drag,solid (0-1),shape 0 glow 1 spark 2 smoke} */
 function emit(o){if(L.length>=Math.min(MAX,Q.parts)){if(o.minor)return;L.shift()}const c=new T.Color(o.color||'#ffffff');L.push({x:o.x,y:o.y,z:o.z,vx:o.vx||0,vy:o.vy||0,vz:o.vz||0,t:0,life:o.life||.6,size:o.size||.05,r:c.r,gg:c.g,b:c.b,grow:o.grow||0,g:o.g||0,drag:o.drag||0,solid:o.solid||0,shape:o.shape||0,delay:o.delay||0})}
 function update(dt){let n=0;for(let i=0;i<L.length;i++){const p=L[i];if(p.delay>0){p.delay-=dt;L[n++]=p;continue}p.t+=dt;if(p.t>=p.life)continue;const k=Math.exp(-p.drag*dt);p.vx*=k;p.vz*=k;p.vy=p.vy*k-p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;if(p.y<.08&&p.vy<0&&p.g>0){p.y=.08;p.vy*=-.35;p.vx*=.6;p.vz*=.6}L[n++]=p}
  L.length=n;let j=0;for(const p of L){if(p.delay>0||j>=MAX)continue;const u=p.t/p.life,f=Math.min(1,u*10)*(1-u*u);pos[j*3]=p.x;pos[j*3+1]=p.y;pos[j*3+2]=p.z;colr[j*4]=p.r*f;colr[j*4+1]=p.gg*f;colr[j*4+2]=p.b*f;colr[j*4+3]=p.solid*f;siz[j*2]=p.size*(1+p.grow*u)*(p.shape===2?1:1-.5*u);siz[j*2+1]=p.shape;j++}
  g.setDrawRange(0,j);g.attributes.position.needsUpdate=g.attributes.aC.needsUpdate=g.attributes.aS.needsUpdate=true}
 return{pts,emit,update,px,clear(){L.length=0},get count(){return L.length}}})();
const R=(a,b)=>a+Math.random()*(b-a);
/* named effects at a point */
const VFX={
 hit(x,y,z,s,c){for(let i=0;i<9;i++){const a=R(0,6.28),v=R(.5,1.7)*s;Parts.emit({x,y,z,vx:Math.cos(a)*v,vy:R(.2,1.5)*s,vz:Math.sin(a)*v,life:R(.18,.42),size:R(.05,.1)*s,color:i%3?(c||'#ffd890'):'#ffffff',shape:1,g:4,drag:1.5})}Parts.emit({x,y,z,life:.16,size:.62*s,color:c||'#ffcf80',grow:.6})},
 magic(x,y,z,s,c){c=c||'#7ad8ff';for(let i=0;i<14;i++){const a=i/14*6.28+R(0,.4),v=R(.3,.9)*s;Parts.emit({x,y,z,vx:Math.cos(a)*v,vy:R(.1,.9),vz:Math.sin(a)*v,life:R(.4,.85),size:R(.05,.11)*s,color:i%4?c:'#ffffff',shape:i%2,g:-.5,drag:2})}Parts.emit({x,y,z,life:.32,size:.95*s,color:c,grow:.5})},
 fire(x,y,z,s){for(let i=0;i<16;i++){const a=R(0,6.28),v=R(.1,.7)*s;Parts.emit({x,y,z,vx:Math.cos(a)*v,vy:R(.4,1.4)*s,vz:Math.sin(a)*v,life:R(.3,.7),size:R(.12,.26)*s,color:['#ff5a1a','#ff9a30','#ffd070'][i%3],g:-.6,drag:2})}
  for(let i=0;i<4;i++)Parts.emit({x:x+R(-.1,.1),y:y+.1,z:z+R(-.1,.1),vy:R(.3,.6),life:R(.7,1.1),size:.3*s,color:'#1a1418',solid:.35,shape:2,grow:1.2,delay:.15,minor:true});Parts.emit({x,y,z,life:.3,size:1.4*s,color:'#ff7a20'})},
 dust(x,y,z,s,c){for(let i=0;i<10;i++){const a=R(0,6.28),v=R(.3,1)*s;Parts.emit({x,y,z,vx:Math.cos(a)*v,vy:R(.1,.5),vz:Math.sin(a)*v,life:R(.45,.95),size:R(.14,.28)*s,color:c||['#4a4258','#5a5068','#3a3246'][i%3],solid:.5,shape:2,grow:1.1,drag:3.4})}
  for(let i=0;i<5;i++){const a=R(0,6.28),v=R(.5,1.3)*s;Parts.emit({x,y,z,vx:Math.cos(a)*v,vy:R(.7,1.7),vz:Math.sin(a)*v,life:R(.4,.7),size:R(.035,.06)*s,color:'#8a7e9c',solid:1,shape:1,g:5,minor:true})}},
 soul(x,y,z,c){for(let i=0;i<12;i++){const a=i*1.05;Parts.emit({x:x+Math.cos(a)*.1,y:y+i*.02,z:z+Math.sin(a)*.1,vx:Math.cos(a+1.5)*.22,vy:R(.5,.95),vz:Math.sin(a+1.5)*.22,life:R(.7,1.3),size:R(.06,.13),color:c||'#a0ffd0',delay:i*.03,drag:.6})}Parts.emit({x,y:y+.1,z,vy:.75,life:1.2,size:.4,color:c||'#a0ffd0'})},
 coins(x,y,z,n){for(let i=0;i<(n||12);i++){const a=R(0,6.28),v=R(.2,.8);Parts.emit({x,y,z,vx:Math.cos(a)*v,vy:R(1.2,2.4),vz:Math.sin(a)*v,life:R(.6,1.1),size:R(.05,.08),color:i%3?'#ffc93a':'#fff0a0',solid:.4,shape:1,g:5.5})}},
 land(x,z,c){for(let i=0;i<20;i++){const a=i/20*6.28,q=Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a))),dx=Math.cos(a)/q*.52,dz=Math.sin(a)/q*.52;Parts.emit({x:x+dx,y:.08,z:z+dz,vx:dx*R(.8,1.8),vy:R(.05,.35),vz:dz*R(.8,1.8),life:R(.35,.7),size:R(.14,.24),color:c||'#564c66',solid:.45,shape:2,grow:1,drag:3})}},
 sparkle(x,y,z,c,n,r){for(let i=0;i<(n||10);i++)Parts.emit({x:x+R(-1,1)*(r||.4),y:y+R(0,.3),z:z+R(-1,1)*(r||.4),vy:R(.25,.9),life:R(.5,1.1),size:R(.05,.1),color:c||'#ffd86a',shape:1,delay:R(0,.35)})}};

/* ---------- arcs: the sweep of a blade, and shockwave rings. Actor-like objects {group,update,done,dispose} ---------- */
const arcMat=(c,op)=>new T.ShaderMaterial({uniforms:{c:{value:new T.Color(c)},k:{value:0},op:{value:op||1}},transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
 vertexShader:'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'varying vec2 u;uniform vec3 c;uniform float k,op;void main(){float h=k*1.35,tr=smoothstep(h-.75,h,u.x)*(1.-smoothstep(h,h+.04,u.x)),e=u.y*u.y;gl_FragColor=vec4((c+e*.6)*tr*e*op*(1.-k*k),1.);}'});
let sweep=null;
function arcGeo(){if(sweep)return sweep;const P=[],U=[],n=18,A=-1.25,B=1.25;for(let i=0;i<n;i++)for(const[a,b]of[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){const u=(i+a)/n,t=A+(B-A)*u,r=b?1:.45;P.push(Math.sin(t)*r,Math.sin(u*PI)*.1*b,Math.cos(t)*r);U.push(u,b)}sweep=new T.BufferGeometry();sweep.setAttribute('position',new T.Float32BufferAttribute(P,3));sweep.setAttribute('uv',new T.Float32BufferAttribute(U,2));return sweep}
function slash(x,y,z,yaw,size,hex,tilt){const m=arcMat(hex||'#fff0d0',1.1),o=new T.Mesh(arcGeo(),m),g=new T.Group();o.scale.setScalar(size);o.rotation.set(0,0,tilt===undefined?(Math.random()<.5?.5:-.5):tilt);g.rotation.y=yaw;g.position.set(x,y,z);g.add(o);o.renderOrder=5;let t=0;
 return{group:g,done:false,update(dt){t+=dt;m.uniforms.k.value=Math.min(1,t/.26);if(t>=.26)this.done=true},dispose(){m.dispose()}}}
let ringG=null;
function ring(x,y,z,r,hex,dur){if(!ringG){ringG=new T.RingGeometry(.72,1,40,1);ringG.rotateX(-PI/2)}const m=new T.MeshBasicMaterial({color:new T.Color(hex||'#ffd890'),transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,toneMapped:false}),o=new T.Mesh(ringG,m),g=new T.Group();g.add(o);g.position.set(x,y,z);o.renderOrder=4;let t=0;dur=dur||.45;
 return{group:g,done:false,update(dt){t+=dt;const u=Math.min(1,t/dur),e=1-(1-u)*(1-u);g.scale.set(.1+r*e,1,.1+r*e);m.opacity=.85*(1-u);if(u>=1)this.done=true},dispose(){m.dispose()}}}

/* ---------- board markings: legal rooms, the invaders' route, empty plots. One mesh for all cells ---------- */
function cellsMesh(cells,N,hex,op,y,style){
 const P=[],U=[],S=[];for(const c of cells){const x=c%N,z=(c/N)|0;for(const[u,v]of QUAD){P.push(x+.5+u*.48,y,z+.5-v*.48);U.push(u,v);S.push((x+z)*.35)}}
 const g=geo({position:[P,3],uv:[U,2],aS:[S,1]}),m=new T.ShaderMaterial({uniforms:{t:time,c:{value:new T.Color(hex)},op:{value:op},st:{value:style||0}},transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
  vertexShader:'attribute float aS;varying vec2 u;varying float s;void main(){u=uv;s=aS;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec2 u;varying float s;uniform float t,op,st;uniform vec3 c;void main(){vec2 a=abs(u);float m=max(a.x,a.y),edge=smoothstep(.8,.97,m),corner=step(.62,min(a.x,a.y)),f;
   if(st<.5)f=.3+.12*sin(t*3.4-s*2.)+edge*.9;else if(st<1.5)f=.35+.35*smoothstep(.6,1.,sin(t*2.6-s*3.)); else f=smoothstep(.9,.96,m)*(.3+.9*corner);
   gl_FragColor=vec4(c*f*op,1.);}`});
 const o=new T.Mesh(g,m);o.renderOrder=2;o.frustumCulled=false;return o}

return{T,col,time,Q,TIERS,setMode,govern,store,coarse,reduced,THEMES,themeOf,theme,themed,H,UBER,WALL,GHOST,HELD,HELDW,WALLD,FLAME,GLOW,DK,uber,patchUber,glowMesh,flameMesh,Batch,Parts,VFX,slash,ring,cellsMesh,geo,R};
})();
