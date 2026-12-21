/* Simple Jam — encoders.js: MP3 and FLAC encoding of rendered audio.
 * Copyright (C) 2026 Francisco Ruiz. GNU GPL v3 or later.
 *
 * MP3 uses the lamejs library (lib/lame.min.js, LGPL). The FLAC encoder is written
 * here: 16-bit, fixed linear predictors, stereo decorrelation and Rice coding.
 */
"use strict";
(() => {

const MP3_KBPS = 192;
const FLAC_BLOCK = 4096;

// Same 16-bit conversion as the WAV encoder, so WAV and FLAC hold identical samples
function toInt16(floats) {
  const out = new Int16Array(floats.length);
  for (let i = 0; i < floats.length; i++) {
    const s = Math.max(-1, Math.min(1, floats[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

const pause = () => new Promise((r) => setTimeout(r, 0)); // lets the progress bar repaint

function channelsOf(audioBuffer) {
  const left = toInt16(audioBuffer.getChannelData(0));
  const right = audioBuffer.numberOfChannels > 1 ? toInt16(audioBuffer.getChannelData(1)) : left;
  return [left, right];
}

async function encodeMp3(audioBuffer, onProgress) {
  if (!window.lamejs) throw new Error('The MP3 library (lib/lame.min.js) did not load.');
  const [left, right] = channelsOf(audioBuffer);
  const enc = new window.lamejs.Mp3Encoder(2, audioBuffer.sampleRate, MP3_KBPS);
  const parts = [];
  const step = 1152 * 100;
  for (let i = 0; i < left.length; i += step) {
    const data = enc.encodeBuffer(left.subarray(i, i + step), right.subarray(i, i + step));
    if (data.length) parts.push(new Uint8Array(data));
    if (onProgress) onProgress(i / left.length);
    await pause();
  }
  const last = enc.flush();
  if (last.length) parts.push(new Uint8Array(last));
  return concat(parts);
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// ---------- FLAC ----------
class BitWriter {
  constructor(size) { this.buf = new Uint8Array(size); this.len = 0; this.acc = 0; this.n = 0; }
  write(value, bits) { // bits <= 24
    this.acc = (this.acc << bits) | (value & ((1 << bits) - 1));
    this.n += bits;
    while (this.n >= 8) { this.n -= 8; this.buf[this.len++] = (this.acc >>> this.n) & 0xff; }
    this.acc &= (1 << this.n) - 1;
  }
  zeros(count) {
    while (count > 24) { this.write(0, 24); count -= 24; }
    if (count) this.write(0, count);
  }
  align() { if (this.n) this.write(0, 8 - this.n); }
}

const CRC8 = new Uint8Array(256);
const CRC16 = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  let a = i, b = i << 8;
  for (let k = 0; k < 8; k++) {
    a = a & 0x80 ? ((a << 1) ^ 0x07) & 0xff : (a << 1) & 0xff;
    b = b & 0x8000 ? ((b << 1) ^ 0x8005) & 0xffff : (b << 1) & 0xffff;
  }
  CRC8[i] = a;
  CRC16[i] = b;
}

// Best way to store one channel of one block; returns its size in bits and how to write it
function planSubframe(x, bps) {
  const n = x.length;
  if (x.every((v) => v === x[0])) {
    return { bits: 8 + bps, write: (w) => { w.write(0, 8); w.write(x[0], bps); } };
  }
  let best = {
    bits: 8 + n * bps,
    write: (w) => { w.write(0x02, 8); for (let i = 0; i < n; i++) w.write(x[i], bps); }
  };

  // Fixed predictors: the order-k residual is the k-th difference of the signal
  let diff = Int32Array.from(x);
  let res = null, order = 0, bestSum = Infinity;
  for (let k = 0; k <= 4 && k < n; k++) {
    if (k) for (let i = n - 1; i >= k; i--) diff[i] -= diff[i - 1];
    let sum = 0;
    for (let i = k; i < n; i++) sum += Math.abs(diff[i]);
    if (sum < bestSum) { bestSum = sum; order = k; res = diff.slice(k); }
  }

  // Residuals folded to non-negative numbers, then Rice coded in equal partitions
  const u = new Int32Array(res.length);
  for (let i = 0; i < res.length; i++) u[i] = res[i] >= 0 ? res[i] * 2 : -res[i] * 2 - 1;
  let rice = null;
  for (let po = 0; po <= 6; po++) {
    const parts = 1 << po;
    if (n % parts || n / parts <= order) break;
    const params = [];
    let bits = 8 + order * bps + 6, at = 0;
    for (let p = 0; p < parts; p++) {
      const count = n / parts - (p === 0 ? order : 0);
      let bestK = 0, bestBits = Infinity;
      for (let k = 0; k <= 14; k++) {
        let total = count * (k + 1);
        for (let i = at; i < at + count; i++) total += u[i] >>> k;
        if (total < bestBits) { bestBits = total; bestK = k; }
      }
      params.push([bestK, count]);
      bits += 4 + bestBits;
      at += count;
    }
    if (!rice || bits < rice.bits) rice = { bits, po, params };
  }
  if (rice && rice.bits < best.bits) {
    best = {
      bits: rice.bits,
      write: (w) => {
        w.write((0x08 | order) << 1, 8);
        for (let i = 0; i < order; i++) w.write(x[i], bps);
        w.write(0, 2);
        w.write(rice.po, 4);
        let at = 0;
        for (const [k, count] of rice.params) {
          w.write(k, 4);
          for (let i = at; i < at + count; i++) {
            w.zeros(u[i] >>> k);
            w.write((1 << k) | (u[i] & ((1 << k) - 1)), k + 1);
          }
          at += count;
        }
      }
    };
  }
  return best;
}

function encodeFlacFrame(left, right, number) {
  const n = left.length;
  const mid = new Int32Array(n);
  const side = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    mid[i] = (left[i] + right[i]) >> 1;
    side[i] = left[i] - right[i];
  }
  const L = planSubframe(left, 16), R = planSubframe(right, 16);
  const M = planSubframe(mid, 16), S = planSubframe(side, 17);
  // [channel assignment code, first subframe, second subframe]
  const [code, a, b] = [[1, L, R], [8, L, S], [9, S, R], [10, M, S]]
    .reduce((p, q) => (q[1].bits + q[2].bits < p[1].bits + p[2].bits ? q : p));

  const w = new BitWriter(n * 6 + 64);
  w.write(0xfff8, 16);
  w.write(n === FLAC_BLOCK ? 0x0c : 0x07, 4);
  w.write(0x09, 4);                // 44.1 kHz
  w.write(code, 4);
  w.write(0x08, 4);                // 16 bits per sample
  if (number < 0x80) {             // frame number, coded like UTF-8
    w.write(number, 8);
  } else {
    let bytes = 2;
    while (number >= 2 ** (5 * bytes + 1)) bytes++;
    w.write(((0xff << (8 - bytes)) & 0xff) | (number >>> (6 * (bytes - 1))), 8);
    for (let i = bytes - 2; i >= 0; i--) w.write(0x80 | ((number >>> (6 * i)) & 0x3f), 8);
  }
  if (n !== FLAC_BLOCK) w.write(n - 1, 16);
  let c8 = 0;
  for (let i = 0; i < w.len; i++) c8 = CRC8[c8 ^ w.buf[i]];
  w.write(c8, 8);
  a.write(w);
  b.write(w);
  w.align();
  let c16 = 0;
  for (let i = 0; i < w.len; i++) c16 = ((c16 << 8) ^ CRC16[(c16 >>> 8) ^ w.buf[i]]) & 0xffff;
  w.write(c16, 16);
  return w.buf.slice(0, w.len);
}

async function encodeFlac(audioBuffer, onProgress) {
  if (audioBuffer.sampleRate !== 44100) throw new Error('FLAC export expects 44.1 kHz audio.');
  const [left, right] = channelsOf(audioBuffer);
  const total = left.length;

  const head = new BitWriter(42);
  for (const ch of 'fLaC') head.write(ch.charCodeAt(0), 8);
  head.write(0x80, 8);             // STREAMINFO, the only metadata block
  head.write(34, 24);
  head.write(FLAC_BLOCK, 16);
  head.write(FLAC_BLOCK, 16);
  head.write(0, 24);               // frame sizes: not stated
  head.write(0, 24);
  head.write(44100, 20);
  head.write(1, 3);                // two channels
  head.write(15, 5);               // 16 bits
  head.write(0, 4);                // total samples, top 4 of 36 bits
  head.write(total >>> 16, 16);
  head.write(total & 0xffff, 16);
  for (let i = 0; i < 16; i++) head.write(0, 8); // MD5: not computed

  const parts = [head.buf.slice(0, head.len)];
  for (let i = 0, f = 0; i < total; i += FLAC_BLOCK, f++) {
    parts.push(encodeFlacFrame(left.subarray(i, i + FLAC_BLOCK), right.subarray(i, i + FLAC_BLOCK), f));
    if (f % 40 === 39) {
      if (onProgress) onProgress(i / total);
      await pause();
    }
  }
  return concat(parts);
}

window.SimpleJamEncoders = { encodeMp3, encodeFlac, MP3_KBPS };
})();
