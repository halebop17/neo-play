// Resampling as scipy.signal does it (scipy 1.18): resample_poly (Kaiser-windowed FIR, polyphase) and resample (FFT), so a JS build
// gives the same samples as the Python build tools, to within float rounding (the last bits can differ: libm, FMA, FFT order).

// ---------------------------------------------------------------- resample_poly(x, up, down), window ('kaiser', 5.0), padtype 'constant'

// cephes i0, Chebyshev coefficients for 0 <= x <= 8 (numpy _i0A; scipy.special.i0 uses the same)
const I0A = [
  -4.4153416464793393795e-18, 3.33079451882223809783e-17, -2.43127984654795469359e-16, 1.71539128555513303061e-15,
  -1.16853328779934516808e-14, 7.67618549860493561688e-14, -4.8564467831119294609e-13, 2.95505266312963983461e-12,
  -1.72682629144155570723e-11, 9.67580903537323691224e-11, -5.18979560163526290666e-10, 2.65982372468238665035e-9,
  -1.30002500998624804212e-8, 6.04699502254191894932e-8, -2.67079385394061173391e-7, 1.11738753912010371815e-6,
  -4.41673835845875056359e-6, 1.64484480707288970893e-5, -5.75419501008210370398e-5, 1.88502885095841655729e-4,
  -5.76375574538582365885e-4, 1.63947561694133579842e-3, -4.3243099950505759443e-3, 1.05464603945949983183e-2,
  -2.37374148058994688156e-2, 4.93052842396707084878e-2, -9.4901097048047644421e-2, 1.71620901522208775349e-1,
  -3.04682672343198398683e-1, 6.76795274409476084995e-1,
];

function i0(x: number): number {
  if (x < 0) x = -x;
  if (x > 8) throw new Error('i0: only 0..8 is needed here');
  const y = x / 2 - 2;
  let b0 = I0A[0], b1 = 0, b2 = 0;
  for (let i = 1; i < I0A.length; i++) {
    b2 = b1;
    b1 = b0;
    b0 = y * b1 - b2 + I0A[i];
  }
  return Math.exp(x) * (0.5 * (b0 - b2));
}

// numpy's pairwise summation (add.reduce on a contiguous float64 array)
function pairwiseSum(a: Float64Array, off: number, n: number): number {
  if (n < 8) {
    let s = -0;
    for (let i = 0; i < n; i++) s += a[off + i];
    return s;
  }
  if (n <= 128) {
    const r = [a[off], a[off + 1], a[off + 2], a[off + 3], a[off + 4], a[off + 5], a[off + 6], a[off + 7]];
    let i = 8;
    for (; i < n - (n % 8); i += 8) for (let k = 0; k < 8; k++) r[k] += a[off + i + k];
    let s = (r[0] + r[1] + (r[2] + r[3])) + (r[4] + r[5] + (r[6] + r[7]));
    for (; i < n; i++) s += a[off + i];
    return s;
  }
  let n2 = Math.floor(n / 2);
  n2 -= n2 % 8;
  return pairwiseSum(a, off, n2) + pairwiseSum(a, off + n2, n - n2);
}

/** scipy.signal.firwin(numtaps, cutoff, window=('kaiser', beta)): a low-pass filter, scaled to 1 at DC */
function firwinKaiser(numtaps: number, cutoff: number, beta: number): Float64Array {
  const alpha = 0.5 * (numtaps - 1);
  const h = new Float64Array(numtaps);
  const i0b = i0(beta);
  for (let i = 0; i < numtaps; i++) {
    const m = i - alpha;
    const x = cutoff * m;
    const y = Math.PI * (x === 0 ? 1e-20 : x);
    const r = (i - alpha) / alpha;
    const win = i0(beta * Math.sqrt(1 - r * r)) / i0b;
    h[i] = cutoff * (Math.sin(y) / y) * win;
  }
  const s = pairwiseSum(h, 0, numtaps);
  for (let i = 0; i < numtaps; i++) h[i] /= s;
  return h;
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

const filters = new Map<string, Float64Array>();

/** scipy.signal.resample_poly(x, up, down) */
export function resamplePoly(x: Float64Array, up: number, down: number): Float64Array {
  const g = gcd(up, down);
  up /= g;
  down /= g;
  if (up === 1 && down === 1) return x.slice();
  const nIn = x.length;
  const nOut = Math.ceil((nIn * up) / down);
  const maxRate = Math.max(up, down);
  const halfLen = 10 * maxRate;
  const key = `${up}/${down}`;
  let h0 = filters.get(key);
  if (!h0) {                                              // the design is the slow part (up to millions of taps): keep it
    h0 = firwinKaiser(2 * halfLen + 1, 1 / maxRate, 5.0);
    for (let i = 0; i < h0.length; i++) h0[i] *= up;
    filters.set(key, h0);
  }
  const preZeros = down - (halfLen % down);
  const preRemove = Math.floor((halfLen + preZeros) / down);
  const outputLen = (lenH: number) => Math.floor(((nIn - 1) * up + lenH - 1) / down) + 1;
  let postZeros = 0;
  while (outputLen(h0.length + preZeros + postZeros) < nOut + preRemove) postZeros++;
  // upfirdn's layout: the padded filter, split into `up` phases, each reversed
  const lenH = preZeros + h0.length + postZeros;
  const perPhase = Math.ceil(lenH / up);
  const hf = new Float64Array(perPhase * up);
  for (let k = 0; k < h0.length; k++) {
    const j = preZeros + k;                                // index in the padded filter
    const phase = j % up, row = Math.floor(j / up);
    hf[phase * perPhase + (perPhase - 1 - row)] = h0[k];
  }
  // output n uses input x[xi - perPhase + 1 .. xi], xi = floor(n * down / up), phase (n * down) % up, summed oldest first (as upfirdn)
  const y = new Float64Array(nOut);
  for (let o = 0; o < nOut; o++) {
    const n = o + preRemove;
    const total = n * down;
    const xi = Math.floor(total / up);
    const t = total - xi * up;
    let hIdx = t * perPhase;
    let k = xi - perPhase + 1;
    if (k < 0) { hIdx -= k; k = 0; }
    const kEnd = Math.min(xi, nIn - 1);
    let acc = 0;
    for (; k <= kEnd; k++, hIdx++) acc += x[k] * hf[hIdx];
    y[o] = acc;
  }
  return y;
}

// ---------------------------------------------------------------- resample(x, num): FFT method, real input, no window

// in-place radix-2 complex FFT (n a power of two); sign -1 forward, +1 inverse (unscaled)
function fft2(re: Float64Array, im: Float64Array, sign: number, cos: Float64Array, sin: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, stride = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * stride], wi = sign * sin[k * stride];
        const a = i + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
    }
  }
}

function twiddles(n: number): [Float64Array, Float64Array] {
  const c = new Float64Array(n / 2), s = new Float64Array(n / 2);
  for (let k = 0; k < n / 2; k++) {
    c[k] = Math.cos((2 * Math.PI * k) / n);
    s[k] = Math.sin((2 * Math.PI * k) / n);
  }
  return [c, s];
}

/** complex DFT of any length (Bluestein), sign -1 forward, +1 inverse (unscaled); replaces re / im */
function dft(re: Float64Array, im: Float64Array, sign: number): void {
  const n = re.length;
  let m = 1;
  while (m < 2 * n - 1) m <<= 1;
  const [tc, ts] = twiddles(m);
  if (m === n) { fft2(re, im, sign, tc, ts); return; }
  // chirp w_k = exp(sign * i * pi * k^2 / n), k^2 reduced mod 2n exactly
  const wr = new Float64Array(n), wi = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const a = (Math.PI * ((k * k) % (2 * n))) / n;
    wr[k] = Math.cos(a);
    wi[k] = sign * Math.sin(a);
  }
  const ar = new Float64Array(m), ai = new Float64Array(m);
  for (let k = 0; k < n; k++) {                          // a_k = x_k * w_k
    ar[k] = re[k] * wr[k] - im[k] * wi[k];
    ai[k] = re[k] * wi[k] + im[k] * wr[k];
  }
  const br = new Float64Array(m), bi = new Float64Array(m);
  br[0] = wr[0]; bi[0] = -wi[0];                         // b_k = conj(w_k), symmetric
  for (let k = 1; k < n; k++) {
    br[k] = br[m - k] = wr[k];
    bi[k] = bi[m - k] = -wi[k];
  }
  fft2(ar, ai, -1, tc, ts);
  fft2(br, bi, -1, tc, ts);
  for (let k = 0; k < m; k++) {
    const r = ar[k] * br[k] - ai[k] * bi[k];
    ai[k] = ar[k] * bi[k] + ai[k] * br[k];
    ar[k] = r;
  }
  fft2(ar, ai, 1, tc, ts);
  for (let k = 0; k < n; k++) {                          // X_k = w_k * conv_k / m
    const cr = ar[k] / m, ci = ai[k] / m;
    re[k] = cr * wr[k] - ci * wi[k];
    im[k] = cr * wi[k] + ci * wr[k];
  }
}

/** scipy.signal.resample(x, num) for real x */
export function resampleFFT(x: Float64Array, num: number): Float64Array {
  const nx = x.length;
  const sFac = nx / num;
  const m = Math.min(num, nx);
  const m2 = Math.floor(m / 2) + 1;
  const re = Float64Array.from(x), im = new Float64Array(nx);
  dft(re, im, -1);                                       // rfft: bins 0 .. nx/2 of this
  const Xr = new Float64Array(m2), Xi = new Float64Array(m2);
  for (let k = 0; k < m2; k++) { Xr[k] = re[k] / sFac; Xi[k] = im[k] / sFac; }
  if (m % 2 === 0 && num !== nx) {                       // the unpaired bin at m / 2
    const f = num < nx ? 2 : 0.5;
    Xr[m / 2] *= f; Xi[m / 2] *= f;
  }
  // irfft(X, n=num): the Hermitian spectrum of length num (bins past X are 0; DC and Nyquist imaginary parts ignored)
  const yr = new Float64Array(num), yi = new Float64Array(num);
  const bins = Math.min(m2, Math.floor(num / 2) + 1);
  yr[0] = Xr[0];
  for (let k = 1; k < bins; k++) {
    if (num % 2 === 0 && k === num / 2) { yr[k] = Xr[k]; continue; }
    yr[k] = Xr[k]; yi[k] = Xi[k];
    yr[num - k] = Xr[k]; yi[num - k] = -Xi[k];
  }
  dft(yr, yi, 1);
  for (let k = 0; k < num; k++) yr[k] /= num;
  return yr;
}

/** numpy round (half to even), clipped to int16 */
export function toInt16(y: Float64Array): Int16Array {
  const out = new Int16Array(y.length);
  for (let i = 0; i < y.length; i++) {
    const v = y[i];
    let r = Math.round(v);
    if (r - v === 0.5 && r % 2 !== 0) r -= 1;              // a tie: Math.round went up, numpy goes to the even neighbour
    out[i] = r < -32768 ? -32768 : r > 32767 ? 32767 : r;
  }
  return out;
}
