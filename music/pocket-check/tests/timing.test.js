import test from 'node:test';
import assert from 'node:assert/strict';
import { challengeSpec, analyzeTiming, PRESETS } from '../js/timing.js';
import { calculateScore } from '../js/scoring.js';
const spec=challengeSpec('beginner',120);
const beats=(s=spec)=>Array.from({length:s.beats},(_,i)=>i*s.interval);
const evaluate=taps=>{const a=analyzeTiming(spec,taps);return {...a,...calculateScore(a)};};
test('perfect rhythm produces 100 without drift',()=>{
  const a=evaluate(beats());assert.equal(a.score,100);assert.equal(a.hits,20);
  assert.equal(a.actualBpm,120);assert.equal(a.jitter,0);assert.equal(a.drift,0);
});
test('fixed positive/negative phase errors are not tempo drift',()=>{
  for(const offset of [-35,35]){
    const a=evaluate(beats().map(t=>t+offset));assert.equal(a.signedDeviation,offset);
    assert.equal(a.tendency,'Steady tempo');assert.equal(a.actualBpm,120);assert.ok(a.score<100);
    assert.equal(offset>0?a.late:a.early,spec.beats);
  }
});
test('faster and slower pulse identified independently of initial phase',()=>{
  const fast=evaluate(beats().map((_,i)=>i*490)),slow=evaluate(beats().map((_,i)=>i*510));
  assert.equal(fast.tendency,'Rushing');assert.equal(slow.tendency,'Dragging');
  assert.ok(fast.actualBpm>120&&slow.actualBpm<120);
});
test('irregular alternating errors cannot cancel out',()=>{
  const a=evaluate(beats().map((t,i)=>t+(i%2?60:-60)));
  assert.equal(a.averageDeviation,60);assert.equal(a.signedDeviation,0);
  assert.ok(a.consistency<100);assert.ok(a.score<70);
});
test('missing beat and duplicate counted independently even with same total taps',()=>{
  const taps=beats().filter((_,i)=>i!==7);taps.push(1010);taps.sort((a,b)=>a-b);
  const a=evaluate(taps);assert.equal(a.extra,1);assert.equal(a.missed,1);assert.equal(a.rows[7].tap,null);
  assert.ok(a.score<100);
});
test('out-of-window taps cannot be scored',()=>{
  const a=evaluate([spec.min-1,spec.max]);assert.equal(a.hits,0);assert.equal(a.extra,2);
  assert.equal(a.score,0);assert.equal(a.missed,spec.beats);assert.equal(a.averageDeviation,null);
});
test('no taps gives zero, not perfect consistency',()=>{
  const a=evaluate([]);assert.equal(a.score,0);assert.equal(a.consistency,0);assert.equal(a.actualBpm,null);
});
test('all preset boundaries and custom validation',()=>{
  for(const mode of Object.keys(PRESETS))for(const bpm of [40,100,240]){
    const s=challengeSpec(mode,bpm);assert.ok(s.finish>=s.seconds*1000);
    assert.ok(s.max>beats(s).at(-1));assert.equal(calculateScore(analyzeTiming(s,beats(s))).score,100);
  }
  assert.equal(challengeSpec('custom',100,{countIn:8,seconds:5}).beats,9);
  assert.throws(()=>challengeSpec('beginner',241));
  assert.throws(()=>challengeSpec('custom',100,{countIn:0,seconds:100}));
  assert.throws(()=>challengeSpec('toString',100));
});
