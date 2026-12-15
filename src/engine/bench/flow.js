/*
 * flow.js — V-03 instanced route markers ("dashes") + a one-shot packet for failed paths.
 *
 * A flow is an array of world points (wire + through-device path). Markers are instanced dashes
 * placed by arc length along a Catmull-Rom curve, oriented to the tangent, lifted off the wire and
 * backed by a slightly larger ink-coloured copy (back-side) so each dash gets a drawn outline.
 *
 * Current mapping (same spirit as the reference teardown, ANALYSIS-how-its-wired.md §3.4):
 *   flowOf(amps)  log-compresses amps into 0..0.03 (sign = direction)
 *   speedOf(flow) 1 + 14·sqrt(min(|flow|,.03)/.02)   × pace
 *   alphaOf(flow) 0.7 + 0.3·sqrt(min(|flow|,.02)/.02)
 */
import * as THREE from 'three';
import { OVERLAY_LAYER } from './ink.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function flowOf(amps) {
  const t = Math.abs(amps || 0);
  if (t < 1e-6) return 0;
  const n = Math.log10(1 + t * 20) / Math.log10(601);
  return Math.sign(amps) * Math.min(0.03, 0.0012 + 0.02 * n);
}
export const speedOf = (flow) => 1 + 14 * Math.sqrt(Math.min(Math.abs(flow), 0.03) / 0.02);
export const alphaOf = (flow) => Math.min(1, 0.7 + 0.3 * Math.sqrt(Math.min(Math.abs(flow), 0.02) / 0.02));

const _p = new THREE.Vector3();
const _t = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _m = new THREE.Matrix4();
const UP_Y = new THREE.Vector3(0, 1, 0);
const UP_Z = new THREE.Vector3(0, 0, 1);

/** Shared basis builder: X = tangent, Y = up-ish (lift direction), Z = side. */
function orient(tangent, out) {
  _x.copy(tangent).normalize();
  _z.crossVectors(_x, UP_Y);
  if (_z.lengthSq() < 1e-6) _z.crossVectors(_x, UP_Z);
  _z.normalize();
  _y.crossVectors(_z, _x).normalize();
  out.makeBasis(_x, _y, _z);
  return _y; // lift axis
}

export class FlowMarkers {
  constructor(scene, points, {
    color = '#ffc93c',
    ink = '#18213d',
    spacing = 0.64,
    pace = 0.3,
    lift = 0.14,
    radius = 0.075,
    length = 0.34,
    inkScale = [1.3, 1.85, 1.85],
    layer = OVERLAY_LAYER,
  } = {}) {
    this.scene = scene;
    this.pace = pace;
    this.lift = lift;
    this.color = color;
    this.curve = new THREE.CatmullRomCurve3(points.map((p) => p.clone()), false, 'centripetal');
    this.length = this.curve.getLength();
    this.count = Math.max(1, Math.floor(this.length / spacing));
    this.step = this.length / this.count;
    this.offset = 0;
    this.fade = 0;

    const geo = new THREE.CapsuleGeometry(radius, length, 4, 8).rotateZ(Math.PI / 2);
    const inkGeo = geo.clone().scale(inkScale[0], inkScale[1], inkScale[2]);
    this.mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: true });
    this.inkMat = new THREE.MeshBasicMaterial({ color: ink, side: THREE.BackSide, transparent: true, opacity: 0, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, this.count);
    this.inkMesh = new THREE.InstancedMesh(inkGeo, this.inkMat, this.count);
    for (const m of [this.inkMesh, this.mesh]) {
      m.layers.set(layer);
      m.frustumCulled = false;
      m.visible = false;
      scene.add(m);
    }
    this.inkMesh.renderOrder = 2;
    this.mesh.renderOrder = 3;
    this.speed = 0;
  }

  /** Call every frame. `amps` is the signed current (0/undefined = no current -> fades out). */
  update(dt, amps = 0) {
    const on = !!amps && amps !== 0 && Number.isFinite(amps);
    const cur = on ? flowOf(amps) : 0;
    this.fade = on ? Math.min(1, this.fade + dt / 0.4) : 0; // dt in seconds: fades in over 400 ms
    const hidden = cur === 0 || this.fade <= 0.001;
    this.mesh.visible = !hidden;
    this.inkMesh.visible = !hidden;
    if (hidden) return;

    const sign = Math.sign(cur);
    const speed = speedOf(cur) * this.pace;
    this.speed = speed;
    this.offset = (((this.offset + sign * speed * dt) % this.length) + this.length) % this.length;
    const alpha = this.fade * alphaOf(cur);
    this.mat.opacity = alpha;
    this.inkMat.opacity = alpha;

    for (let i = 0; i < this.count; i++) {
      const s = (((this.offset + i * this.step) % this.length) + this.length) % this.length;
      const u = clamp(s / this.length, 0, 1);
      this.curve.getPointAt(u, _p);
      this.curve.getTangentAt(u, _t).multiplyScalar(sign);
      const up = orient(_t, _m);
      _m.setPosition(_p.x + up.x * this.lift, _p.y + up.y * this.lift, _p.z + up.z * this.lift);
      this.mesh.setMatrixAt(i, _m);
      this.inkMesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.inkMesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const m of [this.mesh, this.inkMesh]) { this.scene.remove(m); m.geometry.dispose(); }
    this.mat.dispose(); this.inkMat.dispose();
  }
}

/**
 * A single packet that travels along a path once and stops at the end (for a ping that hits a gap).
 * place(u) positions it at arc-length fraction u; the red stop ring marks the dead end.
 */
export class SinglePacket {
  constructor(scene, { color = '#ff4d3d', ink = '#18213d', radius = 0.1, length = 0.36, lift = 0.16 } = {}) {
    this.scene = scene;
    this.lift = lift;
    const geo = new THREE.CapsuleGeometry(radius, length, 4, 8).rotateZ(Math.PI / 2);
    const inkGeo = geo.clone().scale(1.3, 1.8, 1.8);
    this.mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
    this.inkMat = new THREE.MeshBasicMaterial({ color: ink, side: THREE.BackSide, transparent: true, opacity: 1 });
    this.group = new THREE.Group();
    this.ink = new THREE.Mesh(inkGeo, this.inkMat);
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.group.add(this.ink, this.mesh);
    this.group.layers.set(OVERLAY_LAYER);
    this.group.visible = false;

    const ringGeo = new THREE.TorusGeometry(0.26, 0.032, 8, 28).rotateX(Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
    this.ring = new THREE.Mesh(ringGeo, this.ringMat);
    this.ring.layers.set(OVERLAY_LAYER);
    this.ring.visible = false;
    this.ringAnchor = new THREE.Vector3();

    scene.add(this.group, this.ring);
    this.curve = null;
    this.length = 1;
    this.baseOpacity = 1;
  }

  setPath(points) {
    this.curve = new THREE.CatmullRomCurve3(points.map((p) => p.clone()), false, 'centripetal');
    this.length = this.curve.getLength();
    this.ringAnchor.copy(points[points.length - 1]);
    this.ring.position.set(this.ringAnchor.x, this.ringAnchor.y + 0.02, this.ringAnchor.z);
  }

  /** u in [0,1]: position along the path. Pass 1 with stop=true to show the red dead-end ring. */
  place(u, { opacity = 1, stop = false } = {}) {
    if (!this.curve) return;
    const uu = clamp(u, 0, 1);
    this.curve.getPointAt(uu, _p);
    this.curve.getTangentAt(uu, _t);
    const up = orient(_t, _m);
    this.group.position.set(_p.x + up.x * this.lift, _p.y + up.y * this.lift, _p.z + up.z * this.lift);
    _m.setPosition(0, 0, 0);
    this.group.quaternion.setFromRotationMatrix(_m);
    this.group.visible = true;
    this.mat.opacity = opacity; this.inkMat.opacity = opacity;
    this.ring.visible = !!stop;
  }

  hide() {
    this.group.visible = false;
    this.ring.visible = false;
  }

  dispose() {
    this.scene.remove(this.group, this.ring);
    this.group.traverse((o) => o.geometry?.dispose?.());
    this.ring.geometry.dispose();
    this.mat.dispose(); this.inkMat.dispose(); this.ringMat.dispose();
  }
}
