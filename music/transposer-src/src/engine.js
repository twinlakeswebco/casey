// <!-- Code by Twin Lakes Web Co. -->
const moduleURL = (name) => new URL('vendor/'+name, document.baseURI).href;
const deadline = (promise,ms=15000) => {
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('The audio engine took too long to start. Try a current browser over HTTPS.')),ms)})]).finally(()=>clearTimeout(timer));
};
let stretchPromise;
async function createStretch(ctx, channels) {
  if (!ctx.audioWorklet) throw new Error('Audio processing needs a current browser and a secure HTTPS connection.');
  stretchPromise ??= import(/* @vite-ignore */ moduleURL('signalsmith-stretch.mjs')).then(m=>m.default).catch(err=>{stretchPromise=null;throw err});
  const factory = await stretchPromise;
  return deadline(factory(ctx,{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[channels]}));
}
const channelCopies = buffer => Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i).slice());
export async function decodeFile(file) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if(!AudioCtx) throw new Error('This browser does not support Web Audio.');
  // Use a fixed, broadly supported sample rate for playback and MP3 output.
  const ctx = new AudioCtx({sampleRate:44100});
  try {
    const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    if (buffer.numberOfChannels>2) throw new Error('Please choose a mono or stereo audio file.');
    if (buffer.duration>900) throw new Error('For reliable browser memory use, choose a file shorter than 15 minutes.');
    if (!buffer.length || !Number.isFinite(buffer.duration)) throw new Error('The audio file is empty.');
    return buffer;
  } finally {await ctx.close().catch(()=>{})}
}
export const settingsEqual = (a,b)=>a&&b&&a.pitch===b.pitch&&a.tempo===b.tempo&&a.formants===b.formants;
export async function renderAudio(buffer,{pitch,tempo,formants}) {
  if(pitch===0 && tempo===100) return buffer;
  const rate=tempo/100;
  const frames=Math.max(1,Math.round(buffer.length/rate));
  const ctx=new OfflineAudioContext(buffer.numberOfChannels,frames,buffer.sampleRate);
  const node=await createStretch(ctx,buffer.numberOfChannels);
  node.connect(ctx.destination);
  const copies=channelCopies(buffer);
  await deadline(node.addBuffers(copies,copies.map(a=>a.buffer)));
  await deadline(node.schedule({active:true,input:0,output:0,rate,semitones:pitch,formantCompensation:formants}));
  try {return await ctx.startRendering()} finally {node.disconnect();node.port.close()}
}
export function makeWav(buffer) {
  const {length,numberOfChannels:channels,sampleRate}=buffer;
  const raw=new ArrayBuffer(44+length*channels*2),v=new DataView(raw);
  const str=(i,s)=>{for(let c=0;c<s.length;c++)v.setUint8(i+c,s.charCodeAt(c))};
  str(0,'RIFF');v.setUint32(4,raw.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);
  v.setUint32(24,sampleRate,true);v.setUint32(28,sampleRate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);
  str(36,'data');v.setUint32(40,length*channels*2,true);
  const data=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
  const scale=peakScale(data);
  let offset=44;
  for(let i=0;i<length;i++)for(let c=0;c<channels;c++){v.setInt16(offset,pcm(data[c][i]*scale),true);offset+=2}
  return new Blob([raw],{type:'audio/wav'});
}
const pcm = x => Math.round(Math.max(-1,Math.min(1,x))*(x<0?32768:32767));
function peakScale(data){let peak=1;for(const channel of data)for(const s of channel)peak=Math.max(peak,Math.abs(s));return 1/peak;}
export async function makeMp3(buffer,onProgress=()=>{}) {
  // The encoder remains a separately loaded, replaceable unmodified module.
  const {Mp3Encoder}=await import(/* @vite-ignore */ moduleURL('lamejs.mjs'));
  const channels=buffer.numberOfChannels;
  const encoder=new Mp3Encoder(channels,buffer.sampleRate,192);
  const data=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
  const scale=peakScale(data),parts=[],block=1152;
  for(let start=0;start<buffer.length;start+=block){
    const arrays=data.map(c=>Int16Array.from(c.subarray(start,start+block),v=>pcm(v*scale)));
    const bytes=encoder.encodeBuffer(arrays[0],...(channels===2?[arrays[1]]:[]));
    if(bytes.length)parts.push(new Uint8Array(bytes));
    if(start%(block*80)===0){onProgress(start/buffer.length);await new Promise(r=>setTimeout(r,0))}
  }
  const end=encoder.flush();if(end.length)parts.push(new Uint8Array(end));
  return new Blob(parts,{type:'audio/mpeg'});
}
export function waveform(buffer,count=180){
  const data=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  return Array.from({length:count},(_,i)=>{
    const start=Math.floor(i*buffer.length/count),end=Math.floor((i+1)*buffer.length/count);
    let peak=0;
    for(const ch of data)for(let p=start;p<end;p+=Math.max(1,Math.floor((end-start)/300)))peak=Math.max(peak,Math.abs(ch[p]));
    return peak;
  });
}
export function durationLabel(seconds){
  const s=Math.max(0,Math.floor(seconds||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}
export function fileName(name,pitch,tempo,format){
  return name.replace(/\.[^.]+$/,'')+'_'+(pitch>=0?'+':'')+pitch+'st_'+tempo+'pct.'+format;
}

// User-gesture driven playback from the original/processed buffer; used by preview.
export async function playBuffer(buffer,offset,onEnded,onTime,ctx=new AudioContext({sampleRate:buffer.sampleRate})){
  await ctx.resume();
  const source=ctx.createBufferSource();source.buffer=buffer;
  source.connect(ctx.destination);
  let stopped=false;
  const start=ctx.currentTime;
  const timer=setInterval(()=>onTime(Math.min(buffer.duration,offset+ctx.currentTime-start)),80);
  const release=()=>{clearInterval(timer);source.disconnect();void ctx.close().catch(()=>{})};
  source.onended=()=>{if(!stopped){release();onEnded()}};
  source.start(0,Math.min(offset,Math.max(0,buffer.duration-.001)));
  return ()=>{if(stopped)return;stopped=true;source.onended=null;try{source.stop()}catch{}release()};
}
