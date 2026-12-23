// <!-- Code by Twin Lakes Web Co. -->
const KEY = 'pocket-check.history.v1';
const LIMIT = 100;
let memory = [], memoryOnly = false;
export function readHistory() {
  if (memoryOnly) return memory;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (!Array.isArray(saved)) return memory;
    memory = saved.filter(s => Number.isFinite(s.score) && typeof s.date === 'string' &&
      ['beginner','intermediate','advanced','expert','custom'].includes(s.mode) && Number.isFinite(s.bpm)).slice(0, LIMIT);
  } catch { /* private mode / corrupt storage — use in-memory history */ }
  return memory;
}
export function addHistory(session) {
  memory = [session, ...readHistory()].slice(0, LIMIT);
  try { localStorage.setItem(KEY, JSON.stringify(memory)); return true; } catch { memoryOnly = true; return false; }
}
export function clearHistory() {
  memory = [];
  try { localStorage.removeItem(KEY); return true; } catch { memoryOnly = true; return false; }
}
export function historyCSV(rows) {
  const columns = ['date','mode','bpm','seconds','score','actualBpm','averageDeviation','consistency','missed','extra','tendency'];
  const escape = (value) => '"' + String(value ?? '').replace(/"/g, '""') + '"';
  return [columns.join(','), ...rows.map(row => columns.map(k => escape(row[k])).join(','))].join('\r\n');
}
export function downloadHistory(rows) {
  const url = URL.createObjectURL(new Blob([historyCSV(rows)], { type:'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url; link.download = 'pocket-check-practice.csv'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
