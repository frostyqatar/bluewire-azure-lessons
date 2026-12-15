/* Tiny tween manager (V-09): state-change animation + camera glides. */
export const ease = {
  linear: (t) => t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inCubic: (t) => t * t * t,
  outBack: (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
};

export function createTweens() {
  const list = new Set();
  const add = ({ duration = 500, delay = 0, easing = ease.inOutCubic, onUpdate, onComplete }) => {
    const t = { start: performance.now() + delay, duration: Math.max(1, duration), easing, onUpdate, onComplete, done: false,
      cancel() { t.done = true; list.delete(t); } };
    list.add(t);
    return t;
  };
  const update = (now = performance.now()) => {
    for (const t of [...list]) {
      if (now < t.start) continue;
      const raw = Math.min(1, (now - t.start) / t.duration);
      t.onUpdate?.(t.easing(raw), raw);
      if (raw >= 1) { list.delete(t); t.done = true; t.onComplete?.(); }
    }
  };
  return { add, update, get active() { return list.size > 0; } };
}
