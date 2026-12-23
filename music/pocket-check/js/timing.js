// <!-- Code by Twin Lakes Web Co. -->
// Pure timing analysis, shared by the browser and leaderboard Worker.
export const PRESETS = Object.freeze({
  beginner: Object.freeze({ countIn: 16, seconds: 10 }),
  intermediate: Object.freeze({ countIn: 8, seconds: 20 }),
  advanced: Object.freeze({ countIn: 4, seconds: 30 }),
  expert: Object.freeze({ countIn: 4, seconds: 60 }),
});
export const SCORING_VERSION = 1;
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const median = (v) => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export function challengeSpec(mode, bpm, custom = {}) {
  if (!Number.isInteger(bpm) || bpm < 40 || bpm > 240) throw new Error('Tempo must be 40–240 BPM.');
  if (mode !== 'custom' && !Object.hasOwn(PRESETS, mode)) throw new Error('Invalid difficulty.');
  const config = mode === 'custom' ? custom : PRESETS[mode];
  const { countIn, seconds } = config;
  if (!Number.isInteger(countIn) || countIn < 4 || countIn > 32 ||
      !Number.isInteger(seconds) || seconds < 5 || seconds > 120) throw new Error('Invalid challenge length.');
  const interval = 60000 / bpm;
  const beats = Math.ceil(seconds * 1000 / interval - 1e-9);
  // Nearest-beat assignment: score between halfway after the last audible click
  // and halfway after the final silent beat. Allow the full requested silence.
  return { mode, bpm, countIn, seconds, interval, beats, min: -interval / 2,
    max: (beats - .5) * interval, finish: Math.max(seconds * 1000, (beats - .5) * interval) };
}

function slopeFit(points) {
  if (points.length < 2) return null;
  // Median of pairwise slopes: isolated late taps do not dominate tempo drift.
  const slopes = [];
  for (let i = 0; i < points.length - 1; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const gap = points[j].index - points[i].index;
      if (gap >= Math.min(2, points[points.length - 1].index - points[0].index)) {
        slopes.push((points[j].tap - points[i].tap) / gap);
      }
    }
  }
  const slope = median(slopes);
  if (!(slope > 0)) return null;
  return { slope, offset: median(points.map((p) => p.tap - p.index * slope)) };
}

export function analyzeTiming(spec, taps) {
  const { interval, beats, bpm, min, max } = spec;
  const rows = Array.from({ length: beats }, (_, index) => ({ index, expected: index * interval, tap: null, error: null }));
  const extras = [];
  for (const tap of taps) {
    if (!Number.isFinite(tap) || tap < min || tap >= max) { extras.push(tap); continue; }
    const index = clamp(Math.floor(tap / interval + .5), 0, beats - 1);
    const row = rows[index], error = tap - row.expected;
    // Keep only the closest tap to each beat; duplicate taps count as extras even
    // if there are an equal number of total taps and expected beats.
    if (row.tap === null || Math.abs(error) < Math.abs(row.error)) {
      if (row.tap !== null) extras.push(row.tap);
      Object.assign(row, { tap, error });
    } else extras.push(tap);
  }
  const hits = rows.filter((row) => row.tap !== null);
  const errors = hits.map((row) => row.error);
  const fit = slopeFit(hits);
  const actualBpm = fit ? 60000 / fit.slope : null;
  const signedDeviation = hits.length ? mean(errors) : null;
  const averageDeviation = hits.length ? mean(errors.map(Math.abs)) : null;
  const jitter = fit && hits.length >= 3
    ? Math.sqrt(mean(hits.map(p => (p.tap - fit.offset - fit.slope * p.index) ** 2))) : null;
  // Local tempo is estimated from a sliding neighborhood of matched beats.
  const tempo = hits.map((p, i) => {
    const local = hits.slice(Math.max(0, i - 2), i + 3);
    const f = slopeFit(local);
    return { index: p.index, bpm: f ? 60000 / f.slope : null };
  }).filter(p => p.bpm !== null);
  const threshold = Math.min(25, interval * .06);
  const speedThreshold = Math.max(1, bpm * .0125);
  const speedDelta = actualBpm === null ? null : actualBpm - bpm;
  const tendency = speedDelta === null ? 'Not enough taps'
    : speedDelta > speedThreshold ? 'Rushing'
    : speedDelta < -speedThreshold ? 'Dragging' : 'Steady tempo';
  return { rows, tempo, hits: hits.length, missed: beats - hits.length, extra: extras.length,
    actualBpm, signedDeviation, averageDeviation, jitter, tendency,
    early: errors.filter(e => e < -threshold).length,
    late: errors.filter(e => e > threshold).length,
    accurate: errors.filter(e => Math.abs(e) <= threshold).length,
    drift: fit ? (fit.slope - interval) * (beats - 1) : null,
    expected: beats, threshold, interval };
}
