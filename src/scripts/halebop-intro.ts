// The animated "halebop presents" logo on the home page: the release intro
// (design/intro/, draft 4) without its fade-out. It plays once on the first
// visit, then stays still; clicking it plays it again, with sound.
import { GLYPHS, LX, WW, SUB, SMALL, COLORS } from '../lib/halebop-logo';

const S = 2;            // the word at 2x, as on the Neo Geo screen
const W = WW * S, H = 72; // canvas size in screen pixels: just the word, so it lines up with the text
const BX = Math.round((W - WW * S) / 2), BY = 8;
const LEN = 2000;
const PENTA = [330, 392, 440, 523, 587, 659, 784];
const SEEN = 'halebop-intro-seen';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const cop = (n: number) => COLORS.copper[((Math.floor(n) % COLORS.copper.length) + COLORS.copper.length) % COLORS.copper.length];

function draw(ctx: CanvasRenderingContext2D, t: number) {
  ctx.clearRect(0, 0, W, H);
  if (t < 150) return;
  const rev = (t - 200) / 8, settle = clamp((t - 1100) / 250), ph = t / 45;
  GLYPHS.forEach((g, i) => {
    for (let py = 0; py < 16; py++) for (let px = 0; px < g[py].length; px++) {
      if (g[py][px] !== '#') continue;
      const gx = LX[i] + px;
      if (gx > rev) continue;
      let c = COLORS.white;
      if (settle < 1) { c = cop(py * 0.9 + gx * 0.15 - ph); if (settle > 0 && Math.random() < settle) c = COLORS.white; }
      ctx.fillStyle = c; ctx.fillRect(BX + gx * S, BY + py * S, S, S);
    }
  });
  const bw = Math.round((W / 2) * easeOut(clamp((t - 200) / 600)) * (1 - settle));
  if (bw > 0) for (const [y, off] of [[BY - 6, 0], [BY + 34, 3]]) for (let x = -bw; x < bw; x += 2) {
    ctx.fillStyle = cop(x / 6 - ph + off); ctx.fillRect(W / 2 + x, y, 2, 2);
  }
  if (t > 1500) {
    const k = 0.05 + 0.95 * easeOut(clamp((t - 1500) / 320));
    ctx.fillStyle = t < 1900 ? '#ffffff' : COLORS.yellow;
    const sp = 4, w = SUB.length * (5 + sp) - sp, cy = BY + 48;
    [...SUB].forEach((ch, i) => {
      const g = SMALL[ch], x0 = W / 2 + (i * (5 + sp) - w / 2) * k, y0 = cy - 3.5 * k;
      for (let py = 0; py < 7; py++) {
        const ry = Math.floor(y0 + py * k), rh = Math.floor(y0 + (py + 1) * k) - ry; if (rh <= 0) continue;
        for (let px = 0; px < 5; px++) {
          if (g[py][px] !== '#') continue;
          const rx = Math.floor(x0 + px * k), rw = Math.floor(x0 + (px + 1) * k) - rx;
          if (rw > 0) ctx.fillRect(rx, ry, rw, rh);
        }
      }
    });
  }
}

// ---- sound (only after a click) ----
let ac: AudioContext | undefined, out: GainNode, nb: AudioBuffer | undefined;
function audio() {
  if (ac) return;
  ac = new AudioContext();
  const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
  out = ac.createGain(); out.gain.value = 0.8; out.connect(comp);
  const d = ac.createDelay(); d.delayTime.value = 0.13;
  const fb = ac.createGain(); fb.gain.value = 0.28;
  const wet = ac.createGain(); wet.gain.value = 0.22;
  out.connect(d); d.connect(fb); fb.connect(d); d.connect(wet); wet.connect(comp);
}
function env(g: GainNode, t: number, a: number, peak: number, d: number) {
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone(t: number, type: OscillatorType, f0: number, f1: number, glide: number, a: number, v: number, d: number) {
  const o = ac!.createOscillator(), g = ac!.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + glide);
  env(g, t, a, v, d); o.connect(g).connect(out); o.start(t); o.stop(t + a + d + 0.1);
}
function noise(t: number, f0: number, f1: number, dur: number, v: number, kind: BiquadFilterType) {
  if (!nb) { nb = ac!.createBuffer(1, ac!.sampleRate, ac!.sampleRate); const c = nb.getChannelData(0); for (let i = 0; i < c.length; i++) c[i] = Math.random() * 2 - 1; }
  const s = ac!.createBufferSource(), f = ac!.createBiquadFilter(), g = ac!.createGain();
  s.buffer = nb; f.type = kind; f.Q.value = kind === 'bandpass' ? 9 : 1;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, dur * 0.6, v, dur * 0.5); s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + dur * 1.2);
}
function sounds(t0: number) {
  GLYPHS.forEach((_, i) => { const t = t0 + (200 + LX[i] * 8) / 1000, f = PENTA[i]; tone(t, 'sine', f * 2.2, f, 0.045, 0.004, 0.5, 0.17); });
  noise(t0 + 1.05, 2500, 9000, 0.4, 0.05, 'bandpass');
  tone(t0 + 1.4, 'sine', 1568, 1568, 0.01, 0.005, 0.08, 0.7);
  tone(t0 + 1.5, 'sine', 70, 420, 0.32, 0.27, 0.3, 0.12);
  noise(t0 + 1.5, 300, 4000, 0.32, 0.06, 'lowpass');
  tone(t0 + 1.82, 'sine', 262 * 2.2, 262, 0.045, 0.004, 0.45, 0.17);
}

export function mount(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  let raf = 0;
  const play = (withSound: boolean) => {
    let lead = 0;
    if (withSound) { audio(); ac!.resume(); lead = 0.06; sounds(ac!.currentTime + lead); }
    const start = performance.now() + lead * 1000;
    cancelAnimationFrame(raf);
    const frame = (now: number) => {
      const t = now - start;
      draw(ctx, Math.max(0, Math.min(t, LEN)));
      if (t < LEN) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seen = false;
  try { seen = localStorage.getItem(SEEN) === '1'; localStorage.setItem(SEEN, '1'); } catch {}
  if (seen || still) draw(ctx, LEN); else play(false);
  canvas.closest('button')?.addEventListener('click', () => play(true));
}
