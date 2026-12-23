// <!-- Code by Twin Lakes Web Co. -->
// Set this after deploying the separate leaderboard Worker. Practice needs no API.
export const API_URL = '';
export const boardEnabled = Boolean(API_URL);
let playerId;
export function getPlayerId() {
  if (playerId) return playerId;
  try { playerId = localStorage.getItem('pocket-check.player'); } catch {}
  if (!playerId || !/^[0-9a-f-]{36}$/i.test(playerId)) {
    playerId = crypto.randomUUID();
    try { localStorage.setItem('pocket-check.player', playerId); } catch {}
  }
  return playerId;
}
async function call(path, payload) {
  if (!boardEnabled) throw new Error('Global leaderboard is not connected yet.');
  const response = await fetch(API_URL.replace(/\/$/, '') + path, {
    method: payload ? 'POST' : 'GET',
    headers: payload ? { 'Content-Type':'application/json' } : {},
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(6000),
    cache: 'no-store'
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Leaderboard is temporarily unavailable.');
  return data;
}
export const issueTicket = (spec) => call('/ticket', { mode:spec.mode, bpm:spec.bpm, player:getPlayerId() });
export const postScore = (ticket, name, taps) => call('/score', { ticket, player:getPlayerId(), name, taps });
export const getLeaderboard = (mode, bpm, period) => call('/board?' + new URLSearchParams({ mode, bpm, period, player:getPlayerId() }));
