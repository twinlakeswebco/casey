// <!-- Code by Twin Lakes Web Co. -->
// All clicks are scheduled in Web Audio's seconds-based clock, not Date.now().
export class Metronome {
  constructor() { this.ctx = null; this.output = null; this.nodes = new Set(); }
  async unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) throw new Error('This browser does not support Web Audio.');
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new Audio({ latencyHint: 'interactive' });
      this.output = this.ctx.createGain();
      this.output.connect(this.ctx.destination);
    }
    await this.ctx.resume();
    if (this.ctx.state !== 'running') throw new Error('Sound could not start. Tap Start again.');
  }
  start(spec, volume) {
    this.stop();
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') throw new Error('Audio is not running.');
    this.output.gain.setValueAtTime(Math.max(0, Math.min(1, volume)) * .65, ctx.currentTime);
    const first = ctx.currentTime + .35;
    const step = spec.interval / 1000;
    for (let i = 0; i < spec.countIn; i++) {
      const time = first + i * step;
      const osc = ctx.createOscillator(), envelope = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = i % 4 === 0 ? 1400 : 930;
      envelope.gain.setValueAtTime(.0001, time);
      envelope.gain.exponentialRampToValueAtTime(i % 4 === 0 ? .8 : .45, time + .003);
      envelope.gain.exponentialRampToValueAtTime(.0001, time + .045);
      osc.connect(envelope).connect(this.output);
      this.nodes.add(osc);
      osc.onended = () => { osc.disconnect(); envelope.disconnect(); this.nodes.delete(osc); };
      osc.start(time); osc.stop(time + .05);
    }
    return { first, silence: first + spec.countIn * step };
  }
  // Convert DOM event time to the audio output clock. The timestamp pair tracks
  // actual output when available; fall back to estimated browser latency.
  at(perfTime = performance.now()) {
    const ctx = this.ctx;
    const stamp = ctx.getOutputTimestamp?.();
    if (stamp && stamp.performanceTime > 0 && stamp.contextTime > 0 &&
        Math.abs(perfTime - stamp.performanceTime) < 3000) {
      return stamp.contextTime + (perfTime - stamp.performanceTime) / 1000;
    }
    return ctx.currentTime + (perfTime - performance.now()) / 1000
      - (ctx.baseLatency || 0) - (ctx.outputLatency || 0);
  }
  stop() {
    for (const osc of this.nodes) { try { osc.stop(); } catch {} }
    this.nodes.clear();
  }
}
export function eventTime(event) {
  const now = performance.now();
  let time = event.timeStamp;
  if (time > 1e12) time -= performance.timeOrigin;
  return Number.isFinite(time) && Math.abs(time - now) < 2000 ? time : now;
}
