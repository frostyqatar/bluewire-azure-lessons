/*
 * verify.mjs — opens every topic in a real browser, steps through it, and
 * reports errors + screenshots.
 *
 *   node tools/verify.mjs                 # audit all lessons (no screenshots)
 *   node tools/verify.mjs shots 1         # screenshots for module 1
 *   node tools/verify.mjs shots 1 3       # module 1, topic 3
 *   BASE=http://localhost:4180/ node tools/verify.mjs audit
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('D:/Development/adhd/node_modules/playwright')); }

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'shots');
const BASE = process.env.BASE || 'http://localhost:4180/';
const mode = process.argv[2] || 'audit';
const argM = process.argv[3] ? Number(process.argv[3]) : null;
const argT = process.argv[4] ? Number(process.argv[4]) : null;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__bw || document.querySelector('.topbar'));
const lessons = await page.evaluate(() => {
  // read the module data from the DOM-independent globals if exposed, else parse the outline
  const st = window.__bw;
  return st ? st.flatLessons.map((f) => ({ mi: f.mi, ti: f.ti, title: f.lesson.title, engine: f.lesson.engine, m: f.m.title })) : null;
});
if (!lessons) { console.error('window.__bw not exposed'); process.exit(1); }

if (mode === 'shots') {
  fs.mkdirSync(OUT, { recursive: true });
  const list = lessons.filter((l) => (argM == null || l.mi === argM - 1) && (argT == null || l.ti === argT - 1));
  for (const l of list) {
    await page.goto(BASE + `#/m/${l.mi + 1}/${l.ti + 1}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(900);
    const n = await page.evaluate(() => window.__bw.steps());
    for (let s = 0; s < n; s++) {
      if (s > 0) { await page.evaluate((i) => window.__bw.goto(i), s); await page.waitForTimeout(1500); }
      const name = `m${String(l.mi + 1).padStart(2, '0')}t${l.ti + 1}s${s + 1}.png`;
      await page.screenshot({ path: path.join(OUT, name) });
    }
    console.log(`shots ${l.mi + 1}/${l.ti + 1} ${l.engine} ${l.title} (${n} steps)`);
  }
  console.log('errors:', errors.length); errors.slice(0, 12).forEach((e) => console.log('  ', e));
  await browser.close();
  process.exit(0);
}

/* ---------- audit: every lesson must render, step through, and stay clean ---------- */
let bad = 0;
const t0 = Date.now();
for (const l of lessons) {
  if (argM != null && l.mi !== argM - 1) continue;
  if (argT != null && l.ti !== argT - 1) continue;
  const errBefore = errors.length;
  await page.goto(BASE + `#/m/${l.mi + 1}/${l.ti + 1}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(450);
  const info = await page.evaluate(async () => {
    const bw = window.__bw;
    const problems = [];
    const n = bw.steps();
    const title = document.querySelector('.sc-title')?.innerText || '';
    if (!title) problems.push('no step title');
    const hasStage = !!document.querySelector('#stage');
    if (!hasStage) problems.push('no stage');
    let steps = 0;
    for (let s = 0; s < n; s++) {
      if (s > 0) { bw.next(); await new Promise((r) => setTimeout(r, 60)); }
      steps++;
      if (!document.querySelector('.sc-title')?.innerText && !document.querySelector('#stepCard .sc-title')) problems.push('empty step card at ' + s);
    }
    return { problems, n, steps, engine: bw.lesson().engine };
  });
  if (errors.length > errBefore) bad++;
  if (info.problems.length) bad++;
  const flag = info.problems.length || errors.length > errBefore ? '✗' : '✓';
  console.log(`${flag} m${String(l.mi + 1).padStart(2, '0')} t${String(l.ti + 1).padStart(2, '0')} ${info.engine.padEnd(5)} ${l.title} (${info.steps}/${info.n})${info.problems.length ? ' · ' + info.problems.join('; ') : ''}`);
}
console.log(`\nAudited in ${((Date.now() - t0) / 1000).toFixed(1)}s · problems: ${bad} · js errors: ${errors.length}`);
errors.slice(0, 15).forEach((e) => console.log('  ', e));
await browser.close();
