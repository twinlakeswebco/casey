// <!-- Code by Twin Lakes Web Co. -->
import { analyzeTiming, challengeSpec, SCORING_VERSION } from '../js/timing.js';
import { calculateScore } from '../js/scoring.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')), c=>c.charCodeAt(0));
class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
const fail = (status,message)=>{throw new HttpError(status,message);};
const validatePlayer = player => {
  if(typeof player!=='string'||!UUID.test(player)) fail(400,'Invalid player identifier.');
  return player.toLowerCase();
};
function specFor(mode,bpm) {
  try {
    if(mode==='custom') throw new Error();
    return challengeSpec(mode,bpm);
  } catch { fail(400,'Choose a ranked difficulty and a tempo from 40–240 BPM.'); }
}
async function secretKey(env) {
  if(typeof env.TICKET_SECRET!=='string'||env.TICKET_SECRET.length<32) fail(503,'Ranked play is not configured.');
  return crypto.subtle.importKey('raw',enc.encode(env.TICKET_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
async function sign(key,text) { return b64(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(text)))); }
async function makeTicket(key,data) {
  const body=b64(enc.encode(JSON.stringify(data)));
  return body+'.'+await sign(key,body);
}
async function verifyTicket(key,ticket) {
  try {
    if(typeof ticket!=='string'||ticket.length>1500||!/^[-\w]+\.[-\w]+$/.test(ticket)) throw Error();
    const [body,sig]=ticket.split('.');
    if(!await crypto.subtle.verify('HMAC',key,unb64(sig),enc.encode(body))) throw Error();
    const data=JSON.parse(dec.decode(unb64(body)));
    if(!UUID.test(data.id)||data.version!==SCORING_VERSION||!Number.isFinite(data.issued)) throw Error();
    return data;
  } catch { fail(400,'Invalid or expired challenge. Start a new ranked run.'); }
}
async function readJSON(request) {
  if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) fail(415,'Expected JSON.');
  const reader=request.body?.getReader(); if(!reader) fail(400,'Missing request body.');
  let size=0;const chunks=[];
  while(true) {
    const {value,done}=await reader.read();if(done)break;
    size+=value.byteLength;
    if(size>24000){await reader.cancel();fail(413,'Request too large.');}
    chunks.push(value);
  }
  const bytes=new Uint8Array(size);let offset=0;
  for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}
  try { const data=JSON.parse(dec.decode(bytes));if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data; }
  catch { fail(400,'Invalid JSON.'); }
}
async function limit(env,key,request,action,max) {
  const window=Math.floor(Date.now()/60000);
  // Salted, rotating rate key: never store raw IP addresses.
  const hash=await sign(key,action+'|'+(request.headers.get('CF-Connecting-IP')||'unknown')+'|'+window);
  const expiry=(window+2)*60000;
  const row=await env.DB.prepare('INSERT INTO rate_limits(key,count,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count < ? RETURNING count')
    .bind(hash,expiry,max).first();
  if(!row) fail(429,'Too many requests. Try again in a minute.');
}
function baseRanking() {
  // Both leaderboard and personal rank use identical ordering, one best per player.
  return `WITH best AS (
       SELECT *,ROW_NUMBER() OVER(PARTITION BY player ORDER BY score DESC,average_deviation ASC,created_at ASC,id ASC) AS pick
         FROM attempts WHERE mode=? AND bpm=? AND scoring_version=? AND created_at>=?
     ), ranked AS (
       SELECT player,name,score,average_deviation,ROW_NUMBER() OVER(ORDER BY score DESC,average_deviation ASC,created_at ASC,id ASC) AS rank
       FROM best WHERE pick=1
     )`;
}
const fromDate=period => period==='today' ? Math.floor(Date.now()/86400000)*86400000 : 0;
const shape = row=>({rank:row.rank,name:row.name,score:row.score,averageDeviation:row.average_deviation});
async function board(env,spec,period,player) {
  const base=baseRanking(), binds=[spec.mode,spec.bpm,SCORING_VERSION,fromDate(period)];
  const result=await env.DB.prepare(base+' SELECT name,score,average_deviation,rank FROM ranked ORDER BY rank LIMIT 25').bind(...binds).all();
  const personal=await env.DB.prepare(base+' SELECT rank,score FROM ranked WHERE player=?').bind(...binds,player).first();
  return {rows:result.results.map(shape), personal:personal||null};
}
function cleanName(name) {
  if(typeof name!=='string') fail(400,'Enter a nickname.');
  name=name.trim().normalize('NFKC');
  if(!name||[...name].length>24||!/^[\p{L}\p{N} _.'-]+$/u.test(name)) fail(400,'Use 1–24 letters, numbers, spaces or simple punctuation.');
  return name;
}
export default {
  async fetch(request,env) {
    const origin=request.headers.get('Origin');
    const allow=(env.ALLOWED_ORIGINS||'https://caseykeown.com,https://www.caseykeown.com').split(',').map(s=>s.trim());
    const accepted=origin&&allow.includes(origin);
    const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
    if(accepted) Object.assign(headers,{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'});
    const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
    try {
      if(origin&&!accepted) fail(403,'Origin is not allowed.');
      if(request.method==='OPTIONS') return new Response(null,{status:accepted?204:403,headers});
      if(!env.DB) fail(503,'Leaderboard storage is not configured.');
      const key=await secretKey(env), url=new URL(request.url);
      if(url.pathname==='/ticket'&&request.method==='POST') {
        const body=await readJSON(request), player=validatePlayer(body.player), spec=specFor(body.mode,body.bpm);
        await limit(env,key,request,'ticket',12);
        await env.DB.prepare('DELETE FROM rate_limits WHERE expires_at < ?').bind(Date.now()).run();
        const ticket=await makeTicket(key,{id:crypto.randomUUID(),player,mode:spec.mode,bpm:spec.bpm,issued:Date.now(),version:SCORING_VERSION});
        return json({ticket});
      }
      if(url.pathname==='/score'&&request.method==='POST') {
        const body=await readJSON(request), player=validatePlayer(body.player), name=cleanName(body.name);
        const ticket=await verifyTicket(key,body.ticket),spec=specFor(ticket.mode,ticket.bpm);
        if(ticket.player!==player) fail(403,'Challenge belongs to a different player.');
        const age=Date.now()-ticket.issued;
        const required=spec.countIn*spec.interval+spec.finish;
        if(age<required-250||age>600000) fail(400,'Challenge timing is invalid or expired.');
        await limit(env,key,request,'score',10);
        const taps=body.taps;
        if(!Array.isArray(taps)||taps.length>spec.beats*8||taps.some((t,i)=>typeof t!=='number'||!Number.isFinite(t)||t<spec.min||t>=spec.max||(i&&t<taps[i-1]))) fail(400,'Invalid timing data.');
        const already=await env.DB.prepare('SELECT player FROM attempts WHERE id=?').bind(ticket.id).first();
        if(already) fail(409,'This challenge has already been submitted.');
        const analysis=analyzeTiming(spec,taps), {score}=calculateScore(analysis);
        if(analysis.hits<Math.max(3,Math.ceil(spec.beats*.5))) fail(422,'Too few beats matched to qualify for ranked play.');
        // Exact machine-like timing is not accepted; this is only a heuristic.
        if(analysis.hits>=8&&score>=95&&analysis.jitter!==null&&analysis.jitter<.75) fail(422,'Unusually uniform timing. This run is saved privately only.');
        const inserted=await env.DB.prepare('INSERT OR IGNORE INTO attempts(id,player,name,mode,bpm,score,average_deviation,scoring_version,created_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id')
          .bind(ticket.id,player,name,spec.mode,spec.bpm,score,analysis.averageDeviation,SCORING_VERSION,Date.now()).first();
        if(!inserted) fail(409,'This challenge has already been submitted.');
        const ranking=await board(env,spec,'all',player);
        return json({score,rank:ranking.personal?.rank??null},201);
      }
      if(url.pathname==='/board'&&request.method==='GET') {
        const spec=specFor(url.searchParams.get('mode'),Number(url.searchParams.get('bpm')));
        const player=validatePlayer(url.searchParams.get('player')), period=url.searchParams.get('period');
        if(!['all','today'].includes(period)) fail(400,'Invalid leaderboard period.');
        await limit(env,key,request,'board',30);
        return json(await board(env,spec,period,player));
      }
      return json({error:'Not found.'},404);
    } catch(err) {
      if(err instanceof HttpError) return json({error:err.message},err.status);
      console.error('Pocket Check API failure',err?.name||'Error');
      return json({error:'Leaderboard service is temporarily unavailable.'},503);
    }
  }
};
