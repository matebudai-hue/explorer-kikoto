import test from 'node:test';
import assert from 'node:assert/strict';
import {buildActivity, loadActivity} from '../trainer-activity-data.mjs';

test('Training days retain their original attribution and activity uses Budapest dates',()=>{
 const day={id:'d1',title:'1. képzési nap',cases:[{id:'case1'}]};
 const person={id:'p',tests:new Map([['d1',[{at:'2026-12-02T23:05:00Z',score:4,max:5}]]]),practice:[]};
 const event={user_id:'p',kind:'learning',created_at:'2026-12-02T23:07:00Z'};
 const reports=[{...event,kind:'case',day_id:'d1',reference:'case1'},{...event,kind:'reflection',day_id:'d1'}];
 const {calendar,cell}=buildActivity([person],[day],[event,event,{...event,user_id:'admin'}],reports);
 assert.equal(calendar[0].day,'2026-12-03');
 assert.equal(calendar[0].events.find(e=>e.kind==='learning').count,2);
 assert.equal(calendar[0].events.find(e=>e.kind==='daily').day_id,'d1');
 assert.equal(cell(person,day).latest,80);
 assert.equal(cell(person,day).cases,1);
 assert.equal(cell(person,day).reflection,true);
});

test('Activity history reads beyond the first page with no duplicate pages',async ()=>{
 const batches=[[{id:500}],[{id:501}],[]], cursors=[];
 const builder={select(){return this},eq(){return this},gt(_,id){cursors.push(id);return this},order(){return this},
  async limit(){return {data:batches.shift()}}};
 const result=await loadActivity({from:()=>builder,rpc:async()=>({data:[]})},'cohort');
 assert.deepEqual(cursors,[0,500,501]);
 assert.deepEqual(result.saved.map(r=>r.id),[500,501]);
});
