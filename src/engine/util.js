/* Small shared helpers (no dependencies). */

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const round = (v, p = 2) => Math.round(v * 10 ** p) / 10 ** p;

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Escape text but keep <b>, <i>, <code>, <span class="..."> the lesson author wrote. */
export const rich = (s) => String(s ?? '');

export const cx = (...parts) => parts.flat().filter(Boolean).join(' ');

export const ease = {
  outCubic: (t) => 1 - (1 - t) ** 3,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
};

export const bez = (a, m, b, t) => (1 - t) ** 2 * a + 2 * (1 - t) * t * m + t ** 2 * b;

export const prefersReducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const store = {
  get(key, fallback) {
    try { const raw = localStorage.getItem('bw:' + key); return raw == null ? fallback : JSON.parse(raw); } catch { return fallback; }
  },
  set(key, val) {
    try { localStorage.setItem('bw:' + key, JSON.stringify(val)); } catch { /* ignore */ }
  },
};

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

/** Text width estimate for layout before fonts settle (px). */
export const estimateW = (text, per = 6.6, pad = 24) => Math.ceil(String(text).length * per + pad);
