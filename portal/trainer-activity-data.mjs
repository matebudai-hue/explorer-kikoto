import { checked } from './access.mjs';
import { scorePercent } from './trainer-report-data.mjs?v=1';

const date = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Budapest'});
export function localDay(value) {
 const when = new Date(value);
 return value && Number.isFinite(+when) ? date.format(when) : '';
}

export async function loadActivity(client, cohortId) {
 const [saved, extra] = await Promise.allSettled([
  (async () => {
   const all = [];
   let cursor = 0;
   for (;;) {
    const page = checked(await client.from('explorer_activity')
     .select('id,user_id,kind,created_at,amount:detail->amount,reason:detail->>reason')
     .eq('cohort_id',cohortId).gt('id',cursor).order('id').limit(500));
    if (!page.length) return all;
    all.push(...page);
    cursor = page.at(-1).id;
   }
  })(),
  Promise.resolve(client.rpc('explorer_trainer_activity',{p_cohort:cohortId})).then(checked),
 ]);
 return {saved:saved.value || [], extra:extra.value || [], savedError:saved.status==='rejected', extraError:extra.status==='rejected'};
}

export function buildActivity(people, days, saved, extra) {
 const dates = new Map(), dayNames = new Map(days.map(d=>[d.id,d.title]));
 const ids = new Set(people.map(p=>p.id));
 const assignments = new Map();
 function add(event) {
  const day = localDay(event.created_at);
  if (!day || !ids.has(event.user_id)) return;
  if (!dates.has(day)) dates.set(day, []);
  dates.get(day).push(event);
 }
 for (const event of [...saved,...extra]) {
  if (!ids.has(event.user_id)) continue;
  add(event);
  if (event.kind !== 'case' && event.kind !== 'reflection') continue;
  const key = JSON.stringify([event.user_id,event.day_id]);
  if (!assignments.has(key)) assignments.set(key, {cases:new Set(), reflection:false});
  const task = assignments.get(key);
  if (event.kind==='case') task.cases.add(event.reference);
  else task.reflection = true;
 }
 for (const p of people) {
  for (const [dayId,attempts] of p.tests) for (const a of attempts) {
   add({user_id:p.id,kind:'daily',day_id:dayId,created_at:a.at,label:dayNames.get(dayId),score:scorePercent(a)});
  }
  for (const a of p.practice) add({user_id:p.id,kind:'practice',created_at:a.at,score:scorePercent(a)});
 }
 const calendar = [...dates].sort(([a],[b])=>b.localeCompare(a)).map(([day,events])=>{
  const result = [], autosaves = new Map();
  events.sort((a,b)=>a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0);
  for (const event of events) {
   if (event.kind==='learning' || event.kind==='room') {
    const key = JSON.stringify([event.user_id,event.kind]);
    if (autosaves.has(key)) { autosaves.get(key).count++; continue; }
    const group = {...event,count:1};
    autosaves.set(key,group);
    result.push(group);
   } else result.push(event);
  }
  return {day,events:result};
 });
 const cell = (person,day) => {
  const attempts = person.tests.get(day.id) || [];
  const draft = Object.entries(person.state?.payload?.testing?.tests || {})
   .find(([key,target])=>key===day.id+'/'+(day.quizVersion || 'v1') && target.draft)?.[1].draft;
  const submitted = assignments.get(JSON.stringify([person.id,day.id]));
  const cases = (day.cases || []).filter(c=>submitted?.cases.has(c.id)).length;
  return {attempts, draft, cases, reflection:!!submitted?.reflection,
   first:scorePercent(attempts[0]),latest:scorePercent(attempts.at(-1))};
 };
 return {calendar,cell};
}
