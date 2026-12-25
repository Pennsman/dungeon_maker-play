'use strict';
/* UI, input and main loop */
const $=s=>document.querySelector(s),ic=UI.ic;
Object.assign(SI,{c:ic('bed'),w:ic('flame'),b:ic('coin'),a:ic('orb')}); // drawn icons instead of emoji, wherever the game shows a stat
const SEED=+new URLSearchParams(location.search).get('seed')||0; // ?seed=N replays one run: no title screen, nothing saved
let hover=null,showRoute=false,runSeed=SEED||randomSeed();

function compFeatures(comp){const c={};const add=k=>c[k]=(c[k]||0)+1;
 for(const k of comp.cells){k.e.forEach(f=>{if(f&&f!=='w'&&FEAT[f])add(FEAT[f].n)});k.s.forEach(x=>{if(x&&DECOR[x])add(DECOR[x].n)})}
 return Object.entries(c).map(([k,n])=>n>1?n+'× '+k:k)}
function describe(tile,rot,comp){
 if(comp){const f=compFeatures(comp);return[`<b>${comp.name}</b>: one piece of ${comp.cells.length} tiles (${comp.w}×${comp.h}).`,f.length?'Holds '+f.join(', ')+'.':'Plain walls and open floor.','Rotate it (R) to fit; every cell must be legal.']}
 const names=['North','East','South','West'],e=rotEdges(tile.e,rot||0),p=[];
 e.forEach((f,d)=>{if(f!==0)p.push(`${names[d]}: ${f==='w'?'plain wall':FEAT[f].n}`)});
 const cnt={};tile.s.forEach(k=>{if(k)cnt[k]=(cnt[k]||0)+1});
 for(const k in cnt)p.push(`Floor: ${cnt[k]>1?cnt[k]+'× ':''}${DECOR[k].n}`);
 return p;
}
/* size + rarity badge on a hand card (composite pieces only) */
function setBadge(sel,item){const el=$(sel);if(!el)return;const c=item&&item.comp;if(!c){el.style.display='none';return}
 const R=RAR[c.rarity||'common'];el.style.display='block';el.style.setProperty('--rar',R.col);el.innerHTML=`<i>▦</i> ${c.w}×${c.h} <em>${c.cells.length} tiles</em><b>${R.n}</b>`}
/* ---- raid preview: vague on purpose (hero families and party count, never exact classes or strength) ---- */
const FAM={};for(const f in CHAINS)CHAINS[f].forEach((c,i)=>FAM[c]={f,i});
const FAMN={warrior:['warrior','warriors',ic('warrior')],berserker:['berserker','berserkers',ic('berserker')],thief:['thief','thieves',ic('thief')],mage:['mage','mages',ic('mage')],archer:['archer','archers',ic('archer')],healer:['healer','healers',ic('healer')]};
function raidInfo(w){const cnt={};let vets=false,split=0;
 for(const p of w.parties){if(p.split)split++;for(const c of p.heroes){const f=FAM[c]||{f:'warrior',i:0};cnt[f.f]=(cnt[f.f]||0)+1;if(f.i>0)vets=true}}
 const area=[...new Set(w.parties.flatMap(p=>p.heroes).filter(c=>HERO_CLASS[c]&&HERO_CLASS[c].aoe).map(c=>HERO_CLASS[c].name+' ('+HERO_CLASS[c].aoe.name.toLowerCase()+')'))];
 return{area,parties:w.parties.length,split,vets,list:Object.entries(cnt).map(([f,n])=>FAMN[f][2]+' '+n+' '+FAMN[f][n>1?1:0])}}
function raidHTML(w){const r=raidInfo(w);return`<b>${r.parties} part${r.parties>1?'ies':'y'}</b>${r.split?' (one splits up to loot alone)':''}: ${r.list.join(', ')}${r.vets?'. Seasoned veterans among them.':'.'}${r.area.length?`<br>Area attacks: ${r.area.join(', ')}. Deadly to packs, weak against one big monster.`:''}`}
function raidParties(w){/* ---- heroes: levels ---- named heroes: name, level, class family icon and abilities (hover: what it does); a legend of every ability in the wave */
 if(typeof Heroes!=='undefined'&&w.parties.every(p=>p.hs)){const seen=new Set(),AB=Heroes.AB;
  const rows=w.parties.map(p=>`<div class=ls><b>${cap(p.name)}</b>${p.split?' <span class=dim>(splits up)</span>':''}<br>`+p.hs.map(h=>{h.ab.forEach(a=>seen.add(a));
   return`${FAMN[(FAM[h.cls]||{f:'warrior'}).f][2]} <b>${h.name}</b> <b style="color:var(--gold)">L${h.lvl}</b>${h.vet?' '+ic('star'):''}${h.ab.length?' <small class=dim>'+h.ab.map(a=>`<span title="${AB[a].desc}">${AB[a].name}</span>`).join(', ')+'</small>':''}`}).join('<br>')+`</div>`).join('');
  return rows+(seen.size?`<div class=ls><small class=dim>${[...seen].map(a=>'<b>'+AB[a].name+'</b>: '+AB[a].desc).join(' · ')}</small></div>`:'')}
 return w.parties.map(p=>{const cnt={};for(const c of p.heroes){const f=(FAM[c]||{f:'warrior'}).f;cnt[f]=(cnt[f]||0)+1}
 return`<div class=ls><b>${cap(p.name)}</b>${p.split?' <span class=dim>(splits up)</span>':''} ${Object.entries(cnt).map(([f,n])=>FAMN[f][2]+(n>1?'×'+n:'')+' '+FAMN[f][n>1?1:0]).join(', ')}</div>`}).join('')}
/* loot at stake right now (mirrors core.js simulate): props in hero-reachable rooms + lair hoards + the vault */
function lootStat(){const A=G.an;let t=0;for(const r of A.rooms)if(r.hero)t+=r.b*LOOT_UNIT;
 for(const pl of G.placed){const p=G.plans[pl.pi];if(p.type!=='lair')continue;const r=A.rooms[A.roomOf[pl.rect.y*G.N+pl.rect.x]];if(r&&r.hero)t+=lairHoard(p)*LOOT_UNIT}
 {const ph=phylacteries();for(const q of A.relics)if(q.active&&!ph.has(q.cell)/* smashed, never stolen */)t+=PLANS[q.id].loot*LOOT_UNIT}
 for(const pl of G.placed){const p=G.plans[pl.pi],r=A.rooms[A.roomOf[pl.rect.y*G.N+pl.rect.x]];if(p.idol&&r&&r.hero)t+=p.idol*LOOT_UNIT}
 for(const pl of G.placed){const r=A.rooms[A.roomOf[pl.rect.y*G.N+pl.rect.x]];if(!r||!r.hero)continue;const c=perkIds(pl);
  if(c.includes('perk_doomsday_orb'))t+=300;if(G.plans[pl.pi].idol&&c.includes('perk_double_idol'))t+=50} // Do Not Touch Orb, Jeweled Monkey
 t+=G.L.vault!==undefined?G.L.vault:80;return{total:t,limit:Math.round(t*G.L.maxLoss)}}
/* top-bar meter: gold still in the dungeon, the least you must keep to win, and (during a raid) the gold the raiders hold, in red */
function setLootMeter(total,captured,maxLoss,live){const f=$('#lmfill'),u=$('#lmlim'),t=$('#lmtxt'),m=$('#lootm');if(!f)return;
 const left=Math.max(0,total-captured),rem=total>0?left/total:1,keep=total>0?Math.floor(total*Math.max(0,1-maxLoss+.002))+1:0;
 f.style.width=(rem*100)+'%';f.classList.toggle('low',left<keep&&total>0);u.style.left=(Math.max(0,1-maxLoss)*100)+'%';
 t.innerHTML=`${ic('coin')}<b>${Math.round(left)}g</b>${t.clientWidth>(String(Math.round(left))+keep).length*8+(live&&captured>0?128:86)?`<span style="opacity:.85">· keep ${keep}g</span>`:''}`+(live&&captured>0?`<em>−${Math.round(captured)}</em>`:'');
 m.title=`${Math.round(left)}g of loot in your dungeon. Keep at least ${keep}g to win.`+(live?` The raiders have captured ${Math.round(captured)}g.`:'')}
function updateHud(){
 $('#hround').textContent=(innerWidth<380?'R':'Round ')+G.run.round;$('#hgold').textContent=G.run.gold;
 $('#hgold').parentElement.title=`Gold carried over: every ${CAMP.tileCost}g buys one extra tile for a later round`;
 const R=!invading&&G.result&&G.result.summary;
 if(R)setLootMeter(R.lootTotal,R.lootStolen,R.maxLoss,true);else setLootMeter(lootStat().total,0,G.L.maxLoss,false)}
function needText(){return''}
function row(icon,title,sub,ok){return`<li class="${ok?'ok':''}"><span class=ic>${icon}</span><div><b>${title}</b><small>${sub}</small></div><span class=chk>${ok?'✓':'○'}</span></li>`}
let selPlan=null,invading=false;
let selAnchor=null; // the placed lair (its pi) whose coffin or phylactery is being chosen
const anchorName=p=>p.anchor==='relic'?'phylactery':'coffin',canMove=pi=>{const q=planPlaced(pi);return!!q&&anchorOf(q).length>1};
function pickAnchor(pi){if(invading||!canMove(pi))return;selPlan=null;selPerk=null;closeRoom();selAnchor=selAnchor===pi?null:pi;refreshCursor();updateUI()}
let selPerk=null,perkPt=null; // perk card being placed (its uid), and where the pointer was last (picks between two doors of one tile)
/* can the player still add to this room: an open side facing an empty cell they can build on (the map edge and the stairs give no room) */
const canGrow=r=>r.cells.some(c=>G.grid[c].e.some((f,d)=>{const x=c%G.N+DIRS[d][0],y=((c/G.N)|0)+DIRS[d][1];return f===0&&!maskAt(x,y)&&!G.grid[y*G.N+x]}));
/* the room a plan would most likely go into (best fit so far): what its card counts have/need against, and what gets lit up.
   A room that cannot take it (see canHost) never counts, nor does a finished room unless the plan can go there as it is. */
function bestRoom(p,i){
 const d=planDims(p),A=G.an,ready=new Set(planTargets(i).map(t=>t.room));let best=null,bs=-1e9;
 for(const r of A.rooms){if(!canHost(A.hosts[r.id],p)||!(canGrow(r)||ready.has(r.id)))continue;const f=r.pfit[i];
  const sc=(f.rect?4:0)+SKEYS.reduce((t,k)=>t+(d.need[k]?Math.min(1,r[k]/d.need[k]):0),0)+Math.min(1,r.cells.length/(d.w*d.h))*.5;
  if(sc>bs){bs=sc;best=r}}
 return best}
/* '3 skeletons (+1 per 2 extra tiles, max 6) · next in 1 more tile': minions this lair gives in that room (pfit[pi].count), the growth rule, and how close the next one is */
function packText(p,i,room){
 const open=room?room.open:0,n=room&&room.pfit[i]?room.pfit[i].count||minionCount(p,open||undefined):minionCount(p);
 let more=0;if(open)for(let t=1;t<=30;t++)if(minionCount(p,open+t)>n){more=t;break}
 return`${n} ${minName(p.k,n).toLowerCase()} (${growthText(p)})`+(open&&more?` · next in ${more} more tile${more>1?'s':''}`:open&&n>=growthRule(p).max?' · full':'')}
function planRows(p,i){
 const d=planDims(p),best=bestRoom(p,i);
 const rows=[{ok:!!(best&&best.pfit[i].rect),sp:1,ic:ic('grid'),txt:sizeText(p),cur:best?(p.site?'none yet':best.cells.length+(best.cells.length===1?' tile':' tiles')):'no room'}];
 for(const k of SKEYS)if(d.need[k]){const have=best?best[k]:0;rows.push({ok:have>=d.need[k],ic:SI[k],txt:SN[k],cur:have+'/'+d.need[k]})}
 const bar=best&&best.pfit[i].bar||planBar(p);if(bar)rows.push({ok:false,bar:1,ic:ic('info'),txt:bar,cur:''}); // one dragon per dungeon, a relic for the Lich, a second room for the coffin
 return rows}
/* offer card: picture, name and requirements only (have/need for the resources, shape for the space) */
function planCard(p,i){
 const tg=planTargets(i).length,R=RAR[p.rarity||'common'];
 const req=planRows(p,i).filter(q=>!q.bar).map(q=>`<span class="${q.ok?'ok':''}" title="${q.txt}">${q.ic}${q.sp?q.txt.replace(/ space| \(.*\)/g,''):q.cur}</span>`).join('');
 return`<li role=button tabindex=0 style="--rar:${R.col}" class="plan ${tg?'ready':''} ${selPlan===i?'sel':''}" data-pi="${i}" title="${p.desc||''}">${UI.planArt(p,'',`<span class=emo>${planIcon(p)}</span>`+(themeOf(p)?`<span class=thb style="--th:${themeOf(p).col}" title="${themeOf(p).n}">${ic('t-'+themeOf(p).id)}</span>`:''))}<b>${planName(p)}</b><div class=rqs>${req}</div></li>`}
/* what the held tile adds to a room, shown down the left of its preview */
function tileStats(cur){
 const t={c:0,w:0,b:0,a:0},add=o=>{if(o)for(const k of SKEYS)t[k]+=o[k]||0};
 for(const c of cur?cur.comp?cur.comp.cells:[cur.tile]:[]){c.s.forEach(k=>{if(k)add(DECOR[k])});c.e.forEach(f=>{if(f&&FEAT[f])add(FEAT[f])})}
 return SKEYS.filter(k=>t[k]).map(k=>`<span title="${SN[k]}">${SI[k]}${t[k]}</span>`).join('')}
/* the drawer behind the tab above the offer: everything about each plan */
/* the enemy type of a lair: drawn icon and name; the ability in one line */
const themeOf=p=>p.type==='lair'?Enemies.kindInfo(p.k).theme:null;
const themeTag=p=>{const t=themeOf(p);return t?`<span class=theme style="--th:${t.col}">${ic('t-'+t.id)}${t.n}</span>`:''};
/* how far each enemy type is open: its lairs in the dungeon, and what the next rarity still needs */
function typeRows(){const RO=['common','uncommon','rare','epic','legendary'],ids=CAMP.stdPlans.concat(POOL);
 const rows=Object.keys(Enemies.THEMES).map(th=>{const n=lairsOf(th,9);if(!n)return'';const t=Enemies.THEMES[th],own=ids.map(id=>PLANS[id]).filter(p=>typeOfPlan(p)===th),steps=RO.map((r,i)=>{const p=own.find(p=>p.rarity===r);if(!p)return'';const k=typeLack(p);return`<span class="tstep${k?'':' on'}" style="--rar:${RAR[r].col}" title="${k?k+' more lower '+t.n+' lair'+(k>1?'s':''):'can be dealt'}">${RAR[r].n}${k?` <em>${k} more</em>`:''}</span>`}).join('');
  return`<div class=trow2><span class=theme style="--th:${t.col}">${ic('t-'+th)}${t.n}</span>${steps}</div>`}).join('');
 return`<div class=tunlock><b>Rarer creatures</b><p>Lairs of one type open that type's rarer ones: 1 lower lair for uncommon, 2 for rare, 3 for epic, 4 for legendary. Every common or uncommon lair also makes all rare cards likelier.</p>${rows}</div>`}
const abilityOf=p=>p.type==='lair'?Enemies.kindInfo(p.k).about:'';
function planDetail(p,i){
 const R=RAR[p.rarity||'common'],best=bestRoom(p,i),sp=p.type==='lair'&&lairSpec(p);
 const eff=sp?`${sp.hp} HP · ${sp.atk} attack each<br><span class=pack>${packText(p,i,best)}</span>${abilityOf(p)?`<br>${abilityOf(p)}`:''}${p.element?`<br>${Enemies.elementText(p.element)}`:''}`:p.desc;
 const req=planRows(p,i).map(q=>`<small class="rq ${q.ok?'ok':'no'}">${ic(q.ok?'check':'close')}<span>${q.ic} ${q.txt}</span><em>${q.sp&&q.ok?'':q.cur}</em></small>`).join('');
 return`<div class=pdet style="--rar:${R.col}">${UI.planArt(p)}<div><b>${planName(p)}</b> <small style="color:${R.col}">${{lair:'Lair',buff:'Buff',trap:'Trap',prison:'Prison',relic:'Relic'}[p.type]}${p.rarity&&p.rarity!=='common'?' · '+R.n:''}</small> ${themeTag(p)}<p>${eff}</p>${req}</div></div>`}
function foesHTML(w){
 const r=raidInfo(w);
 return w.parties.map(p=>`<h4>${cap(p.name)}${p.split?' <small>(splits up to loot alone)</small>':''}</h4>`+(p.hs||p.heroes.map(c=>({cls:c}))).map(h=>{const C=HERO_CLASS[h.cls]||{name:h.cls};
  return`<div class=foe>${UI.heroArt(h.cls)}<div><b>${h.name||C.name}</b> <span class=r>${h.lvl?'Level '+h.lvl+' '+C.name:''}${h.vet?' · '+ic('star')+' veteran':''}</span>${h.hp?`<small>${ic('heart')} ${Math.round(h.hp)} HP · ${Math.round(h.atk*10)/10} attack${C.aoe?' · '+C.aoe.name:''}</small>`:''}${(h.ab||[]).map(a=>`<small><em>${Heroes.AB[a].name}</em>: ${Heroes.AB[a].desc}</small>`).join('')}</div></div>`}).join('')).join('')+(r.area.length?`<p>Area attacks are deadly to packs, weak against one big monster.</p>`:'')}
function setDrawer(open){if(open)closeRoom();$('#drawer').classList.toggle('open',open);$('#dbody').inert=!open;$('#dtab').setAttribute('aria-expanded',open)}
let tileInfo=false,noteOff='';
function updateUI(){
 if(selPerk!==null&&!perkTargets(selPerk).length)selPerk=null;if(selAnchor!==null&&(selPlan!==null||selPerk!==null||!canMove(selAnchor)))selAnchor=null;
 const a=G.an,L=G.L;let h='';
 G.plans.forEach((p,i)=>{if(!planPlaced(i))h+=planCard(p,i)}); // the offer: built plans leave the list (tap their room on the map to inspect them)
 if($('#contract').dataset.h!==h){ // rebuilt only when it changed, so the cards do not deal themselves again on every tap
  const c=$('#contract'),key=G.run.round+':'+G.plans.map((p,i)=>planPlaced(i)?'':p.id).join();c.dataset.h=h;c.innerHTML=h;if(c.dataset.key===key)c.querySelectorAll('.plan').forEach(e=>{e.style.animationDuration='.01s,1.9s'});c.dataset.key=key}
 $('#dbody').innerHTML=G.plans.map((p,i)=>planPlaced(i)?'':planDetail(p,i)).join('')+typeRows();
 $('#foes').innerHTML=foesHTML(L.wave);
 if(invading){setDrawer(false);$('#foes').hidden=true}
 UI.save();
 document.querySelectorAll('#contract .plan').forEach(li=>{li.onclick=()=>pickPlan(+li.dataset.pi);li.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();li.click()}}});
 {const hs=L.wave.parties.flatMap(p=>p.heroes),n=hs.length>4?3:hs.length;$('#nextraid').innerHTML=hs.slice(0,n).map(c=>UI.heroArt(c)).join('')+(hs.length>n?`<small>+${hs.length-n}</small>`:'')}
 $('#deckinfo').textContent=`${G.deck.length+(G.cur?1:0)} tile${G.deck.length+(G.cur?1:0)===1?'':'s'}`;
 $('#deckinfo').title=`This round's tiles hold ${lootText(L.lootRange)} of loot`;
 $('#tstats').innerHTML=tileStats(G.cur);$('#tturn').textContent=G.cur?'':'All tiles placed';$('#binfo').hidden=!G.cur;$('#binfo').classList.toggle('on',tileInfo);
 document.body.classList.toggle('raid',invading);
 let t=G.cur?coach():'<b>No tiles left.</b> Send the invaders when you are ready.';
 $('.btns').classList.toggle('wait',!G.cur&&!G.hist.length);$('#brot').disabled=$('#bdis').disabled=!G.cur;$('#bundo').disabled=!G.hist.length;
 if(G.recalled.length){t='<span class=no>'+G.recalled.join(', ')+' lost its room. The offer it came from is back.</span><br>'+t;G.recalled=[]}
 if(G.perkLost&&G.perkLost.length){t='<span style="color:var(--gold)"> '+G.perkLost.join(', ')+' went back to your perk cards.</span><br>'+t;G.perkLost=[]}
 if(selPlan!==null)t='<span class=yes>Choose a highlighted room for '+planName(G.plans[selPlan])+'. Tap the card again to cancel.</span>';
 if(selAnchor!==null){const p=G.plans[selAnchor];t='<span class=yes>'+(p.anchor==='relic'?'Tap the relic that becomes the phylactery':'Tap a lit tile for the coffin, the farther away the better')+'. Tap anywhere else to leave it where it is.</span>'}
 if(selPerk!==null)t=''; // the perk bar says it
 if(G.found){const p=PLANS[G.found];t='<span class=yes>You claimed the <b>'+p.name+'</b>: '+p.desc+'</span><br>'+t}
 if(t===noteOff)t='';else noteOff=''; // a note the player tapped away stays away until it changes
 $('#tiledesc').dataset.note=t;
 if(tileInfo&&G.cur){const d=describe(G.cur.tile,G.cur.rot,G.cur.comp);t=(d.length?d.join('<br>'):'Open floor.')+(t?'<br>'+t:'')}
 $('#tiledesc').innerHTML=t;
 updatePerkUI();
 updateHud();
 const st=invading?'busy':G.result?(G.result.win?'next':'over'):'send';
 $('#bsend2').innerHTML=st==='busy'?'The raid is under way':st==='send'?(shopPending()?ic('cards')+'Perk shop':ic('swords')+'Send invaders'):st==='next'?ic('play')+'Round '+(G.run.round+1):ic('rotate')+'New run';
 $('#bsend2').classList.toggle('calm',st==='send'&&!!G.cur&&!shopPending());$('#bsend2').classList.toggle('call',st!=='busy'&&!(st==='send'&&!!G.cur&&!shopPending()));
 $('#bsend2').disabled=invading;
 setBadge('#bdgCur',G.cur);setBadge('#bdgNext',G.deck.length?mkCur(G.deck[0],0):null);
}
/* first run only: one hint at a time, derived from what is on the board. Done for good after the first raid */
function coach(){
 if(UI.store.get('tut','')==='done'||G.run.round>1||G.result||selPerk!==null)return'';const tip=(i,t)=>`<div class=coach>${ic(i)}<span>${t}</span></div>`;
 const built=G.grid.filter(Boolean).length-G.L.start.length;
 if(G.plans.some((p,i)=>!planPlaced(i)&&planTargets(i).length)&&!G.placed.length)return tip('bed','<b>A room is ready.</b> Tap a glowing plan, then the lit room.');
 if(built<1)return tip('hand','<b>Drag your tile</b> onto the map next to the entrance, then tap it to place it.');
 if(built<2)return tip('rotate','Tap the tile card to <b>turn it</b>. Open edges join into one bigger room.');
 if(built<4)return tip('grid','Keep growing the room until a plan <b>glows</b>.');
 return''}
function pickPlan(i){
 if(invading)return;selPerk=null;selAnchor=null;tileInfo=false;
 if(planPlaced(i)){if(recallPlan(i)){selPlan=null;afterChange()}return}
 if(selPlan===i)selPlan=null;else if(planTargets(i).length)selPlan=i;else{selPlan=null;UI.buzz('no');showBestRoom(i)}
 refreshCursor();updateUI()}
/* a plan with nowhere to go yet: "build this out for that plan" */
function showBestRoom(i){
 const r=bestRoom(G.plans[i],i);if(!r)return;
 const xs=r.cells.map(c=>c%G.N),zs=r.cells.map(c=>(c/G.N)|0),mid=v=>(Math.min(...v)+Math.max(...v)+1)/2;
 closeRoom();R3.focusOn(mid(xs),mid(zs));R3.flashCells(r.cells)}
function targetAt(h){if(selPlan===null||!h)return null;const rid=G.an.roomOf[h.y*G.N+h.x];return planTargets(selPlan).find(t=>t.room===rid)||null}
/* a composite piece is held by its middle cell: the hovered cell is (about) the centre of the piece */
function anchor(h){const c=G.cur&&G.cur.comp;return c?{x:h.x-((c.w-1)>>1),y:h.y-((c.h-1)>>1)}:h}
function canAct(h){if(!h)return false;if(selAnchor!==null)return anchorOf(planPlaced(selAnchor)).includes(h.y*G.N+h.x);if(selPerk!==null)return!!perkAt(h);if(selPlan!==null)return!!targetAt(h);if(!G.cur||G.grid[h.y*G.N+h.x])return false;const a=anchor(h),r=previewCur(a.x,a.y);return r.ok&&r.cells.some(c=>c.x===h.x&&c.y===h.y)}
function doAct(h){if(!h||invading)return;if(selAnchor!==null){const pi=selAnchor;selAnchor=null;moveAnchor(pi,h.y*G.N+h.x);UI.buzz('place');afterChange();return}if(selPerk!==null){const t=perkAt(h);if(t&&placePerk(selPerk,t)){selPerk=null;afterChange()}}else if(selPlan!==null){const t=targetAt(h);if(t&&playPlan(selPlan,h.y*G.N+h.x)){const pi=selPlan;selPlan=null;if(G.plans[pi]&&G.plans[pi].anchor&&canMove(pi))selAnchor=pi;afterChange()}}else doPlace(h)}
/* why the held tile cannot go somewhere: said only once the player tries, and naming what is in the way */
function roomInfo(){$('#placehint').innerHTML=''} // moving on clears the last refusal
const shortName=n=>n.replace(/ \(.*\)/,'').toLowerCase();
const doorName=f=>edgeClass(f)==='s'?'secret door':'door';
const furnitureBy=(s,d)=>{const i=SLOT_EDGE[d].find(i=>s&&s[i]);return i===undefined?null:shortName(DECOR[s[i]].n)};
function edgeProblem(c,d){
 const a=c.e[d],nx=c.x+DIRS[d][0],ny=c.y+DIRS[d][1];
 if(maskAt(nx,ny)===STAIRS)return`Your ${doorName(a)} would open onto the entrance stairs.`;
 const nt=G.grid[ny*G.N+nx];if(!nt)return'';
 const nd=(d+2)%4,b=nt.e[nd],r=meetAt(c.x,c.y,d,a,c.s);
 if(r==='door')return'The trap on the next tile needs its walls: no door can be cut into them.';
 if(r==='slits')return'The arrow slits on the next tile need plain wall there.';
 if(r==='deadend')return'The boulder on the next tile needs that side open to roll out.';
 if(r)return'The entrance tile cannot have a door.';
 const mine=isDoorEdge(a),door=mine?'your '+doorName(a):'the '+doorName(b)+' on the next tile',other=mine?b:a; // other = the side the door has to be cut through
 if(isDoorEdge(other))return`A ${doorName(a)} cannot meet a ${doorName(b)}.`;
 if(other!==0&&other!=='w')return`The ${shortName(FEAT[other]?FEAT[other].n:other)} ${mine?'on the next tile':'on this tile'} is in the way of ${door}.`;
 const here=furnitureBy(c.s,d),there=furnitureBy(nt.s,nd);
 if(here)return`The ${here} on this tile is in the way of ${door}.`;
 if(there)return`The ${there} on the next tile is in the way of ${door}.`;
 return`A wall is in the way of ${door}.`}
function placeProblem(h){
 const a=anchor(h),r=previewCur(a.x,a.y);if(r.ok)return'';
 if(r.blocked){
  for(const c of r.cells){if(maskAt(c.x,c.y)===STAIRS)return'The entrance stairs are in the way.';if(maskAt(c.x,c.y))return'That would hang off the edge of the map.'}
  return'Another tile is in the way.'}
 for(const q of r.bad){const t=edgeProblem(r.cells.find(c=>c.x===q.x&&c.y===q.y),q.d);if(t)return t}
 return'That does not fit here.'}
function tryFail(h){
 if(!h||invading||!G.cur||selPlan!==null||selPerk!==null||canAct(h))return;
 const t=placeProblem(h);if(t){$('#placehint').innerHTML='<span class=no>'+t+'</span>';UI.buzz('no')}}
/* ---- room popup: tap a room on the map. Compact card (what is built, minions, comfort/warmth/loot/artifacts, mini checklist) with an (i) button for details ---- */
let selRoomCell=-1,infoOpen=false,pop=null;
const popRid=()=>selRoomCell>=0&&G&&G.an&&G.grid[selRoomCell]?G.an.roomOf[selRoomCell]:-1;
function openRoom(cell){selRoomCell=cell;infoOpen=false;buildPop();refreshCursor()}
function closeRoom(){if(selRoomCell<0)return;selRoomCell=-1;buildPop();refreshCursor()}
const roomPlans=rid=>G.an.hosts[rid]||[]; // what is built in a room: [], one plan, or a lair + a trap
function buildPop(){
 const rid=invading?-1:popRid();
 if(rid<0){selRoomCell=-1;if(pop){pop.remove();pop=null}return}
 if(!pop){pop=document.createElement('div');pop.id='rpop';document.body.appendChild(pop);
  pop.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a;
   if(a==='x')closeRoom();else if(a==='i'){infoOpen=!infoOpen;buildPop()}
   else if(a==='take'){if(recallPlan(+b.dataset.pi)){selPlan=null;afterChange()}}
   else if(a==='anchor')pickAnchor(+b.dataset.pi);
   else if(a==='perk'){if(removePerk(+b.dataset.uid)){selPerk=null;afterChange()}}
   else if(a==='plan'){const pi=+b.dataset.pi;closeRoom();pickPlan(pi)}})}
 const r=G.an.rooms[rid],built=roomPlans(rid),two=built.length>1;
 const stats=SKEYS.map(k=>`<span class="sv${r[k]?'':' z'}" title="${SN[k]}">${SI[k]}<b>${r[k]}</b></span>`).join('');
 const tools=`<button data-a=i class="pbtn${infoOpen?' on':''}" title="Details" aria-label="Details">${ic('info')}</button><button data-a=x class=pbtn title="Close" aria-label="Close">${ic('close')}</button>`;
 const can=G.plans.map((q,i)=>i).filter(i=>!planPlaced(i)&&planTargets(i).some(t=>t.room===rid));
 const canRow=label=>`<div class=pm><span>${label}</span>${can.map(i=>`<button data-a=plan data-pi=${i} title="${planName(G.plans[i])}" aria-label="${planName(G.plans[i])}">${UI.planArt(G.plans[i])}</button>`).join('')}</div>`;
 const take=(pl,label)=>`<div class=pa><button data-a=take data-pi=${pl.pi}> Take back${label}</button></div>`;
 let h='',body='',det='';
 built.forEach((pl,n)=>{
  const p=G.plans[pl.pi],R=RAR[p.rarity||'common'],sp=p.type==='lair'&&lairSpec(p,r.open);
  const title=`${UI.planArt(p,'pic',`<span class=emo>${planIcon(p)}</span>`)}<div class=pt><b>${planName(p)}</b><small style="color:${R.col}">${{lair:'Lair',buff:'Buff',trap:'Trap',prison:'Prison',relic:'Relic'}[p.type]}${p.rarity&&p.rarity!=='common'?' · '+R.n:''}</small> ${themeTag(p)}</div>`;
  if(n)body+=`<div class="ph ph2">${title}</div>`;else h=`<div class=ph>${title}${tools}</div>`;
  body+=sp?`<div class=pm title="Minions living here"><b>${sp.n} ${minName(p.k,sp.n)}</b><span>${sp.hp} HP · ${sp.atk} atk${sp.n>1?' each':''}</span><span class=pack>${packText(p,pl.pi,r)}</span></div>`:`<div class=pm><span>${p.desc}</span></div>`;
  const d=planDims(p),rows=[{ok:true,ic:ic('grid'),txt:p.site==='hall'&&p.perTile/* enemies: Closing Walls has dps, not perTile */?'hallway '+Math.max(pl.rect.w,pl.rect.h)+' tiles long ('+p.perTile*Math.max(pl.rect.w,pl.rect.h)+' damage)':sizeText(p)}];for(const k of SKEYS)if(d.need[k]){const ok=r[k]>=d.need[k];rows.push({ok,ic:SI[k],txt:SN[k]+' '+r[k]+'/'+d.need[k],cur:r[k]+'/'+d.need[k]})}
  body+=`<div class=pr>${rows.map(q=>`<small class="rq ${q.ok?'ok':'no'}">${ic(q.ok?'check':'close')}<span>${q.ic} ${q.txt}</span></small>`).join('')}</div>`;
  body+=cardsOn(pl).map(c=>perkLine(c,'')).join('');
  if(two)body+=take(pl,' '+planName(p));
  det+=`<p>${two?'<b>'+planName(p)+':</b> ':''}${p.type==='lair'?'Houses '+(sp.n>1?sp.n+' ':'a ')+minName(p.k,sp.n).toLowerCase()+' that '+(MIN[p.k].type==='beast'?'never leave this room, unless a hero opens one of its doors and is there':'defend this room and any room joined by a door or secret door.'):p.desc}${abilityOf(p)?' '+abilityOf(p):''}</p><p class=dim>${p.prop||(MIN[p.k]||{}).prop||''}</p>`});
 if(!built.length){
  h=`<div class=ph><span class=pic>${ic(r.entrance?'swords':'grid')}</span><div class=pt><b>${r.entrance?'Entrance room':'Empty room'}</b><small>${r.cells.length} tiles</small></div>${tools}</div>`;
  body=can.length?canRow('Can host:'):`<div class=pm><span class=dim>No room plan fits here yet.</span></div>`;
  det=`<p>${Object.keys(MIN).filter(k=>G.plans.some((p,i)=>p.k===k&&!planPlaced(i))).map(k=>{const f=r.fit[k],m=MIN[k];return`<b>${m.name}</b>: `+(f.ok?'<span class=yes>fits</span>':'<span class=no>'+(!f.rect?'needs '+m.w+'×'+m.h+' open space':'needs '+f.lack.map(x=>SN[x]+' ≥'+m.need[x]).join(', '))+'</span>')}).join('<br>')}</p>`}
 else if(can.length)body+=canRow('Can also host:'); // a lair still has room for a trap, and the other way round
 for(const pl of G.placed){const p=G.plans[pl.pi];if(!p.anchor||pl.at===undefined||G.result)continue;const here=G.an.roomOf[pl.at]===rid,own=built.includes(pl);if(!here&&!own)continue;
  const what=p.anchor==='relic'?(here?`<b>${PLANS[G.grid[pl.at].relic].name}</b> is the Lich's phylactery: heroes who find it smash it`:`Its phylactery is the <b>${PLANS[G.grid[pl.at].relic].name}</b>`):here?'The <b>Vampire\'s coffin</b> stands here':'Its coffin stands in another room';
  body+=`<div class="pm panchor"><span>${what}</span>${canMove(pl.pi)?`<button data-a=anchor data-pi=${pl.pi}>${p.anchor==='relic'?'Choose relic':'Move coffin'}</button>`:''}</div>`}
 if(built.some(pl=>typeOfPlan(G.plans[pl.pi])==='dragons')&&dragonEl())body+=`<div class=pm><span>${Enemies.elementText(dragonEl())}</span></div>`;
 body+=doorPerks(rid).map(c=>perkLine(c,' (on a door)')).join('');
 body+=(G.inv||[]).filter(c=>c.on&&c.on.rc!==undefined&&G.an.roomOf[c.on.rc]===rid).map(c=>perkLine(c,' (on this room)')).join(''); // perks: room cards
 for(const q of G.an.relics)if(q.rid===rid){const x=PLANS[q.id];body+=`<div class=pm><span>${x.icon} <b>${x.name}</b>${q.active?'':' (inactive: no open or door path from the entrance)'}: ${x.desc}</span></div>`}
 let st=`<div class=pst>${stats}</div>`;
 const status=[`${r.cells.length} tiles`,r.entrance?'entrance':'',r.hidden?'hidden chamber (heroes cannot reach it)':(r.hero?'heroes can reach it':'')].filter(Boolean).join(' · ');
 pop.innerHTML=h+body+st+(infoOpen?`<div class=pd>${det}<p class=dim>${status}</p></div>`:'')+(built.length===1?take(built[0],''):'');
}
(function popLoop(){requestAnimationFrame(popLoop);if(!pop)return;
 const rid=invading?-1:popRid();if(rid<0){buildPop();return}
 const r=G.an.rooms[rid];let x=0,z=0;for(const i of r.cells){const c=cellC(i);x+=c.x;z+=c.z}
 const s=R3.toScreen(x/r.cells.length,.8,z/r.cells.length),b=$('#stage').getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight;
 let px=s?s.x-w/2:b.left+20,py=s?s.y-h-16:b.top+20;const tp=$('#head').getBoundingClientRect().bottom;
 px=Math.max(b.left+6,Math.min(b.right-w-6,px));py=Math.max(tp+2,Math.min(b.bottom-h-8,py));
 pop.style.transform='translate('+Math.round(px)+'px,'+Math.round(py)+'px)'})();
/* ---------- perk cards: map targeting, inventory, shop (rules in core.js) ---------- */
const perkKey=t=>t?t.kind+':'+(t.kind==='door'?t.cell+':'+t.d:t.kind==='room'?t.room:t.pi):''; // perks: room cards key by room
const doorMid=q=>({x:q.cell%G.N+(q.d===1?1:.5),z:((q.cell/G.N)|0)+(q.d===2?1:.5)});
/* the legal target under map cell h. A tile can touch two eligible doors: then the one nearest the pointer. */
function perkAt(h){
 if(selPerk===null||!h)return null;const i=h.y*G.N+h.x,here=perkTargets(selPerk).filter(t=>t.cells&&t.cells.includes(i));
 if(here.length<2||!perkPt)return here[0]||null;
 const far=t=>{const m=doorMid(t),s=R3.toScreen(m.x,.2,m.z);return s?Math.hypot(s.x-perkPt.x,s.y-perkPt.y):1e9};return here.sort((a,b)=>far(a)-far(b))[0]}
/* 🔒 on every locked door; while a door card is held, 🚪 on each door it can go on and 🎯 on the aimed one */
let tokSig='';const openedLocks=new Set(); // locks already broken in the raid being played
function boardTokens(force){
 const list=doorLocks().filter(k=>!openedLocks.has(k.cell+':'+k.d)).map(k=>Object.assign({icon:'🔒'},doorMid(k)));
 if(selPerk!==null){const aim=perkKey(perkAt(hover));for(const t of perkTargets(selPerk))if(t.kind==='door')list.push(Object.assign({icon:perkKey(t)===aim?'🎯':'🚪'},doorMid(t)))}
 if(heroTok)list.push(heroTok);
 const sig=JSON.stringify(list);if(!force&&sig===tokSig)return;tokSig=sig;R3.setTokens(list)}
function perkHint(){const p=perkInfo(perkCard(selPerk).id);return p.name+': '+(p.target==='door'?'tap a tile beside a marked door':p.target==='room'?'tap a highlighted room to place it there':'tap a highlighted room to give it to the '+p.target+' there')+'.'}
function updatePerkUI(){
 const n=(G.inv||[]).length,b=$('#binv');$('#hinv').textContent=n;b.disabled=invading;b.classList.toggle('on',selPerk!==null||(!invading&&(G.inv||[]).some(c=>!c.on&&!perkWhy(c.uid))));
 b.title=n+' perk card'+(n===1?'':'s')+' · '+(G.run.purse||0)+'g to spend at the next shop';
 const bar=$('#perkbar');bar.hidden=selPerk===null;if(selPerk!==null)bar.firstElementChild.textContent=perkHint();
 if(!$('#inv').hidden){if(invading)closeInventory();else renderInventory()}}
const perkHead=(p,extra)=>{const R=RAR[p.rarity];return`<div class=pkh><span class=pki>${p.icon}</span><div><b>${p.name}</b><small><em style="color:${R.col}">${R.n}</em> · For: ${p.who}</small></div>${extra||''}</div><p>${p.desc}</p>`};
function perkWhere(c){if(c.on.dungeon)return'Active for the whole dungeon';if(c.on.cell!==undefined)return'Placed on a door';if(c.on.rc!==undefined)return'Placed on a room';const pl=G.placed.find(q=>q.hid===c.on.hid);return'Placed on '+(pl?planName(G.plans[pl.pi]):'a room')}
function perkLine(c,note){const p=perkInfo(c.id);return`<div class="pm pperk" title="${p.desc}"><span>${p.icon} <b style="color:${RAR[p.rarity].col}">${p.name}</b>${note}</span>${G.result?'':`<button data-a=perk data-uid=${c.uid} title="Take back" aria-label="Take back">${ic('undo')}</button>`}</div>`}
function renderInventory(){
 const list=(G.inv||[]).filter(c=>perkInfo(c.id)).sort((a,b)=>{const p=perkInfo(a.id),q=perkInfo(b.id);return RAR[p.rarity].i-RAR[q.rarity].i||p.name.localeCompare(q.name)||a.uid-b.uid});
 let h=`<div class=invh><h3>Perk cards</h3><button id=invx title="Close" aria-label="Close">${ic('close')}</button></div><div class=scroll><p class=dim><span class=purse>${ic('coin')} ${G.run.purse||0}g</span> to spend at the next shop</p>`,rar='';
 if(!list.length)h+='<p class=dim>No cards yet. After each raid you win, the loot the heroes did not steal buys perk cards.</p>';
 for(const c of list){const p=perkInfo(c.id),R=RAR[p.rarity],why=c.on?'':perkWhy(c.uid),ready=!c.on&&!why;
  if(p.rarity!==rar){rar=p.rarity;h+=`<h2 style="color:${R.col}">${R.n}</h2>`}
  const state=c.on?`<span class=yes>${ic('check')} ${perkWhere(c)}</span>${G.result?'':`<button data-take=${c.uid}>Take back</button>`}`:ready?`<span class=yes>Ready</span><button class=cta data-use=${c.uid}>${p.target==='dungeon'?'Activate':selPerk===c.uid?'Cancel':'Place'}</button>`:`<span class=pwhy>${why}</span>`;
  h+=`<div class="perk ${ready?'ready':c.on?'placed':'off'}${selPerk===c.uid?' sel':''}" style="--rar:${R.col}" ${ready?'data-use='+c.uid:''}>${perkHead(p)}<div class=pks>${state}</div></div>`}
 {const o=$('#invc .scroll'),y=o?o.scrollTop:0;$('#invc').innerHTML=h+'</div>';$('#invc .scroll').scrollTop=y}$('#invx').onclick=closeInventory}
function openInventory(){if(invading)return;closeRoom();setDrawer(false);$('#inv').hidden=false;modal();renderInventory()}
function closeInventory(){$('#inv').hidden=true;modal()}
function toggleInventory(){if(selPerk!==null)cancelPerk();if($('#inv').hidden)openInventory();else closeInventory()}
function cancelPerk(){selPerk=null;refreshCursor();updateUI()}
/* pick up a card: dungeon cards act at once, the others wait for a click on a highlighted target. Picking it again puts it down. */
function pickPerk(uid){
 if(invading)return;closeInventory();closeRoom();
 if(selPerk===uid){cancelPerk();return}
 const c=perkCard(uid);if(!c||perkWhy(uid))return;
 if(perkInfo(c.id).target==='dungeon'){if(placePerk(uid)){selPerk=null;afterChange()}return}
 selPlan=null;selPerk=uid;perkPt=null;hover=null;refreshCursor();updateUI()}
/* ---------- dialogs: head (h3 + line), a scrolling body and a footer that never scrolls away ---------- */
const modal=()=>document.body.classList.toggle('modal',$('#overlay').classList.contains('show')||!$('#inv').hidden||!$('#help').hidden||!$('#set').hidden); // the 3D cards behind a dialog are not drawn
function ovShow(o,binds){const c=$('#ovc');c.className=o.cls||'';c.innerHTML=`<header><h3>${o.title}</h3>${o.sub?`<p>${o.sub}</p>`:''}</header><div class=obody>${o.body||''}</div><footer>${o.foot}</footer>`;setDrawer(false);closeRoom();$('#overlay').classList.add('show');modal();
 for(const id in binds){const b=c.querySelector('#'+id);if(b)b.onclick=binds[id]}UI.countUp(c);const f=c.querySelector('footer .cta');if(f&&!Look.coarse)f.focus({preventScroll:true})}
function ovHide(){$('#overlay').classList.remove('show');modal()}
/* the shop between rounds: every card costs the same (the price climbs with each purchase), reroll for 50g, buy as many as you can afford, then Finish */
let shopY=0;
function showShop(){
 if(!shopPending()){showRoundStart();return}
 closeInventory();const offer=shopOffer(),price=shopPrice(),st=shopState(),binds={skip:()=>{skipShop();UI.save(false);updateUI();showRoundStart()}},rwhy=rerollWhy();
 const again=()=>{UI.save(false);updateUI();if(shopPending())showShop();else showRoundStart()};
 const cards=offer.map((id,i)=>{const p=perkInfo(id),why=shopWhy(i);binds['buy'+i]=()=>{if(buyPerk(i)){UI.buzz('place');again()}};
  return`<button id=buy${i} class="perk ${why?'off':'ready'}" style="--rar:${RAR[p.rarity].col}" ${why?'disabled':''}>${perkHead(p)}<div class=pks><span class=price>${ic('coin')} ${price}g</span>${why?`<span class=pwhy>${why}</span>`:'<span class=buy>Buy</span>'}</div></button>`}).join('');
 binds.reroll=()=>{if(rerollShop()){UI.buzz('place');again()}};
 ovShow({title:'Perk shop',sub:`<span class=purse>${ic('coin')} ${G.run.purse||0}g</span>`,body:`<div class=shop>${cards}</div><p class=dim>The next card costs ${perkPrice(st.bought+1)}g. Each one you buy makes rarer cards likelier.${st.bought?' Bought this round: '+st.bought+'.':''}</p>`,
  foot:`<button id=reroll ${rwhy?'disabled':''} title="${rwhy||'Three new cards'}">${ic('dice')} ${REROLL_COST}g</button><button id=skip class="${offer.some((_,i)=>!shopWhy(i))&&!st.bought?'':'cta'}" style="flex:2">${st.bought?'Done':'Save my loot'}</button>`},binds)}
const pct0=x=>Math.round(x*100)+'%';
/* a finished raid: a lost run ends here, its save goes and its score may be the best yet */
let newBest=false;
function endRun(r){newBest=false;if(!UI.saving)return;if(r.win)UI.record(0,G.run.round);else{newBest=UI.record(G.run.score||0,G.run.round-1);UI.dropRun()}}
function showResult(r){
 const S=r.summary||{},I=r.init||{heroes:[],lairs:[],parties:[]},run=G.run;let why;
 if(r.win)why=S.heroesDead===S.heroesTotal?'Every invader fell inside your dungeon.':`Only ${S.lootStolen}g of ${S.lootTotal}g was carried out.`;
 else why=S.lootTotal<=0?'There was nothing in your dungeon worth guarding.':`The raiders escaped with ${S.lootStolen}g of ${S.lootTotal}g. They needed ${pct0(S.maxLoss)}.`;
 const out={},dead=new Set();for(const e of r.log||r.events||[]){const ty=e.e||e.t;if(ty==='die'&&String(e.who)[0]==='h'){dead.add(e.who);out[e.who]='<span class=no>fell'+(e.why==='trap'?' to a trap':e.why==='poison'?' to poison':e.why==='stone'?', left behind as a statue':'')+'</span>'}else if(ty==='escape'){dead.delete(e.who);out[e.who]='<span class=gold>escaped with '+e.loot+'g</span>'}else if(ty==='timeout')out[e.who]='still inside, '+e.loot+'g'}
 const faces=`<div class=box><h4>The raiders</h4><div class=faces>${I.heroes.map(h=>`<div class="face ${dead.has(h.id)?'dead':''}">${UI.heroArt(h.k||h.cls||'warrior')}${h.name||h.title}<small>${out[h.id]||'did not get in'}</small></div>`).join('')}</div></div>`;
 const rem=S.lootTotal>0?1-S.lootFrac:1,thr=1-(S.maxLoss||.9);
 const meter=`<div class=lootrem><span>Loot you kept <b>${pct0(rem)}</b></span><div class=lmbar><i class="${rem<=thr?'low':''}" style="width:${rem*100}%"></i><u style="left:${thr*100}%"></u></div></div>`;
 const stats=`<div class=stats><div><b>${S.lootStolen}g</b><small>stolen</small></div><div><b>${S.heroesDead}/${S.heroesTotal}</b><small>slain</small></div><div><b>${S.heroesEscaped}</b><small>escaped</small></div><div><b>${S.lairsDestroyed}/${I.lairs.length}</b><small>lairs lost</small></div></div>`;
 if(r.win){
  const inc=r.income||{},nr=run.round+1,nw=waves(nr,run.seed),tiles=inc.tiles||0;UI.confetti();UI.buzz('win');
  ovShow({cls:'win',title:`Round ${run.round} defended!`,sub:why,body:`<div class=bigscore><b>+<span data-count=${r.kept}>${r.kept}</span></b><small>score, ${run.score} in total</small></div>${meter}${stats}
   ${(r.lost||[]).length?`<div class="box warn"><h4>Gone for good</h4>${r.lost.map(l=>`<div class=ln>${ic('info')}<span>${l.why}</span></div>`).join('')}</div>`:''}<div class=box><h4>Spoils</h4><div class=sum><span>Perk purse</span><b class=purse style="font-size:15px">${ic('coin')} ${run.purse}g</b></div><div class=sum><span>Income (${inc.base}g + ${inc.bonusPct}% bonus${inc.carried?' + '+inc.carried+'g carried':''})</span><b>${inc.total}g</b></div><div class="sum tot"><span>Extra tiles, ${CAMP.tileCost}g each</span><b>${tiles}${inc.leftover?` <span class=dim>(${inc.leftover}g left)</span>`:''}</b></div></div>
   <div class="box warn"><h4>Round ${nr} brings</h4>${ic('grid')} ${roundDeck(nr)+tiles} tiles and more room to build${nr>=CAMP.pocketRound?', plus a new pocket of land':''}.<br>${raidHTML(nw)}${(r.vets||[]).length?`<div class=ln>${ic('star')}<span><b>${r.vets.map(v=>v.name).join(', ')}</b> got away and will be back, one level stronger, remembering your dungeon.</span></div>`:''}</div>${faces}`,
   foot:`<button id=o2>View dungeon</button><button id=o1 class=cta>Next round</button>`},{o1:()=>doNextRound(),o2:ovHide});
 }else{
  UI.buzz('lose');const b=UI.best();
  ovShow({cls:'lose',title:'Your dungeon has fallen',sub:why,body:`<div class=bigscore><b data-count=${run.score||0}>${run.score||0}</b><small>score</small></div>${newBest?'<span class=nb>New best!</span>':`<p>${run.round-1} round${run.round-1===1?'':'s'} survived${b.score?' · best score '+b.score:''}</p>`}${meter}${stats}${faces}`,
   foot:`<button id=o2>View dungeon</button><button id=o1 class=cta>New run</button>`},{o1:()=>newRunNow(),o2:ovHide});
 }
}
/* round start / intro card: what changed, what comes next */
function showRoundStart(){
 const run=G.run,L=G.L,r=run.round,side={0:'north',1:'east',3:'west'},th=Look.themeOf(r),newTh=r===1||Look.themeOf(r-1)!==th,ln=(i,t)=>`<div class=ln>${ic(i)}<span>${t}</span></div>`;let h='',news='';
 const inc=run.income,gr=run.grew,ls=lootStat();
 if(gr)news+=ln('map',`<b>The dungeon grows</b> on every side, most to the ${side[gr.side]}.${gr.pocket?` A pocket of ${gr.pocket.cells} spaces opens on the ${side[gr.pocket.side]} edge.`:''}`);
 news+=ln('grid',`<b>${G.deck.length+(G.cur?1:0)} tiles</b> to build with${inc&&inc.tiles?`, ${inc.tiles} of them bought`:''}, holding ${lootText(L.lootRange)} of loot.`);
 if(r>1)news+=ln('heart',(G.gone||[]).length?'The rest of your minions are alive again.':'Your minions are all alive again.');
 for(const w of G.gone||[])news+=ln('info',w);
 h+=`<div class=box>${news}</div>`;
 if(G.relicSite){const p=PLANS[G.relicSite.relic];h+=`<div class=box><h4>A relic has surfaced: ${p.name}</h4>${p.desc} Connect the entrance to its tile (open floor or doors) to claim it.</div>`}
 /* ---- heroes: levels ---- returning veterans */
 const vets=typeof Heroes!=='undefined'?Heroes.vetsOf(L.wave):[],heroes=L.wave.parties.flatMap(p=>p.hs||p.heroes.map(c=>({cls:c})));
 h+=`<div class="box warn"><h4>The raiders are coming</h4><div class=faces>${heroes.map(q=>`<div class=face>${UI.heroArt(q.cls)}${q.name||''}<small>${q.lvl?'Level '+q.lvl:''}${q.vet?' '+ic('star'):''}</small></div>`).join('')}</div>${vets.map(v=>`<div class=ln>${ic('star')}<span>${Heroes.announce(v)}</span></div>`).join('')}<p style="margin-top:9px">They win if they carry off ${pct0(L.maxLoss)} or more of your loot (${ls.limit}g of ${ls.total}g right now).</p></div>`;
 ovShow({title:`Round ${r}`,sub:r===1?'Build a dungeon the raiders cannot loot.':newTh?`You have dug down to <b>${th.name}</b>.`:th.name,body:h,foot:`<button id=o1 class=cta>Start building</button>`},{o1:ovHide});
}
const lootText=R=>R.lo*LOOT_UNIT+'–'+R.hi*LOOT_UNIT+'g';
/* ---------- title screen: your dungeon turns slowly behind it ---------- */
let titleTurn=0;
function showTitle(){
 const sv=UI.loadRun(),b=UI.best(),el=$('#title');ovHide();closeRoom();setDrawer(false);
 el.innerHTML=`<div><h1>Dungeon<small>Maker</small></h1></div><div class=tbtns>${b.score||b.round?`<div class=tbest>${ic('trophy')} Best score ${b.score}${b.round?` · ${b.round} round${b.round===1?'':'s'} survived`:''}</div>`:''}${sv?`<button id=t1 class=cta>Continue<small>Round ${sv.round} · score ${sv.score}</small></button><button id=t2>New run</button>`:`<button id=t2 class=cta>Play</button>`}<div class=trow><button id=t3>${ic('help')} Help</button><button id=t4>${ic('gear')} Settings</button></div></div>`;
 el.hidden=false;document.body.classList.add('title');let sure=false;
 const leave=()=>{el.hidden=true;document.body.classList.remove('title');if(titleTurn){R3.turn(-titleTurn/(Math.PI/2));titleTurn=0}};
 if(sv)$('#t1').onclick=()=>{leave();if(!sv.sent&&G.run.seed===sv.g.run.seed&&G.run.round===sv.round&&!G.result){R3.intro();if(shopPending())showShop();return}resume(sv)};
 $('#t2').onclick=e=>{if(sv&&!sure){sure=true;e.currentTarget.textContent='Abandon the saved run?';return}leave();newRunNow()};
 $('#t3').onclick=openHelp;$('#t4').onclick=openSet}
/* put a saved run back on the table */
function board(d){resetUI();G=d.g;runSeed=G.run.seed;analyze();R3.resetView();R3.newBoard();refresh()}
function resume(d){
 board(d);R3.intro();if(d.sent){const r=invade();updateUI();endRun(r);showResult(r);return}
 if(shopPending())showShop();else UI.banner('Round '+G.run.round,Look.themeOf(G.run.round).name)}
let heroTok=null;
/* ---------- 3D creatures (actors.js): minions idle in their lairs; on Send a hero party walks the route.
   The invasion is run by the raid engine (raid.js); playInvasion() draws the live engine state. ---------- */
let minionActs=[],heroActs=[],actSig='',invId=0;
const wait=ms=>new Promise(res=>setTimeout(res,ms));
const cellC=i=>({x:i%G.N+.5,z:((i/G.N)|0)+.5});
const cellAt=p=>Math.min(G.N-1,Math.max(0,Math.floor(p.z)))*G.N+Math.min(G.N-1,Math.max(0,Math.floor(p.x)));
// where each minion stands in its lair: a free spot of the prop layout (local x along the rect's long side), [lx,lz,lift]
const LAIR_SPOT={skeleton:[.04,-.06,0],goblin:[-.12,.08,.13],ogre:[-.55,.9,0],troll:[.05,.98,0],dragon:[0,.05,.2],drake:[0,0,.03],egg:[0,0,.05],gravecaller:[.1,.72,0],vampire:[.1,.85,0],lich:[0,0,0]};
function lairSpot(pl,k){const r=pl.rect,s=LAIR_SPOT[k]||[0,0,0],cx=r.x+r.w/2,cz=r.y+r.h/2;return r.h>r.w?{x:cx+s[1],z:cz-s[0],y:s[2]}:{x:cx+s[0],z:cz+s[1],y:s[2]}}
function multiSpots(pl,n){const r=pl.rect,cells=[];for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++)cells.push([x+.5,y+.5]);
 return Array.from({length:n},(_,i)=>{const c=cells[Math.floor(i*cells.length/n)%cells.length],lap=Math.floor(i*cells.length/n/cells.length);return{x:c[0]+(lap?.22:0)+(((i*37)%7)-3)*.03,z:c[1]+(lap?-.18:0)+(((i*53)%7)-3)*.03,y:0}})}
/* ---- enemies: status event look (float text, colour, burst, feed line: # = unit, $ = seconds) ---- */
const ST_FX={stun:['💫 stunned','#ffe07a','magic'],slow:['🐌 slowed','#9ad0ff'],web:['🕸 webbed','#e8e8f0','hit','🕸 # is caught in a web ($ s at half speed)'],burn:['🔥 burning','#ff8a3a','fire'],
 knock:['💥 knocked back','#ffb060','dust'],grab:['📦 grabbed','#ffb060','hit','📦 The mimic clamps onto #'],stone:['🗿 stone','#c8c8d8','magic','🗿 # is <b>turned to stone</b> for $ s'],
 splat:['💧 splat','#8ab8c0','magic','💧 Something <b>drops from the ceiling</b> onto #!'],blind:['🌫 blinded','#c8bca0','dust'],hex:['🪄 hexed','#d08aff','magic'],
 engulf:['🧊 engulfed','#8aff9a','magic','🧊 # is <b>engulfed</b>'],squeeze:['🗜 squeezed','#ff9a6a']};
Object.assign(ST_FX,{/* perks batch A */trip:['🧵 tripped','#ffe07a','dust','🧵 # trips over a <b>wire</b> ($ s)'],slip:['🛢 slipped','#c8b070','dust'],dazzle:['✨ dazzled','#fff2a0','magic','✨ # stands <b>dazzled</b> by the dragon\'s scales ($ s)']});
ST_FX.petrify=['🗿 petrified','#d8d4c8','dust','🗿 # is <b>turned to stone</b>: only a healer can bring them back'];ST_FX.snap=['🦷 held fast','#ffb060','hit','🦷 Jaws <b>lock</b> onto #: held on the spot until the beast dies'];
Object.assign(ST_FX,{scream:['😱 stunned','#b8ffe8','magic'],chill:['❄️ chilled','#a8e8ff','magic'],cloud:['🌑 blinded','#a080e0','magic'],venom:['🧪 poisoned','#9aff5a','magic']}); // Draconic elements, the Banshee
ST_FX.sleep=['💤 asleep','#b8a8ff','magic','💤 # <b>falls asleep</b> ($ s)']; // perks batch B: Plush Beds nap, the Ancient Wyrm's first 30 s
ST_FX.hush=['🤫 hushed','#b8b0ff','magic','🤫 # is <b>hushed</b>: no magic in this room'];ST_FX.dark=['🌑 in the dark','#8890b0']; // perks batch C: Hush Ward, Snuffed Candles
const DRIP_Y=.62; // Murk Drips cling under the beam of their lair until they fall
const dripSpots=(q,n)=>Array.from({length:n},(_,i)=>{const k=(i+.5)/n-.5,h=q.w>=q.h;return{x:q.x+q.w/2+(h?k*q.w*.85:0),z:q.y+q.h/2+(h?0:k*q.h*.85),y:DRIP_Y}});
function dressMinion(a,p){if(p)Enemies.dress(a,p,dragonEl())} // the dragon's element colours it and its followers
/* the Lich (Soul Scepter) and the Titan (Titan Heart) stand out: recoloured and bigger. f = {lich,titan} */
function dressPerks(a,f){const grow=k=>{a.group.scale.multiplyScalar(k);a.height*=k;a.radius*=k};
 if(f.lich){a.tint('#7a2cff',.75);grow(1.4)}if(f.titan){a.tint('#ff2f5a',.45);grow(1.55)}
 if(f.look){if(f.look[0])a.tint(f.look[0],f.look[1]);if(f.look[2])grow(f.look[2])}} // perks batch B: u.look = [tint, amount, scale] (Fallen Champion, Bound Demon, split slimes)
/* while you build, minions stroll around their own room: pick a spot, amble over, loiter, repeat */
function wander(ms){
 if(invading||!G||!G.an)return;
 for(const a of minionActs){
  if(!a.alive||a.path||!a.pl||a.kind==='drip'||a.kind==='egg')continue;
  if(!a.nextWalk){a.nextWalk=ms+500+Math.random()*3500;continue}
  if(ms<a.nextWalk)continue;
  a.nextWalk=0;
  const q=a.pl.rect,room=G.an.rooms[G.an.roomOf[q.y*G.N+q.x]];if(!room)continue;
  const big=MIN[a.kind]&&MIN[a.kind].size==='large',traps=new Set(G.placed.filter(o=>G.plans[o.pi].type==='trap').flatMap(o=>rectCells(o.rect))),
   free=room.cells.filter(i=>!G.grid[i].e.includes('entrance')&&!traps.has(i)); // they don't stroll onto a trap sharing their room
  const cells=big?free.filter(i=>{const x=i%G.N,y=(i/G.N)|0;return x>=q.x&&x<q.x+q.w&&y>=q.y&&y<q.y+q.h}):free;if(!cells.length)continue;
  const to=cells[Math.floor(Math.random()*cells.length)],j=big?.15:.5,c=cellC(to),end={x:c.x+(Math.random()-.5)*j,z:c.z+(Math.random()-.5)*j};
  const path=cellPath(cellAt(a.group.position),to,false);if(path.some(i=>!room.cells.includes(i)))continue;
  a.walkPath(path.slice(1,-1).map(cellC).concat([end]),{speed:big?.25:.34});
 }
}
function syncActors(){
 if(invading||typeof Actors==='undefined'||!R3.setActors)return;
 const specOf=pl=>{const p=G.plans[pl.pi],rid=G.an.roomOf[pl.rect.y*G.N+pl.rect.x],rm=G.an.rooms[rid];return lairSpec(p,rm?rm.open:undefined)};
 const sig=G.N+'#'+(dragonEl()||'')+'#'+G.placed.map(pl=>pl.pi+':'+G.plans[pl.pi].id+','+pl.rect.x+','+pl.rect.y+','+pl.rect.w+','+pl.rect.h+(G.plans[pl.pi].type==='lair'?'/'+specOf(pl).n+'/'+perkIds(pl).join('.'):'')).join('|');
 if(sig===actSig&&!heroActs.length)return;
 actSig=sig;heroActs=[];minionActs=[];R3.propReset();
 for(const pl of G.placed){const p=G.plans[pl.pi];if(p.type!=='lair')continue;
  const sp=specOf(pl),spots=p.k==='drip'?dripSpots(pl.rect,sp.n):sp.n===1?[lairSpot(pl,p.k)]:multiSpots(pl,sp.n),pick=perkSlots(perkIds(pl),sp.n);
  for(const[i,s]of spots.entries()){const a=Actors.create(p.k);dressMinion(a,p);a.perkF={lich:i===pick.lich&&p.k==='skeleton',titan:i===pick.titan};dressPerks(a,a.perkF);a.place(s.x,s.z,Math.PI/4+(Math.random()-.5)*.5,s.y);if(p.k==='drip')a.awake=false;a.home=s;a.homeYaw=a.yaw;a.pl=pl;a.spec=sp;minionActs.push(a)}}
 R3.setActors(minionActs);
}
/* grid path between two cells: open edges and door pairs (plus secret doors for minions) */
function cellPath(a,b,secret){
 const N=G.N;if(a===b)return[a];const prev=new Map([[a,-1]]),q=[a];
 while(q.length){const i=q.shift();if(i===b)break;const x=i%N,y=(i/N)|0,t=G.grid[i];if(!t)continue;
  for(let d=0;d<4;d++){const nx=x+DIRS[d][0],ny=y+DIRS[d][1];if(nx<0||ny<0||nx>=N||ny>=N)continue;const k=ny*N+nx,nt=G.grid[k];if(!nt||prev.has(k))continue;
   const e=t.e[d],f=nt.e[(d+2)%4];if(!(e===0||(e==='door'&&f==='door')||(secret&&(e==='secret'||f==='secret'))))continue;prev.set(k,i);q.push(k)}}
 if(!prev.has(b))return[a,b];const p=[];for(let i=b;i!==-1;i=prev.get(i))p.unshift(i);return p}
async function sendInvaders(){
 if(invading)return;selPlan=null;selPerk=null;selAnchor=null;closeInventory();
 $('#placehint').innerHTML='';UI.save(true);UI.store.set('tut','done');const r=invade();
  invading=true;UI.banner('The raid begins',cap(G.L.wave.name),'',1700);UI.buzz('big');beacon();closeRoom();updateUI();refreshCursor();R3.resetView();
 const id=++invId;
 try{if(typeof Actors!=='undefined'&&R3.setActors&&typeof Raid!=='undefined')await playInvasion(r,id);else await wait(400)}catch(err){console.error(err)}
 if(id!==invId)return;
 fxEnd();R3.closeDoors();R3.resetView();invading=false;actSig='';openedLocks.clear();boardTokens();updateUI();endRun(r);showResult(r);
}
/* ---- invasion playback: the raid engine (raid.js) runs live; every frame this draws its state (units, lairs, loot piles) and reacts to its events
   (damage numbers, effects, feed, bubbles, HUD, camera). Nothing here decides anything: positions, hits and deaths all come from the engine. ---- */
const inv={speed:1,follow:true}; // playback speed multiplier; >=99 = skip
const fx={bars:new Map(),raf:0,feed:null,line:null,hud:null,ctl:null,bubbles:[],tweens:[],li:0,vt:0,focus:null,camAt:null,userT:-1e9,links:[],tick:null};
const cap=w=>w[0].toUpperCase()+w.slice(1);
function fxStart(){
 fxEnd();fx.vt=0;fx.focus=null;fx.camAt=null;
 fx.feed=document.createElement('div');fx.feed.id='feed';document.body.appendChild(fx.feed);
 fx.hud=document.createElement('div');fx.hud.id='partyhud';document.body.appendChild(fx.hud);
 fx.line=document.createElementNS('http://www.w3.org/2000/svg','svg');fx.line.id='fxline';
 for(let i=0;i<8;i++)fx.line.innerHTML+='<g><line x1=0 y1=0 x2=0 y2=0 stroke-width=3 stroke-linecap=round stroke-dasharray="7 5" /><circle r=6 /></g>';document.body.appendChild(fx.line);
 fx.ctl=document.createElement('div');fx.ctl.id='invctl';
 fx.ctl.innerHTML=[1,2,4].map(s=>`<button data-s=${s}>${s}×</button>`).join('')+'<button data-s=99 title="Skip to the result" aria-label="Skip to the result">'+ic('skip')+'</button><button data-f=1 title="Camera follows the action; drag the map to look elsewhere" aria-label="Follow the action">'+ic('camera')+'</button>';
 fx.ctl.onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.f){inv.follow=!inv.follow;b.classList.toggle('on',inv.follow);fx.userT=-1e9;if(!inv.follow)R3.resetView()}else setSpeed(+b.dataset.s)};document.body.appendChild(fx.ctl);
 fx.ctl.querySelector('[data-f]').classList.toggle('on',inv.follow);setSpeed(inv.speed>=99?1:inv.speed);
 const loop=()=>{fx.raf=requestAnimationFrame(loop);const now=performance.now();
  for(const[a,b]of fx.bars){const p=a.group.position,s=R3.toScreen(p.x,p.y+a.height+.14,p.z);
   const hide=!s||!s.ok||a.gone||!a.group.visible;b.el.style.display=hide?'none':'block';
   if(!hide){b.el.style.transform='translate('+s.x+'px,'+s.y+'px) translate(-50%,-100%)';b.el.style.opacity=a.alive?1:Math.max(0,1-a.deadT/1.2)}}
  for(let i=fx.bubbles.length-1;i>=0;i--){const b=fx.bubbles[i];
   if(now>b.until){b.el.remove();fx.bubbles.splice(i,1);continue}
   const p=b.a.group.position,s=R3.toScreen(p.x,p.y+b.a.height+.42,p.z);
   if(!s||!s.ok||b.a.gone||!b.a.group.visible){b.el.style.display='none';continue}b.el.style.display='block';b.el.style.transform='translate('+s.x+'px,'+s.y+'px) translate(-50%,-100%)'}
  for(const k of fx.links){const g=k.g;if(fx.vt>k.until||!k.att.group.visible){g.style.opacity=0;continue}
   const a=k.att.group.position,b=k.tgt.group.position,sa=R3.toScreen(a.x,a.y+k.att.height*.6,a.z),sb=R3.toScreen(b.x,b.y+k.tgt.height*.6,b.z);if(!sa||!sb){g.style.opacity=0;continue}
   const l=g.firstChild,c=g.lastChild;l.setAttribute('x1',sa.x);l.setAttribute('y1',sa.y);l.setAttribute('x2',sb.x);l.setAttribute('y2',sb.y);c.setAttribute('cx',sb.x);c.setAttribute('cy',sb.y);g.style.color=k.hero?'#ffd23a':'#ff5a4a';g.style.opacity=Math.min(.95,(k.until-fx.vt)/200)}
  for(let i=fx.tweens.length-1;i>=0;i--){const t=fx.tweens[i],u=Math.min(1,Math.max(0,(fx.vt-t.t0)/t.dur));try{t.fn(u)}catch(e){console.error(e)}if(u>=1)fx.tweens.splice(i,1)}
  followCam(now)};
 loop();
}
/* camera follows the active party / the fight, as close as the zoom allows; any manual camera input pauses it for a few seconds.
   When the action is split across the map it stays on ONE group (the biggest, sticking with the current one on ties) rather than zooming out. */
const CLUSTER=2.2; // tiles: units this close to each other are framed together
function followCam(now){
 if(!inv.follow||now-fx.userT<4500)return;
 const shown=a=>a.group.visible&&!a.gone;
 let acts=(fx.focus||[]).filter(shown);
 if(!acts.length)acts=[...fx.bars].filter(([a,b])=>b.el.classList.contains('hero')&&a.group&&shown(a)).map(([a])=>a);
 const pts=acts.map(a=>a.group.position);if(!pts.length)return;
 const near=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z)<=CLUSTER,last=fx.camAt;
 let best=null,bs=-1;for(const p of pts){const g=pts.filter(q=>near(p,q)),sc=g.length+(last&&near(p,last)?.5:0);if(sc>bs){bs=sc;best=g}}
 let cx=0,cz=0;for(const p of best){cx+=p.x;cz+=p.z}cx/=best.length;cz/=best.length;let r=0;for(const p of best)r=Math.max(r,Math.hypot(p.x-cx,p.z-cz));
 fx.camAt={x:cx,z:cz};
 R3.focusOn(cx,cz,(G.N+3.5)/(2*r+2.4))} // R3 caps this at its closest zoom
function setSpeed(s){inv.speed=s;R3.setTimeScale(s>=99?1:s);if(fx.ctl)fx.ctl.querySelectorAll('button[data-s]').forEach(b=>b.classList.toggle('on',+b.dataset.s===s))}
function fxEnd(){
 cancelAnimationFrame(fx.raf);fx.raf=0;for(const b of fx.bars.values())b.el.remove();fx.bars.clear();
 fx.tick=null;fx.focus=null;for(const b of fx.bubbles)b.el.remove();fx.bubbles.length=0;fx.tweens.length=0;fx.links.length=0;
 R3.setTimeScale(1);
 for(const k of['feed','hud','line','ctl'])if(fx[k]){fx[k].remove();fx[k]=null}
}
function tween(dur,fn){fx.tweens.push({t0:fx.vt,dur,fn})} // dur in ms of GAME time (runs faster at 2x/4x)
function barFor(a,o){
 o=o||{};if(!fx.feed)return;const el=document.createElement('div');el.className='hb full'+(o.hero?' hero':'')+(o.lair?' lair':'');
 el.innerHTML='<span class=bl>'+(o.hero?o.icon||'':'')+'<em></em></span><div class=hpbar><i></i></div>';if(o.col)el.style.setProperty('--pc',o.col);
 document.body.appendChild(el);fx.bars.set(a,{el,fill:el.querySelector('i'),lab:el.querySelector('em'),f:1})}
function setBar(a,f,lab){const b=fx.bars.get(a);if(!b)return;b.f=Math.max(0,Math.min(1,f));b.fill.style.width=(b.f*100)+'%';b.el.classList.toggle('full',b.f>=1);if(lab!==undefined)b.lab.textContent=lab}
function dropBar(a){const b=fx.bars.get(a);if(b){b.el.remove();fx.bars.delete(a)}}
function feed(txt,cls,ttl){if(!fx.feed)return;const d=document.createElement('div');d.className=cls||'';d.innerHTML=txt;fx.feed.appendChild(d);
 while(fx.feed.children.length>7)fx.feed.firstChild.remove();setTimeout(()=>d.remove(),ttl||8000)}
function bubble(a,txt,ms,cls){if(!fx.feed||!a)return;for(let i=fx.bubbles.length-1;i>=0;i--)if(fx.bubbles[i].a===a){fx.bubbles[i].el.remove();fx.bubbles.splice(i,1)}
 const el=document.createElement('div');el.className='bub '+(cls||'');el.textContent=txt;document.body.appendChild(el);fx.bubbles.push({a,el,until:performance.now()+(ms||3200)})}
/* who attacks whom: a dashed line attacker -> target that stays up for the whole wind-up and hit (fx.links follow the actors every frame) */
function attackLine(att,tgt,hero,ms){
 if(!fx.line)return;const g=fx.line.children[fx.li++%fx.line.children.length];fx.links=fx.links.filter(k=>k.g!==g);
 fx.links.push({g,att,tgt,hero,until:fx.vt+(ms||800)})}
/* target highlight: a pulsing ring under the target (red) and a thin ring under the attacker */
function markTarget(att,tgt,hero,ms){
 const T3=THREE,mk=(a,col,r0,op)=>{const geo=new T3.RingGeometry(.78,1,28);geo.rotateX(-Math.PI/2);const mt=new T3.MeshBasicMaterial({color:col,transparent:true,opacity:op,depthWrite:false,toneMapped:false,side:T3.DoubleSide}),m=new T3.Mesh(geo,mt),g=new T3.Group();g.add(m);let t=0;
  const life=ms/1000,rad=Math.max(.26,(a.cfg&&a.cfg.r?a.cfg.r:.15)+.14)*r0;
  const o={group:g,done:false,update(dt){t+=dt;const p=a.group.position;g.position.set(p.x,.09,p.z);const k=rad*(1+.1*Math.sin(t*12));g.scale.setScalar(k);mt.opacity=op*(t<.12?t/.12:Math.max(0,1-Math.max(0,t-(life-.25))/.25));if(t>=life)this.done=true},dispose(){geo.dispose();mt.dispose()}};return o};
 R3.addActor(mk(tgt,hero?0xff4a3a:0xff7a3a,1.35,.95));R3.addActor(mk(att,hero?0xffd23a:0xff9a4a,.95,.7))}

/* ---- loot piles: gold heaps in every room that shrink as heroes carry the gold off ---- */
let _pile=null;
function makePile(x,z){
 const T3=THREE;if(!_pile){const r=new T3.Group(),gm=new T3.MeshStandardMaterial({color:Look.col('#ffc23a'),emissive:Look.col('#c88a10'),emissiveIntensity:.45,metalness:.8,roughness:.35}),red=new T3.MeshStandardMaterial({color:Look.col('#e0305a'),emissive:Look.col('#e0305a'),emissiveIntensity:.6}),cyl=new T3.CylinderGeometry(1,1,1,9),oct=new T3.OctahedronGeometry(1,0);
  const put=(g,m,sx,sy,sz,px,py,pz,rx,rz)=>{const o=new T3.Mesh(g,m);o.scale.set(sx,sy,sz);o.position.set(px,py,pz);o.rotation.set(rx||0,0,rz||0);o.castShadow=true;r.add(o)};
  [[.17,.05,0],[.13,.05,.05],[.08,.05,.1]].forEach(([q,h,y])=>put(cyl,gm,q,h,q,0,y+h/2,0));
  for(let i=0;i<13;i++){const an=i*2.4,q=.06+.014*i;put(cyl,gm,.034,.012,.034,Math.cos(an)*q,.155-.011*i,Math.sin(an)*q,.35*Math.sin(an*3),.4*Math.cos(an*2))}
  put(oct,red,.028,.036,.028,.05,.165,.04);put(oct,red,.022,.03,.022,-.13,.05,.1);r.updateMatrixWorld(true);const b=new Look.Batch({raw:true});b.addTree(r,new T3.Matrix4());_pile=b.finish()[0]}
 const root=new T3.Group(),g=new T3.Group(),m=new T3.Mesh(_pile.geometry,_pile.material),gl=Look.glowMesh('#ffc83a',.8,.42);m.castShadow=true;m.rotation.y=x*7;gl.position.y=.12;g.add(m,gl);root.add(g);root.position.set(x,.07,z);
 return{group:root,done:false,s:.01,tgt:1,update(dt){this.s+=(this.tgt-this.s)*(1-Math.exp(-dt*5));g.scale.setScalar(Math.max(.001,this.s));root.visible=this.s>.04},dispose(){gl.geometry.dispose()}}}

/* the flying arrow and the rolling boulder of the shaped traps */
function makeArrow(x,z,d){const T3=THREE,g=new T3.Group(),mk=(geo,col)=>{const m=new T3.Mesh(geo,new T3.MeshBasicMaterial({color:col,toneMapped:false}));g.add(m);return m};
 mk(new T3.BoxGeometry(.03,.03,.3),0xe0b070);mk(new T3.ConeGeometry(.045,.11,6),0xf0f4ff).position.z=.2;g.children[1].rotation.x=Math.PI/2;mk(new T3.BoxGeometry(.09,.015,.07),0xff6a4a).position.z=-.15;
 g.position.set(x,.38,z);g.rotation.y=Math.atan2(d[0],d[1]);
 return{group:g,done:false,update(){},dispose(){g.children.forEach(m=>{m.geometry.dispose();m.material.dispose()})}}}
function makeBoulder(x,z){const T3=THREE,g=new T3.Group(),geo=new T3.IcosahedronGeometry(.34,1),m=new T3.MeshStandardMaterial({color:0x8a7e96,roughness:.95,flatShading:true});
 const p=geo.attributes.position;for(let i=0;i<p.count;i++){const k=1+.09*Math.sin(p.getX(i)*31+p.getY(i)*17+p.getZ(i)*23);p.setXYZ(i,p.getX(i)*k,p.getY(i)*k,p.getZ(i)*k)}geo.computeVertexNormals();
 const o=new T3.Mesh(geo,m);o.castShadow=true;g.add(o);g.position.set(x,.42,z);
 return{group:g,done:false,update(){},spin(d,s){o.rotation.set(d[1]*s/.34,0,-d[0]*s/.34)},dispose(){geo.dispose();m.dispose()}}}

/* ---- hero look per class ---- */
const PARTY_COL=['#ffb347','#6fd0ff','#c58cff','#7be08a'];
const STATE_ICON={wait:'⏳',inside:'🧭',fighting:'⚔️',retreat:'↩️',stone:'🗿',dead:'☠️',escaped:'✅'};
function flyLoot(a,s){ // from the piece of loot the hero is working on (raid.js picks it)
 const icons=['coin','coin','star','coin'];Look.VFX.coins(s.x,.25,s.z,7);
 for(let n=0;n<4;n++){const el=document.createElement('span');el.className='lootfly';el.innerHTML=ic(icons[n]);el.style.opacity=0;document.body.appendChild(el);
  const side=(Math.random()-.5)*60,lift=50+Math.random()*40,t0=fx.vt+n*90;
  (function step(){if(!el.isConnected)return;const u=(fx.vt-t0)/620;if(u>=1||!fx.raf||inv.speed>=99){el.remove();return}
   if(u>0){const p=R3.toScreen(s.x,.3,s.z),q=a.group.position,h=R3.toScreen(q.x,q.y+a.height*.6,q.z),k=u*u*(3-2*u),arc=4*u*(1-u);
    if(p&&h){el.style.opacity=1;el.style.transform='translate('+(p.x+(h.x-p.x)*k+side*arc-9)+'px,'+(p.y+(h.y-p.y)*k-lift*arc-9)+'px) scale('+(1.15-.45*u)+')'}}
   requestAnimationFrame(step)})()}}
const raidOpts=r=>r&&r.opts?r.opts:r&&r.seed!==undefined?{seed:r.seed}:{}; // the live raid must replay the stored result exactly: same options as simulate()

let darkSrc=[]; // rooms a Blind Hunter is emptying of light right now (R3.setDark)
/* before the raid: a Blind Hunter already sits in the dark, a little lighter so the room stays easy to build in */
function syncDark(){if(!R3.setDark)return;if(!G||!G.an||document.body.classList.contains('title')){R3.setDark([]);return}
 if(invading){R3.setDark(darkSrc);return}
 R3.setDark(minionActs.filter(a=>a.kind==='hunter'&&a.alive).map(a=>{const p=a.group.position,rid=G.an.roomOf[cellAt(p)];return rid>=0?{key:rid,x:p.x,z:p.z,cells:G.an.rooms[rid].cells,k:.8}:null}).filter(Boolean))}
function playInvasion(r,id){
 const live=()=>id===invId,fast=()=>inv.speed>=99,A=G.an,N=G.N,S=r.summary||{};
 const raid=Raid.create(raidOpts(r)),I=raid.init||{},DT=Raid.DT||.05;
 window.__raid=raid;
 fxStart();R3.setDoor(false);R3.closeDoors();openedLocks.clear();boardTokens();
 // the gateway at the foot of the stairs (breach dust)
 const gate=[];for(let i=0;i<N*N;i++){const t=G.grid[i];if(t&&t.e.includes('entrance'))gate.push(i)}
 const ed=gate.length?G.grid[gate[0]].e.indexOf('entrance'):0,c0=gate.length?{x:gate.reduce((a,i)=>a+cellC(i).x,0)/gate.length,z:gate.reduce((a,i)=>a+cellC(i).z,0)/gate.length}:{x:N/2,z:N/2},sdx=DIRS[ed][0],sdz=DIRS[ed][1],ex0=c0.x+sdx*.5,ez0=c0.z+sdz*.5;
 // ---------- units -> actors ----------
 const V=new Map(),uMap=new Map(),LV=new Map(),PV=[];
 const byId=id=>{if(id==null||typeof id==='object')return null;let u=uMap.get(id);if(!u){for(const x of raid.units)uMap.set(x.id,x);u=uMap.get(id)}return u};
 const lairOf=k=>raid.lairs.find(l=>l.id===k)||(typeof k==='number'?raid.lairs[k]:null);
 const pool=minionActs.slice(); // the minions you watched in the build view keep their bodies (and Lich/Titan dress) when they match
 const takePool=u=>{if(u.pdress)return null;/* perks batch A: King / two heads get a body of their own */const f=x=>!!x,i=pool.findIndex(a=>a&&a.kind===u.k&&f(a.perkF&&a.perkF.lich)===f(u.lich)&&f(a.perkF&&a.perkF.titan)===f(u.titan));if(i<0)return null;const a=pool[i];pool[i]=null;return a};
 const KINDS=Actors.KINDS||[];
 const mkActor=(u,reuse)=>{let a=reuse;
  if(!a){if(u.side==='h')a=Actors.createHero(u.k);
   else if(u.turn){a=Actors.createHero(u.turn);a.tint('#9a4ae0',.45)} // perks batch A: Lifeline, a hero fighting for you
   else if(u.side==='x'){a=Actors.createHero('thief');a.tint('#b9a48a',.75);a.group.scale.multiplyScalar(.85)}
   else{a=Actors.create(KINDS.includes(u.k)?u.k:'goblin');const l=lairOf(u.lair);dressMinion(a,l&&G.plans[l.pi]);dressPerks(a,u)}
   R3.addActor(a)}
  else if(a.path)a.walkPath([],{});
  a.isMinion=u.side==='m';a.place(u.x,u.z,u.yaw||0);a.y0=Actors.FY;if(u.hid&&u.k==='drip')a.place(u.x,u.z,u.yaw||0,DRIP_Y);if(u.mech&&u.mech.heads)a.headN=u.ab.heads;a.group.visible=true;
  if(u.side==='h')barFor(a,{hero:true,icon:ic((FAM[u.k]||{f:'warrior'}).f)+(u.lvl||''),col:PARTY_COL[(u.party||0)%4]}) /* ---- heroes: levels ---- level next to the class icon */;else if(u.side==='m'&&(!u.hid||!HIDES(u)))barFor(a);
  return a};
 const HIDES=u=>!!(u.mech&&(u.mech.hide||u.mech.coffin||u.mech.phyl)),LURKS=u=>u.hid&&u.mech&&(u.mech.coffin||u.mech.phyl); // LURKS: inside a coffin or a phylactery, nothing to see
 const feeds=raid.units.some(u=>u.k==='ghoul'); // corpses stay on the floor while a Ghoul may want them
 /* the Vampire on the wing: a handful of bats around the point where he is */
 const flock=(v,u)=>{const on=u.alive&&u.ab&&u.ab.st==='bats';if(on&&!v.bats&&!F){v.bats=[0,1,2,3,4].map(i=>{const b=Actors.create('bat');b.place(u.x,u.z,0);R3.addActor(b);return b})}
  if(v.bats&&!on){for(const b of v.bats)b.done=true;v.bats=null}if(v.bats)v.bats.forEach((b,i)=>{const p=v.a.group.position,q=b.group.position,an=simT*4+i*1.257,x=p.x+Math.cos(an)*.2,z=p.z+Math.sin(an*1.3)*.2;b.forceWalk=true;b.yawT=Math.atan2(x-q.x,z-q.z);q.x=x;q.z=z})};
 const lids=()=>{for(const u of raid.units){if(!u.mech||!u.mech.coffin||!u.ab||!u.ab.mark)continue;const k=u.ab.mark,l=propPart(R3.propAt(Math.floor(k.x),Math.floor(k.z),'coffin'),'lid');if(l)l.rotation.x+=((u.ab.st==='rest'&&u.alive?0:-1.9)-l.rotation.x)*.12}};
 const retire=v=>{if(!v.a)return;dropBar(v.a);v.a.done=true;v.a=null};
 for(const u of raid.units)if(u.side==='m'&&!u.risen&&u.alive){const a=takePool(u);if(a)V.set(u.id,{u,a:mkActor(u,a),hp:-1,carry:-1})}
 for(const a of pool)if(a){a.group.visible=false;a.done=true} // preview bodies the raid has no minion for
 for(const l of raid.lairs){const pl=G.placed.find(p=>p.pi===l.pi),q=l.rect||(pl&&pl.rect)||{x:0,y:0,w:1,h:1};
  const o={l,rect:q,name:planName(G.plans[l.pi]),group:{position:new THREE.Vector3(q.x+q.w/2,.2,q.y+q.h/2),visible:true},cfg:{r:.3},height:.75,alive:true,deadT:0,gone:false,hp:-1};LV.set(l.id,o);barFor(o,{lair:true})}
 const actorOf=id=>{const v=V.get(id);return v&&v.a||(LV.get(id)||null)};
 // ---------- loot piles ----------
 const pileTgt=(left,init)=>left<=0?0:(.4+.6*left/init)*(.65+.45*Math.min(1,init/130));
 const pileOf=rid=>PV.find(p=>p&&p.room===rid);
 const syncPiles=()=>{(raid.piles||[]).forEach((p,i)=>{let o=PV[i];if(!o){if(!(p.left>0))return;o=PV[i]={act:makePile(p.x,p.z),room:p.room,x:p.x,z:p.z,init:1};R3.addActor(o.act)}
  o.init=Math.max(o.init,p.init||0,p.left);o.act.tgt=pileTgt(p.left,o.init)})};
 // ---------- HUD ----------
 const out={}; // hero id -> gold carried out (escape / still inside at the time limit)
 const total=r.lootTotal||S.lootTotal||I.lootTotal||0,limit=(S.maxLoss||G.L.maxLoss||0)*total;
 const hState=u=>{const v=V.get(u.id);if(out[u.id]!==undefined||u.state==='escaped')return'escaped';if(!u.alive)return'dead';if(!v||!v.a)return'wait';if(u.fx&&u.fx.stone)return'stone';return STATE_ICON[u.state]?u.state:'inside'};
 let hudT=0;
 const hud=force=>{const now=performance.now();if(!force&&now-hudT<200)return;hudT=now;
  const H=raid.units.filter(u=>u.side==='h'),sec=Object.values(out).reduce((t,x)=>t+x,0);setLootMeter(total,raid.captured(),S.maxLoss||G.L.maxLoss||0,true);if(!fx.hud)return;
  const risk=H.reduce((t,u)=>t+(u.alive&&out[u.id]===undefined?u.carry||0:0),0),pc=x=>Math.min(100,x/Math.max(1,total)*100);
  let h='<div class=vault><b>Vault</b> <span>stolen <b>'+Math.round(sec)+'</b> / '+total+'g</span><div class=vbar><i class=sec style="width:'+pc(sec)+'%"></i><i class=risk style="left:'+pc(sec)+'%;width:'+pc(risk)+'%"></i><u style="left:'+pc(limit)+'%"><s>limit '+Math.round(limit)+'g</s></u></div><small>'+Math.round(risk)+'g in heroes\' bags (not yet out)</small></div>';
  (I.parties||[]).forEach((pt,pi)=>{h+='<div class=pty style="--pc:'+PARTY_COL[pi%4]+'"><b>'+cap(pt.name||'Party '+(pi+1))+'</b>';
   for(const x of H)if(x.party===pi){const st=hState(x),c=out[x.id]!==undefined?out[x.id]:x.carry||0;
    h+='<div class="hr '+st+'" title="'+x.name+'"><span class=ic>'+x.icon+'</span><span class=nm>'+x.name+'</span><span class=hpb><i style="width:'+Math.max(0,x.hp/x.max*100)+'%"></i></span><span class=ld>💰'+Math.round(c)+'</span><span class=stt>'+STATE_ICON[st]+'</span></div>'}
   h+='</div>'});
  fx.hud.innerHTML=h};
 // ---------- effect helpers ----------
 let F=false; // true while the raid is being skipped: bookkeeping only, no effects
 const puff=(k,x,y,z,s)=>{if(!F)R3.addActor(Actors.burst(k,x,y,z,s||1))};
 const num=(a,txt,col)=>{if(F||!a)return;const p=a.group.position;const v=/^-(\d+)/.exec(txt);R3.floatText(p.x,p.y+(a.height||.5)+.32,p.z,txt,col,v?Math.min(25,14+Math.sqrt(+v[1])*1.3):14)}; // above the heads; heavier blows read bigger
 const say=(a,txt,ms,cls)=>{if(!F&&a)bubble(a,txt,ms,cls)};
 const log=(txt,cls,ttl)=>{if(!F)feed(txt,cls,ttl)};
 const NM=u=>u?'<b class='+(u.side==='h'?'h':'m')+'>'+u.name+'</b>':'?';
 const WHY={hurt:'badly hurt',danger:'too dangerous',loaded:'bags are full','nothing left':'nothing left to explore'};
 const guards=n=>n+' guard'+(n===1?'':'s');
 const FALL_BACK={hurt:'Too hurt. Fall back!',danger:'Too dangerous. Fall back!',loaded:'Bags full. Heading out!','nothing left':'All done. Heading out!'};
 const squadHeroes=sq=>raid.units.filter(u=>u.side==='h'&&u.squad===sq&&u.alive&&out[u.id]===undefined);
 const leadOf=sq=>{const h=squadHeroes(sq).find(u=>actorOf(u.id));return h?actorOf(h.id):null};
 const ids=x=>x==null?[]:Array.isArray(x)?x:[x];
 const propPart=(pr,name)=>{let o=null;if(pr)pr.traverse(c=>{if(c.name===name)o=c});return o};
 const hitT={},lootT={},thr={},poisoned=new Set(),risen=new Set(),onSeen={};let breached=false,stackSaid=false,rolled=false,crushed=false,simT=0;
 const every=(key,sec)=>{if(thr[key]!==undefined&&simT-thr[key]<sec)return false;thr[key]=simT;return true}; // throttle feed lines / numbers that would repeat every second
 const rollBoulder=(x0,z0,x1,z1,speed,room)=>{if(rolled)return;rolled=true;
  const rid=room!==undefined?room:A.roomOf[cellAt({x:x0,z:z0})],pl=G.placed.find(q=>A.roomOf[q.rect.y*N+q.rect.x]===rid&&G.plans[q.pi].site==='deadend'),pr=pl&&R3.propAt(pl.rect.x,pl.rect.y);
  const idol=propPart(pr,'idol'),rk=propPart(pr,'boulderRock');if(idol)idol.visible=false;if(rk)rk.visible=false;if(F)return;
  const L=Math.max(.05,Math.hypot(x1-x0,z1-z0)),d=[(x1-x0)/L,(z1-z0)/L],rock=makeBoulder(x0,z0);R3.addActor(rock);
  tween(L/(speed||3)*1000,u=>{const s=L*u;rock.group.position.x=x0+d[0]*s;rock.group.position.z=z0+d[1]*s;rock.spin(d,s);
   if(!rock.fin&&Math.random()<.5)R3.shake(.045);if(u>=1&&!rock.fin){rock.fin=true;R3.shake(.25);UI.buzz('big');for(let i=0;i<4;i++)puff('dust',rock.group.position.x+(Math.random()-.5)*.5,.25,rock.group.position.z+(Math.random()-.5)*.5,1.7)}})};
 const shootArrow=(x0,z0,x1,z1,speed)=>{if(F)return;const L=Math.max(.05,Math.hypot(x1-x0,z1-z0)),d=[(x1-x0)/L,(z1-z0)/L],arr=makeArrow(x0,z0,d);R3.addActor(arr);
  tween(L/(speed||5)*1000,u=>{arr.group.position.x=x0+(x1-x0)*u;arr.group.position.z=z0+(z1-z0)*u;if(u>=1&&!arr.done){arr.done=true;puff('hit',x1,.35,z1,.8)}})};
 const hurt=(id,dmg,col,kind)=>{const a=actorOf(id);if(!a)return;hitT[id]=simT;num(a,'-'+Math.round(dmg),col);if(!F&&a.alive&&a.hit)a.hit(kind||'hit')};
 const lairWobble=o=>{const pr=R3.propAt(o.rect.x,o.rect.y);if(pr&&!F)tween(260,u=>{pr.rotation.z=Math.sin(u*Math.PI*3)*(1-u)*.06})};
 // ---------- per-frame state sync ----------
 const sync=()=>{
  const al=Math.max(0,Math.min(1,(simT-raid.t)/DT));
  for(const u of raid.units){uMap.set(u.id,u);let v=V.get(u.id);if(!v){v={u,a:null,hp:-1,carry:-1};V.set(u.id,v)}
   if(v.a&&u.alive&&!v.a.alive)retire(v); // respawned / raised again: a fresh body
   if(!v.a){if((!u.visible&&!u.hid)||!u.alive||u.gone)continue;v.a=mkActor(u,null);v.hp=v.carry=-1;if(!F&&(risen.delete(u.id)||(u.side==='m'&&simT>.5))){v.a.rise();const p=v.a.group.position;R3.addActor(Look.ring(p.x,.1,p.z,.6,'#b07aff',.6))}
    if(u.side==='h'&&!breached&&!stackSaid){stackSaid=true;say(v.a,'Stack up…',1800)}
    if(onSeen[u.id]){say(v.a,onSeen[u.id],1800);delete onSeen[u.id]}}
   const a=v.a,p=a.group.position,x=u.px!=null?u.px+(u.x-u.px)*al:u.x,z=u.pz!=null?u.pz+(u.z-u.pz)*al:u.z,dx=x-p.x,dz=z-p.z;
   p.x=x;p.z=z;
   if(u.alive){const mv=u.anim==='walk';a.forceWalk=mv;
    if(mv&&dx*dx+dz*dz>1e-8)a.yawT=Math.atan2(dx,dz);else if(a.one!=='attack'){if(u.face)a.face(u.face.x,u.face.z);else if(typeof u.yaw==='number')a.yawT=u.yaw}}
   else{a.forceWalk=false;if(a.alive){a.die();setBar(a,0);a.setCarry(0)}}
   if(!a.gone)a.group.visible=(!!u.visible||!!u.hid||!a.alive)&&!LURKS(u);a.awake=!u.hid;if(u.mech&&u.mech.coffin)flock(v,u);const st=!!(u.fx&&u.fx.stone);if(st!==!!a.stone&&a.petrify&&(st||u.alive))a.petrify(st); /* enemies: the mimic sits there as a closed chest while hidden */
   if(u.hp!==v.hp||(u.carry||0)!==v.carry){v.hp=u.hp;const c=u.side==='h'?Math.round(u.carry||0):0;if(c!==v.carry&&u.side==='h')a.setCarry(c);v.carry=c;setBar(a,u.alive?u.hp/u.max:0)}}
  for(const o of LV.values()){const l=o.l;if(l.hp!==o.hp){o.hp=l.hp;setBar(o,l.hp/(l.max||1),Math.max(0,Math.round(l.hp))+'')}}
  syncPiles();lids();
  darkSrc=raid.units.filter(u=>u.mech&&u.mech.snuff&&u.alive&&u.visible&&!u.gone&&u.room>=0).map(u=>{const v=V.get(u.id),p=v&&v.a?v.a.group.position:u;return{key:u.room,x:p.x,z:p.z,cells:A.rooms[u.room].cells,k:1}});
  // camera: the fight if there is one, otherwise the heroes on the move
  const fight=[],moving=[];
  for(const v of V.values()){const u=v.u,a=v.a;if(!a||!u.alive||!u.visible)continue;
   if(u.state==='fighting'||u.anim==='attack'||(hitT[u.id]!==undefined&&simT-hitT[u.id]<1.5))fight.push(a);else if(u.side==='h'&&u.anim==='walk')moving.push(a)}
  for(const o of LV.values())if(o.alive&&hitT[o.l.id]!==undefined&&simT-hitT[o.l.id]<1.5)fight.push(o);
  fx.focus=fight.length?fight:moving.length?moving:null;
  hud()};
 // ---------- events ----------
 const on=e=>{const ty=e.e,u=byId(e.who),a=actorOf(e.who);
  switch(ty){
  case'spawn':log('➜ <b>'+cap(e.name||'The raiders')+'</b> ('+ids(e.heroes).length+') come down the stairs','sys');break;
  case'breach':{breached=true;const lead=raid.units.find(h=>h.side==='h'&&h.alive&&actorOf(h.id));const la=lead&&actorOf(lead.id);
   if(la&&!F){la.face(ex0,ez0);la.kick();say(la,'BREACH!',1400,'bad')}
   R3.setDoor(true);if(!F){R3.shake(.22);UI.buzz('big')}for(const k of[-.7,-.25,.25,.7])puff('dust',ex0-sdx*.25-sdz*k,.3,ez0-sdz*.25+sdx*k,1.4);puff('hit',ex0,.55,ez0,1.8);
   log('💥 The raiders <b>kick in the door</b>','sys');break}
  case'swing':{if(!a||F)break;const tg=actorOf(e.target),hero=u&&u.side==='h',ms=((e.impactIn!=null?e.impactIn:e.dur||.6)*1000)+420;
   if(tg){a.attack(tg);markTarget(a,tg,hero,ms);attackLine(a,tg,hero,ms)}else{if(e.x!=null)a.face(e.x,e.z);a.attack(null)}break}
  case'attack':{const tu=byId(e.target),hero=u?u.side==='h':e.who&&e.who[0]==='h',col=hero?'#ffd23a':'#ff6a4a',ta=actorOf(e.target);
   if(!ta)break;hitT[e.target]=simT;
   if(!F&&ta.alive&&ta.hit)ta.hit(a&&a.cfg?a.cfg.hitFx:'hit');if(hero&&e.dmg===0&&tu&&tu.ab&&tu.ab.rage){num(ta,'🛡 immune','#ffb0a0');if(every('imm'+tu.id,4))log('🐻 Physical blows do <b>nothing</b> to the enraged '+NM(tu),'mm');break}num(ta,'-'+Math.round(e.dmg),col);
   const more=(e.also||[]).map(o=>({u:byId(o.target),a:actorOf(o.target),dmg:o.dmg})).filter(o=>o.a);
   for(const o of more)hitT[o.u?o.u.id:'']=simT;
   if(e.poison)for(const x of[tu,...more.map(o=>o.u)])if(x&&!poisoned.has(x.id)){poisoned.add(x.id);log('🧪 '+NM(x)+' is <b>poisoned</b>','mm')}
   if(e.aoe){const burns=e.aoe==='Fireball'||e.aoe==='Dragonfire',kind=burns?'fire':e.aoe==='Cleave'||e.aoe==='Sweep'?'hit':'magic';if(a)num(a,e.aoe+'!','#ffb060');
    if(!burns&&a){const p=a.group.position;puff(kind,p.x,.35,p.z,2.2)}
    for(const x of[ta,...more.map(o=>o.a)]){const p=x.group.position;puff(kind,p.x,.3,p.z,burns?2:1.5)}
    for(const o of more){if(!F&&o.a.alive&&o.a.hit)o.a.hit(kind);num(o.a,'-'+Math.round(o.dmg),col)}
    if(more.length){log(NM(u)+'\'s <b>'+e.aoe+'</b> hits '+(more.length+1)+(hero?' monsters':' heroes')+' <span class=d>−'+Math.round(e.dmg)+'</span> each',hero?'hh':'mm',5200);break}}
   if(tu)log(NM(u)+' hits '+NM(tu)+' <span class=d>−'+Math.round(e.dmg)+'</span> <span class=dim>('+Math.max(0,Math.round(e.hp))+'/'+tu.max+' HP)</span>',hero?'hh':'mm',5200);
   else if(LV.get(e.target)){const o=LV.get(e.target);lairWobble(o);puff('dust',o.group.position.x+(Math.random()-.5)*.3,.3,o.group.position.z+(Math.random()-.5)*.3,1.2)}
   break}
  case'miss':{const ta=actorOf(e.target);if(e.gust){num(ta,'🌪 blown away','#e0d4b4');puff('dust',e.x,.45,e.z,.8);break}num(e.blind?a:ta,e.dodge?'dodge':e.blind?'can\'t see':'miss','#b8b8c8');break}
  case'attackLair':{const o=LV.get(e.lair);if(!o)break;hitT[o.l.id]=simT;num(o,'-'+Math.round(e.dmg),'#ffd23a');lairWobble(o);
   puff('dust',o.group.position.x+(Math.random()-.5)*.3,.3,o.group.position.z+(Math.random()-.5)*.3,1.2);
   if(every('lair'+e.lair,2.5))log('🔨 '+ids(e.who).map(i=>NM(byId(i))).join(', ')+' smash the <b class=m>'+o.name+'</b> <span class=d>−'+Math.round(e.dmg)+'</span> ('+Math.max(0,Math.round(e.hp))+'/'+(o.l.max||'?')+')','hh');break}
  case'lairDestroyed':{const o=LV.get(e.lair);if(!o)break;o.alive=false;setBar(o,0,'💥');
   log('💥 <b class=m>'+o.name+'</b> collapses! It will spawn no more minions.','sys');if(!F){R3.shake(.25);UI.buzz('big');R3.hurt()}
   const pr=R3.propAt(o.rect.x,o.rect.y),fin=u=>{if(pr){pr.scale.y=1-.82*u;pr.position.y=.07-.05*u;pr.rotation.z=.18*u}};
   if(F){fin(1);o.gone=true;break}
   tween(1400,fin);for(let i=0;i<5;i++)tween(i*260+1,k=>{if(k>=1)puff(i%2?'fire':'dust',o.group.position.x+(Math.random()-.5)*.6,.3,o.group.position.z+(Math.random()-.5)*.6,1.6)});
   tween(2200,k=>{if(k>=1)o.gone=true});break}
  case'heal':{const ta=actorOf(e.target);if(!ta)break;num(ta,'+'+Math.round(e.amount),'#7dff9a');const p=ta.group.position;puff('magic',p.x,.3,p.z,.7);break}
  case'die':{const v=V.get(e.who);if(v&&v.a&&v.a.alive){if(!F&&u&&u.side==='h'){const p=v.a.group.position;R3.shake(.08);UI.buzz('hit');if(u.carry>0||v.carry>0)Look.VFX.coins(p.x,.35,p.z,16);R3.addActor(Look.ring(p.x,.1,p.z,.55,'#9ad0ff',.5))}if(feeds&&u&&MIN[u.k]?MIN[u.k].type!=='undead':feeds)v.a.lie=true;v.a.die();setBar(v.a,0);v.a.setCarry(0)}
   if(u&&u.side==='h')log('☠ '+NM(u)+' <span class=d>falls</span>'+(e.why==='trap'?' to a trap':e.why==='poison'?' to poison':e.why==='stone'?', left behind as a statue':''),'sys');
   else if(u)log('☠ '+NM(u)+' is slain','sys');poisoned.delete(e.who);hud(true);break}
  case'poison':{num(a,'🧪-'+Math.round(e.dmg),'#9aff5a');if(!e.left)poisoned.delete(e.who);break}
  case'revive':{if(a){const p=a.group.position;puff('magic',p.x,.3,p.z,1.6)}say(a,'Not yet!',1800,'bad');log('📿 '+NM(u)+' <b>gets back up</b>','mm');break}
  case'respawn':{const p=u?{x:u.x,z:u.z}:null;if(p)puff('magic',p.x,.3,p.z,1.4);if(u)risen.add(u.id);log('✨ '+NM(u)+' respawns at its lair','mm');break}
  case'rise':{const h=byId(e.hero),p=e.x!=null?{x:e.x,z:e.z}:u?{x:u.x,z:u.z}:null;if(p)puff('magic',p.x,.3,p.z,1.5);if(u)risen.add(u.id);
   log('💀 '+(e.pact?'The Grave Pact':'The Bone Chalice')+' raises '+(h?NM(h):'a hero')+' as your skeleton','mm');break}
  case'squadWiped':log('💀 <b>'+cap(((I.parties||[])[e.party]||{}).name||'The party')+'</b> is wiped out','sys');break;
  case'loot':{if(!a)break;if(!F&&a.alive){const q=pileOf(e.room);if(q&&u&&u.anim!=='walk')a.face(q.x,q.z)}
   if(!F&&(lootT[e.who]===undefined||simT-lootT[e.who]>1.2)){lootT[e.who]=simT;const q=e.sx!=null?{x:e.sx,z:e.sz,k:e.sk}:pileOf(e.room);if(q){puff('hit',q.x,.2,q.z,.8);flyLoot(a,q)}}break}
  case'doorOpen':{const m=doorMid(e);if(!e.secret)R3.openDoor(e.cell,e.d,!!e.burst);if(e.burst){puff('dust',m.x,.3,m.z,2);puff('hit',m.x,.5,m.z,1.6)}break}
  case'burst':{const x=ids(e.monsters).map(actorOf).find(Boolean);if(x)say(x,'NOW!',1600,'bad');log('💥 The ambushers <b>burst through the door</b>','mm');break}
  case'trap':{const pn=(typeof PLANS!=='undefined'&&PLANS[e.plan]||{}).name||e.name/* perks batch C: Swinging Blade */||'Trap',fk=e.plan==='pit'?'fire':'spikes',hs=e.heroes?ids(e.heroes):ids(e.who),per=e.per!=null?e.per:e.dmg;
   if(every('trap'+e.room+':'+e.plan,3))log('🪤 <b>'+pn+'</b> springs: '+Math.round(e.dmg)+' damage','mm');
   for(const id of hs){const x=actorOf(id);if(!x)continue;const p=x.group.position;puff(fk,p.x,Actors.FY,p.z,1.1);hurt(id,per,'#ff9a3a',fk==='fire'?'fire':'hit')}break}
  case'weaken':if(!every('wk'+e.squad+':'+e.room,5))break;log('🕸 The trap weakens the party\'s attacks (×'+e.mult+')','mm');break;
  case'fire':{if(e.kind==='rock'||e.kind==='web'||e.kind==='gaze'||e.kind==='bomb'||(e.kind==='bolt'&&e.who&&e.who[0]==='m'&&!(a&&a.cfg&&a.cfg.ranged==='bolt'))/* perks batch C: goblin bomber, necromancer apprentice */){if(!F&&a){const p=a.group.position,tg=actorOf(e.target),q=tg?tg.group.position:{x:e.toX,y:Actors.FY,z:e.toZ}; /* enemies: troll rock, spider web, medusa gaze */
    R3.addActor(Actors.projectile(e.kind==='bomb'?'rock':e.kind,new THREE.Vector3(p.x,p.y+(a.height||.5)*.75,p.z),new THREE.Vector3(q.x,(q.y||Actors.FY)+.3,q.z)))}break}
   if(e.who&&byId(e.who))break; // a unit's own bolt/arrow/breath: its actor already draws it
   if(e.kind==='boulder'){if(!rolled){log('🪨 The golden monkey is lifted… <b>the boulder rolls!</b>','mm');say(actorOf(e.by),'Mine! …uh oh.',1800,'bad')}rollBoulder(e.x,e.z,e.toX,e.toZ,e.speed,e.room)}else shootArrow(e.x,e.z,e.toX,e.toZ,e.speed);break}
  case'arrow':{const id=e.hero||e.who;if(every('slit'+e.room,1.5))log('🏹 <b>Arrow Slits</b> loose at the raiders','mm');
   if(e.x!=null&&e.toX!=null)shootArrow(e.x,e.z,e.toX,e.toZ,e.speed);hurt(id,e.dmg,'#ff9a3a','hit');break}
  case'boulder':{const by=byId(e.by);if(!rolled)log('🪨 The golden monkey is lifted… <b>the boulder rolls!</b>','mm');if(by&&!rolled)say(actorOf(by.id),'Mine! …uh oh.',1800,'bad');
   if(e.cells&&e.cells.length){const d=DIRS[e.dir]||[0,0],c=e.cells.map(cellC),s=c[0],t=c[c.length-1];rollBoulder(s.x-d[0]*.25,s.z-d[1]*.25,t.x+d[0]*.4,t.z+d[1]*.4,e.speed||3,e.room)}
   else rollBoulder(e.x!=null?e.x:0,e.z!=null?e.z:0,e.toX!=null?e.toX:0,e.toZ!=null?e.toZ:0,e.speed||3,e.room);
   if(!crushed){for(const id of ids(e.heroes))hurt(id,e.dmg,'#ff9a3a','hit');for(const o of e.monsters||[])hurt(o.target,o.dmg,'#ffd23a','hit')}break}
  case'crush':crushed=true;hurt(e.who||e.target,e.dmg,u&&u.side==='h'?'#ff9a3a':'#ffd23a','hit');break;
  case'unlock':{const pl=G.placed.find(q=>A.roomOf[q.rect.y*N+q.rect.x]===e.room&&G.plans[q.pi].type==='prison');if(!pl)break;const dx=pl.rect.x+.5,dz=pl.rect.y+.5,hs=ids(e.who).map(actorOf).filter(Boolean);
   for(const x of hs)if(!F&&x.alive&&x.one!=='attack'){x.face(dx,dz);if(e.method==='bust')x.attack(null)}
   if(e.method==='bust')puff('dust',dx,.3,dz,.9);else puff('hit',dx,.3,dz,.5);
   if(hs[0]&&e.max&&every('unlock'+e.room,1))num(hs[0],(e.method==='pick'?'🗝️ picking ':'🔨 busting ')+Math.round(100*(1-e.left/e.max))+'%','#cfe0ff');break}
  case'freed':{const pl=G.placed.find(q=>q.pi===e.pi)||G.placed.find(q=>A.roomOf[q.rect.y*N+q.rect.x]===e.room&&G.plans[q.pi].type==='prison');if(!pl)break;
   log('🔓 The heroes '+(e.method==='pick'?'pick the lock':'bust the door')+': the prisoner runs for the entrance','sys');
   const pr=R3.propAt(pl.rect.x,pl.rect.y);if(pr)pr.traverse(o=>{if(o.name==='captive')o.visible=false;if(o.name==='cellDoor'){if(F)o.rotation.y=-1.9;else tween(500,u=>{o.rotation.y=-1.9*u})}});
   const p0=raid.units.find(x=>x.side==='x');if(p0){if(actorOf(p0.id))say(actorOf(p0.id),'Free!',1800);else onSeen[p0.id]='Free!'}break}
  case'lockWork':{const hs=ids(e.who).map(i=>({u:byId(i),a:actorOf(i)})).filter(x=>x.a),mid=doorMid(e),magic=e.method==='magic',key=e.cell+':'+e.d;
   if(!thr['lk'+key]){log('🔒 A <b>locked door</b>! '+(magic?(hs[0]?NM(hs[0].u):'A magic user')+' starts to unravel the spell':'The raiders start battering it down'),'sys');if(hs[0])say(hs[0].a,magic?'I can open this.':'Break it down!',2200,'warn')}
   if(every('lk'+key,1)){puff(magic?'magic':'dust',mid.x,.4,mid.z,.9);if(hs[0]&&e.max)num(hs[0].a,(magic?'✨ unlocking ':'🔨 bashing ')+Math.round(100*(1-e.left/e.max))+'%','#cfe0ff')}
   for(const x of hs)if(!F&&x.a.alive&&x.a.one!=='attack'&&!magic&&every('lkh'+x.u.id,1.2))x.a.attack(null);break}
  case'lockOpen':{const key=e.cell+':'+e.d,mid=doorMid(e);openedLocks.add(key);boardTokens();puff(e.method==='magic'?'magic':'dust',mid.x,.4,mid.z,2);
   log(e.method==='magic'?'🔓 The magic lock <b>dissolves</b>':'💥 The locked door is <b>smashed open</b>','sys');break}
  case'ambushGather':{const ms=ids(e.monsters).map(byId).filter(Boolean);if(ms.length)log('👁 '+(e.phase==='post'?'The monsters take ambush positions':'The monsters converge on the party')+' ('+ms.map(m=>m.name).join(', ')+')','mm');break}
  case'ambush':{const ms=ids(e.monsters).map(byId).filter(Boolean);log('⚠ <b>Ambush!</b> '+ms.map(m=>m.name).join(', ')+' spring into the room','mm');if(ms[0])say(actorOf(ms[0].id),'Ambush!',2200,'bad');break}
  case'decide':{if(!u)break;const n=e.impression?e.impression.minions:0,ret=e.choice==='retreat';
   log('🧠 '+NM(u)+': '+Math.round(e.carried||0)+'g, '+guards(n)+' seen — '+(ret?'<b>retreating</b> ('+(WHY[e.reason]||e.reason)+', '+Math.round((e.hp||0)*100)+'% HP)':'pressing on'),'dec');
   say(a,ret?FALL_BACK[e.reason]||'Fall back!':'Pressing on!',2600,ret?'warn':'');break}
  case'flee':{if(!u)break;
   if(e.from){log('🏃 '+NM(u)+' bolts alone with <span class=d>'+Math.round(e.carried||0)+'g</span> ('+(e.reason==='loaded'?'bags full':'badly hurt')+')','dec');say(a,'I\'m out of here!',2600,'warn')}
   else{log('😨 <b>'+cap(((I.parties||[])[e.party]||{}).name||'The party')+'</b>: morale breaks at '+Math.round((e.hp||0)*100)+'% HP — retreating with '+Math.round(e.carried||0)+'g','dec');say(a,'Run!',2600,'warn')}break}
  case'escape':{if(e.prisoner||(u&&u.side==='x')){if(a){const p=a.group.position;puff('magic',p.x,1.3,p.z,1.2)}break}out[e.who]=e.loot||0;log('🏁 '+NM(u)+' <span class=yes>escapes</span> with <span class=d>'+(e.loot||0)+'g</span>','hh');
   if(a){const p=a.group.position;puff('magic',p.x,1.3,p.z,1.6);puff('hit',p.x,1.4,p.z,1.4);}if(!F&&e.loot>0){R3.hurt();UI.buzz('no')}hud(true);break}
  case'leave':if(a){const p=a.group.position;puff('magic',p.x,1.2,p.z,1.2)}break;
  case'timeout':out[e.who]=e.loot||0;log('⌛ '+(u?NM(u):'A hero')+' is still inside at the time limit with '+(e.loot||0)+'g','sys');break;
  case'think':if(a&&!F&&a.alive)a.interact('think',(e.dur||1)*1000);break;
  case'look':case'poke':case'warm':if(a&&!F&&a.alive){if(e.x!=null)a.face(e.x,e.z);a.interact(ty,(e.dur||1.5)*1000)}break;
  case'alert':if(u&&u.side==='m'&&e.why!=='hit'&&every('al'+e.who,4))say(a,'!',900,'bad');break;
  /* ---- heroes: levels ---- a returning veteran speaks up on the stairs; abilities and disarmed traps get a bubble */
  case'veteran':{const hs=typeof Heroes!=='undefined'?Heroes.vetsOf(G.L.wave).find(x=>x.name===e.name):null,txt=hs?Heroes.announce(hs):(e.title||e.name)+' is back — level '+e.lvl+'!';
   const line=hs&&hs.know&&hs.know.loot&&hs.know.loot.length?'I know where the gold is.':hs&&hs.know&&hs.know.traps&&hs.know.traps.length?'I remember your traps.':'I know the way.';
   if(a)say(a,line,3000,'warn');else onSeen[e.who]=line;log('⭐ '+txt,'sys');break}
  case'ability':{const nm=e.name||e.ab;if(a&&(e.ab==='taunt'||e.ab==='rally'||e.ab==='rites')&&every('ab'+e.who+e.ab,3))say(a,nm+'!',1600);break}
  case'disarm':if(a)say(a,'I know this trap — disarmed!',2400);break;
  /* ---- enemies: statuses and kind mechanics (enemies.js events) ---- */
  case'status':{if(!a)break;const L=ST_FX[e.k];if(!L)break;const p=a.group.position;if(every('st'+e.who+e.k,1.5))num(a,L[0],L[1]);
   if(L[2])puff(L[2],p.x,.35,p.z,1);if(L[3]&&every('stl'+e.who+e.k,3))log(L[3].replace('#',NM(u)).replace('$',e.dur),'mm');break}
  case'burn':if(a){hitT[e.who]=simT;num(a,'🔥-'+Math.round(e.dmg),'#ff8a3a')}break;
  case'drain':num(a,'+'+Math.round(e.amount),e.why==='leech'?'#ff4a6a':'#7dff9a');if(a&&e.why==='leech'&&every('dr'+e.who,4))log('🩸 '+NM(u)+' <b>drinks</b> '+Math.round(e.amount)+' HP','mm');break;
  case'absorb':if(e.gold){num(actorOf(e.target),'🪙 -'+Math.round(e.amount),'#ffd040');if(a){const p=actorOf(e.target);if(p&&!F)Look.VFX.coins(p.group.position.x,.35,p.group.position.z,6)}break}log('🧊 '+NM(u)+' dissolves <b>'+Math.round(e.amount)+'g</b> out of '+NM(byId(e.target))+'\'s bag','mm');break;
  case'reveal':if(a){a.awake=true;if(fx.bars&&!fx.bars.has(a))barFor(a);const p=a.group.position;if(u&&u.k==='drip'){a.y0=Actors.FY;puff('magic',p.x,.4,p.z,1.2);break}puff('dust',p.x,.3,p.z,1.4);say(a,'SURPRISE!',1800,'bad')}if(u&&u.k==='drip')break;log('📦 The treasure chest was a <b>'+(u?u.name:'Mimic')+'</b>!','mm');break;
  case'perkC':{const s=typeof PerkFxC!=='undefined'?PerkFxC.feed(e,id=>NM(byId(id))):'';if(s)log(s,'mm');break} /* perks batch C (perkfx-c.js) */
  case'perkB':{const s=typeof PerkFxB!=='undefined'?PerkFxB.feed(e,id=>NM(byId(id))):'';if(s)log(s,'mm'); /* perks batch B (perkfx-b.js) */
   if(e.x!=null)puff(e.k==='demon'||e.k==='orb'?'fire':'magic',e.x,.35,e.z,e.k==='demon'?2.4:1.3);if(a&&e.dmg)num(a,'-'+Math.round(e.dmg),'#c89aff');
   if(e.k==='rearm'&&e.plan==='boulder'){rolled=false;const pl=G.placed.find(q=>A.roomOf[q.rect.y*N+q.rect.x]===e.room&&G.plans[q.pi].site==='deadend'),pr=pl&&R3.propAt(pl.rect.x,pl.rect.y);for(const n of['idol','boulderRock']){const o=propPart(pr,n);if(o)o.visible=true}}
   if(a&&e.k==='sit')say(a,'Not… done…',1600,'bad');else if(a&&e.k==='getup')say(a,'STILL HERE!',1600,'bad');else if(a&&e.k==='resist')say(a,'No naps!',1400);else if(a&&e.k==='pin')say(a,'I\'m stuck!',1600,'bad');break}
  case'summon':for(const id of ids(e.units)){const x=byId(id);if(x)puff('magic',x.x,.4,x.z,1)}{const n=ids(e.units).length,what=n+' '+minName(e.k,n).toLowerCase();
   if(e.why==='split'){if(a&&!F){const p=a.group.position;R3.addActor(Look.ring(p.x,.1,p.z,1,'#5af0d8',.5))}log('🫧 '+NM(u)+' <b>splits</b> into '+what,'mm')}
   else if(e.why==='crew'){if(a&&!F){const p=a.group.position;for(let i=0;i<4;i++)puff(i%2?'fire':'dust',p.x+(Math.random()-.5)*.7,.3,p.z+(Math.random()-.5)*.7,1.7);R3.shake(.2)}log('🛞 '+NM(u)+' <b>falls apart</b>: '+what+' tumble out','mm')}
   else if(e.why==='raise'){if(every('ra'+e.who,8))log('⚰️ '+NM(u)+' <b>raises</b> a skeleton','mm')}
   else{say(a,'Children of the night!',2200,'bad');log('🦇 '+NM(u)+' calls '+what,'mm')}}break;
  /* ---- Draconic and Undead ---- */
  case'scream':if(!F&&a){const p=a.group.position;for(let i=0;i<3;i++)tween(i*140+1,k=>{if(k>=1)R3.addActor(Look.ring(p.x,.2+i*.12,p.z,e.r*(.5+i*.25),'#a8ffe8',.7))});R3.shake(.08)}say(a,'AAAIIIEEE!',1500,'bad');log('😱 '+NM(u)+' <b>screams</b> down the hallway: '+ids(e.heroes).map(i=>NM(byId(i))).join(', ')+' freeze','mm');break;
  case'eat':if(a&&!F){a.face(e.x,e.z);a.interact('poke',(e.dur||1.5)*1000);puff('hit',e.x,.15,e.z,.8)}log('🍖 '+NM(u)+' <b>eats</b> what is left of '+NM(byId(e.target)),'mm');break;
  case'eaten':{const v=V.get(e.target);if(v&&v.a)v.a.lie=false;break}
  case'bats':if(a){dropBar(a);const p=a.group.position;puff('dust',p.x,.4,p.z,1.4);if(!F)Look.VFX.magic(p.x,.4,p.z,1.4,'#8a1a3a')}log('🦇 '+NM(u)+' turns into <b>bats</b> and flees to the coffin','mm');break;
  case'coffin':if(e.state==='rise'){if(a){if(!fx.bars.has(a))barFor(a);const v=V.get(e.who);if(v)v.hp=-1;a.group.visible=true;if(!F)a.rise();say(a,'Who dares wake me?',2200,'bad')}puff('magic',e.x,.4,e.z,1.6);log('⚰️ '+NM(u)+' <b>rises</b> from the coffin','mm')}else{puff('dust',e.x,.35,e.z,1.2);log('⚰️ '+NM(u)+' rests in the coffin, healing','mm')}break;
  case'smash':{const v=V.get(e.who[0]);for(const id of e.who){const x=actorOf(id);if(x&&!F&&x.alive&&x.one!=='attack'){x.face(e.x,e.z);x.attack(null)}}puff('dust',e.x+(Math.random()-.5)*.3,.35,e.z+(Math.random()-.5)*.3,1.2);if(!F)R3.floatText(e.x,.9,e.z,'-'+Math.round(e.dmg),'#ffd23a',18);
   if(every('sm'+e.what,2.5))log('🔨 The heroes smash the <b class=m>'+(e.what==='coffin'?'Vampire\'s coffin':'Lich\'s phylactery')+'</b> ('+e.hp+'/'+e.max+')','hh');break}
  case'staked':puff('fire',e.x,.4,e.z,1.8);if(!F){R3.shake(.2);UI.buzz('big')}log('⚰️ The heroes break the coffin open: '+NM(u)+' is <b>finished</b>','sys');break;
  case'phylBroken':{for(const n of['phylactery','relic']){const pr=R3.propAt(Math.floor(e.x),Math.floor(e.z),n);if(pr){const fin=k=>{pr.scale.y=1-.85*k;pr.rotation.z=.2*k};if(F)fin(1);else tween(900,fin)}}puff('magic',e.x,.5,e.z,2.4);if(!F){Look.VFX.magic(e.x,.5,e.z,2.4,'#9a5aff');R3.shake(.3);UI.buzz('big');R3.hurt()}log('💜 The <b>phylactery shatters</b>. The Lich and its relic are lost for good','sys');break}
  case'lich':if(e.state==='come'){if(a){if(!fx.bars.has(a))barFor(a);const v=V.get(e.who);if(v)v.hp=-1;if(!F){a.rise();Look.VFX.magic(e.x,.5,e.z,2,'#9a5aff');R3.addActor(Look.ring(e.x,.1,e.z,.9,'#9a5aff',.8))}say(a,e.n?'Death is a door.':'You trespass among the dead.',2200,'bad')}log('☠️ '+NM(u)+' '+(e.n?'<b>returns</b> at '+(100-10*e.n)+'% strength':'<b>appears</b>'),'mm')}
   else{if(a){dropBar(a);if(!F)Look.VFX.soul(e.x,.3,e.z,'#b07aff')}log('☠️ '+NM(u)+' falls, and its soul flies back to the <b>phylactery</b>','mm')}break;
  case'eggBroken':{const o=u&&LV.get(u.lair);if(o){o.alive=false;dropBar(o);o.gone=true}}puff('hit',e.x,.3,e.z,1.6);if(!F){Look.VFX.magic(e.x,.3,e.z,1.6,'#dcebff');R3.hurt()}log('🥚 The heroes break a <b>Silverblood Egg</b>. It is gone for good','sys');break;
  case'blood':if(a){num(a,'🩸 the blood!','#e6f2ff');const p=a.group.position;if(!F){Look.VFX.sparkle(p.x,.3,p.z,'#e6f2ff',22,.3);a.tint('#dfe8f6',.4);const e2=Enemies.ELEMENTS[u.el];if(e2)a.elCol=e2.col}say(a,'It is mine!',1800,'bad')}log('🩸 '+NM(u)+' has <b>earned the silver blood</b>','mm');break;
  case'mend':{const ta=actorOf(e.target);if(ta&&!F){const p=ta.group.position;Look.VFX.sparkle(p.x,.25,p.z,'#dcebff',14,.25)}if(every('md'+e.who,8))log('🩸 '+NM(u)+' heals '+NM(byId(e.target))+' with its blood','mm');break}
  case'rage':if(a){num(a,'😡 enraged','#ff7a4a');const p=a.group.position;puff('hit',p.x,.5,p.z,1.6);if(!F)a.tint('#ff3a1a',.22)}log('🐻 '+NM(u)+' is <b>enraged</b>: 1.5× damage, and only magic can hurt it','mm');break;
  case'ooze':if(!F){for(let i=0;i<9;i++){const an=i*.698,r=e.r*(.25+.6*((i*37%10)/10));puff('magic',e.x+Math.cos(an)*r*.5,.12,e.z+Math.sin(an)*r*.5,.5)}R3.addActor(Look.ring(e.x,.1,e.z,e.r,'#2f7a12',.8));Look.VFX.magic(e.x,.2,e.z,1.6,'#8ae04a')}
   if(ids(e.heroes).length&&every('ooze',2))log('🟢 '+NM(u)+' <b>bursts</b>: '+ids(e.heroes).map(i=>NM(byId(i))).join(', ')+' wade through the muck','mm');break;
  case'cleanse':{const ta=actorOf(e.target);num(ta,'✨ cleansed','#fff0b0');if(ta&&!F){const p=ta.group.position;Look.VFX.sparkle(p.x,.2,p.z,'#fff0b0',16,.25);R3.addActor(Look.ring(p.x,.1,p.z,.6,'#fff0b0',.5));if(e.stone)puff('dust',p.x,.35,p.z,1.3)}
   if(e.stone)log('✨ '+NM(u)+' breaks the stone: '+NM(byId(e.target))+' <b>moves again</b>','hh');else if(every('cl'+e.who,4))log('✨ '+NM(u)+' cleanses '+NM(byId(e.target)),'hh');break}
  case'free':num(a,'free!','#b0ffb0');break;
  case'dark':if(every('dk'+e.who,6))log('🌑 '+NM(u)+' <b>drinks the light</b>: every blow in the dark is a coin toss','mm');break;
  case'heads':if(a)a.headN=e.n;if(e.grow){num(a,'🐍 a new head!','#6af0c0');if(a){const p=a.group.position;puff('magic',p.x,.6,p.z,1.6)}log('🐍 '+NM(u)+' grows <b>another head</b> ('+e.n+')','mm')}break;
  case'charge':say(a,'CHARGE!',1400,'bad');if(every('ch'+e.who,4))log((u?u.icon:'🐂')+' '+NM(u)+' <b>charges</b> '+NM(byId(e.target)),'mm');break;
  case'walls':{const pl=G.placed.find(q=>A.roomOf[q.rect.y*N+q.rect.x]===e.room&&G.plans[q.pi].id===e.plan),pr=pl&&R3.propAt(pl.rect.x,pl.rect.y),close=e.state==='close';
   if(close)log('🗜 The <b>Closing Walls</b> grind shut!','mm');
   for(const w of[propPart(pr,'wallA'),propPart(pr,'wallB')])if(w){const z0=w.userData.z0,z1=close?z0*.45:z0,zs=w.position.z;if(F)w.position.z=z1;else tween(close?600:900,k=>{w.position.z=zs+(z1-zs)*k})}break}
  case'perk':{/* perks batch A (perkfx-a.js): damage numbers, spawns, the turncoat's body swap, a feed line */const c=e.card,fire=c==='perk_inferno_moat',tg=byId(e.target),n=ids(e.units).length;
   for(const o of e.hits||[]){const x=actorOf(o.id);if(x){const p=x.group.position;puff(fire?'fire':'dust',p.x,Actors.FY,p.z,1.1)}hurt(o.id,o.dmg,'#ff9a3a',fire?'fire':'hit')}
   for(const id of ids(e.units)){const x=byId(id);if(x)puff('dust',x.x,.4,x.z,1)}
   if(e.turn){const v=V.get(e.from);if(v)retire(v);if(a){const p=a.group.position;puff('magic',p.x,.5,p.z,1.6)}}
   if(e.tp)for(const id of ids(e.heroes)){const x=byId(id);if(x)puff('magic',x.x,.5,x.z,1.4)}
   const L={perk_first_bite:()=>'😱 '+NM(u)+' <b>jumps out</b> at '+NM(tg)+': double damage',perk_pickpockets:()=>'🤏 '+NM(u)+' snatches <b>'+e.amount+'g</b> back from '+NM(tg),
    perk_belly_flop:()=>'💥 '+NM(u)+' <b>falls on the heroes</b>: '+e.dmg+' damage',perk_scary_graffiti:()=>'💬 The raiders read the <b>writing on the wall</b>… and feel less brave',
    perk_squeaky_hinges:()=>'🚪 The door <b>sticks</b>: the party squeezes through slowly',perk_rat_swarm:()=>'🐀 <b>'+n+' rats</b> burst out of the loot!',perk_bat_roost:()=>'🦇 <b>'+n+' bat'+(n>1?'s':'')+'</b> swoop down from the rafters!',
    perk_blood_frenzy:()=>'😈 <b>Blood frenzy!</b> The minions heal and hit harder (×'+e.atk+')',perk_turncoat:()=>'🤝 '+NM(byId(e.from))+' <b>switches sides</b>!',
    perk_collapsing_ceiling:()=>e.state==='fall'?'🏚 The <b>ceiling collapses</b>: '+e.dmg+' damage, and the way back is blocked for 10 s':'🏚 The rubble is cleared',
    perk_inferno_moat:()=>'🌋 Spilled lava burns '+NM(u),perk_mirror_door:()=>'🪞 <b>Wrong door!</b> The party is whisked away'+(e.left?'; '+NM(byId(e.left))+' is left behind':''),
    perk_vampire_lord:()=>'🧛 '+NM(u)+' <b>recoils</b> from '+NM(tg)}[c];
   if(L&&every('pk'+c+(c==='perk_collapsing_ceiling'?e.state:e.who||''),3))log(L(),'mm');
   const say1={perk_first_bite:'BOO!',perk_turncoat:'I fight for the dungeon now!',perk_vampire_lord:'Begone, holy one!',perk_belly_flop:'Timber!'}[c];if(say1&&a&&every('pks'+c+e.who,4))say(a,say1,1600,'bad');break}
  case'end':if(!F){const won=S.win;for(const v of V.values())if(v.a&&v.a.alive&&v.a.interact&&(v.u.side==='m')===!!won)v.a.interact('cheer',1500);UI.banner(won?'Victory!':'The vault is plundered','',won?'':'bad',1600)}log(S.win||(raid.summary||{}).win?'🛡 <b>The invasion is repelled</b>':'💰 <b>The raiders got away</b>','sys');break;
  }};
 const handle=list=>{for(const e of list||[])try{on(e)}catch(err){console.error(err,e)}};
 // ---------- the clock: frame() calls fx.tick(real dt) ----------
 sync();hud(true);
 log('⚔ <b>'+cap(G.L.wave.name)+'</b> storm the dungeon. Vault limit: they may take less than '+Math.round(limit)+'g.','sys');
 return new Promise(res=>{let endAt=0;
  const finish=()=>{const a=raid.summary||{},keys=['win','lootTotal','lootStolen','heroesTotal','heroesDead','heroesEscaped','lairsDestroyed'],bad=keys.filter(k=>a[k]!==S[k]);
   if(bad.length)console.warn('[raid] the live raid ended differently from the stored result (G.result):',bad.map(k=>k+' '+S[k]+' -> '+a[k]).join(', '))};
  fx.tick=dt=>{
   if(!live()){fx.tick=null;res();return}
   if(fast()&&!raid.done){F=true;let n=0;while(!raid.done&&n++<200000)raid.step();simT=raid.t;fx.vt+=1e6;handle(raid.drain());sync();for(const t of fx.tweens.splice(0))try{t.fn(1)}catch(e){}}
   else if(!raid.done){const g=dt*inv.speed;simT+=g;fx.vt+=g*1000;raid.advance(g);simT=Math.min(simT,raid.t+DT);if(raid.done)simT=raid.t;handle(raid.drain());sync()}
   else{fx.vt+=dt*(fast()?1:inv.speed)*1000;sync()}
   if(raid.done){if(!endAt){endAt=performance.now()+(fast()?300:1700);finish();hud(true)}
    if(performance.now()>=endAt){fx.tick=null;res()}}};
 })}
function tokens(){
 // placed room plans are drawn as 3D props filling their rect (small emoji label on top)
 R3.setProps(G.placed.map(pl=>{const p=G.plans[pl.pi];return{plan:p.id==='boulder'&&R3.hasProp('boulder_jewel')&&perkIds(pl).includes('perk_double_idol')?'boulder_jewel'/* perks batch B: Jeweled Monkey */:R3.hasProp(p.id)?p.id:p.look||p.id,icon:planIcon(p),x:pl.rect.x,y:pl.rect.y,w:pl.rect.w,h:pl.rect.h,side:pl.rect.side,dir:pl.rect.dir}}).concat(G.an.relics.map(q=>({plan:'relic',icon:PLANS[q.id].icon,x:q.cell%G.N,y:(q.cell/G.N)|0,w:1,h:1}))).concat(G.placed.filter(q=>q.at!==undefined&&G.plans[q.pi].anchor).map(q=>({plan:G.plans[q.pi].anchor==='relic'?'phylactery':'coffin',icon:'',x:q.at%G.N,y:(q.at/G.N)|0,w:1,h:1}))));
 boardTokens(true);
 syncActors();
}
function routeOverlay(){
 if(!showRoute){R3.setRoute(null);return}
 const hero=[],hidden=[];for(const r of G.an.rooms){if(r.hidden)hidden.push(...r.cells);else if(r.hero)hero.push(...r.cells)}
 R3.setRoute({hero,hidden});
}
function refreshCursor(){
 boardTokens();
 if(selAnchor!==null&&canMove(selAnchor)){R3.setCursor(null);const c=anchorOf(planPlaced(selAnchor)),i=hover?hover.y*G.N+hover.x:-1;R3.setHighlight(c.includes(i)?[i]:c);return}
 if(selPerk!==null){R3.setCursor(null);const t=perkAt(hover);R3.setHighlight(t?t.cells:perkTargets(selPerk).flatMap(x=>x.cells||[]));return}
 if(selPlan!==null){R3.setCursor(null);const tg=planTargets(selPlan),t=targetAt(hover);
  R3.setHighlight(t?G.an.rooms[t.room].cells:tg.flatMap(x=>G.an.rooms[x.room].cells));return}
 if(hover&&G.cur&&(G.cur.comp||!G.grid[hover.y*G.N+hover.x])){const a=anchor(hover),r=previewCur(a.x,a.y);R3.setCursor({ok:r.ok,cells:r.cells.map(c=>({x:c.x,y:c.y,e:c.e,s:c.s,bad:r.bad.filter(b=>b.x===c.x&&b.y===c.y).map(b=>b.d)}))})}
 else R3.setCursor(null);
 const rid=hover?G.an.roomOf[hover.y*G.N+hover.x]:-1,sid=popRid();R3.setHighlight((rid>=0?G.an.rooms[rid].cells:[]).concat(sid>=0&&sid!==rid?G.an.rooms[sid].cells:[]));
}
function refresh(){
 R3.syncBoard();beacon();tokens();routeOverlay();updateUI();buildPop();
 R3.setCard('cur',G.cur);R3.setCard('next',G.deck.length?mkCur(G.deck[0],0):null);
 refreshCursor();roomInfo();
}
function afterChange(){tileInfo=false;refresh()}
/* the newest relic tile your dungeon has not reached yet */
function lostRelic(){const l=G.an.relics.filter(r=>!r.active),s=G.relicSite;return(s&&l.find(r=>r.cell===s.y*G.N+s.x))||l[0]||null}
function beacon(){const r=lostRelic();R3.setBeacon(r&&!G.result&&!invading?{x:r.cell%G.N,y:(r.cell/G.N)|0}:null)}
function resetUI(){fxEnd();closeInventory();openedLocks.clear();selPerk=null;selAnchor=null;selRoomCell=-1;selPlan=null;invading=false;heroTok=null;hover=null;invId++;actSig='';minionActs=[];heroActs=[];closeRoom();ovHide()}
function startRun(seed){resetUI();R3.resetView();runSeed=seed||runSeed;newRun(runSeed);Look.theme.cur=Look.themeOf(1);R3.newBoard();R3.intro();refresh();showRoundStart()}
function newRunNow(){UI.dropRun();startRun(randomSeed())}
function randomSeed(){return 1+Math.floor(Math.random()*1e6)} // every run shuffles differently (?seed=N replays one)
/* advance after a won raid: core.nextRound() carries the dungeon into a bigger grid (every old coordinate shifts by run.offset); the 3D board grows to match */
function doNextRound(){
 if(invading)return;const oldN=G.N;if(!nextRound())return;
 resetUI();const off=G.run.offset;
 if(G.N!==oldN)R3.growBoard(oldN,off.dx,off.dy);else{R3.newBoard();R3.resetView()}
 refresh();UI.save(false);showShop()}
function mainAction(){if(invading)return;if(shopPending()){showShop();return}if(G.result){if(G.result.win)doNextRound();else newRunNow()}else sendInvaders()}
function undo(){if(invading)return;if(G.result){UI.buzz('no');return}if(undoMove()){selPlan=null;selPerk=null;selAnchor=null;ovHide();afterChange()}}
let quiet=new Set(); // cells just built on: no ghost there until the pointer has left them
function doPlace(c){if(!c)return;const a=anchor(c),cells=previewCur(a.x,a.y).cells;if(!placeCur(a.x,a.y))return;quiet=new Set(cells.map(q=>q.y*G.N+q.x));hover=null;UI.buzz('place');afterChange()}
function doRotate(){if(invading||selPlan!==null||selPerk!==null)return;rotateCur();refreshCursor();updateUI();R3.setCard('cur',G.cur);roomInfo()}
function doDiscard(){if(invading||selPlan!==null||selPerk!==null)return;if(discardCur())afterChange()}

/* input.
   mouse: left drag on empty map = pan, right drag = rotate, wheel / pinch = zoom, left click = place / open a room card, right click = rotate the held tile.
   touch: 1 finger drag = pan (a drag that starts ON the ghost tile moves the tile instead), 2 fingers pinch = zoom, twist or drag = rotate, tap = aim / place / open a room card. */
const stage=$('#stage');
let lastTouch=-1e9;const fromTouch=()=>performance.now()-lastTouch<800;
const manual=()=>{fx.userT=performance.now()};
const TOUCH_OFF=44; // the ghost tile is drawn this far above the finger so it stays visible; it never takes part in grabbing
const ptrs=new Map();let gest=null;
const aim=(x,y,off)=>{const h=R3.pick(x,y-off);if(!h&&!hover)return;if(h&&hover&&h.x===hover.x&&h.y===hover.y)return;hover=h;refreshCursor();roomInfo()};
stage.addEventListener('mousemove',e=>{if(fromTouch()||gest)return;const h=R3.pick(e.clientX,e.clientY),was=perkKey(perkAt(hover));perkPt={x:e.clientX,y:e.clientY};if(h&&quiet.has(h.y*G.N+h.x))return;if(h)quiet.clear();if(!h&&!hover)return;if(h&&hover&&h.x===hover.x&&h.y===hover.y&&perkKey(perkAt(h))===was)return;hover=h;refreshCursor();roomInfo()});
stage.addEventListener('mouseleave',()=>{if(fromTouch()||gest)return;hover=null;refreshCursor();roomInfo()});
const cellOf=h=>h.y*G.N+h.x,isRoom=h=>!!h&&!!G.grid[cellOf(h)];
const pts2=()=>{const [a,b]=[...ptrs.values()];return{d:Math.hypot(a.x-b.x,a.y-b.y),ang:Math.atan2(b.y-a.y,b.x-a.x),mx:(a.x+b.x)/2,my:(a.y+b.y)/2}};
function tapAt(e,touch){
 const h=R3.pick(e.clientX,e.clientY);
 if(!h){closeRoom();return}
 if(invading)return;
 if(selAnchor!==null){hover=h;if(canAct(h))doAct(h);else{selAnchor=null;refreshCursor();updateUI()}return} // one tap is enough: the old place was fine too
 if(touch){ // touch: first tap aims the ghost / highlights, second tap on the aimed cell acts
  const was=perkKey(perkAt(hover));perkPt={x:e.clientX,y:e.clientY};
  const again=h&&hover&&h.x===hover.x&&h.y===hover.y;
  if(again&&canAct(h)&&perkKey(perkAt(h))===was){doAct(h);return}
  if(again&&!isRoom(h))tryFail(h);
  aim(e.clientX,e.clientY,0);if(selPerk!==null)refreshCursor()
  if(isRoom(h)&&!canAct(h))openRoom(cellOf(h));else closeRoom();return}
 hover=h;perkPt={x:e.clientX,y:e.clientY};
 if(canAct(h)){closeRoom();doAct(h)}
 else if(isRoom(h))openRoom(cellOf(h));
 else{closeRoom();refreshCursor();roomInfo();tryFail(h)}
}
stage.addEventListener('pointerdown',e=>{
 const touch=e.pointerType!=='mouse';if(!touch&&e.button!==0&&e.button!==2)return;
 if(touch)lastTouch=performance.now();
 try{stage.setPointerCapture(e.pointerId)}catch(_){}
 ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(ptrs.size===1){
  let tile=false;
  if(touch&&!invading&&G.cur&&selPlan===null&&selPerk===null&&hover&&!G.grid[hover.y*G.N+hover.x]){const h=R3.pick(e.clientX,e.clientY);tile=!!h&&h.x===hover.x&&h.y===hover.y} // grab test uses the raw finger position, never the aim offset
  gest={touch,btn:e.button,sx:e.clientX,sy:e.clientY,lx:e.clientX,ly:e.clientY,moved:false,mode:null,tile,id:e.pointerId}}
 else if(ptrs.size===2&&gest){const q=pts2();gest.mode='multi';gest.moved=true;gest.d=q.d;gest.ang=q.ang;gest.mx=q.mx;gest.my=q.my}
});
stage.addEventListener('pointermove',e=>{
 if(!ptrs.has(e.pointerId)||!gest)return;if(gest.touch)lastTouch=performance.now();
 ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(gest.mode==='multi'&&ptrs.size>=2){const q=pts2();manual();
  if(gest.d>0&&q.d>0)R3.zoomBy(q.d/gest.d);
  let da=q.ang-gest.ang;da=Math.atan2(Math.sin(da),Math.cos(da));
  R3.rotateBy(-da+ -(q.mx-gest.mx)*.006);
  gest.d=q.d;gest.ang=q.ang;gest.mx=q.mx;gest.my=q.my;return}
 if(e.pointerId!==gest.id||ptrs.size!==1)return;
 if(!gest.moved&&Math.hypot(e.clientX-gest.sx,e.clientY-gest.sy)>(gest.touch?9:5)){gest.moved=true;
  gest.mode=gest.tile?'tile':(!gest.touch&&gest.btn===2?'rotate':'pan')}
 if(!gest.moved)return;
 if(gest.mode==='pan'){manual();R3.panPx(gest.lx,gest.ly,e.clientX,e.clientY)}
 else if(gest.mode==='rotate'){manual();R3.rotateBy(-(e.clientX-gest.lx)*.008)}
 else if(gest.mode==='tile')aim(e.clientX,e.clientY,TOUCH_OFF);
 gest.lx=e.clientX;gest.ly=e.clientY});
const endPtr=e=>{if(!ptrs.has(e.pointerId))return;const touch=e.pointerType!=='mouse';if(touch)lastTouch=performance.now();
 const g=gest,wasOne=ptrs.size===1;ptrs.delete(e.pointerId);
 if(g&&g.mode==='tile'&&e.type==='pointerup'&&!ptrs.size)tryFail(hover);
 if(ptrs.size===0){gest=null;
  if(g&&wasOne&&!g.moved&&e.type==='pointerup'&&e.pointerId===g.id){if(g.btn===2&&!g.touch){if(!invading&&selPlan===null&&selPerk===null)doRotate()}else tapAt(e,g.touch)}}
 else if(g&&ptrs.size===1){g.mode='multi';g.moved=true}};
stage.addEventListener('pointerup',endPtr);stage.addEventListener('pointercancel',endPtr);
/* drag the held tile from the hand card onto the map */
{const hand=$('#cardCur').parentElement;let hd=null;
 hand.addEventListener('pointerdown',e=>{if(invading||!G.cur||selPlan!==null||selPerk!==null||(e.pointerType==='mouse'&&e.button!==0))return;
  hd={id:e.pointerId,touch:e.pointerType!=='mouse',sx:e.clientX,sy:e.clientY,moved:false};if(hd.touch)lastTouch=performance.now();try{hand.setPointerCapture(e.pointerId)}catch(_){}});
 hand.addEventListener('pointermove',e=>{if(!hd||e.pointerId!==hd.id)return;if(hd.touch)lastTouch=performance.now();
  if(!hd.moved&&Math.hypot(e.clientX-hd.sx,e.clientY-hd.sy)>6)hd.moved=true;
  if(hd.moved)aim(e.clientX,e.clientY,hd.touch?TOUCH_OFF:0)});
 const hend=e=>{if(!hd||e.pointerId!==hd.id)return;const d=hd;hd=null;
  if(!d.moved){doRotate();return}
  if(e.type==='pointerup'&&!d.touch){const h=R3.pick(e.clientX,e.clientY);if(h&&canAct(h)){hover=h;doAct(h)}else{hover=null;refreshCursor();roomInfo();tryFail(h)}}
  else if(d.touch&&!R3.pick(e.clientX,e.clientY-TOUCH_OFF)){hover=null;refreshCursor();roomInfo()}
  else if(d.touch&&e.type==='pointerup')tryFail(hover)};
 hand.addEventListener('pointerup',hend);hand.addEventListener('pointercancel',hend)}
stage.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('contextmenu',e=>{if(e.target.closest&&e.target.closest('#stage,#rpop,#invctl'))e.preventDefault()});
stage.addEventListener('wheel',e=>{e.preventDefault();manual();
 const dy=e.deltaMode===1?e.deltaY*33:e.deltaMode===2?e.deltaY*400:e.deltaY;
 R3.zoomBy(Math.exp(-Math.max(-150,Math.min(150,dy))*(e.ctrlKey?.012:.0016)))},{passive:false}); // ctrlKey = trackpad pinch
addEventListener('keydown',e=>{
 if(e.target.tagName==='SELECT')return;const k=e.key.toLowerCase();
 if(!$('#inv').hidden){if(k==='escape')closeInventory();return}
 if(!$('#title').hidden)return;if(!$('#help').hidden||!$('#set').hidden){if(k==='escape'){$('#help').hidden=$('#set').hidden=true;modal()}return}
 if($('#overlay').classList.contains('show'))return; // a dialog wants an answer first
 if(k==='r')doRotate();else if(k==='q')R3.turn(-1);else if(k==='e')R3.turn(1);
 else if(k==='x')doDiscard();else if(k==='escape'){if(invading){setSpeed(99);return}if(selRoomCell>=0){closeRoom();return}selPlan=null;selPerk=null;selAnchor=null;refreshCursor();updateUI()}else if(k==='z')undo();else if(k==='h')toggleRoute();
});
function toggleRoute(){showRoute=!showRoute;$('#broute').classList.toggle('on',showRoute);routeOverlay()}
$('#brot').onclick=doRotate;$('#bdis').onclick=doDiscard;$('#bundo').onclick=undo;
$('#broute').onclick=toggleRoute;
$('#placehint').onclick=roomInfo;
$('#dtab').onclick=()=>setDrawer(!$('#drawer').classList.contains('open'));
$('#nextraid').onclick=()=>{closeRoom();$('#foes').hidden=!$('#foes').hidden};
/* touching anything else puts the drawer and the party card away */
addEventListener('pointerdown',e=>{if(!e.target.closest('#drawer'))setDrawer(false);if(!e.target.closest('#foes,#nextraid'))$('#foes').hidden=true},true);
addEventListener('keydown',e=>{if(e.key==='Escape'){setDrawer(false);$('#foes').hidden=true}});
$('#binfo').onclick=()=>{tileInfo=!tileInfo;updateUI()};
$('#tiledesc').onclick=e=>{noteOff=e.currentTarget.dataset.note;tileInfo=false;updateUI()};
const openHelp=()=>{$('#menu').hidden=true;$('#help').hidden=false;modal()},openSet=()=>{$('#menu').hidden=true;$('#setc').innerHTML=UI.settingsHTML();$('#set').hidden=false;modal()};
$('#mhelp').onclick=openHelp;$('#mset').onclick=openSet;$('#bhelpx').onclick=()=>{$('#help').hidden=true;modal()};$('#bsetx').onclick=()=>{$('#set').hidden=true;modal()};
$('#setc').onclick=e=>{if(UI.onSetting(e))$('#setc').innerHTML=UI.settingsHTML()};
for(const id of['inv','help','set'])$('#'+id).addEventListener('click',e=>{if(e.target.id===id){e.target.hidden=true;modal()}}); // tap beside a panel to close it
$('#mtitle').onclick=()=>{$('#menu').hidden=true;UI.save();setTimeout(showTitle,280)};
/* the board takes whatever height the bottom panel leaves it */
const WIDE=matchMedia('(min-aspect-ratio:1/1) and (min-width:560px)');
const sheetH=()=>document.documentElement.style.setProperty('--sheet',(invading||WIDE.matches?0:$('#side').offsetHeight)+'px');new ResizeObserver(sheetH).observe($('#side'));WIDE.addEventListener('change',()=>{sheetH();setTimeout(()=>R3.resize(),60)});
$('#bsend2').onclick=mainAction;
$('#binv').onclick=toggleInventory;$('#bperkx').onclick=cancelPerk;
$('#inv').addEventListener('click',e=>{const t=e.target.closest('[data-take]');if(t){if(removePerk(+t.dataset.take))afterChange();return}const u=e.target.closest('[data-use]');if(u)pickPerk(+u.dataset.use)});
/* hamburger menu: New run asks once more before throwing the current run away */
{const menu=$('#menu'),mn=$('#mnew').querySelector('span'),label=mn.textContent;let armed=false;
 const close=()=>{menu.hidden=true;armed=false;mn.textContent=label};
 $('#bmenu').onclick=()=>{if(menu.hidden)menu.hidden=false;else close()};
 $('#mnew').onclick=()=>{if(!armed){armed=true;mn.textContent='Abandon this run?';return}close();newRunNow()};
 addEventListener('pointerdown',e=>{if(!menu.hidden&&!e.target.closest('#menuw'))close()},true)}
addEventListener('resize',()=>{R3.resize();updateHud()});

R3.init($('#gl'),stage,{cur:$('#cardCur'),next:$('#cardNext')});
R3.init($('#gl'),stage,{cur:$('#cardCur'),next:$('#cardNext')});
if(SEED){UI.noSave();startRun(SEED)}
else{let sv=UI.loadRun();
 try{if(sv)board(sv)}catch(e){console.error(e);sv=null;UI.dropRun()} // a save that no longer fits this version is dropped, never a dead end
 if(!sv){newRun(runSeed);R3.newBoard();UI.hold(()=>refresh())}
 showTitle()}
let last=performance.now();
function placeBadges(){const o=$('#tileov'),k=$('#cardCur').getBoundingClientRect();o.style.transform='translate('+k.left+'px,'+k.top+'px)';o.style.width=k.width+'px';o.style.height=k.height+'px';o.style.visibility=k.width<2||document.body.classList.contains('title')?'hidden':'';
 {const n=$('#nextov'),q=$('#cardNext').getBoundingClientRect();n.style.transform='translate('+q.left+'px,'+q.top+'px)';n.style.width=q.width+'px';n.style.height=q.height+'px';n.style.visibility=q.width<2?'hidden':''}
 for(const[b,c]of[['#bdgCur','#cardCur'],['#bdgNext','#cardNext']]){const el=$(b);if(!el||el.style.display==='none')continue;const r=$(c).getBoundingClientRect();
  if(r.width<2||r.bottom<0||r.top>innerHeight){el.style.visibility='hidden';continue}el.style.visibility='';el.style.transform='translate('+Math.round(r.right-el.offsetWidth-5)+'px,'+Math.round(r.bottom-el.offsetHeight-4)+'px)'}}
let faults=0;
function frame(ms){requestAnimationFrame(frame);const real=(ms-last)/1000,dt=Math.min(.05,real);last=ms;if(document.hidden)return;
 placeBadges();wander(ms);if(document.body.classList.contains('title')&&!Look.reduced()){const a=dt*.07;titleTurn+=a;R3.rotateBy(a)}
 if(fx.tick)try{fx.tick(dt)}catch(err){console.error(err)} // the live raid: advance the engine, then draw its state (same capped frame time as the actors)
 try{syncDark()}catch(err){if(faults++<20)console.error(err)}
 try{R3.update(dt,ms/1000);R3.draw()}catch(err){if(faults++<20)console.error(err)}
 Look.govern(real,()=>R3.applyQuality())}
requestAnimationFrame(frame);
