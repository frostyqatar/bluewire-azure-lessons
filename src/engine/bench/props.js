/*
 * props.js — small procedural props for the 3D flow bench.
 * buildProp(kind, accent) -> { group, h } — group sits on y = 0 (pad top handled by the stage),
 * h is the visual height used to float the node label above it.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const C = {
  wood: '#c9955e', cream: '#ece4d6', creamHi: '#f7f1e6', creamDim: '#d8cfbf',
  navy: '#18213d', navy2: '#26334f', navy3: '#33415c', slate: '#6f7d95',
  teal: '#1aa3a1', gold: '#ffc93c', amber: '#ff9f1c', white: '#f7f2e8', red: '#d24a5a',
};
const mat = (color, roughness = 0.62, metalness = 0.05, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

function rbox(w, h, d, r, material, x = 0, y = 0, z = 0) {
  const rr = Math.min(r, Math.min(w, h, d) * 0.48);
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, rr), material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, material, x = 0, y = 0, z = 0, radial = 18) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, radial), material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function sphere(r, material, x = 0, y = 0, z = 0, seg = 16) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)), material);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}
function group() { return new THREE.Group(); }
function led(accent, x, y, z, r = 0.028) {
  const m = sphere(r, new THREE.MeshStandardMaterial({ color: '#1b2436', roughness: 0.4, metalness: 0.1, emissive: new THREE.Color(accent), emissiveIntensity: 0.9 }), x, y, z, 10);
  m.castShadow = false;
  return m;
}
function antenna(g, x, z, h, color) {
  const rod = cyl(0.022, 0.028, h, mat(color, 0.5, 0.12), x, h / 2, z, 10);
  rod.rotation.x = -0.18;
  g.add(rod);
  const tip = sphere(0.038, mat(C.amber, 0.4, 0.05), x, h, z, 10); tip.castShadow = false; g.add(tip);
}

export function buildProp(kind, accent = '#3f6fd6') {
  const g = group();
  const body = mat(C.cream, 0.6, 0.04);
  const bodyDim = mat(C.creamDim, 0.65, 0.03);
  const dark = mat(C.navy2, 0.5, 0.15);
  const accentMat = mat(accent, 0.5, 0.06);
  let h = 0.7;

  switch (kind) {
    case 'pc': case 'vm': case 'laptop': case 'client': case 'host': {
      h = kind === 'vm' ? 0.85 : 1.12;
      const tower = kind === 'vm' ? 0.52 : 0.62;
      g.add(rbox(tower, 0.72, tower * 0.9, 0.07, body, -0.34, 0.36, 0));
      g.add(rbox(tower * 0.7, 0.42, 0.04, 0.03, dark, -0.34, 0.4, tower * 0.45 + 0.01));
      g.add(led(accent, -0.34 + tower * 0.22, 0.24, tower * 0.45 + 0.03));
      g.add(cyl(0.17, 0.2, 0.04, bodyDim, 0.35, 0.02, 0));
      g.add(rbox(0.08, 0.24, 0.06, 0.02, bodyDim, 0.35, 0.15, 0));
      const scr = group();
      scr.position.set(0.35, 0.62, 0);
      scr.rotation.x = -0.05;
      scr.add(rbox(0.86, 0.56, 0.06, 0.04, body, 0, 0, 0));
      scr.add(rbox(0.72, 0.42, 0.02, 0.02, mat('#132033', 0.35, 0.2, { emissive: new THREE.Color('#1f6f7c'), emissiveIntensity: 0.45 }), 0, 0.01, 0.036));
      for (const [w, y] of [[0.4, 0.08], [0.28, 0.0], [0.46, -0.08]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, 0.008), new THREE.MeshBasicMaterial({ color: '#4a99a4' }));
        b.position.set(-0.3 + w / 2, y, 0.048); scr.add(b);
      }
      g.add(scr);
      g.add(rbox(0.55, 0.035, 0.2, 0.015, bodyDim, 0.35, 0.02, 0.34));
      break;
    }
    case 'server': {
      h = 1.0;
      g.add(rbox(0.62, 0.88, 0.58, 0.06, dark, 0, 0.44, 0));
      for (let i = 0; i < 4; i++) {
        g.add(rbox(0.46, 0.075, 0.02, 0.01, mat('#0d1526', 0.4, 0.2), 0, 0.2 + i * 0.16, 0.3));
        g.add(led(i === 1 ? C.amber : accent, 0.18, 0.2 + i * 0.16, 0.315, 0.018));
      }
      break;
    }
    case 'switch': {
      h = 0.38;
      g.add(rbox(1.02, 0.26, 0.66, 0.06, accentMat, 0, 0.15, 0));
      g.add(rbox(0.86, 0.04, 0.5, 0.03, mat(C.creamHi, 0.55, 0.05), 0, 0.29, 0));
      g.add(rbox(0.9, 0.14, 0.03, 0.02, dark, 0, 0.14, 0.34));
      for (let i = 0; i < 5; i++) {
        g.add(rbox(0.07, 0.06, 0.02, 0.01, mat('#0b1322', 0.4, 0.2), -0.28 + i * 0.14, 0.14, 0.36));
        g.add(led(i < 2 ? C.teal : '#22304d', -0.28 + i * 0.14, 0.23, 0.35, 0.014));
      }
      break;
    }
    case 'router': {
      h = 1.02;
      g.add(rbox(0.94, 0.3, 0.64, 0.07, body, 0, 0.17, 0));
      g.add(rbox(0.78, 0.16, 0.03, 0.02, dark, 0, 0.15, 0.335));
      g.add(rbox(0.55, 0.03, 0.36, 0.02, accentMat, 0, 0.33, 0));
      for (const s of [-1, 1]) {
        g.add(rbox(0.1, 0.06, 0.1, 0.02, dark, s * 0.3, 0.34, -0.16));
        antenna(g, s * 0.3, -0.16, 0.72, C.navy2);
      }
      for (let i = 0; i < 4; i++) g.add(led(i < 2 ? C.teal : '#22304d', -0.24 + i * 0.16, 0.2, 0.345, 0.015));
      break;
    }
    case 'firewall': case 'asa': case 'ngfw': {
      h = 0.74;
      g.add(rbox(0.98, 0.62, 0.54, 0.07, mat('#b4553d', 0.7, 0.05), 0, 0.33, 0));
      for (let i = 0; i < 3; i++) g.add(rbox(0.8, 0.03, 0.02, 0.01, mat('#7c3226', 0.7), 0, 0.2 + i * 0.14, 0.28));
      g.add(rbox(0.4, 0.1, 0.03, 0.02, mat(C.gold, 0.4, 0.1, { emissive: new THREE.Color('#ff9f1c'), emissiveIntensity: 0.35 }), 0, 0.56, 0.27));
      break;
    }
    case 'cloud': case 'internet': case 'isp': case 'web': case 'saas': {
      h = 0.8;
      const cloudMat = mat(C.white, 0.75, 0, { emissive: new THREE.Color('#ffd66b'), emissiveIntensity: 0 });
      g.userData.cloudMat = cloudMat;
      for (const [x, y, z, r] of [[0, 0.42, 0, 0.3], [-0.3, 0.4, 0.02, 0.21], [0.3, 0.4, 0.03, 0.22], [0.13, 0.58, -0.01, 0.23], [-0.12, 0.57, 0.02, 0.2]]) {
        g.add(sphere(r, cloudMat, x, y, z, 18));
      }
      g.add(rbox(0.42, 0.14, 0.36, 0.04, dark, 0, 0.07, 0));
      break;
    }
    case 'building': case 'onprem': case 'branch': case 'hq': case 'dc': case 'site': {
      h = 1.0;
      g.add(rbox(0.72, 0.92, 0.6, 0.06, body, 0, 0.46, 0));
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        g.add(rbox(0.1, 0.09, 0.02, 0.01, mat('#20304d', 0.4, 0.2, { emissive: new THREE.Color('#ffc93c'), emissiveIntensity: 0.18 }), -0.2 + c * 0.2, 0.25 + r * 0.22, 0.31));
      }
      break;
    }
    case 'db': case 'sql': case 'cosmos': {
      h = 0.7;
      for (let i = 0; i < 3; i++) {
        g.add(cyl(0.33, 0.33, 0.16, i === 2 ? accentMat : body, 0, 0.1 + i * 0.18, 0, 22));
      }
      g.add(cyl(0.2, 0.2, 0.02, mat('#20304d', 0.4, 0.1), 0, 0.55, 0, 20));
      break;
    }
    case 'storage': {
      h = 0.7;
      g.add(rbox(0.7, 0.18, 0.5, 0.04, dark, 0, 0.1, 0));
      g.add(rbox(0.7, 0.18, 0.5, 0.04, dark, 0, 0.3, 0));
      g.add(rbox(0.7, 0.18, 0.5, 0.04, dark, 0, 0.5, 0));
      for (const y of [0.13, 0.33, 0.53]) g.add(led(accent, 0.22, y, 0.26, 0.016));
      break;
    }
    case 'ap': {
      h = 0.82;
      g.add(cyl(0.16, 0.18, 0.05, bodyDim, 0, 0.03, 0));
      g.add(cyl(0.045, 0.05, 0.55, dark, 0, 0.32, 0, 10));
      g.add(cyl(0.3, 0.3, 0.1, accentMat, 0, 0.63, 0, 20));
      g.add(led(accent, 0, 0.7, 0, 0.022));
      break;
    }
    case 'controller': {
      h = 0.85;
      g.add(rbox(0.66, 0.24, 0.48, 0.05, accentMat, 0, 0.14, 0));
      for (const s of [-1, 1]) antenna(g, s * 0.18, -0.1, 0.5, C.navy2);
      g.add(led(accent, 0, 0.17, 0.25, 0.018));
      break;
    }
    case 'lb': {
      h = 0.55;
      g.add(rbox(0.82, 0.3, 0.5, 0.05, body, 0, 0.17, 0));
      g.add(rbox(0.6, 0.12, 0.02, 0.02, dark, 0, 0.18, 0.26));
      for (const s of [-1, 1]) {
        const a = rbox(0.22, 0.04, 0.05, 0.015, accentMat, s * 0.22, 0.34, 0.02);
        a.rotation.y = s * 0.5; g.add(a);
      }
      break;
    }
    case 'monitor': {
      h = 0.85;
      g.add(cyl(0.2, 0.24, 0.05, bodyDim, 0, 0.03, 0));
      g.add(rbox(0.1, 0.22, 0.06, 0.02, bodyDim, 0, 0.16, 0));
      g.add(rbox(0.78, 0.5, 0.07, 0.04, body, 0, 0.52, 0));
      g.add(rbox(0.64, 0.36, 0.02, 0.02, mat('#132033', 0.35, 0.2, { emissive: new THREE.Color(accent), emissiveIntensity: 0.35 }), 0, 0.52, 0.04));
      break;
    }
    case 'pipeline': {
      h = 0.5;
      for (let i = 0; i < 3; i++) {
        const b = rbox(0.3, 0.24, 0.34, 0.05, i === 1 ? accentMat : body, -0.36 + i * 0.36, 0.14, 0);
        b.rotation.y = -0.25; g.add(b);
      }
      g.add(cyl(0.04, 0.04, 0.7, dark, 0, 0.14, 0.2, 8).rotateZ(Math.PI / 2));
      break;
    }
    case 'gateway': {
      h = 0.9;
      for (const s of [-1, 1]) g.add(rbox(0.16, 0.8, 0.2, 0.04, dark, s * 0.36, 0.4, 0));
      g.add(rbox(0.9, 0.14, 0.22, 0.04, accentMat, 0, 0.82, 0));
      g.add(rbox(0.4, 0.04, 0.4, 0.02, bodyDim, 0, 0.02, 0));
      break;
    }
    case 'shield': case 'security': case 'waf': case 'ips': {
      h = 0.8;
      const s = new THREE.Shape();
      s.moveTo(0, 0.42); s.lineTo(0.3, 0.3); s.lineTo(0.3, -0.02); s.quadraticCurveTo(0.26, -0.3, 0, -0.42);
      s.quadraticCurveTo(-0.26, -0.3, -0.3, -0.02); s.lineTo(-0.3, 0.3); s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
      const m = new THREE.Mesh(geo, accentMat); m.rotation.x = -Math.PI / 2; m.position.set(0, 0.44, 0.06); m.castShadow = true; m.receiveShadow = true;
      g.add(m);
      g.add(cyl(0.14, 0.16, 0.05, dark, 0, 0.025, 0));
      break;
    }
    case 'identity': case 'user': case 'person': {
      h = 0.9;
      g.add(cyl(0.16, 0.2, 0.06, bodyDim, 0, 0.03, 0));
      g.add(cyl(0.12, 0.16, 0.4, accentMat, 0, 0.28, 0, 14));
      g.add(sphere(0.16, mat('#e2b08a', 0.6), 0, 0.58, 0, 16));
      break;
    }
    case 'route': {
      h = 0.9;
      g.add(cyl(0.035, 0.045, 0.8, dark, 0, 0.4, 0, 10));
      g.add(rbox(0.62, 0.18, 0.06, 0.03, accentMat, 0.12, 0.7, 0));
      g.add(rbox(0.4, 0.12, 0.06, 0.02, body, -0.06, 0.48, 0));
      break;
    }
    case 'vnet': {
      h = 0.34;
      g.add(rbox(1.5, 0.1, 1.0, 0.06, accentMat, 0, 0.05, 0));
      g.add(rbox(1.2, 0.06, 0.72, 0.05, mat(C.creamHi, 0.6, 0.04), 0, 0.12, 0));
      for (const [x, z] of [[-0.28, -0.16], [0.05, 0.14], [0.38, -0.04]]) {
        g.add(rbox(0.22, 0.2, 0.22, 0.04, mat(C.navy2, 0.5, 0.1), x, 0.24, z));
      }
      break;
    }
    case 'subnet': {
      h = 0.3;
      g.add(rbox(1.0, 0.08, 0.72, 0.05, accentMat, 0, 0.04, 0));
      g.add(rbox(0.8, 0.05, 0.52, 0.04, mat(C.creamHi, 0.6, 0.04), 0, 0.1, 0));
      g.add(rbox(0.18, 0.16, 0.18, 0.03, mat(C.navy2, 0.5, 0.1), 0, 0.2, 0));
      break;
    }
    case 'layers': {
      h = 0.6;
      for (let i = 0; i < 3; i++) {
        const plate = rbox(1.02, 0.07, 0.66, 0.03, i === 1 ? accentMat : body, 0, 0.08 + i * 0.2, 0);
        plate.rotation.y = (i - 1) * 0.1; g.add(plate);
      }
      break;
    }
    case 'fwpolicy': {
      h = 0.85;
      g.add(rbox(0.6, 0.78, 0.08, 0.03, body, 0, 0.42, 0));
      g.add(rbox(0.46, 0.06, 0.02, 0.01, dark, 0, 0.62, 0.05));
      for (let i = 0; i < 3; i++) g.add(rbox(0.4, 0.04, 0.02, 0.01, accentMat, 0, 0.48 - i * 0.1, 0.05));
      g.add(rbox(0.7, 0.05, 0.5, 0.02, bodyDim, 0, 0.03, 0));
      break;
    }
    case 'dns': case 'resolver': {
      h = 0.82;
      g.add(rbox(0.62, 0.56, 0.5, 0.06, body, 0, 0.28, 0));
      g.add(rbox(0.5, 0.16, 0.02, 0.02, dark, 0, 0.3, 0.26));
      g.add(cyl(0.03, 0.03, 0.24, dark, 0, 0.66, 0, 8));
      const globe = sphere(0.19, accentMat, 0, 0.82, 0, 18);
      g.add(globe);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.014, 6, 32), mat(C.white, 0.5, 0.2));
      ring.rotation.x = Math.PI / 2.2; g.add(ring);
      break;
    }
    case 'link': {
      h = 0.6;
      g.add(rbox(0.66, 0.12, 0.5, 0.04, dark, 0, 0.06, 0));
      g.add(rbox(0.2, 0.24, 0.2, 0.04, accentMat, -0.2, 0.24, 0));
      g.add(rbox(0.2, 0.24, 0.2, 0.04, accentMat, 0.2, 0.24, 0));
      const pts = [];
      for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; pts.push(new THREE.Vector3(-0.2 + i / 12 * 0.4, 0.4 + Math.sin(a) * 0.28, 0)); }
      const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.025, 5, false), mat('#3c4a66', 0.55, 0.08));
      cable.castShadow = true; g.add(cable);
      break;
    }
    case 'app': {
      h = 0.9;
      g.add(rbox(0.72, 0.56, 0.06, 0.04, body, 0, 0.52, 0));
      g.add(rbox(0.58, 0.4, 0.02, 0.02, mat('#132033', 0.35, 0.2), 0, 0.52, 0.04));
      for (const [w, y, col] of [[0.32, 0.63, accent], [0.42, 0.52, '#4a99a4'], [0.26, 0.41, '#4a99a4']]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, 0.01), new THREE.MeshBasicMaterial({ color: col }));
        b.position.set(-0.26 + w / 2, y, 0.052); g.add(b);
      }
      g.add(rbox(0.6, 0.05, 0.4, 0.02, bodyDim, 0, 0.03, 0));
      break;
    }
    case 'pod': {
      h = 0.52;
      g.add(rbox(0.46, 0.4, 0.46, 0.06, accentMat, 0, 0.22, 0));
      g.add(rbox(0.34, 0.03, 0.34, 0.015, mat(C.creamHi, 0.5, 0.05), 0, 0.43, 0));
      g.add(led(C.green, 0.14, 0.1, 0.24, 0.016));
      break;
    }
    case 'aks': {
      h = 0.62;
      g.add(rbox(0.94, 0.08, 0.68, 0.05, accentMat, 0, 0.04, 0));
      for (const [x, z, s] of [[-0.24, -0.14, 0.26], [0.08, 0.16, 0.3], [0.3, -0.12, 0.24]]) {
        g.add(rbox(s, s, s, 0.04, mat(C.navy2, 0.5, 0.1), x, 0.08 + s / 2, z));
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.02, 6, 32), mat(C.teal, 0.5, 0.1));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.03; g.add(ring);
      break;
    }
    case 'region': {
      h = 0.7;
      g.add(rbox(0.6, 0.06, 0.5, 0.03, bodyDim, 0, 0.03, 0));
      g.add(cyl(0.03, 0.03, 0.34, dark, 0, 0.24, 0, 8));
      const pin = sphere(0.16, accentMat, 0, 0.5, 0, 16);
      g.add(pin);
      const cone = cyl(0.01, 0.12, 0.24, accentMat, 0, 0.3, 0, 10);
      g.add(cone);
      break;
    }
    case 'kv': {
      h = 0.62;
      g.add(rbox(0.56, 0.56, 0.5, 0.06, mat('#5a6a86', 0.5, 0.2), 0, 0.32, 0));
      g.add(cyl(0.13, 0.13, 0.03, mat(C.creamHi, 0.4, 0.2), 0, 0.45, 0.26, 18));
      g.add(rbox(0.04, 0.12, 0.02, 0.01, dark, 0, 0.34, 0.27));
      break;
    }
    case 'cert': {
      h = 0.7;
      g.add(rbox(0.5, 0.6, 0.04, 0.03, body, 0, 0.4, 0));
      g.add(rbox(0.36, 0.04, 0.02, 0.01, accentMat, 0, 0.55, 0.03));
      g.add(cyl(0.07, 0.07, 0.02, mat(C.gold, 0.4, 0.2), 0.12, 0.26, 0.04, 14).rotateX(Math.PI / 2));
      g.add(rbox(0.6, 0.04, 0.4, 0.02, bodyDim, 0, 0.02, 0));
      break;
    }
    default: {
      h = 0.55;
      g.add(rbox(0.66, 0.44, 0.5, 0.06, body, 0, 0.23, 0));
      g.add(rbox(0.5, 0.16, 0.02, 0.02, mat('#20304d', 0.4, 0.2, { emissive: new THREE.Color(accent), emissiveIntensity: 0.4 }), 0, 0.25, 0.26));
      g.add(led(accent, 0.2, 0.12, 0.27, 0.016));
      break;
    }
  }
  return { group: g, h };
}

/** A soft pad under a node, in the diorama's wood palette. */
export function buildPad(w = 1.9, d = 1.0) {
  const m = rbox(w, 0.1, d, 0.05, mat(C.wood, 0.72, 0.03), 0, 0.05, 0);
  return m;
}
