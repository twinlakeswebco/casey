import React,{useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {STEMS,RATE,DEFAULT_MIX,elapsed,signed,transposeKey,gains,wavePeaks,decodeStem,makeDemo,renderMix,wavBlob,startPlayback} from './engine';
import {LOCAL,cleanServer,request} from './api';
import './style.css';

const labels={drums:'Drums',bass:'Bass',guitar:'Guitar',vocals:'Vocals',piano:'Piano',other:'Other'};
const colors={drums:'#d6602a',bass:'#64745a',guitar:'#b77742',vocals:'#a9441c',piano:'#526963',other:'#82766a'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function Icon({name,size=20}){
 const paths={back:<path d="m12 5-7 7 7 7M5 12h14"/>,upload:<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>,play:<path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none"/>,pause:<path d="M9 5v14M15 5v14" strokeWidth="3"/>,download:<path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/>,link:<><path d="M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/></>,loop:<><path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/></>,reset:<path d="M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7"/>,music:<path d="M9 18V5l12-2v13M9 18a3 3 0 1 1-3-3h3zm12-2a3 3 0 1 1-3-3h3z"/>};
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}
function Wave({values,color,progress=null,dim=false}){
 return <div className={'wave'+(dim?' dim':'')} aria-hidden="true">{values.map((v,i)=><i key={i} style={{height:Math.max(3,Math.sqrt(v)*97)+'%',background:progress===null||i/values.length<=progress?color:'#c8c3ba'}}/>)}</div>;
}
function App(){
 const input=useRef(null),player=useRef(null),posRef=useRef(0),activeJob=useRef(null),generation=useRef(0), mounted=useRef(true);
 const [serverText,setServerText]=useState(LOCAL?location.origin:'http://localhost:8766'),[token,setToken]=useState(''),[connection,setConnection]=useState(null),[configOpen,setConfigOpen]=useState(!LOCAL);
 const [track,setTrack]=useState(null),[mix,setMix]=useState(DEFAULT_MIX),[master,setMaster]=useState(.85),[pitch,setPitch]=useState(0),[speed,setSpeed]=useState(1),[loop,setLoop]=useState({enabled:false,a:0,b:0});
 const [position,setPosition]=useState(0),[playing,setPlaying]=useState(false),[busy,setBusy]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[drag,setDrag]=useState(false);
 const duration=track?.duration||0, effective=gains(mix);
 const waveforms=useMemo(()=>Object.fromEntries(STEMS.map(id=>[id,wavePeaks(track?.buffers[id])])),[track]);
 const overview=useMemo(()=>Array.from({length:90},(_,i)=>Math.max(...STEMS.map(id=>waveforms[id][i]))),[waveforms]);
 function at(t){posRef.current=t;setPosition(t)}
 function stop(remember=true){if(player.current){if(remember)at(player.current.position());player.current.stop();player.current=null;}setPlaying(false)}
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;player.current?.stop()}},[]);
 useEffect(()=>{player.current?.setMix(mix,master)},[mix,master]);
 useEffect(()=>{if(LOCAL)connect(true)},[]);
 async function connect(quiet=false){
   if(busy||track)return;
   setBusy('Connecting…');setError('');setMessage('');
   try{const server=cleanServer(serverText);const response=await request(server,token,'/api/health',{signal:AbortSignal.timeout(8000)});const data=await response.json();
     if(data.status!=='ok'||!data.engine?.includes('htdemucs_6s'))throw Error('This is not the Stem Studio PlayPart service. Install the companion server from the repository.');
     setConnection({server,token});setConfigOpen(false);setMessage('Server connected. Choose a song to separate.');
   }catch(e){setConnection(null);setConfigOpen(true);if(!quiet)setError(e.message)}finally{setBusy('')}
 }
 function loadTrack(next){
   stop(false);setMix(DEFAULT_MIX());setMaster(.85);setPitch(0);setSpeed(1);at(0);setLoop({enabled:false,a:0,b:next.duration});setTrack(next);setError('');setMessage(next.demo?'Original practice demo loaded.':'Six stems ready to mix.');
 }
 async function demo(){
   if(busy||track)return;setBusy('Creating demo…');setError('');await sleep(10);
   try{loadTrack(makeDemo())}catch(e){setError(e.message)}finally{setBusy('')}
 }
 async function upload(file){
   if(!file||!connection||busy||track)return;
   const conn=connection;setError('');setMessage('');
   if(file.size>80*1024*1024||file.size===0){setError('Choose a non-empty audio file under 80 MB.');return}
   const id=++generation.current;let ctx;
   setBusy('Sending audio to your server…');
   try{
     const form=new FormData();form.append('file',file);
     let job=await (await request(conn.server,conn.token,'/api/tracks',{method:'POST',body:form,signal:AbortSignal.timeout(180000)})).json();
     activeJob.current={id:job.id,conn};setBusy('Queued for separation…');
     while(!['done','error'].includes(job.status)){
       await sleep(1600);if(id!==generation.current)return;
       job=await (await request(conn.server,conn.token,'/api/tracks/'+job.id,{signal:AbortSignal.timeout(15000)})).json();
       setBusy(job.status==='queued'?'Waiting for separation…':'Separating six stems · this may take several minutes…');
     }
     if(job.status==='error')throw Error(job.error||'Separation failed.');
     if(!STEMS.every(s=>job.stems?.includes(s)))throw Error('Server did not return all six stems.');
     ctx=new (window.AudioContext||window.webkitAudioContext)({sampleRate:RATE});
     const buffers={};
     for(let i=0;i<STEMS.length;i++){
       const stem=STEMS[i];setBusy('Loading '+labels[stem].toLowerCase()+' ('+(i+1)+'/6)…');
       const res=await request(conn.server,conn.token,'/api/tracks/'+job.id+'/stems/'+stem,{signal:AbortSignal.timeout(180000)});
       buffers[stem]=await decodeStem(await res.blob(),ctx);
     }
     if(!mounted.current||id!==generation.current)return;
     loadTrack({name:job.name,duration:Math.min(...STEMS.map(s=>buffers[s].duration)),buffers,bpm:job.bpm,key:job.key,id:job.id,conn});
   }catch(e){setError(e.message||'Unable to import song.')}finally{if(ctx)await ctx.close().catch(()=>{});setBusy('');if(input.current)input.current.value=''}
 }
 async function remove(){
   if(busy)return;stop();setError('');setMessage('');
   const item=activeJob.current;
   if(item){
     setBusy('Removing song from your server…');
     try{await request(item.conn.server,item.conn.token,'/api/tracks/'+item.id,{method:'DELETE',signal:AbortSignal.timeout(15000)});activeJob.current=null}
     catch(e){setError(e.message);setBusy('');return}
     setBusy('');
   }
   generation.current++;setTrack(null);at(0);setMix(DEFAULT_MIX());setLoop({enabled:false,a:0,b:0});setMessage('Song removed.');
 }
 async function togglePlay(){
   if(!track||busy)return;
   if(playing){stop();return}
   setError('');setBusy('Starting playback…');
   let ctx;
   try{
     ctx=new (window.AudioContext||window.webkitAudioContext)({sampleRate:RATE});
     await ctx.resume();
     player.current=await startPlayback({ctx,buffers:track.buffers,mix,master,pitch,speed,position:posRef.current,loop,onTick:at,onEnded:()=>{player.current=null;setPlaying(false);at(0)}});
     setPlaying(true);
   }catch(e){if(ctx&&ctx.state!=='closed')await ctx.close().catch(()=>{});setError(e.message||'Playback could not start.')}finally{setBusy('')}
 }
 function setStem(id,patch){setMix(prev=>({...prev,[id]:{...prev[id],...patch}}))}
 function changePitch(value){stop();setPitch(clamp(value,-6,6))}
 function changeSpeed(value){stop();setSpeed(value)}
 function changeLoop(patch){stop();setLoop(prev=>{let next={...prev,...patch};next.a=clamp(next.a,0,Math.max(0,duration-.1));next.b=clamp(next.b,next.a+.1,duration);return next})}
 function reset(){stop();setMix(DEFAULT_MIX());setMaster(.85);setPitch(0);setSpeed(1);setLoop({enabled:false,a:0,b:duration});at(0);setMessage('Mix reset.')}
 async function exportMix(){
   if(!track||busy)return;stop();setError('');setMessage('');setBusy('Rendering full mix…');
   try{
     const buffer=await renderMix(track.buffers,mix,master,pitch,speed,setBusy);
     setBusy('Encoding WAV…');await sleep(20);
     const blob=wavBlob(buffer),url=URL.createObjectURL(blob),a=document.createElement('a');
     a.href=url;a.download=track.name.replace(/\.[^.]+$/,'')+'_mix_'+signed(pitch)+'st_'+Math.round(speed*100)+'pct.wav';
     document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);setMessage('Mix exported.');
   }catch(e){setError(e.message||'Could not export the mix.')}finally{setBusy('')}
 }
 const locked=!track||!!busy, canImport=!!connection&&!busy&&!track&&!activeJob.current;
 return <>
  <header className="top"><a href="https://caseykeown.com/music/" className="back"><Icon name="back" size={18}/> Music</a><a href="https://caseykeown.com/" className="wordmark"><img src={import.meta.env.BASE_URL + 'caseykeown-signature-header.webp'} alt="Casey Keown" width={2048} height={758}/></a></header>
  <main className="shell">
   <div className="heading"><div><h1>Stem studio<span>.</span></h1><p>Isolate instruments, change the key and practice at your own pace.</p></div><button className={'connection '+(connection?'online':'')} onClick={()=>setConfigOpen(v=>!v)} disabled={!!busy||!!track}><span className="dot"/>{connection?'Server connected':'Connect server'}<Icon name="link" size={16}/></button></div>
   {configOpen&&<section className="connect-panel" aria-label="Connect PlayPart server">
    <div><h2>Connect your PlayPart server</h2><p>Run the companion service on your Mac or home server. Your song is sent only to the server you choose.</p></div>
    <form onSubmit={e=>{e.preventDefault();connect()}}><label>Server address<input type="url" required value={serverText} onChange={e=>{setServerText(e.target.value);setConnection(null)}} placeholder="http://localhost:8766" disabled={!!busy||!!track}/></label><label>Access token<input type="password" autoComplete="off" value={token} onChange={e=>{setToken(e.target.value);setConnection(null)}} placeholder="If configured" disabled={!!busy||!!track}/></label><button className="primary" disabled={!!busy||!!track} type="submit">Connect</button></form>
    <a className="setup" href="https://github.com/twinlakeswebco/casey/tree/main/music/playpart-src#local-setup" target="_blank" rel="noreferrer">Local setup instructions ↗</a>
   </section>}
   <section className="studio" aria-label="Stem mixer">
    <div className="track-area">
     <input ref={input} className="visually-hidden" type="file" accept=".mp3,.wav,.m4a,.flac,.ogg,.aac,.aiff,audio/*" onChange={e=>upload(e.target.files[0])} tabIndex={-1}/>
     {track?<div className="track-header"><div className="track-icon"><Icon name="music" size={26}/></div><div className="track-name"><h2>{track.name}</h2><p>{elapsed(duration)} · 6 stems · {track.demo?'Demo mix':'Separated audio'}</p></div><button className="secondary small" disabled={!!busy} onClick={remove}>{track.demo?'Close demo':'Remove song'}</button></div>
       :<div className={'dropzone '+(drag&&canImport?'dragging':'')} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);if(canImport)upload(e.dataTransfer.files[0])}}>
          <div className="upload-icon"><Icon name="upload" size={25}/></div><div><h2>{busy||'Import a song'}</h2><p>{connection?'MP3, WAV, FLAC, M4A, OGG · up to 80 MB / 10 minutes':'Connect your local server to separate your own audio.'}</p></div>
          <div className="upload-actions"><button className="primary" disabled={!canImport} onClick={()=>input.current.click()}>Choose file</button><button className="secondary" disabled={!!busy||!!activeJob.current} onClick={demo}>Try demo</button></div>
        </div>}
     {(!track&&activeJob.current&&!busy)&&<button className="secondary small" onClick={remove}>Remove failed song</button>}
     <div className="transport">
       <div className="timeline"><Wave values={overview} color="#d6602a" progress={position/(duration||1)} dim={!track}/>{track&&loop.enabled&&<div className="loop-zone" style={{left:100*loop.a/duration+'%',width:100*(loop.b-loop.a)/duration+'%'}} aria-hidden="true"/>}<input type="range" aria-label="Playback position" min="0" max={duration||1} step=".01" value={Math.min(position,duration||1)} disabled={locked} onChange={e=>{stop(false);at(+e.target.value)}}/></div>
       <div className="transport-row"><button className="play" aria-label={playing?'Pause':'Play'} disabled={locked} onClick={togglePlay}><Icon name={playing?'pause':'play'} size={23}/></button><span className="time"><strong>{elapsed(position)}</strong> / {elapsed(duration)}</span><div className="metadata"><span>Key <strong>{transposeKey(track?.key,pitch)}</strong></span><span>Tempo <strong>{track?.bpm?Math.round(track.bpm*speed)+' BPM':'—'}</strong></span></div></div>
     </div>
    </div>
    <div className="workspace">
     <section className="mixer" aria-label="Instrument controls"><div className="section-heading"><h2>Instruments</h2><span>Mute or solo any stem</span></div>
      <div className="stem-list">{STEMS.map(id=><div key={id} className={'stem-row '+(!effective[id]?'muted':'')}><div className="stem-label"><span className="stem-color" style={{background:colors[id]}}/><strong>{labels[id]}</strong></div><div className="stem-wave"><Wave values={waveforms[id]} color={colors[id]} dim={!effective[id]}/></div><div className="volume"><input type="range" aria-label={labels[id]+' volume'} min="0" max="1" step=".01" disabled={locked} value={mix[id].volume} onChange={e=>setStem(id,{volume:+e.target.value})}/><span>{Math.round(mix[id].volume*100)}%</span></div><div className="stem-actions"><button aria-label={'Mute '+labels[id]} aria-pressed={mix[id].muted} disabled={locked} onClick={()=>setStem(id,{muted:!mix[id].muted})}>M</button><button aria-label={'Solo '+labels[id]} aria-pressed={mix[id].solo} disabled={locked} onClick={()=>setStem(id,{solo:!mix[id].solo})}>S</button></div></div>)}</div>
      <div className="master"><label htmlFor="master">Master volume</label><input id="master" type="range" min="0" max="1" step=".01" disabled={locked} value={master} onChange={e=>setMaster(+e.target.value)}/><strong>{Math.round(master*100)}%</strong></div>
     </section>
     <aside className="practice" aria-label="Practice controls">
      <section><div className="section-heading"><h2>Transpose</h2><span>Semitones</span></div><div className="pitch-readout"><button className="step" aria-label="Lower pitch" onClick={()=>changePitch(pitch-1)} disabled={locked||pitch<=-6}>−</button><strong>{signed(pitch)}<small> st</small></strong><button className="step" aria-label="Raise pitch" onClick={()=>changePitch(pitch+1)} disabled={locked||pitch>=6}>+</button></div><input type="range" aria-label="Pitch in semitones" min="-6" max="6" step="1" value={pitch} disabled={locked} onChange={e=>changePitch(+e.target.value)}/><div className="scale"><span>−6</span><span>0</span><span>+6</span></div><p className="hint">Original {track?.key||'—'} → <strong>{transposeKey(track?.key,pitch)}</strong> · drum pitch unchanged</p></section>
      <section><div className="section-heading"><h2>Playback speed</h2><strong>{Math.round(speed*100)}%</strong></div><div className="speed-options">{[.5,.75,1].map(v=><button key={v} aria-pressed={speed===v} disabled={locked} onClick={()=>changeSpeed(v)}>{Math.round(v*100)}%</button>)}</div><input type="range" aria-label="Playback speed" min=".5" max="1" step=".05" value={speed} disabled={locked} onChange={e=>changeSpeed(+e.target.value)}/></section>
      <section><div className="section-heading"><h2>A/B loop</h2><button aria-pressed={loop.enabled} className="loop-toggle" disabled={locked||duration<.1} onClick={()=>changeLoop({enabled:!loop.enabled})}><Icon name="loop" size={16}/>{loop.enabled?'On':'Off'}</button></div><div className="loop-markers"><div><label>A · Start <strong>{elapsed(loop.a)}</strong></label><button disabled={locked} onClick={()=>changeLoop({a:Math.min(posRef.current,loop.b-.1)})}>Set A here</button><input aria-label="Loop start" type="range" min="0" max={Math.max(0,loop.b-.1)} step=".05" value={loop.a} disabled={locked} onChange={e=>changeLoop({a:+e.target.value})}/></div><div><label>B · End <strong>{elapsed(loop.b)}</strong></label><button disabled={locked} onClick={()=>changeLoop({b:Math.max(loop.a+.1,posRef.current)})}>Set B here</button><input aria-label="Loop end" type="range" min={Math.min(duration,loop.a+.1)} max={duration||1} step=".05" value={loop.b} disabled={locked} onChange={e=>changeLoop({b:+e.target.value})}/></div></div></section>
     </aside>
    </div>
    <div className="export"><div><h2>Export full mix</h2><p>{track?elapsed(duration/speed)+' · '+signed(pitch)+' st · '+Math.round(speed*100)+'% speed · stereo WAV':'Import a song or try the demo to get started.'}</p></div><button className="reset" disabled={locked} onClick={reset}><Icon name="reset" size={17}/> Reset</button><button className="primary" disabled={locked} onClick={exportMix}><Icon name="download"/> Download WAV</button></div>
    {busy&&<div className="status" role="status"><span className="spinner"/>{busy}</div>}
    {error&&<div className="error" role="alert">{error}</div>}
    {!busy&&message&&<div className="status success" role="status">{message}</div>}
   </section>
   <p className="privacy">Separation happens on your own PlayPart server. Mixing, playback and WAV export happen in your browser.</p>
  </main>
  <footer><span>© {new Date().getFullYear()} Casey Keown</span><details><summary>Open-source licenses</summary><p>Based on the <a href="https://github.com/stumme-soft/playpart" target="_blank" rel="noreferrer">PlayPart</a> separation pipeline by Ludovic Stumme, with a bespoke React interface. <a href="./licenses/PlayPart-MIT.txt">MIT license</a>. <a href="https://github.com/facebookresearch/demucs" target="_blank" rel="noreferrer">Demucs</a> · <a href="https://github.com/librosa/librosa" target="_blank" rel="noreferrer">librosa</a>. <a href="./licenses/Signalsmith-MIT.txt">Signalsmith Stretch (MIT)</a> · <a href="./licenses/React-MIT.txt">React / React DOM (MIT)</a> · <a href="./licenses/Archivo-OFL.txt">Archivo</a> and <a href="./licenses/Inter-OFL.txt">Inter</a> (OFL).</p></details></footer>
 </>
}
createRoot(document.getElementById('root')).render(<App/>);
