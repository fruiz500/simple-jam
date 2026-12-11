/* Simple Tracks — soundfont.js: plays .sf2 / .sf3 SoundFonts with plain Web Audio nodes.
 * Copyright (C) 2026 Francisco Ruiz. GNU GPL v3 or later.
 *
 * Adapted from Simple Synth's soundfont.js: the RIFF reader, the preset -> instrument ->
 * sample-zone resolution and the envelope/filter handling are the same. Samples are
 * played with AudioBufferSourceNodes (no AudioWorklet), so SoundFonts also work when
 * index.html is opened straight from a file.
 *
 * Added for backing tracks: General MIDI preset lookup per channel (drum kits from
 * bank 128), loading only the samples the song uses, attack ramp, and release at note-off.
 */
"use strict";
(() => {

// ---------- RIFF / SF2 Direct Slice Reader (from Simple Synth) ----------
const fourCC = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
const readStr = (u8, o, len) => {
  let s = '';
  for (let i = 0; i < len; i++) {
    const c = u8[o + i];
    if (!c) break;
    s += String.fromCharCode(c);
  }
  return s.trim();
};

async function scanRIFF(file, fileName) {
  if (file.size < 12) throw new Error('File is too small to be a SoundFont.');
  const headBuf = await file.slice(0, 12).arrayBuffer();
  const hdv = new DataView(headBuf);
  if (fourCC(hdv, 0) !== 'RIFF' || fourCC(hdv, 8) !== 'sfbk') {
    throw new Error('Not a valid SoundFont (.sf2 / .sf3) RIFF sfbk file.');
  }

  let pos = 12;
  let sdtaOffset = 0, sdtaSize = 0;
  let sm24Offset = 0, sm24Size = 0;
  let pdtaOffset = 0, pdtaSize = 0;
  let bankName = String(fileName || 'SoundFont').replace(/\.[^.]*$/, '');

  // Walk top-level LIST chunks (reads only 12 bytes per chunk — instant even on 500 MB files)
  while (pos + 8 <= file.size) {
    const chBuf = await file.slice(pos, Math.min(file.size, pos + 12)).arrayBuffer();
    const cdv = new DataView(chBuf);
    const id = fourCC(cdv, 0);
    const size = cdv.getUint32(4, true);
    const listType = chBuf.byteLength >= 12 ? fourCC(cdv, 8) : '';

    if (id === 'LIST') {
      if (listType === 'INFO' && size <= 65536) {
        const infoBuf = await file.slice(pos + 12, pos + 8 + size).arrayBuffer();
        const idv = new DataView(infoBuf), iu8 = new Uint8Array(infoBuf);
        let p = 0;
        while (p + 8 <= infoBuf.byteLength) {
          const subId = fourCC(idv, p), subSz = idv.getUint32(p + 4, true);
          if (subId === 'INAM' && p + 8 + subSz <= infoBuf.byteLength) {
            const nm = readStr(iu8, p + 8, subSz);
            if (nm) bankName = nm;
          }
          p += 8 + subSz + (subSz & 1);
        }
      } else if (listType === 'sdta') {
        // Scan subchunks inside sdta (smpl and optional sm24)
        let sp = pos + 12;
        const sdtaEnd = Math.min(file.size, pos + 8 + size);
        while (sp + 8 <= sdtaEnd) {
          const sBuf = await file.slice(sp, sp + 8).arrayBuffer();
          const sdv = new DataView(sBuf);
          const sid = fourCC(sdv, 0), ssz = sdv.getUint32(4, true);
          if (sid === 'smpl') { sdtaOffset = sp + 8; sdtaSize = ssz; }
          else if (sid === 'sm24') { sm24Offset = sp + 8; sm24Size = ssz; }
          sp += 8 + ssz + (ssz & 1);
        }
      } else if (listType === 'pdta') {
        pdtaOffset = pos + 12;
        pdtaSize = size - 4;
      }
    }
    pos += 8 + size + (size & 1);
  }

  if (!pdtaOffset || !sdtaOffset) {
    throw new Error('SoundFont is missing sample (sdta) or preset (pdta) tables.');
  }

  // Read ONLY the pdta chunk into memory (typically 50 KB – 2 MB even for a 500 MB SF2)
  const pdtaBuf = await file.slice(pdtaOffset, pdtaOffset + pdtaSize).arrayBuffer();
  const pdv = new DataView(pdtaBuf), pu8 = new Uint8Array(pdtaBuf);
  const subChunks = {};
  let p = 0;
  while (p + 8 <= pdtaBuf.byteLength) {
    const id = fourCC(pdv, p), sz = pdv.getUint32(p + 4, true);
    subChunks[id] = { off: p + 8, size: sz };
    p += 8 + sz + (sz & 1);
  }

  const reqChunk = id => {
    if (!subChunks[id]) throw new Error('Damaged SoundFont: missing ' + id + ' table.');
    return subChunks[id];
  };

  // 1) phdr (38 bytes per record, last is EOP)
  const phdrC = reqChunk('phdr');
  const nPhdr = Math.floor(phdrC.size / 38);
  const phdrs = [];
  for (let i = 0; i < nPhdr; i++) {
    const o = phdrC.off + i * 38;
    phdrs.push({
      name: readStr(pu8, o, 20),
      preset: pdv.getUint16(o + 20, true),
      bank: pdv.getUint16(o + 22, true),
      bagNdx: pdv.getUint16(o + 24, true)
    });
  }

  // 2) pbag (4 bytes per record)
  const pbagC = reqChunk('pbag');
  const nPbag = Math.floor(pbagC.size / 4);
  const pbags = [];
  for (let i = 0; i < nPbag; i++) {
    const o = pbagC.off + i * 4;
    pbags.push({ genNdx: pdv.getUint16(o, true), modNdx: pdv.getUint16(o + 2, true) });
  }

  // 3) pgen (4 bytes per record)
  const pgenC = reqChunk('pgen');
  const nPgen = Math.floor(pgenC.size / 4);
  const pgens = [];
  for (let i = 0; i < nPgen; i++) {
    const o = pgenC.off + i * 4;
    pgens.push({
      oper: pdv.getUint16(o, true),
      u16: pdv.getUint16(o + 2, true),
      i16: pdv.getInt16(o + 2, true),
      lo: pu8[o + 2],
      hi: pu8[o + 3]
    });
  }

  // 4) inst (22 bytes per record, last is EOI)
  const instC = reqChunk('inst');
  const nInst = Math.floor(instC.size / 22);
  const insts = [];
  for (let i = 0; i < nInst; i++) {
    const o = instC.off + i * 22;
    insts.push({ name: readStr(pu8, o, 20), bagNdx: pdv.getUint16(o + 20, true) });
  }

  // 5) ibag (4 bytes per record)
  const ibagC = reqChunk('ibag');
  const nIbag = Math.floor(ibagC.size / 4);
  const ibags = [];
  for (let i = 0; i < nIbag; i++) {
    const o = ibagC.off + i * 4;
    ibags.push({ genNdx: pdv.getUint16(o, true), modNdx: pdv.getUint16(o + 2, true) });
  }

  // 6) igen (4 bytes per record)
  const igenC = reqChunk('igen');
  const nIgen = Math.floor(igenC.size / 4);
  const igens = [];
  for (let i = 0; i < nIgen; i++) {
    const o = igenC.off + i * 4;
    igens.push({
      oper: pdv.getUint16(o, true),
      u16: pdv.getUint16(o + 2, true),
      i16: pdv.getInt16(o + 2, true),
      lo: pu8[o + 2],
      hi: pu8[o + 3]
    });
  }

  // 7) shdr (46 bytes per record, last is EOS)
  const shdrC = reqChunk('shdr');
  const nShdr = Math.floor(shdrC.size / 46);
  const samples = [];
  for (let i = 0; i < nShdr; i++) {
    const o = shdrC.off + i * 46;
    samples.push({
      name: readStr(pu8, o, 20),
      start: pdv.getUint32(o + 20, true),
      end: pdv.getUint32(o + 24, true),
      startLoop: pdv.getUint32(o + 28, true),
      endLoop: pdv.getUint32(o + 32, true),
      sampleRate: pdv.getUint32(o + 36, true),
      originalPitch: pu8[o + 40],
      pitchCorrection: pdv.getInt8(o + 41),
      sampleLink: pdv.getUint16(o + 42, true),
      sampleType: pdv.getUint16(o + 44, true)
    });
  }

  // Build sorted preset index (excluding terminal EOP record)
  const presets = [];
  for (let i = 0; i < phdrs.length - 1; i++) {
    presets.push({
      index: i,
      bank: phdrs[i].bank,
      preset: phdrs[i].preset,
      name: phdrs[i].name || ('Preset ' + phdrs[i].preset)
    });
  }
  presets.sort((a, b) => (a.bank - b.bank) || (a.preset - b.preset));

  return {
    name: bankName,
    presets,
    phdrs, pbags, pgens, insts, ibags, igens, samples,
    sdtaOffset, sdtaSize, sm24Offset, sm24Size
  };
}

// ---------- Resolve SF2 Preset -> Instrument -> Sample Zones ----------
const GEN_KEY_RANGE = 43;
const GEN_VEL_RANGE = 44;
const GEN_INSTRUMENT = 41;
const GEN_SAMPLE_ID = 53;
const GEN_SAMPLE_MODES = 54;
const GEN_OVERRIDING_ROOT = 58;
const GEN_COARSE_TUNE = 51;
const GEN_FINE_TUNE = 52;
const GEN_ATTENUATION = 48;
const GEN_PAN = 17;
const GEN_START_ADDR_OFS = 0;
const GEN_END_ADDR_OFS = 1;
const GEN_STARTLOOP_OFS = 2;
const GEN_ENDLOOP_OFS = 3;
const GEN_START_ADDR_COARSE = 4;
const GEN_END_ADDR_COARSE = 12;
const GEN_STARTLOOP_COARSE = 45;
const GEN_ENDLOOP_COARSE = 50;
const GEN_VOL_ATTACK = 34;
const GEN_VOL_HOLD = 35;
const GEN_VOL_DECAY = 36;
const GEN_VOL_SUSTAIN = 37;
const GEN_VOL_RELEASE = 38;

// 8 filter Fc, 9 filter Q, 11 mod env to Fc, 25-30 mod env, 31-32 key to mod env, 33-38 vol env, 39-40 key to vol env
const ENV_GENS = new Set([8, 9, 11, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40]);
const timecentsToSec = tc => Math.max(0.004, Math.min(8, Math.pow(2, tc / 1200)));

function parseZoneGens(gens, start, end, isPreset) {
  const out = {
    keyLo: 0, keyHi: 127, velLo: 0, velHi: 127,
    targetId: -1,
    sampleModes: 0, rootKey: -1,
    coarseTune: 0, fineTune: 0,
    attenuation: 0, pan: 0,
    startOfs: 0, endOfs: 0, startLoopOfs: 0, endLoopOfs: 0,
    volA: null, volH: null, volD: null, volS: null, volR: null,
    has: new Set()   // which fields this zone actually sets (a local zone overrides the global zone only for these)
  };
  const FIELD = {
    [GEN_SAMPLE_MODES]: 'sampleModes', [GEN_COARSE_TUNE]: 'coarseTune', [GEN_FINE_TUNE]: 'fineTune',
    [GEN_ATTENUATION]: 'attenuation', [GEN_PAN]: 'pan',
    [GEN_START_ADDR_OFS]: 'startOfs', [GEN_START_ADDR_COARSE]: 'startOfs',
    [GEN_END_ADDR_OFS]: 'endOfs', [GEN_END_ADDR_COARSE]: 'endOfs',
    [GEN_STARTLOOP_OFS]: 'startLoopOfs', [GEN_STARTLOOP_COARSE]: 'startLoopOfs',
    [GEN_ENDLOOP_OFS]: 'endLoopOfs', [GEN_ENDLOOP_COARSE]: 'endLoopOfs'
  };
  out.gx = {};   // envelope / filter generators by number (resolved with the same local-over-global, preset-adds rule)
  for (let i = start; i < end; i++) {
    const g = gens[i];
    if (FIELD[g.oper]) out.has.add(FIELD[g.oper]);
    if (ENV_GENS.has(g.oper)) out.gx[g.oper] = g.i16;
    switch (g.oper) {
      case GEN_KEY_RANGE: out.keyLo = g.lo; out.keyHi = g.hi; break;
      case GEN_VEL_RANGE: out.velLo = g.lo; out.velHi = g.hi; break;
      case GEN_INSTRUMENT: if (isPreset) out.targetId = g.u16; break;
      case GEN_SAMPLE_ID: if (!isPreset) out.targetId = g.u16; break;
      case GEN_SAMPLE_MODES: out.sampleModes = g.u16 & 3; break;
      case GEN_OVERRIDING_ROOT: if (g.i16 >= 0 && g.i16 <= 127) out.rootKey = g.i16; break;
      case GEN_COARSE_TUNE: out.coarseTune += g.i16; break;
      case GEN_FINE_TUNE: out.fineTune += g.i16; break;
      case GEN_ATTENUATION: out.attenuation += g.i16; break;
      case GEN_PAN: out.pan += g.i16; break;
      case GEN_START_ADDR_OFS: out.startOfs += g.i16; break;
      case GEN_END_ADDR_OFS: out.endOfs += g.i16; break;
      case GEN_STARTLOOP_OFS: out.startLoopOfs += g.i16; break;
      case GEN_ENDLOOP_OFS: out.endLoopOfs += g.i16; break;
      case GEN_START_ADDR_COARSE: out.startOfs += g.i16 * 32768; break;
      case GEN_END_ADDR_COARSE: out.endOfs += g.i16 * 32768; break;
      case GEN_STARTLOOP_COARSE: out.startLoopOfs += g.i16 * 32768; break;
      case GEN_ENDLOOP_COARSE: out.endLoopOfs += g.i16 * 32768; break;
      case GEN_VOL_ATTACK: out.volA = g.i16; break;
      case GEN_VOL_HOLD: out.volH = g.i16; break;
      case GEN_VOL_DECAY: out.volD = g.i16; break;
      case GEN_VOL_SUSTAIN: out.volS = g.i16; break;
      case GEN_VOL_RELEASE: out.volR = g.i16; break;
    }
  }
  return out;
}

function resolvePresetZones(bank, phdrIndex) {
  const { phdrs, pbags, pgens, insts, ibags, igens, samples } = bank;
  const pStart = phdrs[phdrIndex].bagNdx;
  const pEnd = phdrs[phdrIndex + 1].bagNdx;
  let pGlobal = null;
  const pZones = [];

  for (let b = pStart; b < pEnd; b++) {
    const g0 = pbags[b].genNdx, g1 = pbags[b + 1].genNdx;
    const z = parseZoneGens(pgens, g0, g1, true);
    if (z.targetId < 0) {
      if (b === pStart) pGlobal = z;
    } else {
      pZones.push(z);
    }
  }

  const resolved = [];
  for (const pz of pZones) {
    const instIdx = pz.targetId;
    if (instIdx < 0 || instIdx >= insts.length - 1) continue;
    const iStart = insts[instIdx].bagNdx;
    const iEnd = insts[instIdx + 1].bagNdx;
    let iGlobal = null;
    const iZones = [];

    for (let b = iStart; b < iEnd; b++) {
      const g0 = ibags[b].genNdx, g1 = ibags[b + 1].genNdx;
      const z = parseZoneGens(igens, g0, g1, false);
      if (z.targetId < 0) {
        if (b === iStart) iGlobal = z;
      } else {
        iZones.push(z);
      }
    }

    for (const iz of iZones) {
      const shdrIdx = iz.targetId;
      if (shdrIdx < 0 || shdrIdx >= samples.length - 1) continue;
      const shdr = samples[shdrIdx];

      // Intersect key & velocity ranges
      const pKeyLo = pGlobal ? Math.max(pGlobal.keyLo, pz.keyLo) : pz.keyLo;
      const pKeyHi = pGlobal ? Math.min(pGlobal.keyHi, pz.keyHi) : pz.keyHi;
      const iKeyLo = iGlobal ? Math.max(iGlobal.keyLo, iz.keyLo) : iz.keyLo;
      const iKeyHi = iGlobal ? Math.min(iGlobal.keyHi, iz.keyHi) : iz.keyHi;
      const keyLo = Math.max(pKeyLo, iKeyLo), keyHi = Math.min(pKeyHi, iKeyHi);

      const pVelLo = pGlobal ? Math.max(pGlobal.velLo, pz.velLo) : pz.velLo;
      const pVelHi = pGlobal ? Math.min(pGlobal.velHi, pz.velHi) : pz.velHi;
      const iVelLo = iGlobal ? Math.max(iGlobal.velLo, iz.velLo) : iz.velLo;
      const iVelHi = iGlobal ? Math.min(iGlobal.velHi, iz.velHi) : iz.velHi;
      const velLo = Math.max(pVelLo, iVelLo), velHi = Math.min(pVelHi, iVelHi);

      if (keyLo > keyHi || velLo > velHi) continue;

      // SF2 rule: a local zone's generator replaces the global zone's; preset-level values then add to instrument-level ones
      const instGen = (field, def = 0) =>
        iz.has.has(field) ? iz[field] : (iGlobal && iGlobal.has.has(field) ? iGlobal[field] : def);
      const presetGen = field =>
        pz.has.has(field) ? pz[field] : (pGlobal && pGlobal.has.has(field) ? pGlobal[field] : 0);
      const addGen = (field, def = 0) => instGen(field, def) + presetGen(field);

      const rootKey = iz.rootKey >= 0 ? iz.rootKey : (iGlobal && iGlobal.rootKey >= 0 ? iGlobal.rootKey : (shdr.originalPitch <= 127 ? shdr.originalPitch : 60));
      const coarseTune = addGen('coarseTune', 0);
      const fineTune = addGen('fineTune', 0) + (shdr.pitchCorrection || 0);
      const attenuationCb = Math.max(0, addGen('attenuation', 0));
      const panTenths = Math.max(-500, Math.min(500, addGen('pan', 0)));
      const sampleModes = instGen('sampleModes', 0);
      const isOgg = (shdr.sampleType & 0x10) !== 0;

      // SF3 (Ogg): start/end are byte offsets of the compressed block, while loop points
      // are sample positions counted from the start of the decoded sample.
      const start = Math.max(0, shdr.start + (isOgg ? 0 : instGen('startOfs')));
      const end = Math.max(start + 2, shdr.end + (isOgg ? 0 : instGen('endOfs')));
      const loopBase = isOgg ? 0 : start;
      const startLoop = Math.max(loopBase, shdr.startLoop + instGen('startLoopOfs'));
      const endLoop = Math.max(startLoop + 2, shdr.endLoop + instGen('endLoopOfs'));

      const volA = iz.volA !== null ? iz.volA : (iGlobal ? iGlobal.volA : null);
      const volR = iz.volR !== null ? iz.volR : (iGlobal ? iGlobal.volR : null);
      // The font's own envelopes and filter: an electric piano, for instance, fades and darkens as it rings.
      // Without them a short looped sample holds at full brightness and sounds buzzy after a second or so.
      const gxI = (n, def) => (n in iz.gx) ? iz.gx[n] : (iGlobal && n in iGlobal.gx ? iGlobal.gx[n] : def);
      const gxP = n => (n in pz.gx) ? pz.gx[n] : (pGlobal && n in pGlobal.gx ? pGlobal.gx[n] : 0);
      const gx = (n, def) => gxI(n, def) + gxP(n);
      const env = {
        volHold: gx(35, -12000), volDecay: gx(36, -12000), volSus: gx(37, 0), keyVolHold: gx(39, 0), keyVolDecay: gx(40, 0),
        modAtk: gx(26, -12000), modHold: gx(27, -12000), modDecay: gx(28, -12000), modSus: gx(29, 0), keyModHold: gx(31, 0), keyModDecay: gx(32, 0),
        fc: gx(8, 13500), q: gx(9, 0), modToFc: gx(11, 0)
      };
      resolved.push({
        shdrIdx, shdr,
        keyLo, keyHi, velLo, velHi,
        rootKey, coarseTune, fineTune,
        gain: Math.pow(10, -attenuationCb / 200),
        pan: panTenths / 500,
        sampleModes,
        start, end, startLoop, endLoop,
        volA: volA !== null ? timecentsToSec(volA) : null,
        volR: volR !== null ? timecentsToSec(volR) : null,
        env
      });
    }
  }
  return resolved;
}


// ---------- Player ----------
const DRUM_BANK = 128;
// Overall SoundFont level, matched to the built-in synth (same song: RMS 0.11 for both)
const SF_LEVEL = 1.9;

class SoundFontPlayer {
  constructor(blob, bank) {
    this.blob = blob;
    this.bank = bank;
    this.name = bank.name;
    this.presetZones = new Map();   // 'm:<program>' or 'd:<kit>' -> resolved zones
    this.buffers = new Map();       // sample (shdr) index -> AudioBuffer
    this.pending = new Map();       // key -> Promise (loading in progress)
    this.substitutes = new Map();   // key -> text describing a missing preset
  }

  static async open(blob, fileName) {
    const bank = await scanRIFF(blob, fileName);
    const melodic = bank.presets.filter(p => p.bank !== DRUM_BANK).length;
    if (!melodic) throw new Error('This SoundFont has no instrument presets.');
    return new SoundFontPlayer(blob, bank);
  }

  /* Find a preset the General MIDI way. Returns { index, note } where note describes a
   * substitution (shown to the user), or index -1 if nothing usable exists. */
  _findPreset(program, isDrum) {
    const list = this.bank.presets;
    const find = (b, p) => list.find(x => x.bank === b && x.preset === p);
    if (isDrum) {
      let hit = find(DRUM_BANK, program);
      if (hit) return { index: hit.index, note: '' };
      hit = find(DRUM_BANK, 0) || list.find(x => x.bank === DRUM_BANK);
      if (hit) return { index: hit.index, note: program ? `drum kit ${program} not in SoundFont, using "${hit.name}"` : '' };
      return { index: -1, note: 'SoundFont has no drum kit (bank 128)' };
    }
    let hit = find(0, program) || list.find(x => x.bank !== DRUM_BANK && x.preset === program);
    if (hit) return { index: hit.index, note: '' };
    hit = find(0, 0) || list.find(x => x.bank !== DRUM_BANK);
    return { index: hit.index, note: `program ${program + 1} not in SoundFont, using "${hit.name}"` };
  }

  static key(program, isDrum) {
    return (isDrum ? 'd:' : 'm:') + (program | 0);
  }

  /** Zones ready to play, or null if this program has not been loaded yet. */
  zonesFor(program, isDrum) {
    return this.presetZones.get(SoundFontPlayer.key(program, isDrum)) || null;
  }

  /** Load the samples for a program. decodeCtx is any (Offline)AudioContext, used for .sf3. */
  prepare(decodeCtx, program, isDrum) {
    const key = SoundFontPlayer.key(program, isDrum);
    if (this.presetZones.has(key)) return Promise.resolve(this.substitutes.get(key) || '');
    if (this.pending.has(key)) return this.pending.get(key);
    const job = (async () => {
      const found = this._findPreset(program | 0, isDrum);
      if (found.index < 0) {
        this.presetZones.set(key, []);
        this.substitutes.set(key, found.note);
        return found.note;
      }
      const zones = resolvePresetZones(this.bank, found.index);
      for (const z of zones) {
        if (!this.buffers.has(z.shdrIdx)) {
          const buf = await this._loadSample(decodeCtx, z.shdr);
          if (buf) this.buffers.set(z.shdrIdx, buf);
        }
      }
      this.presetZones.set(key, zones.filter(z => this.buffers.has(z.shdrIdx)));
      this.substitutes.set(key, found.note);
      return found.note;
    })();
    this.pending.set(key, job);
    job.finally(() => this.pending.delete(key));
    return job;
  }

  async _loadSample(decodeCtx, shdr) {
    const b = this.bank;
    const isOgg = (shdr.sampleType & 0x10) !== 0;   // SF3 Ogg Vorbis
    const sr = Math.max(4000, Math.min(192000, shdr.sampleRate || 44100));
    try {
      if (isOgg) {
        const byteStart = b.sdtaOffset + shdr.start, byteEnd = b.sdtaOffset + shdr.end;
        if (!(byteEnd > byteStart && byteEnd <= this.blob.size)) return null;
        const data = await this.blob.slice(byteStart, byteEnd).arrayBuffer();
        return await decodeCtx.decodeAudioData(data);
      }
      const byteStart = b.sdtaOffset + shdr.start * 2, byteEnd = b.sdtaOffset + shdr.end * 2;
      const count = Math.floor((byteEnd - byteStart) / 2);
      if (count <= 0 || byteEnd > this.blob.size) return null;
      const i16 = new Int16Array(await this.blob.slice(byteStart, byteStart + count * 2).arrayBuffer());
      const buf = new AudioBuffer({ length: i16.length, numberOfChannels: 1, sampleRate: sr });
      const ch0 = buf.getChannelData(0);
      for (let i = 0; i < i16.length; i++) ch0[i] = i16[i] / 32768;
      return buf;
    } catch (_e) {
      return null;
    }
  }

  /* Play one note through dest. Returns { nodes, gain, end } for voice tracking, or null.
   * Drums play their sample out (GM drums ignore note-off); other notes release at t0 + dur. */
  play(ctx, dest, zones, note, vel127, t0, dur, isDrum) {
    const vel = Math.max(1, Math.min(127, Math.round(vel127)));
    const voice = ctx.createGain();
    // SF2 default velocity curve is roughly 40*log10(vel/127) dB
    voice.gain.value = Math.pow(vel / 127, 2);
    voice.connect(dest);
    const nodes = [];
    let end = t0 + Math.max(0.05, dur);

    for (const z of zones) {
      if (note < z.keyLo || note > z.keyHi || vel < z.velLo || vel > z.velHi) continue;
      const buf = this.buffers.get(z.shdrIdx);
      if (!buf) continue;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      const isOgg = (z.shdr.sampleType & 0x10) !== 0;
      const sr = isOgg ? Math.max(4000, z.shdr.sampleRate || buf.sampleRate) : buf.sampleRate;
      const origin = isOgg ? 0 : z.shdr.start;
      const offsetSec = (!isOgg && z.start > z.shdr.start) ? (z.start - z.shdr.start) / sr : 0;
      const looped = z.sampleModes === 1 || z.sampleModes === 3;
      if (looped) {
        const ls = Math.max(0, (z.startLoop - origin) / sr);
        const le = Math.max(ls + 0.005, (z.endLoop - origin) / sr);
        if (le <= buf.duration) {
          src.loop = true;
          src.loopStart = ls;
          src.loopEnd = le;
        }
      }
      const rate = Math.pow(2, ((note - z.rootKey + z.coarseTune) * 100 + z.fineTune) / 1200);
      src.playbackRate.setValueAtTime(rate, t0);

      const zoneGain = ctx.createGain();
      const g0 = z.gain * SF_LEVEL;
      const e = z.env, tc = t => Math.min(100, Math.pow(2, t / 1200));
      const kd = 60 - note;
      const attack = z.volA !== null && z.volA > 0.006 ? Math.min(z.volA, 2) : 0;
      if (attack) {
        zoneGain.gain.setValueAtTime(0, t0);
        zoneGain.gain.linearRampToValueAtTime(g0, t0 + attack);
      } else {
        zoneGain.gain.setValueAtTime(g0, t0);
      }
      const volSusG = Math.pow(10, -Math.max(0, Math.min(1440, e.volSus)) / 200);
      if (volSusG < 0.98) {
        zoneGain.gain.setTargetAtTime(g0 * volSusG, t0 + attack + tc(e.volHold + e.keyVolHold * kd), tc(e.volDecay + e.keyVolDecay * kd) / 11.5);
      }

      let lp = null;
      if (e.fc < 13500 || e.modToFc) {
        lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.value = Math.max(0.0001, Math.pow(10, Math.max(0, e.q) / 200) * 0.707);
        const hz = c => Math.max(20, Math.min(20000, 8.176 * Math.pow(2, c / 1200)));
        const base = e.fc - 2400 * (1 - vel / 127);
        const susFrac = 1 - Math.max(0, Math.min(1000, e.modSus)) / 1000;
        const tA = tc(e.modAtk), tH = tc(e.modHold + e.keyModHold * kd), tD = tc(e.modDecay + e.keyModDecay * kd);
        lp.frequency.setValueAtTime(hz(base), t0);
        lp.frequency.linearRampToValueAtTime(hz(base + e.modToFc), t0 + tA);
        lp.frequency.setValueAtTime(hz(base + e.modToFc), t0 + tA + tH);
        lp.frequency.setTargetAtTime(hz(base + e.modToFc * susFrac), t0 + tA + tH, tD / 5);
        src.connect(lp);
        lp.connect(zoneGain);
      } else {
        src.connect(zoneGain);
      }

      if (Math.abs(z.pan) > 0.001 && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, z.pan));
        zoneGain.connect(p);
        p.connect(voice);
      } else {
        zoneGain.connect(voice);
      }

      // Note end: drums ring out (one-shot); melodic notes release at note-off
      const release = Math.max(0.02, Math.min(4, z.volR !== null ? z.volR : 0.02));
      let off;
      if (isDrum && !looped) {
        off = t0 + Math.min(6, (buf.duration - offsetSec) / rate);
      } else {
        off = t0 + Math.max(0.03, dur);
        zoneGain.gain.cancelScheduledValues(off);
        zoneGain.gain.setTargetAtTime(0, off, release / 6);
        off += release + 0.05;
      }
      src.start(t0, offsetSec);
      src.stop(off);
      nodes.push(src);
      end = Math.max(end, off);
    }

    if (!nodes.length) {
      voice.disconnect();
      return null;
    }
    return { nodes, gain: voice, end };
  }
}

window.SimpleTracksSoundFont = { SoundFontPlayer };
})();
