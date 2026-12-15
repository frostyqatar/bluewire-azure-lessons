/*
 * callouts.js — V-06 anchored callouts: DOM tags + SVG leaders + anchor dots, projected from 3D
 * anchors every frame (so they follow camera rotation/zoom). "chips" are small dark pills that sit
 * beside a part without a leader (used for live readouts like "Reply · 24 ms").
 */
import * as THREE from 'three';

const NS = 'http://www.w3.org/2000/svg';
const _v = new THREE.Vector3();

export class CalloutLayer {
  constructor(stage) {
    this.stage = stage;
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'callout-svg');
    this.svg.setAttribute('aria-hidden', 'true');
    this.layer = document.createElement('div');
    this.layer.className = 'callout-layer';
    stage.append(this.svg, this.layer);
    this.items = new Map();
  }

  add(id, { anchor, title = '', kind = 'tag', dx = 0, dy = -26, tone = '', text = '' }) {
    const el = document.createElement('div');
    el.className = (kind === 'chip' ? 'scene-chip' : 'scene-tag') + (tone ? ` tone-${tone}` : '');
    el.innerHTML = kind === 'chip' ? `<b>${text || title}</b>` : `<b>${title}</b>`;
    this.layer.append(el);
    let path = null, dot = null;
    if (kind === 'tag') {
      path = document.createElementNS(NS, 'path');
      path.setAttribute('class', 'scene-line' + (tone ? ` tone-${tone}` : ''));
      dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('class', 'scene-dot' + (tone ? ` tone-${tone}` : ''));
      dot.setAttribute('r', '3.4');
      this.svg.append(path, dot);
    }
    const item = { id, el, path, dot, kind, dx, dy, tone, on: true, w: 0, h: 0, anchor: typeof anchor === 'function' ? anchor : () => anchor };
    this.items.set(id, item);
    return item;
  }

  setText(id, text) {
    const it = this.items.get(id);
    if (!it) return;
    it.el.querySelector('b').innerHTML = text;
    it.w = 0; it.h = 0;
  }

  setVisible(id, on) { const it = this.items.get(id); if (it) it.on = !!on; }

  remove(id) {
    const it = this.items.get(id);
    if (!it) return;
    it.el.remove(); it.path?.remove(); it.dot?.remove();
    this.items.delete(id);
  }

  update(camera, width, height) {
    for (const it of this.items.values()) {
      const a = it.anchor();
      if (!it.on || !a) { this._hide(it); continue; }
      _v.copy(a).project(camera);
      const visible = _v.z > -1 && _v.z < 1 && Math.abs(_v.x) < 1.3 && Math.abs(_v.y) < 1.3;
      if (!visible) { this._hide(it); continue; }
      const ax = (_v.x * 0.5 + 0.5) * width;
      const ay = (-_v.y * 0.5 + 0.5) * height;

      it.el.style.display = '';
      if (it.path) it.path.style.display = '';
      if (it.dot) it.dot.style.display = '';

      if (it.kind === 'chip') {
        if (!it.w) { it.w = it.el.offsetWidth; it.h = it.el.offsetHeight; }
        // keep the pill inside the stage so it never clips at the edge
        const cx = Math.min(width - it.w / 2 - 6, Math.max(it.w / 2 + 6, ax + it.dx));
        const cy = Math.min(height - it.h / 2 - 6, Math.max(it.h / 2 + 6, ay + it.dy));
        it.el.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px) translate(-50%, -50%)`;
        continue;
      }

      if (!it.w) { it.w = it.el.offsetWidth; it.h = it.el.offsetHeight; }
      const left = Math.round(ax + it.dx - it.w / 2);
      const top = Math.round(ay + it.dy - it.h);
      it.el.style.transform = `translate(${left}px, ${top}px)`;

      const cx = ax + it.dx;
      let d;
      if (it.dy < 0) {
        const y0 = ay + it.dy;                       // bottom edge of the tag
        const ey = Math.min(y0 + 14, Math.max(y0, ay - 4));
        d = `M${cx.toFixed(1)} ${y0.toFixed(1)} L${cx.toFixed(1)} ${ey.toFixed(1)} L${ax.toFixed(1)} ${ay.toFixed(1)}`;
      } else {
        const y0 = ay + it.dy;                       // top edge of the tag
        const ey = Math.max(y0 - 14, Math.min(y0, ay + 4));
        d = `M${cx.toFixed(1)} ${y0.toFixed(1)} L${cx.toFixed(1)} ${ey.toFixed(1)} L${ax.toFixed(1)} ${ay.toFixed(1)}`;
      }
      it.path.setAttribute('d', d);
      it.dot.setAttribute('cx', ax.toFixed(1));
      it.dot.setAttribute('cy', ay.toFixed(1));
    }
  }

  _hide(it) {
    it.el.style.display = 'none';
    if (it.path) { it.path.style.display = 'none'; it.dot.style.display = 'none'; }
  }
}
