// Test the Worker against real SQLite SQL via a minimal D1 interface adapter.
// Cloudflare production binding and network configuration are not exercised.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../worker/index.js';
import { challengeSpec } from '../js/timing.js';
function fixture(){
  const sql=new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../worker/migrations/0001_initial.sql',import.meta.url),'utf8'));
  const env={TICKET_SECRET:'test-only-secret-with-at-least-32-characters',DB:{prepare(query){const st=sql.prepare(query);return {bind(...args){return {first:async()=>st.get(...args)??null,all:async()=>({results:st.all(...args)}),run:async()=>st.run(...args)};}};}},ALLOWED_ORIGINS:'https://caseykeown.com'};
  const player=crypto.randomUUID();
  const request=(path,body,origin='https://caseykeown.com')=>worker.fetch(new Request('https://test.invalid'+path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.5'},body:body?JSON.stringify(body):undefined}),env);
  return {sql,request,player};
}
test('Worker validates, recomputes, ranks, rejects replay and enforces CORS', async()=>{
  const {request,player,sql}=fixture();
  const spec=challengeSpec('beginner',120);
  const now=Date.now;let clock=now();
  Date.now=()=>clock;
  try {
    const denied=await request('/ticket',{mode:'beginner',bpm:120,player},'https://other.invalid');assert.equal(denied.status,403);
    assert.equal((await request('/ticket',{mode:'custom',bpm:120,player})).status,400);
    const ticketResult=await request('/ticket',{mode:'beginner',bpm:120,player});assert.equal(ticketResult.status,200);
    const {ticket}=await ticketResult.json();
    const taps=Array.from({length:spec.beats},(_,i)=>i*spec.interval+(i%3-1)*12);
    const body={ticket,player,name:'Casey',taps,score:1}; // client-supplied score is ignored
    assert.equal((await request('/score',body)).status,400);
    clock+=spec.countIn*spec.interval+spec.finish+1000;
    assert.equal((await request('/score',{...body,ticket:ticket.slice(0,-8)+'invalidxx'})).status,400);
    const post=await request('/score',body);assert.equal(post.status,201);const result=await post.json();assert.ok(result.score>85);assert.equal(result.rank,1);
    assert.equal((await request('/score',body)).status,409);
    const board=await (await request('/board?mode=beginner&bpm=120&period=all&player='+player)).json();
    assert.equal(board.rows.length,1);assert.equal(board.rows[0].name,'Casey');assert.equal(board.personal.rank,1);
    const perfect=(await (await request('/ticket',{mode:'beginner',bpm:120,player})).json()).ticket;
    clock+=spec.countIn*spec.interval+spec.finish+1000;
    assert.equal((await request('/score',{...body,ticket:perfect,taps:Array.from({length:spec.beats},(_,i)=>i*spec.interval)})).status,422);
    assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM attempts').get().count,1);
  } finally {Date.now=now;sql.close();}
});
test('rate limit rejects repeated ticket issuance',async()=>{
  const {request,player,sql}=fixture();
  try{for(let i=0;i<12;i++)assert.equal((await request('/ticket',{mode:'expert',bpm:120,player})).status,200);
    assert.equal((await request('/ticket',{mode:'expert',bpm:120,player})).status,429);
  }finally{sql.close();}
});
