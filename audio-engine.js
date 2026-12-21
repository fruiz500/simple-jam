/*
 * Simple Jam — audio-engine.js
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
 *
 * SoundFont playback goes through soundfont.js (plain Web Audio, no libraries).
 */

(function () {
'use strict';


const { compileSongEvents, clamp } = window.StyleEngine;
const { SoundFontPlayer } = window.SimpleTracksSoundFont;

const DB_NAME = 'simple-tracks-db';
const DB_VERSION = 1;
const STORE_NAME = 'soundfonts';
const ACTIVE_SLOT_ID = 'active';

function openSoundFontDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
  });
}

async function idbGetActiveSoundFont() {
  const db = await openSoundFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(ACTIVE_SLOT_ID);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error || new Error('Failed to read cached SoundFont.'));
    tx.oncomplete = () => db.close();
  });
}

async function idbPutActiveSoundFont(record) {
  const db = await openSoundFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);
    req.onerror = () => reject(req.error || new Error('Failed to save SoundFont.'));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onabort = () => {
      const err = tx.error || req.error || new Error('Transaction aborted.');
      db.close();
      reject(err);
    };
  });
}

async function idbDeleteActiveSoundFont() {
  const db = await openSoundFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.delete(ACTIVE_SLOT_ID);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to clear cached SoundFont.'));
    };
  });
}

function isQuotaError(err) {
  if (!err) return false;
  const name = String(err.name || '');
  const msg = String(err.message || '');
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014 ||
    /quota|storage|disk space/i.test(msg)
  );
}

function validateSf2Buffer(buffer, _filename) {
  if (!buffer || buffer.byteLength < 12) {
    throw new Error('Invalid SoundFont file (file is too small).');
  }
  const bytes = new Uint8Array(buffer, 0, 12);
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const form = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || form !== 'sfbk') {
    throw new Error('Not a valid .sf2 / .sf3 SoundFont (missing RIFF/sfbk header).');
  }
}

function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

/* =========================================================================
 * Pure-JS 16-bit Stereo PCM WAV Encoder (Fallback / Built-in Synth WAV)
 * ========================================================================= */

function encodeAudioBufferToWav(audioBuffer) {
  const numChannels = Math.min(2, audioBuffer.numberOfChannels || 2);
  const sampleRate = audioBuffer.sampleRate || 44100;
  const length = audioBuffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true);  // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const left = audioBuffer.getChannelData(0);
  const right = numChannels > 1 ? audioBuffer.getChannelData(1) : left;

  let offset = 44;
  for (let i = 0; i < length; i++) {
    const sL = Math.max(-1, Math.min(1, left[i]));
    view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const sR = Math.max(-1, Math.min(1, right[i]));
      view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7fff, true);
      offset += 2;
    }
  }

  return new Uint8Array(buffer);
}

/* =========================================================================
 * Built-In Zero-Dependency Web Audio Fallback Synth (Live + Offline)
 * ========================================================================= */

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createNoiseBuffer(ctx, durationSec = 1.2) {
  const len = Math.floor(ctx.sampleRate * durationSec);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Deterministic PRNG for clean offline & live consistency
  let seed = 0x12345678;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buf;
}

function createProceduralReverbIR(ctx, seconds = 1.45, decay = 2.6) {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const ir = ctx.createBuffer(2, length, rate);
  let seed = 0x9e3779b9;
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      const env = Math.pow(1 - i / length, decay);
      // Gentle pre-delay & soft early damping
      const ramp = i < rate * 0.015 ? (i / (rate * 0.015)) : 1;
      data[i] = white * env * ramp * 0.45;
    }
  }
  return ir;
}

class BuiltInSynth {
  constructor(ctx) {
    this.ctx = ctx;
    this.noiseBuffer = createNoiseBuffer(ctx, 1.2);
    this.activeVoices = new Set();
    this.sf = null; // SoundFontPlayer, when a SoundFont is loaded

    // Master output chain with soft limiter
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.85;

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -10;
    this.compressor.knee.value = 14;
    this.compressor.ratio.value = 4;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.14;

    this.masterGain.connect(this.compressor);
    this.compressor.connect(ctx.destination);

    // Algorithmic stereo reverb bus
    this.reverbConvolver = ctx.createConvolver();
    this.reverbConvolver.buffer = createProceduralReverbIR(ctx, 1.35, 2.7);
    this.reverbFilter = ctx.createBiquadFilter();
    this.reverbFilter.type = 'lowpass';
    this.reverbFilter.frequency.value = 4200;
    this.reverbReturn = ctx.createGain();
    this.reverbReturn.gain.value = 0.55;

    this.reverbConvolver.connect(this.reverbFilter);
    this.reverbFilter.connect(this.reverbReturn);
    this.reverbReturn.connect(this.masterGain);

    // 16 MIDI channel strips
    this.channels = [];
    for (let ch = 0; ch < 16; ch++) {
      const input = ctx.createGain();
      const volGain = ctx.createGain();
      volGain.gain.value = 0.78;

      const panner = typeof ctx.createStereoPanner === 'function'
        ? ctx.createStereoPanner()
        : null;

      const reverbSend = ctx.createGain();
      reverbSend.gain.value = 0.18;

      input.connect(volGain);
      if (panner) {
        volGain.connect(panner);
        panner.connect(this.masterGain);
        panner.connect(reverbSend);
      } else {
        volGain.connect(this.masterGain);
        volGain.connect(reverbSend);
      }
      reverbSend.connect(this.reverbConvolver);

      this.channels.push({
        program: ch === 1 ? 32 : (ch === 2 ? 26 : 0),
        volume: 100,
        pan: 64,
        reverb: 28,
        input,
        volGain,
        panner,
        reverbSend
      });
    }
  }

  setProgram(ch, program) {
    const strip = this.channels[ch & 0x0f];
    if (strip) strip.program = clamp(program | 0, 0, 127);
  }

  setController(ch, cc, value, time = null) {
    const strip = this.channels[ch & 0x0f];
    if (!strip) return;
    const v = clamp(value | 0, 0, 127);
    const t = time !== null ? time : this.ctx.currentTime;

    if (cc === 7) {
      strip.volume = v;
      const gain = Math.pow(v / 127, 1.5);
      strip.volGain.gain.setTargetAtTime(gain, t, 0.012);
    } else if (cc === 10) {
      strip.pan = v;
      if (strip.panner) {
        const panVal = clamp((v - 64) / 63, -1, 1);
        strip.panner.pan.setTargetAtTime(panVal, t, 0.012);
      }
    } else if (cc === 91) {
      strip.reverb = v;
      const send = (v / 127) * 0.62;
      strip.reverbSend.gain.setTargetAtTime(send, t, 0.015);
    }
  }

  applyChannelConfig(cfg, time = null) {
    const ch = cfg.channel & 0x0f;
    this.setProgram(ch, cfg.program || 0);
    this.setController(ch, 7, cfg.audible === false ? 0 : (cfg.volume ?? 100), time);
    this.setController(ch, 10, cfg.pan ?? 64, time);
    this.setController(ch, 91, cfg.reverb ?? 28, time);
  }

  /** At time t, end the chord and bass notes still sounding, except those in keep
   * ("channel:pitch", common tones of the next chord). Returns the keys still sounding. */
  cutMelodicAt(t, keep) {
    const held = new Set();
    for (const v of [...this.activeVoices]) {
      if (v.ch === 9 || !(v.end > t + 0.03)) continue;
      const key = `${v.ch}:${v.pitch}`;
      if (keep.has(key)) { held.add(key); continue; }
      try {
        if (v.gain) {
          const g = v.gain.gain;
          if (typeof g.cancelAndHoldAtTime === 'function') g.cancelAndHoldAtTime(t);
          else g.cancelScheduledValues(t);
          g.linearRampToValueAtTime(0.0001, t + 0.03);
        }
        for (const node of v.nodes) {
          try { node.stop(t + 0.04); } catch (_e) {}
        }
      } catch (_e) {}
      v.end = t;
    }
    return held;
  }

  stopAll() {
    const now = this.ctx.currentTime;
    for (const v of this.activeVoices) {
      try {
        if (v.gain) {
          v.gain.gain.cancelScheduledValues(now);
          v.gain.gain.setValueAtTime(v.gain.gain.value, now);
          v.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
        }
        for (const node of v.nodes) {
          try { node.stop(now + 0.035); } catch (_e) {}
        }
      } catch (_e) {}
    }
    this.activeVoices.clear();
  }

  scheduleNote(ch, pitch, velocity, startTime, durationSec, roleHint = null) {
    const strip = this.channels[ch & 0x0f];
    if (!strip) return;
    this._curCh = ch & 0x0f;
    this._curPitch = pitch;
    const t0 = Math.max(this.ctx.currentTime, startTime);
    const dur = Math.max(0.04, durationSec);
    const vel = clamp(velocity, 1, 127) / 127;

    if (this.sf) {
      // SoundFont: every channel plays its GM preset; a program still loading stays silent
      const isDrum = ch === 9 || roleHint === 'drums';
      const zones = this.sf.zonesFor(strip.program, isDrum);
      if (zones && zones.length) {
        const v = this.sf.play(this.ctx, strip.input, zones, pitch, velocity, t0, dur, isDrum);
        if (v) this._trackVoice(v.nodes, v.gain, v.end);
      }
      return;
    }

    if (ch === 9 || roleHint === 'drums') {
      this._triggerDrum(strip.input, pitch, vel, t0);
      return;
    }

    const prog = strip.program;
    if (roleHint === 'bass' || (prog >= 32 && prog <= 39)) {
      this._triggerBass(strip.input, pitch, vel, t0, dur, prog);
    } else if (prog >= 16 && prog <= 23) {
      this._triggerOrgan(strip.input, pitch, vel, t0, dur);
    } else if (prog >= 24 && prog <= 31) {
      this._triggerGuitar(strip.input, pitch, vel, t0, dur);
    } else if ((prog >= 40 && prog <= 55) || (prog >= 88 && prog <= 95)) {
      this._triggerPad(strip.input, pitch, vel, t0, dur);
    } else if (prog >= 56 && prog <= 79) {
      this._triggerBrass(strip.input, pitch, vel, t0, dur);
    } else {
      this._triggerElectricPiano(strip.input, pitch, vel, t0, dur, prog);
    }
  }

  _trackVoice(nodes, gain, endTime) {
    if (this.ctx instanceof OfflineAudioContext) {
      if (this.finished) this.finished.push({ gain, end: endTime }); // unplugged once it has sounded
      return;
    }
    const entry = { nodes, gain, ch: this._curCh, pitch: this._curPitch, end: endTime };
    this.activeVoices.add(entry);
    const last = nodes[0];
    if (last) {
      last.onended = () => {
        this.activeVoices.delete(entry);
      };
    } else {
      setTimeout(() => this.activeVoices.delete(entry), Math.max(50, (endTime - this.ctx.currentTime) * 1000 + 80));
    }
  }

  _triggerBass(dest, pitch, vel, t0, dur, prog) {
    const ctx = this.ctx;
    const freq = midiToFreq(pitch);
    const isSlap = prog === 36 || prog === 37;
    const isPick = prog === 34;

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t0);

    const osc2 = ctx.createOscillator();
    osc2.type = isSlap || isPick ? 'sawtooth' : 'sine';
    osc2.frequency.setValueAtTime(freq * (isSlap ? 2 : 1), t0);

    const mix2 = ctx.createGain();
    mix2.gain.value = isSlap ? 0.28 : (isPick ? 0.22 : 0.35);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = isSlap ? 3.5 : 1.2;
    filter.frequency.setValueAtTime(Math.min(3600, freq * (isSlap ? 10 : 5.5)), t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(140, freq * 2.1), t0 + Math.min(0.28, dur * 0.7));

    const env = ctx.createGain();
    const peak = 0.42 * vel;
    const rel = 0.09;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.52), t0 + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + rel);

    osc1.connect(filter);
    osc2.connect(mix2);
    mix2.connect(filter);
    filter.connect(env);
    env.connect(dest);

    const stopAt = t0 + dur + rel + 0.02;
    osc1.start(t0);
    osc2.start(t0);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    this._trackVoice([osc1, osc2], env, stopAt);
  }

  _triggerElectricPiano(dest, pitch, vel, t0, dur, prog) {
    const ctx = this.ctx;
    const freq = midiToFreq(pitch);
    const isClav = prog === 7 || prog === 6;
    const isVibe = prog === 11 || prog === 12;

    const osc1 = ctx.createOscillator();
    osc1.type = isClav ? 'sawtooth' : 'triangle';
    osc1.frequency.setValueAtTime(freq, t0);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * (isVibe ? 4 : 2), t0);

    const overtoneGain = ctx.createGain();
    const ovStart = isVibe ? 0.14 : (isClav ? 0.25 : 0.22);
    overtoneGain.gain.setValueAtTime(ovStart * vel, t0);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, t0 + Math.min(0.45, dur + 0.15));

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isClav ? 4200 : Math.min(4800, freq * 6.5), t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(450, freq * 2.2), t0 + Math.min(0.8, dur + 0.2));

    const env = ctx.createGain();
    const peak = 0.21 * vel;
    const rel = isVibe ? 0.35 : (isClav ? 0.07 : 0.16);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.006);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * (isClav ? 0.22 : 0.42)), t0 + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + rel);

    osc1.connect(filter);
    osc2.connect(overtoneGain);
    overtoneGain.connect(filter);
    filter.connect(env);
    env.connect(dest);

    const stopAt = t0 + dur + rel + 0.02;
    osc1.start(t0);
    osc2.start(t0);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    this._trackVoice([osc1, osc2], env, stopAt);
  }

  _triggerGuitar(dest, pitch, vel, t0, dur) {
    const ctx = this.ctx;
    const freq = midiToFreq(pitch);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t0);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(Math.min(5200, freq * 8), t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.8), t0 + Math.min(0.24, dur));

    const env = ctx.createGain();
    const peak = 0.17 * vel;
    const rel = 0.1;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.004);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.28), t0 + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + rel);

    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);

    const stopAt = t0 + dur + rel + 0.02;
    osc.start(t0);
    osc.stop(stopAt);
    this._trackVoice([osc], env, stopAt);
  }

  _triggerOrgan(dest, pitch, vel, t0, dur) {
    const ctx = this.ctx;
    const freq = midiToFreq(pitch);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, t0);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, t0);

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 3, t0);

    const g2 = ctx.createGain();
    g2.gain.value = 0.45;
    const g3 = ctx.createGain();
    g3.gain.value = 0.22;

    const env = ctx.createGain();
    const peak = 0.15 * vel;
    const rel = 0.055;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.01);
    env.gain.setValueAtTime(peak * 0.92, t0 + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + rel);

    osc1.connect(env);
    osc2.connect(g2);
    g2.connect(env);
    osc3.connect(g3);
    g3.connect(env);
    env.connect(dest);

    const stopAt = t0 + dur + rel + 0.02;
    osc1.start(t0);
    osc2.start(t0);
    osc3.start(t0);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    osc3.stop(stopAt);
    this._trackVoice([osc1, osc2, osc3], env, stopAt);
  }

  _triggerPad(dest, pitch, vel, t0, dur) {
    const ctx = this.ctx;
    const freq = midiToFreq(pitch);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq * 0.997, t0);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq * 1.003, t0);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, t0);

    const env = ctx.createGain();
    const peak = 0.11 * vel;
    const atk = Math.min(0.18, dur * 0.35);
    const rel = 0.28;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + atk);
    env.gain.setValueAtTime(peak * 0.85, t0 + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + rel);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(env);
    env.connect(dest);

    const stopAt = t0 + dur + rel + 0.02;
    osc1.start(t0);
    osc2.start(t0);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    this._trackVoice([osc1, osc2], env, stopAt);
  }

  _triggerBrass(dest, pitch, vel, t0, dur) {
    const ctx = this.ctx;
    const freq = midiToFreq(pitch);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t0);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.max(500, freq * 1.5), t0);
    filter.frequency.exponentialRampToValueAtTime(Math.min(3800, freq * 6), t0 + 0.045);
    filter.frequency.exponentialRampToValueAtTime(Math.max(600, freq * 2.8), t0 + dur);

    const env = ctx.createGain();
    const peak = 0.15 * vel;
    const rel = 0.08;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peak, t0 + 0.025);
    env.gain.setValueAtTime(peak * 0.85, t0 + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + rel);

    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);

    const stopAt = t0 + dur + rel + 0.02;
    osc.start(t0);
    osc.stop(stopAt);
    this._trackVoice([osc], env, stopAt);
  }

  _triggerDrum(dest, note, vel, t0) {
    const ctx = this.ctx;
    const nodes = [];

    if (note === 35 || note === 36) {
      // Kick drum
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(138, t0);
      osc.frequency.exponentialRampToValueAtTime(42, t0 + 0.11);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.65 * vel, t0 + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);

      osc.connect(env);
      env.connect(dest);
      osc.start(t0);
      osc.stop(t0 + 0.24);
      this._trackVoice([osc], env, t0 + 0.24);
    } else if (note === 38 || note === 40) {
      // Snare drum
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1850;
      bp.Q.value = 0.8;

      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.38 * vel, t0);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);

      src.connect(bp);
      bp.connect(nEnv);
      nEnv.connect(dest);

      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(195, t0);
      body.frequency.exponentialRampToValueAtTime(115, t0 + 0.07);
      const bEnv = ctx.createGain();
      bEnv.gain.setValueAtTime(0.28 * vel, t0);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);

      body.connect(bEnv);
      bEnv.connect(dest);

      src.start(t0);
      src.stop(t0 + 0.17);
      body.start(t0);
      body.stop(t0 + 0.11);
      nodes.push(src, body);
      this._trackVoice(nodes, nEnv, t0 + 0.17);
    } else if (note === 37 || note === 75 || note === 76 || note === 77) {
      // Rimshot / Clave / Woodblock (also used for count-in clicks)
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const baseFreq = note === 76 ? 1560 : (note === 77 ? 1120 : (note === 75 ? 2350 : 1420));
      osc.frequency.setValueAtTime(baseFreq, t0);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.82, t0 + 0.035);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.36 * vel, t0);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.055);

      osc.connect(env);
      env.connect(dest);
      osc.start(t0);
      osc.stop(t0 + 0.065);
      this._trackVoice([osc], env, t0 + 0.065);
    } else if (note === 42 || note === 44 || note === 70) {
      // Closed Hi-Hat / Pedal Hat / Shaker
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = note === 70 ? 5200 : 7200;

      const env = ctx.createGain();
      const dec = note === 44 ? 0.075 : (note === 70 ? 0.065 : 0.05);
      env.gain.setValueAtTime(0.22 * vel, t0);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dec);

      src.connect(hp);
      hp.connect(env);
      env.connect(dest);
      src.start(t0);
      src.stop(t0 + dec + 0.02);
      this._trackVoice([src], env, t0 + dec + 0.02);
    } else if (note === 46 || note === 49 || note === 51 || note === 52 || note === 53 || note === 55 || note === 57 || note === 59) {
      // Open Hi-Hat / Ride / Crash Cymbal
      const isCrash = note === 49 || note === 57 || note === 55;
      const isRide = note === 51 || note === 53 || note === 59;
      const dec = isCrash ? 0.65 : (isRide ? 0.34 : 0.24);

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = isRide ? 5600 : 6200;

      const env = ctx.createGain();
      env.gain.setValueAtTime((isCrash ? 0.26 : 0.18) * vel, t0);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dec);

      src.connect(hp);
      hp.connect(env);
      env.connect(dest);
      src.start(t0);
      src.stop(t0 + dec + 0.03);

      if (isRide) {
        const ping = ctx.createOscillator();
        ping.type = 'sine';
        ping.frequency.setValueAtTime(3180, t0);
        const pEnv = ctx.createGain();
        pEnv.gain.setValueAtTime(0.055 * vel, t0);
        pEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
        ping.connect(pEnv);
        pEnv.connect(dest);
        ping.start(t0);
        ping.stop(t0 + 0.24);
        nodes.push(src, ping);
      } else {
        nodes.push(src);
      }
      this._trackVoice(nodes, env, t0 + dec + 0.03);
    } else if (note === 56) {
      // Cowbell
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      o1.type = 'square';
      o2.type = 'square';
      o1.frequency.setValueAtTime(545, t0);
      o2.frequency.setValueAtTime(815, t0);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 720;
      bp.Q.value = 2.4;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.24 * vel, t0);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);

      o1.connect(bp);
      o2.connect(bp);
      bp.connect(env);
      env.connect(dest);
      o1.start(t0);
      o2.start(t0);
      o1.stop(t0 + 0.16);
      o2.stop(t0 + 0.16);
      this._trackVoice([o1, o2], env, t0 + 0.16);
    } else {
      // Congas / Toms / Misc percussion
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const f = clamp(120 + (note - 41) * 14, 95, 520);
      osc.frequency.setValueAtTime(f * 1.25, t0);
      osc.frequency.exponentialRampToValueAtTime(f * 0.78, t0 + 0.11);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.32 * vel, t0);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);

      osc.connect(env);
      env.connect(dest);
      osc.start(t0);
      osc.stop(t0 + 0.18);
      this._trackVoice([osc], env, t0 + 0.18);
    }
  }
}

/* =========================================================================
 * AudioEngine & Lookahead Transport
 * ========================================================================= */

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.builtInSynth = null;

    // SoundFont player (reads the .sf2/.sf3 directly; see soundfont.js)
    this.sfPlayer = null;
    this.sfError = '';
    this.onWarning = null; // app callback for short warnings (missing presets etc.)

    // Active SoundFont state (RAM + IndexedDB metadata)
    this.sf2Buffer = null;
    this.sf2Meta = null; // { name, size, savedAt, cached, quotaExceeded }

    // Live transport scheduler state
    this.isPlaying = false;
    this.schedulerTimer = null;
    this.rafId = null;
    this.pendingTimers = new Set();
    this.liveChannelConfigs = new Map();

    // Active song callbacks & playback cursor
    this._compileProvider = null;
    this._onPlayhead = null;
    this._onStop = null;
    this._compiled = null;
    this._loopEnabled = true;
    this._cycleStartTime = 0;
    this._nextEventIdx = 0;
    this._cycleCount = 0;
    this._countInDone = false;
    this._scheduledUntil = 0; // absolute ctx time up to which events were already dispatched
  }

  getStatus() {
    return {
      usingSf2: Boolean(this.sfPlayer),
      hasSf2Buffer: Boolean(this.sf2Buffer),
      sf2Meta: this.sf2Meta,
      vendorAvailable: true,
      vendorNotice: this.sfError,
      isPlaying: this.isPlaying
    };
  }

  async ensureAudioContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.builtInSynth = new BuiltInSynth(this.ctx);
      this.builtInSynth.sf = this.sfPlayer;
      if (this.masterVolume !== undefined) this.builtInSynth.masterGain.gain.value = this.masterVolume;
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  /* -----------------------------------------------------------------------
   * MIDI output: the band plays on an external instrument (e.g. a keyboard's GM sounds).
   * Drums go to channel 10 and the other parts to channels 11-16, so the player's own
   * parts on channels 1-9 (including a split) are left alone.
   * ----------------------------------------------------------------------- */

  setMidiOutput(port) {
    if (this.midiOut) this._midiPanic();
    this.midiOut = port || null;
    this.midiOverflow = false;
    if (this.midiOut && this.liveChannelConfigs.size) {
      this.applyAllChannelConfigs([...this.liveChannelConfigs.values()]);
    }
  }

  /** Bank select sent with each instrument program (not drums). By default a fixed
   *  bank (GM in bank 0 on many keyboards); optionally the style's own bank numbers. */
  setMidiBank(bank) {
    this.midiBank = bank || { msb: 0, lsb: 0, useStyle: false };
    if (this.midiOut) {
      for (const cfg of this.liveChannelConfigs.values()) this._midiSendConfig(cfg);
    }
  }

  _buildMidiChannelMap(configs) {
    this._midiMap = new Map();
    let next = 10;
    this.midiOverflow = false;
    for (const cfg of configs.slice().sort((a, b) => a.channel - b.channel)) {
      if (cfg.role === 'drums' || cfg.channel === 9) {
        this._midiMap.set(cfg.channel, 9);
      } else {
        if (next > 15) { this.midiOverflow = true; next = 15; }
        this._midiMap.set(cfg.channel, next++);
      }
    }
  }

  _midiChannel(ch) {
    if (this._midiMap && this._midiMap.has(ch)) return this._midiMap.get(ch);
    return ch === 9 ? 9 : 15;
  }

  _midiTime(ctxTime) {
    // Convert an AudioContext time to the performance.now() clock that Web MIDI uses. When the
    // band plays on a MIDI instrument the computer's own audio output delay does not apply, so
    // "now" on the audio clock is now on the MIDI clock. The audio clock moves in small steps
    // (a few ms); the smallest recent offset between the clocks is the true one.
    const ctx = this.ctx;
    if (!ctx) return performance.now();
    const p = performance.now();
    const sample = p - ctx.currentTime * 1000;
    if (this._clockOff === undefined || sample < this._clockOff) this._clockOff = sample;
    else this._clockOff = Math.min(sample, this._clockOff + (p - (this._clockOffAt || p)) * 0.002); // follows slow drift
    this._clockOffAt = p;
    return this._clockOff + ctxTime * 1000;
  }

  _midiSendConfig(cfg) {
    const out = this.midiOut;
    if (!out) return;
    const ch = this._midiChannel(cfg.channel);
    const vol = cfg.audible === false ? 0 : clamp(Math.round((cfg.volume ?? 100) * (this.masterVolume ?? 0.85) / 0.85), 0, 127);
    try {
      if (ch !== 9) {
        const bank = this.midiBank || { msb: 0, lsb: 0, useStyle: false };
        out.send([0xb0 | ch, 0, bank.useStyle ? (cfg.bankMsb || 0) : bank.msb]);
        out.send([0xb0 | ch, 32, bank.useStyle ? (cfg.bankLsb || 0) : bank.lsb]);
        out.send([0xc0 | ch, clamp(cfg.program || 0, 0, 127)]);
      } else {
        out.send([0xc9, clamp(cfg.program || 0, 0, 127)]); // drum kit number
      }
      out.send([0xb0 | ch, 7, vol]);
      out.send([0xb0 | ch, 10, clamp(cfg.pan ?? 64, 0, 127)]);
      out.send([0xb0 | ch, 91, clamp(cfg.reverb ?? 28, 0, 127)]);
      out.send([0xb0 | ch, 93, clamp(cfg.chorus ?? 0, 0, 127)]);
    } catch (_e) {}
  }

  _midiPanic() {
    const out = this.midiOut;
    if (!out) return;
    const silence = () => {
      try {
        if (typeof out.clear === 'function') out.clear();
        for (const ch of [9, 10, 11, 12, 13, 14, 15]) {
          out.send([0xb0 | ch, 123, 0]); // all notes off
          out.send([0xb0 | ch, 64, 0]);  // sustain off
        }
        if (this._midiOn) {
          for (const key of this._midiOn.keys()) out.send([0x80 | (key >> 7), key & 127, 0]);
          this._midiOn.clear();
        }
      } catch (_e) {}
    };
    silence();
    // Notes already handed to the port (lookahead) may still arrive; silence again
    setTimeout(() => { if (!this.isPlaying) silence(); }, 300);
  }

  /** Live output level 0..1 (a playback control; exports are normalized separately). */
  setMasterVolume(v) {
    this.masterVolume = clamp(Number(v), 0, 1.2);
    if (this.midiOut) {
      for (const cfg of this.liveChannelConfigs.values()) this._midiSendConfig(cfg);
    }
    if (this.builtInSynth && this.ctx) {
      this.builtInSynth.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  async _openSoundFont() {
    this.sfPlayer = null;
    this.sfError = '';
    try {
      this.sfPlayer = await SoundFontPlayer.open(new Blob([this.sf2Buffer]), this.sf2Meta?.name);
    } catch (err) {
      this.sfError = `Could not read the SoundFont: ${err?.message || err}`;
    }
    if (this.builtInSynth) {
      this.builtInSynth.stopAll();
      this.builtInSynth.sf = this.sfPlayer;
    }
    return this.sfPlayer;
  }

  /** Load the samples for every channel's program; returns substitution notes. */
  async _prepareSoundFont(channelConfigs, decodeCtx) {
    if (!this.sfPlayer) return [];
    const notes = new Set();
    const jobs = channelConfigs
      .filter((cfg) => cfg.audible !== false || cfg.channel === 9)
      .map(async (cfg) => {
        const isDrum = cfg.channel === 9 || cfg.role === 'drums';
        const note = await this.sfPlayer.prepare(decodeCtx, cfg.program || 0, isDrum);
        if (note) notes.add(note);
      });
    await Promise.all(jobs);
    return [...notes];
  }

  _warnSoundFontNotes(notes) {
    if (notes.length && typeof this.onWarning === 'function') {
      this.onWarning(`SoundFont: ${notes.join('; ')}.`);
    }
  }

  async init() {
    // Restore cached .sf2 from IndexedDB if present
    try {
      const rec = await idbGetActiveSoundFont();
      if (rec && rec.buffer) {
        let buf = rec.buffer;
        if (buf instanceof Blob) {
          buf = await buf.arrayBuffer();
        }
        validateSf2Buffer(buf, rec.name);
        this.sf2Buffer = buf;
        this.sf2Meta = {
          name: rec.name || 'Cached SoundFont.sf2',
          size: rec.size || buf.byteLength,
          savedAt: rec.savedAt || Date.now(),
          cached: true,
          quotaExceeded: false
        };
      }
    } catch (_err) {
      // Ignore corrupt/unavailable IndexedDB gracefully; stay on built-in synth
    }

    if (this.sf2Buffer) {
      await this._openSoundFont();
    }

    return this.getStatus();
  }

  async loadSoundFontFile(file) {
    if (!file) throw new Error('No file selected.');
    const buffer = await file.arrayBuffer();
    validateSf2Buffer(buffer, file.name);

    this.sf2Buffer = buffer;
    const savedAt = Date.now();
    let cached = false;
    let quotaExceeded = false;

    try {
      await idbPutActiveSoundFont({
        id: ACTIVE_SLOT_ID,
        name: file.name,
        size: file.size || buffer.byteLength,
        savedAt,
        buffer: buffer.slice(0)
      });
      cached = true;
    } catch (err) {
      // Quota or any other storage failure: keep the SoundFont in RAM for this session
      quotaExceeded = true;
      if (!isQuotaError(err)) console.warn('SoundFont caching failed:', err);
    }

    this.sf2Meta = {
      name: file.name,
      size: file.size || buffer.byteLength,
      savedAt,
      cached,
      quotaExceeded
    };

    await this._openSoundFont();
    if (this.sfError) throw new Error(this.sfError);
    if (this.ctx && this.liveChannelConfigs.size) {
      this._warnSoundFontNotes(await this._prepareSoundFont([...this.liveChannelConfigs.values()], this.ctx));
    }
    return this.getStatus();
  }

  async clearSoundFont() {
    this.sf2Buffer = null;
    this.sf2Meta = null;
    this.sfPlayer = null;
    this.sfError = '';
    if (this.builtInSynth) {
      this.builtInSynth.stopAll();
      this.builtInSynth.sf = null;
    }
    try {
      await idbDeleteActiveSoundFont();
    } catch (_e) {}
    return this.getStatus();
  }

  /* -----------------------------------------------------------------------
   * Live Per-Channel Mixer Control
   * ----------------------------------------------------------------------- */

  applyAllChannelConfigs(channelConfigs) {
    this._buildMidiChannelMap(channelConfigs);
    this.liveChannelConfigs.clear();
    for (const cfg of channelConfigs) {
      this.liveChannelConfigs.set(cfg.channel, { ...cfg });
      this.applyChannelConfig(cfg);
    }
  }

  applyChannelConfig(cfg) {
    if (!cfg) return;
    const ch = cfg.channel & 0x0f;
    this.liveChannelConfigs.set(ch, { ...cfg });

    if (this.builtInSynth) {
      this.builtInSynth.applyChannelConfig(cfg);
    }
    if (this.midiOut) this._midiSendConfig(cfg);

    // A program change while playing: load its samples (it is silent for those few ms)
    if (this.sfPlayer && this.ctx && !this.sfPlayer.zonesFor(cfg.program || 0, ch === 9 || cfg.role === 'drums')) {
      this._prepareSoundFont([cfg], this.ctx).then((n) => this._warnSoundFontNotes(n));
    }
  }

  /* -----------------------------------------------------------------------
   * Lookahead Transport Scheduler
   * ----------------------------------------------------------------------- */

  async start(compileProvider, callbacks = {}) {
    await this.ensureAudioContext();
    this.stop(true);

    this._compileProvider = compileProvider;
    this._onPlayhead = callbacks.onPlayhead || null;
    this._onStop = callbacks.onStop || null;

    const firstPass = this._compileProvider({ includeCountIn: true });
    this._compiled = firstPass.compiled;
    this._loopEnabled = Boolean(firstPass.loopEnabled);
    // Load the SoundFont samples this song needs before the first note
    this._warnSoundFontNotes(await this._prepareSoundFont(this._compiled.channelConfigs, this.ctx));
    this.applyAllChannelConfigs(this._compiled.channelConfigs);

    this.isPlaying = true;
    this._cycleCount = 0;
    this._countInDone = this._compiled.countInBeats === 0;
    this._cycleStartTime = this.ctx.currentTime + 0.06;
    this._nextEventIdx = 0;
    this._scheduledUntil = 0;

    // Short lookahead when playing along (chord changes from the keyboard take effect sooner)
    this.schedulerTimer = setInterval(() => this._schedulerTick(), this.tightTiming ? 5 : 25);
    this._startPlayheadLoop();
  }

  /** Recompile from the live state and carry on from the same spot. With chordChange (a chord
   * from the keyboard) the new chord starts on the next note of the style not yet sent:
   * until then the band finishes what it was playing; at that moment the held chord and bass
   * notes move to the new chord (common tones keep sounding), so nothing is doubled. */
  refreshLiveCompilation(opts = {}) {
    if (!this.isPlaying || !this._compileProvider || !this._compiled || !this.ctx) return;
    const oldCompiled = this._compiled;
    const oldStart = this._cycleStartTime;
    const oldIdx = this._nextEventIdx;

    const now = this.ctx.currentTime;
    const prevSecPerBeat = 60 / this._compiled.bpm;
    const currentBeat = Math.max(0, (now - this._cycleStartTime) / prevSecPerBeat);
    const inCountIn = !this._countInDone && currentBeat < this._compiled.countInBeats;

    const updated = this._compileProvider({ includeCountIn: !this._countInDone });
    const nextCompiled = updated.compiled;
    this._loopEnabled = Boolean(updated.loopEnabled);
    this.applyAllChannelConfigs(nextCompiled.channelConfigs);

    const newSecPerBeat = 60 / nextCompiled.bpm;
    const clampedBeat = inCountIn
      ? currentBeat
      : (currentBeat % Math.max(1, nextCompiled.totalBeats));

    this._compiled = nextCompiled;
    this._cycleStartTime = now - clampedBeat * newSecPerBeat;

    // Skip everything that the scheduler has already handed to the synth (the lookahead
    // window); otherwise those notes would be played twice after every edit.
    const alreadyBeat = (this._scheduledUntil - this._cycleStartTime) / newSecPerBeat;
    const resumeBeat = Math.max(clampedBeat, alreadyBeat) - 1e-6;
    let idx = 0;
    while (idx < this._compiled.events.length && this._compiled.events[idx].beat <= resumeBeat) {
      idx++;
    }
    this._nextEventIdx = idx;

    if (opts.chordChange && !inCountIn) {
      this._chordChangeNow(resumeBeat, newSecPerBeat);
    }
  }

  /** A chord from the keyboard takes effect now. Bass and chord notes not yet sent are
   * replaced by the new chord; notes that should be sounding now (held chords, long bass
   * notes, and a chord struck just before the keys were played) are struck again on the new
   * chord at once; notes the two chords share keep sounding. */
  _chordChangeNow(sentBeat, secPerBeat) {
    const now = this.ctx.currentTime;
    const comp = this._compiled;
    const start = this._cycleStartTime;
    // Bass and chord notes up to here have been handed out (they may start a few ms from now)
    const cutBeat = (Math.max(now, this._melSentUntil || 0) - start) / secPerBeat;

    // Not sent yet: drop the old chord's notes, queue the new chord's
    this._deferred = [];
    for (const ev of comp.events) {
      if (ev.type !== 'note' || ev.role === 'drums') continue;
      if (ev.beat > cutBeat + 1e-6 && ev.beat <= sentBeat + 1e-6) this._queueMelodic(ev, start + ev.timeSec, now);
    }

    // New-chord notes that should be sounding now
    const spanning = comp.events.filter((ev) => ev.type === 'note' && ev.role !== 'drums' &&
      ev.beat <= cutBeat + 1e-6 && start + (ev.beat + ev.durationBeats) * secPerBeat > now + 0.05);
    const endAt = (ev) => start + (ev.beat + ev.durationBeats) * secPerBeat;
    const at = now + 0.002;

    if (this.midiOut) {
      const out = this.midiOut;
      const pNow = this._midiTime(at);
      const keep = new Set(spanning.map((ev) => (this._midiChannel(ev.channel) << 7) | (ev.pitch & 127)));
      const held = new Set();
      if (this._midiOn) {
        for (const [key, tOff] of [...this._midiOn]) {
          if ((key >> 7) === 9) continue;
          const tOn = this._midiOnStart ? (this._midiOnStart.get(key) || 0) : 0;
          if (keep.has(key)) { held.add(key); continue; } // a common tone (sounding, or about to)
          // an old-chord note already handed to the port for the next few ms ends as it starts
          try { out.send([0x80 | (key >> 7), key & 127, 0], Math.max(pNow, tOn + 1)); } catch (_e) {}
          this._midiOn.delete(key);
        }
      }
      for (const ev of spanning) {
        const key = (this._midiChannel(ev.channel) << 7) | (ev.pitch & 127);
        if (!held.has(key)) this._dispatchMidiEvent({ ...ev, durationSec: endAt(ev) - at }, at);
      }
    } else if (this.builtInSynth) {
      const keep = new Set(spanning.map((ev) => `${ev.channel}:${ev.pitch}`));
      const held = this.builtInSynth.cutMelodicAt(at, keep);
      for (const ev of spanning) {
        if (!held.has(`${ev.channel}:${ev.pitch}`)) this._dispatchLiveEvent({ ...ev, durationSec: endAt(ev) - at }, at);
      }
    }
  }

  /** Bass and chord notes are handed out only just before they play while following a
   * keyboard (tightTiming), so a chord change can still reach them. */
  _queueMelodic(ev, t, now) {
    if (t <= now + this._melodicLead()) {
      this._dispatchLiveEvent(ev, Math.max(now, t));
      this._melSentUntil = Math.max(this._melSentUntil || 0, t);
    } else (this._deferred || (this._deferred = [])).push({ ev, t });
  }

  _melodicLead() { return 0.015; }

  _flushDeferred(now) {
    const q = this._deferred;
    if (!q || !q.length) return;
    let n = 0;
    while (n < q.length && q[n].t <= now + this._melodicLead()) {
      if (q[n].t >= now - 0.05) this._dispatchLiveEvent(q[n].ev, Math.max(now, q[n].t));
      this._melSentUntil = Math.max(this._melSentUntil || 0, q[n].t);
      n++;
    }
    if (n) q.splice(0, n);
  }

  stop(silent = false) {
    this.isPlaying = false;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const id of this.pendingTimers) {
      clearTimeout(id);
    }
    this.pendingTimers.clear();
    this._deferred = [];
    this._melSentUntil = 0;

    if (this.builtInSynth) {
      this.builtInSynth.stopAll();
    }
    this._midiPanic();
    if (!silent && this._onStop) {
      this._onStop();
    }
  }

  _schedulerTick() {
    if (!this.isPlaying || !this.ctx || !this._compiled) return;

    const LOOKAHEAD_SEC = this.tightTiming ? 0.05 : 0.14;
    const now = this.ctx.currentTime;
    const horizon = now + LOOKAHEAD_SEC;

    this._flushDeferred(now);
    this._flushMidiOffs();
    let guard = 0;
    while (this.isPlaying && guard++ < 500) {
      const comp = this._compiled;
      const events = comp.events;

      if (this._nextEventIdx >= events.length) {
        const cycleEndTime = this._cycleStartTime + comp.totalSeconds;
        if (cycleEndTime > horizon) break;

        if (!this._loopEnabled) {
          const delayMs = Math.max(0, (cycleEndTime - now) * 1000 + 80);
          const tid = setTimeout(() => {
            this.pendingTimers.delete(tid);
            if (this.isPlaying) this.stop(false);
          }, delayMs);
          this.pendingTimers.add(tid);
          break;
        }

        // Seamless transition into next loop cycle (no count-in on subsequent loops)
        this._cycleCount++;
        this._countInDone = true;
        const nextPass = this._compileProvider({ includeCountIn: false, newCycle: true });
        this._compiled = nextPass.compiled;
        this._loopEnabled = Boolean(nextPass.loopEnabled);
        this.applyAllChannelConfigs(this._compiled.channelConfigs);
        this._cycleStartTime = cycleEndTime;
        this._nextEventIdx = 0;
        continue;
      }

      const ev = events[this._nextEventIdx];
      const evTime = this._cycleStartTime + ev.timeSec;
      if (evTime > horizon) {
        this._scheduledUntil = Math.max(this._scheduledUntil, horizon);
        break;
      }

      if (evTime >= now - 0.05) {
        if (this.tightTiming && ev.type === 'note' && ev.role !== 'drums') this._queueMelodic(ev, evTime, now);
        else this._dispatchLiveEvent(ev, Math.max(now, evTime));
      }
      this._scheduledUntil = Math.max(this._scheduledUntil, evTime);
      this._nextEventIdx++;
    }
  }

  _dispatchLiveEvent(ev, playTime) {
    if (this.midiOut) {
      this._dispatchMidiEvent(ev, playTime);
      return;
    }
    // Count-in click always plays even if drums are muted
    const cfg = this.liveChannelConfigs.get(ev.channel);
    if (ev.type !== 'countin' && cfg && cfg.audible === false) {
      return;
    }

    {
      if (ev.type === 'countin' && this.builtInSynth) {
        // Ensure channel 9 has audible click gain during count-in if drums are muted
        const ch9 = this.liveChannelConfigs.get(9);
        if (ch9 && ch9.audible === false) {
          this.builtInSynth.setController(9, 7, 100, playTime);
          this.builtInSynth.scheduleNote(9, ev.pitch, ev.velocity, playTime, ev.durationSec, 'drums');
          this.builtInSynth.setController(9, 7, 0, playTime + ev.durationSec + 0.06);
          return;
        }
      }
      this.builtInSynth?.scheduleNote(
        ev.channel,
        ev.pitch,
        ev.velocity,
        playTime,
        ev.durationSec,
        ev.role
      );
      return;
    }

  }

  _dispatchMidiEvent(ev, playTime) {
    const cfg = this.liveChannelConfigs.get(ev.channel);
    if (ev.type !== 'countin' && cfg && cfg.audible === false) return;
    const out = this.midiOut;
    const ch = ev.type === 'countin' ? 9 : this._midiChannel(ev.channel);
    const tOn = this._midiTime(playTime);
    const tOff = this._midiTime(playTime + Math.max(0.02, ev.durationSec));
    const muteClick = ev.type === 'countin' && this.liveChannelConfigs.get(9)?.audible === false;
    try {
      if (muteClick) out.send([0xb9, 7, 100], tOn - 1);
      // Note-offs are kept here and sent shortly before they are due (_flushMidiOffs), so a
      // later strike of the same key or a chord change can still move them. A key struck again
      // while it sounds is released just before the new strike.
      if (!this._midiOn) this._midiOn = new Map();
      if (!this._midiOnStart) this._midiOnStart = new Map();
      const key = (ch << 7) | (ev.pitch & 127);
      const pending = this._midiOn.get(key);
      // the same key at the same moment again (two scheduling paths met): one strike only
      if (Math.abs((this._midiOnStart.get(key) || -1e9) - tOn) < 1) {
        if (pending !== undefined && tOff > pending) this._midiOn.set(key, tOff);
        return;
      }
      if (pending !== undefined) out.send([0x80 | ch, ev.pitch & 127, 0], Math.min(pending, tOn - 0.5));
      out.send([0x90 | ch, ev.pitch & 127, clamp(ev.velocity, 1, 127)], tOn);
      if (muteClick) out.send([0xb9, 7, 0], tOff + 30);
      this._midiOn.set(key, tOff);
      this._midiOnStart.set(key, tOn);
    } catch (_e) {}
  }

  _flushMidiOffs() {
    const out = this.midiOut;
    if (!out || !this._midiOn || !this._midiOn.size) return;
    const until = performance.now() + (this.tightTiming ? 40 : 90);
    try {
      for (const [key, t] of [...this._midiOn]) {
        if (t > until) continue;
        out.send([0x80 | (key >> 7), key & 127, 0], t);
        this._midiOn.delete(key);
      }
    } catch (_e) {}
  }

  _startPlayheadLoop() {
    const tick = () => {
      if (!this.isPlaying || !this.ctx || !this._compiled) return;

      const comp = this._compiled;
      const elapsedSec = this.ctx.currentTime - this._cycleStartTime;
      const secPerBeat = 60 / comp.bpm;
      const beat = elapsedSec / secPerBeat;

      if (this._onPlayhead) {
        if (beat < 0) {
          const first = comp.barTimeline[0];
          this._onPlayhead({
            isPlaying: true,
            isCountIn: comp.countInBeats > 0,
            countInBeat: comp.countInBeats > 0 ? 1 : 0,
            barIndex: first?.barIndex ?? 0,
            srcBar: first?.srcBar,
            label: comp.countInBeats > 0 ? '' : (first?.label || ''),
            slotIndex: 0,
            beat: 0
          });
        } else if (comp.countInBeats > 0 && beat < comp.countInBeats) {
          this._onPlayhead({
            isPlaying: true,
            isCountIn: true,
            countInBeat: clamp(Math.floor(beat / (comp.countInSpacing || 1)) + 1, 1, comp.countInClicks || 4),
            barIndex: comp.barTimeline[0]?.barIndex ?? 0,
            slotIndex: 0,
            beat
          });
        } else {
          // Find active bar in barTimeline
          const tl = comp.barTimeline;
          let activeIdx = tl.length - 1;
          for (let i = 0; i < tl.length; i++) {
            if (beat >= tl[i].startBeat && beat < tl[i].endBeat) {
              activeIdx = i;
              break;
            }
          }
          const activeEntry = tl[activeIdx];
          // What comes next: the following bar, the tonic (intro/ending on the tonic),
          // the top of the form when looping, or the end
          let nextBar = 'end';
          const nextEntry = tl[activeIdx + 1];
          if (nextEntry) {
            nextBar = nextEntry.srcBar >= 0 ? nextEntry.srcBar : 'tonic';
          } else if (this._loopEnabled) {
            const firstBar = tl.find((e) => !e.label);
            if (firstBar) nextBar = firstBar.barIndex;
          }
          if (activeEntry) {
            const localBeat = Math.max(0, beat - activeEntry.startBeat);
            const starts = activeEntry.slotStarts || [0];
            let slotIndex = starts.length - 1;
            while (slotIndex > 0 && localBeat < starts[slotIndex] - 0.001) slotIndex--;
            this._onPlayhead({
              isPlaying: true,
              isCountIn: false,
              countInBeat: 0,
              barIndex: activeEntry.barIndex,
              srcBar: activeEntry.srcBar,
              label: activeEntry.label || '',
              orderPos: activeEntry.orderPos,
              nextBar,
              slotIndex,
              beat
            });
          }
        }
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  /* -----------------------------------------------------------------------
   * Offline WAV Rendering (OfflineAudioContext)
   * ----------------------------------------------------------------------- */

  async exportAudio(songState, style, mixerState, options = {}, onProgress = null) {
    const sampleRate = 44100;
    const report = (pct, text) => {
      if (typeof onProgress === 'function') onProgress(clamp(pct, 0, 100), text);
    };

    report(8, 'Compiling backing track…');
    const compiled = compileSongEvents(songState, style, mixerState, {
      repeats: options.repeats || 1,
      includeCountIn: false,
      useLoopRange: Boolean(options.useLoopRange),
      intro: Boolean(options.intro),
      ending: Boolean(options.ending)
    });

    const tailSec = 2.0;
    const totalDuration = Math.max(1.0, compiled.totalSeconds + tailSec);
    const totalFrames = Math.ceil(totalDuration * sampleRate);

    // One renderer for both cases: the built-in synth, playing the SoundFont when loaded
    report(18, this.sfPlayer ? 'Loading SoundFont samples…' : 'Preparing…');
    const offlineCtx = new OfflineAudioContext(2, totalFrames, sampleRate);
    const sfNotes = await this._prepareSoundFont(compiled.channelConfigs, this.ctx || offlineCtx);

    const offlineSynth = new BuiltInSynth(offlineCtx);
    offlineSynth.sf = this.sfPlayer;

    for (const cfg of compiled.channelConfigs) {
      offlineSynth.applyChannelConfig(cfg, 0);
    }

    // Set up the notes a little ahead of the render, and unplug them once they have sounded.
    // Setting up the whole song at once makes the render time grow with the square of its length.
    const notes = compiled.events.filter((ev) => ev.type === 'note').sort((a, b) => a.timeSec - b.timeSec);
    const WINDOW = 0.5;
    const canPause = typeof offlineCtx.suspend === 'function'; // not in Firefox: all notes at once
    let next = 0;
    const scheduleUpTo = (limit) => {
      for (; next < notes.length && 0.02 + notes[next].timeSec < limit; next++) {
        const ev = notes[next];
        offlineSynth.scheduleNote(ev.channel, ev.pitch, ev.velocity, 0.02 + ev.timeSec, ev.durationSec, ev.role);
      }
    };

    report(25, 'Rendering stereo mix…');
    if (canPause) {
      offlineSynth.finished = [];
      scheduleUpTo(2 * WINDOW);
      for (let t = WINDOW; t < totalDuration - 0.05; t += WINDOW) {
        offlineCtx.suspend(t).then(() => {
          offlineSynth.finished = offlineSynth.finished.filter((v) => {
            if (v.end + 0.1 >= t) return true;
            v.gain.disconnect();
            return false;
          });
          scheduleUpTo(t + 2 * WINDOW);
          report(25 + (t / totalDuration) * 45, `Rendering stereo mix… ${Math.round((t / totalDuration) * 100)}%`);
          offlineCtx.resume();
        });
      }
    } else {
      scheduleUpTo(Infinity);
    }

    const rendered = await offlineCtx.startRendering();
    const format = options.format || 'wav';
    report(70, `Encoding ${format.toUpperCase()}…`);
    const encoding = (done) => report(70 + done * 28, `Encoding ${format.toUpperCase()}…`);
    let bytes;
    if (format === 'mp3') bytes = await window.SimpleJamEncoders.encodeMp3(rendered, encoding);
    else if (format === 'flac') bytes = await window.SimpleJamEncoders.encodeFlac(rendered, encoding);
    else bytes = encodeAudioBufferToWav(rendered);
    report(100, 'Done');
    return {
      bytes,
      usedSoundFont: Boolean(this.sfPlayer),
      note: sfNotes.length ? `SoundFont: ${sfNotes.join('; ')}.` : ''
    };
  }
}


window.AudioEngineLib = { formatBytes, encodeAudioBufferToWav, AudioEngine };
})();
