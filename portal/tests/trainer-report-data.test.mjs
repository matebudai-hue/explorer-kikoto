import assert from 'node:assert/strict';
import test from 'node:test';
import {buildReport, dayQuestions, personSummary, questionId} from '../trainer-report-data.mjs';

const q = {id:'q',type:'single',max:1,title:'Kérdés',options:['Helyes','Téves'],correct:[0]};
const catalog = {days:[
 {id:'one',open:true,questions:[q]},
 {id:'two',open:true,questions:[{...q,id:'second'}]},
]};
const item = (score, shuffled=false) => ({
 key:'one/q', q:shuffled?{...q,options:[...q.options].reverse(),correct:[1]}:q,
 score,max:1,value:[shuffled?score:1-score],
});
const attempt = (at, score, shuffled) => ({at,score,max:1,items:[item(score,shuffled)]});
const member = user_id=>({user_id,status:'approved',explorer_profiles:{display_name:user_id}});
const state = (user_id,first,later)=>({user_id,payload:{testing:{
 tests:{'one/v1':{attempts:first},'two/v1':{attempts:later}}, practice:{attempts:[{}]},
}}});
test('Daily observations count once per learner, normalize shuffled answers and match later review',()=>{
 const first=attempt('2026-12-01T10:00:00Z',0,true);
 const retry=attempt('2026-12-01T12:00:00Z',1,false);
 const later=attempt('2026-12-04T10:00:00Z',1,true);
 const {people}=buildReport({members:['a','b','admin'].map(member),
  states:[state('a',[first,retry],[later]),state('b',[retry],[]),state('admin',[first],[])],
  catalog,adminIds:['admin']});
 const notes = new Map([[questionId('one/q'),{discussed_on:'2026-12-02'}]]);
 const [original]=dayQuestions(catalog.days[0],people,catalog,notes);
 assert.equal(original.misses,1);
 assert.equal(original.answers.length,2);
 assert.deepEqual(original.groups[0].options.map(x=>x.count),[1,1]);
 assert.deepEqual(original.after,[1,1]);
 assert.deepEqual(original.discussion,[1,1]);
 const [review]=dayQuestions(catalog.days[1],people,catalog,notes);
 assert.equal(review.own,false);
 assert.deepEqual(review.before,[1,1]);
 assert.equal(review.answers.length,1);
 assert.equal(personSummary(people[0],'one').submissions,4);
 assert.equal(personSummary(people[0],'one').improved,true);
});

test('Question bank ranks all wrong submissions and counts distinct people, optionally including practice',()=>{
 const first=attempt('2026-12-01T10:00:00Z',0,true);
 const retry=attempt('2026-12-01T12:00:00Z',0,false);
 const later=attempt('2026-12-04T10:00:00Z',1,true);
 const withPractice=state('a',[first,retry],[later]);
 withPractice.payload.testing.practice.attempts=[attempt('2026-12-05T10:00:00Z',0,true)];
 const {people}=buildReport({members:['a','b'].map(member),
  states:[withPractice,state('b',[later],[])],catalog,adminIds:[]});
 const [bank]=dayQuestions(null,people,catalog);
 const [bankPractice]=dayQuestions(null,people,catalog,new Map(),{includePractice:true});
 assert.deepEqual([bank.totalWrong,bank.totalAnswers,bank.affected],[2,4,1]);
 assert.deepEqual([bankPractice.totalWrong,bankPractice.totalAnswers,bankPractice.affected],[3,5,1]);
 assert.equal(bankPractice.groups[0].options[1].count,1);
});
