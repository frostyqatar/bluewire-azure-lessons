/*
 * stage.js — the world stage for Bluewire's spatial lessons.
 *
 * A frame is a declarative snapshot:
 *   { world:{w,h}, zones:[], edges:[], nodes:[], packet, callouts:[] }
 * Stage diffs frames by key and animates: nodes pop in, status lights change
 * (CSS transitions), the packet flies between nodes along an arc, callouts pop
 * with a dashed leader. The camera always fits the whole world.
 */

import { clamp, ease, bez, prefersReducedMotion, esc } from './util.js';
import { kindOf, objImg } from './icons.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STATUS = new Set(['idle', 'ok', 'bad', 'warn', 'spot', 'off']);

function nodeHtml(spec) {
  const badges = (spec.badges || []).map((b, i) => `<span class="badge tone-${b.tone || 'ink'}" style="--bd:${i * 70}ms">${esc(b.text)}</span>`).join('');
  if (spec.kind === 'rule') {
    return `<span class="an-pri">${esc(spec.pri)}</span>
      <span class="rf-txt"><b>${esc(spec.label)}</b><i>${esc(spec.sub || '')}</i></span>
      <span class="rf-act act-${spec.action || 'allow'}">${spec.action === 'deny' ? 'Deny' : spec.action === 'allow' ? 'Allow' : esc(spec.action || '')}</span>
      ${badges}`;
  }
  if (spec.kind === 'verdict') {
    return `<span class="vd-ico">${spec.icon || (spec.tone === 'bad' ? '✕' : spec.tone === 'ok' ? '✓' : '→')}</span>
      <span class="an-txt"><b>${esc(spec.label)}</b><i>${esc(spec.sub || '')}</i></span>${badges}`;
  }
  if (spec.html) return spec.html;
  const objName = spec.obj !== undefined ? spec.obj : kindOf(spec.kindName || '').obj;
  const glyph = objName
    ? `<span class="an-glyph has-obj tone-${spec.tone || 'slate'}">${objImg(objName)}</span>`
    : `<span class="an-glyph tone-${spec.tone || 'slate'}">${esc(spec.glyph || kindOf(spec.kindName).glyph)}</span>`;
  return `${glyph}
    <span class="an-txt"><b>${esc(spec.label)}</b>${spec.sub ? `<i>${esc(spec.sub)}</i>` : ''}</span>${badges}`;
}

function animClass(spec) {
  return ['an', `an--${spec.kind || 'node'}`, `st-${spec.status || 'idle'}`, spec.tone ? `tone-${spec.tone}` : ''].filter(Boolean).join(' ');
}

export class Stage {
  constructor(canvas, { onSelect, onFrame } = {}) {
    this.canvas = canvas;
    this.onSelect = onSelect || (() => {});
    this.onFrame = onFrame || (() => {});
    this.camEl = canvas.querySelector('.camera');
    this.worldEl = canvas.querySelector('.world');
    this.edgesG = canvas.querySelector('.edges');
    this.leadG = canvas.querySelector('.leaders');
    this.pktEl = canvas.querySelector('.pkt');
    this.nodes = new Map(); // id -> { el, spec, html }
    this.frame = null;
    this.prevFrame = null;
    this.lastArgs = null;
    this._anims = [];
    this._pktToken = 0;
    this.cam = { x: 0, y: 0, k: 1 };
    this.reduced = prefersReducedMotion();

    this.pktEl.addEventListener('animationend', () => this.pktEl.classList.remove('is-arrived', 'is-denied', 'is-bumped'));
    this.worldEl.addEventListener('click', (e) => {
      const n = e.target.closest('.an[data-id]');
      if (n) this.onSelect(n.dataset.id);
    });
    new ResizeObserver(() => this.fit(false)).observe(canvas);
  }

  size() {
    const r = this.canvas.getBoundingClientRect();
    return { w: r.width, h: r.height };
  }

  fit(animate = true) {
    if (!this.frame) return;
    const { w: vw, h: vh } = this.size();
    const { w, h } = this.frame.world;
    const cb = this.canvas.querySelector('.casebar');
    const cbH = cb ? Math.ceil(cb.getBoundingClientRect().height) : 0;
    const padX = 26, padT = Math.max(58, cbH + 28), padB = 26;
    const k = clamp(Math.min((vw - padX * 2) / w, (vh - padT - padB) / h), 0.3, 1.25);
    const target = { k, x: padX + (vw - padX * 2) / 2 - (w / 2) * k, y: padT + (vh - padT - padB) / 2 - (h / 2) * k };
    if (!animate || this.reduced) { this.cam = target; this.applyCam(); return; }
    const from = { ...this.cam };
    const t0 = performance.now();
    const dur = 420;
    const tick = (now) => {
      const t = clamp((now - t0) / dur, 0, 1);
      const e = ease.outCubic(t);
      this.cam = { k: from.k + (target.k - from.k) * e, x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e };
      this.applyCam();
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  applyCam() {
    this.camEl.style.transform = `translate(${this.cam.x}px, ${this.cam.y}px) scale(${this.cam.k})`;
  }

  _track(anim) {
    this._anims.push(anim);
    const drop = () => { this._anims = this._anims.filter((a) => a !== anim); };
    anim.onfinish = drop;
    anim.oncancel = drop;
    return anim;
  }

  clearAll() {
    for (const a of this._anims) { try { a.cancel(); } catch { /* noop */ } }
    this._anims = [];
    for (const [, rec] of this.nodes) rec.el.remove();
    this.nodes.clear();
    this.edgesG.innerHTML = '';
    this.leadG.innerHTML = '';
    this.pktEl.classList.remove('show', 'is-flying', 'is-arrived', 'is-denied', 'is-bumped');
    this.pktEl.style.opacity = '0';
    this.frame = null;
    this.lastArgs = null;
  }

  setFrame(frame, { instant = false, replay = false } = {}) {
    const reduced = instant || this.reduced;
    for (const a of this._anims) { try { a.cancel(); } catch { /* noop */ } }
    this._anims = [];
    const prev = this.prevFrame && !replay ? this.prevFrame : (replay ? this.lastArgs?.prev : null);
    const prevNodes = new Map((prev?.nodes || []).map((n) => [n.id, n]));

    /* ---- nodes ---- */
    const keep = new Set();
    (frame.nodes || []).forEach((spec, i) => {
      keep.add(spec.id);
      let rec = this.nodes.get(spec.id);
      const html = nodeHtml(spec);
      if (!rec) {
        const el = document.createElement('div');
        el.dataset.id = spec.id;
        el.className = animClass(spec);
        el.style.transform = `translate(${spec.x}px, ${spec.y}px)`;
        el.style.width = `${spec.w}px`;
        el.style.height = `${spec.h}px`;
        el.innerHTML = html;
        el.dataset.clickable = '1';
        this.worldEl.appendChild(el);
        rec = { el, spec, html };
        this.nodes.set(spec.id, rec);
        if (!reduced) {
          this._track(el.animate([
            { opacity: 0, transform: `translate(${spec.x}px, ${spec.y + 10}px) scale(.94)` },
            { opacity: 1, transform: `translate(${spec.x}px, ${spec.y}px) scale(1)` },
          ], { delay: 40 + i * 34, duration: 320, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'backwards' }));
        }
      } else {
        const cls = animClass(spec);
        if (rec.el.className !== cls) rec.el.className = cls;
        if (rec.html !== html) {
          rec.el.innerHTML = html;
          if (!reduced) {
            rec.el.classList.add('is-pulse');
            setTimeout(() => rec.el.classList.remove('is-pulse'), 520);
          }
        }
        rec.spec = spec;
        rec.html = html;
      }
      // selected ring (pinned node)
      rec.el.classList.toggle('is-pinned', !!frame.pinned && frame.pinned === spec.id);
    });
    for (const [id, rec] of [...this.nodes]) {
      if (keep.has(id)) continue;
      rec.el.remove();
      this.nodes.delete(id);
    }

    /* ---- zones ---- */
    this.worldEl.querySelectorAll('.zone').forEach((z) => z.remove());
    for (const z of [...(frame.zones || [])].reverse()) {
      const el = document.createElement('div');
      el.className = `zone tone-${z.tone || 'slate'}`;
      el.style.cssText = `transform:translate(${z.x}px,${z.y}px);width:${z.w}px;height:${z.h}px`;
      el.innerHTML = `<span>${esc(z.label)}</span>`;
      this.worldEl.prepend(el);
    }

    /* ---- edges ---- */
    let svg = '';
    for (const e of frame.edges || []) {
      svg += `<path class="edge st-${e.status || 'idle'}${e.lit ? ' is-lit' : ''}" d="${e.d}" marker-end="url(#arrow-${e.status || 'idle'})"/>`;
    }
    const markers = ['idle', 'ok', 'bad', 'warn', 'off'].map((s) => {
      const col = { idle: '#3b4d6b', ok: '#34d399', bad: '#fb7185', warn: '#fbbf24', off: '#1f2c42' }[s];
      return `<marker id="arrow-${s}" viewBox="0 0 10 10" refX="8.4" refY="5" markerWidth="6.2" markerHeight="6.2" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${col}"/></marker>`;
    }).join('');
    this.edgesG.innerHTML = `<defs>${markers}</defs>${svg}`;

    /* ---- packet ---- */
    this._pktToken += 1;
    const pk = frame.packet;
    const pEl = this.pktEl;
    if (!pk) {
      pEl.classList.remove('show', 'is-flying');
      pEl.style.opacity = '0';
    } else {
      pEl.className = `pkt tone-${pk.tone || 'info'}`;
      pEl.innerHTML = `<span class="pkt-ico"></span><span class="pkt-txt">${esc(pk.label || '')}</span>`;
      pEl.style.width = `${pk.w}px`;
      pEl.style.height = `${pk.h}px`;
      pEl.style.opacity = '1';
      const tx = pk.x, ty = pk.y;
      const prevPkt = prev?.packet;
      if (!prevPkt) {
        pEl.style.transform = `translate(${tx}px, ${ty}px)`;
        pEl.classList.add('show');
        if (!reduced) {
          pEl.classList.add('is-arrived');
          pEl.classList.remove('is-arrived');
          void pEl.offsetWidth;
          pEl.classList.add('is-arrived');
        }
      } else if (Math.abs(prevPkt.x - tx) > 1 || Math.abs(prevPkt.y - ty) > 1) {
        this._flyPacket(prevPkt, pk, reduced, replay || !prev);
      } else {
        pEl.style.transform = `translate(${tx}px, ${ty}px)`;
        if (pk.tone === 'bad' && (!reduced)) {
          pEl.classList.remove('is-denied'); void pEl.offsetWidth; pEl.classList.add('is-denied');
        }
      }
    }

    /* ---- callouts ---- */
    this.leadG.innerHTML = '';
    const calWrap = this.worldEl.querySelector('.callouts') || (() => { const d = document.createElement('div'); d.className = 'callouts'; this.worldEl.appendChild(d); return d; })();
    calWrap.innerHTML = '';
    for (const c of frame.callouts || []) {
      const el = document.createElement('div');
      el.className = `cal tone-${c.tone || 'ink'}`;
      el.style.cssText = `transform:translate(${c.x}px,${c.y}px);width:${c.w}px;height:${c.h}px`;
      el.textContent = c.text;
      calWrap.appendChild(el);
      if (!reduced) {
        this._track(el.animate([
          { opacity: 0, transform: `translate(${c.x}px, ${c.y + 5}px) scale(.84)` },
          { opacity: 1, transform: `translate(${c.x}px, ${c.y}px) scale(1)` },
        ], { delay: c.delay ?? 520, duration: 300, easing: 'cubic-bezier(.2,1.3,.35,1)', fill: 'backwards' }));
      }
      const a = c.anchor;
      const sx = clamp(a.x, c.x, c.x + c.w), sy = clamp(a.y, c.y, c.y + c.h);
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', `M ${sx.toFixed(1)} ${sy.toFixed(1)} L ${a.x.toFixed(1)} ${a.y.toFixed(1)}`);
      p.setAttribute('class', `cal-lead tone-${c.tone || 'ink'}`);
      if (!reduced) p.style.animationDelay = `${(c.delay ?? 520) - 80}ms`;
      this.leadG.appendChild(p);
    }

    this.prevFrame = frame;
    this.frame = frame;
    // lastArgs.prev must be the frame that was on screen before this render
    this.lastArgs = { frame, prev: prev || null };

    const first = !this._fitted;
    this._fitted = true;
    this.fit(!first && !reduced);
    this.onFrame(frame);
    return { endTime: pk && prev?.packet && (Math.abs(prev.packet.x - pk.x) > 1 || Math.abs(prev.packet.y - pk.y) > 1) ? 620 : 420 };
  }

  replay() {
    if (!this.lastArgs) return;
    this.prevFrame = this.lastArgs.prev;
    this.setFrame(this.lastArgs.frame, { replay: true });
  }

  _flyPacket(from, to, reduced, quiet) {
    const pEl = this.pktEl;
    const fx = from.x + from.w / 2, fy = from.y + from.h / 2;
    const tx = to.x + to.w / 2, ty = to.y + to.h / 2;
    if (reduced) { pEl.style.transform = `translate(${to.x}px, ${to.y}px)`; return; }
    const cx = (fx + tx) / 2, cy = Math.min(fy, ty) - 48;
    const token = this._pktToken;
    const dur = quiet ? 1 : 560;
    const t0 = performance.now();
    pEl.style.opacity = '0';
    const tick = (now) => {
      if (token !== this._pktToken) return;
      const t = clamp((now - t0) / dur, 0, 1);
      const e = ease.inOutCubic(t);
      const x = bez(fx, cx, tx, e), y = bez(fy, cy, ty, e);
      pEl.style.opacity = String(clamp(t * 6, 0, 1));
      pEl.style.transform = `translate(${x - to.w / 2}px, ${y - to.h / 2}px) scale(${0.86 + 0.14 * ease.outCubic(Math.min(1, t * 1.6)) + 0.05 * Math.sin(Math.PI * t)})`;
      pEl.classList.toggle('is-flying', t < 0.95);
      if (t < 1) requestAnimationFrame(tick);
      else {
        pEl.style.opacity = '1';
        pEl.style.transform = `translate(${to.x}px, ${to.y}px)`;
        pEl.classList.remove('is-flying');
        pEl.classList.add('is-arrived');
        if (to.tone === 'bad') { pEl.classList.remove('is-denied'); void pEl.offsetWidth; pEl.classList.add('is-denied'); }
      }
    };
    requestAnimationFrame(tick);
  }
}
