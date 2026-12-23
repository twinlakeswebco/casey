//! Pocket Check timing analyzer — high-resolution tap collection
//! Code by Twin Lakes Web Co.

export class TimingAnalyzer {
  constructor(targetBPM) {
    this.targetBPM = targetBPM;
    this.intervalMs = (60 / targetBPM) * 1000;
    this.tapTimestamps = [];
    this.expectedTimestamps = [];
  }

  /** Reset or clear recordings */
  reset(targetBPM) {
    if (targetBPM) {
      this.targetBPM = targetBPM;
      this.intervalMs = (60 / targetBPM) * 1000;
    }
    this.tapTimestamps = [];
    this.expectedTimestamps = [];
  }

  /** Add a tap timestamp (performance.now()) */
  recordTap(timestamp) {
    this.tapTimestamps.push(timestamp);
  }

  /** Set the baseline expected beat times */
  setExpectedBeats(timestamps) {
    this.expectedTimestamps = timestamps;
  }

  /**
   * Analyze tap performance against expected beats.
   * Calculates deviations, early/late percentages, drift, and jitter.
   */
  analyze() {
    if (this.tapTimestamps.length === 0 || this.expectedTimestamps.length === 0) {
      return {
        score: 0,
        averageDeviation: 0,
        consistency: 0,
        earlyCount: 0,
        lateCount: 0,
        missedBeats: 0,
        extraBeats: 0,
        tendency: "neutral",
        deviations: [],
      };
    }

    const deviations = [];
    let earlyCount = 0;
    let lateCount = 0;
    let missedBeats = 0;
    let extraBeats = 0;

    // Match each tap to the nearest expected beat
    let expIdx = 0;
    for (const tap of this.tapTimestamps) {
      while (
        expIdx < this.expectedTimestamps.length - 1 &&
        Math.abs(this.expectedTimestamps[expIdx + 1] - tap) <
          Math.abs(this.expectedTimestamps[expIdx] - tap)
      ) {
        expIdx++;
      }

      const diff = tap - this.expectedTimestamps[expIdx];
      deviations.push({
        tapTime: tap,
        expectedTime: this.expectedTimestamps[expIdx],
        deviation: diff, // negative = early, positive = late
      });

      if (diff < -5) earlyCount++;
      else if (diff > 5) lateCount++;
    }

    // Check missed and extra beats
    if (this.tapTimestamps.length < this.expectedTimestamps.length) {
      missedBeats = this.expectedTimestamps.length - this.tapTimestamps.length;
    } else if (this.tapTimestamps.length > this.expectedTimestamps.length) {
      extraBeats = this.tapTimestamps.length - this.expectedTimestamps.length;
    }

    // Average deviation (absolute)
    const totalAbsDev = deviations.reduce((sum, d) => sum + Math.abs(d.deviation), 0);
    const averageDeviation = totalAbsDev / deviations.length;

    // Tendency: rushing vs dragging
    const avgSignedDev = deviations.reduce((sum, d) => sum + d.deviation, 0) / deviations.length;
    let tendency = "in the pocket";
    if (avgSignedDev < -15) tendency = "rushing";
    else if (avgSignedDev > 15) tendency = "dragging";

    // Consistency percentage (0 - 100)
    const consistency = Math.max(0, Math.min(100, 100 - averageDeviation / 2));

    return {
      averageDeviation,
      consistency,
      earlyCount,
      lateCount,
      missedBeats,
      extraBeats,
      tendency,
      deviations,
    };
  }
}