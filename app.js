/*
 * Simple Jam — app.js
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


const {
  GM_PROGRAMS,
  KEY_ROOTS,
  NOTE_NAMES_FLAT,
  NOTE_NAMES_NEUTRAL,
  NOTE_NAMES_SHARP,
  SAMPLE_CHARTS,
  clamp,
  getEffectiveKey,
  getPresetStyles,
  getPresetStyleById,
  formatChordDisplay,
  transposeChordSymbol,
  getMeterInfo,
  getSlotWeights,
  getPlayOrder,
  parseChordSymbol,
  parseStyleFile,
  resolveChartSlots,
  getEffectiveChannelConfigs,
  compileSongEvents,
  buildMidiFile
} = window.StyleEngine;

const { AudioEngine, formatBytes } = window.AudioEngineLib;

const THEME_STORAGE_KEY = 'simple-tracks-theme';
const SESSION_STORAGE_KEY = 'simple-tracks-session';
const SECTION_CYCLE = ['', 'A', 'B', 'C', 'D'];
const ROLE_CYCLE = ['drums', 'bass', 'chord'];
const PICKER_QUALITIES = [
  { label: 'maj', val: '' },
  { label: 'm', val: 'm' },
  { label: '7', val: '7' },
  { label: 'maj7', val: 'maj7' },
  { label: 'm7', val: 'm7' },
  { label: 'm7b5', val: 'm7b5' },
  { label: 'dim7', val: 'dim7' },
  { label: '6', val: '6' },
  { label: 'm6', val: 'm6' },
  { label: 'sus4', val: 'sus4' },
  { label: '7sus4', val: '7sus4' },
  { label: 'add9', val: 'add9' },
  { label: '9', val: '9' },
  { label: 'm9', val: 'm9' },
  { label: 'maj9', val: 'maj9' },
  { label: '7b9', val: '7b9' },
  { label: '7#9', val: '7#9' },
  { label: '7#11', val: '7#11' },
  { label: '7b13', val: '7b13' },
  { label: '7alt', val: '7alt' }
];

const engine = new AudioEngine();

/* =========================================================================
 * Application State
 * ========================================================================= */

const state = {
  title: 'Jazz ii-V-I Turnaround in C',
  keyPc: 0,
  keyMode: 'major',
  chartMeter: [4, 4], // the chart's own time signature; the style must match it
  bpm: 132,
  transpose: 0,
  loopEnabled: true,
  countInEnabled: true,
  introEnabled: false,
  endingEnabled: false,
  loopStart: null,
  loopEnd: null,
  sourceRootOverride: null, // null = auto/CASM, 0..11 = manual override
  bars: [],
  style: getPresetStyleById('jazz-swing'),
  customStyle: null,
  mixer: {
    globalEffects: true,
    channels: {}
  },
  // UI transient state
  editingBarIndex: null,
  loopPickMode: false,
  loopPickAnchor: null,
  playheadBar: 0,
  playheadSlot: 0,
  playheadLabel: '',
  playheadNextBar: null,
  formBarIndex: null,
  playheadPos: -1,
  // Live arranger controls (MIDI controller): last until "Follow chart" or Stop
  live: { variation: null, fromPos: 0, fillPos: null, endAfterPos: null, forceIntro: false },
  // Keyboard accompaniment: the chords played on a MIDI keyboard drive the band
  acmp: { on: false, running: false, starting: false, chord: '', introPending: false, baseTag: 'A', planLen: 0, keyInfo: '' },
  masterVolume: 0.85,
  isCountIn: false,
  countInBeat: 0,
  pickerBarIndex: null,
  pickerRoot: 'C',
  pickerQuality: 'maj7',
  pickerBass: '',
  tapTimes: [],
  exportingWav: false
};

/* =========================================================================
 * DOM References
 * ========================================================================= */

const dom = {
  dropOverlay: document.getElementById('dropOverlay'),
  playBtn: document.getElementById('playBtn'),
  playBtnIcon: document.getElementById('playBtnIcon'),
  playBtnLabel: document.getElementById('playBtnLabel'),
  loopBtn: document.getElementById('loopBtn'),
  countInBtn: document.getElementById('countInBtn'),
  introBtn: document.getElementById('introBtn'),
  acmpBtn: document.getElementById('acmpBtn'),
  midiKeysChannel: document.getElementById('midiKeysChannel'),
  midiKeysSplit: document.getElementById('midiKeysSplit'),
  midiKeysLast: document.getElementById('midiKeysLast'),
  endingBtn: document.getElementById('endingBtn'),
  songsBtn: document.getElementById('songsBtn'),
  midiBtn: document.getElementById('midiBtn'),
  midiModal: document.getElementById('midiModal'),
  midiCloseBtn: document.getElementById('midiCloseBtn'),
  midiStatus: document.getElementById('midiStatus'),
  midiEnableBtn: document.getElementById('midiEnableBtn'),
  midiOutputSelect: document.getElementById('midiOutputSelect'),
  midiLastMsg: document.getElementById('midiLastMsg'),
  midiMapBody: document.getElementById('midiMapBody'),
  midiClearAllBtn: document.getElementById('midiClearAllBtn'),
  liveBadge: document.getElementById('liveBadge'),
  varBtns: { A: document.getElementById('varABtn'), B: document.getElementById('varBBtn'), C: document.getElementById('varCBtn'), D: document.getElementById('varDBtn') },
  chartVarBtn: document.getElementById('chartVarBtn'),
  fillBtn: document.getElementById('fillBtn'),
  masterVolSlider: document.getElementById('masterVolSlider'),
  drumsVolSlider: document.getElementById('drumsVolSlider'),
  bassVolSlider: document.getElementById('bassVolSlider'),
  chordsVolSlider: document.getElementById('chordsVolSlider'),
  reverbSlider: document.getElementById('reverbSlider'),
  sliderWraps: { drums: document.getElementById('drumsSliderWrap'), bass: document.getElementById('bassSliderWrap'), chord: document.getElementById('chordsSliderWrap') },
  midiBankMsb: document.getElementById('midiBankMsb'),
  midiBankLsb: document.getElementById('midiBankLsb'),
  midiUseStyleBank: document.getElementById('midiUseStyleBank'),
  songsModal: document.getElementById('songsModal'),
  songsCloseBtn: document.getElementById('songsCloseBtn'),
  songsListSelect: document.getElementById('songsListSelect'),
  songsSearch: document.getElementById('songsSearch'),
  songsRemoveBtn: document.getElementById('songsRemoveBtn'),
  songsList: document.getElementById('songsList'),
  songsEmpty: document.getElementById('songsEmpty'),
  irealPasteBox: document.getElementById('irealPasteBox'),
  irealImportBtn: document.getElementById('irealImportBtn'),
  irealFileBtn: document.getElementById('irealFileBtn'),
  irealFileInput: document.getElementById('irealFileInput'),
  formPopover: document.getElementById('formPopover'),
  fpBarLabel: document.getElementById('fpBarLabel'),
  fpCloseBtn: document.getElementById('fpCloseBtn'),
  fpRepeatStart: document.getElementById('fpRepeatStart'),
  fpRepeatEnd: document.getElementById('fpRepeatEnd'),
  fpEnding: document.getElementById('fpEnding'),
  fpSegno: document.getElementById('fpSegno'),
  fpToCoda: document.getElementById('fpToCoda'),
  fpCoda: document.getElementById('fpCoda'),
  fpFine: document.getElementById('fpFine'),
  fpJump: document.getElementById('fpJump'),
  bpmInput: document.getElementById('bpmInput'),
  tapTempoBtn: document.getElementById('tapTempoBtn'),
  keyRootSelect: document.getElementById('keyRootSelect'),
  keyModeSelect: document.getElementById('keyModeSelect'),
  transDownBtn: document.getElementById('transDownBtn'),
  transResetBtn: document.getElementById('transResetBtn'),
  transUpBtn: document.getElementById('transUpBtn'),

  sf2PillBtn: document.getElementById('sf2PillBtn'),
  sf2Dot: document.getElementById('sf2Dot'),
  sf2PillText: document.getElementById('sf2PillText'),
  sf2Popover: document.getElementById('sf2Popover'),
  sf2StatusDetail: document.getElementById('sf2StatusDetail'),
  sf2VendorNotice: document.getElementById('sf2VendorNotice'),
  loadSf2Btn: document.getElementById('loadSf2Btn'),
  clearSf2Btn: document.getElementById('clearSf2Btn'),

  saveChartBtn: document.getElementById('saveChartBtn'),
  loadChartBtn: document.getElementById('loadChartBtn'),
  exportMenuBtn: document.getElementById('exportMenuBtn'),
  exportPopover: document.getElementById('exportPopover'),
  exportRepeatsSelect: document.getElementById('exportRepeatsSelect'),
  exportScopeSelect: document.getElementById('exportScopeSelect'),
  exportMidiBtn: document.getElementById('exportMidiBtn'),
  exportAudioBtn: document.getElementById('exportAudioBtn'),
  exportFormatSelect: document.getElementById('exportFormatSelect'),
  wavProgressWrap: document.getElementById('wavProgressWrap'),
  wavProgressBar: document.getElementById('wavProgressBar'),
  wavProgressLabel: document.getElementById('wavProgressLabel'),

  themeToggleBtn: document.getElementById('themeToggleBtn'),
  helpBtn: document.getElementById('helpBtn'),

  styleSelect: document.getElementById('styleSelect'),
  loadStyleBtn: document.getElementById('loadStyleBtn'),
  sourceRootWrap: document.getElementById('sourceRootWrap'),
  sourceRootSelect: document.getElementById('sourceRootSelect'),
  casmBadge: document.getElementById('casmBadge'),
  sampleChartSelect: document.getElementById('sampleChartSelect'),
  meterSelect: document.getElementById('meterSelect'),
  meterWarning: document.getElementById('meterWarning'),
  undoBtn: document.getElementById('undoBtn'),
  redoBtn: document.getElementById('redoBtn'),
  mixerToggleBtn: document.getElementById('mixerToggleBtn'),
  mixerCount: document.getElementById('mixerCount'),

  toastBanner: document.getElementById('toastBanner'),
  toastText: document.getElementById('toastText'),
  toastCloseBtn: document.getElementById('toastCloseBtn'),

  songTitleInput: document.getElementById('songTitleInput'),
  effectiveKeyBadge: document.getElementById('effectiveKeyBadge'),
  timeSigBadge: document.getElementById('timeSigBadge'),
  barCounterText: document.getElementById('barCounterText'),
  nowLabel: document.getElementById('nowLabel'),
  currentChordDisplay: document.getElementById('currentChordDisplay'),
  nextChordDisplay: document.getElementById('nextChordDisplay'),

  addBarsBtn: document.getElementById('addBarsBtn'),
  dupSectionBtn: document.getElementById('dupSectionBtn'),
  setLoopModeBtn: document.getElementById('setLoopModeBtn'),
  clearLoopBtn: document.getElementById('clearLoopBtn'),
  loopStatusHint: document.getElementById('loopStatusHint'),
  chartGrid: document.getElementById('chartGrid'),

  mixerDrawer: document.getElementById('mixerDrawer'),
  globalFxToggle: document.getElementById('globalFxToggle'),
  resetMixerBtn: document.getElementById('resetMixerBtn'),
  closeMixerBtn: document.getElementById('closeMixerBtn'),
  mixerList: document.getElementById('mixerList'),

  chordPickerPopover: document.getElementById('chordPickerPopover'),
  cpBarLabel: document.getElementById('cpBarLabel'),
  cpPreview: document.getElementById('cpPreview'),
  cpCloseBtn: document.getElementById('cpCloseBtn'),
  cpRootGrid: document.getElementById('cpRootGrid'),
  cpQualityGrid: document.getElementById('cpQualityGrid'),
  cpBassGrid: document.getElementById('cpBassGrid'),
  cpRepeatBtn: document.getElementById('cpRepeatBtn'),
  cpNcBtn: document.getElementById('cpNcBtn'),
  cpAppendBtn: document.getElementById('cpAppendBtn'),
  cpApplyBtn: document.getElementById('cpApplyBtn'),

  helpModal: document.getElementById('helpModal'),
  helpCloseBtn: document.getElementById('helpCloseBtn'),

  sf2FileInput: document.getElementById('sf2FileInput'),
  styleFileInput: document.getElementById('styleFileInput'),
  chartFileInput: document.getElementById('chartFileInput')
};

/* =========================================================================
 * Toast & Utility Helpers
 * ========================================================================= */

let toastTimer = null;

function showToast(message, variant = 'info', autoHideMs = 6000) {
  dom.toastText.textContent = message;
  dom.toastBanner.className = 'toast-banner';
  if (variant === 'warn') dom.toastBanner.classList.add('toast-warn');
  else if (variant === 'error') dom.toastBanner.classList.add('toast-error');
  dom.toastBanner.hidden = false;

  if (toastTimer) clearTimeout(toastTimer);
  if (autoHideMs > 0) {
    toastTimer = setTimeout(() => {
      dom.toastBanner.hidden = true;
    }, autoHideMs);
  }
}

function hideToast() {
  dom.toastBanner.hidden = true;
  if (toastTimer) clearTimeout(toastTimer);
}

function slugifyFilename(title, fallback = 'simple-jam') {
  const clean = (title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return clean || fallback;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function formatPanLabel(val) {
  const delta = (val | 0) - 64;
  if (Math.abs(delta) <= 1) return 'C';
  return delta < 0 ? `L${Math.abs(delta)}` : `R${delta}`;
}

function getSongStateSnapshot() {
  return {
    title: state.title,
    keyPc: state.keyPc,
    keyMode: state.keyMode,
    bpm: state.bpm,
    transpose: state.transpose,
    loopEnabled: state.loopEnabled,
    loopStart: state.loopStart,
    loopEnd: state.loopEnd,
    sourceRootOverride: state.sourceRootOverride,
    bars: state.bars
  };
}

function maxSlotsPerBar() {
  return getMeterInfo(state.chartMeter).maxSlots;
}

/* =========================================================================
 * Chart meter and Undo / Redo
 * ========================================================================= */

const sameMeter = (x, y) => Array.isArray(x) && Array.isArray(y) && x[0] === y[0] && x[1] === y[1];

/** The chart is written in its own meter; a style can only play its own. Shown in red when they differ. */
function updateMeterWarning() {
  const cm = state.chartMeter, sm = state.style?.timeSig || [4, 4];
  const bad = !sameMeter(cm, sm);
  dom.meterWarning.hidden = !bad;
  dom.timeSigBadge.classList.toggle('meta-pill-bad', bad);
  if (bad) {
    dom.meterWarning.textContent = `This chart is in ${cm.join('/')}, but the style "${state.style.name}" is in ${sm.join('/')}: ` +
      `the band plays its own ${sm.join('/')} bars. Choose a ${cm.join('/')} style, or change the chart's meter.`;
  }
}

// Every change to the chart is caught when it is autosaved (600 ms after the last edit), so a
// burst of typing is one step. Tempo, transpose, style and mixer are not chart content.
const UNDO_LIMIT = 100;
const undoStack = [];
const redoStack = [];
let undoCommitted = null;

function chartSnapshot() {
  return JSON.stringify({
    title: state.title, keyPc: state.keyPc, keyMode: state.keyMode, chartMeter: state.chartMeter,
    bars: state.bars, loopStart: state.loopStart, loopEnd: state.loopEnd
  });
}

function commitUndoStep() {
  const now = chartSnapshot();
  if (undoCommitted === null) { undoCommitted = now; updateUndoButtons(); return; }
  if (now === undoCommitted) return;
  undoStack.push(undoCommitted);
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  redoStack.length = 0;
  undoCommitted = now;
  updateUndoButtons();
}

function updateUndoButtons() {
  dom.undoBtn.disabled = undoStack.length === 0;
  dom.redoBtn.disabled = redoStack.length === 0;
}

function restoreSnapshot(json) {
  const s = JSON.parse(json);
  state.title = s.title;
  state.keyPc = s.keyPc;
  state.keyMode = s.keyMode;
  state.chartMeter = s.chartMeter;
  state.bars = s.bars;
  state.loopStart = s.loopStart;
  state.loopEnd = s.loopEnd;
  state.editingBarIndex = null;
  state.loopPickMode = false;
  state.loopPickAnchor = null;
  if (state.playheadBar >= state.bars.length) state.playheadBar = 0;
  undoCommitted = json;
  updateHeaderAndMeta();
  renderChartGrid();
  updateStandChordBanner();
  syncLivePlayback();
}

function undoChart() {
  if (state.editingBarIndex !== null) closeAnyBarEditor();
  commitUndoStep(); // an edit still waiting for its autosave counts first
  if (!undoStack.length) return;
  redoStack.push(undoCommitted);
  restoreSnapshot(undoStack.pop());
  updateUndoButtons();
}

function redoChart() {
  if (state.editingBarIndex !== null) closeAnyBarEditor();
  commitUndoStep();
  if (!redoStack.length) return;
  undoStack.push(undoCommitted);
  restoreSnapshot(redoStack.pop());
  updateUndoButtons();
}

function closeAnyBarEditor() {
  state.editingBarIndex = null;
}

/** Init: a blank chart to start from (undo brings the last one back). */
function initChart() {
  state.title = 'Untitled Chart';
  state.keyPc = 0;
  state.keyMode = 'major';
  state.chartMeter = (state.style?.timeSig || [4, 4]).slice();
  state.transpose = 0;
  state.loopStart = null;
  state.loopEnd = null;
  state.loopPickMode = false;
  state.loopPickAnchor = null;
  state.bars = Array.from({ length: 8 }, (_, i) => ({ section: i === 0 ? 'A' : '', chords: [i === 0 ? 'C' : '%'] }));
  state.editingBarIndex = null;
  state.playheadBar = 0;
  state.playheadSlot = 0;
  updateHeaderAndMeta();
  renderChartGrid();
  updateStandChordBanner();
  syncLivePlayback();
}

/* Chords are stored as written (untransposed). When Transpose is active, the user
 * sees and types chords in the sounding key, so convert at the editing boundary. */
function writtenKey() {
  return getEffectiveKey(state.keyPc, state.keyMode, 0);
}

function chordToDisplay(raw) {
  if (!state.transpose) return raw;
  const effKey = getEffectiveKey(state.keyPc, state.keyMode, state.transpose);
  return transposeChordSymbol(raw, state.transpose, effKey);
}

function chordFromDisplay(sym) {
  if (!state.transpose) return sym;
  return transposeChordSymbol(sym, -state.transpose, writtenKey());
}

/* =========================================================================
 * Session Autosave (current chart survives a reload or closing the app)
 * ========================================================================= */

let autosaveTimer = null;

function scheduleAutosave() {
  if (autosaveTimer) clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(saveSessionNow, 600);
}

function buildChartPayload() {
  return {
    format: 'simple-tracks-chart',
    version: 1,
    title: state.title,
    keyPc: state.keyPc,
    keyMode: state.keyMode,
    bpm: state.bpm,
    timeSig: state.chartMeter,
    transpose: state.transpose,
    loopEnabled: state.loopEnabled,
    countInEnabled: state.countInEnabled,
    introEnabled: state.introEnabled,
    endingEnabled: state.endingEnabled,
    loopStart: state.loopStart,
    loopEnd: state.loopEnd,
    sourceRootOverride: state.sourceRootOverride,
    styleId: state.style.isBuiltIn ? state.style.id : null,
    styleName: state.style.name,
    customStyle: state.style.isBuiltIn ? null : state.style,
    mixer: state.mixer,
    bars: state.bars
  };
}

function saveSessionNow() {
  autosaveTimer = null;
  commitUndoStep();
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(buildChartPayload()));
  } catch (_e) {
    // Storage full or unavailable (e.g. a very large imported style): skip silently
  }
}

/* =========================================================================
 * Theme Persistence
 * ========================================================================= */

function applyTheme(theme) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  dom.themeToggleBtn.textContent = t === 'dark' ? '☀' : '☾';
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', t === 'dark' ? '#0f172a' : '#f4f6fa');
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, t);
  } catch (_e) {}
}

function initTheme() {
  let saved = 'dark';
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY) || 'dark';
  } catch (_e) {}
  applyTheme(saved);
}

/* =========================================================================
 * Popovers & Dropdown Initialization
 * ========================================================================= */

function closeAllPopovers(exceptEl = null) {
  for (const el of [dom.sf2Popover, dom.exportPopover, dom.chordPickerPopover, dom.formPopover]) {
    if (el !== exceptEl) el.hidden = true;
  }
}

function populateStaticSelects() {
  // Declared song key roots
  dom.keyRootSelect.innerHTML = '';
  for (const kr of KEY_ROOTS) {
    const opt = document.createElement('option');
    opt.value = String(kr.pc);
    opt.textContent = kr.label;
    dom.keyRootSelect.appendChild(opt);
  }

  // Source root override dropdown for custom .mid / .sty
  dom.sourceRootSelect.innerHTML = '';
  const autoOpt = document.createElement('option');
  autoOpt.value = 'auto';
  autoOpt.textContent = 'Auto (CASM / C)';
  dom.sourceRootSelect.appendChild(autoOpt);
  NOTE_NAMES_FLAT.forEach((name, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = name;
    dom.sourceRootSelect.appendChild(opt);
  });

  // Sample charts dropdown
  dom.sampleChartSelect.innerHTML = '<option value="">Sample Charts…</option><option value="__init">Init (blank chart)</option>';
  for (const sc of SAMPLE_CHARTS) {
    const opt = document.createElement('option');
    opt.value = sc.id;
    opt.textContent = sc.name;
    dom.sampleChartSelect.appendChild(opt);
  }

  renderStyleSelectOptions();
}

function renderStyleSelectOptions() {
  dom.styleSelect.innerHTML = '';
  const presets = getPresetStyles();
  for (const st of presets) {
    const opt = document.createElement('option');
    opt.value = st.id;
    opt.textContent = st.name;
    dom.styleSelect.appendChild(opt);
  }
  if (state.customStyle) {
    const opt = document.createElement('option');
    opt.value = state.customStyle.id;
    opt.textContent = `Custom: ${state.customStyle.name}`;
    dom.styleSelect.appendChild(opt);
  }
  dom.styleSelect.value = state.style.id;
}

/* =========================================================================
 * SoundFont UI Status Sync
 * ========================================================================= */

function updateSoundFontUI() {
  const status = engine.getStatus();
  if (status.sf2Meta) {
    const sizeStr = formatBytes(status.sf2Meta.size);
    const shortName = status.sf2Meta.name.length > 20
      ? status.sf2Meta.name.slice(0, 17) + '…'
      : status.sf2Meta.name;

    if (status.usingSf2) {
      dom.sf2Dot.className = 'status-dot dot-sf2';
      dom.sf2PillText.textContent = `${shortName} · ${sizeStr}`;
      dom.sf2StatusDetail.textContent = status.sf2Meta.cached
        ? `Loaded ${status.sf2Meta.name} (${sizeStr}), cached offline in IndexedDB.`
        : `Loaded ${status.sf2Meta.name} (${sizeStr}) in session RAM only (browser storage quota exceeded).`;
    } else {
      dom.sf2Dot.className = 'status-dot dot-builtin';
      dom.sf2PillText.textContent = 'Built-in Synth';
      dom.sf2StatusDetail.textContent = `Saved ${status.sf2Meta.name} (${sizeStr}); it will be used when you press Play.`;
    }
    dom.clearSf2Btn.hidden = false;
  } else {
    dom.sf2Dot.className = 'status-dot dot-builtin';
    dom.sf2PillText.textContent = 'Built-in Synth';
    dom.sf2StatusDetail.textContent = 'Using the built-in synth.';
    dom.clearSf2Btn.hidden = true;
  }

  if (status.vendorNotice) {
    dom.sf2VendorNotice.textContent = status.vendorNotice;
    dom.sf2VendorNotice.hidden = false;
  } else {
    dom.sf2VendorNotice.hidden = true;
  }
}

/* =========================================================================
 * Header, Stand Banner & Loop Hints Sync
 * ========================================================================= */

function updateHeaderAndMeta() {
  dom.songTitleInput.value = state.title;
  dom.bpmInput.value = String(state.bpm);
  dom.keyRootSelect.value = String(state.keyPc);
  dom.keyModeSelect.value = state.keyMode;
  dom.loopBtn.setAttribute('aria-pressed', String(state.loopEnabled));
  dom.countInBtn.setAttribute('aria-pressed', String(state.countInEnabled));
  updateArrangerUI();

  dom.transResetBtn.textContent = state.transpose > 0
    ? `+${state.transpose}`
    : String(state.transpose);

  const effKey = getEffectiveKey(state.keyPc, state.keyMode, state.transpose);
  dom.effectiveKeyBadge.textContent = state.transpose !== 0
    ? `${effKey.label} (${state.transpose > 0 ? '+' : ''}${state.transpose})`
    : effKey.label;

  const ts = state.chartMeter;
  dom.timeSigBadge.textContent = `${ts[0]}/${ts[1]}`;
  dom.meterSelect.value = ts.join('/');
  updateMeterWarning();

  // Style custom source-root bar visibility
  const isCustom = !state.style.isBuiltIn;
  dom.sourceRootWrap.hidden = !isCustom;
  dom.casmBadge.hidden = !(isCustom && state.style.hasCasm);
  dom.sourceRootSelect.value = state.sourceRootOverride === null ? 'auto' : String(state.sourceRootOverride);

  // Loop controls
  const hasLoop = state.loopStart !== null && state.loopEnd !== null;
  dom.clearLoopBtn.hidden = !hasLoop;
  dom.setLoopModeBtn.setAttribute('aria-pressed', String(state.loopPickMode));
  if (state.loopPickMode) {
    dom.loopStatusHint.textContent = state.loopPickAnchor === null
      ? 'Click start bar for loop range…'
      : `Loop starts at Bar ${state.loopPickAnchor + 1} — click end bar…`;
  } else if (hasLoop) {
    dom.loopStatusHint.textContent = `Loop range: Bars ${state.loopStart + 1}–${state.loopEnd + 1} · Shift+click bars to change`;
  } else {
    dom.loopStatusHint.textContent = 'Click a bar to edit · Shift+click bars to set loop';
  }

  dom.mixerCount.textContent = String(state.style.channels.length);
  updateStandChordBanner();
}

function getEffectiveBarChordText(barIdx, slotIdx, resolvedBars) {
  const effKey = getEffectiveKey(state.keyPc, state.keyMode, state.transpose);
  const bar = resolvedBars[barIdx];
  if (!bar) return '—';
  const raw = bar.rawSlots[slotIdx];
  const parsed = bar.resolvedSlots[slotIdx];
  if (!parsed) return raw || '—';
  if (parsed.type === 'nc') return 'N.C.';
  return formatChordDisplay(parsed.raw, state.transpose, effKey).fullText;
}

function findNextChordText(barIdx, slotIdx, resolvedBars) {
  const total = resolvedBars.length;
  if (total === 0) return '—';

  // Playback always stays inside a set loop range; the Loop button decides whether it repeats
  const hasRange = state.loopStart !== null && state.loopEnd !== null;
  const rangeStart = hasRange ? state.loopStart : 0;
  const rangeEnd = hasRange ? state.loopEnd : total - 1;

  const curBar = resolvedBars[barIdx];
  if (curBar && slotIdx + 1 < curBar.rawSlots.length) {
    return getEffectiveBarChordText(barIdx, slotIdx + 1, resolvedBars);
  }
  // While playing, the engine reports which bar comes next (repeats, jumps, intro, ending)
  if (engine.isPlaying && state.playheadNextBar !== null) {
    if (state.playheadNextBar === 'end') return 'End';
    if (state.playheadNextBar === 'tonic') return tonicChordText();
    return getEffectiveBarChordText(state.playheadNextBar, 0, resolvedBars);
  }
  let nextBar;
  if (hasRange) {
    nextBar = barIdx + 1 <= rangeEnd ? barIdx + 1 : (state.loopEnabled ? rangeStart : -1);
  } else {
    const order = getPlayOrder(state.bars);
    const pos = order.indexOf(barIdx);
    nextBar = pos >= 0 && pos + 1 < order.length ? order[pos + 1] : (state.loopEnabled ? order[0] : -1);
  }
  if (nextBar < 0 || nextBar >= total) return 'End';
  return getEffectiveBarChordText(nextBar, 0, resolvedBars);
}

function tonicChordText() {
  const effKey = getEffectiveKey(state.keyPc, state.keyMode, state.transpose);
  return effKey.rootName + (state.keyMode === 'minor' ? 'm' : '');
}

function updateStandChordBanner() {
  if (state.acmp.on) {
    dom.nowLabel.textContent = 'Keys';
    dom.barCounterText.textContent = engine.isPlaying ? (state.playheadLabel || 'Following your chords') : 'Play a chord to start';
    dom.currentChordDisplay.textContent = state.acmp.chord || '—';
    dom.nextChordDisplay.textContent = '—';
    return;
  }
  const total = state.bars.length;
  const resolved = resolveChartSlots(state.bars);
  const barIdx = clamp(state.playheadBar, 0, Math.max(0, total - 1));
  const slotIdx = clamp(state.playheadSlot, 0, Math.max(0, (state.bars[barIdx]?.chords?.length || 1) - 1));

  if (engine.isPlaying && state.isCountIn) {
    dom.nowLabel.textContent = 'Count-in';
    dom.barCounterText.textContent = `Count-in ${state.countInBeat} / ${getMeterInfo(state.style.timeSig).clickCount}`;
    dom.currentChordDisplay.textContent = String(state.countInBeat);
    dom.nextChordDisplay.textContent = getEffectiveBarChordText(barIdx, 0, resolved);
    return;
  }

  if (engine.isPlaying && state.playheadLabel) {
    // Intro or ending
    dom.nowLabel.textContent = state.playheadLabel;
    dom.barCounterText.textContent = state.playheadLabel;
    dom.currentChordDisplay.textContent = state.playheadBar >= 0
      ? getEffectiveBarChordText(state.playheadBar, slotIdx, resolved)
      : tonicChordText();
    dom.nextChordDisplay.textContent = findNextChordText(state.playheadBar, slotIdx, resolved);
    return;
  }

  dom.nowLabel.textContent = 'Now';
  dom.barCounterText.textContent = `Bar ${barIdx + 1} / ${total}`;
  dom.currentChordDisplay.textContent = getEffectiveBarChordText(barIdx, slotIdx, resolved);
  dom.nextChordDisplay.textContent = findNextChordText(barIdx, slotIdx, resolved);
}

function updatePlayButtonUI() {
  updateArrangerUI();
  if (engine.isPlaying) {
    dom.playBtn.classList.remove('btn-primary');
    dom.playBtn.classList.add('btn-playing');
    dom.playBtnIcon.textContent = '■';
    dom.playBtnLabel.textContent = 'Stop';
  } else {
    dom.playBtn.classList.remove('btn-playing');
    dom.playBtn.classList.add('btn-primary');
    dom.playBtnIcon.textContent = '▶';
    dom.playBtnLabel.textContent = 'Play';
  }
}

/* =========================================================================
 * Chord Chart Grid Rendering & Inline Editing
 * ========================================================================= */

function buildFormattedChordEl(raw, effKey) {
  const fmt = formatChordDisplay(raw, state.transpose, effKey);
  const slotEl = document.createElement('div');
  slotEl.className = 'chord-slot';
  if (fmt.isSpecial) {
    slotEl.classList.add('slot-special');
    slotEl.textContent = fmt.rootText;
    return slotEl;
  }
  if (!fmt.valid) {
    slotEl.classList.add('slot-invalid');
    slotEl.title = 'Unrecognized chord symbol';
    slotEl.textContent = fmt.rootText;
    return slotEl;
  }

  const rootSpan = document.createElement('span');
  rootSpan.textContent = fmt.rootText;
  slotEl.appendChild(rootSpan);

  if (fmt.qualityText) {
    const qSpan = document.createElement('span');
    qSpan.className = 'ch-qual';
    qSpan.textContent = fmt.qualityText;
    slotEl.appendChild(qSpan);
  }

  if (fmt.bassText) {
    const bSpan = document.createElement('span');
    bSpan.className = 'ch-bass';
    bSpan.textContent = '/' + fmt.bassText;
    slotEl.appendChild(bSpan);
  }

  return slotEl;
}

let pointerIsDown = false;
let deferredGridRender = false;

function flushDeferredGridRender() {
  if (deferredGridRender) renderChartGrid();
}

function renderChartGrid() {
  deferredGridRender = false;
  scheduleAutosave();
  const effKey = getEffectiveKey(state.keyPc, state.keyMode, state.transpose);
  dom.chartGrid.innerHTML = '';

  const hasLoop = state.loopStart !== null && state.loopEnd !== null;

  state.bars.forEach((bar, barIdx) => {
    const cell = document.createElement('div');
    cell.className = 'bar-cell';
    cell.dataset.barIndex = String(barIdx);

    if (engine.isPlaying && !state.isCountIn && state.playheadBar === barIdx) {
      cell.classList.add('bar-active');
    }
    if (hasLoop && barIdx >= state.loopStart && barIdx <= state.loopEnd) {
      cell.classList.add('bar-in-loop');
      if (barIdx === state.loopStart) cell.classList.add('bar-loop-start');
      if (barIdx === state.loopEnd) cell.classList.add('bar-loop-end');
    }
    if (state.loopPickMode) {
      cell.classList.add('bar-loop-pick-mode');
    }
    addFormMarks(cell, bar, barIdx);

    // Top metadata row (bar #, section tag, mini actions)
    const top = document.createElement('div');
    top.className = 'bar-top';

    const topLeft = document.createElement('div');
    topLeft.className = 'bar-top-left';

    const numSpan = document.createElement('span');
    numSpan.className = 'bar-num';
    numSpan.textContent = String(barIdx + 1);
    topLeft.appendChild(numSpan);

    const secBtn = document.createElement('button');
    secBtn.type = 'button';
    secBtn.className = 'section-tag-btn' + (bar.section ? ' has-section' : '');
    secBtn.textContent = bar.section || '·';
    secBtn.title = bar.section
      ? `Style variation Main ${bar.section} (click to cycle A/B/C/D)`
      : 'Set style variation tag (A, B, C, D)';
    secBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = SECTION_CYCLE.indexOf(bar.section || '');
      bar.section = SECTION_CYCLE[(idx + 1) % SECTION_CYCLE.length];
      renderChartGrid();
      syncLivePlayback();
    });
    topLeft.appendChild(secBtn);
    if (bar.segno) topLeft.appendChild(makeSign('§', 'Segno'));
    if (bar.coda) topLeft.appendChild(makeSign('⊕', 'Coda starts here'));
    top.appendChild(topLeft);

    const actions = document.createElement('div');
    actions.className = 'bar-actions';

    // Quick chord picker button
    const pickBtn = document.createElement('button');
    pickBtn.type = 'button';
    pickBtn.className = 'bar-mini-btn';
    pickBtn.textContent = '♪';
    pickBtn.title = 'Open quick chord picker';
    pickBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openChordPicker(barIdx, cell);
    });
    actions.appendChild(pickBtn);


    // Split bar slots button
    const splitBtn = document.createElement('button');
    splitBtn.type = 'button';
    splitBtn.className = 'bar-mini-btn';
    splitBtn.textContent = '÷';
    splitBtn.title = 'Toggle bar chord split (1 / 2 / max slots)';
    splitBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const maxS = maxSlotsPerBar();
      const cur = bar.chords.length;
      if (cur === 1) {
        bar.chords = [bar.chords[0] || '%', '%'];
      } else if (cur === 2 && maxS >= 3) {
        bar.chords = [bar.chords[0] || '%', bar.chords[1] || '%', '%', ...(maxS === 4 ? ['%'] : [])];
      } else {
        bar.chords = [bar.chords[0] || '%'];
      }
      renderChartGrid();
      updateStandChordBanner();
      syncLivePlayback();
    });
    actions.appendChild(splitBtn);

    // Repeats / endings / jumps
    const formBtn = document.createElement('button');
    formBtn.type = 'button';
    formBtn.className = 'bar-mini-btn';
    formBtn.textContent = '⋮';
    formBtn.title = 'Repeats, endings, segno, coda, jumps';
    formBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openFormPopover(barIdx, cell);
    });
    actions.appendChild(formBtn);

    // Delete bar button
    if (state.bars.length > 1) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'bar-mini-btn bar-del-btn';
      delBtn.textContent = '×';
      delBtn.title = 'Delete this bar';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteBarAt(barIdx);
      });
      actions.appendChild(delBtn);
    }

    top.appendChild(actions);
    cell.appendChild(top);

    // Inline editor OR formatted chord slots
    if (state.editingBarIndex === barIdx) {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'bar-inline-input';
      input.value = (bar.repeatStart ? '|: ' : '') + (bar.ending ? bar.ending + '. ' : '') +
        bar.chords.map(chordToDisplay).join(' ') +
        (bar.repeatEnd ? (bar.repeatEnd > 2 ? ' :|' + bar.repeatEnd : ' :|') : '');
      input.setAttribute('aria-label', `Edit chords for bar ${barIdx + 1}`);
      input.placeholder = 'e.g. Dm7 G7';

      let committed = false;
      const commit = (moveDelta = 0, fromBlur = false) => {
        if (committed) return;
        committed = true;
        applyBarText(barIdx, input.value);
        state.editingBarIndex = null;
        if (moveDelta !== 0) {
          const nextIdx = barIdx + moveDelta;
          if (nextIdx >= 0 && nextIdx < state.bars.length) {
            state.editingBarIndex = nextIdx;
          }
        }
        if (fromBlur && pointerIsDown) {
          // The user clicked somewhere (often another bar). Rebuilding the grid now would
          // remove the element under the pointer and swallow that click, so wait for it.
          deferredGridRender = true;
          updateStandChordBanner();
          syncLivePlayback();
          return;
        }
        renderChartGrid();
        updateStandChordBanner();
        syncLivePlayback();
        if (state.editingBarIndex !== null) {
          focusActiveInlineInput();
        }
      };

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit(1);
        } else if (e.key === 'Tab') {
          e.preventDefault();
          commit(e.shiftKey ? -1 : 1);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          committed = true;
          state.editingBarIndex = null;
          renderChartGrid();
        } else if (e.key === 'ArrowRight' && input.selectionStart === input.value.length) {
          e.preventDefault();
          commit(1);
        } else if (e.key === 'ArrowLeft' && input.selectionStart === 0 && input.selectionEnd === 0) {
          e.preventDefault();
          commit(-1);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          commit(window.innerWidth <= 640 ? 2 : 4);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          commit(window.innerWidth <= 640 ? -2 : -4);
        }
      });

      input.addEventListener('blur', () => {
        commit(0, true);
      });

      cell.appendChild(input);
    } else {
      const slotsWrap = document.createElement('div');
      const count = clamp(bar.chords.length, 1, 4);
      slotsWrap.className = `bar-slots slots-${count}`;

      const weights = getSlotWeights(bar.chords.length, state.style.timeSig);
      bar.chords.forEach((rawChord, slotIdx) => {
        const slotEl = buildFormattedChordEl(rawChord, effKey);
        slotEl.dataset.slotIndex = String(slotIdx);
        slotEl.style.flexGrow = String(weights[slotIdx] || 1);
        if (
          engine.isPlaying &&
          !state.isCountIn &&
          state.playheadBar === barIdx &&
          state.playheadSlot === slotIdx
        ) {
          slotEl.classList.add('slot-active');
        }
        slotsWrap.appendChild(slotEl);
      });

      cell.appendChild(slotsWrap);
    }

    cell.addEventListener('click', (e) => {
      if (state.editingBarIndex === barIdx) return;

      // Loop range picking via Set Loop mode or Shift+click
      if (state.loopPickMode || e.shiftKey) {
        e.preventDefault();
        handleLoopBarPick(barIdx);
        return;
      }

      closeAllPopovers();
      state.editingBarIndex = barIdx;
      renderChartGrid();
      focusActiveInlineInput();
    });

    dom.chartGrid.appendChild(cell);
  });
}

const JUMP_LABELS = {
  'DC': 'D.C.', 'DS': 'D.S.', 'DC al Coda': 'D.C. al Coda', 'DS al Coda': 'D.S. al Coda',
  'DC al Fine': 'D.C. al Fine', 'DS al Fine': 'D.S. al Fine',
  'DC al 2nd Ending': 'D.C. al 2nd End.', 'DC al 3rd Ending': 'D.C. al 3rd End.'
};

function makeSign(text, title) {
  const el = document.createElement('span');
  el.className = 'form-sign';
  el.textContent = text;
  el.title = title;
  return el;
}

function addFormMarks(cell, bar, barIdx) {
  if (bar.repeatStart) {
    const el = document.createElement('span');
    el.className = 'form-rep form-rep-start';
    el.textContent = '‖:';
    cell.appendChild(el);
  }
  if (bar.repeatEnd) {
    const el = document.createElement('span');
    el.className = 'form-rep form-rep-end';
    el.textContent = ':‖';
    if (bar.repeatEnd > 2) {
      const t = document.createElement('span');
      t.className = 'form-rep-times';
      t.textContent = '×' + bar.repeatEnd;
      el.appendChild(t);
    }
    cell.appendChild(el);
  }
  if (bar.ending) {
    const prev = state.bars[barIdx - 1];
    const first = !prev || prev.ending !== bar.ending;
    const el = document.createElement('span');
    el.className = 'ending-bracket' + (first ? ' ending-first' : '');
    if (first) {
      const n = document.createElement('span');
      n.className = 'ending-num';
      n.textContent = bar.ending + '.';
      el.appendChild(n);
    }
    cell.appendChild(el);
  }
  const foot = [];
  if (bar.toCoda) foot.push('To ⊕');
  if (bar.jump) foot.push(JUMP_LABELS[bar.jump] || bar.jump);
  if (foot.length) {
    const el = document.createElement('span');
    el.className = 'form-foot';
    el.textContent = foot.join(' · ');
    cell.appendChild(el);
  }
  if (bar.fine) {
    const el = document.createElement('span');
    el.className = 'form-foot form-foot-left';
    el.textContent = 'Fine';
    cell.appendChild(el);
  }
}

function openFormPopover(barIdx, anchorEl) {
  closeAllPopovers(dom.formPopover);
  state.formBarIndex = barIdx;
  const bar = state.bars[barIdx];
  dom.fpBarLabel.textContent = `Bar ${barIdx + 1}`;
  dom.fpRepeatStart.checked = Boolean(bar.repeatStart);
  dom.fpRepeatEnd.value = String(bar.repeatEnd ? clamp(bar.repeatEnd, 2, 4) : 0);
  dom.fpEnding.value = String(bar.ending ? clamp(bar.ending, 1, 3) : 0);
  dom.fpSegno.checked = Boolean(bar.segno);
  dom.fpToCoda.checked = Boolean(bar.toCoda);
  dom.fpCoda.checked = Boolean(bar.coda);
  dom.fpFine.checked = Boolean(bar.fine);
  dom.fpJump.value = bar.jump || '';
  dom.formPopover.hidden = false;
  const rect = anchorEl.getBoundingClientRect();
  const popRect = dom.formPopover.getBoundingClientRect();
  const left = clamp(rect.left, 10, Math.max(10, window.innerWidth - popRect.width - 10));
  const preferBelow = rect.bottom + 8 + popRect.height <= window.innerHeight;
  const top = preferBelow
    ? rect.bottom + 8
    : clamp(rect.top - popRect.height - 8, 10, Math.max(10, window.innerHeight - popRect.height - 10));
  dom.formPopover.style.left = `${Math.round(left)}px`;
  dom.formPopover.style.top = `${Math.round(top)}px`;
}

function applyFormPopover() {
  const bar = state.bars[state.formBarIndex];
  if (!bar) return;
  const setFlag = (key, val) => { if (val) bar[key] = val; else delete bar[key]; };
  setFlag('repeatStart', dom.fpRepeatStart.checked);
  setFlag('repeatEnd', Number(dom.fpRepeatEnd.value) || 0);
  setFlag('ending', Number(dom.fpEnding.value) || 0);
  setFlag('segno', dom.fpSegno.checked);
  setFlag('toCoda', dom.fpToCoda.checked);
  setFlag('coda', dom.fpCoda.checked);
  setFlag('fine', dom.fpFine.checked);
  setFlag('jump', dom.fpJump.value);
  renderChartGrid();
  updateStandChordBanner();
  syncLivePlayback();
}

function focusActiveInlineInput() {
  const input = dom.chartGrid.querySelector('.bar-inline-input');
  if (input) {
    input.focus();
    input.select();
  }
}

function applyBarText(barIdx, rawText) {
  const bar = state.bars[barIdx];
  if (!bar) return;
  const maxS = maxSlotsPerBar();
  // Repeat and ending tokens typed with the chords: |:  :|  :|3  1.
  let text = ' ' + rawText.replace(/\|:/g, ' |: ').replace(/:\|(x?\d)?/g, (m) => ' ' + m + ' ') + ' ';
  delete bar.repeatStart;
  delete bar.repeatEnd;
  delete bar.ending;
  text = text.replace(/\s\|:\s/g, () => { bar.repeatStart = true; return ' '; });
  text = text.replace(/\s:\|x?(\d)?\s/g, (_m, n) => { bar.repeatEnd = clamp(Number(n) || 2, 2, 8); return ' '; });
  text = text.replace(/\s([1-9])\.\s/g, (_m, n) => { bar.ending = Number(n); return ' '; });
  const all = text.trim().split(/\s+/).filter(Boolean);
  if (all.length > maxS) {
    showToast(`A bar holds at most ${maxS} chords in this meter; extra chords were dropped.`, 'warn', 4500);
  }
  const tokens = all.slice(0, maxS).map(chordFromDisplay);
  bar.chords = tokens.length > 0 ? tokens : ['%'];
}

function deleteBarAt(barIdx) {
  if (state.bars.length <= 1) return;
  state.bars.splice(barIdx, 1);
  state.editingBarIndex = null;
  if (state.loopStart !== null && state.loopEnd !== null) {
    // Keep the loop on the same music: shift it when a bar before it is removed
    if (barIdx < state.loopStart) state.loopStart--;
    if (barIdx <= state.loopEnd) state.loopEnd--;
    if (state.loopEnd < state.loopStart || state.loopStart < 0) {
      state.loopStart = null;
      state.loopEnd = null;
    }
  }
  state.playheadBar = clamp(state.playheadBar, 0, state.bars.length - 1);
  updateHeaderAndMeta();
  renderChartGrid();
  syncLivePlayback();
}

function handleLoopBarPick(barIdx) {
  if (state.loopPickAnchor === null) {
    state.loopPickAnchor = barIdx;
    state.loopStart = barIdx;
    state.loopEnd = barIdx;
    if (!state.loopPickMode) {
      showToast(`Loop start set to Bar ${barIdx + 1}. Shift+click another bar to finish range.`, 'info', 3500);
    }
  } else {
    state.loopStart = Math.min(state.loopPickAnchor, barIdx);
    state.loopEnd = Math.max(state.loopPickAnchor, barIdx);
    state.loopPickAnchor = null;
    state.loopPickMode = false;
    state.loopEnabled = true;
    showToast(`Loop range set: Bars ${state.loopStart + 1}–${state.loopEnd + 1}`, 'info', 3000);
  }
  updateHeaderAndMeta();
  renderChartGrid();
  syncLivePlayback();
}

function updateLivePlayheadHighlight(info) {
  const prevBar = state.playheadBar;
  const prevSlot = state.playheadSlot;
  const prevCountIn = state.isCountIn;
  const prevCountBeat = state.countInBeat;

  const prevLabel = state.playheadLabel;
  state.playheadPos = Number.isInteger(info.orderPos) ? info.orderPos : -1;
  if (state.live.fillPos !== null && state.playheadPos > state.live.fillPos) {
    state.live.fillPos = null;
    updateLiveBadge();
  }
  state.playheadBar = info.srcBar !== undefined && info.label ? info.srcBar : info.barIndex;
  state.playheadSlot = info.slotIndex;
  state.isCountIn = info.isCountIn;
  state.countInBeat = info.countInBeat;
  state.playheadLabel = info.label || '';
  state.playheadNextBar = info.nextBar === undefined ? null : info.nextBar;

  if (
    prevLabel === state.playheadLabel &&
    prevBar === state.playheadBar &&
    prevSlot === info.slotIndex &&
    prevCountIn === info.isCountIn &&
    prevCountBeat === info.countInBeat
  ) {
    return;
  }

  updateStandChordBanner();

  // Lightweight DOM class toggle (avoids rebuilding grid during playback)
  const prevActiveBar = dom.chartGrid.querySelector('.bar-cell.bar-active');
  if (prevActiveBar) prevActiveBar.classList.remove('bar-active');
  const prevActiveSlot = dom.chartGrid.querySelector('.chord-slot.slot-active');
  if (prevActiveSlot) prevActiveSlot.classList.remove('slot-active');

  if (!info.isCountIn && info.isPlaying && !info.label) {
    const barEl = dom.chartGrid.querySelector(`.bar-cell[data-bar-index="${info.barIndex}"]`);
    if (barEl) {
      barEl.classList.add('bar-active');
      const slotEl = barEl.querySelector(`.chord-slot[data-slot-index="${info.slotIndex}"]`);
      if (slotEl) slotEl.classList.add('slot-active');
    }
  }
}

/* =========================================================================
 * Quick Chord Picker Popover
 * ========================================================================= */

function buildPickerSymbol() {
  return state.pickerRoot + state.pickerQuality + (state.pickerBass ? '/' + state.pickerBass : '');
}

/** The picker shows sounding-key names; this returns the chord as it is stored. */
function pickerSymbolToStore() {
  return chordFromDisplay(buildPickerSymbol());
}

function renderChordPickerChips() {
  const effKey = getEffectiveKey(state.keyPc, state.keyMode, state.transpose);
  // C major / A minor use the conventional lead-sheet mix: Db Eb F# Ab Bb
  const roots = effKey.neutral ? NOTE_NAMES_NEUTRAL : (effKey.useFlats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP);

  dom.cpRootGrid.innerHTML = '';
  for (const r of roots) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cp-chip' + (state.pickerRoot === r ? ' selected' : '');
    btn.textContent = r;
    btn.addEventListener('click', () => {
      state.pickerRoot = r;
      renderChordPickerChips();
    });
    dom.cpRootGrid.appendChild(btn);
  }

  dom.cpQualityGrid.innerHTML = '';
  for (const q of PICKER_QUALITIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cp-chip' + (state.pickerQuality === q.val ? ' selected' : '');
    btn.textContent = q.label;
    btn.addEventListener('click', () => {
      state.pickerQuality = q.val;
      renderChordPickerChips();
    });
    dom.cpQualityGrid.appendChild(btn);
  }

  dom.cpBassGrid.innerHTML = '';
  const noneBtn = document.createElement('button');
  noneBtn.type = 'button';
  noneBtn.className = 'cp-chip' + (state.pickerBass === '' ? ' selected' : '');
  noneBtn.textContent = 'None';
  noneBtn.addEventListener('click', () => {
    state.pickerBass = '';
    renderChordPickerChips();
  });
  dom.cpBassGrid.appendChild(noneBtn);

  for (const r of roots) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cp-chip' + (state.pickerBass === r ? ' selected' : '');
    btn.textContent = '/' + r;
    btn.addEventListener('click', () => {
      state.pickerBass = state.pickerBass === r ? '' : r;
      renderChordPickerChips();
    });
    dom.cpBassGrid.appendChild(btn);
  }

  dom.cpPreview.textContent = buildPickerSymbol();
}

function openChordPicker(barIdx, anchorEl) {
  closeAllPopovers(dom.chordPickerPopover);
  state.pickerBarIndex = barIdx;
  dom.cpBarLabel.textContent = `Bar ${barIdx + 1}`;

  // Seed picker from bar's first chord if valid
  const firstRaw = state.bars[barIdx]?.chords?.[0] || '';
  const parsed = parseChordSymbol(chordToDisplay(firstRaw));
  if (parsed && parsed.type === 'chord') {
    state.pickerRoot = parsed.rootStr;
    state.pickerQuality = parsed.qualityRaw;
    state.pickerBass = parsed.bassStr || '';
  }

  renderChordPickerChips();
  dom.chordPickerPopover.hidden = false;

  // Position smoothly inside viewport
  const rect = anchorEl.getBoundingClientRect();
  const popRect = dom.chordPickerPopover.getBoundingClientRect();
  const left = clamp(rect.left, 10, Math.max(10, window.innerWidth - popRect.width - 10));
  const preferBelow = rect.bottom + 8 + popRect.height <= window.innerHeight;
  const top = preferBelow
    ? rect.bottom + 8
    : clamp(rect.top - popRect.height - 8, 10, Math.max(10, window.innerHeight - popRect.height - 10));

  dom.chordPickerPopover.style.left = `${Math.round(left)}px`;
  dom.chordPickerPopover.style.top = `${Math.round(top)}px`;
}

/* =========================================================================
 * Per-Track Style Mixer UI
 * ========================================================================= */

function ensureMixerChannelOverride(ch) {
  if (!state.mixer.channels[ch]) {
    state.mixer.channels[ch] = {};
  }
  return state.mixer.channels[ch];
}

function renderMixer() {
  dom.globalFxToggle.checked = state.mixer.globalEffects !== false;
  dom.mixerList.innerHTML = '';

  // Each strip shows the channel's own reverb; the Reverb amount slider scales all of them
  const configs = getEffectiveChannelConfigs(state.style, { ...state.mixer, reverbScale: 1 });
  for (const cfg of configs) {
    const strip = document.createElement('div');
    strip.className = 'mixer-strip' + (cfg.audible ? '' : ' strip-muted');

    // Channel number
    const chEl = document.createElement('div');
    chEl.className = 'mx-ch';
    chEl.textContent = `Ch ${cfg.channel + 1}`;
    strip.appendChild(chEl);

    // Role cycle button (Drums / Bass / Chord)
    const roleBtn = document.createElement('button');
    roleBtn.type = 'button';
    roleBtn.className = `mx-role-btn mx-role-${cfg.role}`;
    roleBtn.textContent = cfg.role;
    roleBtn.title = 'Click to switch track role (Drums / Bass / Chord)';
    roleBtn.addEventListener('click', () => {
      const ov = ensureMixerChannelOverride(cfg.channel);
      const nextIdx = (ROLE_CYCLE.indexOf(cfg.role) + 1) % ROLE_CYCLE.length;
      ov.role = ROLE_CYCLE[nextIdx];
      renderMixer();
      syncLivePlayback();
    });
    strip.appendChild(roleBtn);

    // GM Instrument Selector
    const instSelect = document.createElement('select');
    instSelect.className = 'mx-inst-select';
    instSelect.setAttribute('aria-label', `Instrument for Channel ${cfg.channel + 1}`);
    if (cfg.channel === 9 || cfg.role === 'drums') {
      const opt = document.createElement('option');
      opt.value = '0';
      opt.textContent = cfg.channel === 9 ? 'Drum Kit (Ch 10)' : `${cfg.name} (Perc)`;
      instSelect.appendChild(opt);
      instSelect.disabled = true;
    } else {
      GM_PROGRAMS.forEach((name, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = `${idx + 1}. ${name}`;
        instSelect.appendChild(opt);
      });
      instSelect.value = String(cfg.program);
      instSelect.addEventListener('change', () => {
        const ov = ensureMixerChannelOverride(cfg.channel);
        ov.program = clamp(parseInt(instSelect.value, 10) || 0, 0, 127);
        applyMixerLiveImmediate();
      });
    }
    strip.appendChild(instSelect);

    // Mute / Solo buttons
    const msGroup = document.createElement('div');
    msGroup.className = 'mx-ms-group';

    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'mx-ms-btn' + (cfg.muted ? ' active-mute' : '');
    muteBtn.textContent = 'M';
    muteBtn.title = 'Mute track';
    muteBtn.addEventListener('click', () => {
      const ov = ensureMixerChannelOverride(cfg.channel);
      ov.muted = !cfg.muted;
      renderMixer();
      applyMixerLiveImmediate();
    });

    const soloBtn = document.createElement('button');
    soloBtn.type = 'button';
    soloBtn.className = 'mx-ms-btn' + (cfg.solo ? ' active-solo' : '');
    soloBtn.textContent = 'S';
    soloBtn.title = 'Solo track';
    soloBtn.addEventListener('click', () => {
      const ov = ensureMixerChannelOverride(cfg.channel);
      ov.solo = !cfg.solo;
      renderMixer();
      applyMixerLiveImmediate();
    });

    msGroup.appendChild(muteBtn);
    msGroup.appendChild(soloBtn);
    strip.appendChild(msGroup);

    // Volume (CC7)
    strip.appendChild(buildMixerSlider('Vol', 0, 127, cfg.volume, (v) => String(v), (val) => {
      ensureMixerChannelOverride(cfg.channel).volume = val;
      applyMixerLiveImmediate();
    }));

    // Pan (CC10)
    strip.appendChild(buildMixerSlider('Pan', 0, 127, cfg.pan, formatPanLabel, (val) => {
      ensureMixerChannelOverride(cfg.channel).pan = val;
      applyMixerLiveImmediate();
    }));

    // Reverb (CC91)
    strip.appendChild(buildMixerSlider('Rev', 0, 127, cfg.reverb, (v) => String(v), (val) => {
      ensureMixerChannelOverride(cfg.channel).reverb = val;
      applyMixerLiveImmediate();
    }));

    dom.mixerList.appendChild(strip);
  }
}

function buildMixerSlider(label, min, max, value, formatFn, onChange) {
  const cell = document.createElement('div');
  cell.className = 'mx-slider-cell';

  const lbl = document.createElement('span');
  lbl.className = 'mx-slider-lbl';
  lbl.textContent = label;

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'mx-slider';
  slider.min = String(min);
  slider.max = String(max);
  slider.value = String(value);
  slider.setAttribute('aria-label', label);

  const valEl = document.createElement('span');
  valEl.className = 'mx-slider-val';
  valEl.textContent = formatFn(value);

  slider.addEventListener('input', () => {
    const num = parseInt(slider.value, 10) || 0;
    valEl.textContent = formatFn(num);
    onChange(num);
  });

  cell.appendChild(lbl);
  cell.appendChild(slider);
  cell.appendChild(valEl);
  return cell;
}

function applyMixerLiveImmediate() {
  scheduleAutosave();
  updateArrangerUI();
  const configs = getEffectiveChannelConfigs(state.style, state.mixer);
  engine.applyAllChannelConfigs(configs);
  // Also refresh compiled events if playing so muted/unmuted channels match cleanly
  if (engine.isPlaying) {
    engine.refreshLiveCompilation();
  }
}

/* =========================================================================
 * Live Playback Control
 * ========================================================================= */

function buildLiveCompileProvider() {
  return ({ includeCountIn, newCycle }) => {
    if (newCycle) {
      // A new pass through the form: one-shot requests are done, a live variation now applies from the top
      state.live.fromPos = 0;
      state.live.fillPos = null;
      state.live.endAfterPos = null;
      state.live.forceIntro = false;
      setTimeout(updateLiveBadge, 0);
    }
    const hasRange = state.loopStart !== null && state.loopEnd !== null;
    const compiled = compileSongEvents(getSongStateSnapshot(), state.style, state.mixer, {
      repeats: 1,
      includeCountIn: Boolean(includeCountIn && state.countInEnabled),
      useLoopRange: hasRange,
      // includeCountIn is true only on the first pass, so the intro plays once
      intro: Boolean(includeCountIn && (state.introEnabled || state.live.forceIntro) && !hasRange),
      ending: Boolean(!state.loopEnabled && state.endingEnabled && !hasRange),
      variationFrom: state.live.variation ? { pos: state.live.fromPos, tag: state.live.variation } : null,
      fillAt: state.live.fillPos === null ? undefined : state.live.fillPos,
      endAfter: state.live.endAfterPos === null ? undefined : state.live.endAfterPos
    });
    return {
      compiled,
      loopEnabled: state.loopEnabled && state.live.endAfterPos === null
    };
  };
}

function syncLivePlayback() {
  scheduleAutosave();
  if (engine.isPlaying) {
    engine.refreshLiveCompilation();
  }
}

function makePlayCallbacks(isAcmp) {
  return {
    onPlayhead: isAcmp ? acmpPlayhead : updateLivePlayheadHighlight,
    onStop: () => {
      state.isCountIn = false;
      state.countInBeat = 0;
      state.playheadLabel = '';
      state.playheadNextBar = null;
      state.playheadPos = -1;
      state.acmp.running = false;
      state.live = { variation: null, fromPos: 0, fillPos: null, endAfterPos: null, forceIntro: false };
      updateLiveBadge();
      if (state.playheadBar < 0) state.playheadBar = 0;
      updatePlayButtonUI();
      renderChartGrid();
      updateStandChordBanner();
    }
  };
}

async function togglePlay() {
  if (engine.isPlaying) {
    engine.stop(false);
    return;
  }
  if (state.acmp.on) {
    // Keyboard accompaniment: the band plays the chord from the keyboard
    if (state.acmp.chord) acmpStart();
    else showToast('Accompaniment is on: play a chord with your left hand to start the band.', 'info', 4500);
    return;
  }
  engine.tightTiming = false;
  try {
    await engine.start(buildLiveCompileProvider(), makePlayCallbacks(false));
    updatePlayButtonUI();
    updateSoundFontUI();
  } catch (err) {
    showToast(`Audio playback failed: ${err?.message || err}`, 'error');
  }
}

/* =========================================================================
 * Keyboard accompaniment (ACMP): the band follows the chords played on a MIDI keyboard
 * ========================================================================= */

const acmpHeld = new Set();
let acmpTimer = null;

/** One style pass long enough to show every Main's pattern, all on the keyboard's chord. */
function acmpBarCount() {
  let n = 1;
  for (const tag of 'ABCD') {
    const sec = state.style.sections && state.style.sections[tag];
    if (sec) n = Math.max(n, sec.bars || 1);
  }
  return Math.min(n, 8);
}

function buildAcmpCompileProvider() {
  return ({ newCycle }) => {
    const a = state.acmp;
    if (newCycle) {
      // A new pass: the intro is over, a variation chosen now applies from the top, and a fill
      // asked for in the last bar plays in the first bar of this pass
      a.introPending = false;
      a.baseTag = state.live.variation || 'A';
      state.live.fromPos = 0;
      state.live.fillPos = state.live.fillPos !== null && state.live.fillPos >= a.planLen ? 0 : null;
      state.live.forceIntro = false;
      setTimeout(updateLiveBadge, 0);
    }
    const chord = a.chord || 'C';
    const parsed = parseChordSymbol(chord);
    const minor = Boolean(parsed && /^(m(?!aj)|dim)/.test(parsed.qualityNorm || ''));
    const bars = Array.from({ length: acmpBarCount() }, (_, i) => ({ section: i === 0 ? a.baseTag : '', chords: [chord] }));
    const compiled = compileSongEvents({
      title: state.title,
      keyPc: parsed ? parsed.root : 0,
      keyMode: minor ? 'minor' : 'major',
      bpm: state.bpm,
      transpose: 0,
      loopEnabled: true,
      loopStart: null,
      loopEnd: null,
      sourceRootOverride: state.sourceRootOverride,
      bars
    }, state.style, state.mixer, {
      repeats: 1,
      includeCountIn: false,
      useLoopRange: false,
      intro: a.introPending,
      ending: false,
      variationFrom: state.live.variation ? { pos: state.live.fromPos, tag: state.live.variation } : null,
      fillAt: state.live.fillPos === null ? undefined : state.live.fillPos,
      endAfter: state.live.endAfterPos === null ? undefined : state.live.endAfterPos
    });
    a.planLen = compiled.barTimeline.length;
    return { compiled, loopEnabled: state.live.endAfterPos === null };
  };
}

async function acmpStart() {
  const a = state.acmp;
  if (a.starting || engine.isPlaying) return;
  a.starting = true;
  a.introPending = state.introEnabled;
  a.baseTag = state.live.variation || 'A';
  engine.tightTiming = true;
  try {
    await engine.start(buildAcmpCompileProvider(), makePlayCallbacks(true));
    a.running = true;
    if (engine.ctx && engine.ctx.state === 'suspended') {
      showToast('The browser is holding the sound back. Click anywhere on this page once.', 'error', 6000);
    }
  } catch (err) {
    showToast(`Audio playback failed: ${err?.message || err}`, 'error');
  }
  a.starting = false;
  updatePlayButtonUI();
  updateSoundFontUI();
  updateStandChordBanner();
}

function acmpPlayhead(info) {
  const pos = Number.isInteger(info.orderPos) ? info.orderPos : -1;
  const label = info.label || '';
  if (state.live.fillPos !== null && pos > state.live.fillPos) {
    state.live.fillPos = null;
    updateLiveBadge();
  }
  if (pos === state.playheadPos && label === state.playheadLabel) return;
  state.playheadPos = pos;
  state.playheadLabel = label;
  updateStandChordBanner();
}

function acmpSetChord(chord) {
  const a = state.acmp;
  const changed = chord !== a.chord;
  a.chord = chord;
  updateStandChordBanner();
  if (engine.isPlaying) {
    if (changed) engine.refreshLiveCompilation({ chordChange: true });
  } else {
    acmpStart(); // sync start: the first chord starts the band
  }
}

const acmpPressed = new Map();
let acmpFirstKey = 0;

function acmpChordFrom(notes, rootNote, keepRoot) {
  const M = window.SimpleTracksMidi;
  if (!notes.length) return;
  // with keys held from before, the chord stays on its root where the notes allow it
  const cur = keepRoot && state.acmp.chord ? parseChordSymbol(state.acmp.chord) : null;
  let chord = M.recognizeChord(notes, rootNote, cur ? cur.root : undefined);
  if (!parseChordSymbol(chord)) chord = M.noteName(Math.min(...notes)).replace(/-?\d+$/, '');
  if (chord) acmpSetChord(chord);
}

/** Which held keys make the chord. Keys struck together (within 80 ms of the newest) are "new";
 * the rest were held from before. Returns { notes, root } or null while it is too early to tell. */
function acmpPick(final) {
  const M = window.SimpleTracksMidi;
  const held = [...acmpHeld];
  if (!held.length) return null;
  const newest = Math.max(...held.map((n) => acmpPressed.get(n) || 0));
  const recent = held.filter((n) => newest - (acmpPressed.get(n) || 0) < 80);
  const old = held.filter((n) => !recent.includes(n));
  const pcCount = (list) => new Set(list.map((n) => n % 12)).size;
  // a whole new chord struck while the last one is still held (legato): the new keys
  if (old.length && M.isCompleteChord(recent)) return { notes: recent };
  // every key held makes a chord: C E G + Bb is C7
  if (M.isCompleteChord(held)) return { notes: held, keep: old.length > 0 };
  // one key added to a held key: the held key is the root (C + Eb is Cm, C + G stays C)
  if (old.length && pcCount(held) <= 2) {
    const first = old.reduce((x, y) => ((acmpPressed.get(x) || 0) <= (acmpPressed.get(y) || 0) ? x : y));
    return { notes: held, root: first };
  }
  if (!final) return null;
  // the other fingers did not come: read every key held (C E G + F stays C), or the new ones
  return old.length ? { notes: held, keep: true } : { notes: recent };
}

/** A key from the keyboard: it counts for chords when it is on the chosen channel and not above the split. */
function handleKeyboardNote(ev) {
  const M = window.SimpleTracksMidi;
  const a = state.acmp;
  const keys = M.getKeys();
  const channelOk = keys.channel === 0 || ev.ch + 1 === keys.channel;
  const splitOk = keys.split < 0 || ev.note <= keys.split;
  if (ev.on) {
    a.keyInfo = `${M.noteName(ev.note)} on channel ${ev.ch + 1}: ` + (channelOk && splitOk
      ? 'used for chords'
      : (!channelOk ? `not used (chords are read from channel ${keys.channel})` : `not used (above the split, ${M.noteName(keys.split)})`));
  }
  if (!a.on) return;
  if (!ev.on) {
    acmpHeld.delete(ev.note);
    return;
  }
  if (!channelOk || !splitOk) return;
  acmpHeld.add(ev.note);
  acmpPressed.set(ev.note, performance.now());
  // A complete chord, or a key added to held keys, changes the band at once. Otherwise wait for
  // the other fingers, up to 40 ms. A finger that lands later corrects the chord, and only the
  // notes that differ are struck again.
  const pick = acmpPick(false);
  if (pick) {
    clearTimeout(acmpTimer);
    acmpTimer = null;
    acmpChordFrom(pick.notes, pick.root, pick.keep);
  } else if (!acmpTimer) {
    acmpFirstKey = performance.now();
    const check = () => {
      const p = acmpPick(performance.now() - acmpFirstKey >= 40);
      if (!p) {
        acmpTimer = setTimeout(check, 4);
        return;
      }
      acmpTimer = null;
      acmpChordFrom(p.notes, p.root, p.keep);
    };
    acmpTimer = setTimeout(check, 8);
  }
}

async function toggleAcmp() {
  const M = window.SimpleTracksMidi;
  const a = state.acmp;
  if (a.on) {
    a.on = false;
    acmpHeld.clear();
    clearTimeout(acmpTimer);
    acmpTimer = null;
    if (engine.isPlaying) engine.stop(false);
    updateArrangerUI();
    updateStandChordBanner();
    return;
  }
  if (!M || !M.supported()) {
    showToast('Keyboard accompaniment needs Web MIDI: use Chrome, Edge or Opera on a computer.', 'error', 6000);
    return;
  }
  if (!M.isEnabled()) await enableMidi(true);
  if (!M.isEnabled()) return;
  if (engine.isPlaying) engine.stop(false);
  try { await engine.ensureAudioContext(); } catch (_e) {}
  a.on = true;
  acmpHeld.clear();
  if (!M.inputNames().length) {
    showToast('No MIDI keyboard is connected yet. Connect it and it will be picked up.', 'error', 6000);
  } else {
    const k = M.getKeys();
    const where = k.channel === 0 ? 'any channel' : `channel ${k.channel}`;
    showToast(`Play a chord with your left hand to start the band (reading ${where}${k.split >= 0 ? `, notes up to ${M.noteName(k.split)}` : ''}).`, 'info', 5000);
  }
  updateArrangerUI();
  updateStandChordBanner();
}

/* =========================================================================
 * Sample Charts, Style Loading, .strack Save/Load & Export
 * ========================================================================= */

function loadSampleChart(sampleId) {
  const sc = SAMPLE_CHARTS.find((c) => c.id === sampleId);
  if (!sc) return;

  state.title = sc.title;
  state.keyPc = sc.keyPc;
  state.keyMode = sc.keyMode;
  state.bpm = sc.bpm;
  state.transpose = 0;
  state.loopStart = null;
  state.loopEnd = null;
  state.loopPickMode = false;
  state.loopPickAnchor = null;
  state.sourceRootOverride = null;
  state.style = getPresetStyleById(sc.styleId);
  state.chartMeter = (sc.timeSig || state.style.timeSig).slice();
  state.mixer = { globalEffects: true, channels: {} };
  state.bars = sc.bars.map((b) => ({ section: b.section || '', chords: b.chords.slice() }));
  state.playheadBar = 0;
  state.playheadSlot = 0;

  renderStyleSelectOptions();
  updateHeaderAndMeta();
  renderChartGrid();
  renderMixer();
  syncLivePlayback();
}

async function handleStyleFileImport(file) {
  if (!file) return;
  try {
    const buf = await file.arrayBuffer();
    const parsed = parseStyleFile(buf, file.name);
    state.customStyle = parsed;
    state.style = parsed;
    state.sourceRootOverride = null;
    state.mixer = { globalEffects: true, channels: {} };
    if (parsed.defaultBpm) {
      state.bpm = parsed.defaultBpm;
    }

    const secNames = Object.keys(parsed.sections).join(', ');
    renderStyleSelectOptions();
    updateHeaderAndMeta();
    renderChartGrid();
    renderMixer();
    syncLivePlayback();

    showToast(
      `Loaded style "${parsed.name}" (${parsed.channels.length} tracks · Sections: ${secNames}${parsed.hasCasm ? ' · CASM root detected' : ''}).`,
      'info',
      6500
    );
  } catch (err) {
    showToast(`Could not load style: ${err?.message || err}`, 'error', 7000);
  }
}

async function handleSoundFontImport(file) {
  if (!file) return;
  try {
    const status = await engine.loadSoundFontFile(file);
    updateSoundFontUI();

    if (status.sf2Meta?.quotaExceeded) {
      showToast(
        `Loaded ${file.name} in RAM for this session, but browser storage quota prevented caching it permanently.`,
        'warn',
        8500
      );
    } else {
      showToast(`Loaded & cached SoundFont: ${file.name} (${formatBytes(status.sf2Meta.size)}).`, 'info', 5000);
    }
  } catch (err) {
    showToast(err?.message || 'Failed to load the SoundFont.', 'error', 7000);
  }
}

function saveStrackChart() {
  const payload = buildChartPayload();
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  triggerDownload(blob, `${slugifyFilename(state.title)}.json`);
  showToast(`Saved chart ${slugifyFilename(state.title)}.json.`, 'info', 3500);
}

async function loadStrackChart(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    applyChartData(data, file.name.replace(/\.(strack|json)$/i, ''));
    showToast(`Opened chart "${state.title}".`, 'info', 4000);
  } catch (err) {
    showToast(`Could not open chart: ${err?.message || err}`, 'error', 6500);
  }
}

function applyChartData(data, fallbackTitle = 'Untitled Chart') {
    if (!data || !Array.isArray(data.bars) || data.bars.length === 0) {
      throw new Error('Invalid .strack chart file (missing bars array).');
    }

    state.title = typeof data.title === 'string' ? data.title : fallbackTitle;
    state.keyPc = clamp(Number(data.keyPc) || 0, 0, 11);
    state.keyMode = data.keyMode === 'minor' ? 'minor' : 'major';
    state.bpm = clamp(Number(data.bpm) || 120, 30, 280);
    state.transpose = clamp(Number(data.transpose) || 0, -12, 12);
    state.loopEnabled = data.loopEnabled !== false;
    if (typeof data.countInEnabled === 'boolean') state.countInEnabled = data.countInEnabled;
    state.introEnabled = data.introEnabled === true;
    state.endingEnabled = data.endingEnabled === true;
    state.loopStart = Number.isInteger(data.loopStart) ? clamp(data.loopStart, 0, data.bars.length - 1) : null;
    state.loopEnd = Number.isInteger(data.loopEnd) ? clamp(data.loopEnd, 0, data.bars.length - 1) : null;
    state.sourceRootOverride = Number.isInteger(data.sourceRootOverride) ? clamp(data.sourceRootOverride, 0, 11) : null;

    if (data.customStyle && data.customStyle.sections && data.customStyle.channels) {
      state.customStyle = data.customStyle;
      state.style = data.customStyle;
    } else if (data.styleId) {
      state.style = getPresetStyleById(data.styleId);
    }

    state.mixer = {
      globalEffects: data.mixer?.globalEffects !== false,
      channels: data.mixer?.channels ? JSON.parse(JSON.stringify(data.mixer.channels)) : {}
    };

    state.bars = data.bars.map((b) => {
      const bar = {
        section: typeof b.section === 'string' ? b.section : '',
        chords: Array.isArray(b.chords) && b.chords.length > 0 ? b.chords.map(String) : ['%']
      };
      // repeats, endings and jumps are part of the chart too
      for (const k of ['repeatStart', 'segno', 'toCoda', 'coda', 'fine']) if (b[k]) bar[k] = true;
      if (Number.isInteger(b.repeatEnd) && b.repeatEnd > 0) bar.repeatEnd = b.repeatEnd;
      if (Number.isInteger(b.ending) && b.ending >= 1 && b.ending <= 3) bar.ending = b.ending;
      if (typeof b.jump === 'string' && b.jump) bar.jump = b.jump;
      return bar;
    });
    const tsOk = Array.isArray(data.timeSig) && data.timeSig.length === 2 && getMeterInfo(data.timeSig);
    state.chartMeter = tsOk ? [Number(data.timeSig[0]), Number(data.timeSig[1])] : (state.style.timeSig || [4, 4]).slice();

    state.playheadBar = 0;
    state.playheadSlot = 0;
    state.editingBarIndex = null;
    state.loopPickMode = false;
    state.loopPickAnchor = null;
    // A loop range saved with a different number of bars must still be valid
    if (state.loopStart === null || state.loopEnd === null || state.loopStart > state.loopEnd) {
      state.loopStart = null;
      state.loopEnd = null;
    }
    renderStyleSelectOptions();
    updateHeaderAndMeta();
    renderChartGrid();
    renderMixer();
    syncLivePlayback();
}

function getExportOptions() {
  const repeats = clamp(parseInt(dom.exportRepeatsSelect.value, 10) || 2, 1, 4);
  const scope = dom.exportScopeSelect.value;
  const useLoopRange = scope === 'loop' && state.loopStart !== null && state.loopEnd !== null;
  return {
    repeats,
    useLoopRange,
    includeCountIn: false,
    intro: state.introEnabled && !useLoopRange,
    ending: state.endingEnabled && !useLoopRange
  };
}

function handleExportMidi() {
  try {
    const opts = getExportOptions();
    const midiBytes = buildMidiFile(getSongStateSnapshot(), state.style, state.mixer, opts);
    const blob = new Blob([midiBytes], { type: 'audio/midi' });
    triggerDownload(blob, `${slugifyFilename(state.title)}.mid`);
    closeAllPopovers();
    showToast(`Exported ${slugifyFilename(state.title)}.mid (${opts.repeats} chorus${opts.repeats > 1 ? 'es' : ''}).`, 'info', 4000);
  } catch (err) {
    showToast(`MIDI export failed: ${err?.message || err}`, 'error', 6000);
  }
}

const AUDIO_TYPES = { wav: 'audio/wav', mp3: 'audio/mpeg', flac: 'audio/flac' };

async function handleExportAudio() {
  if (state.exportingWav) return;
  state.exportingWav = true;
  dom.exportAudioBtn.disabled = true;
  dom.wavProgressWrap.hidden = false;
  dom.wavProgressBar.style.width = '5%';
  dom.wavProgressLabel.textContent = 'Starting audio render…';

  try {
    const format = dom.exportFormatSelect.value;
    const opts = { ...getExportOptions(), format };
    const result = await engine.exportAudio(
      getSongStateSnapshot(),
      state.style,
      state.mixer,
      opts,
      (pct, label) => {
        dom.wavProgressBar.style.width = `${Math.round(pct)}%`;
        dom.wavProgressLabel.textContent = label || 'Rendering…';
      }
    );
    const name = `${slugifyFilename(state.title)}.${format}`;
    triggerDownload(new Blob([result.bytes], { type: AUDIO_TYPES[format] }), name);
    if (result.note) {
      showToast(`Exported ${name}. ${result.note}`, 'error', 9000);
    } else {
      showToast(`Exported ${name} (${formatBytes(result.bytes.byteLength)}).`, 'info', 4500);
    }
    setTimeout(() => {
      dom.wavProgressWrap.hidden = true;
      closeAllPopovers();
    }, 600);
  } catch (err) {
    showToast(`Audio export failed: ${err?.message || err}`, 'error', 7000);
    dom.wavProgressWrap.hidden = true;
  } finally {
    state.exportingWav = false;
    dom.exportAudioBtn.disabled = false;
  }
}

/* =========================================================================
 * Event Wiring
 * ========================================================================= */

function wireEvents() {
  // Transport
  dom.playBtn.addEventListener('click', togglePlay);

  dom.loopBtn.addEventListener('click', () => {
    state.loopEnabled = !state.loopEnabled;
    updateHeaderAndMeta();
    syncLivePlayback();
  });

  wireArrangerStrip();
  for (const el of [dom.fpRepeatStart, dom.fpRepeatEnd, dom.fpEnding, dom.fpSegno, dom.fpToCoda, dom.fpCoda, dom.fpFine, dom.fpJump]) {
    el.addEventListener('change', applyFormPopover);
  }
  dom.fpCloseBtn.addEventListener('click', () => { dom.formPopover.hidden = true; });
  wireSongsDialog();
  wireMidi();

  dom.countInBtn.addEventListener('click', () => {
    state.countInEnabled = !state.countInEnabled;
    updateHeaderAndMeta();
    scheduleAutosave();
  });

  dom.bpmInput.addEventListener('change', () => {
    state.bpm = clamp(parseInt(dom.bpmInput.value, 10) || 120, 30, 280);
    dom.bpmInput.value = String(state.bpm);
    syncLivePlayback();
  });

  dom.tapTempoBtn.addEventListener('click', () => {
    const now = performance.now();
    const taps = state.tapTimes;
    if (taps.length > 0 && now - taps[taps.length - 1] > 2400) {
      taps.length = 0;
    }
    taps.push(now);
    if (taps.length > 5) taps.shift();
    if (taps.length >= 2) {
      let sum = 0;
      for (let i = 1; i < taps.length; i++) sum += taps[i] - taps[i - 1];
      const avgMs = sum / (taps.length - 1);
      state.bpm = clamp(Math.round(60000 / avgMs), 30, 280);
      dom.bpmInput.value = String(state.bpm);
      syncLivePlayback();
    }
  });

  // Key & Transpose
  dom.keyRootSelect.addEventListener('change', () => {
    state.keyPc = clamp(parseInt(dom.keyRootSelect.value, 10) || 0, 0, 11);
    updateHeaderAndMeta();
    renderChartGrid();
    syncLivePlayback();
  });

  dom.keyModeSelect.addEventListener('change', () => {
    state.keyMode = dom.keyModeSelect.value === 'minor' ? 'minor' : 'major';
    updateHeaderAndMeta();
    renderChartGrid();
    syncLivePlayback();
  });

  dom.meterSelect.addEventListener('change', () => {
    const [n, d] = dom.meterSelect.value.split('/').map(Number);
    state.chartMeter = [n, d];
    const maxS = maxSlotsPerBar();
    const crowded = state.bars.map((b, i) => (b.chords.length > maxS ? i + 1 : 0)).filter(Boolean);
    if (crowded.length) {
      showToast(`A ${n}/${d} bar holds at most ${maxS} chords: bar${crowded.length > 1 ? 's' : ''} ${crowded.slice(0, 8).join(', ')}${crowded.length > 8 ? '…' : ''} ha${crowded.length > 1 ? 've' : 's'} more, and the extra chords are not played.`, 'error', 7000);
    }
    updateHeaderAndMeta();
    renderChartGrid();
    syncLivePlayback();
  });

  dom.undoBtn.addEventListener('click', undoChart);
  dom.redoBtn.addEventListener('click', redoChart);

  dom.transDownBtn.addEventListener('click', () => {
    state.transpose = clamp(state.transpose - 1, -12, 12);
    updateHeaderAndMeta();
    renderChartGrid();
    syncLivePlayback();
  });

  dom.transUpBtn.addEventListener('click', () => {
    state.transpose = clamp(state.transpose + 1, -12, 12);
    updateHeaderAndMeta();
    renderChartGrid();
    syncLivePlayback();
  });

  dom.transResetBtn.addEventListener('click', () => {
    state.transpose = 0;
    updateHeaderAndMeta();
    renderChartGrid();
    syncLivePlayback();
  });

  // SoundFont Popover
  dom.sf2PillBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = dom.sf2Popover.hidden;
    closeAllPopovers();
    dom.sf2Popover.hidden = !willOpen;
    if (willOpen) updateSoundFontUI();
  });

  dom.loadSf2Btn.addEventListener('click', () => {
    dom.sf2FileInput.value = '';
    dom.sf2FileInput.click();
  });

  dom.sf2FileInput.addEventListener('change', () => {
    const file = dom.sf2FileInput.files?.[0];
    if (file) handleSoundFontImport(file);
  });

  dom.clearSf2Btn.addEventListener('click', async () => {
    await engine.clearSoundFont();
    updateSoundFontUI();
    showToast('Removed the SoundFont. Using the built-in synth.', 'info', 4000);
  });

  // Save / Load Chart
  dom.saveChartBtn.addEventListener('click', saveStrackChart);
  dom.loadChartBtn.addEventListener('click', () => {
    dom.chartFileInput.value = '';
    dom.chartFileInput.click();
  });
  dom.chartFileInput.addEventListener('change', () => {
    const file = dom.chartFileInput.files?.[0];
    if (file) loadStrackChart(file);
  });

  // Export Popover
  dom.exportMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = dom.exportPopover.hidden;
    closeAllPopovers();
    dom.exportPopover.hidden = !willOpen;
    const hasLoop = state.loopStart !== null && state.loopEnd !== null;
    dom.exportScopeSelect.querySelector('option[value="loop"]').disabled = !hasLoop;
    if (!hasLoop && dom.exportScopeSelect.value === 'loop') {
      dom.exportScopeSelect.value = 'full';
    }
  });

  dom.exportMidiBtn.addEventListener('click', handleExportMidi);
  dom.exportAudioBtn.addEventListener('click', handleExportAudio);

  // Theme & Help
  dom.themeToggleBtn.addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  dom.helpBtn.addEventListener('click', () => {
    closeAllPopovers();
    dom.helpModal.hidden = false;
  });

  dom.helpCloseBtn.addEventListener('click', () => {
    dom.helpModal.hidden = true;
  });

  dom.helpModal.addEventListener('click', (e) => {
    if (e.target === dom.helpModal) dom.helpModal.hidden = true;
  });

  dom.toastCloseBtn.addEventListener('click', hideToast);

  // Style Strip
  dom.styleSelect.addEventListener('change', () => {
    const val = dom.styleSelect.value;
    if (state.customStyle && val === state.customStyle.id) {
      state.style = state.customStyle;
    } else {
      state.style = getPresetStyleById(val);
    }
    state.mixer = { globalEffects: state.mixer.globalEffects, channels: {} };
    updateHeaderAndMeta();
    renderChartGrid();
    renderMixer();
    syncLivePlayback();
  });

  dom.loadStyleBtn.addEventListener('click', () => {
    dom.styleFileInput.value = '';
    dom.styleFileInput.click();
  });

  dom.styleFileInput.addEventListener('change', () => {
    const file = dom.styleFileInput.files?.[0];
    if (file) handleStyleFileImport(file);
  });

  dom.sourceRootSelect.addEventListener('change', () => {
    const v = dom.sourceRootSelect.value;
    state.sourceRootOverride = v === 'auto' ? null : clamp(parseInt(v, 10) || 0, 0, 11);
    syncLivePlayback();
  });

  dom.sampleChartSelect.addEventListener('change', () => {
    const id = dom.sampleChartSelect.value;
    if (id === '__init') {
      initChart();
      dom.sampleChartSelect.value = '';
    } else if (id) {
      loadSampleChart(id);
      dom.sampleChartSelect.value = '';
    }
  });

  // Mixer Drawer
  const setMixerOpen = (open) => {
    dom.mixerDrawer.hidden = !open;
    dom.mixerToggleBtn.setAttribute('aria-expanded', String(open));
  };

  dom.mixerToggleBtn.addEventListener('click', () => {
    const opening = dom.mixerDrawer.hidden;
    if (opening) renderMixer(); // show values changed by the arranger sliders or a controller
    setMixerOpen(opening);
  });

  dom.closeMixerBtn.addEventListener('click', () => setMixerOpen(false));

  dom.globalFxToggle.addEventListener('change', () => {
    state.mixer.globalEffects = dom.globalFxToggle.checked;
    renderMixer();
    applyMixerLiveImmediate();
  });

  dom.resetMixerBtn.addEventListener('click', () => {
    state.mixer = { globalEffects: true, channels: {} };
    renderMixer();
    applyMixerLiveImmediate();
  });

  // Title & Chart Toolbar
  dom.songTitleInput.addEventListener('input', () => {
    state.title = dom.songTitleInput.value;
    scheduleAutosave();
  });

  dom.addBarsBtn.addEventListener('click', () => {
    for (let i = 0; i < 4; i++) {
      state.bars.push({ section: '', chords: ['%'] });
    }
    updateHeaderAndMeta();
    renderChartGrid();
    syncLivePlayback();
  });

  dom.dupSectionBtn.addEventListener('click', () => {
    // Duplicate from the last section marker to the end, or the last 4 bars
    let startIdx = Math.max(0, state.bars.length - 4);
    for (let i = state.bars.length - 1; i >= 0; i--) {
      if (state.bars[i].section) {
        startIdx = i;
        break;
      }
    }
    const slice = state.bars.slice(startIdx).map((b) => ({
      section: b.section,
      chords: b.chords.slice()
    }));
    state.bars.push(...slice);
    updateHeaderAndMeta();
    renderChartGrid();
    syncLivePlayback();
  });

  dom.setLoopModeBtn.addEventListener('click', () => {
    state.loopPickMode = !state.loopPickMode;
    state.loopPickAnchor = null;
    updateHeaderAndMeta();
    renderChartGrid();
  });

  dom.clearLoopBtn.addEventListener('click', () => {
    state.loopStart = null;
    state.loopEnd = null;
    state.loopPickMode = false;
    state.loopPickAnchor = null;
    updateHeaderAndMeta();
    renderChartGrid();
    syncLivePlayback();
  });

  // Chord Picker Popover Controls
  dom.cpCloseBtn.addEventListener('click', () => {
    dom.chordPickerPopover.hidden = true;
  });

  dom.cpRepeatBtn.addEventListener('click', () => {
    if (state.pickerBarIndex === null) return;
    state.bars[state.pickerBarIndex].chords = ['%'];
    dom.chordPickerPopover.hidden = true;
    renderChartGrid();
    updateStandChordBanner();
    syncLivePlayback();
  });

  dom.cpNcBtn.addEventListener('click', () => {
    if (state.pickerBarIndex === null) return;
    state.bars[state.pickerBarIndex].chords = ['N.C.'];
    dom.chordPickerPopover.hidden = true;
    renderChartGrid();
    updateStandChordBanner();
    syncLivePlayback();
  });

  dom.cpApplyBtn.addEventListener('click', () => {
    if (state.pickerBarIndex === null) return;
    state.bars[state.pickerBarIndex].chords = [pickerSymbolToStore()];
    dom.chordPickerPopover.hidden = true;
    renderChartGrid();
    updateStandChordBanner();
    syncLivePlayback();
  });

  dom.cpAppendBtn.addEventListener('click', () => {
    if (state.pickerBarIndex === null) return;
    const bar = state.bars[state.pickerBarIndex];
    const maxS = maxSlotsPerBar();
    const sym = pickerSymbolToStore();
    if (bar.chords.length < maxS) {
      bar.chords.push(sym);
    } else {
      bar.chords[bar.chords.length - 1] = sym;
    }
    renderChartGrid();
    updateStandChordBanner();
    syncLivePlayback();
  });

  // After choosing from a header/strip dropdown, return focus so Space starts playback
  for (const sel of [dom.keyRootSelect, dom.keyModeSelect, dom.styleSelect, dom.sampleChartSelect, dom.sourceRootSelect]) {
    sel.addEventListener('change', () => sel.blur());
  }

  // Dismiss popovers on outside click
  document.addEventListener('click', (e) => {
    const t = e.target;
    // A click inside a popover that re-renders itself leaves a detached target;
    // that is not an outside click.
    if (!t || !t.isConnected) return;
    if (
      !dom.sf2Popover.contains(t) &&
      !dom.sf2PillBtn.contains(t) &&
      !dom.exportPopover.contains(t) &&
      !dom.exportMenuBtn.contains(t) &&
      !dom.chordPickerPopover.contains(t) &&
      !dom.formPopover.contains(t)
    ) {
      closeAllPopovers();
    }
  });

  // Track pointer presses so an editor blur can wait for the click that caused it
  document.addEventListener('pointerdown', () => { pointerIsDown = true; }, true);
  const releasePointer = () => {
    pointerIsDown = false;
    setTimeout(flushDeferredGridRender, 0);
  };
  document.addEventListener('pointerup', releasePointer, true);
  document.addEventListener('pointercancel', releasePointer, true);

  // Global keyboard shortcuts (Space to Play/Stop, Escape to close dialogs)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllPopovers();
      dom.helpModal.hidden = true;
      dom.songsModal.hidden = true;
      if (!dom.midiModal.hidden) { window.SimpleTracksMidi?.cancelLearn(); dom.midiModal.hidden = true; }
      if (state.loopPickMode) {
        state.loopPickMode = false;
        state.loopPickAnchor = null;
        updateHeaderAndMeta();
        renderChartGrid();
      }
      return;
    }

    // Undo / Redo: Cmd+Z / Shift+Cmd+Z on a Mac, Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) elsewhere.
    // Inside a text box the browser's own text undo applies instead.
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 'z' || e.key === 'Z' || e.key === 'y' || e.key === 'Y')) {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) return;
      e.preventDefault();
      if (e.key === 'y' || e.key === 'Y' || e.shiftKey) redoChart(); else undoChart();
      return;
    }

    if (e.code === 'Space') {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) {
        return;
      }
      e.preventDefault();
      togglePlay();
    }
  });

  // Global Drag & Drop (.sf2, .sty, .mid, .strack)
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepth++;
    dom.dropOverlay.hidden = false;
  });

  window.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
  });

  window.addEventListener('dragleave', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dom.dropOverlay.hidden = true;
  });

  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dom.dropOverlay.hidden = true;
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    const name = file.name.toLowerCase();
    if (name.endsWith('.sf2') || name.endsWith('.sf3')) {
      handleSoundFontImport(file);
    } else if (/\.(sty|prs|bcs|sst|fps|pst|pcs|mid|midi)$/.test(name)) {
      handleStyleFileImport(file);
    } else if (name.endsWith('.strack') || name.endsWith('.json')) {
      loadStrackChart(file);
    } else if (name.endsWith('.html') || name.endsWith('.htm') || name.endsWith('.txt')) {
      file.text().then((text) => importIRealText(text, file.name));
    } else {
      showToast(`Unsupported file type: ${file.name}. Drop .sf2, .sf3, a Yamaha style (.sty, .prs, …), .mid, .strack, or a saved iReal Pro page.`, 'warn', 6000);
    }
  });
}

/* =========================================================================
 * MIDI: control surface (MIDI Learn) and MIDI output of the band
 * ========================================================================= */

function updateLiveBadge() {
  const parts = [];
  if (state.live.variation) parts.push(`Variation ${state.live.variation}`);
  if (engine.isPlaying && state.live.fillPos !== null) parts.push('Fill next');
  if (engine.isPlaying && state.live.endAfterPos !== null) parts.push('Ending');
  dom.liveBadge.textContent = parts.join(' · ');
  dom.liveBadge.hidden = parts.length === 0;
  updateArrangerUI();
}

/** Lit, blinking and disabled states of the arranger strip; slider positions. */
function updateArrangerUI() {
  if (!dom.varBtns) return;
  const playing = engine.isPlaying;
  const secs = state.style.sections || {};
  const hasIntro = Boolean(secs.Intro);
  const hasEnding = Boolean(secs.Ending);
  dom.acmpBtn.setAttribute('aria-pressed', String(state.acmp.on));
  dom.acmpBtn.classList.toggle('arr-pending', state.acmp.on && !playing);
  dom.introBtn.setAttribute('aria-pressed', String(state.introEnabled));
  dom.introBtn.title = (hasIntro
    ? "Intro: this style's own intro, on the tonic chord"
    : 'Intro: the last 4 bars of the chart (this style has no intro of its own)') + '. Press while stopped to arm it.';
  const endingPending = playing && state.live.endAfterPos !== null;
  dom.endingBtn.setAttribute('aria-pressed', String(state.endingEnabled || endingPending));
  dom.endingBtn.classList.toggle('arr-pending', endingPending);
  dom.endingBtn.title = (hasEnding
    ? "Ending: this style's own ending, on the tonic chord"
    : 'Ending: one held tonic chord (this style has no ending of its own)') +
    '. While playing: finish this bar and end. While stopped: arm it for Loop-off playback and exports.';
  for (const tag of 'ABCD') {
    const btn = dom.varBtns[tag];
    btn.setAttribute('aria-pressed', String((state.live.variation || (state.acmp.on ? 'A' : null)) === tag));
    btn.disabled = !secs[tag];
    btn.title = secs[tag] ? `Main ${tag} from the next bar` : `This style has no Main ${tag}`;
  }
  dom.chartVarBtn.setAttribute('aria-pressed', String(!state.live.variation && !state.acmp.on));
  dom.chartVarBtn.disabled = state.acmp.on;
  const fillPending = playing && state.live.fillPos !== null;
  dom.fillBtn.setAttribute('aria-pressed', String(fillPending));
  dom.fillBtn.classList.toggle('arr-pending', fillPending);
  dom.fillBtn.disabled = !playing;

  // Sliders follow the mixer (first channel of each role) and the master level
  const configs = getEffectiveChannelConfigs(state.style, { ...state.mixer, globalEffects: true });
  for (const [role, slider] of [['drums', dom.drumsVolSlider], ['bass', dom.bassVolSlider], ['chord', dom.chordsVolSlider]]) {
    const cfg = configs.find((c) => c.role === role);
    dom.sliderWraps[role].hidden = !cfg;
    if (cfg && document.activeElement !== slider) slider.value = String(cfg.volume ?? 100);
  }
  if (document.activeElement !== dom.reverbSlider) dom.reverbSlider.value = String(Math.round((state.mixer.reverbScale ?? 1) * 64));
  if (document.activeElement !== dom.masterVolSlider) dom.masterVolSlider.value = String(Math.round(Math.pow(state.masterVolume, 1 / 1.5) * 127));
}

function wireArrangerStrip() {
  dom.acmpBtn.addEventListener('click', () => arrangerAction('acmp'));
  dom.introBtn.addEventListener('click', () => arrangerAction('intro'));
  dom.endingBtn.addEventListener('click', () => arrangerAction('ending'));
  dom.fillBtn.addEventListener('click', () => arrangerAction('fill'));
  dom.chartVarBtn.addEventListener('click', () => arrangerAction('followChart'));
  for (const tag of 'ABCD') dom.varBtns[tag].addEventListener('click', () => arrangerAction('var' + tag));
  const slide = (el, id) => el.addEventListener('input', () => arrangerAction(id, Number(el.value)));
  slide(dom.masterVolSlider, 'masterVolume');
  slide(dom.drumsVolSlider, 'drumsVolume');
  slide(dom.bassVolSlider, 'bassVolume');
  slide(dom.chordsVolSlider, 'chordsVolume');
  slide(dom.reverbSlider, 'reverb');
}

let liveSyncPending = false;
function throttledLiveSync(alsoMixerUi = false) {
  if (liveSyncPending) return;
  liveSyncPending = true;
  requestAnimationFrame(() => {
    liveSyncPending = false;
    applyMixerLiveImmediate();
    if (alsoMixerUi && !dom.mixerDrawer.hidden) renderMixer();
  });
}

function setRoleVolume(role, value) {
  for (const cfg of getEffectiveChannelConfigs(state.style, state.mixer)) {
    if (cfg.role === role) ensureMixerChannelOverride(cfg.channel).volume = value;
  }
  throttledLiveSync(true);
}

function hasVariation(tag) {
  return Boolean(state.style.sections && state.style.sections[tag]);
}

/** One action set for the on-screen arranger strip and the MIDI controller. */
function arrangerAction(id, value) {
  const M = window.SimpleTracksMidi;
  const playing = engine.isPlaying;
  switch (id) {
    case 'tempo':
      state.bpm = Math.round(M.TEMPO_MIN + (value / 127) * (M.TEMPO_MAX - M.TEMPO_MIN));
      updateHeaderAndMeta();
      throttledLiveSync();
      break;
    case 'masterVolume':
      state.masterVolume = Math.pow(value / 127, 1.5);
      engine.setMasterVolume(state.masterVolume);
      break;
    case 'reverb':
      state.mixer.reverbScale = value / 64;
      throttledLiveSync(true);
      break;
    case 'drumsVolume': setRoleVolume('drums', value); break;
    case 'bassVolume': setRoleVolume('bass', value); break;
    case 'chordsVolume': setRoleVolume('chord', value); break;
    case 'acmp': toggleAcmp(); break;
    case 'play': if (!playing) togglePlay(); break;
    case 'stop': if (playing) engine.stop(false); break;
    case 'playStop': togglePlay(); break;
    case 'intro':
      // As on an arranger: arm (or disarm) the intro while stopped; it plays when you start
      if (!playing) {
        state.introEnabled = !state.introEnabled;
        scheduleAutosave();
      } else {
        showToast('The intro plays at the start; stop first, then press Intro.', 'info', 3500);
      }
      break;
    case 'ending':
      if (playing) {
        state.live.endAfterPos = Math.max(0, state.playheadPos);
        syncLivePlayback();
      } else {
        state.endingEnabled = !state.endingEnabled;
        scheduleAutosave();
      }
      break;
    case 'fill':
      if (!playing) {
        showToast('Fill plays while the band is playing.', 'info', 3000);
      } else {
        state.live.fillPos = state.playheadPos + 1;
        const tag = state.live.variation || 'A';
        if (!state.style.isBuiltIn && !hasVariation('Fill' + tag)) {
          showToast(`This style has no fill for variation ${tag}; playing a simple drum fill.`, 'error', 4500);
        }
        syncLivePlayback();
      }
      break;
    case 'varA': case 'varB': case 'varC': case 'varD': {
      const tag = id.slice(3);
      state.live.variation = tag;
      state.live.fromPos = playing ? state.playheadPos + 1 : 0;
      if (!hasVariation(tag)) {
        // Only reachable from a controller (the on-screen button is disabled)
        const fallback = tag === 'C' ? 'A' : tag === 'D' ? (hasVariation('B') ? 'B' : 'A') : 'A';
        showToast(`This style has no Main ${tag}; it plays Main ${fallback}.`, 'error', 4500);
      }
      syncLivePlayback();
      break;
    }
    case 'followChart':
      state.live.variation = null;
      syncLivePlayback();
      break;
    case 'loop': dom.loopBtn.click(); break;
    case 'transposeUp': dom.transUpBtn.click(); break;
    case 'transposeDown': dom.transDownBtn.click(); break;
    case 'tapTempo': dom.tapTempoBtn.click(); break;
    default: break;
  }
  updateLiveBadge();
  if (M && !dom.midiModal.hidden) renderMidiPanel();
}

function readBankSettings() {
  return {
    msb: clamp(parseInt(dom.midiBankMsb.value, 10) || 0, 0, 127),
    lsb: clamp(parseInt(dom.midiBankLsb.value, 10) || 0, 0, 127),
    useStyle: dom.midiUseStyleBank.checked
  };
}

function renderMidiPanel() {
  const M = window.SimpleTracksMidi;
  const on = M.isEnabled();
  const ins = M.inputNames();
  dom.midiEnableBtn.hidden = on;
  dom.midiStatus.textContent = !on
    ? 'MIDI is off. Connect to use a controller or a MIDI instrument.'
    : (ins.length ? `Connected inputs: ${ins.join(', ')}` : 'MIDI is on, but no MIDI input is connected.');
  dom.midiLastMsg.textContent = `Last message: ${M.lastMessage() || '—'}`;
  dom.midiKeysLast.textContent = `Last key: ${state.acmp.keyInfo || '—'}`;
  const keys = M.getKeys();
  if (document.activeElement !== dom.midiKeysChannel) dom.midiKeysChannel.value = String(keys.channel);
  if (document.activeElement !== dom.midiKeysSplit) dom.midiKeysSplit.value = String(keys.split);

  // Outputs
  const want = M.selectedOutputName();
  const sel = dom.midiOutputSelect;
  sel.innerHTML = '';
  const local = document.createElement('option');
  local.value = '';
  local.textContent = 'This computer';
  sel.appendChild(local);
  for (const o of M.outputs()) {
    const opt = document.createElement('option');
    opt.value = o.name;
    opt.textContent = o.name;
    sel.appendChild(opt);
  }
  sel.value = M.outputByName(want) ? want : '';
  sel.disabled = !on;

  // Assignments
  const map = M.getMap();
  const learning = M.learningId();
  dom.midiMapBody.innerHTML = '';
  for (const fn of M.FUNCTIONS) {
    const tr = document.createElement('tr');
    if (learning === fn.id) tr.className = 'learning';
    const a = map[fn.id];
    const name = document.createElement('td');
    name.textContent = fn.label;
    const assign = document.createElement('td');
    assign.className = 'midi-assign';
    assign.textContent = learning === fn.id ? 'move a control…' : (a ? `CC ${a.cc} · ch ${a.ch + 1}` : '—');
    const btns = document.createElement('td');
    btns.className = 'midi-btns';
    const learn = document.createElement('button');
    learn.type = 'button';
    learn.className = 'btn btn-xs';
    learn.textContent = learning === fn.id ? 'Cancel' : 'Learn';
    learn.disabled = !on;
    learn.addEventListener('click', () => (learning === fn.id ? M.cancelLearn() : M.learn(fn.id)));
    btns.appendChild(learn);
    if (a) {
      const clr = document.createElement('button');
      clr.type = 'button';
      clr.className = 'btn btn-xs';
      clr.textContent = 'Clear';
      clr.addEventListener('click', () => M.clear(fn.id));
      btns.appendChild(clr);
    }
    tr.append(name, assign, btns);
    dom.midiMapBody.appendChild(tr);
  }
}

function applyMidiOutputChoice(announce = false) {
  const M = window.SimpleTracksMidi;
  const name = M.selectedOutputName();
  const port = name ? M.outputByName(name) : null;
  engine.setMidiOutput(port);
  if (announce) {
    if (port) {
      showToast(`The band now plays on ${port.name} (drums on channel 10, other parts on 11–16).`, 'info', 5000);
    } else if (name) {
      showToast(`${name} is not connected; the band plays on this computer.`, 'error', 6000);
    } else {
      showToast('The band plays on this computer.', 'info', 3000);
    }
  }
  if (port && engine.midiOverflow) {
    showToast('This style has more parts than channels 11–16 can hold; the extra parts share channel 16.', 'error', 7000);
  }
}

async function enableMidi(fromClick) {
  const M = window.SimpleTracksMidi;
  try {
    await M.enable();
    applyMidiOutputChoice(false);
  } catch (err) {
    if (fromClick) showToast(`MIDI could not be started: ${err?.message || err}`, 'error', 7000);
  }
  renderMidiPanel();
}

function wireMidi() {
  const M = window.SimpleTracksMidi;
  if (!M || !M.supported()) return; // button stays hidden (Safari, iPad)
  dom.midiBtn.hidden = false;
  M.onAction(arrangerAction);
  let lastOutputs = '';
  M.onChange(() => {
    if (!dom.midiModal.hidden) renderMidiPanel();
    // Re-attach the chosen output when devices come and go
    const names = M.outputs().map((o) => o.name).join('|');
    if (names !== lastOutputs) {
      lastOutputs = names;
      applyMidiOutputChoice(false);
    }
  });
  dom.midiBtn.addEventListener('click', () => {
    closeAllPopovers();
    renderMidiPanel();
    dom.midiModal.hidden = false;
  });
  dom.midiCloseBtn.addEventListener('click', () => { M.cancelLearn(); dom.midiModal.hidden = true; });
  dom.midiModal.addEventListener('click', (e) => {
    if (e.target === dom.midiModal) { M.cancelLearn(); dom.midiModal.hidden = true; }
  });
  dom.midiEnableBtn.addEventListener('click', () => enableMidi(true));
  dom.midiOutputSelect.addEventListener('change', () => {
    M.selectOutput(dom.midiOutputSelect.value);
    applyMidiOutputChoice(true);
  });
  dom.midiClearAllBtn.addEventListener('click', () => M.clearAll());
  // Keys that play the band's chords
  dom.midiKeysChannel.innerHTML = '<option value="0">Any channel</option>' +
    Array.from({ length: 16 }, (_, i) => `<option value="${i + 1}">Channel ${i + 1}</option>`).join('');
  dom.midiKeysSplit.innerHTML = '<option value="-1">No split (use the channel only)</option>' +
    Array.from({ length: 61 }, (_, i) => 24 + i).map((n) => `<option value="${n}">Notes up to ${M.noteName(n)}</option>`).join('');
  for (const el of [dom.midiKeysChannel, dom.midiKeysSplit]) {
    el.addEventListener('change', () => {
      M.setKeys({ channel: parseInt(dom.midiKeysChannel.value, 10) || 0, split: parseInt(dom.midiKeysSplit.value, 10) });
      acmpHeld.clear();
    });
  }
  M.onNote(handleKeyboardNote);
  const bank = M.getBank();
  dom.midiBankMsb.value = String(bank.msb);
  dom.midiBankLsb.value = String(bank.lsb);
  dom.midiUseStyleBank.checked = bank.useStyle;
  engine.setMidiBank(bank);
  for (const el of [dom.midiBankMsb, dom.midiBankLsb, dom.midiUseStyleBank]) {
    el.addEventListener('change', () => {
      const b = readBankSettings();
      M.setBank(b);
      engine.setMidiBank(b);
    });
  }
  if (M.wasEnabled()) enableMidi(false);
}

/* =========================================================================
 * Songs: song lists imported from iReal Pro
 * ========================================================================= */

const LIBRARY_STORAGE_KEY = 'simple-tracks-library';
let library = [];          // [{ name, link }] as stored
let libraryParsed = [];    // [{ name, songs }] parsed from the links

function loadLibrary() {
  try {
    library = JSON.parse(localStorage.getItem(LIBRARY_STORAGE_KEY) || '[]');
    if (!Array.isArray(library)) library = [];
  } catch (_e) {
    library = [];
  }
  libraryParsed = library.map((entry) => {
    const lists = window.SimpleTracksIReal.parseIRealText(entry.link);
    const songs = lists.flatMap((l) => l.songs);
    return { name: entry.name, songs };
  });
}

function saveLibrary() {
  try {
    localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(library));
    return true;
  } catch (_e) {
    return false;
  }
}

function renderSongsDialog() {
  const sel = dom.songsListSelect;
  const keep = sel.value;
  sel.innerHTML = '';
  libraryParsed.forEach((pl, i) => {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = `${pl.name} (${pl.songs.length})`;
    sel.appendChild(opt);
  });
  if (keep && Number(keep) < libraryParsed.length) sel.value = keep;
  const has = libraryParsed.length > 0;
  sel.hidden = !has;
  dom.songsSearch.hidden = !has;
  dom.songsRemoveBtn.hidden = !has;
  dom.songsEmpty.hidden = has;
  renderSongsList();
}

function renderSongsList() {
  dom.songsList.innerHTML = '';
  const pl = libraryParsed[Number(dom.songsListSelect.value) || 0];
  if (!pl) { dom.songsList.hidden = true; return; }
  dom.songsList.hidden = false;
  const q = dom.songsSearch.value.trim().toLowerCase();
  const songs = pl.songs.filter((s) => !q || s.title.toLowerCase().includes(q) || s.composer.toLowerCase().includes(q));
  for (const song of songs.slice(0, 500)) {
    const li = document.createElement('li');
    const t = document.createElement('span');
    t.textContent = song.title + (song.composer ? ' — ' + song.composer : '');
    const meta = document.createElement('span');
    meta.className = 'song-meta';
    meta.textContent = `${song.key.replace('-', 'm')} · ${song.iStyle || '—'}`;
    li.append(t, meta);
    li.addEventListener('click', () => {
      loadIRealSong(song);
      dom.songsModal.hidden = true;
    });
    dom.songsList.appendChild(li);
  }
  if (songs.length > 500) {
    const li = document.createElement('li');
    li.className = 'song-meta';
    li.textContent = `…and ${songs.length - 500} more. Type to search.`;
    dom.songsList.appendChild(li);
  }
}

function importIRealText(text, sourceName = '') {
  const lists = window.SimpleTracksIReal.parseIRealText(text);
  if (!lists.length) {
    showToast(`No iReal Pro songs found${sourceName ? ' in ' + sourceName : ''}. Paste an irealb:// link or open a saved forum page.`, 'error', 7000);
    return;
  }
  let added = 0;
  lists.forEach((pl) => {
    library.push({ name: pl.name, link: pl.link });
    libraryParsed.push(pl);
    added += pl.songs.length;
  });
  const stored = saveLibrary();
  dom.irealPasteBox.value = '';
  dom.songsListSelect.value = String(libraryParsed.length - 1);
  renderSongsDialog();
  dom.songsListSelect.value = String(libraryParsed.length - 1);
  renderSongsList();
  dom.songsModal.hidden = false;
  if (lists.length === 1 && lists[0].songs.length === 1) {
    loadIRealSong(lists[0].songs[0]);
    dom.songsModal.hidden = true;
  }
  if (!stored) {
    showToast('Imported, but browser storage is full: this song list is kept only until you close the page.', 'error', 8000);
  } else if (!(lists.length === 1 && lists[0].songs.length === 1)) {
    showToast(`Imported ${added} song${added === 1 ? '' : 's'}. Pick one from the list.`, 'info', 4000);
  }
}

function loadIRealSong(song) {
  const notes = [...song.warnings];
  const { mapStyle } = window.SimpleTracksIReal;
  let style;
  if (state.customStyle && state.style === state.customStyle && sameMeter(state.style.timeSig, song.timeSig)) {
    style = state.style; // keep the imported style the user chose
  } else {
    style = mapStyle(song.iStyle, song.timeSig);
    state.mixer = { globalEffects: true, channels: {} };
  }
  const maxS = getMeterInfo(song.timeSig).maxSlots;
  if (song.bars.some((b) => b.chords.length > maxS)) {
    notes.push(`some bars have more than ${maxS} chords; the extra ones are not played`);
  }

  state.title = song.title;
  state.keyPc = song.keyPc;
  state.keyMode = song.keyMode;
  state.transpose = 0;
  state.style = style;
  state.chartMeter = song.timeSig.slice();
  state.bpm = song.bpm || style.defaultBpm || state.bpm;
  state.loopStart = null;
  state.loopEnd = null;
  state.loopPickMode = false;
  state.loopPickAnchor = null;
  state.sourceRootOverride = style.isBuiltIn ? null : state.sourceRootOverride;
  state.bars = song.bars.map((b) => JSON.parse(JSON.stringify(b)));
  state.editingBarIndex = null;
  state.playheadBar = 0;
  state.playheadSlot = 0;
  renderStyleSelectOptions();
  updateHeaderAndMeta();
  renderChartGrid();
  renderMixer();
  updateStandChordBanner();
  syncLivePlayback();
  if (notes.length) {
    showToast(`Loaded "${song.title}" with ${style.name}. Not imported exactly: ${notes.join('; ')}.`, 'error', 12000);
  } else {
    showToast(`Loaded "${song.title}" with ${style.name}.`, 'info', 4000);
  }
}

function wireSongsDialog() {
  loadLibrary();
  dom.songsBtn.addEventListener('click', () => {
    closeAllPopovers();
    renderSongsDialog();
    dom.songsModal.hidden = false;
  });
  dom.songsCloseBtn.addEventListener('click', () => { dom.songsModal.hidden = true; });
  dom.songsModal.addEventListener('click', (e) => {
    if (e.target === dom.songsModal) dom.songsModal.hidden = true;
  });
  dom.songsListSelect.addEventListener('change', () => { dom.songsSearch.value = ''; renderSongsList(); });
  dom.songsSearch.addEventListener('input', renderSongsList);
  dom.songsRemoveBtn.addEventListener('click', () => {
    const i = Number(dom.songsListSelect.value) || 0;
    if (!libraryParsed[i]) return;
    const name = libraryParsed[i].name;
    library.splice(i, 1);
    libraryParsed.splice(i, 1);
    saveLibrary();
    dom.songsListSelect.value = '0';
    renderSongsDialog();
    showToast(`Removed the song list "${name}".`, 'info', 3500);
  });
  dom.irealImportBtn.addEventListener('click', () => importIRealText(dom.irealPasteBox.value));
  dom.irealFileBtn.addEventListener('click', () => dom.irealFileInput.click());
  dom.irealFileInput.addEventListener('change', async () => {
    const file = dom.irealFileInput.files?.[0];
    dom.irealFileInput.value = '';
    if (file) importIRealText(await file.text(), file.name);
  });
}

/* =========================================================================
 * Bootstrap
 * ========================================================================= */

async function initApp() {
  initTheme();
  populateStaticSelects();
  wireEvents();

  // Restore the last session; otherwise start on the ii-V-I sample
  let restored = false;
  try {
    const saved = localStorage.getItem(SESSION_STORAGE_KEY);
    if (saved) {
      applyChartData(JSON.parse(saved));
      restored = true;
    }
  } catch (_e) {
    restored = false;
  }
  if (!restored) loadSampleChart('jazz-ii-v-i-c');
  window.addEventListener('pagehide', saveSessionNow);

  // Short red warnings from the audio engine (e.g. a preset the SoundFont lacks)
  engine.onWarning = (msg) => showToast(msg, 'error', 8000);

  // Restore any cached SoundFont from IndexedDB
  const sfStatus = await engine.init();
  updateSoundFontUI();
  if (sfStatus.vendorNotice) showToast(sfStatus.vendorNotice, 'error', 8000);

  // Register offline-first Service Worker when served over HTTP/HTTPS
  if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

initApp();

})();
