// The animated "halebop" logo on the home page: the release intro
// (design/intro/, draft 4) without the "presents" line and the fade-out. It plays once each time the home page opens,
// without sound; clicking it plays it again.
import { GLYPHS, LX, WW, COLORS } from '../lib/halebop-logo';

const S = 2;            // the word at 2x, as on the Neo Geo screen
const W = WW * S, H = 46; // canvas size in screen pixels: just the word, so it lines up with the text
const BX = Math.round((W - WW * S) / 2), BY = 8;
const LEN = 1500;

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
}

export function mount(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  let raf = 0;
  const play = () => {
    const start = performance.now();
    cancelAnimationFrame(raf);
    const frame = (now: number) => {
      const t = now - start;
      draw(ctx, Math.max(0, Math.min(t, LEN)));
      if (t < LEN) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) draw(ctx, LEN);
  else play();
  canvas.closest('button')?.addEventListener('click', play);
}
