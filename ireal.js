/* Simple Tracks — ireal.js: imports iReal Pro songs and playlists (irealb:// links).
 * Copyright (C) 2026 Francisco Ruiz. GNU GPL v3 or later.
 *
 * The irealb:// format is not published; this follows the reading worked out by
 * Stephen Irons (Accompaniser), pianosnake (ireal-reader) and pyRealParser:
 *   - the link is percent-encoded; songs are separated by "===", the playlist name comes last
 *   - fields are separated by "=": title, composer, style, key, [transpose], music, ...
 *   - the music starts after "1r34LbKcu7" and is scrambled in 50-character blocks
 * The chart language (bars, repeats, endings, codas) is described at
 * irealpro.com/ireal-pro-file-format.
 */
"use strict";
(() => {
const { parseChordSymbol, getPresetStyles, getMeterInfo } = window.StyleEngine;

const MUSIC_PREFIX = '1r34LbKcu7';
// A link runs to the next quote or whitespace (charts can contain < and > in comments)
const LINK_RE = /irealb(?:ook)?:\/\/[^"'\s]+/g;

// ---------- Unscrambling ----------
function obfusc50(s) {
  const out = s.split('');
  for (let i = 0; i < 5; i++) { out[49 - i] = s[i]; out[i] = s[49 - i]; }
  for (let i = 10; i < 24; i++) { out[49 - i] = s[i]; out[i] = s[49 - i]; }
  return out.join('');
}

function unscramble(s) {
  let r = '';
  while (s.length > 50) {
    const p = s.substring(0, 50);
    s = s.substring(50);
    r += s.length < 2 ? p : obfusc50(p);
  }
  return r + s;
}

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch (_e) {
    return s.replace(/%([0-9A-Fa-f]{2})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
  }
}

// ---------- Chord symbols: iReal -> Simple Tracks ----------
const QUALITY_MAP = [
  [/^-b6$/, 'm#5'],
  [/^7susadd3$/, '7sus'],
  [/^\^$/, 'maj7'],            // iReal shows ^ as a triangle: major seventh
  [/^-\^/, 'mmaj'],
  [/^\^/, 'maj'],
  [/^-/, 'm'],
  [/^h7?$/, 'm7b5'],
  [/^h9$/, 'm9b5'],
  [/^o7$/, 'dim7'],
  [/^o$/, 'dim']
];

function convertChord(root, quality, bass, warnings) {
  let q = quality || '';
  for (const [re, rep] of QUALITY_MAP) {
    if (re.test(q)) { q = q.replace(re, rep); break; }
  }
  const sym = root + q + (bass ? '/' + bass : '');
  if (parseChordSymbol(sym)) return sym;
  // Simplify step by step (drop trailing alterations) and report it
  for (let cut = q.length - 1; cut >= 0; cut--) {
    const tryQ = q.slice(0, cut);
    const trySym = root + tryQ + (bass ? '/' + bass : '');
    if (parseChordSymbol(trySym)) {
      warnings.add(`${root}${quality}${bass ? '/' + bass : ''} → ${trySym}`);
      return trySym;
    }
  }
  warnings.add(`${root}${quality} → ${root}`);
  return root;
}

// ---------- Chart language -> bars ----------
const CHORD_RE = /^([A-GW][b#]?)([+\-^\dhobsuadlt#]*)(\/([A-G][b#]?))?/;

function parseMusic(music, warnings) {
  const measures = [];
  const newMeasure = () => { const m = { chords: [], marks: {} }; measures.push(m); return m; };
  let cur = newMeasure();
  let timeSig = null;
  let pendingSection = '';
  let pendingStart = {};   // marks that belong to the next bar with chords
  let activeEnding = 0;
  let pendingJump = '';
  let pendingTimes = 0;
  let lastChord = null;
  const qMarks = [];       // { measure, atStart }

  const lastFilled = () => {
    for (let k = measures.length - 1; k >= 0; k--) {
      if (measures[k].chords.length || measures[k].repeatOf) return measures[k];
    }
    return null;
  };
  const isEmpty = (m) => !m.chords.length && !m.repeatOf;
  const markEnd = (key, val) => {
    const m = isEmpty(cur) ? lastFilled() : cur;
    if (m) m.marks[key] = val;
  };
  const barline = () => {
    if (!isEmpty(cur)) cur = newMeasure();
    if (activeEnding) cur.marks.ending = activeEnding;
  };
  const applyPendingJump = () => {
    if (pendingJump) { markEnd('jump', pendingJump); pendingJump = ''; }
  };

  let s = music;
  let guard = 0;
  while (s.length && guard++ < 20000) {
    let m;
    if (s.startsWith('XyQ')) { s = s.slice(3); continue; }
    if (s.startsWith('Kcl')) { barline(); cur.repeatOf = 1; s = s.slice(3); continue; }
    if (s.startsWith('LZ')) { barline(); s = s.slice(2); continue; }
    if ((m = /^\*(\w)/.exec(s))) {
      const tag = m[1].toUpperCase();
      pendingSection = 'ABCD'.includes(tag) ? tag : (tag === 'V' ? 'A' : '');
      if (isEmpty(cur)) delete cur.marks.ending;
      activeEnding = 0;
      s = s.slice(2);
      continue;
    }
    if ((m = /^<([^>]*)>/.exec(s))) {
      const text = m[1].trim();
      const t = text.toLowerCase().replace(/\s+/g, ' ');
      let jump = '';
      if (/d\.?\s?c\.? al coda/.test(t)) jump = 'DC al Coda';
      else if (/d\.?\s?s\.? al coda/.test(t)) jump = 'DS al Coda';
      else if (/d\.?\s?c\.? al fine/.test(t)) jump = 'DC al Fine';
      else if (/d\.?\s?s\.? al fine/.test(t)) jump = 'DS al Fine';
      else if (/d\.?\s?c\.? al (2nd|second)/.test(t)) jump = 'DC al 2nd Ending';
      else if (/d\.?\s?c\.? al (3rd|third)/.test(t)) jump = 'DC al 3rd Ending';
      else if (/^d\.?\s?c\.?$/.test(t)) jump = 'DC';
      else if (/^d\.?\s?s\.?$/.test(t)) jump = 'DS';
      if (jump) pendingJump = jump;
      else if (/^fine$/.test(t)) markEnd('fine', true);
      else if ((m = /^(\d+)\s*x$/.exec(t)) || (m = /^(\d+)\s*times?$/.exec(t))) pendingTimes = Number(m[1]);
      s = s.slice(s.indexOf('>') + 1);
      continue;
    }
    if ((m = /^T(\d)(\d)/.exec(s))) {
      let num = Number(m[1]);
      let den = Number(m[2]);
      if (num === 1 && den === 2) { num = 12; den = 8; }
      const sig = [num, den];
      if (!timeSig) timeSig = sig;
      else if (sig[0] !== timeSig[0] || sig[1] !== timeSig[1]) {
        warnings.add(`time signature changes to ${num}/${den} mid-song (not supported; kept ${timeSig[0]}/${timeSig[1]})`);
      }
      s = s.slice(3);
      continue;
    }
    if ((m = /^N(\d)/.exec(s))) {
      activeEnding = Number(m[1]);
      cur.marks.ending = activeEnding;
      s = s.slice(2);
      continue;
    }
    const c = s[0];
    if (c === '{') {
      barline();
      activeEnding = 0;
      delete cur.marks.ending;
      cur.marks.repeatStart = true;
      s = s.slice(1);
      continue;
    }
    if (c === '}') {
      markEnd('repeatEnd', pendingTimes || 2);
      pendingTimes = 0;
      activeEnding = 0;
      barline();
      s = s.slice(1);
      continue;
    }
    if (c === '[' || c === '|') { if (c === '[') activeEnding = 0; barline(); s = s.slice(1); continue; }
    if (c === ']' || c === 'Z') {
      applyPendingJump();
      activeEnding = 0;
      barline();
      delete cur.marks.ending;
      s = s.slice(1);
      continue;
    }
    if (c === 'S') { cur.marks.segno = true; s = s.slice(1); continue; }
    if (c === 'Q') { qMarks.push({ measure: cur, atStart: isEmpty(cur) }); s = s.slice(1); continue; }
    if (c === 'x') { cur.repeatOf = 1; s = s.slice(1); continue; }
    if (c === 'r') {
      // Two-bar repeat: this bar and the next one (a placeholder, filled in below)
      cur.repeatOf = 2;
      cur = newMeasure();
      cur.repeatOf = -1;
      if (activeEnding) cur.marks.ending = activeEnding;
      s = s.slice(1);
      continue;
    }
    if (c === 'n') { cur.chords.push('N.C.'); s = s.slice(1); continue; }
    if (c === 'p') { if (cur.chords.length) cur.chords.push('%'); s = s.slice(1); continue; }
    if (c === '(') { const e = s.indexOf(')'); s = e > 0 ? s.slice(e + 1) : s.slice(1); continue; }
    if ((m = CHORD_RE.exec(s))) {
      let root = m[1];
      let quality = m[2];
      const bass = m[4] || '';
      if (root === 'W') {
        if (!lastChord) { s = s.slice(m[0].length); continue; }
        root = lastChord.root;
        quality = lastChord.quality;
      } else {
        lastChord = { root, quality };
      }
      if (pendingSection && isEmpty(cur)) { cur.marks.section = pendingSection; pendingSection = ''; }
      cur.chords.push(convertChord(root, quality, bass, warnings));
      s = s.slice(m[0].length);
      continue;
    }
    // Spacers, commas, small/large chord size, fermata, player end mark, stray text
    s = s.slice(1);
  }
  applyPendingJump();

  // Codas: two signs = "To Coda" and the coda itself; a single sign marks an outro only
  if (qMarks.length >= 2) {
    const first = qMarks[0];
    const last = qMarks[qMarks.length - 1];
    const idxFirst = measures.indexOf(first.measure);
    const toCodaBar = first.atStart ? measures.slice(0, idxFirst).reverse().find((mm) => !isEmpty(mm)) : first.measure;
    if (toCodaBar) toCodaBar.marks.toCoda = true;
    const idxLast = measures.indexOf(last.measure);
    const codaBar = last.atStart ? last.measure : measures.slice(idxLast + 1).find((mm) => !isEmpty(mm));
    if (codaBar) codaBar.marks.coda = true;
  }

  // Fill one- and two-bar repeat signs, then drop empty measures (moving their marks)
  const out = [];
  for (let k = 0; k < measures.length; k++) {
    const mm = measures[k];
    if (mm.repeatOf === 1 && out.length >= 1) {
      mm.chords = out[out.length - 1].chords.slice();
    } else if (mm.repeatOf === 2 && out.length >= 2) {
      const next = measures[k + 1];
      if (next && next.repeatOf === -1) next.chords = out[out.length - 1].chords.slice();
      mm.chords = out[out.length - 2].chords.slice();
    }
    if (!mm.chords.length) {
      // Marks on an empty measure: start marks go to the next bar, end marks to the previous one
      const { repeatEnd, jump, fine, toCoda, ...startMarks } = mm.marks;
      const prev = out[out.length - 1];
      if (prev) {
        if (repeatEnd) prev.marks.repeatEnd = repeatEnd;
        if (jump) prev.marks.jump = jump;
        if (fine) prev.marks.fine = true;
        if (toCoda) prev.marks.toCoda = true;
      }
      const next = measures[k + 1];
      if (next) {
        delete startMarks.ending;
        Object.assign(next.marks, Object.fromEntries(Object.entries(startMarks).filter(([key]) => !(key in next.marks))));
      }
      continue;
    }
    out.push(mm);
  }

  const bars = out.map((mm) => {
    const bar = { section: mm.marks.section || '', chords: mm.chords.slice(0, 4) };
    if (mm.chords.length > 4) warnings.add('a bar with more than 4 chords was cut to 4');
    for (const key of ['repeatStart', 'repeatEnd', 'ending', 'segno', 'toCoda', 'coda', 'fine', 'jump']) {
      if (mm.marks[key]) bar[key] = mm.marks[key];
    }
    return bar;
  });
  return { bars, timeSig: timeSig || [4, 4] };
}

// ---------- Key and style ----------
const NOTE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function parseKey(key) {
  const m = /^([A-G])([b#]?)(-?)/.exec(key || '');
  if (!m) return { keyPc: 0, keyMode: 'major' };
  const pc = (NOTE_PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  return { keyPc: pc, keyMode: m[3] ? 'minor' : 'major' };
}

/** Pick the built-in style closest to an iReal style name and meter. */
function mapStyle(iStyle, timeSig) {
  const t = (iStyle || '').toLowerCase();
  const presets = getPresetStyles();
  const byId = (id) => presets.find((p) => p.id === id);
  let id = 'jazz-swing';
  if (timeSig[0] === 3 && timeSig[1] === 4 || /waltz/.test(t)) id = 'jazz-waltz';
  else if (/bossa/.test(t)) id = 'bossa-nova';
  else if (/samba|latin|salsa|cha|mambo|son\b|afro|rumba|bolero|songo|merengue|cumbia|tango/.test(t)) id = 'latin-son';
  else if (/ballad/.test(t)) id = 'slow-ballad';
  else if (/blues|shuffle/.test(t)) id = 'blues-shuffle';
  else if (/funk|soul|r&b|rnb|disco|hip|groove/.test(t)) id = 'funk';
  else if (/reggae|ska/.test(t)) id = 'reggae';
  else if (/rock|pop|country|folk|bluegrass|gospel|even 8|8th/.test(t)) id = 'pop-rock';
  return byId(id) || presets[0];
}

// ---------- Songs and playlists ----------
function makeSong(data, oldFormat) {
  const warnings = new Set();
  const parts = data.split(/=+/).filter((x) => x !== '');
  if (parts.length < 4) return null;
  let musicIdx = parts.findIndex((p) => p.startsWith(MUSIC_PREFIX));
  let music;
  if (musicIdx >= 0) {
    music = unscramble(parts[musicIdx].slice(MUSIC_PREFIX.length));
  } else if (oldFormat) {
    musicIdx = parts.findIndex((p, k) => k >= 4 && /[|[\]{}]/.test(p));
    if (musicIdx < 0) return null;
    music = parts[musicIdx];
  } else {
    return null;
  }
  const [title, composer, iStyle, key] = parts;
  let transpose = 0;
  if (musicIdx === 5 && /^-?\d+$/.test(parts[4])) transpose = Number(parts[4]);
  const tail = parts.slice(musicIdx + 1).filter((p) => /^\d+$/.test(p));
  const bpm = tail.length ? Number(tail[0]) : 0;

  const { bars, timeSig } = parseMusic(music, warnings);
  if (!bars.length) return null;
  if (transpose) warnings.add(`the chart was saved transposed by ${transpose} semitones in iReal Pro; imported as written`);
  return {
    title: title || 'Untitled',
    composer: (composer || '').replace(/^(\S+)\s+(\S+)$/, '$2 $1'),
    iStyle: iStyle || '',
    key: key || 'C',
    ...parseKey(key),
    bpm: bpm > 0 ? bpm : 0,
    timeSig,
    bars,
    warnings: [...warnings]
  };
}

/** Find every irealb:// link in some text (a pasted link, or a saved forum page). */
function parseIRealText(text) {
  const links = String(text || '').match(LINK_RE) || [];
  const playlists = [];
  for (let link of links) {
    // Links copied out of a web page may carry HTML entities or a trailing tag
    link = link.replace(/<\/a>.*$/i, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'");
    const oldFormat = link.startsWith('irealbook://');
    const body = safeDecode(link.replace(/^irealb(?:ook)?:\/\//, ''));
    const parts = body.split('===');
    let name = '';
    if (parts.length > 1) name = parts.pop();
    const songs = parts.map((p) => makeSong(p, oldFormat)).filter(Boolean);
    if (songs.length) playlists.push({ name: name || (songs.length === 1 ? songs[0].title : 'iReal Pro songs'), songs, link });
  }
  return playlists;
}

window.SimpleTracksIReal = { parseIRealText, mapStyle, unscramble };
})();
