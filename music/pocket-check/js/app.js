// <!-- Code by Twin Lakes Web Co. -->
import { Metronome, eventTime } from './audio.js';
import { challengeSpec, PRESETS, clamp, analyzeTiming } from './timing.js';
import { calculateScore } from './scoring.js';
import { drawTiming, drawTempo, drawHistory } from './charts.js';
import { readHistory, addHistory, clearHistory, downloadHistory } from './history.js';
import { boardEnabled, issueTicket, postScore, getLeaderboard } from './leaderboard.js';

const $ = id => document.getElementById(id);
const audio = new Metronome();
const pad = $('tapPad'), fieldset = $('settingsFieldset');
let phase = 'ready', run = null, result = null, frame = 0, hitTimer = 0, beatTimer = 0;
let sequence = 0, boardSequence = 0, lastClickBeat = -1;
const label = mode => mode === 'custom' ? 'Custom' : mode.charAt(0).toUpperCase() + mode.slice(1);
const fmt = (value, digits=1) => value === null || !Number.isFinite(value) ? '—' : value.toFixed(digits);
const unit = (value, u, digits=1) => Number.isFinite(value) ? fmt(value,digits) + ' ' + u : '—';

function readSpec() {
  return challengeSpec($('difficulty').value, Number($('tempoRange').value), {
    countIn:Number($('countIn').value), seconds:Number($('seconds').value)
  });
}
function syncSettings() {
  const bpm = Number($('tempoRange').value);
  const custom = $('difficulty').value === 'custom';
  $('tempoNumber').value = bpm;
  $('gameTempo').innerHTML = bpm + ' <small>BPM</small>';
  $('customSettings').hidden = !custom;
  const p = custom ? { countIn:$('countIn').value, seconds:$('seconds').value } : PRESETS[$('difficulty').value];
  $('countInInfo').textContent = p.countIn + ' beats';
  $('silenceInfo').textContent = p.seconds + ' sec';
  $('settingsSummary').textContent = label($('difficulty').value)+' · '+bpm+' BPM · '+p.seconds+' sec';
  $('volumeLabel').textContent = $('volume').value + '%';
  $('ranked').disabled = !boardEnabled || custom;
  if (custom) $('ranked').checked = false;
  $('rankedHelp').textContent = !boardEnabled ? 'Global leaderboard is not connected yet.'
    : custom ? 'Custom runs stay in personal practice.' : 'Compete at this difficulty and tempo.';
}
function setPhase(next, message) {
  phase = next;
  const copy = {
    ready:['READY','Find your pocket','START','Tap or press Space','Tap in time with the click, then keep tapping through the silence.'],
    loading:['GET READY','Preparing the click','WAIT','Audio starting…','Starting your challenge.'],
    countin:['COUNT-IN','Lock in the rhythm','TAP','Follow the click','Listen and tap along.'],
    silent:['SILENCE','Keep the beat','TAP','Keep your own time','Keep tapping. The metronome is silent.'],
    done:['COMPLETE','Challenge complete','AGAIN','Tap or press Space','Review your timing results below.']
  }[next];
  $('phaseLabel').textContent = copy[0];
  $('phaseTitle').textContent = copy[1];
  $('padLabel').textContent = copy[2];
  $('padHint').textContent = copy[3];
  $('gameStatus').textContent = message || copy[4];
  pad.dataset.phase = next;
  pad.setAttribute('aria-label', next === 'ready' || next === 'done' ? 'Start challenge' : 'Tap in time');
  pad.disabled = next === 'loading';
  const active = ['loading','countin','silent'].includes(next);
  fieldset.disabled = active;
  $('settingsToggle').disabled = active;
  $('stop').disabled = !active;
  if(next !== 'countin') {
    pad.classList.remove('beat');
    pad.querySelectorAll('.pad-mark span').forEach(s=>s.classList.remove('active'));
  }
}
function cancelTimers() {
  cancelAnimationFrame(frame); clearTimeout(hitTimer); clearTimeout(beatTimer);
  pad.classList.remove('hit','beat');
  audio.stop();
}
function abort(message = 'Challenge stopped. Start again whenever you’re ready.') {
  sequence++; cancelTimers(); run = null;
  setPhase('ready', message);
  syncSettings();
}
async function start() {
  if (['loading','countin','silent'].includes(phase)) return;
  let spec;
  try { spec = readSpec(); } catch (error) { $('gameStatus').textContent = error.message; return; }
  const id = ++sequence;
  result = null; $('results').hidden = true;
  setPhase('loading');
  $('settingsToggle').setAttribute('aria-expanded','false');
  let ticket = null, notice = '';
  try {
    await audio.unlock();
    if (id !== sequence) return;
    if ($('ranked').checked && boardEnabled) {
      try { ticket = (await issueTicket(spec)).ticket; }
      catch { notice = 'Leaderboard unavailable — this run will be saved as local practice.'; }
    }
    if (id !== sequence) return;
    if (document.hidden) { abort('Challenge cancelled while the page was hidden.'); return; }
    if (audio.ctx.state !== 'running') throw new Error('Audio was interrupted. Start again.');
    cancelTimers();
    const times = audio.start(spec,Number($('volume').value)/100);
    run = { spec, ticket, ...times, taps:[], notice };
    lastClickBeat = -1;
    setPhase('countin', notice || undefined);
    pad.focus({preventScroll:true});
    if (window.matchMedia('(max-width:760px)').matches) pad.scrollIntoView({block:'center',behavior:'instant'});
    frame = requestAnimationFrame(tick);
  } catch (error) {
    if (id === sequence) abort(error.message || 'Unable to start audio. Try again.');
  }
}
function tick() {
  if (!run) return;
  if (audio.ctx.state !== 'running' || document.hidden) { abort('Audio interrupted. This run was not scored.'); return; }
  const now = audio.at(), { spec, first, silence } = run;
  const elapsed = (now - silence) * 1000;
  if (elapsed >= spec.finish) { finish(); return; }
  if (now >= silence && phase !== 'silent') setPhase('silent');
  if (phase === 'countin') {
    const index = Math.floor((now-first)*1000/spec.interval);
    if (index !== lastClickBeat && index >= 0 && index < spec.countIn) {
      lastClickBeat = index;
      pad.querySelectorAll('.pad-mark span').forEach((span,i)=>span.classList.toggle('active', i===index%4));
      pad.classList.add('beat');
      clearTimeout(beatTimer);beatTimer=setTimeout(()=>pad.classList.remove('beat'),85);
    }
  }
  frame = requestAnimationFrame(tick);
}
function tap(event) {
  if (phase === 'ready' || phase === 'done') { void start(); return; }
  if (!run || (phase !== 'countin' && phase !== 'silent')) return;
  const offset = (audio.at(eventTime(event)) - run.silence) * 1000;
  // No count-in taps are scored, except a slightly early first silent beat.
  if (offset >= run.spec.min && offset < run.spec.max && run.taps.length < run.spec.beats*8) {
    run.taps.push(offset);
  }
  // This is input feedback only, never a cue about the reference beat.
  pad.classList.add('hit'); clearTimeout(hitTimer); hitTimer=setTimeout(()=>pad.classList.remove('hit'),90);
}
function finish() {
  if (!run) return;
  const completed = run; run = null;
  completed.taps.sort((a,b)=>a-b);
  cancelTimers();
  const analysis = analyzeTiming(completed.spec,completed.taps);
  const score = calculateScore(analysis);
  result = { ...completed, analysis, ...score };
  const session = { date:new Date().toISOString(), mode:completed.spec.mode,bpm:completed.spec.bpm,
    seconds:completed.spec.seconds, score:score.score, consistency:score.consistency,
    actualBpm:analysis.actualBpm, averageDeviation:analysis.averageDeviation, missed:analysis.missed,
    extra:analysis.extra, tendency:analysis.tendency };
  const persisted = addHistory(session);
  setPhase('done');
  syncSettings();
  showResults(persisted);
  renderHistory();
}
function cell(parent, tag, content) {
  const el = document.createElement(tag); el.textContent = content; parent.append(el); return el;
}
function showResults(persisted) {
  const { analysis:a, score, consistency, accuracy, spec } = result;
  $('results').hidden = false;
  $('scoreValue').textContent = score;
  $('resultSummary').textContent = a.hits ? a.tendency + ' · ' + a.hits + ' of ' + a.expected + ' beats matched' : 'No scored taps. Try again and keep tapping after the click stops.';
  const items = [
    ['Target tempo', spec.bpm + ' BPM'],['Actual tempo',unit(a.actualBpm,'BPM')],
    ['Timing error',unit(a.averageDeviation,'ms')],['Consistency',consistency+'%'],
    ['Beat placement',accuracy+'%'],['Early / late',a.early+' / '+a.late],
    ['Within tolerance',a.accurate.toString()],['Missed / extra',a.missed+' / '+a.extra],
    ['Average offset',unit(a.signedDeviation,'ms')],['Timing jitter',unit(a.jitter,'ms')],
    ['Estimated drift',unit(a.drift,'ms')],['Duration',spec.seconds+' sec']
  ];
  $('metrics').replaceChildren();
  for(const [k,v] of items) {
    const div = document.createElement('div');cell(div,'dt',k);cell(div,'dd',v);$('metrics').append(div);
  }
  $('inspectBeat').max = a.rows.length;$('inspectBeat').value = 1;
  $('submitForm').hidden = !result.ticket;
  $('submitScore').disabled = false;$('submitStatus').textContent='';
  if (!persisted) $('historyMessage').textContent='Device storage is unavailable; this session is held in memory only.';
  updateCharts();
  $('resultsTitle').focus({preventScroll:true});
  $('results').scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
}
function updateCharts() {
  if (!result || $('results').hidden) return;
  const { analysis:a, spec } = result;
  const selected=Number($('inspectBeat').value)-1, row=a.rows[selected];
  if (!row) return;
  drawTiming($('timingChart'),a.rows,selected);
  drawTempo($('tempoChart'),a.tempo,spec.bpm,a.expected);
  $('beatDetail').textContent = 'Beat '+(selected+1)+' of '+a.expected+' · '+
    (row.error === null ? 'Missed' : Math.abs(row.error).toFixed(1)+' ms '+(row.error<0?'early':row.error>0?'late':'on beat'));
}
function renderHistory() {
  const rows = readHistory();
  $('bestScore').textContent = rows.length ? Math.max(...rows.map(r=>r.score)) : '—';
  $('bestCaption').textContent = rows.length ? 'Across saved runs' : 'Complete your first run';
  $('historySummary').textContent = rows.length ? rows.length+' saved run'+(rows.length===1?'':'s')+' · '+Math.round(rows.reduce((s,r)=>s+r.score,0)/rows.length)+' avg. score' : 'No sessions yet.';
  $('historyTable').hidden = !rows.length; $('historyChart').hidden = !rows.length;
  $('exportHistory').disabled = $('clearHistory').disabled = !rows.length;
  $('historyRows').replaceChildren();
  for(const r of rows) {
    const tr=document.createElement('tr');
    for(const v of [new Date(r.date).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}),label(r.mode),r.bpm,r.score,unit(r.averageDeviation,'ms')]) cell(tr,'td',v);
    $('historyRows').append(tr);
  }
  if(rows.length&&!$('historyView').hidden) drawHistory($('historyChart'),rows);
}
async function refreshBoard() {
  const id=++boardSequence;
  $('boardTable').hidden=true;$('personalRank').textContent='';
  if (!boardEnabled) { $('boardStatus').textContent='Global leaderboards will be available when the leaderboard service is deployed.'; return; }
  const bpm=Number($('boardTempo').value);
  if (!Number.isInteger(bpm)||bpm<40||bpm>240){$('boardStatus').textContent='Choose a tempo from 40 to 240 BPM.';return;}
  $('boardStatus').textContent='Loading leaderboard…';
  try {
    const data=await getLeaderboard($('boardDifficulty').value,bpm,$('boardPeriod').value);
    if (id!==boardSequence) return;
    $('boardRows').replaceChildren();
    for (const row of data.rows) {
      const tr=document.createElement('tr');
      for (const v of [row.rank,row.name,row.score,unit(row.averageDeviation,'ms')]) cell(tr,'td',v);
      $('boardRows').append(tr);
    }
    $('boardTable').hidden=!data.rows.length;
    $('boardStatus').textContent=data.rows.length?'Best score per player in this category.':'No ranked scores yet.';
    $('personalRank').textContent=data.personal?'Your rank: #'+data.personal.rank+' · '+data.personal.score+'/100':'You haven’t posted a score in this category.';
  } catch (err) { if(id===boardSequence) $('boardStatus').textContent=err.message; }
}
function switchView(board) {
  $('historyView').hidden=board;$('leaderboardView').hidden=!board;
  $('historyTab').setAttribute('aria-pressed',String(!board));$('leaderboardTab').setAttribute('aria-pressed',String(board));
  $('recordsTitle').textContent=board?'Global leaderboard':'Your practice';
  if(board) void refreshBoard();else renderHistory();
}

$('settingsToggle').addEventListener('click',()=>{const button=$('settingsToggle');button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true'));});
$('tempoRange').addEventListener('input',syncSettings);
$('tempoNumber').addEventListener('change',()=>{$('tempoRange').value=clamp(Math.round(Number($('tempoNumber').value)||100),40,240);syncSettings();});
['difficulty','countIn','seconds','volume'].forEach(id=>$(id).addEventListener('change',syncSettings));
$('volume').addEventListener('input',syncSettings);
pad.addEventListener('pointerdown',e=>{if(e.isPrimary && e.button===0){e.preventDefault();tap(e);}});
pad.addEventListener('click',e=>{if(e.detail===0) tap(e);}); // keyboard/assistive technology
document.addEventListener('keydown',e=>{
  if(e.code!=='Space'||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input, select, textarea, a, button:not(#tapPad), [contenteditable]')) return;
  e.preventDefault();if(!e.repeat)tap(e);
});
$('stop').addEventListener('click',()=>abort());
$('again').addEventListener('click',()=>void start());
$('settingsBack').addEventListener('click',()=>{
  $('results').hidden=true;result=null;setPhase('ready');$('settingsToggle').setAttribute('aria-expanded','true');$('difficulty').focus();
});
$('inspectBeat').addEventListener('input',updateCharts);
$('timingChart').addEventListener('pointerdown',event=>{
  if(!result)return;
  const rect=event.currentTarget.getBoundingClientRect();
  const frac=clamp((event.clientX-rect.left-46)/Math.max(1,rect.width-64),0,1);
  $('inspectBeat').value=Math.round(frac*(result.analysis.expected-1))+1;updateCharts();
});
$('historyTab').addEventListener('click',()=>switchView(false));
$('leaderboardTab').addEventListener('click',()=>switchView(true));
$('refreshBoard').addEventListener('click',refreshBoard);
['boardDifficulty','boardTempo','boardPeriod'].forEach(id=>$(id).addEventListener('change',refreshBoard));
$('exportHistory').addEventListener('click',()=>downloadHistory(readHistory()));
$('clearHistory').addEventListener('click',()=>{
  if(window.confirm('Clear all Pocket Check practice history on this device?')){const persisted=clearHistory();renderHistory();$('historyMessage').textContent=persisted?'Practice history cleared.':'History cleared in memory. Device storage could not be updated.';}
});
$('submitForm').addEventListener('submit',async e=>{
  e.preventDefault();if(!result?.ticket)return;
  const submitted = result; $('submitScore').disabled=true;$('submitStatus').textContent='Checking score…';
  try {
    const data=await postScore(submitted.ticket,$('nickname').value.trim(),submitted.taps);
    if(result!==submitted)return;
    $('submitStatus').textContent='Score posted: #'+data.rank+' on the all-time board.';
    submitted.ticket=null;
    $('boardDifficulty').value=submitted.spec.mode;$('boardTempo').value=submitted.spec.bpm;$('boardPeriod').value='all';
    if(!$('leaderboardView').hidden) void refreshBoard();
  } catch(err) {
    if(result===submitted){$('submitStatus').textContent=err.message;$('submitScore').disabled=false;}
  }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&['loading','countin','silent'].includes(phase))abort('Page hidden. This run was not scored.');});
window.addEventListener('pagehide',()=>abort());
let raf;
window.addEventListener('resize',()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{updateCharts();renderHistory();});});
syncSettings();setPhase('ready');renderHistory();
