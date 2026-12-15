/*
 * stage.js — BenchStage: renders a compiled `flow` lesson as a 3D paper-diorama bench.
 * It implements the same surface the app expects from Stage:
 *   new BenchStage(stageEl, { onSelect }) · setFrame(frame, {instant}) · clearAll() · replay() · fit()
 * So a lesson only needs `engine: 'bench'` to be upgraded — content, side panel and steps stay the same.
 */
import * as THREE from 'three';
import { createDiorama } from './diorama.js';
import { createInkPass, OVERLAY_LAYER } from './ink.js';
import { FlowMarkers } from './flow.js';
import { CalloutLayer } from './callouts.js';
import { createTweens, ease } from './tweens.js';
import { buildProp, buildPad } from './props.js';
import { kindOf } from '../icons.js';

const S = 0.0105; // stage world px -> bench units
const TONES = {
  blue: '#3f6fd6', teal: '#1aa3a1', violet: '#7c5cd6', green: '#2fa66b', amber: '#d9922b',
  rose: '#d24a5a', cyan: '#2b93c9', indigo: '#4b5bd6', slate: '#6f7d95', gold: '#ffc93c',
};
const STATUS = { ok: '#1aa3a1', bad: '#d2392e', warn: '#ff9f1c', spot: '#ffc93c' };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const PROP_KINDS = new Set(['pc', 'vm', 'laptop', 'client', 'host', 'server', 'switch', 'router', 'firewall', 'asa', 'ngfw', 'cloud', 'internet', 'isp', 'web', 'saas', 'building', 'onprem', 'branch', 'hq', 'dc', 'site', 'db', 'sql', 'cosmos', 'storage', 'ap', 'controller', 'lb', 'monitor', 'pipeline', 'gateway', 'shield', 'security', 'waf', 'ips', 'identity', 'user', 'person', 'route', 'vnet', 'subnet', 'layers', 'fwpolicy', 'dns', 'resolver', 'link', 'app', 'pod', 'aks', 'region', 'kv', 'cert']);
const resolveKind = (kind) => (PROP_KINDS.has(kind) ? kind : (kindOf(kind).obj || 'generic'));

function pxX(px, world) { return (px - world.w / 2) * S; }
const Z_SPREAD = 1.28; // separate rows so props in adjacent rows don't overlap in the isometric view
function pxZ(py, world) { return (py - world.h / 2) * S * Z_SPREAD; }

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function makeLabelSprite(text, k = 0.0046) {
  const label = String(text || '').toUpperCase();
  const font = '700 36px "Inter Variable", "Inter", system-ui, sans-serif';
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  const w = Math.max(96, Math.ceil(ctx.measureText(label).width) + 40);
  const h = 72;
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d');
  c.font = font;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#fbf6ec';
  c.strokeStyle = '#18213d';
  c.lineWidth = 4;
  roundRect(c, 2, 2, w - 4, h - 4, 14);
  c.fill();
  c.stroke();
  c.fillStyle = '#18213d';
  c.fillText(label, w / 2, h / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  sprite.scale.set(w * k, h * k, 1);
  sprite.userData.base = new THREE.Vector2(w * k, h * k);
  sprite.layers.set(OVERLAY_LAYER);
  sprite.renderOrder = 10;
  return sprite;
}

function toneColor(t) { return TONES[t] || TONES.blue; }

export class BenchStage {
  constructor(stageEl, { onSelect } = {}) {
    this.stageEl = stageEl;
    this.onSelect = onSelect;
    this.canvas = stageEl.querySelector('#bench-canvas');
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.id = 'bench-canvas';
      stageEl.prepend(this.canvas);
    }
    this.rig = createDiorama({ canvas: this.canvas, background: '#f6eddd', viewSize: 4, shadowSize: 10, shadowFar: 48 });
    const { scene, camera } = this.rig;
    this.scene = scene; this.camera = camera;
    this.ink = createInkPass(this.rig.renderer, { lineColor: '#18213d', thickness: 1.3 });
    this.tweens = createTweens();
    this.callouts = new CalloutLayer(stageEl);
    this.rig.addGround({ size: 70, color: '#efe3d1', gridSize: 40, gridA: '#cbb9a1', gridB: '#e2d5c2', gridOpacity: 0.42 });

    this.root = new THREE.Group();
    scene.add(this.root);
    this.nodes = new Map();
    this.edges = [];
    this.zones = [];
    this.zoneLabels = [];
    this.frame = null;
    this.built = false;
    this._statusCache = new Map();
    this._packetPos = new THREE.Vector3();
    this._packetTarget = new THREE.Vector3();
    this._hasPacket = false;
    this.time = 0;

    // floating packet
    this.packet = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: '#ffc93c', roughness: 0.4, metalness: 0.1, emissive: new THREE.Color('#ffb020'), emissiveIntensity: 0.35 });
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.06), gold);
    card.castShadow = true;
    this.packet.add(card);
    const inkMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.02), new THREE.MeshBasicMaterial({ color: '#18213d' }));
    inkMesh.position.z = -0.035;
    this.packet.add(inkMesh);
    this.packet.visible = false;
    scene.add(this.packet);

    this.callouts.add('bench-packet', { kind: 'chip', text: 'packet', anchor: () => this._packetPos, dx: 44, dy: -44 });
    this.callouts.setVisible('bench-packet', false);

    this._raycaster = new THREE.Raycaster();
    this._raycaster.layers.enableAll();
    this._ndc = new THREE.Vector2();
    this._pickables = [];
    this._bindPicking();

    this._resize = () => {
      const w = Math.max(1, this.stageEl.clientWidth);
      const h = Math.max(1, this.stageEl.clientHeight);
      const pr = Math.min(window.devicePixelRatio || 1, 2);
      this._size = { w, h };
      if (this.frame) this._applyFrameSize();
      this.rig.setSize(w, h, pr);
      this.ink.setSize(w, h, pr);
    };
    new ResizeObserver(this._resize).observe(stageEl);
    this._resize();
    this.rig.bindOrbit(this.canvas);
    this._last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - this._last) / 1000);
      this._last = now;
      this._tick(dt);
      this.rig.applyView();
      this.ink.render(this.scene, this.camera);
      this.callouts.update(this.camera, this.stageEl.clientWidth, this.stageEl.clientHeight);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /* ---------- public surface used by the app ---------- */
  clearAll() {
    for (const n of this.nodes.values()) this._disposeNode(n);
    this.nodes.clear();
    for (const e of this.edges) this._disposeEdge(e);
    this.edges = [];
    for (const z of this.zones) {
      this.scene.remove(z);
      if (z.geometry) z.geometry.dispose();
      if (z.material) { if (z.material.map) z.material.map.dispose(); z.material.dispose(); }
    }
    this.zones = [];
    this.zoneLabels = [];
    for (const id of [...this.callouts.items.keys()]) if (id.startsWith('fc')) this.callouts.remove(id);
    this.callouts.setVisible('bench-packet', false);
    this.packet.visible = false;
    this._pickables = [];
    this.built = false;
    this.frame = null;
    this._statusCache.clear();
    this.rig.requestShadowUpdate();
  }

  replay() { /* the bench is state-driven; replaying a step just re-sets it */ }

  fit() {
    if (!this.frame) return;
    this._applyFrameSize();
  }

  setFrame(frame, { instant = false } = {}) {
    if (!frame) return { endTime: 300 };
    if (!this.built) this._build(frame);
    this.frame = frame;
    this._applyFrameSize();

    // node statuses
    const world = frame.world;
    for (const n of frame.nodes) {
      const o = this.nodes.get(n.id);
      if (!o) continue;
      const st = n.status || 'idle';
      if (this._statusCache.get(n.id) !== st) {
        this._statusCache.set(n.id, st);
        this._setNodeStatus(o, st);
      }
    }
    // edge status / travel
    const byKey = new Map(frame.edges.map((e) => [`${e.a}>${e.b}`, e]));
    for (const e of this.edges) {
      const f = byKey.get(e.key);
      e.status = f?.status || 'idle';
      e.lit = !!f?.lit;
      const col = STATUS[e.status] || null;
      e.overlay.material.color.set(col || '#1aa3a1');
      e.overlay.material.opacity = e.lit ? 0.55 : e.status === 'ok' ? 0.45 : e.status === 'bad' ? 0.85 : e.status === 'warn' ? 0.7 : 0;
    }

    // packet chip + floating card
    this._activeLabel = null;
    if (frame.packet) {
      const p = frame.packet;
      const px = p.x + p.w / 2;
      const py = p.y;
      // float above the nearest node so the card reads as "on" the device
      let best = null, bestD = Infinity;
      for (const n of frame.nodes) {
        const cx = n.x + n.w / 2, cy = n.y + n.h / 2;
        const d = Math.hypot(cx - px, cy - (py + 30));
        if (d < bestD) { best = n; bestD = d; }
      }
      const o = best ? this.nodes.get(best.id) : null;
      this._activeLabel = best ? best.id : null;
      const chip = this.callouts.items.get('bench-packet');
      if (chip) {
        const topRow = !!best && best.y < 120;
        chip.dx = topRow ? 128 : 44;
        chip.dy = topRow ? 2 : -44;
      }
      this._packetTarget.set(pxX(px, world), (o ? o.h : 0.6) + 0.55, pxZ(py + 8, world));
      this._hasPacket = true;
      const text = p.label || 'packet';
      if (this._packetText !== text) {
        this._packetText = text;
        this.callouts.setText('bench-packet', text);
      }
      this.callouts.setVisible('bench-packet', true);
      if (instant || !this.packet.visible) {
        this._packetPos.copy(this._packetTarget);
        this.packet.position.copy(this._packetPos);
        this.packet.visible = true;
      } else {
        const from = this._packetPos.clone();
        const to = this._packetTarget.clone();
        this.tweens.add({ duration: 380, easing: ease.outCubic, onUpdate: (t) => {
          this._packetPos.lerpVectors(from, to, t);
          this.packet.position.copy(this._packetPos);
        } });
      }
    } else {
      this._hasPacket = false;
      this.callouts.setVisible('bench-packet', false);
      this.packet.visible = false;
    }

    // label budget: only the working node and anything flagged bad/warn/spot are named
    for (const [id, o] of this.nodes) {
      const st = this._statusCache.get(id) || 'idle';
      o.label.material.opacity = (st === 'bad' || st === 'spot' || st === 'warn' || id === this._activeLabel) ? 1 : 0;
    }

    // step callouts (max a couple per frame)
    for (const id of [...this.callouts.items.keys()]) if (id.startsWith('fc')) this.callouts.remove(id);
    frame.callouts.forEach((c, i) => {
      const target = this._nearestNode(c.anchor, frame);
      const world3 = new THREE.Vector3(pxX(c.anchor.x, world), target ? target.h + 0.66 : 0.6, pxZ(c.anchor.y, world));
      const side = target ? this._sideOf(c.anchor, target.frameNode) : 't';
      const off = side === 'r' ? [108, -44] : side === 'l' ? [-108, -44] : side === 'b' ? [0, 64] : [0, -70];
      const item = this.callouts.add('fc' + i, { anchor: world3, title: c.text, tone: c.tone === 'bad' ? 'bad' : c.tone === 'warn' ? 'warn' : '', dx: off[0], dy: off[1] });
      item.on = true;
    });

    return { endTime: 420 };
  }

  /* ---------- build ---------- */
  _build(frame) {
    this.clearAll();
    const world = frame.world;

    // zone plates
    for (const z of frame.zones || []) {
      const w = z.w * S, d = z.h * S;
      const geo = new THREE.PlaneGeometry(w, d);
      const mat = new THREE.MeshBasicMaterial({ color: toneColor(z.tone), transparent: true, opacity: 0.07, depthWrite: false });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(pxX(z.x + z.w / 2, world), 0.006, pxZ(z.y + z.h / 2, world));
      m.renderOrder = -2;
      this.scene.add(m);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: toneColor(z.tone), transparent: true, opacity: 0.25 }));
      edges.rotation.x = -Math.PI / 2;
      edges.position.copy(m.position).setY(0.008);
      this.scene.add(edges);
      const zlabel = makeLabelSprite(z.label);
      zlabel.scale.multiplyScalar(0.85);
      zlabel.position.set(pxX(z.x + 10, world), 0.42, pxZ(z.y + 14, world));
      this.scene.add(zlabel);
      this.zoneLabels.push(zlabel);
      this.zones.push(m, edges, zlabel);
    }

    for (const n of frame.nodes) {
      const cx = pxX(n.x + n.w / 2, world);
      const cz = pxZ(n.y + n.h / 2, world);
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      const pad = buildPad(1.92, 1.0);
      g.add(pad);
      const { group: prop, h } = buildProp(resolveKind(n.kindName), toneColor(n.tone));
      prop.position.y = 0.1;
      g.add(prop);
      const label = makeLabelSprite(n.label);
      const row = Math.round(n.y / 118);
      label.position.set(0, 0.1 + h + 0.5 + (row % 2) * 0.2, -0.12);
      label.material.opacity = 0;
      g.add(label);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.8, 0.022, 6, 44).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#1aa3a1', transparent: true, opacity: 0 }),
      );
      ring.position.y = 0.014;
      ring.layers.set(OVERLAY_LAYER);
      ring.renderOrder = 1;
      g.add(ring);
      const nodeId = n.id;
      prop.traverse((o) => { if (o.isMesh) o.userData.nodeId = nodeId; });
      g.userData.nodeId = nodeId;
      this.root.add(g);
      this.nodes.set(n.id, { group: g, prop, ring, label, h, frameNode: n, status: 'idle' });
      this._pickables.push(prop);
    }

    const nodeOf = (id) => this.nodes.get(id);
    for (const e of frame.edges) {
      const A = nodeOf(e.a), B = nodeOf(e.b);
      if (!A || !B) continue;
      const a = A.group.position, b = B.group.position;
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length() || 1;
      dir.normalize();
      const start = a.clone().addScaledVector(dir, 0.96);
      const end = b.clone().addScaledVector(dir, -0.96);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      const perp = new THREE.Vector3(-dir.z, 0, dir.x);
      const bow = perp.clone().multiplyScalar(((e.a.charCodeAt(0) + e.b.charCodeAt(0)) % 2 ? 0.18 : -0.18));
      mid.add(bow);
      start.y = end.y = mid.y = 0.03;
      const curve = new THREE.CatmullRomCurve3([start, start.clone().lerp(mid, 0.55), mid, end.clone().lerp(mid, 0.55), end], false, 'centripetal');
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.036, 6, false), new THREE.MeshStandardMaterial({ color: '#3c4a66', roughness: 0.55, metalness: 0.08 }));
      cable.castShadow = true; cable.receiveShadow = true;
      this.root.add(cable);
      const overlay = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.052, 6, false), new THREE.MeshBasicMaterial({ color: '#1aa3a1', transparent: true, opacity: 0 }));
      overlay.layers.set(OVERLAY_LAYER);
      overlay.renderOrder = 2;
      this.root.add(overlay);
      const flow = new FlowMarkers(this.scene, curve.getPoints(24), { color: '#ffc93c', spacing: 0.5, pace: 0.36, lift: 0.085, radius: 0.028, length: 0.16 });
      const edge = { key: `${e.a}>${e.b}`, a: e.a, b: e.b, curve, cable, overlay, flow, status: 'idle', lit: false };
      this.edges.push(edge);
    }

    // frame the bench
    const w = world.w * S, h = world.h * S * Z_SPREAD;
    this.rig.view.target.set(0, Math.min(0.75, h * 0.12 + 0.35), 0);
    this.rig.view.azimuth = THREE.MathUtils.degToRad(27);
    this.rig.view.elevation = THREE.MathUtils.degToRad(38);
    this.rig.view.zoom = 1;
    this.rig.requestShadowUpdate();
    this.built = true;
  }

  _applyFrameSize() {
    const world = this.frame.world;
    const size = this._size || { w: this.stageEl.clientWidth, h: this.stageEl.clientHeight };
    const aspect = Math.max(0.6, size.w / size.h);
    const halfW = (world.w * S) / 2 + 0.3;
    const halfH = (world.h * S * Z_SPREAD) / 2 + 0.55;
    const viewSize = Math.max(core(halfH), halfW / aspect, 1.9);
    this.rig.setViewSize(viewSize);
    const f = Math.min(1.7, Math.max(0.85, viewSize / 4));
    for (const o of this.nodes.values()) {
      if (!o.label?.userData.base) continue;
      const b = o.label.userData.base;
      o.label.scale.set(b.x * f, b.y * f, 1);
    }
    for (const l of this.zoneLabels) {
      if (!l.userData.base) continue;
      const b = l.userData.base;
      l.scale.set(b.x * f * 0.85, b.y * f * 0.85, 1);
    }
  }

  _setNodeStatus(o, status) {
    const col = STATUS[status] || null;
    o.status = status;
    o.ring.material.opacity = col ? (status === 'spot' ? 0.8 : status === 'ok' ? 0.35 : 0.8) : 0;
    if (o.label) o.label.material.opacity = (status === 'bad' || status === 'spot' || status === 'warn') ? 1 : 0;
    if (col) o.ring.material.color.set(col);
    if (o.prop.userData.cloudMat) {
      o.prop.userData.cloudMat.emissiveIntensity = status === 'ok' ? 0.28 : status === 'warn' ? 0.15 : status === 'bad' ? 0.05 : 0;
    }
  }

  _nearestNode(anchor) {
    let best = null, bestD = Infinity;
    for (const o of this.nodes.values()) {
      const fn = o.frameNode;
      const cx = fn.x + fn.w / 2, cy = fn.y + fn.h / 2;
      const d = Math.hypot(cx - anchor.x, cy - anchor.y);
      if (d < bestD) { best = o; bestD = d; }
    }
    return best;
  }

  _sideOf(anchor, node) {
    if (!node) return 't';
    if (anchor.y <= node.y + 2) return 't';
    if (anchor.y >= node.y + node.h - 2) return 'b';
    if (anchor.x >= node.x + node.w - 2) return 'r';
    if (anchor.x <= node.x + 2) return 'l';
    return 't';
  }

  _bindPicking() {
    let down = null;
    this.canvas.addEventListener('pointerdown', (e) => { if (e.button === 0) down = { x: e.clientX, y: e.clientY }; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 6) return;
      const id = this._pick(e);
      if (id) this.onSelect?.(id);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.buttons) { this.canvas.style.cursor = ''; return; }
      this.canvas.style.cursor = this._pick(e) ? 'pointer' : '';
    });
  }

  _pick(e) {
    const r = this.canvas.getBoundingClientRect();
    this._ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const hits = this._raycaster.intersectObjects(this._pickables, true);
    if (!hits.length) return null;
    let o = hits[0].object;
    while (o && !o.userData.nodeId) o = o.parent;
    return o?.userData.nodeId || null;
  }

  _tick(dt) {
    this.time += dt;
    this.tweens.update(performance.now());
    for (const e of this.edges) e.flow.update(dt, e.lit ? 0.45 : 0);
    for (const o of this.nodes.values()) {
      if (o.status === 'spot') {
        const k = 1 + 0.05 * Math.sin(this.time * 6);
        o.ring.scale.set(k, 1, k);
      } else if (o.ring.scale.x !== 1) {
        o.ring.scale.set(1, 1, 1);
      }
    }
    if (this.packet.visible) {
      this.packet.position.copy(this._packetPos);
      this.packet.position.y += Math.sin(this.time * 3) * 0.03;
      this.packet.rotation.z = Math.sin(this.time * 2.2) * 0.08;
    }
  }

  _disposeNode(n) {
    this.root.remove(n.group);
    n.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
  }

  _disposeEdge(e) {
    this.root.remove(e.cable, e.overlay);
    e.cable.geometry.dispose(); e.cable.material.dispose();
    e.overlay.geometry.dispose(); e.overlay.material.dispose();
    e.flow.dispose();
  }
}

/* small helper kept outside the class so it reads clearly above */
function core(v) { return clamp(v, 1.6, 16); }
