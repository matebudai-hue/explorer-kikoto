import { buildActivity, loadActivity, localDay } from './trainer-activity-data.mjs?v=1';

const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = n => Number.isFinite(n) ? Math.round(n)+'%' : '—';
const shortDate = new Intl.DateTimeFormat('hu-HU',{month:'short',day:'numeric',timeZone:'UTC'});
const clock = new Intl.DateTimeFormat('hu-HU',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Budapest'});
const labels = {
 daily:'Napi teszt leadása', practice:'Gyakorlóteszt leadása', case:'Esettanulmány beadása',
 reflection:'Reflexió utolsó mentése', learning:'Tesztmunka mentése', room:'Tréningterem mentése',
 points_grant:'Pontjóváírás', visit_booking:'Hospitálási jelentkezés', visit_report:'Hospitálási beszámoló',
};
const groups = {
 tests:['daily','practice','learning'], assignments:['case','reflection'], room:['room'],
 visits:['visit_booking','visit_report'], points:['points_grant'],
};
const groupLabels = {tests:'Tesztek',assignments:'Feladatok',room:'Tréningterem',visits:'Hospitálás',points:'Pontjóváírás'};

export async function mountTrainerActivity(host,{client,cohort,people,activeIds,onPerson,onDay}) {
 host.innerHTML='<p role="status">Az évfolyam aktivitásának betöltése…</p>';
 const loaded = await loadActivity(client,cohort.id);
 if (!host.isConnected) return;
 const days = cohort.catalog.days || [];
 const roster = people.filter(p=>activeIds.has(p.id)).sort((a,b)=>a.name.localeCompare(b.name,'hu'));
 const byId = new Map(people.map(p=>[p.id,p]));
 const dayById = new Map(days.map(d=>[d.id,d]));
 const {calendar,cell} = buildActivity(people,days,loaded.saved,loaded.extra);
 let selected = days.filter(d=>d.open).at(-1)?.id || days[0]?.id;
 let date = calendar[0]?.day || localDay(new Date());
 let from = '', through = '', kind = 'all', person = '', limit = 14;
 let cellPerson = null;
 const hasQuiz = d=>!!d.questions?.length;
 const dayTitle = d=>d.title || 'Képzési nap';

 function countForDay(day) {
  const values = roster.map(p=>[p,cell(p,day)]);
  const attempts = values.filter(([,v])=>v.attempts.length);
  const started = values.filter(([,v])=>!v.attempts.length && v.draft).length;
  return {values,attempts,started};
 }
 function cellButton(p,d) {
  const v=cell(p,d), hasTasks=d.cases?.length || d.reflectionPrompt;
  if (!d.open && !v.attempts.length && !v.cases && !v.reflection) return '<span class="ta-closed">Zárt</span>';
  const quiz = v.attempts.length ? pct(v.latest) : v.draft ? 'Elindította' : hasQuiz(d) ? 'Leadásra vár' : '—';
  const moved = v.latest-v.first;
  const state = v.attempts.length ? 'done' : v.draft ? 'started' : hasQuiz(d) ? 'waiting' : 'neutral';
  return `<button class="ta-cell ${state}${selected===d.id && cellPerson===p.id?' is-selected':''}" data-person="${esc(p.id)}" data-training="${esc(d.id)}" aria-label="${esc(p.name+' · '+d.title+' · '+quiz)}">
   <strong>${quiz}</strong>${v.attempts.length>1?`<small>${moved>0?'↑ ':moved<0?'↓ ':''}${pct(v.first)} → ${pct(v.latest)}</small>`:''}
   ${hasTasks && !loaded.extraError ? `<small>${d.cases?.length ? 'Eset '+v.cases+'/'+d.cases.length : ''}${d.reflectionPrompt ? (d.cases?.length?' · ':'')+'Reflexió '+(v.reflection?'✓':'○') : ''}</small>` : ''}
  </button>`;
 }
 function trainingPanel() {
  const day = dayById.get(selected);
  if (!day) return '<p class="muted">Ehhez az évfolyamhoz még nincs képzési nap.</p>';
  const {values,attempts,started} = countForDay(day);
  const missing = day.open && hasQuiz(day) ? values.filter(([,v])=>!v.attempts.length) : [];
  const improvements = attempts.filter(([,v])=>v.attempts.length>1 && v.latest>v.first);
  const caseMissing = day.open && day.cases?.length ? values.filter(([,v])=>v.cases<day.cases.length) : [];
  const reflectionsMissing = day.open && day.reflectionPrompt ? values.filter(([,v])=>!v.reflection) : [];
  const names = entries => entries.map(([p])=>esc(p.name)).join(', ');
  const card = (count,title,people) => `<div><strong>${count}</strong><span>${title}</span>${people.length?`<small>${names(people)}</small>`:''}</div>`;
  const item = values.find(([p])=>p.id===cellPerson);
  return `<section class="ta-panel" data-training-panel tabindex="-1">
  <div class="tr-section-heading"><h3>${esc(dayTitle(day))}${day.open?'':' · Zárt'}</h3>
   ${hasQuiz(day)&&(day.open||attempts.length)?`<button data-activity-day-report>Ugrás a napi tesztriporthoz →</button>`:''}</div>
  <div class="ta-signals">
  ${hasQuiz(day)&&day.open ? card(attempts.length+'/'+roster.length,'Tesztet leadta',[]) + card(missing.length,'Leadásra vár',missing) + card(started,'Elkezdte, még nem adta le',missing.filter(([,v])=>v.draft)) + card(improvements.length,'Javított az újrapróbálkozáskor',improvements) : ''}
  ${!loaded.extraError&&day.open&&day.cases?.length ? card(caseMissing.length,'Hiányos esetbeadás',caseMissing) : ''}
  ${!loaded.extraError&&day.open&&day.reflectionPrompt ? card(reflectionsMissing.length,'Reflexióra vár',reflectionsMissing) : ''}
  </div>
  ${item ? `<div class="ta-person-focus"><b>${esc(item[0].name)}</b><span>${item[1].attempts.length} napi beadás · első ${pct(item[1].first)} · legutóbbi ${pct(item[1].latest)}</span>
  ${item[1].draft?`<span>Folyamatban · ${Object.keys(item[1].draft.values||{}).length} / ${item[1].draft.items?.length||0} válasz</span>`:''}
  <button data-open-person="${esc(item[0].id)}">Teljes előzmény →</button></div>`:''}
  </section>`;
 }
 function eventsView() {
  const filtered = calendar.filter(r=>(!from||r.day>=from)&&(!through||r.day<=through))
   .map(r=>({...r,events:r.events.filter(e=>(!person||e.user_id===person)&&(kind==='all'||groups[kind].includes(e.kind)))}))
   .filter(r=>r.events.length);
  const points = new Map(filtered.map(r=>[r.day,r.events]));
  const anchor = (through || filtered[0]?.day || date);
  const end = new Date(anchor+'T12:00:00Z');
  const chart = Array.from({length:28},(_,index)=>{
   const at = new Date(end);
   at.setUTCDate(at.getUTCDate()-27+index);
   const id = at.toISOString().slice(0,10);
   return {id, label:shortDate.format(at), activity:new Set((points.get(id)||[]).filter(e=>e.kind!=='points_grant').map(e=>e.user_id)).size};
  });
  const max = Math.max(1,...chart.map(p=>p.activity));
  const recent = filtered.find(r=>r.day===date);
  const picked = recent?.events || [];
  const visits = filtered.filter(r=>r.day!==date);
  const options = Object.entries(groupLabels).map(([id,text])=>`<option value="${id}"${kind===id?' selected':''}>${text}</option>`).join('');
  return `<section class="panel ta-calendar" tabindex="-1"><h2>Aktivitás naptári nap szerint</h2>
  <div class="ta-filters"><label>Ettől <input type="date" data-activity-filter="from" value="${esc(from)}"></label>
  <label>Eddig <input type="date" data-activity-filter="through" value="${esc(through)}"></label>
  <label>Résztvevő <select aria-label="Résztvevő" data-activity-filter="person"><option value="">Mindenki</option>${[...people].sort((a,b)=>a.name.localeCompare(b.name,'hu')).map(p=>`<option value="${esc(p.id)}"${person===p.id?' selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
  <label>Aktivitás <select aria-label="Aktivitás típusa" data-activity-filter="kind"><option value="all">Minden típus</option>${options}</select></label>
  <button data-reset-activity>Szűrők törlése</button></div>
  <p class="small muted">Aktív résztvevők naponta · 28 nap. A sávok résztvevőnként egyszer számolnak, a pontjóváírás a naplóban látszik.</p>
  <div class="ta-chart" aria-label="Napi aktivitás">${chart.map((p,index)=>`<button data-calendar-day="${p.id}" aria-pressed="${p.id===date}" title="${p.label} · ${p.activity} fő" aria-label="${p.label}, ${p.activity} aktív résztvevő"><b>${p.activity||''}</b><i style="height:${p.activity?Math.max(4,64*p.activity/max):2}px"></i><small>${index%7===0||index===27?Number(p.id.slice(-2)):''}</small></button>`).join('')}</div>
  <section class="ta-calendar-selected" tabindex="-1"><h3>${esc(date)}</h3>
  ${picked.length ? `<ul class="ta-timeline">${picked.map(e=>{
   const note = [e.label, e.day_id && e.kind!=='daily' ? dayById.get(e.day_id)?.title:null,
    e.kind==='case'?dayById.get(e.day_id)?.cases?.find(c=>c.id===e.reference)?.title:null,
    e.kind==='points_grant' && e.amount!=null ? '+'+e.amount+' pont':null,
    e.reason, Number.isFinite(e.score)?pct(e.score):null, e.count>1?e.count+' mentés':null].filter(Boolean).map(esc).join(' · ');
   return `<li><time>${clock.format(new Date(e.created_at))}</time><div><b>${esc(byId.get(e.user_id)?.name)}</b> · ${esc(labels[e.kind]||e.kind)}${note?`<small>${note}</small>`:''}</div></li>`;
  }).join('')}</ul>` : '<p class="muted">Ezen a napon nincs esemény a jelenlegi szűrésben.</p>'}
  </section>
  ${visits.length?`<h3>További napok</h3><div class="ta-date-list">${visits.slice(0,limit).map(r=>`<button data-calendar-day="${r.day}"><b>${r.day}</b><span>${new Set(r.events.map(e=>e.user_id)).size} fő · ${r.events.length} naplóbejegyzés</span></button>`).join('')}</div>` : ''}
  ${visits.length>limit?'<button data-more-days>További napok betöltése</button>':''}
  </section>`;
 }

 function render() {
  const previous = host.querySelector('.ta-matrix');
  const offsets = [previous?.scrollLeft || 0,previous?.scrollTop || 0];
  host.innerHTML = `${loaded.savedError||loaded.extraError?'<p role="status" class="message">Az aktivitási adatok egy része nem tölthető be. A Frissítés gombbal újra megpróbálhatod.</p>':''}
   <section class="panel ta-matrix-panel"><div class="tr-section-heading"><h2>Aktivitás képzési nap szerint</h2><button data-show-calendar>Naptári napló ↓</button></div>
   <p class="muted small">A szám a legutóbbi teszteredmény. A nap nevére vagy egy résztvevő eredményére kattintva további részleteket látsz.</p>
   ${days.length ? `<div class="tablewrap ta-matrix"><table><thead><tr><th scope="col">Résztvevő</th>${days.map(d=>{
    const {attempts}=countForDay(d);
    return `<th scope="col"><button data-training="${esc(d.id)}" aria-pressed="${selected===d.id}">${esc(dayTitle(d))}${hasQuiz(d)&&d.open?`<small>${attempts.length}/${roster.length} leadta</small><span class="ta-progress" aria-hidden="true"><i style="width:${roster.length?100*attempts.length/roster.length:0}%"></i></span>`:''}</button></th>`;
   }).join('')}</tr></thead><tbody>${roster.map(p=>`<tr><th scope="row"><button class="tr-link" data-open-person="${esc(p.id)}">${esc(p.name)}</button></th>${days.map(d=>`<td>${cellButton(p,d)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
   ${trainingPanel()}</section>${eventsView()}`;
  host.querySelector('.ta-matrix')?.scrollTo(...offsets);
 }

 host.onclick = event => {
  const button = event.target.closest('button');
  if (!button || !host.contains(button)) return;
  const data = button.dataset;
  if ('showCalendar' in data) host.querySelector('.ta-calendar').focus();
  if (data.training) { selected=data.training; cellPerson=data.person||null; render(); host.querySelector('[data-training-panel]')?.focus(); }
  if ('activityDayReport' in data) onDay(selected);
  if (data.openPerson) { const p=byId.get(data.openPerson); if (p) onPerson(p.member,p.state); }
  if (data.calendarDay) { date=data.calendarDay; render(); host.querySelector('.ta-calendar-selected')?.focus(); }
  if ('moreDays' in data) { limit+=14; render(); host.querySelector('[data-more-days]')?.focus(); }
  if ('resetActivity' in data) { from=through=person=''; kind='all'; limit=14; date=calendar[0]?.day||localDay(new Date()); render(); host.querySelector('[data-activity-filter]')?.focus(); }
 };
 host.onchange = event => {
  const {activityFilter:key} = event.target.dataset;
  if (!key) return;
  const value = event.target.value;
  if (key==='from') { from=value; if (from && through && from>through) through=from; if (from && date<from) date=from; }
  if (key==='through') { through=value; if (from && through && through<from) from=through; if (through && date>through) date=through; }
  if (key==='person') person=value;
  if (key==='kind') kind=value;
  limit=14;
  render();
  host.querySelector(`[data-activity-filter="${key}"]`)?.focus();
 };
 render();
}
