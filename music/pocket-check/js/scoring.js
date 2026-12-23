// <!-- Code by Twin Lakes Web Co. -->
// The score balances absolute beat placement, rhythmic stability and coverage.
// Missing beats and additional taps cannot cancel each other.
import { clamp } from './timing.js';
export function calculateScore(analysis) {
  if (!analysis.hits) return { score: 0, consistency: 0, accuracy: 0 };
  const scale = clamp(analysis.interval * .10, 25, 85);
  const quality = (error) => 1 / (1 + (error / scale) ** 2);
  const accuracy = analysis.rows.filter(r => r.error !== null)
    .reduce((sum, r) => sum + quality(r.error), 0) / analysis.hits;
  const steadiness = analysis.jitter === null ? 0 : quality(analysis.jitter);
  const coverage = analysis.hits / (analysis.expected + analysis.extra);
  const score = Math.round(100 * coverage * (.7 * accuracy + .3 * steadiness));
  return { score: clamp(score, 0, 100), accuracy: Math.round(100 * accuracy), consistency: Math.round(100 * steadiness) };
}
