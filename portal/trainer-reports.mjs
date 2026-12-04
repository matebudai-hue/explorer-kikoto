import { mountTrainerActivity } from './trainer-activity.mjs?v=2';
import { checked } from './access.mjs';
import { describeAnswer } from '../explorer/engine.mjs?v=15';
import { average, buildReport, dayQuestions, fullCredit, personSummary, questionId, scorePercent } from './trainer-report-data.mjs?v=2';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct = n => Number.isFinite(n) ? Math.round(n)+'%' : '—';
const localDate = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Budapest'});
const sessions = new Map();
const notesTable = 'explorer_trainer_report_notes';

function distribution(row, stage) {
 return row.groups.map(group => `<section class="tr-options">${group.label ? `<h3>${esc(group.label)}</h3>` : ''}
 <ul>${group.options.map(option => `<li class="${stage === 2 && option.correct ? 'tr-correct' : ''}">
 <span>${esc(option.text)}${stage === 2 && option.correct ? ' <strong>✓ Helyes</strong>' : ''}</span>
 ${stage > 0 ? `<b aria-label="${option.count} fő">${option.count}</b><span class="tr-bar" aria-hidden="true"><i style="width:${100*option.count/row.answers.length}%"></i></span>` : ''}
 </li>`).join('')}</ul></section>`).join('');
}

function solution(row) {
 return `${row.q.type === 'text' ? `<p><b>Elfogadható megoldás</b><br>${(row.q.accepted || []).map(esc).join(' · ')}</p>` : ''}
 ${row.q.explanation ? `<p class="tr-explanation">${esc(row.q.explanation)}</p>` : ''}`;
}

export async function mountTrainerReports(host, {client, cohort, members, states, adminIds, onPerson, onRefresh}) {
 if (!adminIds) {
  host.innerHTML = '<section class="panel"><h1>Riportok</h1><p>A résztvevők listáját most nem sikerült ellenőrizni.</p><button data-retry>Újrapróbálom</button></section>';
  host.querySelector('button').onclick = onRefresh;
  return;
 }
 const {people, days, legacyErrors} = buildReport({members, states, catalog:cohort.catalog, adminIds});
 const preferences = sessions.get(cohort.id) || {tab:'group', queue:[]};
 sessions.set(cohort.id, preferences);
 const queue = preferences.queue;
 let day = days.find(d => d.id === preferences.dayId) || days.filter(d => d.open).at(-1) || days.at(-1);
 let tab = day ? preferences.tab : 'activity', filter = 'all', sort = 'count', origin = 'all', reviewOnly = false;
 let bankSort = 'wrong', includePractice = true;
 const bankSource = {id:null,title:'Kérdésbank · összesített'};
 const source = () => tab==='bank' ? bankSource : day;
 let selected = null, notes = new Map(), notesFailed = false;
 let screen, slides = [], slide = 0, stage = 0;
 host.innerHTML = `<div class="tr-workbar"><div class="tr-heading"><div><h1>Riportok</h1><p class="muted">${esc(cohort.title)}</p></div><div class="row"><button data-refresh>Frissítés</button><button class="primary" data-present disabled>Kivetítés</button></div></div>
 <div class="tr-toolbar tr-navigation">${day ? `<label>Képzési nap <select data-day>${days.map(d => `<option value="${esc(d.id)}"${d===day?' selected':''}>${esc(d.title)}</option>`).join('')}</select></label>` : ''}
 <div class="tr-tabs" role="group" aria-label="Riportnézet">${[['activity','Összes aktivitás'],['bank','Kérdésbank'],['group','Csoportkép'],['questions','Kérdések'],['people','Résztvevők']].filter(([key])=>day || ['activity','bank'].includes(key)).map(([key,title]) => `<button data-tab="${key}">${title}</button>`).join('')}</div></div>
 <div data-controls hidden class="tr-controls"></div></div><p data-info role="status" hidden></p>
 <div data-body>Betöltés…</div><div data-activity-host hidden></div>
 <dialog data-question aria-labelledby="tr-question-title"></dialog>`;
 const body = host.querySelector('[data-body]'), dialog = host.querySelector('dialog'), controls = host.querySelector('[data-controls]');
 const present = host.querySelector('[data-present]'), info = host.querySelector('[data-info]');
 host.querySelector('[data-refresh]').onclick = onRefresh;


 function showInfo(message) {
  info.textContent = message;
  info.hidden = !message;
 }
 try {
  const savedNotes = checked(await client.from(notesTable).select('*').eq('cohort_id',cohort.id));
  notes = new Map(savedNotes.map(n => [questionId(n.question_key,n.revision),n]));
 } catch {
  notesFailed = true;
  showInfo('A tréneri jegyzetek most nem tölthetők be. A tesztadatok elérhetők.');
 }
 if (legacyErrors) {
  showInfo([info.textContent, `${legacyErrors} korábbi mentést nem sikerült beolvasni.`].filter(Boolean).join(' '));
 }
 if (!host.isConnected) return;

 let questions = [];
 const updateQuestions = () => { questions = tab==='bank' || day ? dayQuestions(tab==='bank'?null:day,people,cohort.catalog,notes,{includePractice}) : []; };
 const queued = row => queue.some(q => q.dayId === source()?.id && q.id === row.id);
 const queuedRows = () => queue.flatMap(ref => {
  const queueSource = ref.dayId===null ? bankSource : days.find(d => d.id === ref.dayId);
  const row = queueSource && dayQuestions(queueSource===bankSource?null:queueSource,people,cohort.catalog,notes,{includePractice:ref.includePractice}).find(q => q.id === ref.id);
  return row ? [{row,day:queueSource}] : [];
 });
 const questionButton = row => `<button class="tr-link" data-detail="${esc(row.id)}">${esc(row.q.title)}</button>`;
 const actions = row => `<div class="tr-actions"><button data-queue="${esc(row.id)}" aria-pressed="${queued(row)}">${queued(row)?'Kivétel a sorból':'+ Mai feldolgozásba'}</button><button data-project="${esc(row.id)}">Kivetítés ↗</button></div>`;

 function topics() {
  const byTopic = new Map();
  for (const q of questions) {
   const topic = notes.get(q.id)?.topic || q.q.topic;
   if (!topic) continue;
   if (!byTopic.has(topic)) byTopic.set(topic,{total:0,misses:0,questions:0,people:new Set()});
   const t = byTopic.get(topic);
   t.total += q.answers.length;
   t.misses += q.misses;
   t.questions++;
   q.answers.filter(a => !fullCredit(a.item)).forEach(a => t.people.add(a.personId));
  }
  return `<section class="panel"><h2>Témák</h2>${byTopic.size ? `<div class="tablewrap"><table><thead><tr><th>Téma</th><th>Kérdés</th><th>Hibás / válasz</th><th>Érintettek</th></tr></thead><tbody>${[...byTopic].sort((a,b)=>b[1].misses-a[1].misses).map(([name,t])=>`<tr><th scope="row">${esc(name)}</th><td>${t.questions}</td><td>${t.misses} / ${t.total}</td><td>${people.filter(p=>t.people.has(p.id)).map(p=>esc(p.name)).join(', ') || '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">A kérdés részleteiben adhatsz témát a feladatokhoz.</p>'}</section>`;
 }

 function groupView() {
  const submitted = people.map(p => p.tests.get(day.id) || []).filter(a => a.length);
  const retried = submitted.filter(a => a.length > 1).length;
  return `<div class="tr-stats"><button data-people-filter="missing"><span>Kitöltötte</span><strong>${submitted.length} / ${people.length} fő</strong><small>Ki nem adta még le?</small></button>
  <div><span>Első kitöltés átlaga</span><strong>${pct(average(submitted.map(a => scorePercent(a[0]))))}</strong><small>${submitted.length} első beadás</small></div>
  <button data-people-filter="retried"><span>Újra próbálkozott</span><strong>${retried} / ${submitted.length} fő</strong><small>Első és legutóbbi eredmény</small></button></div>
  <div class="tr-split"><div class="tr-main"><section class="panel"><div class="tr-section-heading"><h2>Mit vegyünk elő ma?</h2><button data-tab="questions">Összes kérdés</button></div>
  ${questions.filter(q=>q.misses).slice(0,3).map(q => {
   const common = q.q.type !== 'text' && q.groups.flatMap(g => g.options.filter(o => !o.correct && o.count).map(o=>({...o,label:g.label}))).sort((a,b)=>b.count-a.count)[0];
   return `<article class="tr-focus"><strong class="tr-miss">${q.misses} / ${q.answers.length}<small>hibázott</small></strong><div>${questionButton(q)}
   <p class="small muted">${q.own?'A nap kérdése':'Ismétlőkérdés'}${common ? ' · Gyakori téves válasz · '+esc(common.label ? common.label+' → ' : '')+esc(common.text)+' ('+common.count+' fő)' : ''}</p>
   ${actions(q)}</div></article>`;
  }).join('') || `<p class="muted">${questions.length?'Minden mentett első válasz teljes pontot ért.':'Még nincs kérdésenkénti válaszadat ehhez a naphoz.'}</p>`}</section>
  ${topics()}</div>${queueView()}</div>`;
 }

 function queueView() {
  const rows = queuedRows();
  return `<aside class="panel tr-queue-panel" aria-label="Mai feldolgozás"><div class="tr-section-heading"><h2>Mai feldolgozás</h2>${rows.length?`<span class="tr-queue-count">${rows.length}</span>`:''}</div>${rows.length ? `<ol class="tr-queue">${rows.map(({row,day:source})=>`<li><span><b>${esc(row.q.title)}</b><small>${esc(source.title)}</small></span><div class="tr-actions"><button data-move="-1" data-queue-day="${esc(source.id ?? '')}" data-queue-id="${esc(row.id)}" aria-label="Előrébb">↑</button><button data-move="1" data-queue-day="${esc(source.id ?? '')}" data-queue-id="${esc(row.id)}" aria-label="Hátrébb">↓</button><button data-remove data-queue-day="${esc(source.id ?? '')}" data-queue-id="${esc(row.id)}">Kiveszem</button></div></li>`).join('')}</ol>` : '<p class="muted">Add hozzá azokat a kérdéseket, amelyeket ma megbeszélnél.</p>'}</aside>`;
 }

 function questionsView() {
  const rows = questions.filter(q => (origin==='all' || q.own === (origin==='own')) && (!reviewOnly || notes.get(q.id)?.needs_review));
  if (sort === 'rate') rows.sort((a,b)=>b.rate-a.rate || b.misses-a.misses);
  return `<div class="tr-split"><section class="panel tr-main"><h2>A teszt kérdései</h2><div class="tr-toolbar">
  <label>Kérdések <select data-origin><option value="all">Mind</option><option value="own">A nap saját kérdései</option><option value="review">Korábbi napok ismétlése</option></select></label>
  <label>Sorrend <select data-sort><option value="count">Hibázók száma</option><option value="rate">Hibaarány</option></select></label>
  <label><input type="checkbox" data-review ${reviewOnly?'checked':''}> Ellenőrzésre jelölt</label></div>
  <p class="small muted">Kérdésenként és résztvevőnként az első leadott válasz számít ezen a napon. A részpontszámos válasz is hibának számít.</p>
  ${rows.length ? `<div class="tablewrap"><table><thead><tr><th>Kérdés</th><th>Hibás / válaszoló</th><th>Hibaarány</th><th>Művelet</th></tr></thead><tbody>${rows.map(q=>`<tr><td>${questionButton(q)}<div class="small muted">${q.own?'Saját kérdés':'Ismétlőkérdés'}${notes.get(q.id)?.needs_review?' · Ellenőrzendő':''}</div></td><td><strong>${q.misses} / ${q.answers.length}</strong></td><td>${pct(100*q.rate)}</td><td>${actions(q)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nincs kérdés ebben a nézetben.</p>'}</section>${queueView()}</div>`;
 }

 function bankView() {
  const rows = questions.filter(q=>q.totalWrong>0).sort((a,b)=>
   (bankSort==='people'?b.affected-a.affected:b.totalWrong-a.totalWrong) ||
   b.totalWrong-a.totalWrong || b.affected-a.affected || a.q.title.localeCompare(b.q.title,'hu'));
  return `<div class="tr-split"><section class="panel tr-main"><h2>A legtöbb rossz válasz a kérdésbankban</h2>
  <div class="tr-toolbar"><label>Sorrend <select data-bank-sort><option value="wrong">Rossz válaszok száma</option><option value="people">Érintett résztvevők száma</option></select></label>
  <label><input type="checkbox" data-include-practice ${includePractice?'checked':''}> Gyakorlótesztek is</label></div>
  <p class="small muted">Minden leadott próbálkozás számít. Az érintettek oszlop minden résztvevőt egyszer számol kérdésenként.</p>
  ${rows.length?`<div class="tablewrap"><table><thead><tr><th>Kérdés</th><th>Rossz / összes válasz</th><th>Érintett</th><th>Művelet</th></tr></thead><tbody>${rows.map(q=>`<tr>
   <td>${questionButton(q)}<small class="ta-bank-source">${esc(cohort.catalog.days?.find(d=>d.id===q.originId)?.title || 'Korábbi kérdés')}</small></td>
   <td><b>${q.totalWrong} / ${q.totalAnswers}</b></td><td>${q.affected} fő</td><td>${actions(q)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Még nincs hibás válasz a mentett tesztekben.</p>'}</section>${queueView()}</div>`;
 }

 function peopleView() {
  const rows = people.map(p=>({p,...personSummary(p,day.id)})).filter(r => ({
   all:true,missing:!r.daily.length,retried:r.daily.length>1,errors:r.errors>0,improved:r.improved,
  })[filter]).sort((a,b)=>a.p.name.localeCompare(b.p.name,'hu'));
  return `<section class="panel"><h2>Résztvevők</h2><label>Szűrés <select data-filter>${[['all','Mindenki'],['missing','Még nem adta le ezen a napon'],['retried','Újra próbálkozott ezen a napon'],['errors','Visszatérő hibája van'],['improved','Korábbi hibáját javította']].map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label>
  <p class="small muted">Az első → legutóbbi oszlop a kiválasztott napot mutatja. A többi érték az egész évfolyam eddigi tesztjeiből készül.</p>
  ${rows.length ? `<div class="tablewrap"><table><thead><tr><th>Név</th><th>Elvégzett napi teszt</th><th>Összes beadás</th><th>Ebből gyakorlás</th><th>Első kitöltések átlaga</th><th>Első → legutóbbi ezen a napon</th><th>Visszatérő hibák</th></tr></thead><tbody>${rows.map(({p,daily,completed,submissions,first,errors})=>`<tr><th scope="row"><button class="tr-link" data-person-id="${esc(p.id)}">${esc(p.name)}</button></th><td>${completed} / ${days.length}</td><td>${submissions}</td><td>${p.practice.length}</td><td>${pct(first)}</td><td>${daily.length ? pct(scorePercent(daily[0]))+' → '+pct(scorePercent(daily.at(-1)))+`<br><small>${daily.length} beadás</small>` : 'Leadásra vár'}</td><td>${errors}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">A szűréshez nincs találat.</p>'}
  </section>`;
 }

 function render() {
  preferences.tab = tab;
  updateQuestions();
  preferences.dayId = day?.id;
  host.querySelectorAll('.tr-tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
  present.disabled = !queuedRows().length;
  present.textContent = queue.length ? `Kivetítés · ${queue.length} kérdés` : 'Kivetítés';
  const activityHost = host.querySelector('[data-activity-host]');
  activityHost.hidden = tab !== 'activity';
  body.hidden = tab === 'activity';
  const daySelect = host.querySelector('[data-day]');
  if (daySelect) daySelect.closest('label').hidden = ['activity','bank'].includes(tab);
  if (tab === 'activity') {
   if (!activityHost.dataset.loaded) {
    activityHost.dataset.loaded = 'true';
    const archived = buildReport({members:members.filter(m=>m.status==='suspended').map(m=>({...m,status:'approved'})),
     states,catalog:cohort.catalog,adminIds}).people;
    mountTrainerActivity(activityHost,{client,cohort,people:[...people,...archived],activeIds:new Set(people.map(p=>p.id)),onPerson,
     onDay:id=>{
      day = days.find(d=>d.id===id);
      if (!day) return;
      daySelect.value = id;
      tab = 'group';
      updateQuestions();
      render();
      host.querySelector('.tr-tabs [data-tab="group"]').focus();
     }});
   }
   return;
  }
  const tableOffset = body.querySelector('.tablewrap')?.scrollLeft || 0;
  body.innerHTML = tab==='group' ? groupView() : tab==='questions' ? questionsView() : tab==='bank' ? bankView() : peopleView();
  const table = body.querySelector('.tablewrap');
  if (table) table.scrollLeft = tableOffset;
  for (const [selector,value,setter] of [
   ['[data-bank-sort]',bankSort,v=>bankSort=v],['[data-include-practice]',includePractice,v=>includePractice=v],
   ['[data-sort]',sort,v=>sort=v],['[data-origin]',origin,v=>origin=v],
   ['[data-filter]',filter,v=>filter=v],['[data-review]',reviewOnly,v=>reviewOnly=v],
  ]) {
   const input = body.querySelector(selector);
   if (!input) continue;
   if (input.type !== 'checkbox') input.value = value;
   input.onchange = () => { setter(input.type==='checkbox' ? input.checked : input.value); render(); body.querySelector(selector)?.focus(); };
  }
 }

 function showQuestion(row, open = true) {
  selected = row.id;
  const note = notes.get(row.id);
  const recovery = (label,bucket) => bucket?.[0] ? `<p><b>${esc(label)}</b> · ${bucket[1]} / ${bucket[0]} korábban hibázó válaszolt jól.</p>` : '';
  const wrong = row.answers.filter(a=>!fullCredit(a.item));
  const topic = note?.topic || row.q.topic;
  const topicErrors = topic ? questions.filter(q => (notes.get(q.id)?.topic || q.q.topic) === topic)
   .reduce((counts,q) => {
    q.answers.filter(a=>!fullCredit(a.item)).forEach(a=>counts.set(a.personId,(counts.get(a.personId)||0)+1));
    return counts;
   },new Map()) : new Map();
  dialog.innerHTML = `<div class="tr-section-heading"><p class="muted">${esc(source().title)} · ${row.answers.length} válaszoló${tab==='bank'?' · Első válasz résztvevőnként':''}</p><button data-close aria-label="Bezárás">✕</button></div>
  <h2 id="tr-question-title">${esc(row.q.title)}</h2>${actions(row)}
  ${row.q.type==='multi'?'<p class="small muted">Egy ember több lehetőséget is jelölt.</p>':''}
  ${distribution(row,2)}${solution(row)}
  <h3>Mi történt az ismétléskor?</h3>
  ${recovery('Korábban hibázott, ezen a napon újra megkapta',row.before)}
  ${recovery('Ezen a napon hibázott, később újra megkapta',row.after)}
  ${recovery('A feldolgozás dátuma utáni napokon',row.discussion)}
  ${!row.before[0] && !row.after[0] ? '<p class="muted">Még nincs összevethető ismétlés.</p>' : ''}
  <details><summary>Kik hibáztak? · ${wrong.length} fő${tab==='bank'?' az első válasznál':''}</summary><ul>${wrong.map(a=>`<li><b>${esc(a.name)}</b>${a.recurring?' · Visszatérő hiba':''}${topicErrors.get(a.personId)>1?' · '+topicErrors.get(a.personId)+' hibás kérdés ebben a témában a napon':''}<br>${describeAnswer(a.item.q,a.item.value).map(esc).join('<br>')}</li>`).join('')}</ul></details>
  ${notesFailed?'':`<form data-note class="tr-note">
  <h3>Tréneri jegyzet</h3>
  <label class="field">Téma<input name="topic" maxlength="100" value="${esc(note?.topic || row.q.topic)}"></label>
  <label class="field">Feldolgozás dátuma<input type="date" name="date" value="${esc(note?.discussed_on)}"></label>
  <button type="button" data-today>Ma feldolgoztuk</button>
  <label class="field">Jegyzet<textarea name="note" rows="3" maxlength="2000">${esc(note?.note)}</textarea></label>
  <label><input name="needs_review" type="checkbox" ${note?.needs_review?'checked':''}> Nézzek rá a kérdésre</label>
  <div class="row"><button class="primary" type="submit">Mentés</button><span data-note-status role="status"></span></div></form>`}`;
  if (open) dialog.showModal();
  const form = dialog.querySelector('form');
  if (!form) return;
  form.querySelector('[data-today]').onclick = () => {form.elements.date.value = localDate.format(new Date());};
  form.onsubmit = async event => {
   event.preventDefault();
   const fields = new FormData(form), status = form.querySelector('[data-note-status]');
   const save = form.querySelector('[type=submit]');
   const data = {cohort_id:cohort.id, question_key:row.key, revision:row.revision,
    topic:String(fields.get('topic')).trim(), discussed_on:fields.get('date') || null,
    note:String(fields.get('note')).trim(), needs_review:fields.has('needs_review')};
   save.disabled = true;
   try {
    checked(await client.from(notesTable).upsert(data));
    notes.set(row.id,data);
    updateQuestions();
    render();
    if (dialog.open && dialog.querySelector('form') === form) {
     showQuestion(questions.find(q=>q.id===row.id),false);
     dialog.querySelector('[data-note-status]').textContent = 'Mentve.';
     dialog.querySelector('[type=submit]').focus();
    }
   } catch { status.textContent = 'A mentés nem sikerült. Próbáld újra.'; }
   finally { save.disabled = false; }
  };
 }

 function paintProjection() {
  if (!screen || screen.closed) {
   controls.hidden = true;
   return;
  }
  const {row,day:source} = slides[slide];
  screen.document.body.innerHTML = `<main class="tr-screen"><header><span>${esc(source.title)}</span><span>${slide+1} / ${slides.length}</span></header>
   <h1>${esc(row.q.title)}</h1>${row.q.type==='text' && stage===0 ? '' : distribution(row,stage)}
   ${stage===2 ? solution(row) : ''}${stage>0 ? `<footer>${row.answers.length} válaszoló${row.q.type==='multi'?' · Több válasz jelölhető':''}</footer>` : ''}</main>`;
  screen.scrollTo(0,0);
  controls.hidden = false;
  controls.innerHTML = `<div class="tr-present-head"><strong>Kivetítés · ${slide+1} / ${slides.length}</strong><span title="${esc(row.q.title)}">${esc(row.q.title)}</span><button data-stop aria-label="Kivetítés bezárása">Bezárás</button></div>
  <div class="tr-present-keys" role="group" aria-label="Kivetítés vezérlése">
  <button data-step="0" aria-keyshortcuts="1" aria-pressed="${stage===0}"><kbd>1</kbd> Kérdés</button>
  <button data-step="1" aria-keyshortcuts="2" aria-pressed="${stage===1}"><kbd>2</kbd> Csoport válaszai</button>
  <button data-step="2" aria-keyshortcuts="3" aria-pressed="${stage===2}"><kbd>3</kbd> Helyes válasz</button>
  <button data-slide="-1" aria-keyshortcuts="ArrowLeft" ${slide===0?'disabled':''}>← Előző</button>
  <button data-slide="1" aria-keyshortcuts="ArrowRight" ${slide===slides.length-1?'disabled':''}>Következő →</button></div>`;
 }

 function handleProjectionKey(event) {
  if (!screen || screen.closed || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const step = ['1','2','3'].indexOf(event.key);
  const target = slide + (event.key==='ArrowRight' ? 1 : event.key==='ArrowLeft' ? -1 : 0);
  if (step < 0 && (target===slide || target<0 || target>=slides.length)) return;
  event.preventDefault();
  const onControls = event.currentTarget===controls;
  if (step>=0) stage=step;
  else { slide=target; stage=0; }
  paintProjection();
  if (onControls) controls.querySelector(`[data-step="${stage}"]`)?.focus();
 }
 controls.addEventListener('keydown',handleProjectionKey);

 function startProjection(entries) {
  if (!entries.length) return;
  if (!screen || screen.closed) {
   screen = window.open('', '_blank', 'popup,width=1200,height=800');
   if (!screen) {
    showInfo('Engedélyezd az előugró ablakot a kivetítéshez.');
    return;
   }
   const doc = screen.document;
   doc.documentElement.lang = 'hu';
   doc.title = 'Explorer Kikötő · Kivetítés';
   const style = doc.createElement('link');
   style.rel = 'stylesheet';
   style.href = new URL('./trainer-reports.css?v=2',import.meta.url);
   doc.head.append(style);
   doc.body.className = 'tr-projection';
   const opened = screen;
   opened.addEventListener('keydown',handleProjectionKey);
   opened.addEventListener('pagehide',()=>{
    if (screen===opened) controls.hidden = true;
   });
   const closeOnRemoval = new MutationObserver(() => {
    if (!host.isConnected) opened.close();
   });
   closeOnRemoval.observe(document.body,{childList:true,subtree:true});
   const closeOnExit = () => opened.close();
   window.addEventListener('pagehide',closeOnExit,{once:true});
   opened.addEventListener('pagehide',()=>{
    closeOnRemoval.disconnect();
    window.removeEventListener('pagehide',closeOnExit);
   },{once:true});
  }
  slides = entries;
  slide = stage = 0;
  paintProjection();
  screen.focus();
 }

 present.onclick = () => startProjection(queuedRows());
 const daySelect = host.querySelector('[data-day]');
 if (daySelect) daySelect.onchange = event => {
  day = days.find(d=>d.id===event.target.value);
  updateQuestions();
  render();
 };
 host.onclick = event => {
  const button = event.target.closest('button');
  if (!button || !host.contains(button)) return;
  const d = button.dataset;
  if (d.tab) { tab = d.tab; render(); host.querySelector(`.tr-tabs [data-tab="${tab}"]`).focus(); }
  if (d.peopleFilter) { tab = 'people'; filter = d.peopleFilter; render(); body.querySelector('[data-filter]').focus(); }
  if ('close' in d) dialog.close();
  if (d.personId) {
   const person = people.find(p=>p.id===d.personId);
   if (person) onPerson(person.member,person.state);
  }
  const row = questions.find(q=>q.id===(d.detail || d.queue || d.project));
  if (row && d.detail) showQuestion(row);
  if (row && d.queue) {
   const index = queue.findIndex(q=>q.dayId===source().id && q.id===row.id);
   if (index>=0) queue.splice(index,1);
   else queue.push({dayId:source().id,id:row.id,includePractice:tab==='bank'&&includePractice});
   if (dialog.open && selected===row.id) {
    button.textContent = queued(row) ? 'Kivétel a sorból' : '+ Mai feldolgozásba';
    button.setAttribute('aria-pressed',String(queued(row)));
   }
   render();
   if (!dialog.open) [...body.querySelectorAll('[data-queue]')].find(b=>b.dataset.queue===row.id)?.focus();
  }
  if (row && d.project) {
   if (dialog.open) dialog.close();
   startProjection([{row,day:source()}]);
  }
  if (d.queueId) {
   const index = queue.findIndex(q=>q.dayId===(d.queueDay||null) && q.id===d.queueId);
   const target = index + Number(d.move);
   if (index>=0 && 'remove' in d) queue.splice(index,1);
   else if (index>=0 && target>=0 && target<queue.length) [queue[index],queue[target]] = [queue[target],queue[index]];
   render();
  }
  if ('stop' in d) { screen?.close(); controls.hidden = true; present.focus(); }
  if ('step' in d) { stage = Number(d.step); paintProjection(); controls.querySelector(`[data-step="${stage}"]`)?.focus(); }
  if ('slide' in d) { slide += Number(d.slide); stage = 0; paintProjection(); controls.querySelector('[data-step="0"]')?.focus(); }
 };
 updateQuestions();
 render();
}
