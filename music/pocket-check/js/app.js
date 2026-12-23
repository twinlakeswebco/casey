//! Pocket Check main app logic — DOM, audio engine, analysis, UI, scoring, and local storage
//! Code by Twin Lakes Web Co.

import { Metronome } from './audio.js';
import { TimingAnalyzer } from './timing.js';
import { calculateScore } from './scoring.js';

const tapArea = document.getElementById('tapArea');
const feedback = document.getElementById('tapFeedback');
const difficultySelect = document.getElementById('difficultySelect');
const tempoSlider = document.getElementById('tempoSlider');
const tempoValue = document.getElementById('tempoValue');
const silenceDurationRow = document.getElementById('silenceDurationRow');
const silenceValue = document.getElementById('silenceValue');
const metronomeIndicator = document.getElementById('metronomeIndicator');
const gameArea = document.querySelector('.game-area');

/** Global state */
let metronome;
let analyzer;
let isChallengeActive = false;
let startTime = 0;
let expectedTimestamps = [];
let tapTimestamps = [];

/** Difficulty presets: beats, silent duration (ms), audible count */
const difficultyPresets = {
  beginner: { beats: 16, silentMs: 10000, audibleCount: 4 },
  intermediate: { beats: 8, silentMs: 20000, audibleCount: 4 },
  advanced: { beats: 4, silentMs: 30000, audibleCount: 2 },
  expert: { beats: 4, silentMs: 60000, audibleCount: 2 },
};

/** Initialize the app */
function init() {
  metronome = new Metronome();
  analyzer = new TimingAnalyzer(120);

  bindUIEvents();
  updateSilenceDurationUI('beginner');

  // Prevent spacebar from scrolling the page
  document.body.addEventListener('keydown', preventSpaceScroll, { passive: false });
}

/** Bind UI controls */
function bindUIEvents() {
  // Difficulty selector
  difficultySelect.addEventListener('change', (e) => {
    const diff = e.target.value;
    updateSilenceDurationUI(diff);
    if (isChallengeActive) resetChallenge();
  });

  // Tempo slider
  tempoSlider.addEventListener('input', (e) => {
    const bpm = parseInt(e.target.value);
    tempoValue.textContent = bpm;
    if (metronome) metronome.setTempo(bpm);
  });

  // Tap area — pointer events support touch + mouse without duplicates
  tapArea.addEventListener('pointerdown', handleTap);
  tapArea.addEventListener('pointerup', () => {
    if (tapArea.classList.contains('tapping')) {
      tapArea.classList.remove('tapping');
    }
  });
  tapArea.addEventListener('pointerleave', () => {
    tapArea.classList.remove('tapping');
  });
}

/** Map difficulty to silence duration UI */
function updateSilenceDurationUI(diff) {
  const preset = difficultyPresets[diff] || difficultyPresets.beginner;
  silenceDurationRow.style.display = 'flex';
  silenceValue.textContent = preset.silentMs / 1000;

  // Set metronome accent on first beat
  if (metronome) {
    metronome.setAccentBeat(0);
  }
}

/** Reset challenge state */
function resetChallenge() {
  isChallengeActive = false;
  metronome.stop();
  tapArea.classList.remove('tapping', 'tap-correct', 'tap-early', 'tap-late', 'game-over');
  feedback.style.opacity = 0;
  tapTimestamps = [];
  expectedTimestamps = [];
}

/** Start a new challenge */
function startChallenge() {
  if (isChallengeActive) return;

  const diff = difficultySelect.value;
  const preset = difficultyPresets[diff];

  // Reset analyzer state
  analyzer.reset(120);
  tapTimestamps = [];
  expectedTimestamps = [];

  // Set up expected beat timestamps
  const bpm = parseInt(tempoSlider.value);
  const intervalMs = (60 / bpm) * 1000;
  metronome.setTempo(bpm);

  // Generate expected beat times: first beat + intervals
  // For N beats, we have N intervals between them, so (N+1) expected positions
  // Actually, for N audible beats, we expect N tap timestamps
  expectedTimestamps = [];
  for (let i = 0; i < preset.beats; i++) {
    const time = startTime + i * intervalMs;
    expectedTimestamps.push(time);
  }

  // Visual reset
  gameArea.classList.remove('game-over');
  tapArea.classList.remove('tapping', 'tap-correct', 'tap-early', 'tap-late');

  // Start the metronome (user gesture required for iOS)
  startTime = performance.now();
  metronome.start();

  // Phase 1: Audible metronome plays for the specified beats
  // Phase 2: Metronome stops, silent interval begins

  const audibleDur = preset.beats * intervalMs;
  const silentDur = preset.silentMs;

  // Stop metronome after audible portion — enters silent phase
  setTimeout(() => {
    if (isChallengeActive) {
      metronome.stop();
      // Phase 2: Wait for silent duration, then end challenge
      setTimeout(() => {
        if (isChallengeActive) endChallenge();
      }, silentDur);
    }
  }, audibleDur);
}

/** Handle tap — pointer or keyboard */
function handleTap() {
  if (!isChallengeActive) {
    // Start the challenge on first user gesture
    startChallenge();
    return;
  }

  const now = performance.now();

  // Visual feedback
  tapArea.classList.add('tapping');
  setTimeout(() => tapArea.classList.remove('tapping'), 150);

  // Record tap timestamp
  tapTimestamps.push(now);

  // Visual cue based on deviation from expected
  const beatIndex = tapTimestamps.length - 1;
  const expected = expectedTimestamps[beatIndex];
  if (expected === undefined) return;

  const deviation = now - expected;
  if (Math.abs(deviation) < 10) {
    tapArea.classList.add('tap-correct');
  } else if (deviation < 0) {
    tapArea.classList.add('tap-early');
  } else {
    tapArea.classList.add('tap-late');
  }
}

/** End the challenge and show results */
function endChallenge() {
  if (!isChallengeActive) return;

  isChallengeActive = false;
  metronome.stop();

  // Set analyzer data
  analyzer.setExpectedBeats(expectedTimestamps);
  analyzer.tapTimestamps = tapTimestamps;
  const analysis = analyzer.analyze();
  const score = calculateScore(analysis);

  // Show results
  showResults(analysis, score);

  tapArea.classList.add('game-over');
}

/** Display results screen */
function showResults(analysis, score) {
  const avgDev = analysis.averageDeviation.toFixed(1);
  const consistency = analysis.consistency.toFixed(0);
  const tendency = analysis.tendency;

  // Calculate actual average BPM from tap intervals
  let actualBPM = 0;
  if (tapTimestamps.length >= 2) {
    const totalDuration = tapTimestamps[tapTimestamps.length - 1] - tapTimestamps[0];
    const numIntervals = tapTimestamps.length - 1;
    const intervalSec = totalDuration / 1000;
    if (intervalSec > 0) {
      actualBPM = (numIntervals / intervalSec) * 60;
    }
  }

  const html = `
    <div class="results-screen">
      <h2>Challenge Complete</h2>
      <p>Target BPM: ${tempoSlider.value}</p>
      <p>Actual average BPM: ${actualBPM.toFixed(1)}</p>
      <p>Average timing deviation: ${avgDev} ms</p>
      <p>Consistency: ${consistency}%</p>
      <p>Tendency: ${tendency}</p>
      <p>Missed beats: ${analysis.missedBeats}</p>
      <p>Extra beats: ${analysis.extraBeats}</p>
      <p class="score">Pocket Score: ${score}/100</p>
      <button id="playAgain">Play Again</button>
      <button id="changeSettings">Change Settings</button>
    </div>
  `;

  gameArea.innerHTML = html;

  document.getElementById('playAgain').addEventListener('click', () => {
    resetChallenge();
    init();
    startChallenge();
  });

  document.getElementById('changeSettings').addEventListener('click', () => {
    resetChallenge();
    // Could show a settings overlay here
  });
}

/** Prevent spacebar from scrolling the page */
function preventSpaceScroll(e) {
  if (e.code === 'Space') {
    e.preventDefault();
  }
}

init();