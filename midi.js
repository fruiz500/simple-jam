/* Simple Tracks — midi.js: control surfaces over Web MIDI (Chrome, Edge, Opera).
 * Copyright (C) 2026 Francisco Ruiz. GNU GPL v3 or later.
 *
 * Reads Control Change messages from every connected MIDI input and maps them to app
 * functions (assigned with MIDI Learn, kept in this browser), and lists MIDI outputs
 * that the backing band can be sent to.
 */
"use strict";
(() => {
const MAP_KEY = 'simple-tracks-midi-map';
const ENABLED_KEY = 'simple-tracks-midi-enabled';
const OUTPUT_KEY = 'simple-tracks-midi-output';
const BANK_KEY = 'simple-tracks-midi-bank';
const KEYS_KEY = 'simple-tracks-midi-keys';

// A full sweep of a controller knob or fader covers the tempos people actually play
const TEMPO_MIN = 60;
const TEMPO_MAX = 200;

// kind: 'knob' (value 0..127) or 'button' (acts when pressed: value goes to 64 or more)
const FUNCTIONS = [
  { id: 'tempo', label: `Tempo (${TEMPO_MIN}–${TEMPO_MAX} BPM)`, kind: 'knob' },
  { id: 'masterVolume', label: 'Master volume', kind: 'knob' },
  { id: 'reverb', label: 'Reverb amount', kind: 'knob' },
  { id: 'drumsVolume', label: 'Drums volume', kind: 'knob' },
  { id: 'bassVolume', label: 'Bass volume', kind: 'knob' },
  { id: 'chordsVolume', label: 'Chord parts volume', kind: 'knob' },
  { id: 'acmp', label: 'Keyboard accompaniment on / off', kind: 'button' },
  { id: 'play', label: 'Play', kind: 'button' },
  { id: 'stop', label: 'Stop', kind: 'button' },
  { id: 'playStop', label: 'Play / Stop', kind: 'button' },
  { id: 'intro', label: 'Intro (arm while stopped)', kind: 'button' },
  { id: 'ending', label: 'Ending (after this bar; arm while stopped)', kind: 'button' },
  { id: 'fill', label: 'Fill (next bar)', kind: 'button' },
  { id: 'varA', label: 'Variation A', kind: 'button' },
  { id: 'varB', label: 'Variation B', kind: 'button' },
  { id: 'varC', label: 'Variation C', kind: 'button' },
  { id: 'varD', label: 'Variation D', kind: 'button' },
  { id: 'followChart', label: 'Follow chart sections', kind: 'button' },
  { id: 'loop', label: 'Loop on / off', kind: 'button' },
  { id: 'transposeUp', label: 'Transpose +1', kind: 'button' },
  { id: 'transposeDown', label: 'Transpose −1', kind: 'button' },
  { id: 'tapTempo', label: 'Tap tempo', kind: 'button' }
];

let access = null;
let map = {};            // fnId -> { ch, cc }
let learning = null;     // fnId waiting for a control
const lastValue = new Map();
let onAction = () => {};
let onChange = () => {};
let lastMessage = '';
let onNote = () => {};
let lastNote = '';

const NOTE_LABELS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
function noteName(n) { return NOTE_LABELS[n % 12] + (Math.floor(n / 12) - 1); }

/* ---- Chord recognition from the notes held down (fingered style) ---- */
// Intervals above the root; earlier entries win when two names fit the same notes
const CHORD_SHAPES = [
  ['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]],
  ['6', [0, 4, 7, 9]], ['m6', [0, 3, 7, 9]], ['dim', [0, 3, 6]], ['m7b5', [0, 3, 6, 10]], ['dim7', [0, 3, 6, 9]],
  ['aug', [0, 4, 8]], ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['7sus4', [0, 5, 7, 10]],
  ['add9', [0, 2, 4, 7]], ['madd9', [0, 2, 3, 7]], ['9', [0, 2, 4, 7, 10]], ['maj9', [0, 2, 4, 7, 11]], ['m9', [0, 2, 3, 7, 10]],
  ['7b9', [0, 1, 4, 7, 10]], ['7#9', [0, 3, 4, 7, 10]], ['7#5', [0, 4, 8, 10]], ['7b5', [0, 4, 6, 10]],
  // fifth left out, as a left hand often does
  ['7', [0, 4, 10]], ['maj7', [0, 4, 11]], ['m7', [0, 3, 10]], ['9', [0, 2, 4, 10]], ['m', [0, 3]], ['', [0, 4]]
];

/** True when three or more different notes already make a complete chord (a known shape with
 * its third), so the band can change at once without waiting for more fingers. */
function isCompleteChord(notes) {
  const pcs = new Set(notes.map((n) => n % 12));
  if (pcs.size < 3) return false;
  for (const root of pcs) {
    for (const [, shape] of CHORD_SHAPES) {
      if (shape.length !== pcs.size || !(shape.includes(3) || shape.includes(4) || shape.includes(5) || shape.includes(2))) continue;
      const want = new Set(shape.map((x) => (x + root) % 12));
      if ([...pcs].every((pc) => want.has(pc))) return true;
    }
  }
  return false;
}

// Two keys, the same scheme as Simple Synth: the interval above the root names the chord. The root
// is the key that was already held (a key added to it colors that chord), or the lower key when
// both are struck together. From C: Db C, D Csus2, Eb Cm, E C, F Csus4, Gb Cdim, G C5,
// Ab Ab/C, A C6, Bb C7, B Cmaj7. Struck together, a fourth (C and the F above) is F5, like G below C.
const TWO_KEYS = ['', 'sus2', 'm', '', 'sus4', 'dim', '5', null, '6', '7', 'maj7'];

/** Chord symbol (e.g. "Dm7") for a list of MIDI notes, or '' when there is nothing to name.
 * One note is its major chord; two notes are read with TWO_KEYS (rootNote: the key held first, when
 * the other was added to it); three or more are recognized in any inversion. preferRoot (a pitch
 * class, e.g. the root of the chord already playing) wins when the notes can be named on it:
 * G C E A stays C6 rather than Am7. */
function recognizeChord(notes, rootNote, preferRoot) {
  const list = [...new Set(notes)].sort((a, b) => a - b);
  if (!list.length) return '';
  const bass = list[0] % 12;
  const pcs = new Set(list.map((n) => n % 12));
  if (pcs.size === 1) return NOTE_LABELS[bass];
  if (pcs.size === 2) {
    const added = Number.isInteger(rootNote) && pcs.has(rootNote % 12);
    const root = added ? rootNote % 12 : bass;
    const other = [...pcs].find((x) => x !== root);
    const gap = (other - root + 12) % 12;
    if (gap === 8) return NOTE_LABELS[other] + '/' + NOTE_LABELS[root]; // the major chord on the upper key, over the root
    if (gap === 5 && !added) return NOTE_LABELS[other] + '5';
    if (gap === 1) return NOTE_LABELS[root];
    return NOTE_LABELS[root] + TWO_KEYS[gap - 1];
  }
  const candidates = [];
  for (const root of pcs) {
    for (let i = 0; i < CHORD_SHAPES.length; i++) {
      const [name, shape] = CHORD_SHAPES[i];
      const want = new Set(shape.map((x) => (x + root) % 12));
      if (want.size !== pcs.size) continue;
      let same = true;
      for (const pc of pcs) if (!want.has(pc)) { same = false; break; }
      if (same) candidates.push({ root, name, rank: i + (root === preferRoot ? -1000 : 0) + (root === bass ? 0 : 100) });
    }
  }
  if (candidates.length) {
    candidates.sort((x, y) => x.rank - y.rank);
    return NOTE_LABELS[candidates[0].root] + candidates[0].name;
  }
  // No exact name: the preferred root if it is among the notes (else the lowest note), minor if
  // it has a minor third, 7 if it has a flat seventh
  const r = Number.isInteger(preferRoot) && pcs.has(preferRoot) ? preferRoot : bass;
  const has = (iv) => pcs.has((r + iv) % 12);
  let q = has(3) && !has(4) ? 'm' : '';
  if (has(10)) q += '7';
  else if (has(11) && q === '') q += 'maj7';
  return NOTE_LABELS[r] + q;
}

function loadMap() {
  try {
    map = JSON.parse(localStorage.getItem(MAP_KEY) || '{}') || {};
  } catch (_e) {
    map = {};
  }
}

function saveMap() {
  try { localStorage.setItem(MAP_KEY, JSON.stringify(map)); } catch (_e) {}
}

function supported() {
  return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
}

function inputNames() {
  if (!access) return [];
  return [...access.inputs.values()].filter((i) => i.state !== 'disconnected').map((i) => i.name || 'MIDI input');
}

function outputs() {
  if (!access) return [];
  return [...access.outputs.values()].filter((o) => o.state !== 'disconnected');
}

function handleMessage(e) {
  const [status, d1, d2] = e.data;
  const type = status & 0xf0;
  const ch = status & 0x0f;
  if (type === 0x90 || type === 0x80) {
    const on = type === 0x90 && d2 > 0;
    if (on) lastNote = `${noteName(d1)} on channel ${ch + 1}`;
    if (!learning) onNote({ on, ch, note: d1, vel: d2 });
    onChange();
    return;
  }
  if (type !== 0xb0) return; // the rest (pitch bend, aftertouch…) is ignored
  lastMessage = `CC ${d1} = ${d2} (channel ${ch + 1})`;

  if (learning) {
    for (const id of Object.keys(map)) {
      if (map[id].ch === ch && map[id].cc === d1) delete map[id];
    }
    map[learning] = { ch, cc: d1 };
    learning = null;
    saveMap();
    onChange();
    return;
  }

  const key = ch * 128 + d1;
  const prev = lastValue.has(key) ? lastValue.get(key) : 0;
  lastValue.set(key, d2);
  for (const fn of FUNCTIONS) {
    const m = map[fn.id];
    if (!m || m.ch !== ch || m.cc !== d1) continue;
    if (fn.kind === 'knob') onAction(fn.id, d2);
    else if (d2 >= 64 && prev < 64) onAction(fn.id, d2);
  }
  onChange();
}

function attachInputs() {
  if (!access) return;
  for (const input of access.inputs.values()) input.onmidimessage = handleMessage;
}

async function enable() {
  if (!supported()) throw new Error('This browser has no Web MIDI. Use Chrome, Edge or Opera on a computer.');
  access = await navigator.requestMIDIAccess({ sysex: false });
  attachInputs();
  access.onstatechange = () => { attachInputs(); onChange(); };
  try { localStorage.setItem(ENABLED_KEY, '1'); } catch (_e) {}
  onChange();
}

function wasEnabled() {
  try { return localStorage.getItem(ENABLED_KEY) === '1'; } catch (_e) { return false; }
}

loadMap();

window.SimpleTracksMidi = {
  FUNCTIONS,
  supported,
  enable,
  wasEnabled,
  isEnabled: () => Boolean(access),
  inputNames,
  lastMessage: () => lastMessage,
  lastNote: () => lastNote,
  noteName,
  recognizeChord,
  isCompleteChord,
  TEMPO_MIN,
  TEMPO_MAX,
  onNote: (fn) => { onNote = fn; },
  // Which keys play the band's chords: a channel (0 = any) and an optional split (-1 = none):
  // only notes at or below the split count
  getKeys: () => {
    try {
      const k = JSON.parse(localStorage.getItem(KEYS_KEY) || 'null');
      if (k) return { channel: k.channel | 0, split: Number.isInteger(k.split) ? k.split : 54 };
    } catch (_e) {}
    return { channel: 0, split: 54 };
  },
  setKeys: (k) => { try { localStorage.setItem(KEYS_KEY, JSON.stringify(k)); } catch (_e) {} },
  getMap: () => map,
  learn: (id) => { learning = id; onChange(); },
  learningId: () => learning,
  cancelLearn: () => { learning = null; onChange(); },
  clear: (id) => { delete map[id]; saveMap(); onChange(); },
  clearAll: () => { map = {}; saveMap(); onChange(); },
  outputs,
  getBank: () => {
    try {
      const b = JSON.parse(localStorage.getItem(BANK_KEY) || 'null');
      if (b) return { msb: b.msb | 0, lsb: b.lsb | 0, useStyle: Boolean(b.useStyle) };
    } catch (_e) {}
    return { msb: 0, lsb: 0, useStyle: false };
  },
  setBank: (b) => { try { localStorage.setItem(BANK_KEY, JSON.stringify(b)); } catch (_e) {} },
  selectedOutputName: () => { try { return localStorage.getItem(OUTPUT_KEY) || ''; } catch (_e) { return ''; } },
  selectOutput: (name) => { try { localStorage.setItem(OUTPUT_KEY, name || ''); } catch (_e) {} onChange(); },
  outputByName: (name) => outputs().find((o) => o.name === name) || null,
  onAction: (fn) => { onAction = fn; },
  onChange: (fn) => { onChange = fn; },
  // for tests: feed a raw message
  _receive: (bytes) => handleMessage({ data: bytes })
};
})();
