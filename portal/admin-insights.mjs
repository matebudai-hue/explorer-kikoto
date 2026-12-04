import{describeAnswer}from'../explorer/engine.mjs?v=15';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const percent=a=>a&&Number.isFinite(a.score)&&a.max>0?100*a.score/a.max:null;
const pct=n=>n===null?'—':Math.round(n)+'%';
const time=v=>v?new Intl.DateTimeFormat('hu-HU',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Budapest'}).format(new Date(v)):'Még nincs adat';
const date=v=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Budapest'}).format(new Date(v));
export function summarizeTarget(t){const attempts=t?.attempts||[],first=attempts[0],last=attempts.at(-1),best=attempts.reduce((a,b)=>percent(b)>(percent(a)??-1)?b:a,null),draft=t?.draft;
 return{attempts,first,last,best,firstPct:percent(first),lastPct:percent(last),bestPct:percent(best),delta:attempts.length>1&&first&&last?percent(last)-percent(first):null,draft,total:draft?.items?.length||0,answered:draft?draft.items.filter(i=>Object.hasOwn(draft.values||{},i.key)).length:0};}
export function participantRows(members,states,catalog,events=[]){return members.filter(m=>m.status==='approved').map(m=>{const saved=states.find(s=>s.user_id===m.user_id),s=saved?.payload;const tests=(catalog.days||[]).filter(d=>d.questions?.length).map(d=>({id:d.id,title:d.title,open:d.open,...summarizeTarget(s?.testing?.tests?.[d.id+'/'+(d.quizVersion||'v1')])}));const timestamps=[m.explorer_profiles.last_seen_at,...events.filter(e=>e.user_id===m.user_id&&['learning','room'].includes(e.kind)).map(e=>e.created_at),...tests.flatMap(t=>t.attempts.map(a=>a.at)),...tests.map(t=>t.draft?.startedAt),...(s?.testing?.practice?.attempts||[]).map(a=>a.at),s?.testing?.practice?.draft?.startedAt].filter(Boolean).map(v=>new Date(v).getTime());return{id:m.user_id,name:m.explorer_profiles.display_name,member:m,saved,tests,practice:summarizeTarget(s?.testing?.practice),lastActivity:timestamps.length?new Date(Math.max(...timestamps)).toISOString():null,earned:s?.earned||0,spent:s?.spent||0,notes:Object.values(s?.caseNotes||{}).filter(notes=>Object.values(notes).some(v=>String(v).trim())).length};});}
const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
const delta=n=>n===null?'—':`${n>0?'+':''}${Math.round(n)} százalékpont`;
const tone=n=>n>0?'up':n<0?'down':'neutral';
function meter(n){return `<span class="ai-meter" aria-label="${pct(n)}"><i style="width:${Math.min(100,Math.max(0,n||0))}%"></i></span>`;}
const status=t=>t.draft?`Folyamatban · ${t.answered}/${t.total}`:t.last?'Kitöltötte':'Még nem kezdte el';
// A question counts once per person, at its first appearance in a submitted daily test.
export function questionReport(tests,dayId){
 const byQuestion=new Map();
 for(const test of tests){
  const seen=new Set();
  for(const a of test.attempts)for(const item of a.items||[]){
   if(!item.key||!item.q?.title||!Number.isFinite(item.score)||!(item.max>0)||(item.dayId||item.key.split('/')[0])!==dayId||seen.has(item.key))continue;
   seen.add(item.key);
   const {q}=item;
   if(!byQuestion.has(item.key))byQuestion.set(item.key,{key:item.key,title:q.title,n:0,misses:0,points:0,wrong:new Map()});
   const row=byQuestion.get(item.key);row.n++;row.points+=item.score/item.max;
   if(item.score>=item.max)continue;
   row.misses++;
   const wrong=q.type==='single'?q.options?.[item.value?.[0]]:null;
   if(wrong)row.wrong.set(wrong,(row.wrong.get(wrong)||0)+1);
  }
 }
 return [...byQuestion.values()].filter(q=>q.misses).map(q=>({...q,rate:100*q.points/q.n,top:[...q.wrong].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'hu')).slice(0,2)}))
 .sort((a,b)=>a.rate-b.rate||b.misses-a.misses||b.n-a.n||a.title.localeCompare(b.title,'hu'));
}
function mountDayReport(host,rows,days,adminSet,onPerson){
 const select=host.querySelector('#ai-report-day'),output=host.querySelector('#ai-report-content');
 if(!select)return;
 const people=adminSet?rows.filter(r=>!adminSet.has(r.id)):rows;
 const label=r=>'<button type="button" class="ai-name" data-report-person="'+esc(r.id)+'">'+esc(r.name)+'</button>';
 function render(){
  const day=days.find(d=>d.id===select.value);if(!day)return;
  const entries=people.map(r=>({r,t:r.tests.find(t=>t.id===day.id)||summarizeTarget(null)}));
  const tests=entries.map(x=>x.t),finished=tests.filter(t=>t.last).length;
  const drafts=tests.filter(t=>t.draft&&!t.last).length;
  const questions=questionReport(tests,day.id);
  output.innerHTML=`<p><b>${finished}/${people.length}</b> résztvevő leadta · <b>${drafts}</b> elkezdte, még nem adta le · <b>${people.length-finished-drafts}</b> nem kezdte el · első leadások átlaga: <b>${pct(mean(tests.map(t=>t.firstPct).filter(x=>x!==null)))}</b></p>
  <div class="tablewrap"><table><thead><tr><th>Résztvevő</th><th>Állapot</th><th>Leadások</th><th>Első → legutóbbi</th><th>Legjobb</th></tr></thead><tbody>${entries.map(({r,t})=>`<tr><td>${label(r)}</td><td>${t.last&&t.draft?`Leadta · új próba folyamatban (${t.answered}/${t.total})`:status(t)}</td><td>${t.attempts.length}</td><td>${pct(t.firstPct)} → ${pct(t.lastPct)}</td><td>${pct(t.bestPct)}</td></tr>`).join('')||'<tr><td colspan="5">Nincs megjeleníthető résztvevő.</td></tr>'}</tbody></table></div>
  <h3>A nap legnehezebb kérdései</h3><p class="small muted">Kérdésenként minden résztvevő első leadott válaszát vesszük figyelembe ezen a napi teszten. Az arány az átlagos elért pontszámot mutatja. Más napok ismétlőkérdései nem kerülnek ide.</p>
  ${questions.length?`<div class="tablewrap"><table><thead><tr><th>Kérdés</th><th>Átlag</th><th>Hibás / válaszoló</th><th>Gyakori téves választás</th></tr></thead><tbody>${questions.map(q=>`<tr><td>${esc(q.title)}</td><td>${pct(q.rate)}</td><td>${q.misses} / ${q.n}${q.n<3?'<div class="small muted">Kevés adat</div>':''}</td><td>${q.top.map(([v,n])=>esc(v)+' ('+n+')').join('<br>')||'—'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Ehhez a naphoz még nincs a riportban megjeleníthető hibás válasz.</p>'}`;
  output.querySelectorAll('[data-report-person]').forEach(b=>b.onclick=()=>{const r=people.find(r=>r.id===b.dataset.reportPerson);if(r)onPerson(r.member,r.saved);});
 }
 select.onchange=render;render();
}

export function mountAdminInsights(host,{members,states,catalog,events=[],eventsError=false,adminIds=null,onPerson,onRefresh,now=new Date()}){
 const rows=participantRows(members,states,catalog,events),active=rows.filter(r=>r.lastActivity&&now-new Date(r.lastActivity)<=7*86400000).length;
 const adminSet=adminIds===null?null:new Set(adminIds),adminCount=adminSet?rows.filter(r=>adminSet.has(r.id)).length:null;
 const targets=r=>r.tests.filter(t=>t.open),all=rows.flatMap(targets),complete=all.filter(t=>t.last).length,started=all.filter(t=>t.draft).length,average=mean(all.filter(t=>t.lastPct!==null).map(t=>t.lastPct));
 const activityDays=Array.from({length:14},(_,i)=>{const d=new Date(now);d.setDate(d.getDate()-13+i);return date(d);});
 const activityCounts=activityDays.map(day=>new Set(events.filter(e=>['learning','room'].includes(e.kind)&&date(e.created_at)===day).map(e=>e.user_id)).size),maxCount=Math.max(1,...activityCounts);
 const reportDays=(catalog.days||[]).filter(d=>d.questions?.length&&(d.open||rows.some(r=>r.tests.some(t=>t.id===d.id&&t.attempts.length))));
 const visible=[...rows].sort((a,b)=>new Date(b.lastActivity||0)-new Date(a.lastActivity||0));
 host.innerHTML=`<div class="overview-status" aria-label="Évfolyam státusza"><span><b>${adminCount===null?rows.length:rows.length-adminCount}</b> ${adminCount===null?'jóváhagyott fiók':'nem admin résztvevő'}${adminCount?' · '+adminCount+' admin':''}</span><span><b>${active}/${rows.length}</b> aktív · 7 nap</span><span><b>${pct(average)}</b> napi tesztátlag · ${complete} teszt</span><span><b>${started}</b> teszt folyamatban</span><button id="ai-refresh" type="button">↻ Frissítés</button><button id="ai-chart-open" type="button">14 nap aktivitása</button>${reportDays.length?'<button id="ai-report-open" type="button">Napi tesztriport</button>':''}</div>
 <div class="overview-columns"><section class="panel ai-participants"><h2>Résztvevők</h2><p class="small muted">Kattints a névre a tesztekhez és a részletekhez.</p><div class="tablewrap"><table><thead><tr><th>Résztvevő / aktivitás</th><th>Haladás</th><th>Első → legutóbbi</th><th>Fejlődés</th><th>Pontok</th></tr></thead><tbody>${visible.map(r=>{const ts=targets(r),finished=ts.filter(t=>t.last),drafts=ts.filter(t=>t.draft),first=mean(finished.map(t=>t.firstPct)),last=mean(finished.map(t=>t.lastPct)),growth=mean(ts.filter(t=>t.delta!==null).map(t=>t.delta));return `<tr><td><button class="ai-name" data-ai-person="${esc(r.id)}"><span class="overview-avatar" aria-hidden="true">${esc(r.name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toLocaleUpperCase('hu'))}</span><span>${esc(r.name)}</span></button><div class="small muted">Utoljára a portálon: ${time(r.member.explorer_profiles.last_seen_at)}</div><div class="small muted">Utolsó aktivitás: ${time(r.lastActivity)}</div></td><td><strong>${finished.length}/${ts.length}</strong> napi teszt<div class="small muted">${Object.values(r.saved?.payload?.testing?.tests||{}).reduce((n,t)=>n+(t.attempts?.length||0),0)} napi leadás · ${r.practice.attempts.length} gyakorló leadás</div>${drafts.map(t=>`<div class="ai-draft">${esc(t.title)} · ${t.answered}/${t.total} válasz</div>`).join('')}</td><td>${pct(first)} → <strong>${pct(last)}</strong></td><td><span class="ai-delta ${tone(growth)}">${delta(growth)}</span></td><td><strong>${r.earned-r.spent}</strong></td></tr>`;}).join('')||'<tr><td colspan="5">Még nincs jóváhagyott résztvevő.</td></tr>'}</tbody></table></div><p class="small muted">Az eredmények a megnyitott napi tesztek átlagai. A pontok az elkölthető egyenleget mutatják.</p></section>
 <section class="panel overview-feed"><h2>Legutóbbi történések</h2>${eventsError?'<p class="message">Az aktivitási napló most nem tölthető be.</p>':''}<div class="ai-feed">${recentEvents(rows,events).slice(0,8).map(e=>`<div class="ai-feed-item"><span class="ai-feed-dot"></span><div><strong>${esc(e.name)}</strong><p>${esc(e.label)}</p><small>${time(e.at)}</small></div></div>`).join('')||'<p class="muted">Még nincs megjeleníthető esemény.</p>'}</div></section></div>
 ${reportDays.length?`<dialog id="ai-report" aria-labelledby="ai-report-title" style="width:min(70rem,94vw);max-width:94vw;max-height:90vh;overflow:auto"><div class="row between"><h2 id="ai-report-title">Napi tesztriport</h2><button type="button" id="ai-report-close" aria-label="Ablak bezárása">✕</button></div><label class="field">Képzési nap<select id="ai-report-day">${reportDays.map((d,i)=>`<option value="${esc(d.id)}"${i===reportDays.length-1?' selected':''}>${esc(d.title)}</option>`).join('')}</select></label>${adminSet?'':'<p class="small muted">Az adminok listája nem tölthető be, ezért a jóváhagyott adminfiókok is szerepelhetnek.</p>'}<div id="ai-report-content"></div></dialog>`:''}
 <dialog id="ai-chart"><div class="row between"><h2>Aktivitás · utolsó 14 nap</h2><button type="button" id="ai-chart-close" aria-label="Ablak bezárása">✕</button></div>${eventsError?'<p class="message">Az aktivitási napló most nem tölthető be.</p>':''}<div class="ai-activity-chart" aria-label="Aktív résztvevők naponta">${activityDays.map((day,i)=>`<div title="${day}: ${activityCounts[i]} aktív résztvevő"><span class="ai-bar-number">${activityCounts[i]||''}</span><i style="height:${activityCounts[i]?Math.max(4,80*activityCounts[i]/maxCount):2}px"></i><small>${Number(day.slice(-2))}</small></div>`).join('')}</div><p class="small muted">A naponta aktív résztvevők száma mentett tanulási vagy teremmódosítási események alapján. Legfeljebb 500 legutóbbi bejegyzésből.</p></dialog>`;
 host.querySelectorAll('[data-ai-person]').forEach(b=>b.onclick=()=>{const r=rows.find(r=>r.id===b.dataset.aiPerson);onPerson(r.member,r.saved);});
 host.querySelector('#ai-refresh').onclick=onRefresh;
 const report=host.querySelector('#ai-report');
 if(report){
  host.querySelector('#ai-report-open').onclick=()=>report.showModal();
  host.querySelector('#ai-report-close').onclick=()=>report.close();
  mountDayReport(report,rows,reportDays,adminSet,(member,saved)=>{report.close();onPerson(member,saved);});
 }
 const dialog=host.querySelector('#ai-chart');host.querySelector('#ai-chart-open').onclick=()=>dialog.showModal();host.querySelector('#ai-chart-close').onclick=()=>dialog.close();
}
export function recentEvents(rows,events){const out=[];for(const r of rows){for(const t of [...r.tests,r.practice])for(const a of t.attempts)if(a.at)out.push({name:r.name,at:a.at,label:`${t.title||'Gyakorlás'} · teszt lezárva · ${a.score}/${a.max} (${pct(percent(a))})`});}for(const e of events){const r=rows.find(r=>r.id===e.user_id);if(!r)continue;const label=e.kind==='room'?'Tréningterem módosítása':e.kind==='points_grant'?`Külön pontjóváírás · +${e.detail?.amount||0} pont`:e.kind==='visit_booking'?`Hospitálásra jelentkezett · ${e.detail?.program||'Alkalom'} · ${e.detail?.day||''}`:e.kind==='visit_report'?`Hospitálási beszámolót adott le · ${e.detail?.title||'Beszámoló'}`:'Tanulási munka mentése';out.push({name:r.name,at:e.created_at,label});}return out.sort((a,b)=>new Date(b.at)-new Date(a.at));}
export function personTestDetails(s,catalog){
 const blocks=Object.entries(s.testing?.tests||{}).map(([key,t])=>{const day=catalog.days.find(d=>key.startsWith(d.id+'/'));return{key,title:day?.title||'Korábbi teszt',target:t};});blocks.push({key:'practice',title:'Gyakorlótesztek',target:s.testing?.practice});
 return blocks.filter(b=>b.target?.draft||b.target?.attempts?.length).map(b=>{const t=summarizeTarget(b.target);return `<section class="panel ai-person-test"><h3>${esc(b.title)}${b.key!=='practice'&&!b.key.endsWith('/'+(catalog.days.find(d=>b.key.startsWith(d.id+'/'))?.quizVersion||'v1'))?' · korábbi változat':''}</h3><div class="ai-person-scores"><div><span>Első</span><strong>${pct(t.firstPct)}</strong></div><div><span>Legutóbbi</span><strong>${pct(t.lastPct)}</strong></div><div><span>Legjobb</span><strong>${pct(t.bestPct)}</strong></div><div><span>Változás</span><strong class="${tone(t.delta)}">${delta(t.delta)}</strong></div></div>${t.draft?`<p class="ai-draft">Folyamatban · ${t.answered}/${t.total} válasz mentve · kezdés: ${time(t.draft.startedAt)}</p>${meter(t.total?100*t.answered/t.total:0)}`:''}<div class="ai-attempt-history">${t.attempts.map((a,i)=>`<details><summary>${i+1}. kitöltés · ${a.score}/${a.max} · ${pct(percent(a))} · ${a.at?time(a.at):'Korábbi rendszerből átvett'}</summary><p class="small muted">Kezdés: ${time(a.startedAt)} · Lezárás: ${time(a.at)} · Jutalom: +${a.delta||0} pont</p><div class="tablewrap"><table><thead><tr><th>Kérdés / válasz</th><th>Pont</th></tr></thead><tbody>${[...(a.items||[])].sort((a,b)=>a.score/a.max-b.score/b.max).map(item=>`<tr><td>${item.score<item.max?'<strong>Javítandó · </strong>':''}${esc(item.q.title)}<div class="small muted">${describeAnswer(item.q,item.value).map(esc).join('<br>')}</div></td><td>${item.score}/${item.max}</td></tr>`).join('')}</tbody></table></div></details>`).join('')}</div></section>`;}).join('')||'<p class="muted">Még nincs megkezdett vagy lezárt teszt.</p>';
}




