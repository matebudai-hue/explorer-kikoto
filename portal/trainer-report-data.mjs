import { migrateTests, validAnswer } from '../explorer/attempts.mjs?v=15';

export const questionId = (key, revision = 'v1') => JSON.stringify([key, revision || 'v1']);
export const itemId = item => questionId(item.key, item.q.revision);
export const fullCredit = item => item.score >= item.max;
export const scorePercent = attempt => attempt?.max > 0 ? 100 * attempt.score / attempt.max : null;
export function average(values) {
 const numbers = values.filter(Number.isFinite);
 return numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null;
}

function orderAttempts(a, b) {
 return (a.attempt.at || '').localeCompare(b.attempt.at || '') || a.dayIndex - b.dayIndex;
}

export function buildReport({members, states, catalog, adminIds}) {
 const admins = new Set(adminIds);
 const days = catalog.days || [];
 const saved = new Map(states.map(row => [row.user_id, row]));
 let legacyErrors = 0;
 const people = members.filter(m => m.status === 'approved' && !admins.has(m.user_id)).map(member => {
  const state = saved.get(member.user_id);
  let testing = state?.payload?.testing;
  if (!testing && state?.payload?.answers && Object.keys(state.payload.answers).length) {
   try { testing = migrateTests(structuredClone(state.payload), catalog).testing; }
   catch { legacyErrors++; }
  }
  const tests = new Map();
  for (const [key, target] of Object.entries(testing?.tests || {})) {
   const dayId = key.slice(0, key.lastIndexOf('/'));
   if (!tests.has(dayId)) tests.set(dayId, []);
   tests.get(dayId).push(...(target.attempts || []));
  }
  for (const attempts of tests.values()) attempts.sort((a, b) => orderAttempts({attempt:a, dayIndex:0}, {attempt:b, dayIndex:0}));
  const history = new Map();
  [...tests].flatMap(([dayId, attempts]) => attempts.map(attempt => ({
   dayId, dayIndex:days.findIndex(day => day.id === dayId), attempt,
  }))).sort(orderAttempts).forEach(entry => {
   for (const item of entry.attempt.items || []) {
    if (!item.q?.title || !item.key || !Number.isFinite(item.score) || !(item.max > 0)) continue;
    const id = itemId(item);
    if (!history.has(id)) history.set(id, []);
    history.get(id).push({...entry, item});
   }
  });
  return {id:member.user_id, name:member.explorer_profiles.display_name, member,
   state:testing && testing !== state?.payload?.testing ? {...state, payload:{...state.payload, testing}} : state,
   tests, history, practice:testing?.practice?.attempts || []};
 });
 return {people, legacyErrors, days:days.filter(d => (d.open && d.questions?.length) || people.some(p => p.tests.get(d.id)?.length))};
}

export function dayQuestions(day, people, catalog, notes = new Map(), {includePractice = false} = {}) {
 const bankMode = !day;
 const bank = new Map((catalog.days || []).flatMap(d => (d.questions || []).map(q => [questionId(d.id+'/'+q.id, q.revision), q])));
 const rows = new Map();
 for (const person of people) for (const [id, history] of (bankMode && includePractice ? withPractice(person) : person.history)) {
  const at = bankMode ? 0 : history.findIndex(entry => entry.dayId === day.id);
  if (at < 0) continue;
  const entry = history[at], {item} = entry;
  const prior = history.slice(0, at).find(e => e.dayId !== entry.dayId);
  const later = history.slice(at+1).find(e => e.dayId !== entry.dayId);
  if (!rows.has(id)) rows.set(id, {id, key:item.key, revision:item.q.revision || 'v1', q:bank.get(id) || item.q,
   originId:item.dayId || item.key.split('/')[0], own:(item.dayId || item.key.split('/')[0]) === day?.id, totalWrong:0, totalAnswers:0, answers:[], before:[0,0], after:[0,0]});
  const row = rows.get(id);
  const observations = bankMode ? history : history.filter(e=>e.dayId===day.id);
  row.totalWrong += observations.filter(e=>!fullCredit(e.item)).length;
  row.totalAnswers += observations.length;
  if (observations.some(e=>!fullCredit(e.item))) (row.affected ||= new Set()).add(person.id);
  row.answers.push({personId:person.id,name:person.name, item, recurring:bankMode ? observations.filter(e=>!fullCredit(e.item)).length>1 : history.slice(0, at).some(e => !fullCredit(e.item))});
  if (prior && !fullCredit(prior.item)) countRecovery(row.before, item);
  if (later && !fullCredit(item)) {
   countRecovery(row.after, later.item);
   const discussed = notes.get(id)?.discussed_on;
   const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Europe/Budapest'});
   const afterDiscussion = discussed && history.slice(at+1).find(e =>
    e.dayId !== entry.dayId && e.attempt.at && today.format(new Date(e.attempt.at)) > discussed);
   if (afterDiscussion) countRecovery(row.discussion ||= [0,0], afterDiscussion.item);
  }
 }
 return [...rows.values()].map(row => {
  const misses = row.answers.filter(a => !fullCredit(a.item)).length;
  return {...row, misses, affected:row.affected?.size || 0, rate:misses / row.answers.length, groups:answerDistribution(row)};
 }).sort((a,b) => b.misses-a.misses || b.rate-a.rate || a.q.title.localeCompare(b.q.title, 'hu'));
}

function withPractice(person) {
 const result = new Map([...person.history].map(([key, entries])=>[key,[...entries]]));
 for (const attempt of person.practice) for (const recorded of attempt.items || []) {
  if (!recorded.q?.title || !recorded.key || !(recorded.q.max > 0)) continue;
  let points;
  try { points = validAnswer(recorded.q,recorded.value); } catch { continue; }
  const item = {...recorded,score:points,max:recorded.q.max};
  const key = itemId(item);
  if (!result.has(key)) result.set(key,[]);
  result.get(key).push({item,attempt,dayId:'practice',dayIndex:Infinity});
 }
 for (const entries of result.values()) entries.sort(orderAttempts);
 return result;
}

function countRecovery(bucket, item) {
 bucket[0]++;
 if (fullCredit(item)) bucket[1]++;
}

export function answerDistribution({q, answers}) {
 if (q.type === 'text') return [{options:[
  {text:'Elfogadott válasz', count:answers.filter(a => fullCredit(a.item)).length},
  {text:'Egyéb válasz', count:answers.filter(a => !fullCredit(a.item)).length},
 ]}];
 return (q.rows || [null]).map((label, index) => ({
  label,
  options:(q.options || []).map((text, option) => ({
   text, correct:q.rows ? q.correct[index] === option : q.correct.includes(option),
   count:answers.filter(({item}) => (q.rows ? [item.value?.[index]] : item.value || []).some(i => item.q.options?.[i] === text)).length,
  })),
 }));
}

export function personSummary(person, dayId) {
 const daily = person.tests.get(dayId) || [];
 const errors = [...person.history.values()].filter(entries => entries.filter(e => !fullCredit(e.item)).length > 1).length;
 const improved = [...person.history.values()].some(entries => !fullCredit(entries[0].item) && fullCredit(entries.at(-1).item));
 const completed = [...person.tests.values()].filter(a => a.length);
 return {daily, errors, improved, completed:completed.length, submissions:completed.flat().length + person.practice.length,
  first:average(completed.map(a => scorePercent(a[0])))};
}
