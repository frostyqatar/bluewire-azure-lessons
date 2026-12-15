/*
 * gen-objects.mjs — builds the isometric 3D object set with Sculta (sculta-3d).
 * Each model is a short Sculta-Pipe script (Z-up, sitting on z = 0); it is
 * rendered to a transparent 256px isometric PNG and written into the sites'
 * public/objects folders.
 *
 *   node tools/gen-objects.mjs            # renders all objects into both sites
 *   node tools/gen-objects.mjs vm lb      # only the named ones
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadSculta } from 'sculta-3d';

const OUT_DIRS = [
  'D:/Development/azure_lessons/public/objects',
  'D:/Development/network_roadmap/public/objects',
];

const C = {
  blue: '(0.30,0.52,0.95)', dblue: '(0.13,0.25,0.55)', green: '(0.20,0.76,0.56)', dgreen: '(0.10,0.45,0.34)',
  amber: '(0.98,0.72,0.28)', rose: '(0.96,0.42,0.52)', violet: '(0.62,0.50,0.96)', teal: '(0.16,0.80,0.78)',
  cyan: '(0.24,0.72,0.96)', slate: '(0.42,0.50,0.64)', lslate: '(0.62,0.70,0.84)', dark: '(0.08,0.13,0.25)', white: '(0.92,0.96,1.0)',
};
const mat = (name, color, metal = 0.25, rough = 0.38) => `mat("${name}", color=${color}, metallic=${metal}, roughness=${rough})`;

const MODELS = {
  vm: `
body = box(2.0, 0.5, 1.35) | bevel(vertical, 0.12) | ${mat('b', C.blue, 0.35, 0.3)} | move(0, 0, 1.1)
screen = box(1.56, 0.1, 0.9) | ${mat('s', C.dark, 0, 0.2)} | move(0, -0.26, 1.2)
g1 = box(0.34, 0.06, 0.08) | ${mat('g1', C.cyan, 0, 0.3)} | move(-0.5, -0.32, 1.5)
g2 = box(0.6, 0.06, 0.08) | ${mat('g2', C.green, 0, 0.3)} | move(-0.37, -0.32, 1.33)
g3 = box(0.42, 0.06, 0.08) | ${mat('g3', C.amber, 0, 0.3)} | move(-0.46, -0.32, 1.16)
neck = box(0.4, 0.3, 0.42) | ${mat('n', C.slate, 0.2)} | move(0, 0.04, 0.22)
base = box(1.3, 0.8, 0.14) | bevel(vertical, 0.06) | ${mat('ba', C.slate, 0.2)} | move(0, 0, 0.07)
`,
  vnet: `
plate = box(2.6, 2.0, 0.26) | bevel(vertical, 0.2) | ${mat('p', C.blue, 0.3, 0.35)} | move(0, 0, 0.13)
inner = box(2.1, 1.5, 0.12) | bevel(vertical, 0.14) | ${mat('i', C.dblue, 0.2, 0.4)} | move(0, 0, 0.3)
n1 = box(0.44, 0.44, 0.44) | bevel(vertical, 0.08) | ${mat('n1', C.cyan, 0.3, 0.3)} | move(-0.62, 0.28, 0.56)
n2 = box(0.44, 0.44, 0.44) | bevel(vertical, 0.08) | ${mat('n2', C.green, 0.3, 0.3)} | move(0.08, 0.0, 0.56)
n3 = box(0.44, 0.44, 0.44) | bevel(vertical, 0.08) | ${mat('n3', C.amber, 0.3, 0.3)} | move(0.62, 0.32, 0.56)
`,
  firewall: `
brick = box(0.74, 0.5, 0.42) | bevel(vertical, 0.07) | ${mat('bk', C.amber, 0.1, 0.5)}
half = box(0.46, 0.5, 0.42) | bevel(vertical, 0.07) | ${mat('kh', C.amber, 0.1, 0.5)}
hot = box(0.46, 0.5, 0.42) | bevel(vertical, 0.07) | ${mat('ht', C.rose, 0.1, 0.5)}
row1 = [brick | move(-0.8 + i * 0.8, 0, 0.23) for i in range(3)]
row2 = [half | move(-1.0 + i * 0.8, 0, 0.67) for i in range(3)]
row3 = [brick | move(-0.8, 0, 1.11), hot | move(0, 0, 1.11), brick | move(0.8, 0, 1.11)]
`,
  db: `
c1 = cyl(0.95, 0.5, segs=44) | bevel(top_rim, 0.08) | ${mat('c1', C.green, 0.25, 0.4)} | move(0, 0, 0.25)
c2 = cyl(0.95, 0.5, segs=44) | bevel(top_rim, 0.08) | ${mat('c2', C.green, 0.25, 0.4)} | move(0, 0, 0.72)
c3 = cyl(0.95, 0.5, segs=44) | bevel(top_rim, 0.08) | ${mat('c3', C.teal, 0.25, 0.35)} | move(0, 0, 1.19)
dot = cyl(0.3, 0.06, segs=28) | ${mat('d', C.white, 0.1, 0.4)} | move(0, 0, 1.47)
`,
  storage: `
body = box(2.2, 1.5, 0.92) | bevel(vertical, 0.2) | ${mat('b', C.green, 0.25, 0.4)} | move(0, 0, 0.46)
lid = box(1.7, 1.05, 0.12) | bevel(vertical, 0.12) | ${mat('l', C.teal, 0.25, 0.35)} | move(0, 0, 0.98)
d1 = cyl(0.27, 0.24, segs=30) | bevel(top_rim, 0.05) | ${mat('d1', C.cyan, 0.3, 0.3)} | move(-0.52, 0.12, 1.16)
d2 = cyl(0.27, 0.24, segs=30) | bevel(top_rim, 0.05) | ${mat('d2', C.cyan, 0.3, 0.3)} | move(0, 0.12, 1.16)
d3 = cyl(0.27, 0.24, segs=30) | bevel(top_rim, 0.05) | ${mat('d3', C.cyan, 0.3, 0.3)} | move(0.52, 0.12, 1.16)
`,
  aks: `
c = box(0.74, 0.74, 0.74) | bevel(vertical, 0.1) | ${mat('c', C.blue, 0.3, 0.35)}
v = box(0.74, 0.74, 0.74) | bevel(vertical, 0.1) | ${mat('v', C.violet, 0.3, 0.35)}
cy = box(0.74, 0.74, 0.74) | bevel(vertical, 0.1) | ${mat('y', C.cyan, 0.3, 0.35)}
a = c | move(-0.52, 0.22, 0.37)
b = c | move(0.42, 0.22, 0.37)
d = cy | move(-0.05, -0.52, 0.37)
e = v | move(-0.05, 0.12, 1.09)
`,
  identity: `
body = cone(0.84, 0.36, 1.05, segs=40) | ${mat('b', C.cyan, 0.25, 0.35)} | move(0, 0, 0.53)
head = sphere(0.42, segs=36, rings=18) | ${mat('h', C.white, 0.15, 0.3)} | move(0, 0, 1.46)
`,
  gateway: `
p1 = box(0.44, 0.56, 1.36) | bevel(vertical, 0.08) | ${mat('p1', C.violet, 0.25, 0.35)} | move(-0.78, 0, 0.68)
p2 = box(0.44, 0.56, 1.36) | bevel(vertical, 0.08) | ${mat('p2', C.violet, 0.25, 0.35)} | move(0.78, 0, 0.68)
beam = box(2.3, 0.62, 0.42) | bevel(vertical, 0.1) | ${mat('bm', C.lslate, 0.3, 0.35)} | move(0, 0, 1.58)
floor = box(2.3, 0.9, 0.14) | bevel(vertical, 0.05) | ${mat('fl', C.dblue, 0.2, 0.45)} | move(0, 0, 0.07)
`,
  lb: `
base = cyl(1.0, 0.3, segs=44) | bevel(top_rim, 0.08) | ${mat('b', C.teal, 0.3, 0.32)} | move(0, 0, 0.15)
mid = cyl(0.58, 0.36, segs=36) | bevel(top_rim, 0.08) | ${mat('m', C.cyan, 0.3, 0.3)} | move(0, 0, 0.47)
top = cyl(0.26, 0.3, segs=28) | ${mat('t', C.white, 0.2, 0.3)} | move(0, 0, 0.8)
s = sphere(0.27, segs=28, rings=14) | ${mat('s', C.white, 0.25, 0.3)}
a = s | move(1.32, 0.0, 0.27)
b = s | move(-0.66, 1.14, 0.27)
d = s | move(-0.66, -1.14, 0.27)
`,
  dns: `
stand = cyl(0.46, 0.2, segs=32) | bevel(top_rim, 0.05) | ${mat('st', C.slate, 0.25, 0.4)} | move(0, 0, 0.1)
g = sphere(0.95, segs=40, rings=22) | ${mat('g', C.cyan, 0.3, 0.3)} | move(0, 0, 1.24)
r = torus(1.24, 0.07, segs=48) | ${mat('r', C.white, 0.2, 0.4)} | rot(20, 0, 12) | move(0, 0, 1.24)
`,
  kv: `
safe = box(1.65, 1.3, 1.72) | bevel(vertical, 0.14) | ${mat('s', C.green, 0.3, 0.35)} | move(0, 0, 0.86)
dial = cyl(0.38, 0.2, axis=y, segs=32) | ${mat('d', C.white, 0.3, 0.3)} | move(0, -0.7, 1.1)
hub = cyl(0.15, 0.28, axis=y, segs=24) | ${mat('h', C.amber, 0.5, 0.3)} | move(0, -0.74, 1.1)
handle = box(0.15, 0.16, 0.56) | bevel(vertical, 0.05) | ${mat('hd', C.amber, 0.5, 0.3)} | move(0.42, -0.72, 0.76)
foot = box(1.9, 1.5, 0.14) | bevel(vertical, 0.06) | ${mat('ft', C.dgreen, 0.2, 0.45)} | move(0, 0, 0.07)
`,
  monitor: `
frame = box(2.2, 0.36, 1.38) | bevel(vertical, 0.1) | ${mat('f', C.slate, 0.3, 0.35)} | move(0, 0, 1.2)
screen = box(1.84, 0.1, 1.02) | ${mat('sc', C.dark, 0, 0.25)} | move(0, -0.2, 1.2)
b1 = box(0.26, 0.16, 0.34) | ${mat('b1', C.cyan, 0.1, 0.3)} | move(-0.52, -0.26, 0.95)
b2 = box(0.26, 0.16, 0.6) | ${mat('b2', C.green, 0.1, 0.3)} | move(-0.12, -0.26, 1.08)
b3 = box(0.26, 0.16, 0.84) | ${mat('b3', C.amber, 0.1, 0.3)} | move(0.28, -0.26, 1.2)
stand = box(0.56, 0.3, 0.5) | ${mat('st', C.slate, 0.2)} | move(0, 0.03, 0.28)
base = box(1.3, 0.75, 0.14) | bevel(vertical, 0.06) | ${mat('ba', C.slate, 0.2)} | move(0, 0, 0.07)
`,
  route: `
post = cyl(0.12, 1.95, segs=18) | ${mat('p', C.slate, 0.3, 0.4)} | move(0, 0, 0.98)
base = cyl(0.44, 0.14, segs=30) | ${mat('ba', C.slate, 0.25, 0.4)} | move(0, 0, 0.07)
b1 = box(1.55, 0.16, 0.44) | bevel(vertical, 0.05) | ${mat('b1', C.amber, 0.15, 0.4)} | move(0.34, 0, 1.6)
b2 = box(1.45, 0.16, 0.42) | bevel(vertical, 0.05) | ${mat('b2', C.rose, 0.15, 0.4)} | move(-0.3, -0.02, 1.04)
tip = box(0.3, 0.17, 0.3) | bevel(vertical, 0.04) | ${mat('tp', C.amber, 0.15, 0.4)} | rot(0, 45, 0) | move(1.18, 0, 1.6)
`,
  shield: `
h1 = cyl(1.08, 0.32, segs=6) | bevel(vertical, 0.06) | ${mat('h1', C.rose, 0.3, 0.35)} | rot(90, 0, 0) | rot(0, 0, 0) | move(0, 0, 1.0)
h2 = cyl(0.66, 0.16, segs=6) | ${mat('h2', C.amber, 0.2, 0.35)} | rot(90, 0, 0) | move(0, -0.2, 1.0)
h3 = cyl(0.3, 0.14, segs=6) | ${mat('h3', C.white, 0.2, 0.3)} | rot(90, 0, 0) | move(0, -0.3, 1.0)
`,
  cloud: `
s1 = sphere(0.6, segs=32, rings=16) | ${mat('s1', C.lslate, 0.25, 0.4)} | scale(1, 0.8, 1) | move(-0.66, 0, 0.72)
s2 = sphere(0.82, segs=36, rings=18) | ${mat('s2', C.lslate, 0.25, 0.4)} | scale(1, 0.8, 1) | move(0.06, 0, 1.02)
s3 = sphere(0.56, segs=32, rings=16) | ${mat('s3', C.blue, 0.25, 0.4)} | scale(1, 0.8, 1) | move(0.74, 0.05, 0.66)
s4 = sphere(0.48, segs=28, rings=14) | ${mat('s4', C.lslate, 0.25, 0.4)} | scale(1, 0.8, 1) | move(-0.14, 0.3, 0.56)
`,
  pipeline: `
c1 = cyl(0.34, 1.0, segs=32) | bevel(top_rim, 0.08) | ${mat('c1', C.cyan, 0.25, 0.35)} | move(-0.8, 0, 0.5)
c2 = cyl(0.34, 1.0, segs=32) | bevel(top_rim, 0.08) | ${mat('c2', C.violet, 0.25, 0.35)} | move(0, 0, 0.5)
c3 = cyl(0.34, 1.0, segs=32) | bevel(top_rim, 0.08) | ${mat('c3', C.amber, 0.25, 0.35)} | move(0.8, 0, 0.5)
bar = box(1.6, 0.16, 0.16) | ${mat('ba', C.white, 0.2, 0.4)} | move(0, 0.34, 0.5)
`,
  building: `
main = box(1.5, 1.3, 1.7) | bevel(vertical, 0.1) | ${mat('m', C.slate, 0.25, 0.45)} | move(-0.3, 0, 0.85)
annex = box(0.86, 1.0, 1.0) | bevel(vertical, 0.08) | ${mat('a', C.lslate, 0.2, 0.45)} | move(0.88, 0.1, 0.5)
roof = box(1.7, 1.5, 0.16) | bevel(vertical, 0.07) | ${mat('r', C.blue, 0.3, 0.4)} | move(-0.3, 0, 1.78)
w1 = box(0.26, 0.08, 0.3) | ${mat('w1', C.cyan, 0.1, 0.3)} | move(-0.62, -0.66, 1.3)
w2 = box(0.26, 0.08, 0.3) | ${mat('w2', C.cyan, 0.1, 0.3)} | move(-0.24, -0.66, 1.3)
w3 = box(0.26, 0.08, 0.3) | ${mat('w3', C.amber, 0.1, 0.3)} | move(-0.62, -0.66, 0.72)
w4 = box(0.26, 0.08, 0.3) | ${mat('w4', C.cyan, 0.1, 0.3)} | move(-0.24, -0.66, 0.72)
door = box(0.3, 0.08, 0.44) | ${mat('dr', C.dblue, 0.2, 0.4)} | move(0.88, -0.41, 0.22)
`,
  router: `
body = cyl(1.25, 0.44, segs=48) | bevel(top_rim, 0.1) | ${mat('b', C.blue, 0.3, 0.35)} | move(0, 0, 0.22)
top = cyl(1.02, 0.1, segs=44) | ${mat('t', C.dblue, 0.25, 0.4)} | move(0, 0, 0.48)
a1 = box(0.5, 0.2, 0.12) | ${mat('a1', C.cyan, 0.2, 0.3)} | move(0.42, -0.36, 0.57)
a2 = box(0.5, 0.2, 0.12) | ${mat('a2', C.cyan, 0.2, 0.3)} | move(-0.42, 0.36, 0.57)
a3 = box(0.2, 0.5, 0.12) | ${mat('a3', C.amber, 0.2, 0.3)} | move(0.36, 0.42, 0.57)
a4 = box(0.2, 0.5, 0.12) | ${mat('a4', C.amber, 0.2, 0.3)} | move(-0.36, -0.42, 0.57)
`,
  switch: `
body = box(2.7, 1.3, 0.52) | bevel(vertical, 0.1) | ${mat('b', C.teal, 0.25, 0.4)} | move(0, 0, 0.26)
lid = box(2.3, 0.95, 0.1) | bevel(vertical, 0.08) | ${mat('l', C.cyan, 0.25, 0.35)} | move(0, 0.05, 0.56)
p = box(0.15, 0.08, 0.16) | ${mat('p', C.dark, 0, 0.3)}
ports = [p | move(-0.84 + i * 0.24, -0.65, 0.2) for i in range(8)]
l = box(0.09, 0.06, 0.06) | ${mat('l2', C.amber, 0.1, 0.3)}
leds = [l | move(-0.84 + i * 0.24, -0.65, 0.4) for i in range(8)]
`,
  server: `
rack = box(1.3, 1.3, 2.2) | bevel(vertical, 0.1) | ${mat('r', C.slate, 0.3, 0.4)} | move(0, 0, 1.1)
s1 = box(0.9, 0.06, 0.12) | ${mat('s1', C.dark, 0, 0.3)} | move(0, -0.66, 1.7)
s2 = box(0.9, 0.06, 0.12) | ${mat('s2', C.dark, 0, 0.3)} | move(0, -0.66, 1.3)
s3 = box(0.9, 0.06, 0.12) | ${mat('s3', C.dark, 0, 0.3)} | move(0, -0.66, 0.9)
s4 = box(0.9, 0.06, 0.12) | ${mat('s4', C.dark, 0, 0.3)} | move(0, -0.66, 0.5)
e1 = box(0.1, 0.08, 0.1) | ${mat('e1', C.green, 0.1, 0.3)} | move(-0.42, -0.67, 1.7)
e2 = box(0.1, 0.08, 0.1) | ${mat('e2', C.green, 0.1, 0.3)} | move(-0.42, -0.67, 1.3)
e3 = box(0.1, 0.08, 0.1) | ${mat('e3', C.amber, 0.1, 0.3)} | move(-0.42, -0.67, 0.9)
e4 = box(0.1, 0.08, 0.1) | ${mat('e4', C.cyan, 0.1, 0.3)} | move(-0.42, -0.67, 0.5)
`,
  ap: `
base = cyl(0.6, 0.16, segs=36) | bevel(top_rim, 0.05) | ${mat('ba', C.slate, 0.25, 0.4)} | move(0, 0, 0.08)
pole = cyl(0.11, 0.92, segs=18) | ${mat('po', C.lslate, 0.3, 0.4)} | move(0, 0, 0.62)
puck = cyl(0.74, 0.3, segs=44) | bevel(top_rim, 0.09) | ${mat('pk', C.cyan, 0.3, 0.3)} | move(0, 0, 1.25)
ring = torus(0.9, 0.06, segs=44) | ${mat('rg', C.white, 0.2, 0.4)} | move(0, 0, 1.27)
dot = cyl(0.16, 0.08, segs=24) | ${mat('dt', C.white, 0.2, 0.3)} | move(0, 0, 1.43)
`,
  controller: `
box1 = box(1.7, 1.1, 0.56) | bevel(vertical, 0.1) | ${mat('b', C.violet, 0.3, 0.38)} | move(0, 0, 0.28)
lid = box(1.3, 0.8, 0.08) | bevel(vertical, 0.06) | ${mat('l', C.white, 0.2, 0.35)} | move(0, 0.05, 0.6)
a = cyl(0.05, 0.9, segs=12) | ${mat('a', C.lslate, 0.3, 0.4)}
ant1 = a | move(-0.55, 0.42, 0.95)
ant2 = a | move(0.0, 0.42, 0.95)
ant3 = a | move(0.55, 0.42, 0.95)
t1 = sphere(0.09, segs=16, rings=10) | ${mat('t', C.amber, 0.2, 0.3)} | move(-0.55, 0.42, 1.42)
t2 = sphere(0.09, segs=16, rings=10) | ${mat('t', C.amber, 0.2, 0.3)} | move(0.0, 0.42, 1.42)
t3 = sphere(0.09, segs=16, rings=10) | ${mat('t', C.amber, 0.2, 0.3)} | move(0.55, 0.42, 1.42)
p = box(0.16, 0.07, 0.14) | ${mat('p', C.dark, 0, 0.3)}
ports = [p | move(-0.5 + i * 0.25, -0.56, 0.26) for i in range(5)]
`,
};

const want = process.argv.slice(2);
const names = Object.keys(MODELS).filter((n) => !want.length || want.includes(n));
const eng = await loadSculta();
for (const d of OUT_DIRS) fs.mkdirSync(d, { recursive: true });
let ok = 0;
for (const name of names) {
  const s = eng.createSession();
  try {
    await s.eval(MODELS[name]);
    const png = await s.exportViewPngBytes({ view: 'iso', size: 256, transparent: true, labels: false, scene: true });
    for (const d of OUT_DIRS) fs.writeFileSync(path.join(d, `${name}.png`), png);
    ok++;
    console.log('ok', name, png.length, 'bytes');
  } catch (e) {
    console.log('FAIL', name, String(e.message || e).slice(0, 160));
  } finally {
    s.free?.();
  }
}
console.log(`rendered ${ok}/${names.length}`);
