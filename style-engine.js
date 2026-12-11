/*
 * Simple Tracks — style-engine.js
 * Copyright (C) 2026 Francisco Ruiz
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

(function () {
'use strict';


const GM_PROGRAMS = [
  'Acoustic Grand Piano', 'Bright Acoustic Piano', 'Electric Grand Piano', 'Honky-tonk Piano',
  'Electric Piano 1', 'Electric Piano 2', 'Harpsichord', 'Clavinet',
  'Celesta', 'Glockenspiel', 'Music Box', 'Vibraphone',
  'Marimba', 'Xylophone', 'Tubular Bells', 'Dulcimer',
  'Drawbar Organ', 'Percussive Organ', 'Rock Organ', 'Church Organ',
  'Reed Organ', 'Accordion', 'Harmonica', 'Tango Accordion',
  'Acoustic Guitar (nylon)', 'Acoustic Guitar (steel)', 'Electric Guitar (jazz)', 'Electric Guitar (clean)',
  'Electric Guitar (muted)', 'Overdriven Guitar', 'Distortion Guitar', 'Guitar Harmonics',
  'Acoustic Bass', 'Electric Bass (finger)', 'Electric Bass (pick)', 'Fretless Bass',
  'Slap Bass 1', 'Slap Bass 2', 'Synth Bass 1', 'Synth Bass 2',
  'Violin', 'Viola', 'Cello', 'Contrabass',
  'Tremolo Strings', 'Pizzicato Strings', 'Orchestral Harp', 'Timpani',
  'String Ensemble 1', 'String Ensemble 2', 'Synth Strings 1', 'Synth Strings 2',
  'Choir Aahs', 'Voice Oohs', 'Synth Choir', 'Orchestra Hit',
  'Trumpet', 'Trombone', 'Tuba', 'Muted Trumpet',
  'French Horn', 'Brass Section', 'Synth Brass 1', 'Synth Brass 2',
  'Soprano Sax', 'Alto Sax', 'Tenor Sax', 'Baritone Sax',
  'Oboe', 'English Horn', 'Bassoon', 'Clarinet',
  'Piccolo', 'Flute', 'Recorder', 'Pan Flute',
  'Blown Bottle', 'Shakuhachi', 'Whistle', 'Ocarina',
  'Lead 1 (square)', 'Lead 2 (sawtooth)', 'Lead 3 (calliope)', 'Lead 4 (chiff)',
  'Lead 5 (charang)', 'Lead 6 (voice)', 'Lead 7 (fifths)', 'Lead 8 (bass + lead)',
  'Pad 1 (new age)', 'Pad 2 (warm)', 'Pad 3 (polysynth)', 'Pad 4 (choir)',
  'Pad 5 (bowed)', 'Pad 6 (metallic)', 'Pad 7 (halo)', 'Pad 8 (sweep)',
  'FX 1 (rain)', 'FX 2 (soundtrack)', 'FX 3 (crystal)', 'FX 4 (atmosphere)',
  'FX 5 (brightness)', 'FX 6 (goblins)', 'FX 7 (echoes)', 'FX 8 (sci-fi)',
  'Sitar', 'Banjo', 'Shamisen', 'Koto',
  'Kalimba', 'Bagpipe', 'Fiddle', 'Shanai',
  'Tinkle Bell', 'Agogo', 'Steel Drums', 'Woodblock',
  'Taiko Drum', 'Melodic Tom', 'Synth Drum', 'Reverse Cymbal',
  'Guitar Fret Noise', 'Breath Noise', 'Seashore', 'Bird Tweet',
  'Telephone Ring', 'Helicopter', 'Applause', 'Gunshot'
];

const KEY_ROOTS = [
  { pc: 0, label: 'C', majorFlat: false, minorFlat: true },
  { pc: 1, label: 'Db', majorFlat: true, minorFlat: false },
  { pc: 2, label: 'D', majorFlat: false, minorFlat: true },
  { pc: 3, label: 'Eb', majorFlat: true, minorFlat: true },
  { pc: 4, label: 'E', majorFlat: false, minorFlat: false },
  { pc: 5, label: 'F', majorFlat: true, minorFlat: true },
  { pc: 6, label: 'F#/Gb', majorFlat: true, minorFlat: false },
  { pc: 7, label: 'G', majorFlat: false, minorFlat: true },
  { pc: 8, label: 'Ab', majorFlat: true, minorFlat: false },
  { pc: 9, label: 'A', majorFlat: false, minorFlat: false },
  { pc: 10, label: 'Bb', majorFlat: true, minorFlat: true },
  { pc: 11, label: 'B', majorFlat: false, minorFlat: false }
];

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const NOTE_NAMES_NEUTRAL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

const NOTE_TO_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
const MIDI_KEY_SF_MAJOR = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
const MIDI_KEY_SF_MINOR = [-3, 4, -1, -6, 1, -4, 3, -2, 5, 0, -5, 2];

function mod12(n) {
  return ((n % 12) + 12) % 12;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/* =========================================================================
 * Meter Helpers (all timing is in quarter-note beats)
 * ========================================================================= */

function getMeterInfo(timeSig) {
  const num = (timeSig && timeSig[0]) || 4;
  const den = (timeSig && timeSig[1]) || 4;
  const quarterBeatsPerBar = (num * 4) / den;
  const compound = den === 8 && num % 3 === 0 && num >= 6;
  let clickCount;
  let clickSpacing;
  if (compound) {
    clickCount = num / 3;           // 6/8 -> 2 dotted-quarter clicks
    clickSpacing = 1.5;
  } else if (den === 8) {
    clickCount = num;               // 5/8, 7/8 -> eighth-note clicks
    clickSpacing = 0.5;
  } else {
    clickCount = num;
    clickSpacing = 4 / den;
  }
  const maxSlots = clamp(clickCount, 1, 4);
  return { num, den, quarterBeatsPerBar, clickCount, clickSpacing, maxSlots, compound };
}

/**
 * Start offsets (in quarter beats) of each chord slot in a bar.
 * Follows lead-sheet convention: three chords in 4/4 are 2 + 1 + 1 beats,
 * two chords in 3/4 are 2 + 1 beats; otherwise the bar is split evenly.
 */
function getSlotStarts(slotCount, timeSig) {
  const meter = getMeterInfo(timeSig);
  const n = Math.max(1, slotCount | 0);
  const len = meter.quarterBeatsPerBar;
  if (n === 1) return [0];
  if (meter.den === 4 && meter.num === 4 && n === 3) return [0, 2, 3];
  if (meter.den === 4 && meter.num === 3 && n === 2) return [0, 2];
  const starts = [];
  for (let i = 0; i < n; i++) starts.push((len * i) / n);
  return starts;
}

/** Relative widths of each slot (for drawing the bar to match the timing). */
function getSlotWeights(slotCount, timeSig) {
  const meter = getMeterInfo(timeSig);
  const starts = getSlotStarts(slotCount, timeSig);
  return starts.map((st, i) => (i + 1 < starts.length ? starts[i + 1] : meter.quarterBeatsPerBar) - st);
}

function preferFlatsForKey(keyPc, mode = 'major') {
  const pc = mod12(keyPc);
  if (mode === 'minor') {
    return pc === 2 || pc === 7 || pc === 0 || pc === 5 || pc === 10 || pc === 3;
  }
  return pc === 5 || pc === 10 || pc === 3 || pc === 8 || pc === 1 || pc === 6;
}

function isNeutralKey(keyPc, mode = 'major') {
  const pc = mod12(keyPc);
  return (mode === 'major' && pc === 0) || (mode === 'minor' && pc === 9);
}

function pitchClassToName(pc, useFlats = false, neutral = false) {
  const idx = mod12(pc);
  if (neutral) return NOTE_NAMES_NEUTRAL[idx];
  return useFlats ? NOTE_NAMES_FLAT[idx] : NOTE_NAMES_SHARP[idx];
}

function getEffectiveKey(keyPc, mode = 'major', transpose = 0) {
  const pc = mod12((keyPc || 0) + (transpose || 0));
  const useFlats = preferFlatsForKey(pc, mode);
  const neutral = isNeutralKey(pc, mode);
  let rootName;
  if (pc === 6) {
    rootName = mode === 'minor' ? 'F#' : (useFlats ? 'Gb' : 'F#');
  } else if (pc === 1 && mode === 'minor') {
    rootName = 'C#';
  } else if (pc === 8 && mode === 'minor') {
    rootName = 'G#';
  } else {
    rootName = pitchClassToName(pc, useFlats, neutral);
  }
  const label = mode === 'minor' ? `${rootName} Minor` : `${rootName} Major`;
  return { pc, mode, rootName, label, useFlats, neutral };
}

function parseNoteName(str) {
  if (!str || typeof str !== 'string') return null;
  const m = /^([A-Ga-g])([#♯b♭]{0,2})$/.exec(str.trim());
  if (!m) return null;
  let pc = NOTE_TO_PC[m[1].toUpperCase()];
  for (const ch of m[2]) {
    if (ch === '#' || ch === '♯') pc += 1;
    else if (ch === 'b' || ch === '♭') pc -= 1;
  }
  return mod12(pc);
}

/* =========================================================================
 * Chord Symbol & Slash-Chord Parser
 * ========================================================================= */

function parseChordSymbol(rawInput) {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  if (trimmed === '%' || trimmed === '/') {
    return { type: 'repeat', raw: '%' };
  }

  const upper = trimmed.toUpperCase().replace(/\s+/g, '');
  if (upper === 'N.C.' || upper === 'NC' || upper === 'N.C' || upper === 'NOCHORD') {
    return { type: 'nc', raw: 'N.C.' };
  }

  let mainPart = trimmed;
  let bassPart = null;
  const slashMatch = /^(.*)\/([A-Ga-g][#♯b♭]?)$/.exec(trimmed);
  if (slashMatch) {
    mainPart = slashMatch[1].trim();
    bassPart = slashMatch[2].trim();
  }

  const rootMatch = /^([A-Ga-g])([#♯b♭]?)(.*)$/.exec(mainPart);
  if (!rootMatch) return null;

  const rootStr = rootMatch[1].toUpperCase() + rootMatch[2].replace('♯', '#').replace('♭', 'b');
  const root = parseNoteName(rootStr);
  if (root === null) return null;

  let bass = null;
  let bassStr = null;
  if (bassPart) {
    bassStr = bassPart[0].toUpperCase() + bassPart.slice(1).replace('♯', '#').replace('♭', 'b');
    bass = parseNoteName(bassStr);
    if (bass === null) return null;
  }

  const rawQuality = rootMatch[3].trim();
  const qNorm = normalizeQuality(rawQuality);
  const spec = analyzeChordQuality(qNorm);
  if (!spec) return null;

  return {
    type: 'chord',
    raw: trimmed,
    root,
    rootStr,
    bass,
    bassStr,
    qualityRaw: rawQuality,
    qualityNorm: qNorm,
    ...spec
  };
}

function normalizeQuality(q) {
  let s = q.replace(/\s+/g, '');
  // A bare triangle means a major seventh (CΔ = Cmaj7); with a number it means maj + number
  s = s.replace(/[Δ△](?![0-9])/g, 'maj7');
  s = s.replace(/[Δ△]/g, 'maj');
  // Half-diminished: Cø and Cø7 are both m7b5
  s = s.replace(/ø7?/g, 'm7b5');
  s = s.replace(/°/g, 'dim');
  s = s.replace(/[−–]/g, '-');
  if (s.startsWith('-')) s = 'm' + s.slice(1);
  if (/^o(7|$)/.test(s)) s = 'dim' + s.slice(1);
  // "mi" is a common minor spelling (Cmi7, Cmi)
  if (/^mi(?!n)/.test(s)) s = 'm' + s.slice(2);
  // Lead-sheet "C2" means add2/add9
  if (s === '2') s = 'add9';
  return s;
}

function analyzeChordQuality(q) {
  let third = 4;
  let fifth = 7;
  let seventh = null;
  let sixth = null;
  let ninth = null;
  let eleventh = null;
  let thirteenth = null;
  let isPower = false;
  let isAlt = false;
  let isSus2 = false;
  let isSus4 = false;
  let isMinor = false;
  let isDim = false;
  let isAug = false;

  const rest = q;

  if (rest === '' || rest === 'maj' || rest === 'M') {
    // Major triad
  } else if (rest === '5') {
    isPower = true;
    third = 7;
  } else if (rest === 'm' || rest === 'min') {
    isMinor = true;
    third = 3;
  } else if (rest === 'dim') {
    isDim = true;
    isMinor = true;
    third = 3;
    fifth = 6;
  } else if (rest === 'dim7') {
    isDim = true;
    isMinor = true;
    third = 3;
    fifth = 6;
    seventh = 9;
  } else if (rest === 'aug' || rest === '+') {
    isAug = true;
    fifth = 8;
  } else if (rest === 'sus2') {
    isSus2 = true;
    third = 2;
  } else if (rest === 'sus4' || rest === 'sus') {
    isSus4 = true;
    third = 5;
  } else if (rest === '6') {
    sixth = 9;
    seventh = 9;
  } else if (rest === 'm6' || rest === 'min6') {
    isMinor = true;
    third = 3;
    sixth = 9;
    seventh = 9;
  } else if (rest === '6/9' || rest === '69') {
    sixth = 9;
    seventh = 9;
    ninth = 2;
  } else if (rest === 'm6/9' || rest === 'm69') {
    isMinor = true;
    third = 3;
    sixth = 9;
    seventh = 9;
    ninth = 2;
  } else if (rest === 'add9' || rest === 'add2') {
    ninth = 2;
  } else if (rest === 'madd9' || rest === 'minadd9' || rest === 'm(add9)') {
    isMinor = true;
    third = 3;
    ninth = 2;
  } else if (rest === 'add11' || rest === 'add4') {
    eleventh = 5;
  } else if (rest === '7alt' || rest === 'alt') {
    seventh = 10;
    fifth = 8;
    ninth = 1;
    thirteenth = 8;
    isAlt = true;
  } else {
    let p = rest;

    if (/^(min|m)(?![aA])/.test(p)) {
      isMinor = true;
      third = 3;
      p = p.replace(/^(min|m)/, '');
    } else if (/^dim/.test(p)) {
      isDim = true;
      isMinor = true;
      third = 3;
      fifth = 6;
      p = p.slice(3);
    } else if (/^(aug|\+)/.test(p)) {
      isAug = true;
      fifth = 8;
      p = p.replace(/^(aug|\+)/, '');
    }

    const majMatch = /^\(?(maj|M)(7|9|11|13)?\)?/.exec(p);
    if (majMatch) {
      seventh = 11;
      const ext = majMatch[2];
      if (ext === '9') ninth = 2;
      else if (ext === '11') { ninth = 2; eleventh = 5; }
      else if (ext === '13') { ninth = 2; thirteenth = 9; }
      p = p.slice(majMatch[0].length);
    } else {
      const numMatch = /^(dom)?(13|11|9|7|6)/.exec(p);
      if (numMatch) {
        const num = numMatch[2];
        if (num === '6') {
          sixth = 9;
          seventh = 9;
        } else if (num === '7') {
          seventh = isDim ? 9 : 10;
        } else if (num === '9') {
          seventh = isDim ? 9 : 10;
          ninth = 2;
        } else if (num === '11') {
          seventh = 10;
          ninth = 2;
          eleventh = 5;
        } else if (num === '13') {
          seventh = 10;
          ninth = 2;
          thirteenth = 9;
        }
        p = p.slice(numMatch[0].length);
      }
    }

    const modStr = p.replace(/[(),]/g, '');
    let idx = 0;
    let safety = 0;
    while (idx < modStr.length && safety++ < 20) {
      const sub = modStr.slice(idx);
      let m;
      if ((m = /^sus4|^sus(?!2)/.exec(sub))) {
        isSus4 = true;
        third = 5;
        idx += m[0].length;
      } else if ((m = /^sus2/.exec(sub))) {
        isSus2 = true;
        third = 2;
        idx += m[0].length;
      } else if ((m = /^b5|^-5/.exec(sub))) {
        fifth = 6;
        idx += m[0].length;
      } else if ((m = /^#5|^\+5|^\+/.exec(sub))) {
        fifth = 8;
        isAug = true;
        idx += m[0].length;
      } else if ((m = /^b9|^-9/.exec(sub))) {
        ninth = 1;
        idx += m[0].length;
      } else if ((m = /^#9|^\+9/.exec(sub))) {
        ninth = 3;
        idx += m[0].length;
      } else if ((m = /^#11|^\+11/.exec(sub))) {
        eleventh = 6;
        idx += m[0].length;
      } else if ((m = /^b13|^-13/.exec(sub))) {
        thirteenth = 8;
        fifth = 8;
        idx += m[0].length;
      } else if ((m = /^add9|^add2/.exec(sub))) {
        ninth = 2;
        idx += m[0].length;
      } else if ((m = /^add11|^add4/.exec(sub))) {
        eleventh = 5;
        idx += m[0].length;
      } else if ((m = /^add13|^add6/.exec(sub))) {
        thirteenth = 9;
        idx += m[0].length;
      } else if ((m = /^alt/.exec(sub))) {
        isAlt = true;
        fifth = 8;
        ninth = 1;
        thirteenth = 8;
        if (seventh === null) seventh = 10;
        idx += m[0].length;
      } else if ((m = /^\/9/.exec(sub))) {
        ninth = 2;
        idx += m[0].length;
      } else if ((m = /^no3/.exec(sub))) {
        third = 7;
        idx += m[0].length;
      } else if ((m = /^no5/.exec(sub))) {
        idx += m[0].length;
      } else {
        return null;
      }
    }
  }

  const tones = new Set([0]);
  if (!isPower) tones.add(third);
  tones.add(fifth);
  if (seventh !== null) tones.add(seventh);
  if (sixth !== null) tones.add(sixth);
  if (ninth !== null) tones.add(ninth);
  if (eleventh !== null) tones.add(eleventh);
  if (thirteenth !== null) tones.add(thirteenth);

  let chordScale;
  if (isAlt) chordScale = [0, 1, 3, 4, 6, 8, 10];
  else if (isDim) chordScale = [0, 2, 3, 5, 6, 8, 9, 11];
  else if (isMinor && fifth === 6) chordScale = [0, 2, 3, 5, 6, 8, 10];
  else if (isMinor && seventh === 11) chordScale = [0, 2, 3, 5, 7, 9, 11];
  else if (isMinor) chordScale = [0, 2, 3, 5, 7, 9, 10];
  else if (eleventh === 6 && seventh === 10) chordScale = [0, 2, 4, 6, 7, 9, 10];
  else if (eleventh === 6) chordScale = [0, 2, 4, 6, 7, 9, 11];
  else if (ninth === 1 || ninth === 3) chordScale = [0, 1, 3, 4, 6, 7, 9, 10];
  else if (isAug) chordScale = [0, 2, 4, 6, 8, 10];
  else if (seventh === 10 || isSus4) chordScale = [0, 2, 4, 5, 7, 9, 10];
  else chordScale = [0, 2, 4, 5, 7, 9, 11];

  return {
    third, fifth, seventh, sixth, ninth, eleventh, thirteenth,
    isPower, isMinor, isDim, isAug, isSus2, isSus4, isAlt,
    tones: Array.from(tones).sort((a, b) => a - b),
    chordScale
  };
}

function transposeChordSymbol(raw, transpose, effectiveKey) {
  const parsed = parseChordSymbol(raw);
  if (!parsed) return raw || '';
  if (parsed.type === 'repeat' || parsed.type === 'nc') return parsed.raw;
  if (!transpose) return parsed.raw;

  const useFlats = effectiveKey ? effectiveKey.useFlats : false;
  const neutral = effectiveKey ? effectiveKey.neutral : false;
  const newRootStr = pitchClassToName(mod12(parsed.root + transpose), useFlats, neutral);
  let out = newRootStr + parsed.qualityRaw;
  if (parsed.bass !== null) {
    out += '/' + pitchClassToName(mod12(parsed.bass + transpose), useFlats, neutral);
  }
  return out;
}

function formatChordDisplay(raw, transpose = 0, effectiveKey = null) {
  const parsed = parseChordSymbol(raw);
  if (!parsed) {
    return { rootText: raw || '', qualityText: '', bassText: '', fullText: raw || '', isSpecial: false, valid: false };
  }
  if (parsed.type === 'repeat' || parsed.type === 'nc') {
    return { rootText: parsed.raw, qualityText: '', bassText: '', fullText: parsed.raw, isSpecial: true, valid: true };
  }

  const useFlats = effectiveKey ? effectiveKey.useFlats : false;
  const neutral = effectiveKey ? effectiveKey.neutral : false;
  const rootText = transpose
    ? pitchClassToName(mod12(parsed.root + transpose), useFlats, neutral)
    : parsed.rootStr;
  const bassText = parsed.bass !== null
    ? (transpose ? pitchClassToName(mod12(parsed.bass + transpose), useFlats, neutral) : parsed.bassStr)
    : '';
  const qualityText = parsed.qualityRaw;
  const fullText = rootText + qualityText + (bassText ? '/' + bassText : '');
  return { rootText, qualityText, bassText, fullText, isSpecial: false, valid: true };
}

/* =========================================================================
 * Key-Aware Chord Pitch Realization Engine
 * ========================================================================= */

function getKeyScalePitchClasses(keyPc, mode) {
  const base = mode === 'minor' ? MINOR_SCALE : MAJOR_SCALE;
  const set = new Set();
  for (const iv of base) set.add(mod12(keyPc + iv));
  return set;
}

function snapToBestScaleDegree(targetInterval, chord, songKeySet) {
  const candidates = chord.chordScale;
  let best = candidates[0];
  let bestScore = Infinity;
  for (const iv of candidates) {
    let dist = Math.abs(iv - targetInterval);
    if (dist > 6) dist = 12 - dist;
    const pc = mod12(chord.root + iv);
    const score = dist + (songKeySet.has(pc) ? -0.45 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = iv;
    }
  }
  return best;
}

function realizeChordForTrack(
  midiNote,
  sourceRoot,
  sourceQuality,
  chord,
  role,
  trackMedian,
  songKeyPc,
  songKeyMode,
  chordVoiceContext = null
) {
  if (role === 'drums') return midiNote;

  const sRoot = mod12(sourceRoot || 0);
  const relSemi = mod12(midiNote - sRoot);
  const srcIsMinor = sourceQuality === 'min' || sourceQuality === 'm' || sourceQuality === 'm7';
  const songKeySet = getKeyScalePitchClasses(songKeyPc || 0, songKeyMode || 'major');

  if (role === 'bass') {
    const bassAnchor = chord.bass !== null ? chord.bass : chord.root;
    let targetPc;

    if (relSemi === 0) {
      targetPc = bassAnchor;
    } else if ((!srcIsMinor && relSemi === 4) || (srcIsMinor && relSemi === 3)) {
      targetPc = mod12(chord.root + chord.third);
    } else if (relSemi === 7) {
      targetPc = mod12(chord.root + chord.fifth);
    } else if (relSemi === 10 || relSemi === 11) {
      if (chord.seventh !== null) {
        targetPc = mod12(chord.root + chord.seventh);
      } else {
        targetPc = mod12(chord.root + snapToBestScaleDegree(relSemi, chord, songKeySet));
      }
    } else if (relSemi === 2 || relSemi === 5 || relSemi === 9) {
      targetPc = mod12(chord.root + snapToBestScaleDegree(relSemi, chord, songKeySet));
    } else {
      targetPc = mod12(chord.root + relSemi);
    }

    const refMedian = clamp(trackMedian || 40, 34, 48);
    const idealPitch = refMedian + (midiNote - refMedian);
    let candidate = Math.round((idealPitch - targetPc) / 12) * 12 + targetPc;
    while (candidate < 28) candidate += 12;
    while (candidate > 55) candidate -= 12;
    if (relSemi === 0 && midiNote <= 40 && candidate >= 44 && candidate - 12 >= 28) {
      candidate -= 12;
    }
    return clamp(candidate, 28, 55);
  }

  let mappedInterval;
  if (relSemi === 0) {
    mappedInterval = (chordVoiceContext && chordVoiceContext.isUpperDoubledRoot && chord.ninth !== null)
      ? chord.ninth
      : 0;
  } else if ((!srcIsMinor && relSemi === 4) || (srcIsMinor && relSemi === 3)) {
    mappedInterval = chord.third;
  } else if (relSemi === 7) {
    if (chord.eleventh === 6 && chord.fifth === 7) mappedInterval = 6;
    else if (chord.thirteenth !== null && chord.fifth === 7 && !chord.isDim) mappedInterval = chord.thirteenth;
    else mappedInterval = chord.fifth;
  } else if (relSemi === 11 || relSemi === 10) {
    if (chord.seventh !== null) mappedInterval = chord.seventh;
    else if (chord.ninth !== null) mappedInterval = chord.ninth;
    else mappedInterval = 0;
  } else if (relSemi === 2) {
    if (chord.ninth !== null) mappedInterval = chord.ninth;
    else if (chord.isSus2) mappedInterval = 2;
    else mappedInterval = snapToBestScaleDegree(2, chord, songKeySet);
  } else if (relSemi === 5) {
    if (chord.eleventh !== null) mappedInterval = chord.eleventh;
    else if (chord.isSus4) mappedInterval = 5;
    else mappedInterval = snapToBestScaleDegree(5, chord, songKeySet);
  } else if (relSemi === 9) {
    if (chord.thirteenth !== null) mappedInterval = chord.thirteenth;
    else if (chord.sixth !== null) mappedInterval = chord.sixth;
    else mappedInterval = snapToBestScaleDegree(9, chord, songKeySet);
  } else {
    mappedInterval = snapToBestScaleDegree(relSemi, chord, songKeySet);
  }

  let rootShift = mod12(chord.root - sRoot);
  if (rootShift > 6) rootShift -= 12;

  let ivDelta = mappedInterval - relSemi;
  if (ivDelta > 6) ivDelta -= 12;
  if (ivDelta < -6) ivDelta += 12;

  let pitch = midiNote + rootShift + ivDelta;
  const center = clamp(trackMedian || 64, 52, 76);
  const lowBound = Math.max(46, center - 9);
  const highBound = Math.min(86, center + 9);
  while (pitch < lowBound) pitch += 12;
  while (pitch > highBound) pitch -= 12;

  return clamp(pitch, 36, 96);
}

/* =========================================================================
 * Built-In Musical Preset Styles (9 Styles in C Major, Main A & Main B)
 * ========================================================================= */

function buildStyleHelper(def) {
  const chPitchBuckets = new Map();
  for (const sec of Object.values(def.sections)) {
    for (const n of sec.notes) {
      if (!chPitchBuckets.has(n.ch)) chPitchBuckets.set(n.ch, []);
      chPitchBuckets.get(n.ch).push(n.pitch);
    }
  }
  const channels = def.channels.map((c) => {
    const pitches = (chPitchBuckets.get(c.channel) || []).slice().sort((a, b) => a - b);
    const medianPitch = pitches.length ? pitches[Math.floor(pitches.length / 2)] : (c.role === 'bass' ? 40 : 64);
    return { sourceRoot: 0, sourceQuality: 'maj', bankMsb: 0, bankLsb: 0, medianPitch, ...c };
  });
  return { ...def, sourceRoot: 0, sourceQuality: 'maj', isBuiltIn: true, channels };
}

function pushChord(list, ch, beat, dur, pitches, vel) {
  for (const p of pitches) list.push({ ch, beat, dur, pitch: p, vel });
}

function createPresetStyles() {
  const styles = [];

  // 1. Jazz Swing (4/4)
  {
    const a = [];
    const b = [];
    for (let bar = 0; bar < 2; bar++) {
      const o = bar * 4;
      a.push({ ch: 9, beat: o + 0, dur: 0.3, pitch: 51, vel: 86 });
      a.push({ ch: 9, beat: o + 1, dur: 0.3, pitch: 51, vel: 78 });
      a.push({ ch: 9, beat: o + 1.67, dur: 0.25, pitch: 51, vel: 68 });
      a.push({ ch: 9, beat: o + 2, dur: 0.3, pitch: 51, vel: 84 });
      a.push({ ch: 9, beat: o + 3, dur: 0.3, pitch: 51, vel: 76 });
      a.push({ ch: 9, beat: o + 3.67, dur: 0.25, pitch: 51, vel: 68 });
      a.push({ ch: 9, beat: o + 1, dur: 0.2, pitch: 44, vel: 76 });
      a.push({ ch: 9, beat: o + 3, dur: 0.2, pitch: 44, vel: 78 });
      if (bar === 0) a.push({ ch: 9, beat: o + 0, dur: 0.2, pitch: 36, vel: 58 });
      else a.push({ ch: 9, beat: o + 2.67, dur: 0.2, pitch: 38, vel: 50 });

      a.push({ ch: 1, beat: o + 0, dur: 1.85, pitch: 36, vel: 96 });
      a.push({ ch: 1, beat: o + 2, dur: 1.5, pitch: bar === 0 ? 43 : 40, vel: 90 });
      a.push({ ch: 1, beat: o + 3.67, dur: 0.3, pitch: bar === 0 ? 40 : 43, vel: 76 });

      if (bar === 0) {
        pushChord(a, 0, o + 0, 1.35, [60, 64, 67, 71], 74);
        pushChord(a, 0, o + 1.67, 0.75, [64, 67, 71, 74], 68);
      } else {
        pushChord(a, 0, o + 0.67, 0.9, [60, 64, 67, 71], 72);
        pushChord(a, 0, o + 2.67, 0.9, [64, 67, 71, 74], 70);
      }
      for (let bt = 0; bt < 4; bt++) pushChord(a, 2, o + bt, 0.45, [55, 60, 64], bt % 2 === 0 ? 60 : 52);
    }

    const walkBar0 = [36, 40, 43, 45];
    const walkBar1 = [43, 41, 40, 38];
    for (let bar = 0; bar < 2; bar++) {
      const o = bar * 4;
      b.push({ ch: 9, beat: o + 0, dur: 0.3, pitch: 51, vel: 94 });
      b.push({ ch: 9, beat: o + 1, dur: 0.3, pitch: 51, vel: 84 });
      b.push({ ch: 9, beat: o + 1.67, dur: 0.25, pitch: 51, vel: 76 });
      b.push({ ch: 9, beat: o + 2, dur: 0.3, pitch: 51, vel: 92 });
      b.push({ ch: 9, beat: o + 3, dur: 0.3, pitch: 51, vel: 84 });
      b.push({ ch: 9, beat: o + 3.67, dur: 0.25, pitch: 51, vel: 78 });
      b.push({ ch: 9, beat: o + 1, dur: 0.2, pitch: 44, vel: 84 });
      b.push({ ch: 9, beat: o + 3, dur: 0.2, pitch: 44, vel: 86 });
      b.push({ ch: 9, beat: o + 0, dur: 0.2, pitch: 36, vel: 68 });
      b.push({ ch: 9, beat: o + (bar === 0 ? 1.67 : 0.67), dur: 0.2, pitch: 38, vel: 60 });
      b.push({ ch: 9, beat: o + 3.67, dur: 0.2, pitch: 38, vel: 54 });

      const walk = bar === 0 ? walkBar0 : walkBar1;
      for (let bt = 0; bt < 4; bt++) b.push({ ch: 1, beat: o + bt, dur: 0.92, pitch: walk[bt], vel: bt === 0 ? 100 : 90 });

      if (bar === 0) {
        pushChord(b, 0, o + 0, 0.85, [60, 64, 67, 71], 80);
        pushChord(b, 0, o + 1.67, 0.75, [64, 67, 71, 74], 76);
        pushChord(b, 0, o + 3, 0.65, [60, 64, 67, 71], 74);
      } else {
        pushChord(b, 0, o + 0.67, 0.85, [64, 67, 71, 74], 78);
        pushChord(b, 0, o + 2, 0.65, [60, 64, 67, 71], 76);
        pushChord(b, 0, o + 3.67, 0.3, [64, 67, 71, 74], 72);
      }
      for (let bt = 0; bt < 4; bt++) pushChord(b, 2, o + bt, 0.42, [55, 60, 64, 71], bt % 2 === 0 ? 66 : 58);
    }

    styles.push(buildStyleHelper({
      id: 'jazz-swing', name: 'Jazz Swing', timeSig: [4, 4], defaultBpm: 132,
      channels: [
        { channel: 9, name: 'Drums', role: 'drums', program: 0, volume: 96, pan: 64, reverb: 26 },
        { channel: 1, name: 'Acoustic Bass', role: 'bass', program: 32, volume: 108, pan: 64, reverb: 12 },
        { channel: 0, name: 'Piano', role: 'chord', program: 0, volume: 88, pan: 46, reverb: 34 },
        { channel: 2, name: 'Jazz Guitar', role: 'chord', program: 26, volume: 74, pan: 84, reverb: 30 }
      ],
      sections: { A: { bars: 2, notes: a }, B: { bars: 2, notes: b } }
    }));
  }

  // 2. Bossa Nova (4/4)
  {
    const a = [];
    const b = [];
    for (const bt of [0, 1.5, 3, 4.5, 6]) {
      a.push({ ch: 9, beat: bt, dur: 0.2, pitch: 37, vel: 82 });
      b.push({ ch: 9, beat: bt, dur: 0.2, pitch: 37, vel: 88 });
    }
    for (const bt of [0, 1.5, 2, 3.5, 4, 5.5, 6, 7.5]) {
      a.push({ ch: 9, beat: bt, dur: 0.2, pitch: 36, vel: bt % 2 === 0 ? 84 : 68 });
      b.push({ ch: 9, beat: bt, dur: 0.2, pitch: 36, vel: bt % 2 === 0 ? 90 : 74 });
    }
    for (let i = 0; i < 16; i++) {
      const bt = i * 0.5;
      a.push({ ch: 9, beat: bt, dur: 0.15, pitch: 42, vel: i % 2 === 0 ? 64 : 46 });
      b.push({ ch: 9, beat: bt, dur: 0.15, pitch: 42, vel: i % 2 === 0 ? 70 : 52 });
      b.push({ ch: 9, beat: bt, dur: 0.15, pitch: 70, vel: i % 2 === 0 ? 58 : 42 });
    }
    for (let bar = 0; bar < 2; bar++) {
      const o = bar * 4;
      a.push({ ch: 1, beat: o + 0, dur: 1.4, pitch: 36, vel: 96 });
      a.push({ ch: 1, beat: o + 1.5, dur: 0.45, pitch: 43, vel: 80 });
      a.push({ ch: 1, beat: o + 2, dur: 1.4, pitch: 43, vel: 90 });
      a.push({ ch: 1, beat: o + 3.5, dur: 0.45, pitch: 36, vel: 78 });

      b.push({ ch: 1, beat: o + 0, dur: 1.4, pitch: 36, vel: 100 });
      b.push({ ch: 1, beat: o + 1.5, dur: 0.45, pitch: 43, vel: 84 });
      b.push({ ch: 1, beat: o + 2, dur: 1.4, pitch: 43, vel: 94 });
      b.push({ ch: 1, beat: o + 3.5, dur: 0.45, pitch: bar === 0 ? 40 : 43, vel: 82 });
    }
    for (const [bt, dur] of [[0, 0.7], [1, 0.45], [1.5, 0.85], [3, 0.7], [4, 0.45], [4.5, 0.85], [6, 0.45], [6.5, 0.85]]) {
      pushChord(a, 2, bt, dur, [55, 60, 64, 71], 76);
      pushChord(b, 2, bt, dur, [55, 60, 64, 71], 82);
    }
    pushChord(a, 0, 0, 2.0, [64, 67, 71, 74], 56);
    pushChord(a, 0, 4, 2.0, [64, 67, 71, 74], 56);
    pushChord(b, 0, 0, 1.5, [60, 64, 67, 71], 70);
    pushChord(b, 0, 1.5, 2.0, [64, 67, 71, 74], 66);
    pushChord(b, 0, 4, 2.0, [60, 64, 67, 71], 70);
    pushChord(b, 0, 6.5, 1.4, [64, 67, 71, 74], 68);

    styles.push(buildStyleHelper({
      id: 'bossa-nova', name: 'Bossa Nova', timeSig: [4, 4], defaultBpm: 126,
      channels: [
        { channel: 9, name: 'Drums', role: 'drums', program: 0, volume: 90, pan: 64, reverb: 24 },
        { channel: 1, name: 'Acoustic Bass', role: 'bass', program: 32, volume: 106, pan: 64, reverb: 14 },
        { channel: 2, name: 'Nylon Guitar', role: 'chord', program: 24, volume: 92, pan: 78, reverb: 36 },
        { channel: 0, name: 'Electric Piano', role: 'chord', program: 4, volume: 78, pan: 46, reverb: 42 }
      ],
      sections: { A: { bars: 2, notes: a }, B: { bars: 2, notes: b } }
    }));
  }

  // 3. Blues Shuffle (4/4 triplet feel)
  {
    const a = [];
    const b = [];
    const bassA = [36, 40, 43, 45, 43, 40, 38, 36];
    const bassB = [36, 40, 43, 45, 46, 45, 43, 40];
    for (let bar = 0; bar < 2; bar++) {
      const o = bar * 4;
      for (let bt = 0; bt < 4; bt++) {
        a.push({ ch: 9, beat: o + bt, dur: 0.25, pitch: 42, vel: 82 });
        a.push({ ch: 9, beat: o + bt + 0.67, dur: 0.22, pitch: 42, vel: 66 });
        b.push({ ch: 9, beat: o + bt, dur: 0.25, pitch: 51, vel: 90 });
        b.push({ ch: 9, beat: o + bt + 0.67, dur: 0.22, pitch: 51, vel: 74 });
      }
      a.push({ ch: 9, beat: o + 0, dur: 0.25, pitch: 36, vel: 98 });
      a.push({ ch: 9, beat: o + 2, dur: 0.25, pitch: 36, vel: 92 });
      a.push({ ch: 9, beat: o + 1, dur: 0.25, pitch: 38, vel: 92 });
      a.push({ ch: 9, beat: o + 3, dur: 0.25, pitch: 38, vel: 94 });

      b.push({ ch: 9, beat: o + 0, dur: 0.25, pitch: 36, vel: 104 });
      b.push({ ch: 9, beat: o + 2, dur: 0.25, pitch: 36, vel: 98 });
      b.push({ ch: 9, beat: o + 2.67, dur: 0.2, pitch: 36, vel: 78 });
      b.push({ ch: 9, beat: o + 1, dur: 0.25, pitch: 38, vel: 100 });
      b.push({ ch: 9, beat: o + 3, dur: 0.25, pitch: 38, vel: 102 });

      for (let bt = 0; bt < 4; bt++) {
        const idx = bar * 4 + bt;
        a.push({ ch: 1, beat: o + bt, dur: 0.85, pitch: bassA[idx], vel: bt === 0 ? 102 : 92 });
        b.push({ ch: 1, beat: o + bt, dur: 0.6, pitch: bassB[idx], vel: bt === 0 ? 106 : 94 });
        if (bt === 1 || bt === 3) b.push({ ch: 1, beat: o + bt + 0.67, dur: 0.28, pitch: bassB[idx], vel: 78 });
      }

      pushChord(a, 0, o + 0, 1.5, [60, 64, 67, 70], 74);
      pushChord(a, 0, o + 2.67, 1.2, [60, 64, 67, 70], 72);
      pushChord(b, 0, o + 0, 0.6, [60, 64, 67, 70], 84);
      pushChord(b, 0, o + 0.67, 0.9, [60, 64, 67, 70], 76);
      pushChord(b, 0, o + 2, 0.6, [60, 64, 67, 70], 82);
      pushChord(b, 0, o + 2.67, 1.1, [60, 64, 67, 70], 78);

      pushChord(a, 2, o + 0, 0.5, [55, 60, 64], 76);
      pushChord(a, 2, o + 0.67, 0.3, [55, 60, 64], 66);
      pushChord(a, 2, o + 2, 0.5, [55, 60, 64], 74);
      pushChord(a, 2, o + 2.67, 0.3, [55, 60, 64], 66);
      for (let bt = 0; bt < 4; bt++) {
        pushChord(b, 2, o + bt, 0.45, [55, 60, 64, 70], 80);
        pushChord(b, 2, o + bt + 0.67, 0.25, [55, 60, 64, 70], 68);
      }
    }

    styles.push(buildStyleHelper({
      id: 'blues-shuffle', name: 'Blues Shuffle', timeSig: [4, 4], defaultBpm: 108,
      channels: [
        { channel: 9, name: 'Drums', role: 'drums', program: 0, volume: 98, pan: 64, reverb: 28 },
        { channel: 1, name: 'Electric Bass', role: 'bass', program: 33, volume: 108, pan: 64, reverb: 12 },
        { channel: 0, name: 'Rock Organ', role: 'chord', program: 18, volume: 82, pan: 44, reverb: 34 },
        { channel: 2, name: 'Clean Guitar', role: 'chord', program: 27, volume: 84, pan: 84, reverb: 30 }
      ],
      sections: { A: { bars: 2, notes: a }, B: { bars: 2, notes: b } }
    }));
  }

  // 4. Pop / Rock (4/4)
  {
    const a = [];
    const b = [];
    for (let bar = 0; bar < 2; bar++) {
      const o = bar * 4;
      for (let i = 0; i < 8; i++) {
        a.push({ ch: 9, beat: o + i * 0.5, dur: 0.2, pitch: 42, vel: i % 2 === 0 ? 84 : 62 });
        b.push({ ch: 9, beat: o + i * 0.5, dur: 0.22, pitch: i === 0 && bar === 0 ? 49 : 51, vel: i % 2 === 0 ? 92 : 70 });
      }
      a.push({ ch: 9, beat: o + 0, dur: 0.25, pitch: 36, vel: 104 });
      a.push({ ch: 9, beat: o + 2, dur: 0.25, pitch: 36, vel: 96 });
      a.push({ ch: 9, beat: o + 2.5, dur: 0.25, pitch: 36, vel: 88 });
      a.push({ ch: 9, beat: o + 1, dur: 0.25, pitch: 38, vel: 98 });
      a.push({ ch: 9, beat: o + 3, dur: 0.25, pitch: 38, vel: 100 });

      b.push({ ch: 9, beat: o + 0, dur: 0.25, pitch: 36, vel: 110 });
      b.push({ ch: 9, beat: o + 1.5, dur: 0.25, pitch: 36, vel: 86 });
      b.push({ ch: 9, beat: o + 2, dur: 0.25, pitch: 36, vel: 102 });
      b.push({ ch: 9, beat: o + 2.5, dur: 0.25, pitch: 36, vel: 92 });
      b.push({ ch: 9, beat: o + 1, dur: 0.25, pitch: 38, vel: 106 });
      b.push({ ch: 9, beat: o + 3, dur: 0.25, pitch: 38, vel: 108 });

      for (const [bt, dur, p] of [[0, 0.9, 36], [1, 0.45, 36], [1.5, 0.45, 43], [2, 0.45, 36], [2.5, 0.9, 36], [3.5, 0.45, 43]]) {
        a.push({ ch: 1, beat: o + bt, dur, pitch: p, vel: 96 });
        b.push({ ch: 1, beat: o + bt, dur, pitch: p, vel: 104 });
      }

      pushChord(a, 0, o + 0, 1.4, [60, 64, 67], 82);
      pushChord(a, 0, o + 1.5, 1.4, [60, 64, 67], 76);
      pushChord(a, 0, o + 3, 0.9, [60, 64, 67], 80);

      pushChord(b, 0, o + 0, 0.9, [60, 64, 67, 72], 90);
      pushChord(b, 0, o + 1, 0.45, [60, 64, 67], 78);
      pushChord(b, 0, o + 1.5, 1.4, [60, 64, 67, 72], 86);
      pushChord(b, 0, o + 3, 0.9, [60, 64, 67, 72], 88);

      for (const bt of [0, 1, 1.5, 2.5, 3, 3.5]) {
        pushChord(a, 2, o + bt, 0.42, [55, 60, 64, 67], bt % 1 === 0 ? 74 : 62);
        pushChord(b, 2, o + bt, 0.42, [55, 60, 64, 67], bt % 1 === 0 ? 82 : 70);
      }
      pushChord(b, 3, o + 0, 3.9, [60, 64, 67], 56);
    }

    styles.push(buildStyleHelper({
      id: 'pop-rock', name: 'Pop / Rock', timeSig: [4, 4], defaultBpm: 118,
      channels: [
        { channel: 9, name: 'Drums', role: 'drums', program: 0, volume: 100, pan: 64, reverb: 30 },
        { channel: 1, name: 'Pick Bass', role: 'bass', program: 34, volume: 106, pan: 64, reverb: 12 },
        { channel: 0, name: 'Bright Piano', role: 'chord', program: 1, volume: 86, pan: 46, reverb: 32 },
        { channel: 2, name: 'Steel Guitar', role: 'chord', program: 25, volume: 82, pan: 84, reverb: 34 },
        { channel: 3, name: 'Warm Pad', role: 'chord', program: 89, volume: 68, pan: 64, reverb: 48 }
      ],
      sections: { A: { bars: 2, notes: a }, B: { bars: 2, notes: b } }
    }));
  }

  // 5. Slow Ballad (4/4)
  {
    const a = [];
    const b = [];
    for (let bar = 0; bar < 2; bar++) {
      const o = bar * 4;
      for (let i = 0; i < 8; i++) {
        a.push({ ch: 9, beat: o + i * 0.5, dur: 0.2, pitch: 42, vel: i % 2 === 0 ? 58 : 42 });
        b.push({ ch: 9, beat: o + i * 0.5, dur: 0.22, pitch: 42, vel: i % 2 === 0 ? 66 : 48 });
      }
      a.push({ ch: 9, beat: o + 0, dur: 0.3, pitch: 36, vel: 78 });
      a.push({ ch: 9, beat: o + 2.5, dur: 0.3, pitch: 36, vel: 66 });
      a.push({ ch: 9, beat: o + 1, dur: 0.25, pitch: 37, vel: 70 });
      a.push({ ch: 9, beat: o + 3, dur: 0.25, pitch: 37, vel: 74 });

      b.push({ ch: 9, beat: o + 0, dur: 0.3, pitch: 36, vel: 88 });
      b.push({ ch: 9, beat: o + 2.5, dur: 0.3, pitch: 36, vel: 76 });
      b.push({ ch: 9, beat: o + 1, dur: 0.25, pitch: 38, vel: 76 });
      b.push({ ch: 9, beat: o + 3, dur: 0.25, pitch: 38, vel: 80 });

      a.push({ ch: 1, beat: o + 0, dur: 3.4, pitch: 36, vel: 90 });
      a.push({ ch: 1, beat: o + 3.5, dur: 0.45, pitch: 43, vel: 76 });
      b.push({ ch: 1, beat: o + 0, dur: 2.4, pitch: 36, vel: 96 });
      b.push({ ch: 1, beat: o + 2.5, dur: 1.4, pitch: 43, vel: 84 });

      for (const [bt, p] of [[0, 60], [0.5, 67], [1, 64], [1.5, 71], [2, 60], [2.5, 67], [3, 64], [3.5, 67]]) {
        a.push({ ch: 0, beat: o + bt, dur: 1.2, pitch: p, vel: bt % 2 === 0 ? 74 : 62 });
        b.push({ ch: 0, beat: o + bt, dur: 1.3, pitch: p, vel: bt % 2 === 0 ? 80 : 68 });
      }
      pushChord(b, 0, o + 0, 1.9, [60, 64, 67, 71], 68);
      pushChord(a, 3, o + 0, 3.85, [64, 67, 71], 50);
      pushChord(b, 3, o + 0, 3.85, [60, 64, 67, 71], 68);
    }

    styles.push(buildStyleHelper({
      id: 'slow-ballad', name: 'Slow Ballad', timeSig: [4, 4], defaultBpm: 72,
      channels: [
        { channel: 9, name: 'Drums', role: 'drums', program: 0, volume: 82, pan: 64, reverb: 42 },
        { channel: 1, name: 'Fretless Bass', role: 'bass', program: 35, volume: 102, pan: 64, reverb: 22 },
        { channel: 0, name: 'Grand Piano', role: 'chord', program: 0, volume: 90, pan: 52, reverb: 46 },
        { channel: 3, name: 'Strings', role: 'chord', program: 48, volume: 74, pan: 74, reverb: 56 }
      ],
      sections: { A: { bars: 2, notes: a }, B: { bars: 2, notes: b } }
    }));
  }

  // 6. Funk (4/4)
  {
    const a = [];
    const b = [];
    for (let bar = 0; bar < 2; bar++) {
      const o = bar * 4;
      for (let i = 0; i < 16; i++) {
        const isOpen = (i === 14 && bar === 1);
        a.push({ ch: 9, beat: o + i * 0.25, dur: isOpen ? 0.3 : 0.12, pitch: isOpen ? 46 : 42, vel: i % 4 === 0 ? 84 : (i % 2 === 0 ? 64 : 46) });
        b.push({ ch: 9, beat: o + i * 0.25, dur: isOpen ? 0.3 : 0.12, pitch: isOpen ? 46 : 42, vel: i % 4 === 0 ? 90 : (i % 2 === 0 ? 70 : 52) });
      }
      for (const bt of [0, 0.75, 2.5, 3.25]) {
        a.push({ ch: 9, beat: o + bt, dur: 0.2, pitch: 36, vel: bt === 0 ? 106 : 90 });
        b.push({ ch: 9, beat: o + bt, dur: 0.2, pitch: 36, vel: bt === 0 ? 112 : 96 });
      }
      a.push({ ch: 9, beat: o + 1, dur: 0.2, pitch: 38, vel: 102 });
      a.push({ ch: 9, beat: o + 3, dur: 0.2, pitch: 38, vel: 104 });
      a.push({ ch: 9, beat: o + 1.75, dur: 0.15, pitch: 38, vel: 48 });

      b.push({ ch: 9, beat: o + 1, dur: 0.2, pitch: 38, vel: 108 });
      b.push({ ch: 9, beat: o + 3, dur: 0.2, pitch: 38, vel: 110 });
      b.push({ ch: 9, beat: o + 1.75, dur: 0.15, pitch: 38, vel: 58 });
      b.push({ ch: 9, beat: o + 3.75, dur: 0.15, pitch: 38, vel: 60 });

      for (const [bt, dur, p, vel] of [[0, 0.35, 36, 106], [0.75, 0.25, 36, 92], [1.5, 0.22, 48, 96], [2.25, 0.22, 43, 88], [2.5, 0.4, 36, 102], [3.5, 0.22, 46, 90], [3.75, 0.2, 48, 94]]) {
        a.push({ ch: 1, beat: o + bt, dur, pitch: p, vel });
        b.push({ ch: 1, beat: o + bt, dur, pitch: p, vel: Math.min(120, vel + 6) });
      }
      for (const bt of [0.5, 1.25, 2, 2.75, 3.5]) {
        pushChord(a, 0, o + bt, 0.2, [60, 64, 67, 70], 78);
        pushChord(b, 0, o + bt, 0.22, [60, 64, 67, 70], 86);
      }
      pushChord(b, 0, o + 0, 0.22, [60, 64, 67, 70], 88);
      for (const bt of [0.5, 1.5, 2.5, 3.5]) pushChord(a, 2, o + bt, 0.16, [64, 67, 70], 74);
      for (const bt of [0.25, 0.5, 1.5, 2.25, 2.5, 3.5]) pushChord(b, 2, o + bt, 0.15, [64, 67, 70], 78);
    }

    styles.push(buildStyleHelper({
      id: 'funk', name: 'Funk', timeSig: [4, 4], defaultBpm: 104,
      channels: [
        { channel: 9, name: 'Drums', role: 'drums', program: 0, volume: 102, pan: 64, reverb: 22 },
        { channel: 1, name: 'Slap Bass', role: 'bass', program: 36, volume: 110, pan: 64, reverb: 10 },
        { channel: 0, name: 'Clavinet', role: 'chord', program: 7, volume: 84, pan: 44, reverb: 24 },
        { channel: 2, name: 'Funk Guitar', role: 'chord', program: 27, volume: 82, pan: 88, reverb: 24 }
      ],
      sections: { A: { bars: 2, notes: a }, B: { bars: 2, notes: b } }
    }));
  }

  // 7. Jazz Waltz (3/4)
  {
    const a = [];
    const b = [];
    for (let bar = 0; bar < 2; bar++) {
      const o = bar * 3;
      a.push({ ch: 9, beat: o + 0, dur: 0.3, pitch: 51, vel: 88 });
      a.push({ ch: 9, beat: o + 1, dur: 0.3, pitch: 51, vel: 76 });
      a.push({ ch: 9, beat: o + 1.67, dur: 0.22, pitch: 51, vel: 66 });
      a.push({ ch: 9, beat: o + 2, dur: 0.3, pitch: 51, vel: 78 });
      a.push({ ch: 9, beat: o + 1, dur: 0.2, pitch: 44, vel: 78 });

      b.push({ ch: 9, beat: o + 0, dur: 0.3, pitch: 51, vel: 94 });
      b.push({ ch: 9, beat: o + 1, dur: 0.3, pitch: 51, vel: 82 });
      b.push({ ch: 9, beat: o + 1.67, dur: 0.22, pitch: 51, vel: 72 });
      b.push({ ch: 9, beat: o + 2, dur: 0.3, pitch: 51, vel: 84 });
      b.push({ ch: 9, beat: o + 2.67, dur: 0.22, pitch: 51, vel: 70 });
      b.push({ ch: 9, beat: o + 1, dur: 0.2, pitch: 44, vel: 82 });
      b.push({ ch: 9, beat: o + 2, dur: 0.2, pitch: 44, vel: 68 });
      b.push({ ch: 9, beat: o + 0, dur: 0.2, pitch: 36, vel: 66 });

      a.push({ ch: 1, beat: o + 0, dur: 2.75, pitch: bar === 0 ? 36 : 43, vel: 96 });
      const wb = bar === 0 ? [36, 40, 43] : [45, 43, 40];
      for (let bt = 0; bt < 3; bt++) b.push({ ch: 1, beat: o + bt, dur: 0.9, pitch: wb[bt], vel: bt === 0 ? 100 : 88 });

      if (bar === 0) {
        pushChord(a, 0, o + 0, 1.5, [60, 64, 67, 71], 76);
        pushChord(a, 0, o + 1.67, 0.9, [64, 67, 71, 74], 68);
        pushChord(b, 0, o + 0, 1.3, [60, 64, 67, 71], 80);
        pushChord(b, 0, o + 1.67, 1.0, [64, 67, 71, 74], 74);
      } else {
        pushChord(a, 0, o + 1, 1.2, [60, 64, 67, 71], 72);
        pushChord(b, 0, o + 0.67, 1.0, [64, 67, 71, 74], 76);
        pushChord(b, 0, o + 2, 0.8, [60, 64, 67, 71], 72);
      }
      pushChord(b, 2, o + 0, 2.5, [67, 71, 74], 60);
    }

    styles.push(buildStyleHelper({
      id: 'jazz-waltz', name: 'Jazz Waltz (3/4)', timeSig: [3, 4], defaultBpm: 144,
      channels: [
        { channel: 9, name: 'Drums', role: 'drums', program: 0, volume: 92, pan: 64, reverb: 30 },
        { channel: 1, name: 'Acoustic Bass', role: 'bass', program: 32, volume: 108, pan: 64, reverb: 14 },
        { channel: 0, name: 'Piano', role: 'chord', program: 0, volume: 88, pan: 48, reverb: 36 },
        { channel: 2, name: 'Vibraphone', role: 'chord', program: 11, volume: 74, pan: 82, reverb: 44 }
      ],
      sections: { A: { bars: 2, notes: a }, B: { bars: 2, notes: b } }
    }));
  }

  // 8. Reggae (4/4 One-Drop)
  {
    const a = [];
    const b = [];
    for (let bar = 0; bar < 2; bar++) {
      const o = bar * 4;
      for (let bt = 0; bt < 4; bt++) {
        a.push({ ch: 9, beat: o + bt, dur: 0.18, pitch: 42, vel: 72 });
        a.push({ ch: 9, beat: o + bt + 0.62, dur: 0.16, pitch: 42, vel: 54 });
        b.push({ ch: 9, beat: o + bt, dur: 0.18, pitch: 42, vel: 78 });
        b.push({ ch: 9, beat: o + bt + 0.62, dur: 0.16, pitch: 42, vel: 60 });
      }
      a.push({ ch: 9, beat: o + 2, dur: 0.25, pitch: 36, vel: 104 });
      a.push({ ch: 9, beat: o + 2, dur: 0.2, pitch: 37, vel: 94 });
      b.push({ ch: 9, beat: o + 2, dur: 0.25, pitch: 36, vel: 110 });
      b.push({ ch: 9, beat: o + 2, dur: 0.2, pitch: 38, vel: 96 });
      if (bar === 1) b.push({ ch: 9, beat: o + 3.62, dur: 0.2, pitch: 36, vel: 78 });

      a.push({ ch: 1, beat: o + 0, dur: 0.85, pitch: 36, vel: 104 });
      a.push({ ch: 1, beat: o + 1.5, dur: 0.4, pitch: 43, vel: 88 });
      a.push({ ch: 1, beat: o + 2.5, dur: 0.85, pitch: 36, vel: 98 });

      b.push({ ch: 1, beat: o + 0, dur: 0.85, pitch: 36, vel: 108 });
      b.push({ ch: 1, beat: o + 1.5, dur: 0.4, pitch: 43, vel: 94 });
      b.push({ ch: 1, beat: o + 2, dur: 0.4, pitch: 40, vel: 90 });
      b.push({ ch: 1, beat: o + 2.5, dur: 0.85, pitch: 36, vel: 102 });

      for (const bt of [0.62, 1, 1.62, 2.62, 3, 3.62]) {
        pushChord(a, 0, o + bt, 0.22, [60, 64, 67], bt % 1 === 0 ? 74 : 58);
        pushChord(b, 0, o + bt, 0.24, [60, 64, 67], bt % 1 === 0 ? 82 : 66);
      }
      pushChord(a, 2, o + 1, 0.2, [60, 64, 67, 72], 88);
      pushChord(a, 2, o + 3, 0.2, [60, 64, 67, 72], 88);
      pushChord(b, 2, o + 1, 0.16, [60, 64, 67, 72], 92);
      pushChord(b, 2, o + 1.62, 0.14, [60, 64, 67, 72], 74);
      pushChord(b, 2, o + 3, 0.16, [60, 64, 67, 72], 92);
      pushChord(b, 2, o + 3.62, 0.14, [60, 64, 67, 72], 74);
    }

    styles.push(buildStyleHelper({
      id: 'reggae', name: 'Reggae', timeSig: [4, 4], defaultBpm: 86,
      channels: [
        { channel: 9, name: 'Drums', role: 'drums', program: 0, volume: 96, pan: 64, reverb: 36 },
        { channel: 1, name: 'Electric Bass', role: 'bass', program: 33, volume: 112, pan: 64, reverb: 12 },
        { channel: 0, name: 'Drawbar Organ', role: 'chord', program: 16, volume: 78, pan: 44, reverb: 38 },
        { channel: 2, name: 'Skank Guitar', role: 'chord', program: 27, volume: 88, pan: 86, reverb: 40 }
      ],
      sections: { A: { bars: 2, notes: a }, B: { bars: 2, notes: b } }
    }));
  }

  // 9. Latin / Son (4/4)
  {
    const a = [];
    const b = [];
    for (const bt of [0, 1.5, 3, 5, 6]) {
      a.push({ ch: 9, beat: bt, dur: 0.18, pitch: 75, vel: 86 });
      b.push({ ch: 9, beat: bt, dur: 0.18, pitch: 75, vel: 92 });
    }
    for (let bar = 0; bar < 2; bar++) {
      const o = bar * 4;
      for (let i = 0; i < 8; i++) {
        a.push({ ch: 9, beat: o + i * 0.5, dur: 0.14, pitch: 70, vel: i % 2 === 0 ? 64 : 46 });
        b.push({ ch: 9, beat: o + i * 0.5, dur: 0.14, pitch: 70, vel: i % 2 === 0 ? 68 : 50 });
      }
      a.push({ ch: 9, beat: o + 1, dur: 0.18, pitch: 62, vel: 80 });
      a.push({ ch: 9, beat: o + 3, dur: 0.2, pitch: 63, vel: 82 });
      a.push({ ch: 9, beat: o + 3.5, dur: 0.2, pitch: 64, vel: 84 });

      b.push({ ch: 9, beat: o + 1, dur: 0.18, pitch: 62, vel: 86 });
      b.push({ ch: 9, beat: o + 3, dur: 0.2, pitch: 63, vel: 88 });
      b.push({ ch: 9, beat: o + 3.5, dur: 0.2, pitch: 64, vel: 90 });
      for (let bt = 0; bt < 4; bt++) b.push({ ch: 9, beat: o + bt, dur: 0.2, pitch: 56, vel: bt % 2 === 0 ? 84 : 68 });

      a.push({ ch: 1, beat: o + 0, dur: 0.8, pitch: 36, vel: 84 });
      a.push({ ch: 1, beat: o + 1.5, dur: 0.9, pitch: 43, vel: 96 });
      a.push({ ch: 1, beat: o + 3, dur: 0.9, pitch: 36, vel: 100 });

      b.push({ ch: 1, beat: o + 0, dur: 0.6, pitch: 36, vel: 86 });
      b.push({ ch: 1, beat: o + 1.5, dur: 0.9, pitch: 43, vel: 102 });
      b.push({ ch: 1, beat: o + 3, dur: 0.9, pitch: 36, vel: 104 });

      const montuno = [
        [0, [60], 0.4], [0.5, [64, 67], 0.45], [1.5, [60, 72], 0.45],
        [2, [64, 67], 0.4], [2.5, [67, 71], 0.45], [3.5, [64, 67], 0.45]
      ];
      for (const [bt, notes, dur] of montuno) {
        pushChord(a, 0, o + bt, dur, notes, 80);
        pushChord(b, 0, o + bt, dur, notes, 88);
      }

      if (bar === 0) {
        pushChord(b, 2, o + 1.5, 0.45, [64, 67, 72], 78);
        pushChord(b, 2, o + 3, 0.6, [64, 67, 72], 82);
      } else {
        pushChord(b, 2, o + 0.5, 0.45, [64, 67, 72], 76);
        pushChord(b, 2, o + 2.5, 0.7, [64, 67, 72], 80);
      }
    }

    styles.push(buildStyleHelper({
      id: 'latin-son', name: 'Latin / Son', timeSig: [4, 4], defaultBpm: 112,
      channels: [
        { channel: 9, name: 'Percussion', role: 'drums', program: 0, volume: 96, pan: 64, reverb: 28 },
        { channel: 1, name: 'Tumbao Bass', role: 'bass', program: 32, volume: 108, pan: 64, reverb: 12 },
        { channel: 0, name: 'Montuno Piano', role: 'chord', program: 0, volume: 90, pan: 48, reverb: 32 },
        { channel: 2, name: 'Brass Section', role: 'chord', program: 61, volume: 74, pan: 84, reverb: 38 }
      ],
      sections: { A: { bars: 2, notes: a }, B: { bars: 2, notes: b } }
    }));
  }

  return styles;
}

const PRESET_STYLES = createPresetStyles();

function getPresetStyles() {
  return PRESET_STYLES;
}

function getPresetStyleById(id) {
  return PRESET_STYLES.find((s) => s.id === id) || PRESET_STYLES[0];
}

/* =========================================================================
 * Pure-JS Standard MIDI (.mid) & Yamaha .sty Parser
 * ========================================================================= */

function readUint32BE(view, offset) {
  return view.getUint32(offset, false);
}

function readUint16BE(view, offset) {
  return view.getUint16(offset, false);
}

function readAscii(bytes, offset, length) {
  let out = '';
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i++) {
    const c = bytes[i];
    if (c >= 32 && c <= 126) out += String.fromCharCode(c);
  }
  return out;
}

function readVLQ(bytes, pos, limit) {
  let val = 0;
  let count = 0;
  while (pos < limit && count < 4) {
    const b = bytes[pos++];
    val = (val << 7) | (b & 0x7f);
    count++;
    if ((b & 0x80) === 0) break;
  }
  return { val, pos };
}

const SECTION_NAMES = ['A', 'B', 'C', 'D', 'Intro', 'Ending', 'FillA', 'FillB', 'FillC', 'FillD'];

function normalizeSectionMarker(text) {
  const clean = text.trim();
  const low = clean.toLowerCase().replace(/[\s_-]+/g, ' ');
  if (low === 'sint' || low === 's int') return 'SInt';
  if (/^main\s*a$/.test(low) || low === 'ma') return 'A';
  if (/^main\s*b$/.test(low) || low === 'mb') return 'B';
  if (/^main\s*c$/.test(low) || low === 'mc') return 'C';
  if (/^main\s*d$/.test(low) || low === 'md') return 'D';
  if (/^intro/.test(low)) return 'Intro';
  if (/^ending/.test(low)) return 'Ending';
  // "Fill In AA" leads into Main A, "Fill In BB" into Main B, ...; breaks and cross fills are skipped
  const fill = /^fill\s*in\s*([a-d])\1$/.exec(low);
  if (fill) return 'Fill' + fill[1].toUpperCase();
  if (/^fill|^break/.test(low)) return 'Fill';
  return null;
}

/* A part without an instrument assigned that uses the General MIDI drum map: kick, snare
 * and a hi-hat/ride are all present, most notes are kit pieces, and many hits land
 * together (kick + hat, snare + hat), which a one-note-at-a-time bass line never does. */
function looksLikeDrumPart(notes) {
  if (!notes || notes.length < 6) return false;
  const pitches = notes.map((n) => n.pitch);
  const KICK = [35, 36], SNARE = [37, 38, 39, 40], METAL = [42, 44, 46, 49, 51, 52, 53, 55, 57, 59];
  const has = (set) => pitches.some((p) => set.includes(p));
  if (!(has(KICK) && has(SNARE) && has(METAL))) return false;
  const kit = new Set([...KICK, ...SNARE, ...METAL, 41, 43, 45, 47, 48, 50, 54, 56]);
  const inKit = pitches.filter((p) => kit.has(p)).length;
  if (inKit / pitches.length < 0.85) return false;
  const onsets = new Map();
  for (const n of notes) {
    const k = Math.round(n.beat * 48);
    onsets.set(k, (onsets.get(k) || 0) + 1);
  }
  let stacked = 0;
  for (const c of onsets.values()) if (c > 1) stacked += c;
  return stacked / notes.length >= 0.3;
}

function mapYamahaChordType(code) {
  // Yamaha source chord types: 0..7 major family (Maj, Maj6, Maj7, ...),
  // 8..16 minor family (min, min6, min7, min7b5, min(9), min7(9), min7(11), minMaj7, minMaj7(9)),
  // 17..18 dim / dim7 (minor third). Everything else has a major third.
  if (code >= 8 && code <= 18) return 'min';
  return 'maj';
}

function parseCasmChunk(bytes, view, start, end) {
  const channelInfo = new Map();
  let pos = start;
  let safety = 0;

  while (pos + 8 <= end && safety++ < 256) {
    const tag = readAscii(bytes, pos, 4);
    const len = readUint32BE(view, pos + 4);
    const bodyStart = pos + 8;
    const bodyEnd = Math.min(end, bodyStart + len);
    if (bodyEnd < bodyStart) break;

    if (tag === 'CSEG') {
      let sub = bodyStart;
      let subSafety = 0;
      while (sub + 8 <= bodyEnd && subSafety++ < 128) {
        const subTag = readAscii(bytes, sub, 4);
        const subLen = readUint32BE(view, sub + 4);
        const sStart = sub + 8;
        const sEnd = Math.min(bodyEnd, sStart + subLen);
        if (sEnd < sStart) break;

        if ((subTag === 'Ctab' || subTag === 'Ctb2') && subLen >= 20) {
          const srcCh = bytes[sStart] & 0x0f;
          const name = readAscii(bytes, sStart + 1, 8).trim();
          const destCh = bytes[sStart + 9] & 0x0f;
          // Yamaha SFF1/SFF2 Ctab/Ctb2 layout:
          // [0]=srcCh, [1..8]=name, [9]=destCh, [10]=editable,
          // [11..12]=noteMute (2 bytes), [13..17]=chordMute (5 bytes),
          // [18]=srcRoot, [19]=srcChord
          const srcRootByte = bytes[sStart + 18];
          const srcChordByte = bytes[sStart + 19];
          const sourceRoot = srcRootByte <= 11 ? srcRootByte : 0;
          const sourceQuality = mapYamahaChordType(srcChordByte);
          if (!channelInfo.has(srcCh)) {
            channelInfo.set(srcCh, { name, destCh, sourceRoot, sourceQuality });
          }
        }
        sub = sEnd;
      }
    }
    pos = bodyEnd;
  }

  return channelInfo;
}

function parseStyleFile(arrayBuffer, filename = 'Custom Style') {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  if (bytes.length < 14 || readAscii(bytes, 0, 4) !== 'MThd') {
    throw new Error('Not a valid Standard MIDI (.mid) or Yamaha Style (.sty) file (missing MThd header).');
  }

  const headerLen = readUint32BE(view, 4);
  const division = readUint16BE(view, 12);
  if ((division & 0x8000) !== 0 || division === 0) {
    throw new Error('SMPTE timecode MIDI files are not supported; expected ticks-per-quarter-note (PPQ).');
  }
  const ppq = division;

  let pos = 8 + headerLen;
  let bpm = 120;
  let timeSig = [4, 4];

  const rawNotes = [];
  const markers = [];
  const channelInit = new Map();
  let casmChannels = new Map();

  function ensureChInit(ch) {
    if (!channelInit.has(ch)) {
      channelInit.set(ch, {
        channel: ch,
        program: 0,
        bankMsb: 0,
        bankLsb: 0,
        volume: 100,
        pan: 64,
        reverb: 32,
        hasProgram: false,
        hasBankMsb: false,
        hasBankLsb: false,
        hasVolume: false,
        hasPan: false,
        hasReverb: false
      });
    }
    return channelInit.get(ch);
  }

  let chunkSafety = 0;
  while (pos + 8 <= bytes.length && chunkSafety++ < 512) {
    const chunkId = readAscii(bytes, pos, 4);
    const chunkLen = readUint32BE(view, pos + 4);
    const chunkStart = pos + 8;
    const chunkEnd = Math.min(bytes.length, chunkStart + chunkLen);

    if (chunkId === 'MTrk') {
      let p = chunkStart;
      let absTick = 0;
      let trackName = '';
      let runningStatus = 0;
      const openNotes = new Map();

      while (p < chunkEnd) {
        const vlq = readVLQ(bytes, p, chunkEnd);
        absTick += vlq.val;
        p = vlq.pos;
        if (p >= chunkEnd) break;

        let status = bytes[p];
        if (status < 0x80) {
          status = runningStatus;
        } else {
          p++;
          if (status < 0xf0) runningStatus = status;
          else runningStatus = 0;
        }

        if (status === 0xff) {
          if (p >= chunkEnd) break;
          const metaType = bytes[p++];
          const lenRes = readVLQ(bytes, p, chunkEnd);
          p = lenRes.pos;
          const dataEnd = Math.min(chunkEnd, p + lenRes.val);

          if (metaType === 0x51 && lenRes.val === 3 && p + 3 <= chunkEnd) {
            const usPerBeat = (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2];
            if (usPerBeat > 0) bpm = clamp(Math.round(60000000 / usPerBeat), 30, 280);
          } else if (metaType === 0x58 && lenRes.val >= 2 && p + 2 <= chunkEnd) {
            const num = bytes[p];
            const den = 1 << bytes[p + 1];
            if (num >= 2 && num <= 12 && (den === 4 || den === 8)) {
              timeSig = [num, den];
            }
          } else if (metaType === 0x03) {
            trackName = readAscii(bytes, p, dataEnd - p).trim();
          } else if (metaType === 0x06) {
            const text = readAscii(bytes, p, dataEnd - p);
            markers.push({ tick: absTick, text, norm: normalizeSectionMarker(text) });
          } else if (metaType === 0x2f) {
            p = dataEnd;
            break;
          }
          p = dataEnd;
        } else if (status === 0xf0 || status === 0xf7) {
          const lenRes = readVLQ(bytes, p, chunkEnd);
          p = Math.min(chunkEnd, lenRes.pos + lenRes.val);
        } else {
          const type = status & 0xf0;
          const ch = status & 0x0f;
          if (type === 0xc0 || type === 0xd0) {
            if (p >= chunkEnd) break;
            const d1 = bytes[p++];
            if (type === 0xc0) {
              const info = ensureChInit(ch);
              if (!info.hasProgram) {
                info.program = d1 & 0x7f;
                info.hasProgram = true;
              }
            }
          } else if (type === 0x80 || type === 0x90 || type === 0xa0 || type === 0xb0 || type === 0xe0) {
            if (p + 1 >= chunkEnd) break;
            const d1 = bytes[p++];
            const d2 = bytes[p++];

            if (type === 0x90 && d2 > 0) {
              const chInfo = ensureChInit(ch);
              if (trackName && !chInfo.trackName) chInfo.trackName = trackName;
              const key = ch * 128 + d1;
              if (openNotes.has(key)) {
                const prev = openNotes.get(key);
                rawNotes.push({
                  ch,
                  pitch: d1,
                  vel: prev.vel,
                  startTick: prev.startTick,
                  endTick: Math.max(prev.startTick + Math.round(ppq / 8), absTick)
                });
              }
              openNotes.set(key, { startTick: absTick, vel: d2 });
            } else if (type === 0x80 || (type === 0x90 && d2 === 0)) {
              const key = ch * 128 + d1;
              if (openNotes.has(key)) {
                const prev = openNotes.get(key);
                rawNotes.push({
                  ch,
                  pitch: d1,
                  vel: prev.vel,
                  startTick: prev.startTick,
                  endTick: Math.max(prev.startTick + Math.round(ppq / 12), absTick)
                });
                openNotes.delete(key);
              }
            } else if (type === 0xb0) {
              const info = ensureChInit(ch);
              if (d1 === 0 && !info.hasBankMsb) { info.bankMsb = d2 & 0x7f; info.hasBankMsb = true; }
              else if (d1 === 32 && !info.hasBankLsb) { info.bankLsb = d2 & 0x7f; info.hasBankLsb = true; }
              else if (d1 === 7 && !info.hasVolume) { info.volume = d2 & 0x7f; info.hasVolume = true; }
              else if (d1 === 10 && !info.hasPan) { info.pan = d2 & 0x7f; info.hasPan = true; }
              else if (d1 === 91 && !info.hasReverb) { info.reverb = d2 & 0x7f; info.hasReverb = true; }
            }
          }
        }
      }

      for (const [key, prev] of openNotes.entries()) {
        const ch = Math.floor(key / 128);
        const pitch = key % 128;
        rawNotes.push({
          ch,
          pitch,
          vel: prev.vel,
          startTick: prev.startTick,
          endTick: Math.max(prev.startTick + Math.round(ppq / 4), absTick)
        });
      }
    } else if (chunkId === 'CASM') {
      try {
        casmChannels = parseCasmChunk(bytes, view, chunkStart, chunkEnd);
      } catch (_err) {
        // Ignore malformed CASM safely
      }
    }

    pos = chunkEnd;
  }

  if (rawNotes.length === 0) {
    throw new Error('No playable MIDI notes were found in this file.');
  }

  const beatsPerBar = getMeterInfo(timeSig).quarterBeatsPerBar;
  const barTicks = Math.max(ppq, Math.round(beatsPerBar * ppq));
  const maxTick = rawNotes.reduce((m, n) => Math.max(m, n.endTick), barTicks);

  markers.sort((a, b) => a.tick - b.tick);
  const sections = {};

  const mainMarkers = markers.filter((m) => m.norm && SECTION_NAMES.includes(m.norm));
  if (mainMarkers.length > 0) {
    for (let i = 0; i < markers.length; i++) {
      const m = markers[i];
      if (!m.norm || !SECTION_NAMES.includes(m.norm)) continue;
      if (sections[m.norm]) continue;

      const startTick = m.tick;
      const endTick = (i + 1 < markers.length && markers[i + 1].tick > startTick)
        ? markers[i + 1].tick
        : maxTick;
      const spanTicks = Math.max(barTicks, endTick - startTick);
      const bars = clamp(Math.round(spanTicks / barTicks), 1, 16);
      const quantizedEnd = startTick + bars * barTicks;

      const secNotes = [];
      for (const n of rawNotes) {
        if (n.startTick >= startTick && n.startTick < quantizedEnd) {
          const beat = (n.startTick - startTick) / ppq;
          const dur = Math.max(0.08, Math.min((n.endTick - n.startTick) / ppq, bars * beatsPerBar - beat));
          secNotes.push({ ch: n.ch, beat, dur, pitch: n.pitch, vel: n.vel });
        }
      }
      if (secNotes.length > 0) {
        sections[m.norm] = { bars, notes: secNotes };
      }
    }
  }

  if (!sections.A && !sections.B && !sections.C && !sections.D) {
    const totalBars = clamp(Math.ceil(maxTick / barTicks), 1, 16);
    const limitTick = totalBars * barTicks;
    const notes = rawNotes
      .filter((n) => n.startTick < limitTick)
      .map((n) => ({
        ch: n.ch,
        beat: n.startTick / ppq,
        dur: Math.max(0.08, Math.min((n.endTick - n.startTick) / ppq, totalBars * beatsPerBar - n.startTick / ppq)),
        pitch: n.pitch,
        vel: n.vel
      }));
    sections.A = { bars: totalBars, notes };
  }

  if (!sections.A) {
    const firstKey = Object.keys(sections)[0];
    sections.A = sections[firstKey];
  }

  const activeChannelSet = new Set();
  const pitchByCh = new Map();
  const notesByCh = new Map();
  Object.values(sections).forEach((sec, secIdx) => {
    for (const n of sec.notes) {
      if (!notesByCh.has(n.ch)) notesByCh.set(n.ch, []);
      // Offset each section so hits in different sections never count as stacked
      notesByCh.get(n.ch).push({ pitch: n.pitch, beat: n.beat + secIdx * 10000 });
      activeChannelSet.add(n.ch);
      if (!pitchByCh.has(n.ch)) pitchByCh.set(n.ch, []);
      pitchByCh.get(n.ch).push(n.pitch);
    }
  });

  const channels = Array.from(activeChannelSet)
    .sort((a, b) => a - b)
    .map((ch) => {
      const init = ensureChInit(ch);
      const casm = casmChannels.get(ch);
      const pitches = (pitchByCh.get(ch) || []).slice().sort((a, b) => a - b);
      const avgPitch = pitches.length ? pitches.reduce((s, v) => s + v, 0) / pitches.length : 60;
      const medianPitch = pitches.length ? pitches[Math.floor(pitches.length / 2)] : 60;
      const labelLower = (casm?.name || init.trackName || '').toLowerCase();

      let role = 'chord';
      if (
        ch === 9 ||
        init.bankMsb === 127 ||
        init.bankMsb === 128 ||
        /rhythm|drum|perc|kit|beat|groove/.test(labelLower) ||
        (!casm && !init.hasProgram && looksLikeDrumPart(notesByCh.get(ch)))
      ) {
        role = 'drums';
      } else if (
        (init.program >= 32 && init.program <= 39) ||
        avgPitch < 52 ||
        /bass/.test(labelLower)
      ) {
        role = 'bass';
      }

      const displayName = casm?.name
        ? casm.name
        : (role === 'drums' ? 'Drum Kit' : (init.trackName || GM_PROGRAMS[init.program] || `Channel ${ch + 1}`));

      return {
        channel: ch,
        name: displayName,
        role,
        program: init.program,
        bankMsb: init.bankMsb,
        bankLsb: init.bankLsb,
        volume: init.volume,
        pan: init.pan,
        reverb: init.reverb,
        sourceRoot: casm ? casm.sourceRoot : 0,
        sourceQuality: casm ? casm.sourceQuality : 'maj',
        medianPitch
      };
    });

  // Drum loops are often saved on channel 1. Move such a part to the GM drum channel (10)
  // when that is free, so playback and exported MIDI files both treat it as drums.
  if (!channels.some((c) => c.channel === 9)) {
    const offDrum = channels.find((c) => c.role === 'drums');
    if (offDrum) {
      const from = offDrum.channel;
      offDrum.channel = 9;
      offDrum.program = 0;
      for (const sec of Object.values(sections)) {
        for (const n of sec.notes) if (n.ch === from) n.ch = 9;
      }
      channels.sort((a, b) => a.channel - b.channel);
    }
  }

  const firstHarmonic = channels.find((c) => c.role !== 'drums');
  const detectedSourceRoot = firstHarmonic ? firstHarmonic.sourceRoot : 0;
  const cleanName = filename.replace(/\.(sty|prs|bcs|sst|fps|pst|pcs|mid|midi)$/i, '');

  return {
    id: 'custom-' + Date.now(),
    name: cleanName,
    timeSig,
    defaultBpm: bpm,
    sourceRoot: detectedSourceRoot,
    sourceQuality: firstHarmonic ? firstHarmonic.sourceQuality : 'maj',
    hasCasm: casmChannels.size > 0,
    isBuiltIn: false,
    channels,
    sections
  };
}

/* =========================================================================
 * Chart Resolution & Unified Song Compiler (Playback + MIDI + WAV)
 * ========================================================================= */

function resolveChartSlots(bars) {
  let lastChord = null;
  return bars.map((bar) => {
    const rawSlots = Array.isArray(bar.chords) && bar.chords.length > 0 ? bar.chords : ['%'];
    const resolved = rawSlots.map((raw) => {
      const parsed = parseChordSymbol(raw);
      if (!parsed || parsed.type === 'repeat') {
        return lastChord;
      }
      if (parsed.type === 'nc') {
        lastChord = parsed;
        return parsed;
      }
      lastChord = parsed;
      return parsed;
    });
    return {
      section: bar.section || '',
      rawSlots,
      resolvedSlots: resolved
    };
  });
}

function resolveSectionForTag(style, tag) {
  const secs = style.sections;
  if (secs[tag]) return secs[tag];
  if (tag === 'C') return secs.A || secs.B || Object.values(secs)[0];
  if (tag === 'D') return secs.B || secs.A || Object.values(secs)[0];
  if (tag === 'B') return secs.A || Object.values(secs)[0];
  return secs.A || Object.values(secs)[0];
}

function getEffectiveChannelConfigs(style, mixerState) {
  const overrides = mixerState?.channels || {};
  const anySolo = style.channels.some((c) => overrides[c.channel]?.solo);
  const globalFx = mixerState?.globalEffects !== false;

  return style.channels.map((chDef) => {
    const ov = overrides[chDef.channel] || {};
    const muted = Boolean(ov.muted);
    const solo = Boolean(ov.solo);
    const audible = anySolo ? solo : !muted;
    return {
      channel: chDef.channel,
      name: chDef.name,
      role: ov.role || chDef.role,
      program: ov.program !== undefined ? ov.program : chDef.program,
      bankMsb: chDef.bankMsb || 0,
      bankLsb: chDef.bankLsb || 0,
      volume: ov.volume !== undefined ? ov.volume : chDef.volume,
      pan: ov.pan !== undefined ? ov.pan : chDef.pan,
      reverb: globalFx
        ? clamp(Math.round((ov.reverb !== undefined ? ov.reverb : chDef.reverb) * (mixerState?.reverbScale ?? 1)), 0, 127)
        : 0,
      chorus: globalFx ? 16 : 0,
      sourceRoot: chDef.sourceRoot || 0,
      sourceQuality: chDef.sourceQuality || 'maj',
      medianPitch: chDef.medianPitch || 64,
      muted,
      solo,
      audible
    };
  });
}

/* =========================================================================
 * Form: repeats, endings, D.C. / D.S., Coda, Fine
 *
 * Optional bar fields (all may be absent):
 *   repeatStart: true          |:  at the start of the bar
 *   repeatEnd:   n (>= 2)      :|  at the end of the bar, play the repeated part n times in all
 *   ending:      1, 2, 3 ...   this bar belongs to that numbered ending (every bar of the bracket)
 *   segno:       true          𝄋 sign at this bar (target of D.S.)
 *   toCoda:      true          "To Coda" at the end of this bar (taken after the D.C./D.S. jump)
 *   coda:        true          the coda starts at this bar
 *   fine:        true          "Fine" at the end of this bar (stop here after the jump)
 *   jump:        'DC' | 'DS' | 'DC al Coda' | 'DS al Coda' | 'DC al Fine' | 'DS al Fine' |
 *                'DC al 2nd Ending' | 'DC al 3rd Ending' (go straight to that ending)
 *                              performed at the end of this bar, once
 * As on most lead sheets, repeats are not taken again after a D.C./D.S., and the last
 * ending of a group is played.
 * ========================================================================= */

const JUMP_TYPES = ['DC', 'DS', 'DC al Coda', 'DS al Coda', 'DC al Fine', 'DS al Fine', 'DC al 2nd Ending', 'DC al 3rd Ending'];

function hasFormMarks(bars) {
  return bars.some((b) => b && (b.repeatStart || b.repeatEnd || b.ending || b.segno || b.toCoda || b.coda || b.fine || b.jump));
}

/** Indices of the written bars in the order they are played (one chorus). */
function getPlayOrder(bars) {
  const n = bars.length;
  if (!hasFormMarks(bars)) return bars.map((_, i) => i);

  // Highest ending number of each run of consecutive ending bars
  const groupMax = new Array(n).fill(0);
  for (let i = 0; i < n; ) {
    if (!bars[i].ending) { i++; continue; }
    let j = i;
    let mx = 0;
    while (j < n && bars[j].ending) { mx = Math.max(mx, bars[j].ending); j++; }
    for (let k = i; k < j; k++) groupMax[k] = mx;
    i = j;
  }
  const segnoIdx = Math.max(0, bars.findIndex((b) => b.segno));

  const order = [];
  let i = 0;
  let pass = 1;
  let repStart = 0;
  let cameBack = false;
  let afterJump = false;
  let jumpType = '';
  let guard = 0;

  while (i < n && guard++ < 4000) {
    const b = bars[i];
    if (b.repeatStart && !cameBack && !afterJump) {
      repStart = i;
      pass = 1;
    }
    cameBack = false;

    if (b.ending) {
      const named = afterJump ? /(\d)(st|nd|rd|th) Ending/.exec(jumpType) : null;
      const wanted = named ? Number(named[1]) : (afterJump ? groupMax[i] : pass);
      if (b.ending !== wanted) {
        // "D.C. al 3rd ending": leave the repeat and go straight to that ending
        if (named) {
          const target = bars.findIndex((x, k) => k > i && x.ending === wanted);
          if (target > 0) { i = target; continue; }
        }
        i++;
        continue;
      }
    }

    order.push(i);

    if (afterJump && b.fine && /Fine/.test(jumpType)) break;
    if (afterJump && b.toCoda && /Coda/.test(jumpType)) {
      const codaIdx = bars.findIndex((x, k) => k > i && x.coda);
      if (codaIdx > 0) { i = codaIdx; continue; }
    }

    if (b.repeatEnd && !afterJump) {
      const takeRepeat = b.ending ? pass < groupMax[i] : pass < Math.max(2, b.repeatEnd);
      if (takeRepeat) {
        pass++;
        i = repStart;
        cameBack = true;
        continue;
      }
      if (!b.ending) {
        repStart = i + 1;
        pass = 1;
      }
    }

    if (b.jump && !afterJump && JUMP_TYPES.includes(b.jump)) {
      afterJump = true;
      jumpType = b.jump;
      i = b.jump.startsWith('DS') ? segnoIdx : 0;
      continue;
    }

    i++;
  }
  return order.length ? order : bars.map((_, k) => k);
}

/* A one-bar drum fill for styles without their own: the groove's first half, then a
 * snare-and-tom run over beats 3 and 4. Other parts keep playing their first pattern bar. */
function makeGenericFill(style, tag, channelConfigs) {
  const drum = channelConfigs.find((c) => c.role === 'drums' && c.audible);
  const base = resolveSectionForTag(style, tag);
  const beatsPerBar = getMeterInfo(style.timeSig).quarterBeatsPerBar;
  const half = beatsPerBar / 2;
  const notes = base.notes.filter((n) => n.beat < beatsPerBar - 0.001 && (!drum || n.ch !== drum.channel || n.beat < half - 0.001));
  if (drum) {
    const run = [38, 38, 50, 50, 48, 47, 45, 43];
    const step = half / run.length;
    run.forEach((pitch, k) => {
      notes.push({ ch: drum.channel, beat: half + k * step, dur: step, pitch, vel: 80 + k * 5 });
    });
  }
  return { bars: 1, notes, synthetic: true };
}

function tonicChordFor(keyPc, keyMode) {
  const name = NOTE_NAMES_FLAT[mod12(keyPc)] + (keyMode === 'minor' ? 'm' : '');
  return parseChordSymbol(name);
}

function compileSongEvents(songState, style, mixerState, options = {}) {
  const bpm = clamp(Number(songState.bpm) || style.defaultBpm || 120, 30, 280);
  const meter = getMeterInfo(style.timeSig);
  const beatsPerBar = meter.quarterBeatsPerBar; // quarter-note beats
  const beatUnit = meter.den;
  const secPerBeat = 60 / bpm;
  const transpose = clamp(Number(songState.transpose) || 0, -12, 12);
  const keyPc = mod12(songState.keyPc || 0);
  const keyMode = songState.keyMode || 'major';
  const sourceRootOverride = songState.sourceRootOverride;

  const repeats = clamp(Number(options.repeats) || 1, 1, 8);
  const includeCountIn = Boolean(options.includeCountIn);
  const useLoopRange = Boolean(
    options.useLoopRange &&
    songState.loopStart !== null &&
    songState.loopEnd !== null
  );

  const resolvedBars = resolveChartSlots(songState.bars);
  const startBar = useLoopRange ? clamp(songState.loopStart, 0, resolvedBars.length - 1) : 0;
  const endBar = useLoopRange ? clamp(songState.loopEnd, startBar, resolvedBars.length - 1) : resolvedBars.length - 1;

  // A set loop range plays its written bars straight through (no repeats or jumps);
  // otherwise the chart is played in performance order.
  const order = useLoopRange
    ? Array.from({ length: endBar - startBar + 1 }, (_, k) => startBar + k)
    : getPlayOrder(songState.bars);

  // Intro / ending (options.intro, options.ending). Styles with their own Intro/Ending
  // sections use them over the tonic chord; otherwise the intro is the last four bars
  // of the chart and the ending is one bar holding the tonic chord.
  const tonic = tonicChordFor(keyPc, keyMode);
  const plan = [];
  if (options.intro) {
    const sec = style.sections && style.sections.Intro;
    if (sec) {
      for (let k = 0; k < sec.bars; k++) plan.push({ kind: 'intro', sectionKey: 'Intro', patternBar: k, slots: [tonic] });
    } else {
      for (const idx of order.slice(-Math.min(4, order.length))) plan.push({ kind: 'intro', barIdx: idx });
    }
  }
  for (let rep = 0; rep < repeats; rep++) {
    order.forEach((idx, k) => plan.push({ kind: 'bar', barIdx: idx, chorus: rep, newChorus: k === 0 }));
  }
  const pushEnding = () => {
    const sec = style.sections && style.sections.Ending;
    if (sec) {
      for (let k = 0; k < sec.bars; k++) plan.push({ kind: 'ending', sectionKey: 'Ending', patternBar: k, slots: [tonic] });
    } else {
      plan.push({ kind: 'hit', slots: [tonic] });
    }
  };
  // Live "end now": finish the current bar, then the ending
  const endAfter = Number.isInteger(options.endAfter) ? options.endAfter : -1;
  if (endAfter >= 0 && endAfter < plan.length) {
    plan.length = endAfter + 1;
    pushEnding();
  } else if (options.ending) {
    pushEnding();
  }
  // Live variation switch (from a plan position on) and a one-bar fill
  const liveVar = options.variationFrom && 'ABCD'.includes(options.variationFrom.tag) ? options.variationFrom : null;
  const fillAt = Number.isInteger(options.fillAt) ? options.fillAt : -1;

  const channelConfigs = getEffectiveChannelConfigs(style, mixerState);
  const configByCh = new Map(channelConfigs.map((c) => [c.channel, c]));

  const events = [];
  const barTimeline = [];
  let cursorBeat = 0;

  if (includeCountIn) {
    for (let k = 0; k < meter.clickCount; k++) {
      const bt = k * meter.clickSpacing;
      events.push({
        type: 'countin',
        channel: 9,
        role: 'drums',
        beat: cursorBeat + bt,
        timeSec: (cursorBeat + bt) * secPerBeat,
        durationBeats: 0.15,
        durationSec: 0.15 * secPerBeat,
        pitch: k === 0 ? 76 : 77,
        velocity: k === 0 ? 112 : 84,
        countInBeat: k + 1
      });
    }
    cursorBeat += beatsPerBar;
  }

  let activeSectionTag = 'A';
  let sectionBarOffset = 0;
  for (let b = 0; b < startBar; b++) {
    if (resolvedBars[b].section) activeSectionTag = resolvedBars[b].section;
  }
  let prevBarIdx = -2;

  for (let pi = 0; pi < plan.length; pi++) {
    {
      const entry = plan[pi];
      const barIdx = entry.barIdx !== undefined ? entry.barIdx : -1;
      const bar = barIdx >= 0 ? resolvedBars[barIdx] : { resolvedSlots: entry.slots, section: '' };

      let sec;
      let patternBar;
      if (entry.sectionKey) {
        sec = style.sections[entry.sectionKey];
        patternBar = entry.patternBar % sec.bars;
      } else {
        if (entry.newChorus) sectionBarOffset = 0;
        if (liveVar && entry.kind === 'bar' && pi >= liveVar.pos) {
          if (liveVar.tag !== activeSectionTag) {
            activeSectionTag = liveVar.tag;
            sectionBarOffset = 0;
          }
        } else if (bar.section && (bar.section !== activeSectionTag || barIdx !== prevBarIdx + 1 || entry.newChorus)) {
          activeSectionTag = bar.section;
          sectionBarOffset = 0;
        }
        sec = resolveSectionForTag(style, activeSectionTag);
        patternBar = entry.kind === 'hit' ? 0 : sectionBarOffset % sec.bars;
        if (pi === fillAt && entry.kind === 'bar') {
          sec = style.sections['Fill' + activeSectionTag] || makeGenericFill(style, activeSectionTag, channelConfigs);
          patternBar = 0;
        }
      }
      if (barIdx >= 0) prevBarIdx = barIdx;
      const patternStartBeat = patternBar * beatsPerBar;
      const patternEndBeat = patternStartBeat + beatsPerBar;

      const slots = bar.resolvedSlots;
      const slotStarts = getSlotStarts(slots.length, style.timeSig);
      const slotEnd = (i) => (i + 1 < slotStarts.length ? slotStarts[i + 1] : beatsPerBar);
      const slotAt = (beatInBar) => {
        let i = slotStarts.length - 1;
        while (i > 0 && beatInBar < slotStarts[i] - 0.001) i--;
        return i;
      };

      barTimeline.push({
        barIndex: entry.kind === 'bar' ? barIdx : -1,
        srcBar: barIdx,
        label: entry.kind === 'bar' ? '' : (entry.kind === 'intro' ? 'Intro' : 'Ending'),
        orderPos: pi,
        startBeat: cursorBeat,
        endBeat: cursorBeat + beatsPerBar,
        slotCount: slots.length,
        slotStarts,
        section: activeSectionTag
      });

      let notesInBar = sec.notes.filter(
        (n) => n.beat >= patternStartBeat - 0.001 && n.beat < patternEndBeat - 0.001
      );
      if (entry.kind === 'hit') {
        // Final hit: the downbeat of the groove, held for the whole bar, plus a crash
        notesInBar = notesInBar
          .filter((n) => n.beat - patternStartBeat < 0.1)
          .map((n) => ({ ...n, dur: beatsPerBar - 0.05 }));
        const drumCh = channelConfigs.find((c) => c.role === 'drums' && c.audible);
        if (drumCh && !notesInBar.some((n) => n.ch === drumCh.channel && n.pitch === 49)) {
          notesInBar.push({ ch: drumCh.channel, beat: patternStartBeat, dur: 1, pitch: 49, vel: 110 });
        }
      }

      const chBeatRoots = new Map();
      for (const n of notesInBar) {
        const cfg = configByCh.get(n.ch);
        if (!cfg || !cfg.audible || cfg.role !== 'chord') continue;
        const sRoot = sourceRootOverride !== null && sourceRootOverride !== undefined
          ? sourceRootOverride
          : cfg.sourceRoot;
        if (mod12(n.pitch - sRoot) === 0) {
          const k = `${n.ch}:${Math.round(n.beat * 16)}`;
          const arr = chBeatRoots.get(k) || [];
          arr.push(n.pitch);
          chBeatRoots.set(k, arr);
        }
      }

      for (const n of notesInBar) {
        const cfg = configByCh.get(n.ch);
        if (!cfg || !cfg.audible) continue;

        const beatInBar = Math.max(0, n.beat - patternStartBeat);
        const slotIdx = slotAt(beatInBar);
        const activeChord = slots[slotIdx];

        if (!activeChord || activeChord.type === 'nc') {
          if (cfg.role !== 'drums') continue;
        }

        let finalPitch;
        if (cfg.role === 'drums') {
          finalPitch = clamp(n.pitch, 0, 127);
        } else {
          const sRoot = sourceRootOverride !== null && sourceRootOverride !== undefined
            ? sourceRootOverride
            : cfg.sourceRoot;
          const k = `${n.ch}:${Math.round(n.beat * 16)}`;
          const rootsHere = chBeatRoots.get(k);
          const isUpperDoubledRoot = rootsHere && rootsHere.length > 1 && n.pitch > Math.min(...rootsHere);

          const realized = realizeChordForTrack(
            n.pitch,
            sRoot,
            cfg.sourceQuality,
            activeChord,
            cfg.role,
            cfg.medianPitch,
            keyPc,
            keyMode,
            { isUpperDoubledRoot }
          );
          finalPitch = clamp(realized + transpose, 0, 127);
        }

        let durBeats = n.dur;
        if (cfg.role !== 'drums') {
          const slotEndInBar = slotEnd(slotIdx);
          const nextEntry = plan[pi + 1];
          const nextSlotChord = slotIdx + 1 < slots.length
            ? slots[slotIdx + 1]
            : (nextEntry
              ? (nextEntry.barIdx !== undefined ? resolvedBars[nextEntry.barIdx].resolvedSlots[0] : nextEntry.slots[0])
              : null);
          const chordChangesAtSlotEnd = !nextSlotChord || !activeChord || nextSlotChord.raw !== activeChord.raw;
          if (chordChangesAtSlotEnd && beatInBar + durBeats > slotEndInBar - 0.03) {
            durBeats = Math.max(0.08, slotEndInBar - beatInBar - 0.03);
          }
        }

        const absBeat = cursorBeat + beatInBar;
        events.push({
          type: 'note',
          channel: cfg.channel,
          role: cfg.role,
          beat: absBeat,
          timeSec: absBeat * secPerBeat,
          durationBeats: durBeats,
          durationSec: durBeats * secPerBeat,
          pitch: finalPitch,
          velocity: clamp(Math.round(n.vel), 1, 127),
          barIndex: barIdx,
          slotIndex: slotIdx
        });
      }

      cursorBeat += beatsPerBar;
      if (!entry.sectionKey) sectionBarOffset++;
    }
  }

  events.sort((a, b) => a.beat - b.beat || a.channel - b.channel || a.pitch - b.pitch);
  // Two voices of a pattern can land on the same pitch after the chord is applied; one key
  // cannot be struck twice at once (a MIDI instrument would cut both at the first note-off),
  // so keep one: the longer and, at equal length, the louder.
  for (let i = events.length - 1; i > 0; i--) {
    const a = events[i - 1], b = events[i];
    if (a.type === 'note' && b.type === 'note' && a.channel === b.channel && a.pitch === b.pitch &&
        Math.abs(a.beat - b.beat) < 1e-6) {
      if (b.durationBeats > a.durationBeats || (b.durationBeats === a.durationBeats && b.velocity > a.velocity)) events[i - 1] = b;
      events.splice(i, 1);
    }
  }

  return {
    events,
    totalBeats: cursorBeat,
    totalSeconds: cursorBeat * secPerBeat,
    bpm,
    beatsPerBar,
    beatUnit,
    channelConfigs,
    barTimeline,
    playOrder: order,
    countInBeats: includeCountIn ? beatsPerBar : 0,
    countInClicks: meter.clickCount,
    countInSpacing: meter.clickSpacing
  };
}

/* =========================================================================
 * Pure-JS Standard MIDI File (Format 1, 480 PPQ) Exporter
 * ========================================================================= */

function writeVLQ(out, value) {
  let v = Math.max(0, Math.round(value));
  const buf = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    buf.push((v & 0x7f) | 0x80);
    v >>= 7;
  }
  for (let i = buf.length - 1; i >= 0; i--) {
    out.push(buf[i]);
  }
}

function writeAsciiBytes(out, str) {
  for (let i = 0; i < str.length; i++) {
    out.push(str.charCodeAt(i) & 0x7f);
  }
}

function writeUint32BE(out, val) {
  out.push((val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff);
}

function writeUint16BE(out, val) {
  out.push((val >>> 8) & 0xff, val & 0xff);
}

function textMetaBytes(metaType, text) {
  const data = Array.from(new TextEncoder().encode(text));
  const out = [0xff, metaType];
  writeVLQ(out, data.length);
  for (const b of data) out.push(b);
  return out;
}

function buildMidiTrackChunk(trackEvents) {
  trackEvents.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const body = [];
  let prevTick = 0;
  for (const ev of trackEvents) {
    const tick = Math.max(prevTick, Math.round(ev.tick));
    writeVLQ(body, tick - prevTick);
    for (const byte of ev.bytes) body.push(byte & 0xff);
    prevTick = tick;
  }

  writeVLQ(body, 0);
  body.push(0xff, 0x2f, 0x00);

  const chunk = [];
  writeAsciiBytes(chunk, 'MTrk');
  writeUint32BE(chunk, body.length);
  for (const b of body) chunk.push(b);
  return chunk;
}

function buildMidiFile(songState, style, mixerState, options = {}) {
  const PPQ = 480;
  const compiled = compileSongEvents(songState, style, mixerState, {
    repeats: options.repeats || 1,
    includeCountIn: Boolean(options.includeCountIn),
    useLoopRange: Boolean(options.useLoopRange),
    intro: Boolean(options.intro),
    ending: Boolean(options.ending)
  });

  const tracks = [];

  const metaEvents = [];
  const title = (songState.title || 'Simple Tracks').slice(0, 80);
  metaEvents.push({ tick: 0, order: 0, bytes: textMetaBytes(0x03, title) });

  const meter = getMeterInfo(style.timeSig);
  const dd = Math.round(Math.log2(meter.den || 4));
  const clocksPerClick = Math.round(24 * meter.clickSpacing);
  metaEvents.push({ tick: 0, order: 1, bytes: [0xff, 0x58, 0x04, meter.num, dd, clocksPerClick, 8] });

  const effKey = getEffectiveKey(songState.keyPc, songState.keyMode, songState.transpose);
  const sfSigned = effKey.mode === 'minor' ? MIDI_KEY_SF_MINOR[effKey.pc] : MIDI_KEY_SF_MAJOR[effKey.pc];
  const sfByte = sfSigned < 0 ? (256 + sfSigned) : sfSigned;
  const miByte = effKey.mode === 'minor' ? 1 : 0;
  metaEvents.push({ tick: 0, order: 2, bytes: [0xff, 0x59, 0x02, sfByte, miByte] });

  const usPerBeat = Math.round(60000000 / compiled.bpm);
  metaEvents.push({
    tick: 0,
    order: 3,
    bytes: [0xff, 0x51, 0x03, (usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff]
  });

  tracks.push(buildMidiTrackChunk(metaEvents));

  const audibleChannels = compiled.channelConfigs.filter((c) => c.audible);
  for (const cfg of audibleChannels) {
    const ch = cfg.channel & 0x0f;
    const trkEvents = [];

    const instLabel = ch === 9 ? 'Drum Kit' : (GM_PROGRAMS[cfg.program] || cfg.name);
    const trackLabel = `Ch ${ch + 1} - ${instLabel}`.slice(0, 64);
    trkEvents.push({ tick: 0, order: 0, bytes: textMetaBytes(0x03, trackLabel) });

    if (ch !== 9) {
      trkEvents.push({ tick: 0, order: 1, bytes: [0xb0 | ch, 0, cfg.bankMsb & 0x7f] });
      trkEvents.push({ tick: 0, order: 2, bytes: [0xb0 | ch, 32, cfg.bankLsb & 0x7f] });
      trkEvents.push({ tick: 0, order: 3, bytes: [0xc0 | ch, cfg.program & 0x7f] });
    } else {
      trkEvents.push({ tick: 0, order: 3, bytes: [0xc0 | ch, 0] });
    }

    trkEvents.push({ tick: 0, order: 4, bytes: [0xb0 | ch, 7, clamp(cfg.volume, 0, 127)] });
    trkEvents.push({ tick: 0, order: 5, bytes: [0xb0 | ch, 10, clamp(cfg.pan, 0, 127)] });
    trkEvents.push({ tick: 0, order: 6, bytes: [0xb0 | ch, 91, clamp(cfg.reverb, 0, 127)] });
    trkEvents.push({ tick: 0, order: 7, bytes: [0xb0 | ch, 93, clamp(cfg.chorus, 0, 127)] });

    for (const ev of compiled.events) {
      if (ev.channel !== cfg.channel) continue;
      if (ev.type !== 'note' && ev.type !== 'countin') continue;
      const startTick = Math.round(ev.beat * PPQ);
      const endTick = Math.max(startTick + 12, Math.round((ev.beat + ev.durationBeats) * PPQ));
      trkEvents.push({ tick: startTick, order: 20, bytes: [0x90 | ch, ev.pitch & 0x7f, ev.velocity & 0x7f] });
      trkEvents.push({ tick: endTick, order: 10, bytes: [0x80 | ch, ev.pitch & 0x7f, 0] });
    }

    tracks.push(buildMidiTrackChunk(trkEvents));
  }

  const out = [];
  writeAsciiBytes(out, 'MThd');
  writeUint32BE(out, 6);
  writeUint16BE(out, 1);
  writeUint16BE(out, tracks.length);
  writeUint16BE(out, PPQ);

  for (const trk of tracks) {
    for (const b of trk) out.push(b);
  }

  return new Uint8Array(out);
}

/* =========================================================================
 * Sample Starter Charts (3 Instant Charts)
 * ========================================================================= */

const SAMPLE_CHARTS = [
  {
    id: 'blues-bb',
    name: '12-Bar Blues in Bb',
    title: '12-Bar Blues in Bb',
    styleId: 'blues-shuffle',
    keyPc: 10,
    keyMode: 'major',
    bpm: 108,
    bars: [
      { section: 'A', chords: ['Bb7'] },
      { section: '', chords: ['Eb7'] },
      { section: '', chords: ['Bb7'] },
      { section: '', chords: ['Fm7', 'Bb7'] },
      { section: 'B', chords: ['Eb7'] },
      { section: '', chords: ['Edim7'] },
      { section: '', chords: ['Bb7/F'] },
      { section: '', chords: ['G7b9'] },
      { section: '', chords: ['Cm7'] },
      { section: '', chords: ['F7'] },
      { section: '', chords: ['Bb7', 'G7'] },
      { section: '', chords: ['Cm7', 'F7'] }
    ]
  },
  {
    id: 'jazz-ii-v-i-c',
    name: 'Jazz ii-V-I Turnaround in C',
    title: 'Jazz ii-V-I Turnaround in C',
    styleId: 'jazz-swing',
    keyPc: 0,
    keyMode: 'major',
    bpm: 132,
    bars: [
      { section: 'A', chords: ['Cmaj7'] },
      { section: '', chords: ['A7b9'] },
      { section: '', chords: ['Dm7'] },
      { section: '', chords: ['G7'] },
      { section: '', chords: ['Cmaj7/E'] },
      { section: '', chords: ['Ebdim7'] },
      { section: '', chords: ['Dm7/C'] },
      { section: '', chords: ['G7/B'] },
      { section: 'B', chords: ['Gm7'] },
      { section: '', chords: ['C7'] },
      { section: '', chords: ['Fmaj7'] },
      { section: '', chords: ['Fm7', 'Bb7'] },
      { section: '', chords: ['Em7', 'A7'] },
      { section: '', chords: ['Dm7', 'G7alt'] },
      { section: '', chords: ['Cmaj7', 'A7'] },
      { section: '', chords: ['Dm7', 'G7'] }
    ]
  },
  {
    id: 'bossa-dm',
    name: 'Bossa Standard in Dm',
    title: 'Bossa Standard in Dm',
    styleId: 'bossa-nova',
    keyPc: 2,
    keyMode: 'minor',
    bpm: 126,
    bars: [
      { section: 'A', chords: ['Dm7'] },
      { section: '', chords: ['Dm7/C'] },
      { section: '', chords: ['Em7b5'] },
      { section: '', chords: ['A7b9'] },
      { section: '', chords: ['Dm7'] },
      { section: '', chords: ['D7b9'] },
      { section: '', chords: ['Gm7'] },
      { section: '', chords: ['%'] },
      { section: 'B', chords: ['Gm7'] },
      { section: '', chords: ['C7'] },
      { section: '', chords: ['Fmaj7'] },
      { section: '', chords: ['Bb7#11'] },
      { section: '', chords: ['Em7b5'] },
      { section: '', chords: ['A7alt'] },
      { section: '', chords: ['Dm6'] },
      { section: '', chords: ['Em7b5', 'A7b9'] }
    ]
  }
];


window.StyleEngine = { getPlayOrder, JUMP_TYPES, hasFormMarks, GM_PROGRAMS, KEY_ROOTS, NOTE_NAMES_SHARP, NOTE_NAMES_FLAT, NOTE_NAMES_NEUTRAL, mod12, clamp, getMeterInfo, getSlotStarts, getSlotWeights, preferFlatsForKey, isNeutralKey, pitchClassToName, getEffectiveKey, parseNoteName, parseChordSymbol, transposeChordSymbol, formatChordDisplay, realizeChordForTrack, getPresetStyles, getPresetStyleById, parseStyleFile, resolveChartSlots, getEffectiveChannelConfigs, compileSongEvents, buildMidiFile, SAMPLE_CHARTS };
})();
