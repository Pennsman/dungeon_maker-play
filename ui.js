'use strict';
/* UI kit used by game.js: icons, rendered card art, haptics, saved runs, settings, title screen, banners.
   Nothing in here touches the rules. Load order: ... render3d, ui, game. */
const UI=(function(){
/* ---------- icons: one sprite, drawn on a 24 grid ---------- */
const S='fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
const ICON={
 menu:`<path ${S} d="M4 7h16M4 12h16M4 17h16"/>`,
 close:`<path ${S} stroke-width="2.8" d="M6 6l12 12M18 6L6 18"/>`,
 check:`<path ${S} stroke-width="3" d="M5 12.5l4.6 4.8L19 7"/>`,
 info:`<circle cx="12" cy="6" r="1.9"/><path ${S} stroke-width="3" d="M10 11h2.2v7M9 18.4h6.4"/>`,
 rotate:`<path ${S} stroke-width="2.6" d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5"/><path d="M20.6 2.6v6.6H14z"/>`,
 undo:`<path ${S} stroke-width="2.6" d="M8 9h7a5 5 0 0 1 0 10h-4"/><path d="M9.6 3.4v11.2L2.6 9z"/>`,
 bin:`<path ${S} d="M4.5 6.5h15M9 6V4h6v2M6.5 6.5l1 13.5h9l1-13.5M10.3 10.5v6M13.7 10.5v6"/>`,
 steps:`<ellipse cx="7.6" cy="8" rx="2.7" ry="4.1" transform="rotate(-10 7.6 8)"/><ellipse cx="8.8" cy="14.8" rx="2" ry="1.9"/><ellipse cx="16.6" cy="11.6" rx="2.7" ry="4.1" transform="rotate(10 16.6 11.6)"/><ellipse cx="15.4" cy="18.4" rx="2" ry="1.9"/>`,
 cards:`<rect x="3.2" y="5.6" width="10.5" height="14.6" rx="2" transform="rotate(-11 8.4 13)" opacity=".55"/><rect x="9.2" y="4.2" width="11" height="15.4" rx="2" transform="rotate(7 14.7 12)"/><path d="M14.9 7.6l1.2 2.7 2.8.5-2.1 2 .4 2.9-2.4-1.5-2.6 1.3.7-2.8-1.9-2.2 2.9-.2z" fill="#2a1c10"/>`,
 coin:`<circle cx="12" cy="12" r="9.2"/><circle cx="12" cy="12" r="6.6" fill="none" stroke="#7a4a08" stroke-opacity=".55" stroke-width="1.5"/><path d="M12 7.8l1.3 2.8 3 .4-2.2 2.1.5 3-2.6-1.4-2.6 1.4.5-3L7.700 11l3-.4z" fill="#7a4a08" fill-opacity=".7"/>`,
 skull:`<path fill-rule="evenodd" d="M12 2.500C6.800 2.500 3.500 6 3.500 10.500c0 2.900 1.300 5 3.300 6.200V20a1.500 1.500 0 0 0 1.500 1.500h7.400a1.500 1.500 0 0 0 1.500-1.500v-3.300c2-1.200 3.300-3.300 3.300-6.200C20.500 6 17.200 2.500 12 2.500zM8.500 13.400a2.200 2.200 0 1 1 0-4.400 2.200 2.200 0 0 1 0 4.400zm7 0a2.200 2.200 0 1 1 0-4.400 2.200 2.200 0 0 1 0 4.400zM12 17l-1.300-2.300h2.600z"/>`,
 swords:`<path d="M3 3l3.800.6L15.500 13l-2 2L4 6.800zM21 3l-3.800.6L8.500 13l2 2L20 6.800z"/><path ${S} stroke-width="2.4" d="M5 13l6 6M19 13l-6 6M7 17l-3.500 3.500M17 17l3.500 3.500"/>`,
 play:`<path d="M7 4.200v15.600a1 1 0 0 0 1.500.9l12.300-7.800a1 1 0 0 0 0-1.700L8.500 3.300A1 1 0 0 0 7 4.200z"/>`,
 skip:`<path d="M3.500 5v14l8-7zM11.500 5v14l8-7z"/><rect x="19" y="5" width="2.600" height="14" rx="1"/>`,
 camera:`<path d="M3 8a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM17.300 10.300L22 7.200v9.600l-4.700-3.100z"/>`,
 gear:`<path fill-rule="evenodd" d="M10.300 2h3.400l.5 2.700 1.900.8L18.400 4l2.400 2.400-1.500 2.300.8 1.900 2.700.5v3.400l-2.700.5-.8 1.900 1.500 2.300-2.400 2.400-2.300-1.500-1.900.8-.5 2.700h-3.400l-.5-2.700-1.900-.8-2.300 1.500-2.400-2.400 1.500-2.300-.8-1.900L1.200 14.500v-3.400l2.700-.5.8-1.900-1.500-2.300L5.600 4l2.300 1.500 1.900-.8zM12 8.400a3.600 3.600 0 1 0 0 7.200 3.600 3.600 0 0 0 0-7.200z"/>`,
 help:`<path ${S} stroke-width="2.800" d="M8 8.500a4 4 0 1 1 5.700 3.600c-1.200.6-1.700 1.300-1.700 2.700"/><circle cx="12" cy="19.300" r="1.800"/>`,
 up:`<path ${S} stroke-width="2.800" d="M6 15l6-6 6 6"/>`,
 bed:`<path d="M2 5.500A1 1 0 0 1 4 5.500V12h7V9a2 2 0 0 1 2-2h5a4 4 0 0 1 4 4v7.500a1 1 0 0 1-2 0V17H4v1.500a1 1 0 0 1-2 0z"/><circle cx="7.300" cy="9" r="2.100"/>`,
 flame:`<path d="M12.600 2c.6 3.600 5.900 5.700 5.900 11.500a6.500 6.500 0 0 1-13 .2c0-2.900 1.500-4.500 2.400-6.300.9 1 1.300 1.700 1.500 2.900C11.300 8.400 12.700 5.600 12.600 2z"/><path d="M12.200 12c1.700 1.600 2.700 2.800 2.700 4.500a2.900 2.900 0 0 1-5.800 0c0-1.800 1.500-2.700 3.100-4.500z" fill="#fff2b0"/>`,
 orb:`<circle cx="12" cy="10.500" r="7.500"/><path d="M6.500 20.500a1 1 0 0 1 1-1.300h9a1 1 0 0 1 1 1.300l-.3 1a1 1 0 0 1-1 .7H7.800a1 1 0 0 1-1-.7z" fill="#e0b040"/><ellipse cx="9.500" cy="7.700" rx="2.300" ry="1.600" fill="#fff" fill-opacity=".75" transform="rotate(-35 9.500 7.700)"/>`,
 grid:`<rect x="3" y="3" width="8" height="8" rx="1.500"/><rect x="13" y="3" width="8" height="8" rx="1.500" opacity=".75"/><rect x="3" y="13" width="8" height="8" rx="1.500" opacity=".75"/><rect x="13" y="13" width="8" height="8" rx="1.500"/>`,
 heart:`<path d="M12 20.800C5.500 15.700 2.500 12.500 2.500 8.600A4.900 4.900 0 0 1 12 6.900a4.900 4.900 0 0 1 9.500 1.700c0 3.900-3 7.100-9.500 12.200z"/>`,
 star:`<path d="M12 2.300l2.900 6.200 6.800.8-5 4.700 1.300 6.700-6-3.300-6 3.300L7.300 14l-5-4.700 6.800-.8z"/>`,
 dice:`<path fill-rule="evenodd" d="M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zm2 3.600a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400zm8 0a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400zm-4 3.700a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400zM8 14a1.700 1.700 0 1 0 0 3.400A1.700 1.700 0 0 0 8 14zm8 0a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400z"/>`,
 map:`<path d="M2.500 5.500l6-2.300 7 2.500 6-2.300v15.100l-6 2.300-7-2.500-6 2.300z" opacity=".55"/><path d="M8.500 3.200l7 2.500v15.100l-7-2.500z"/>`,
 warrior:`<path d="M20.800 2.500l-.7 4.500-9 9.200-2.400-2.400 9.100-9.100z"/><path ${S} stroke-width="2.600" d="M6 11.700l6.300 6.300M8 16l-4.500 4.500"/>`,
 berserker:`<path d="M13.500 3.200c4.600-1.500 7.900 1.700 7.300 7.300-2.200-1.500-4-1.600-5.700-.4l-3.300-3.300c1.300-1.300 1.700-2.300 1.700-3.600z"/><path ${S} stroke-width="2.800" d="M14 10L3.800 20.200"/>`,
 thief:`<path d="M20.500 3.500c-.3 4-1.800 7-6.700 11.300l-2.600-2.600C15.500 7.300 16.500 3.800 20.500 3.500z"/><path ${S} stroke-width="2.600" d="M8.800 11l4.200 4.200M9.700 14.300l-5 5"/>`,
 mage:`<circle cx="16.300" cy="7.300" r="4"/><path ${S} stroke-width="2.600" d="M13 10.800L4 20.500"/><path d="M16.300 0l.9 2.200h-1.800zM22.500 4.200l-1.600 1.600-.9-1.300zM23.700 9.700l-2.300.3.300-1.700z"/>`,
 archer:`<path ${S} stroke-width="2.300" d="M7 3c9.500.6 13.400 4.500 14 14M7 3l14 14" /><path ${S} stroke-width="2" d="M4 20L15.500 8.500"/><path d="M18.800 5.200l-1 5-4-4zM2.500 17l4.500 4.500-4 .5z"/>`,
 healer:`<path d="M9.200 2.500h5.600v6.700h6.700v5.600h-6.700v6.700H9.200v-6.700H2.500V9.200h6.700z"/>`,
 hand:`<path d="M9 11V4.500a1.700 1.700 0 0 1 3.400 0V10l5 1.200c1.700.4 2.600 1.600 2.300 3.300l-.8 4.500c-.3 1.500-1.300 2.500-2.900 2.500h-4.200c-1 0-1.800-.4-2.400-1.200l-4.700-6c-1.200-1.600.7-3.200 2.100-2z"/>`,
 't-beasts':`<ellipse cx="6" cy="10" rx="2.200" ry="3"/><ellipse cx="10" cy="5.800" rx="2.200" ry="3.100"/><ellipse cx="14.500" cy="5.800" rx="2.200" ry="3.100"/><ellipse cx="18.300" cy="10" rx="2.200" ry="3"/><path d="M12.200 11c3 0 6 3.600 6 6.400 0 2-1.500 3-3.200 2.700-1-.2-1.800-.5-2.800-.5s-1.800.3-2.800.5c-1.700.3-3.200-.7-3.200-2.700 0-2.800 3-6.400 6-6.400z"/>`,
 't-undead':`<path fill-rule="evenodd" d="M12 2.500c5 0 8.700 3.400 8.700 8 0 2.700-1.200 4.800-3.200 6.100V20a1.500 1.500 0 0 1-1.500 1.500H8A1.500 1.500 0 0 1 6.500 20v-3.400c-2-1.300-3.200-3.400-3.200-6.100 0-4.600 3.700-8 8.700-8zM8.500 9a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400zm7 0a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400zM12 14l-1.300 2.500h2.600z"/>`,
 't-horde':`<path d="M5 2.200a1 1 0 0 1 2 0v19.300a1 1 0 0 1-2 0z"/><path fill-rule="evenodd" d="M7.500 3.500L21 4.700l-3.300 4.200 3.300 4.300-13.500 1.300zm4.300 3.300a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600zm3.400.2a1.300 1.300 0 1 0 0 2.500 1.300 1.300 0 0 0 0-2.500z"/>`,
 't-dragons':`<path fill-rule="evenodd" d="M2.500 3c3.500.3 6.300 1.500 8.300 3.800L14 5.500l.5 2.700c3.400 1.200 5.800 3.300 7.300 6.400l-2.300 2.700-4.800-.5-1.700 1.500 3 3.200H6c-1.200-5.500.5-8.700 3-11C6.800 8.500 4.500 6.300 2.500 3zm12.800 8l-1 1.900 3 .4z"/>`,
 't-arcana':`<path fill-rule="evenodd" d="M12 1.800l2.700 7.500 7.500 2.700-7.500 2.700L12 22.200l-2.700-7.500L1.800 12l7.500-2.700zm0 7.400a2.800 2.800 0 1 0 0 5.600 2.800 2.800 0 0 0 0-5.600z"/>`,
 't-swarm':`<ellipse cx="12" cy="14.500" rx="4.300" ry="6"/><circle cx="12" cy="6" r="2.900"/><path ${S} stroke-width="1.900" d="M8 12L3.500 9.500M8 15H2.700M8.500 18l-4 3M16 12l4.500-2.500M16 15h5.300M15.500 18l4 3M10.300 4L8 1.800M13.700 4L16 1.800"/>`,
 't-murk':`<path fill-rule="evenodd" d="M12 1.800c1 4.200 7 7.700 7 13a7 7 0 0 1-14 0c0-5.300 6-8.800 7-13zM9 13.500c-1.300 2.700.3 5.200 3 5.300-1.700-1.200-2.500-3-3-5.300z"/>`,
 trophy:`<path d="M7 3h10v2h4v3c0 2.800-1.700 4.500-4.400 4.800A5 5 0 0 1 13.200 15v2.500H16a1 1 0 0 1 1 1V21H7v-2.500a1 1 0 0 1 1-1h2.800V15a5 5 0 0 1-3.400-2.200C4.700 12.500 3 10.800 3 8V5h4zm0 4H5v1c0 1.400.7 2.300 2 2.600zm10 0v3.600c1.300-.3 2-1.200 2-2.600V7z"/>`};
{const d=document.createElement('div');d.style.cssText='position:absolute;width:0;height:0;overflow:hidden';d.setAttribute('aria-hidden','true');
 d.innerHTML='<svg xmlns="http://www.w3.org/2000/svg">'+Object.keys(ICON).map(k=>`<symbol id="i-${k}" viewBox="0 0 24 24"><g fill="currentColor">${ICON[k]}</g></symbol>`).join('')+'</svg>';document.body.prepend(d)}
const ic=(n,cls)=>`<svg class="i i-${n}${cls?' '+cls:''}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
document.querySelectorAll('[data-ic]').forEach(e=>e.insertAdjacentHTML('afterbegin',ic(e.dataset.ic)));

/* ---------- small feedback ---------- */
const store=Look.store,hapOn=()=>store.get('haptics','on')==='on';
const BUZZ={tap:8,place:[14,20,10],no:[18,40,18],hit:18,big:[30,30,45],win:[25,50,25,50,70],lose:[90,50,120]};
let armed=false;addEventListener('pointerdown',()=>{armed=true},{once:true,capture:true});
function buzz(k){if(armed&&hapOn()&&navigator.vibrate)try{navigator.vibrate(BUZZ[k]||8)}catch(e){}}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button');if(b&&!b.disabled)buzz('tap')},true);

/* ---------- rendered art: props, minions and heroes photographed by the 3D engine, one per frame, kept as small JPEGs ---------- */
const art=new Map(),queue=[],DRESS={drake_roost:['#3ac07a',.6,.72],elder_dragon:['#ffc23a',.45,1.15]};let pumping=false;
function shootPlan(p){
 const prop=p.type==='relic'?'relic':R3.hasProp(p.id)?p.id:p.look||p.id;let o;
 if(p.site==='hall')o={w:3,h:1,walls:[0,2],az:.5};else if(p.site==='arrows')o={w:3,h:1,side:0,walls:[0],az:.35};else if(p.site==='deadend')o={w:1,h:1,dir:2,walls:[0,1,3],az:.4};
 else{const d=planDims(p);o={w:Math.max(d.w,d.h),h:Math.min(d.w,d.h),walls:[0,3]}}
 o.plan=prop;o.actors=[];o.zoom=1.25;
 if(p.type==='lair'){const n=Math.min(2,lairSpec(p).n);for(let i=0;i<n;i++){const a=Actors.create(p.k),d=DRESS[p.id];if(d){a.tint(d[0],d[1]);a.group.scale.multiplyScalar(d[2])}
   const big=a.height>.7,x=n>1?(i?1:-1)*o.w*.2:o.w*.12;if(!big)a.group.scale.multiplyScalar(1.35);if(p.k==='drip'){a.awake=false;a.place(x,0,.4,.6)}else a.place(x,o.h/2-(big?.35:.24),.4);o.actors.push(a)}}
 return shoot(o,300,210)}
const shootHero=c=>shoot({w:1,h:1,walls:[],actors:[Actors.createHero(c).place(0,0,.25)],zoom:3.1,el:.2,az:0,floor:false},160,160);
function shoot(o,w,h){try{return R3.snapshot(o,w,h)}finally{for(const a of o.actors||[])a.dispose()}}
function paint(key,url){document.querySelectorAll('[data-art="'+key+'"]').forEach(e=>{e.style.backgroundImage='url('+url+')';e.classList.add('lit')})}
function pump(){if(!queue.length){pumping=false;return}pumping=true;const[key,fn]=queue.shift();let url='';try{url=fn()}catch(e){console.error(e)}art.set(key,url);if(url)paint(key,url);setTimeout(()=>requestAnimationFrame(pump),30)}
function want(key,fn){if(art.has(key))return;art.set(key,'');queue.push([key,fn]);if(!pumping){pumping=true;setTimeout(()=>requestAnimationFrame(pump),60)}}
const artTag=(key,cls,inner)=>{const u=art.get(key);return`<span class="art ${cls||''}${u?' lit':''}" data-art="${key}"${u?` style="background-image:url(${u})"`:''}>${inner||''}</span>`};
const planArt=(p,cls,inner)=>{const key='p-'+p.id;want(key,()=>shootPlan(p));return artTag(key,cls,inner)};
const heroArt=(c,cls,inner)=>{const key='h-'+c;want(key,()=>shootHero(c));return artTag(key,cls,inner)};

/* ---------- saved run ----------
   The save is always the state BEFORE a raid; `sent` says the raid was started. Raids are deterministic, so resuming simply runs it again: closing the app never costs a run and never buys a second try. */
const SAVE_V=1;
function pack(sent){const g=Object.assign({},G,{hist:[],an:undefined,result:null,cur:G.cur&&{tile:G.cur.tile,rot:G.cur.rot},plans:G.plans.map(p=>PLANS[p.id]===p?p.id:p),L:Object.assign({},G.L,{plans:undefined})});return JSON.stringify({v:SAVE_V,sent:!!sent,round:G.run.round,score:G.run.score||0,g})}
function unpack(s){try{const d=JSON.parse(s);if(!d||d.v!==SAVE_V||!d.g||!d.g.run||!Array.isArray(d.g.grid)||d.g.grid.length!==d.g.N*d.g.N)return null;const g=d.g;g.plans=g.plans.map(p=>typeof p==='string'?PLANS[p]:p);if(g.plans.some(p=>!p))return null;g.L.plans=[];g.hist=[];g.result=null;g.cur=g.cur&&mkCur(g.cur.tile,g.cur.rot);return d}catch(e){return null}}
let saveT=0,saving=true;
const save=sent=>{clearTimeout(saveT);if(!saving||!G||!G.run)return;if(sent!==undefined){store.set('run',pack(sent));return}if(G.result)return;saveT=setTimeout(()=>{if(G&&!G.result)store.set('run',pack(false))},250)};
const flush=()=>{if(saving&&saveT&&G&&!G.result){clearTimeout(saveT);saveT=0;store.set('run',pack(false))}};
addEventListener('pagehide',flush);document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
const loadRun=()=>{const s=store.get('run','');return s?unpack(s):null};
const dropRun=()=>{clearTimeout(saveT);saveT=0;store.del('run')};
const best=()=>({score:+store.get('best',0)||0,round:+store.get('bestRound',0)||0});
function record(score,round){const b=best(),nb=score>b.score;if(nb)store.set('best',score);if(round>b.round)store.set('bestRound',round);return nb&&b.score>0}

/* ---------- settings ---------- */
const seg=(key,val,opts)=>`<div class=seg role=group data-set=${key}>${opts.map(([v,n])=>`<button data-v="${v}" class="${v===val?'on':''}" aria-pressed="${v===val}">${n}</button>`).join('')}</div>`;
function settingsHTML(){const m=Look.reduced()?'less':'full';
 return`<div class=set><b>Graphics</b><small>Auto matches your device${Look.Q.mode==='auto'?' (now: '+Look.Q.tier+')':''}</small>${seg('quality',Look.Q.mode,[['auto','Auto'],['low','Low'],['medium','Medium'],['high','High']])}</div>
 <div class=set><b>Motion</b><small>Camera shake, swoops and flashes</small>${seg('motion',m,[['full','Full'],['less','Reduced']])}</div>
 ${navigator.vibrate&&Look.coarse?`<div class=set><b>Vibration</b><small>Small taps when you build and fight</small>${seg('haptics',hapOn()?'on':'off',[['on','On'],['off','Off']])}</div>`:''}`}
function onSetting(e){const b=e.target.closest('[data-v]');if(!b)return false;const k=b.parentElement.dataset.set,v=b.dataset.v;
 if(k==='quality'){Look.setMode(v);R3.applyQuality()}else store.set(k,v);motionClass();return true}
const motionClass=()=>document.documentElement.classList.toggle('calm',Look.reduced());motionClass();

/* ---------- banners, confetti, count-ups ---------- */
function banner(big,small,cls,ms){document.querySelectorAll('.banner').forEach(b=>b.remove());const b=document.createElement('div');b.className='banner '+(cls||'');b.innerHTML=`<b>${big}</b>${small?`<span>${small}</span>`:''}`;b.style.animationDuration=(ms||1900)+'ms';document.body.appendChild(b);setTimeout(()=>b.remove(),ms||1900)}
function confetti(n){if(Look.reduced())return;const box=document.createElement('div');box.className='confetti';const C=['#ffc93a','#ff6a8a','#7ad8ff','#a8ff8a','#c89aff'];let h='';for(let i=0;i<(n||46);i++)h+=`<i style="left:${Math.random()*100}%;background:${C[i%5]};animation-delay:${(Math.random()*.9).toFixed(2)}s;animation-duration:${(1.9+Math.random()*1.4).toFixed(2)}s;--x:${(Math.random()*120-60)|0}px;--r:${(Math.random()*900)|0}deg"></i>`;box.innerHTML=h;document.body.appendChild(box);setTimeout(()=>box.remove(),4400)}
function countUp(root){if(Look.reduced())return;root.querySelectorAll('[data-count]').forEach(e=>{const to=+e.dataset.count,t0=performance.now()+(+e.dataset.wait||150),d=700;e.textContent='0';(function f(){if(!e.isConnected)return;const u=Math.max(0,Math.min(1,(performance.now()-t0)/d));e.textContent=Math.round(to*(1-Math.pow(1-u,3)));if(u<1)requestAnimationFrame(f)})()})}

/* the GPU took the picture away (phones do this to background apps): say so, and offer a reload if it does not come back */
let lostT=0;
R3.onLost=lost=>{let el=document.getElementById('gllost');clearTimeout(lostT);if(!lost){if(el)el.remove();return}if(!el){el=document.createElement('div');el.id='gllost';el.innerHTML='<div><b>Restoring the dungeon…</b></div>';document.body.appendChild(el)}
 lostT=setTimeout(()=>{el.firstChild.innerHTML='<b>The graphics did not come back.</b><p>Your run is saved.</p><button class=cta>Reload</button>';el.querySelector('button').onclick=()=>location.reload()},4000)};
return{ic,buzz,planArt,heroArt,save,loadRun,dropRun,best,record,settingsHTML,onSetting,banner,confetti,countUp,pack,unpack,store,noSave(){saving=false},hold(f){saving=false;try{f()}finally{saving=true}},get saving(){return saving}};
})();
