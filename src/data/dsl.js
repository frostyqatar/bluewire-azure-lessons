/* Tiny authoring helpers shared by all lesson data files. */

export const N = (id, label, kind, col, row, sub, info) => ({ id, label, kind, col, row, sub, info });
export const E = (a, b) => [a, b];
export const Z = (label, c0, r0, c1, r1, tone = 'slate') => ({ label, c0, r0, c1, r1, tone });
export const S = (t, tag, say, o = {}) => ({ t, tag, say, ...o });
export const R = (name, pri, action, sub, when) => ({ name, pri, action, sub, when });
export const RQ = (label, attrs, o = {}) => ({ label, attrs, ...o });
export const Q = (ask, opts, a, why) => ({ ask, opts, a, why });
export const SC = (t, q, opts, a, why, o = {}) => ({ t, q, opts, a, why, ...o });
export const ORD = (t, q, items, why, o = {}) => ({ t, q, items, why, type: 'order', ...o });
export const F = (id, label, options, value = options[0]) => ({ id, label, type: 'select', options, value: Array.isArray(value) ? value[0] : value });
export const RG = (id, label, min, max, step, value, unit) => ({ id, label, type: 'range', min, max, step, value, unit });
export const TG = (id, label, value) => ({ id, label, type: 'toggle', value });
export const note = (html, tone = '') => `<div class="fnote${tone ? ' ' + tone : ''}">${html}</div>`;

/* ---------- calc viz builders ---------- */
export function bars(rows) {
  // rows: [label, value, max, tone?, rightText?]
  return `<div class="bars">${rows.map(([label, value, max, tone, right]) => `<div class="bar-row"><span>${label}</span><div class="bar-track"><div class="bar-fill${tone ? ' tone-' + tone : ''}" style="width:${Math.max(0, Math.min(100, (value / (max || 1)) * 100)).toFixed(1)}%"></div></div><b>${right ?? value}</b></div>`).join('')}</div>`;
}
export function blocks(title, items) {
  // items: [title, sub, tone?]
  return `<div class="blk-wrap">${title ? `<div class="blk-title">${title}</div>` : ''}<div class="blk-row">${items.map(([t, s, tone]) => `<div class="blk${tone ? ' tone-' + tone : ''}"><b>${t}</b><span>${s || ''}</span></div>`).join('')}</div></div>`;
}

/* ---------- IPv4 / CIDR helpers ---------- */
export function ipToInt(ip) {
  const p = String(ip).trim().split('.');
  if (p.length !== 4 || p.some((o) => !/^\d{1,3}$/.test(o) || Number(o) > 255)) return null;
  return p.reduce((a, o) => ((a << 8) + Number(o)) >>> 0, 0);
}
export function intToIp(n) {
  return [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
}
export function parseCidr(s) {
  const m = String(s).trim().match(/^([\d.]+)\/(\d{1,2})$/);
  if (!m) return { error: 'Use a.b.c.d/prefix, e.g. 10.0.1.0/24' };
  const ip = ipToInt(m[1]);
  const prefix = Number(m[2]);
  if (ip == null) return { error: 'Each octet must be 0–255' };
  if (prefix > 32) return { error: 'Prefix must be 0–32' };
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const netInt = (ip & mask) >>> 0;
  const size = 2 ** (32 - prefix);
  const bcInt = (netInt + size - 1) >>> 0;
  return {
    prefix, mask: intToIp(mask), size, hosts: Math.max(0, size - 2), azureHosts: Math.max(0, size - 5),
    network: intToIp(netInt), broadcast: intToIp(bcInt), netInt, bcInt,
    first: intToIp(size <= 2 ? netInt : netInt + 1), last: intToIp(size <= 2 ? bcInt : bcInt - 1),
    azFirst: intToIp(Math.min(0xffffffff, netInt + 4)), azLast: intToIp(bcInt),
    hostBits: 32 - prefix, wildcard: intToIp(~mask >>> 0),
  };
}
export function cidrViz(ip, prefix, text) {
  const n = typeof ip === 'number' ? ip : ipToInt(ip);
  if (n == null) return '';
  const bits = (n >>> 0).toString(2).padStart(32, '0');
  const octs = [0, 1, 2, 3].map((o) => `<span class="bits-oct">${[...bits.slice(o * 8, o * 8 + 8)].map((b, i) => {
    const idx = o * 8 + i;
    return `<span class="bit ${idx < prefix ? 'net' : 'host'}">${b}</span>`;
  }).join('')}</span>`).join('');
  return `<div class="bits"><div class="bits-row">${octs}</div><div class="bits-legend"><span><i class="net"></i>network bits · ${prefix}</span><span><i class="host"></i>host bits · ${32 - prefix}</span></div>${text ? `<div class="bits-note">${text}</div>` : ''}</div>`;
}

/** CIDR overlap test for two CIDR strings. */
export function overlap(a, b) {
  const A = parseCidr(a), B = parseCidr(b);
  if (A.error || B.error) return false;
  return A.netInt <= B.bcInt && B.netInt <= A.bcInt;
}
