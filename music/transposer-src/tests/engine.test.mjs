import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeWav,fileName,durationLabel,waveform} from '../src/engine.js';
test('WAV preserves stereo and duration; no clipping',async()=>{
  const mock={numberOfChannels:2,sampleRate:44100,length:3,getChannelData:i=>new Float32Array(i?[0,.5,-.5]:[1,0,-1])};
  const wav=await makeWav(mock).arrayBuffer(),v=new DataView(wav);
  assert.equal(wav.byteLength,56);assert.equal(v.getUint16(22,true),2);
  assert.equal(v.getUint32(24,true),44100);assert.equal(v.getInt16(44,true),32767);
  assert.equal(v.getInt16(46,true),0);assert.equal(v.getInt16(52,true),-32768);
});
test('file metadata utilities',()=>{
  assert.equal(durationLabel(125),'2:05');assert.equal(fileName('song.mp3',-3,100,'wav'),'song_-3st_100pct.wav');
  assert.deepEqual(waveform({numberOfChannels:1,length:4,getChannelData:()=>[0,1,.5,0]},2),[1,.5]);
});
