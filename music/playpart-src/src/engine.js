// <!-- Code by Twin Lakes Web Co. -->
export const STEMS=['drums','bass','guitar','vocals','piano','other'];
export const RATE=44100;
export const DEFAULT_MIX=()=>Object.fromEntries(STEMS.map(id=>[id,{volume:1,muted:false,solo:false}]));
const NOTES=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const NOTE_INDEX={C:0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,F:5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11};
export const elapsed=s=>{s=Math.max(0,Math.floor(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
export const signed=n=>n>0?'+'+n:String(n);
export function transposeKey(key,steps){
  if(!key)return '—';
  const m=/^([A-G][#b♯♭]?)(m)?$/.exec(key.replace('♯','#').replace('♭','b'));
  return m&&NOTE_INDEX[m[1]]!==undefined?NOTES[(NOTE_INDEX[m[1]]+steps+12)%12]+(m[2]||''):key;
}
export function gains(mix,master=1){
  const solo=STEMS.some(id=>mix[id].solo);
  return Object.fromEntries(STEMS.map(id=>[id,mix[id].muted||(solo&&!mix[id].solo)?0:mix[id].volume*master]));
}
export function wavePeaks(buffer,count=90){
  if(!buffer)return Array(count).fill(0);
  const channel=buffer.getChannelData(0);
  return Array.from({length:count},(_,i)=>{
    let peak=0;const s=Math.floor(i*channel.length/count),e=Math.floor((i+1)*channel.length/count);
    for(let j=s;j<e;j+=Math.max(1,Math.floor((e-s)/180)))peak=Math.max(peak,Math.abs(channel[j]));
    return Math.min(1,peak);
  });
}
const factoryURL=()=>new URL('vendor/signalsmith-stretch.mjs',document.baseURI).href;
let enginePromise;
async function stretch(ctx){
  if(!ctx.audioWorklet)throw Error('This browser needs Web Audio AudioWorklet and HTTPS (or localhost).');
  enginePromise??=import(/* @vite-ignore */ factoryURL()).then(m=>m.default).catch(e=>{enginePromise=null;throw e});
  const factory=await enginePromise;
  return timeout(factory(ctx,{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]}),15000);
}
function timeout(p,ms=15000){
  let timer;
  return Promise.race([p,new Promise((_,reject)=>timer=setTimeout(()=>reject(new Error('Audio processor did not start. Try the local app or a current browser.')),ms))]).finally(()=>clearTimeout(timer));
}
export async function decodeStem(blob,ctx){
  const b=await ctx.decodeAudioData(await blob.arrayBuffer());
  if(!b.length)throw Error('Received an empty stem.');
  return b;
}
export function makeDemo(){
  const seconds=8, length=RATE*seconds, result={};
  // Short original synthesized exercise, not a separated commercial recording.
  const chordSets=[[130.81,164.81,196],[110,130.81,164.81],[87.31,130.81,174.61],[98,146.83,196]];
  for(const stem of STEMS){
    const b=new AudioBuffer({length,sampleRate:RATE,numberOfChannels:2});
    for(let i=0;i<length;i++){
      const t=i/RATE, beat=t%.5, bar=t%2, chord=chordSets[Math.floor(t/2)], phase=2*Math.PI;
      let x=0;
      if(stem==='drums'){
        const kick=Math.exp(-beat*23)*Math.sin(phase*(48*beat+5*(1-Math.exp(-beat*20))));
        const hat=(Math.sin(phase*7421*t)*Math.sin(phase*5581*t))*Math.exp(-(t%.25)*75);
        const snare=Math.floor(t/.5)%2?hat*Math.exp(-beat*11):0;
        x=.28*kick+.08*hat+.12*snare;
      }else if(stem==='bass') x=.19*Math.sin(phase*(chord[0]/2)*t)*Math.exp(-beat*2.8);
      else if(stem==='guitar')x=.07*(Math.sin(phase*chord[0]*2*t)+.5*Math.sin(phase*chord[1]*2*t))*Math.exp(-(t%.25)*12);
      else if(stem==='piano')x=.065*chord.reduce((sum,f)=>sum+Math.sin(phase*f*2*t),0)*Math.exp(-bar*2.1);
      else if(stem==='vocals')x=.09*Math.sin(phase*chord[Math.floor(bar/.5)%3]*2*t+.13*Math.sin(phase*5*t))*Math.sin(Math.PI*beat/.5);
      else x=.055*Math.sin(phase*chord[2]*t)*Math.sin(Math.PI*bar/2);
      b.getChannelData(0)[i]=x;b.getChannelData(1)[i]=stem==='guitar'?x*.82:x;
    }
    result[stem]=b;
  }
  return {buffers:result,duration:seconds,name:'Practice demo',bpm:120,key:'C',demo:true};
}
export function mixGroup(buffers,mix,master,ids){
  const weights=gains(mix,master);
  const length=Math.max(...STEMS.map(id=>buffers[id].length));
  const b=new AudioBuffer({length,sampleRate:RATE,numberOfChannels:2});
  for(const id of ids){
    const src=buffers[id],gain=weights[id];if(!gain)continue;
    for(let c=0;c<2;c++){
      const out=b.getChannelData(c),data=src.getChannelData(Math.min(c,src.numberOfChannels-1));
      for(let i=0;i<data.length;i++)out[i]+=data[i]*gain;
    }
  }
  return b;
}
async function transform(buffer,pitch,speed){
  if(pitch===0&&speed===1)return buffer;
  const frames=Math.max(1,Math.round(buffer.length/speed));
  const ctx=new OfflineAudioContext(2,frames,RATE);
  const node=await stretch(ctx);
  node.connect(ctx.destination);
  const data=[buffer.getChannelData(0).slice(),buffer.getChannelData(1).slice()];
  try{
    await timeout(node.addBuffers(data,data.map(a=>a.buffer)));
    await timeout(node.schedule({active:true,input:0,output:0,rate:speed,semitones:pitch}));
    return await ctx.startRendering();
  }finally{node.disconnect();node.port.close()}
}
export async function renderMix(buffers,mix,master,pitch,speed,onProgress=()=>{}){
  // Keep drums in their original pitch; transpose the melodic bus only.
  onProgress('Mixing instruments…');
  let melody=mixGroup(buffers,mix,master,STEMS.filter(id=>id!=='drums'));
  let drums=mixGroup(buffers,mix,master,['drums']);
  onProgress('Processing melodic tracks…');melody=await transform(melody,pitch,speed);
  onProgress('Processing drums…');drums=await transform(drums,0,speed);
  const out=new AudioBuffer({numberOfChannels:2,length:melody.length,sampleRate:RATE});
  for(let c=0;c<2;c++){
    const dst=out.getChannelData(c),a=melody.getChannelData(c),d=drums.getChannelData(c);
    for(let i=0;i<dst.length;i++)dst[i]=a[i]+(d[i]||0);
  }
  return out;
}
export function wavBlob(buffer){
  const {length,sampleRate,numberOfChannels}=buffer;
  const size=length*numberOfChannels*2,raw=new ArrayBuffer(44+size),view=new DataView(raw);
  const str=(p,s)=>{for(let i=0;i<s.length;i++)view.setUint8(p+i,s.charCodeAt(i))};
  str(0,'RIFF');view.setUint32(4,36+size,true);str(8,'WAVE');str(12,'fmt ');view.setUint32(16,16,true);
  view.setUint16(20,1,true);view.setUint16(22,numberOfChannels,true);view.setUint32(24,sampleRate,true);
  view.setUint32(28,sampleRate*numberOfChannels*2,true);view.setUint16(32,numberOfChannels*2,true);
  view.setUint16(34,16,true);str(36,'data');view.setUint32(40,size,true);
  const channels=Array.from({length:numberOfChannels},(_,i)=>buffer.getChannelData(i));let peak=1;
  for(const data of channels)for(const s of data)peak=Math.max(peak,Math.abs(s));
  let at=44;for(let i=0;i<length;i++)for(const data of channels){
    const s=Math.max(-1,Math.min(1,data[i]/peak));view.setInt16(at,Math.round(s*(s<0?32768:32767)),true);at+=2;
  }
  return new Blob([raw],{type:'audio/wav'});
}
export async function startPlayback({ctx,buffers,mix,master,pitch,speed,position,loop,onTick,onEnded}){
  await ctx.resume();
  const sources=[],nodes=[],gainNodes={};
  const duration=Math.min(...STEMS.map(id=>buffers[id].duration));
  const useLoop=loop.enabled&&loop.b>loop.a+.1;
  if(useLoop&&(position<loop.a||position>=loop.b))position=loop.a;
  if(position>=duration-.01)position=useLoop?loop.a:0;
  const masterNode=ctx.createGain();masterNode.gain.value=master;masterNode.connect(ctx.destination);
  const busDrum=ctx.createGain(),busMelody=ctx.createGain();
  let latency=0;
  try{
    if(pitch!==0||speed!==1){
      // Rate change on source + an inverse pitch correction on each bus.
      // Drums receive correction only; melodic tracks also get transposition.
      const a=await stretch(ctx),b=await stretch(ctx);nodes.push(a,b);
      const correction=-12*Math.log2(speed);
      await timeout(a.schedule({active:true,semitones:correction}));
      await timeout(b.schedule({active:true,semitones:pitch+correction}));
      latency=Math.max(await timeout(a.latency()),await timeout(b.latency()));
      busDrum.connect(a);a.connect(masterNode);busMelody.connect(b);b.connect(masterNode);
    }else{busDrum.connect(masterNode);busMelody.connect(masterNode)}
    const volumes=gains(mix);
    for(const id of STEMS){
      const source=ctx.createBufferSource(),gain=ctx.createGain();
      source.buffer=buffers[id];source.playbackRate.value=speed;source.loop=useLoop;
      source.loopStart=loop.a;source.loopEnd=loop.b;
      gain.gain.value=volumes[id];source.connect(gain);gain.connect(id==='drums'?busDrum:busMelody);
      sources.push(source);gainNodes[id]=gain;
    }
    const start=ctx.currentTime+.08;
    for(const source of sources)source.start(start,Math.min(position,source.buffer.duration-.001));
    let stopped=false;
    const getPosition=()=>{
      let p=position+Math.max(0,ctx.currentTime-start-latency)*speed;
      if(useLoop&&p>=loop.b)p=loop.a+(p-loop.a)%(loop.b-loop.a);
      return Math.min(p,duration);
    };
    const dispose=()=>{
      if(stopped)return;stopped=true;clearInterval(timer);
      for(const s of sources){try{s.stop()}catch{}s.disconnect()}
      for(const n of nodes){n.disconnect();n.port.close()}
      void ctx.close().catch(()=>{});
    };
    const timer=setInterval(()=>{
      const p=getPosition();onTick(p);
      if(!useLoop&&p>=duration){dispose();onEnded()}
    },60);
    return {stop:dispose,position:getPosition,setMix:(next,volume)=>{
      const v=gains(next);
      masterNode.gain.setTargetAtTime(volume,ctx.currentTime,.012);
      for(const id of STEMS)gainNodes[id].gain.setTargetAtTime(v[id],ctx.currentTime,.012);
    }};
  }catch(e){for(const n of nodes){n.disconnect();n.port.close()}void ctx.close().catch(()=>{});throw e}
}
