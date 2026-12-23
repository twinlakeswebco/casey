//! Pocket Check scoring algorithm — 0-100 scale
//! Code by Twin Lakes Web Co.

export function calculateScore(analysisResult) {
  const { averageDeviation, consistency, missedBeats, extraBeats, earlyCount, lateCount } = analysisResult;

  // Base score driven by timing consistency
  let score = consistency;

  // Penalize missed and extra beats
  score -= missedBeats * 5;
  score -= extraBeats * 3;

  // Clamp between 0 and 100
  return Math.max(0, Math.min(100, Math.round(score)));
}