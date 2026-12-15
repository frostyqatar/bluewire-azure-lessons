/*
 * flow.js — compiles a "flow" lesson (a request or packet moving through an
 * Azure topology) into Stage frames + side-panel data.
 *
 * Spec: { nodes:[N(...)], edges:[E(a,b)], zones:[Z(...)], steps:[...], cases?:[...] }
 * Step: { t, tag, say, at, pkt, pktTone, ok, bad, warn, spot, off,
 *         okEdges, badEdges, badges, badgeTone, callout, kv, code, q }
 */

import { kindOf } from './icons.js';
import { esc } from './util.js';

export const GRID = { CELL_W: 214, CELL_H: 118, NODE_W: 178, NODE_H: 64, PAD: 46 };

export function flowCases(lesson) {
  return [
    { ...lesson, label: lesson.caseLabel || 'Base case' },
    ...(lesson.cases || []).map((c) => ({ ...lesson, ...c })),
  ];
}

const list = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

function edgeKey(a, b) { return `${a}>${b}`; }

function normEdges(edges) {
  return (edges || [])
    .map((e) => (Array.isArray(e) ? { a: e[0], b: e[1] } : e))
    .filter((e) => e && e.a && e.b);
}

function anchorPoint(r, towards) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const dx = towards.x - cx, dy = towards.y - cy;
  const gap = 7;
  const tx = dx ? (r.w / 2 + gap) / Math.abs(dx) : Infinity;
  const ty = dy ? (r.h / 2 + gap) / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty, 1);
  return { x: cx + dx * t, y: cy + dy * t };
}

function curve(a, b) {
  const A = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const B = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const s = anchorPoint(a, B), e = anchorPoint(b, A);
  const dx = e.x - s.x, dy = e.y - s.y;
  let c1, c2;
  if (Math.abs(dx) >= Math.abs(dy)) {
    c1 = { x: s.x + dx * 0.45, y: s.y }; c2 = { x: e.x - dx * 0.45, y: e.y };
  } else {
    c1 = { x: s.x, y: s.y + dy * 0.45 }; c2 = { x: e.x, y: e.y - dy * 0.45 };
  }
  return `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${e.x.toFixed(1)} ${e.y.toFixed(1)}`;
}

export function compileFlow(spec) {
  const { CELL_W, CELL_H, NODE_W, NODE_H, PAD } = GRID;
  const nodesIn = (spec.nodes || []).filter(Boolean);
  const byId = new Map(nodesIn.map((n) => [n.id, n]));
  const posOf = (n) => ({ x: PAD + n.col * CELL_W, y: PAD + n.row * CELL_H, w: NODE_W, h: NODE_H });

  const zones = (spec.zones || []).map((z, i) => ({
    id: 'z' + i, label: z.label, tone: z.tone || 'slate',
    x: PAD + z.c0 * CELL_W - 18, y: PAD + z.r0 * CELL_H - 32,
    w: (z.c1 - z.c0) * CELL_W + NODE_W + 36, h: (z.r1 - z.r0) * CELL_H + NODE_H + 50,
  }));

  let maxX = 0, maxY = 0;
  nodesIn.forEach((n) => {
    const p = posOf(n);
    maxX = Math.max(maxX, p.x + p.w); maxY = Math.max(maxY, p.y + p.h);
  });
  zones.forEach((z) => { maxX = Math.max(maxX, z.x + z.w); maxY = Math.max(maxY, z.y + z.h); });
  const world = { w: maxX + PAD, h: maxY + PAD };

  const edgesIn = normEdges(spec.edges);
  const nodeInfo = {};
  nodesIn.forEach((n) => {
    const k = kindOf(n.kind);
    nodeInfo[n.id] = { id: n.id, label: n.label, sub: n.sub || '', glyph: k.glyph, tone: k.tone, info: n.info || null };
  });

  const frames = [];
  let prevAt = null;
  let pktLabel = null;

  (spec.steps || []).forEach((st, i) => {
    const at = st.at !== undefined ? st.at : prevAt;
    if (st.pkt !== undefined) pktLabel = st.pkt || null;
    else if (st.pkt === null) pktLabel = null;

    const ok = new Set(list(st.ok));
    const bad = new Set(list(st.bad));
    const warn = new Set(list(st.warn));
    const spot = new Set(list(st.spot));
    const off = new Set(list(st.off));

    const statusOf = (id) => {
      if (bad.has(id)) return 'bad';
      if (warn.has(id)) return 'warn';
      if (spot.has(id)) return 'spot';
      if (ok.has(id)) return 'ok';
      if (off.has(id)) return 'off';
      return 'idle';
    };
    const litStatus = (id) => {
      const s = statusOf(id);
      return s === 'idle' ? 'ok' : s;
    };

    const litIds = new Set([...(st.okEdges ? [] : []), ...(ok), ...(spot)]);
    if (at && !bad.has(at) && !warn.has(at)) litIds.add(at);

    const travelKey = prevAt && at && prevAt !== at ? edgeKey(prevAt, at) : null;
    const revTravelKey = prevAt && at && prevAt !== at ? edgeKey(at, prevAt) : null;

    const edges = edgesIn.map((e) => {
      const k = edgeKey(e.a, e.b), kr = edgeKey(e.b, e.a);
      const explicitBad = (st.badEdges || []).includes(k) || (st.badEdges || []).includes(kr);
      const explicitOk = (st.okEdges || []).includes(k) || (st.okEdges || []).includes(kr);
      const isTravel = k === travelKey || k === revTravelKey;
      let status = 'idle';
      if (explicitBad) status = 'bad';
      else if (explicitOk) status = 'ok';
      else if (bad.has(e.a) || bad.has(e.b)) status = 'bad';
      else if ((off.has(e.a) && !litIds.has(e.a)) || (off.has(e.b) && !litIds.has(e.b))) status = 'off';
      else if (litIds.has(e.a) && litIds.has(e.b)) status = 'ok';
      else if (warn.has(e.a) || warn.has(e.b)) status = 'warn';
      if (isTravel && !explicitBad && !bad.has(e.a) && !bad.has(e.b)) status = 'ok';
      return {
        id: k, a: e.a, b: e.b, d: curve(posOf(byId.get(e.a)), posOf(byId.get(e.b))),
        status, lit: isTravel,
      };
    });

    const badgeTones = st.badgeTone || {};
    const badgeMap = st.badges || {};
    const nodes = nodesIn.map((n) => {
      const p = posOf(n);
      const k = kindOf(n.kind);
      const status = statusOf(n.id);
      const raw = badgeMap[n.id];
      const badges = list(raw).filter((b) => b != null).map((b) => {
        if (typeof b === 'object') return { text: b.text, tone: b.tone || 'info' };
        const tone = badgeTones[n.id] || (status === 'bad' ? 'bad' : status === 'ok' ? 'ok' : status === 'warn' ? 'warn' : 'info');
        return { text: String(b), tone };
      });
      return { id: n.id, kind: 'node', ...p, kindName: n.kind, glyph: k.glyph, obj: n.obj !== undefined ? n.obj : k.obj, tone: k.tone, label: n.label, sub: n.sub || '', status, badges };
    });

    const atNode = at ? byId.get(at) : null;
    let packet = null;
    if (atNode && pktLabel) {
      const p = posOf(atNode);
      const w = Math.ceil(String(pktLabel).length * 6.15) + 42;
      const h = 26;
      const status = statusOf(atNode.id);
      const tone = st.pktTone || (status === 'bad' ? 'bad' : status === 'ok' ? 'ok' : status === 'warn' ? 'warn' : 'info');
      packet = { x: p.x + p.w / 2 - w / 2, y: p.y - 34, w, h, label: pktLabel, tone };
    }

    const callouts = [];
    if (st.callout) {
      const c = st.callout;
      const target = byId.get(c.at || at);
      if (target) {
        const p = posOf(target);
        const w = Math.ceil(String(c.text).length * 6.6) + 22, h = 26;
        const side = c.side || 'b';
        let cx, cy, anchor;
        if (side === 'r') { cx = p.x + p.w + 16 + w / 2; cy = p.y + p.h / 2; anchor = { x: p.x + p.w, y: p.y + p.h / 2 }; }
        else if (side === 'l') { cx = p.x - 16 - w / 2; cy = p.y + p.h / 2; anchor = { x: p.x, y: p.y + p.h / 2 }; }
        else if (side === 't') { cx = p.x + p.w / 2; cy = p.y - 16 - h / 2; anchor = { x: p.x + p.w / 2, y: p.y }; }
        else { cx = p.x + p.w / 2; cy = p.y + p.h + 17 + h / 2; anchor = { x: p.x + p.w / 2, y: p.y + p.h }; }
        cx += c.dx || 0; cy += c.dy || 0;
        callouts.push({
          id: 'c' + i, x: cx - w / 2, y: cy - h / 2, w, h, text: c.text, tone: c.tone || 'ink',
          anchor: { x: anchor.x + (c.ax || 0), y: anchor.y + (c.ay || 0) }, delay: c.delay ?? 520,
        });
      }
    }

    frames.push({
      world, zones,
      edges,
      nodes,
      packet,
      callouts,
      side: {
        title: st.t || '',
        tag: st.tag || 'STEP',
        say: st.say || '',
        kv: st.kv || [],
        code: st.code || (i === (spec.steps || []).length - 1 ? spec.code || null : null),
        q: st.q || null,
        no: i + 1, total: (spec.steps || []).length,
      },
    });
    if (at) prevAt = at;
  });

  return { frames, world, nodeInfo, cases: flowCases(spec) };
}
