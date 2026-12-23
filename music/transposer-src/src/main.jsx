import React,{useState,useRef,useEffect,useMemo} from 'react';
import {createRoot} from 'react-dom/client';
import {decodeFile,renderAudio,makeWav,makeMp3,waveform,durationLabel,fileName,settingsEqual,playBuffer} from './engine';
import './style.css';
const defaults={pitch:0,tempo:100,formants:true};
const notes=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
const signed=n=>n>0?'+'+n:String(n);
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const settingsLabel=s=>s.pitch===0?'Original key':signed(s.pitch)+' semitones';
function Icon({name,...props}){
  const paths={upload:<><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/></>,music:<><path d="M9 18V5l12-2v13M9 18a3 3 0 1 1-3-3h3zm12-2a3 3 0 1 1-3-3h3z"/></>,play:<path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none"/>,pause:<><path d="M9 5v14M15 5v14" strokeWidth="3"/></>,download:<><path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/></>,reset:<><path d="M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7"/></>,lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,back:<path d="m12 5-7 7 7 7M5 12h14"/>};
  return <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" {...props}>{paths[name]}</svg>;
}
function Wave({values,progress}){
  return <div className="wave" aria-hidden="true">{values.map((v,i)=><i key={i} style={{height:Math.max(3,Math.min(100,v*100))+'%',background: i/values.length<=progress?'var(--orange)':'var(--wave)'}}/>)}</div>;
}
function App(){
  const picker=useRef(null),stopRef=useRef(null),generation=useRef(0),cache=useRef(null),positionRef=useRef(0);
  const [track,setTrack]=useState(null),[settings,setSettings]=useState(defaults),[busy,setBusy]=useState(''),[error,setError]=useState(''),[drag,setDrag]=useState(false);
  const [format,setFormat]=useState('wav'),[key,setKey]=useState(''),[mode,setMode]=useState('adjusted'),[playing,setPlaying]=useState(false),[position,setPosition]=useState(0),[progress,setProgress]=useState(null);
  const duration=track?(mode==='original'?track.buffer.duration:track.buffer.duration/(settings.tempo/100)):0;
  const values=useMemo(()=>track?waveform(track.buffer,180):Array.from({length:180},()=>0),[track]);
  function updatePosition(t){positionRef.current=t;setPosition(t)}
  function stop(){stopRef.current?.();stopRef.current=null;setPlaying(false)}
  useEffect(()=>()=>stopRef.current?.(),[]);
  function change(next){stop();setSettings(next);updatePosition(0);setError('')}
  function reset(){change({...defaults});setKey('')}
  async function load(file){
    if(!file||busy)return;
    ++generation.current;stop();cache.current=null;setTrack(null);setError('');setBusy('Opening audio…');updatePosition(0);
    try{
      if(file.size>80*1024*1024)throw new Error('Choose an audio file under 80 MB.');
      const buffer=await decodeFile(file);
      setTrack({name:file.name,buffer,size:file.size});setSettings({...defaults});setMode('adjusted');setKey('');
    }catch(e){setError(e instanceof DOMException?'Unable to read this audio file. Try MP3, WAV, M4A or another supported format.':e.message||'Unable to open audio.')}
    finally{setBusy('');if(picker.current)picker.current.value=''}
  }
  function remove(){++generation.current;stop();cache.current=null;setTrack(null);setError('');updatePosition(0)}
  async function getOutput(){
    if(cache.current?.track===track&&settingsEqual(cache.current.settings,settings))return cache.current.buffer;
    const buffer=await renderAudio(track.buffer,settings);cache.current={track,settings:{...settings},buffer};return buffer;
  }
  async function play(from=positionRef.current){
    if(!track||busy)return;
    if(playing){stop();return}
    const id=++generation.current;setError('');
    let ctx;
    try{
      ctx=new (window.AudioContext||window.webkitAudioContext)({sampleRate:track.buffer.sampleRate});
      await ctx.resume();
      let buffer=track.buffer;
      if(mode==='adjusted'){
        setBusy('Preparing preview…');buffer=await getOutput();
      }
      if(id!==generation.current){await ctx.close();return;}
      if(from>=buffer.duration)from=0;
      updatePosition(from);
      stopRef.current=await playBuffer(buffer,from,()=>{setPlaying(false);stopRef.current=null;updatePosition(0)},updatePosition,ctx);
      setPlaying(true);
    }catch(e){if(ctx&&ctx.state!=='closed')await ctx.close().catch(()=>{});setError(e.message||'Could not play audio.');stop()}
    finally{setBusy('')}
  }
  function seek(t){stop();updatePosition(t)}
  async function download(){
    if(!track||busy)return;stop();setBusy('Processing audio…');setError('');setProgress(null);
    try{
      const buffer=await getOutput();let blob;
      setBusy('Encoding '+format.toUpperCase()+'…');
      if(format==='mp3')blob=await makeMp3(buffer,p=>setProgress(Math.round(p*100)));
      else blob=makeWav(buffer);
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=fileName(track.name,settings.pitch,settings.tempo,format);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch(e){setError(e.message||'Could not export audio.')}
    finally{setProgress(null);setBusy('')}
  }
  const locked=!track||!!busy;
  return <>
    <header className="top"><a className="back" href="https://caseykeown.com/music/"><Icon name="back"/> Music</a><a className="wordmark" href="https://caseykeown.com/"><img src={import.meta.env.BASE_URL + 'caseykeown-signature-header.webp'} alt="Casey Keown" width={2048} height={758}/></a></header>
    <main className="shell">
      <section className="intro"><h1>Audio<br className="mobile-break"/> transposer<span>.</span></h1><p>Change the key of any song without changing its tempo.</p></section>
      <div className="studio">
        <section className="file-panel" aria-label="Audio file">
          <input ref={picker} className="visually-hidden" type="file" accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.aiff,.aac" onChange={e=>load(e.target.files[0])} tabIndex={-1} />
          {!track?<button className={'dropzone '+(drag?'dragging':'')} disabled={!!busy} onClick={()=>picker.current.click()} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);load(e.dataTransfer.files[0])}}>
              <div className="upload-icon"><Icon name="upload" width="26" height="26"/></div><strong>{busy||'Choose an audio file'}</strong><span>or drag and drop here</span><small>MP3, WAV, M4A, FLAC · up to 80 MB / 15 min</small>
            </button>:<div className="file-info"><div className="track-icon"><Icon name="music" width="24" height="24"/></div><div className="file-text"><strong>{track.name}</strong><span>{durationLabel(track.buffer.duration)} · {track.buffer.numberOfChannels===2?'Stereo':'Mono'} · {(track.size/1048576).toFixed(1)} MB</span></div><button className="link-button" disabled={!!busy} onClick={()=>picker.current.click()}>Replace</button><button className="close-button" aria-label="Remove audio file" disabled={!!busy} onClick={remove}>×</button></div>}
          <div className="transport">
            <div className="wave-wrap"><Wave values={values} progress={duration?position/duration:0}/><input className="seek" aria-label="Playback position" type="range" min="0" max={duration||1} step=".01" value={Math.min(position,duration)} disabled={locked} onChange={e=>seek(+e.target.value)} /></div>
            <div className="transport-bottom"><button className="play" disabled={locked} aria-label={playing?'Pause':'Play preview'} onClick={()=>play()}><Icon name={playing?'pause':'play'} width="23" height="23"/></button><div className="time"><strong>{durationLabel(position)}</strong><span> / {durationLabel(duration)}</span></div><div className="switch" aria-label="Preview version">{[['original','Original'],['adjusted','Adjusted']].map(([v,l])=><button type="button" key={v} disabled={locked} aria-pressed={mode===v} onClick={()=>{stop();setMode(v);updatePosition(0)}}>{l}</button>)}</div></div>
          </div>
        </section>
        <div className="controls">
          <section className="control pitch">
            <div className="control-head"><h2>Pitch</h2><span>Semitones</span></div>
            <div className="pitch-readout"><button className="step" aria-label="Lower pitch one semitone" disabled={locked||settings.pitch<=-12} onClick={()=>change({...settings,pitch:clamp(settings.pitch-1,-12,12)})}>−</button><div className="value">{signed(settings.pitch)}<small> st</small></div><button className="step" aria-label="Raise pitch one semitone" disabled={locked||settings.pitch>=12} onClick={()=>change({...settings,pitch:clamp(settings.pitch+1,-12,12)})}>+</button></div>
            <input type="range" aria-label="Pitch in semitones" min="-12" max="12" step="1" value={settings.pitch} disabled={locked} onChange={e=>change({...settings,pitch:+e.target.value})}/>
            <div className="scale"><span>−12</span><span>0</span><span>+12</span></div>
            <div className="key-row"><label htmlFor="key">Original key <small>(optional)</small></label><select id="key" value={key} disabled={locked} onChange={e=>setKey(e.target.value)}><option value="">Select key</option>{notes.map((n,i)=><option key={n} value={i}>{n}</option>)}</select><span className="key-arrow">→</span><strong>{key===''?'—':notes[(Number(key)+settings.pitch+24)%12]}</strong></div>
          </section>
          <section className="control tempo">
            <div className="control-head"><h2>Tempo</h2><span>Playback speed</span></div>
            <div className="tempo-readout"><div className="value">{settings.tempo}<small>%</small></div><span>{settings.tempo===100?'Original speed':settings.tempo<100?'Slower':'Faster'}</span></div>
            <input type="range" aria-label="Tempo percent" min="50" max="150" step="5" value={settings.tempo} disabled={locked} onChange={e=>change({...settings,tempo:+e.target.value})}/>
            <div className="scale"><span>50%</span><span>100%</span><span>150%</span></div>
            <label className="formants"><input type="checkbox" checked={settings.formants} disabled={locked} onChange={e=>change({...settings,formants:e.target.checked})}/><span>Preserve vocal character <small>Reduce voice distortion when changing pitch</small></span></label>
          </section>
        </div>
        <section className="export-panel"><div className="export-info"><h2>Export audio</h2><p>{track?settingsLabel(settings)+' · '+settings.tempo+'% tempo · '+durationLabel(track.buffer.duration/(settings.tempo/100)):'Choose a file to get started.'}</p></div><button className="reset" disabled={locked} onClick={reset}><Icon name="reset"/> Reset</button><select aria-label="Export format" value={format} disabled={!!busy} onChange={e=>setFormat(e.target.value)}><option value="wav">WAV · 16-bit</option><option value="mp3">MP3 · 192 kbps</option></select><button className="download" disabled={locked} onClick={download}><Icon name="download"/> Download {format.toUpperCase()}</button></section>
        {error&&<p className="error" role="alert">{error}</p>}
        {busy&&<div className="status" role="status"><span className="spinner"/>{busy}{progress!==null?' '+progress+'%':''}</div>}
      </div>
      <p className="privacy"><Icon name="lock" width="16" height="16"/> Your audio stays on your device. Nothing is uploaded.</p>
    </main>
    <footer><span>© {new Date().getFullYear()} Casey Keown</span><details><summary>Open-source licenses</summary><div className="licenses">
      <p><a href="https://github.com/Signalsmith-Audio/signalsmith-stretch" target="_blank" rel="noreferrer">Signalsmith Stretch 1.3.2</a> · MIT · Copyright © 2022 Geraint Luff / Signalsmith Audio Ltd.</p>
      <p><a href="https://github.com/facebook/react" target="_blank" rel="noreferrer">React, React DOM &amp; Scheduler</a> · MIT · Copyright © Meta Platforms, Inc. and affiliates.</p>
      <p>Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:</p>
      <p>The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.</p>
      <p>THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.</p>
      <p>MP3 encoding: <a href="https://lame.sourceforge.io/" target="_blank" rel="noreferrer">LAME</a> via <a href="https://github.com/shijinyu/lamejs" target="_blank" rel="noreferrer">lamejs</a>, distributed under <a href="./licenses/LGPL-3.txt" target="_blank" rel="noreferrer">LGPL-3.0</a> (with <a href="./licenses/GPL-3.txt">GPL-3.0 terms</a>). The unmodified, replaceable encoder is <a href="./vendor/lamejs.mjs">available here</a>; <a href="https://www.npmjs.com/package/@breezystack/lamejs/v/1.2.7" target="_blank" rel="noreferrer">package information and source</a>. Fonts: <a href="./licenses/Archivo-OFL.txt" target="_blank" rel="noreferrer">Archivo</a> and <a href="./licenses/Inter-OFL.txt" target="_blank" rel="noreferrer">Inter</a> (SIL OFL 1.1).</p>
    </div></details></footer>
  </>
}
createRoot(document.getElementById('root')).render(<App/>);
