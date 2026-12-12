// YM2610 ADPCM encoders: a port of ngdevkit's tools/adpcmtool.py (LGPL-3.0+, Damien Ciabrini), giving the same nibbles.
// Both pad the input to a whole number of 512-sample blocks (the YM2610 plays 256-byte units) and pack 2 nibbles a byte, high first.

const A_STEP = [
  16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209,
  230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552,
];
const A_ADJ = [-1, -1, -1, -1, 2, 5, 7, 9];
const B_SCALE = [57, 57, 57, 57, 77, 102, 128, 153];

function padded(n: number): number {
  return Math.ceil(n / 512) * 512;
}

/** ADPCM-A (12-bit samples, taken from the top of the 16-bit ones) -> packed bytes */
export function encodeAdpcmA(pcm16: Int16Array): Uint8Array {
  const n = padded(pcm16.length);
  const out = new Uint8Array(n / 2);
  let prev = 0, idx = 0;
  for (let i = 0; i < n; i++) {
    const s12 = i < pcm16.length ? pcm16[i] >> 4 : 0;
    let diff = s12 - prev;
    const sign = diff < 0 ? 8 : 0;
    diff = Math.abs(diff);
    let th = A_STEP[idx], mag = 0;
    if (diff >= th) { mag |= 4; diff -= th; }
    th >>= 1;
    if (diff >= th) { mag |= 2; diff -= th; }
    th >>= 1;
    if (diff >= th) mag |= 1;
    // decode, as the chip will: the encoder tracks the decoder's state
    let q = ((2 * mag + 1) * A_STEP[idx]) >> 3;
    if (sign) q = -q;
    prev = Math.max(-2048, Math.min(prev + q, 2047));
    idx = Math.max(0, Math.min(idx + A_ADJ[mag], 48));
    const nib = sign | mag;
    out[i >> 1] |= i & 1 ? nib : nib << 4;
  }
  return out;
}

/** ADPCM-B (16-bit samples) -> packed bytes */
export function encodeAdpcmB(pcm16: Int16Array): Uint8Array {
  const n = padded(pcm16.length);
  const out = new Uint8Array(n / 2);
  let prev = 0, step = 127;
  for (let i = 0; i < n; i++) {
    const s = i < pcm16.length ? pcm16[i] : 0;
    const diff = s - prev;
    // (|diff| << 16) // (step << 14), exact in doubles (< 2^33)
    const mag = Math.min(Math.floor((Math.abs(diff) * 65536) / (step * 16384)), 7);
    const sign = diff < 0 ? 8 : 0;
    let q = ((2 * mag + 1) * step) >> 3;
    if (sign) q = -q;
    prev = Math.max(-32768, Math.min(prev + q, 32767));
    step = Math.max(127, Math.min((step * B_SCALE[mag]) >> 6, 24576));
    const nib = sign | mag;
    out[i >> 1] |= i & 1 ? nib : nib << 4;
  }
  return out;
}
