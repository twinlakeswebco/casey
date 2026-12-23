import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_MIX,gains,transposeKey,wavBlob,STEMS,elapsed} from '../src/engine.js';
test('all six channels, independent mute and solo, master gain',()=>{
 const mix=DEFAULT_MIX();assert.equal(Object.keys(mix).length,6);mix.drums.muted=true;mix.bass.volume=.2;
 assert.equal(gains(mix,.5).drums,0);assert.equal(gains(mix,.5).bass,.1);
 mix.piano.solo=true;assert.equal(gains(mix).bass,0);assert.equal(gains(mix).piano,1);mix.piano.muted=true;assert.equal(gains(mix).piano,0);
});
test('key transposition wraps and retains minor mode',()=>{
 assert.equal(transposeKey('Gm',6),'C♯m');assert.equal(transposeKey('C',-1),'B');assert.equal(transposeKey('Bb',2),'C');assert.equal(transposeKey(null,3),'—');assert.equal(elapsed(65),'1:05');
});
test('WAV encoding stereo preserves size and does not clip',async()=>{
 const b={length:2,sampleRate:44100,numberOfChannels:2,getChannelData:i=>new Float32Array(i?[1,-1]:[2,-2])};
 const x=new DataView(await wavBlob(b).arrayBuffer());assert.equal(x.getUint16(22,true),2);assert.equal(x.getUint32(40,true),8);
 assert.equal(x.getInt16(44,true),32767);assert.equal(x.getInt16(48,true),-32768);assert.equal(x.getInt16(46,true),16384);
});
