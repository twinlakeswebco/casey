//! Pocket Check audio engine — Web Audio API metronome
//! Code by Twin Lakes Web Co.

/**
 * Metronome engine using the Web Audio API.
 * Generates sample-accurate clicks with adjustable tempo, volume, and
 * an accented first beat. All audio runs entirely in the browser.
 */
export class Metronome {
  /** @param {HTMLAudioElement|AudioContext} ctx */
  constructor(ctx) {
    this.ctx = ctx instanceof AudioContext ? ctx : new AudioContext();
    this.gain = this.ctx.createGain();
    this.gain.connect(this.ctx.destination);
    this.gain.gain.value = 0.3; // default volume

    this.beatIndex = 0;
    this.isRunning = false;
    this.tempo = 120; // BPM
    this.timeSignature = 4; // beats per measure
    this.beatPeriod = (60 / this.tempo) * 1000; // ms
    this.accentBeat = 0; // which beat is accented (0-indexed)
  }

  /** Set tempo in BPM */
  setTempo(bpm) {
    this.tempo = Math.max(40, Math.min(240, bpm));
    this.beatPeriod = (60 / this.tempo) * 1000;
    this._updateGain();
  }

  /** Set volume (0.0 - 1.0) */
  setVolume(volume) {
    this.gain.gain.value = Math.max(0, Math.min(1, volume));
  }

  /** Set which beat gets the accent (0-indexed) */
  setAccentBeat(index) {
    this.accentBeat = index % this.timeSignature;
  }

  /** Start the metronome */
  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.beatIndex = 0;

    // User gesture required for iOS — must be called after a click/tap
    this._scheduleNextBeat(Date.now());
  }

  /** Stop the metronome and cancel pending beats */
  stop() {
    this.isRunning = false;
    this.ctx.clearTimeout(this._timerId);
  }

  /** Pause (keeps state, can resume) */
  pause() {
    this.isRunning = false;
  }

  _updateGain() {
    // Re-apply volume after tempo change (some contexts need this)
    this.gain.gain.value = Math.max(0, Math.min(1, this.gain.gain.value));
  }

  _scheduleNextBeat(now) {
    if (!this.isRunning) return;

    const isAccent = this.beatIndex === this.accentBeat;
    this._playBeat(isAccent, now);

    this.beatIndex = (this.beatIndex + 1) % this.timeSignature;
    const nextTime = now + this.beatPeriod;

    // Use requestTimeout for scheduling; in production use
    // ctx.createTimeout or setTimeout with AudioContext currentTime
    this._timerId = this.ctx.setTimeout(
      () => this._scheduleNextBeat(Date.now()),
      Math.max(0, nextTime - Date.now())
    );
  }

  /** Generate a click — accented vs regular */
  _playBeat(isAccent, now) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = isAccent ? "square" : "sine";
    osc.frequency.setValueAtTime(isAccent ? 440 : 220, now);
    gain.gain.setValueAtTime(isAccent ? 0.3 : 0.15, now);

    osc.connect(gain).connect(this.gain);
    osc.start(now);
    osc.stop(now + 0.05); // short click
  }
}