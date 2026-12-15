/*
 * app.js — Bluewire shell: routing, outline, home, lesson runtime and panels.
 * Engines: flow (topology + packet), rules (priority evaluation), calc (live
 * calculators with missions) and quiz (scenario trainer). See engine/.
 */

import { icon, brandMark, kindOf } from './engine/icons.js';
import { esc, store, clamp, cx, prefersReducedMotion } from './engine/util.js';
import { Stage } from './engine/stage.js';
import { BenchStage } from './engine/bench/stage.js';
import { compileFlow, flowCases } from './engine/flow.js';
import { compileRules } from './engine/rules.js';
import { codeLines } from './engine/highlight.js';
import { modules, stats, flatLessons, findLesson, neighbors } from './data/index.js';

const $ = (sel, root = document) => root.querySelector(sel);
const app = $('#app');

const S = {
  view: 'home', mi: 0, ti: 0, step: 0,
  rt: null,
  done: new Set(store.get('done', [])),
  playing: false, playT: null,
  pal: { open: false, items: [], active: 0 },
};

const keyOf = (mi, ti) => `${mi}:${ti}`;
const isDone = (mi, ti) => S.done.has(keyOf(mi, ti));
const reduced = prefersReducedMotion();

/* ============================================================
 * Shell
 * ============================================================ */
function buildShell() {
  app.innerHTML = `
    <header class="topbar">
      <button class="brand" type="button" data-act="home" title="Bluewire home">
        ${brandMark(28)}
        <span class="brand-name">Bluewire</span>
        <span class="brand-tag">Azure labs</span>
      </button>
      <nav class="tabs" aria-label="Sections">
        <button class="tab on" type="button" data-act="home" data-tab="home">${icon('layers', 15)}<span>Modules</span></button>
        <button class="tab" type="button" data-act="how" data-tab="how">${icon('book', 15)}<span>How it works</span></button>
      </nav>
      <div class="top-right">
        <button class="search-btn" type="button" data-act="search" title="Search topics (Ctrl K)">
          ${icon('search', 15)}<span class="sb-txt">Search ${stats.topics} topics…</span><kbd>Ctrl K</kbd>
        </button>
        <button class="icon-btn outline-btn" type="button" data-act="outline" title="Toggle course outline" aria-label="Toggle course outline">${icon('panel', 16)}</button>
      </div>
    </header>
    <div class="shell" id="shell">
      <aside class="outline" id="outline" aria-label="Course outline"></aside>
      <div class="scrim" data-act="outline"></div>
      <main class="main" id="main"></main>
      <aside class="side" id="side" aria-label="Lesson panels"></aside>
    </div>
    <div class="palette" id="palette" role="dialog" aria-modal="true" aria-label="Search topics">
      <div class="pal-box">
        <div class="pal-input">${icon('search', 16)}<input id="pal-input" type="text" placeholder="Search ${stats.topics} topics, services, commands…" autocomplete="off" spellcheck="false" aria-label="Search topics"/><kbd>esc</kbd></div>
        <div class="pal-list" id="pal-list"></div>
        <div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> open</span><span>${icon('command', 12)} ${stats.topics} interactive topics</span></div>
      </div>
    </div>
    <dialog class="sheet" id="sheet" aria-label="How Bluewire works"></dialog>
  `;
  app.style.setProperty('--topics', stats.topics);
}

/* ============================================================
 * Outline (left sidebar)
 * ============================================================ */
function moduleDone(m) {
  return m.topics.reduce((a, _, ti) => a + (isDone(m.i, ti) ? 1 : 0), 0);
}

function renderOutline() {
  const total = stats.topics;
  const done = S.done.size;
  const pct = Math.round((done / total) * 100);
  const items = modules.map((m) => {
    const open = S.view === 'lesson' && m.i === S.mi;
    const dn = moduleDone(m);
    const topics = open ? `<ol class="ol-topics">${m.topics.map((l, ti) => {
      const on = ti === S.ti, d = isDone(m.i, ti);
      return `<li><button type="button" class="ol-topic${on ? ' on' : ''}${d ? ' done' : ''}" data-act="topic" data-mi="${m.i}" data-ti="${ti}">
        <span class="ol-dot">${d ? icon('check', 10) : ti + 1}</span><span class="ol-t">${esc(l.title)}</span>${on ? '<span class="ol-now">now</span>' : ''}
      </button></li>`;
    }).join('')}</ol>` : '';
    return `<li class="ol-mod${open ? ' open' : ''}">
      <button type="button" class="ol-modhead" data-act="module" data-mi="${m.i}" aria-expanded="${open}">
        <span class="ol-num tone-${m.tone}">${String(m.n).padStart(2, '0')}</span>
        <span class="ol-mt"><b>${esc(m.title)}</b><i>${dn}/${m.topics.length} done</i></span>
        <span class="ol-chev">${icon(open ? 'chevD' : 'chevR', 13)}</span>
      </button>${topics}</li>`;
  }).join('');
  $('#outline').innerHTML = `
    <div class="ol-head">
      <span class="card-ico">${icon('layers', 14)}</span><b>Course</b><span class="pill">${stats.modules} modules · ${total} topics</span>
    </div>
    <div class="ol-body"><ol class="ol-mods">${items}</ol></div>
    <div class="ol-foot">
      <div class="olp-top"><span>Your progress</span><b>${done} / ${total}</b></div>
      <div class="olp-bar"><i style="width:${pct}%"></i></div>
    </div>`;
}

/* ============================================================
 * Home
 * ============================================================ */
function renderHome() {
  stopPlay();
  S.view = 'home'; S.rt = null;
  app.classList.add('is-home');
  app.classList.remove('has-lesson');
  document.title = 'Bluewire · Interactive Azure Engineering';
  closeOutline();
  const done = S.done.size;
  const last = store.get('last', null);
  const lastL = last ? findLesson(last.mi, last.ti) : null;
  const cont = lastL && !isDone(last.mi, last.ti) ? lastL : null;
  const firstUndone = flatLessons.find((x) => !isDone(x.mi, x.ti)) || flatLessons[0];
  const startL = cont || firstUndone;

  $('#side').innerHTML = '';
  $('#main').innerHTML = `
    <div class="home">
      <section class="hero">
        <div class="hero-kicker">${icon('bolt', 13)} 20 modules · ${stats.topics} interactive topics · 4 lab engines</div>
        <h1>Azure, <em>wired up.</em></h1>
        <p class="hero-sub">The full Azure engineering curriculum as hands-on lab lessons. Every topic is something you click, tweak and watch run: packets fly across topologies, rule lists evaluate live, CIDR plans recompute as you drag, and scenarios check your judgement.</p>
        <div class="hero-cta">
          <button class="btn primary lg" type="button" data-act="topic" data-mi="${startL.mi}" data-ti="${startL.ti}">
            ${cont ? 'Continue' : done ? 'Keep going' : 'Start learning'} ${icon('arrowRight', 15)}
          </button>
          <span class="hero-next">${cont ? 'Up next:' : 'Start here:'} <b>${esc(startL.lesson.title)}</b> <i>· Module ${startL.m + 1} ${esc(startL.m.title)}</i></span>
        </div>
        <div class="hero-stats">
          <div><b>${done}<i>/${stats.topics}</i></b><span>topics completed</span></div>
          <div><b>${modules.filter((m) => moduleDone(m.i === undefined ? { ...m, i: 0 } : m) > 0).length ?? 0}<i>/20</i></b><span>modules touched</span></div>
          <div><b>${Math.round((done / stats.topics) * 100)}<i>%</i></b><span>of the curriculum</span></div>
        </div>
      </section>
      <section class="mods">
        ${modules.map((m) => {
          const dn = moduleDone(m);
          const p = Math.round((dn / m.topics.length) * 100);
          const first = m.topics.findIndex((_, ti) => !isDone(m.i, ti));
          const target = first < 0 ? 0 : first;
          return `<button type="button" class="mod-card tone-${m.tone}" data-act="topic" data-mi="${m.i}" data-ti="${target}">
            <div class="mc-top"><span class="mc-num">${String(m.n).padStart(2, '0')}</span><span class="mc-count">${dn}/${m.topics.length}${dn === m.topics.length ? ' ✓' : ''}</span></div>
            <h3>${esc(m.title)}</h3>
            <p>${esc(m.blurb)}</p>
            <div class="mc-bar"><i style="width:${p}%"></i></div>
            <div class="mc-cta">${dn ? 'Continue module' : 'Open module'} ${icon('arrowRight', 13)}</div>
          </button>`;
        }).join('')}
      </section>
      <footer class="home-foot">Bluewire is an independent, unofficial study lab for Azure engineers. Icons are monogram glyphs; CLI snippets are illustrative — always confirm against current Microsoft Learn docs before shipping to production.</footer>
    </div>`;
  renderOutline();
  syncTabs('home');
}

/* ============================================================
 * Lesson view skeleton
 * ============================================================ */
function lessonSkeleton(m, l) {
  const isBench = l.engine === 'bench';
  const isWorld = l.engine === 'flow' || l.engine === 'rules' || isBench;
  return `
    <div class="lesson">
      <div class="lv-head">
        <div class="crumb"><span class="tone-${m.tone}">${String(m.n).padStart(2, '0')}</span><i>·</i><span>${esc(m.title)}</span><i>/</i><span>Topic ${S.ti + 1} of ${m.topics.length}</span></div>
        <h1>${esc(l.title)}</h1>
        <p class="hook">${l.hook || ''}</p>
      </div>
      <div class="stage-wrap">
        <div class="stage${isWorld ? '' : ' stage--alt'}${isBench ? ' stage--bench' : ''}" id="stage">
          ${isBench ? `
          <canvas id="bench-canvas" aria-label="Interactive 3D network bench. Drag to rotate, scroll to zoom, click a device to inspect it."></canvas>
          <div class="casebar" id="casebar"></div>
          <div class="legend" id="legend"></div>
          <div class="hud" id="hud">
            <button type="button" data-act="hud-play" title="Autoplay steps (P)" aria-label="Autoplay steps">${icon('play', 15)}</button>
            <button type="button" data-act="hud-replay" title="Replay this step (R)" aria-label="Replay this step">${icon('replay', 15)}</button>
          </div>` : isWorld ? `
          <div class="stage-grid"></div>
          <div class="aura"></div>
          <div class="casebar" id="casebar"></div>
          <div class="legend" id="legend"></div>
          <div class="camera" id="camera">
            <div class="world" id="world">
              <svg class="edges" id="edges" aria-hidden="true"></svg>
              <div class="callouts" id="callouts"></div>
            </div>
            <div class="pkt" id="pkt" aria-hidden="true"></div>
            <svg class="leaders" id="leaders" aria-hidden="true"></svg>
          </div>
          <div class="hud" id="hud">
            <button type="button" data-act="hud-play" title="Autoplay steps (P)" aria-label="Autoplay steps">${icon('play', 15)}</button>
            <button type="button" data-act="hud-replay" title="Replay this step (R)" aria-label="Replay this step">${icon('replay', 15)}</button>
          </div>` : ''}
          <div class="stage-alt" id="stage-alt"></div>
        </div>
        <div class="strip" id="strip" role="navigation" aria-label="Steps"></div>
      </div>
    </div>`;
}

function sideSkeleton() {
  $('#side').innerHTML = `
    <section class="card step-card" id="stepCard" aria-live="polite"></section>
    <section class="card insp-card" id="inspCard"></section>
    <section class="card code-card" id="codeCard"></section>`;
}

/* ============================================================
 * Navigation
 * ============================================================ */
function openLesson(mi, ti, { push = true } = {}) {
  const m = modules[mi], l = m?.topics[ti];
  if (!l) return;
  stopPlay();
  closePalette(); closeOutline(); closeSheet();
  S.mi = mi; S.ti = ti; S.step = 0; S.view = 'lesson';
  app.classList.remove('is-home');
  app.classList.add('has-lesson');
  document.title = `${l.title} · Bluewire`;

  $('#main').innerHTML = lessonSkeleton(m, l);
  sideSkeleton();
  const stageEl = $('#stage');
  S.rt = { lesson: l, m, mi, ti, engine: l.engine || 'flow', stage: null, qPick: {}, pinned: null };
  $('#side').classList.toggle('is-calc', S.rt.engine === 'calc');

  if (S.rt.engine === 'flow' || S.rt.engine === 'bench') initFlow(S.rt, stageEl);
  else if (S.rt.engine === 'rules') initRules(S.rt, stageEl);
  else if (S.rt.engine === 'calc') initCalc(S.rt, stageEl);
  else initQuiz(S.rt, stageEl);

  if (push) setHash(`#/m/${mi + 1}/${ti + 1}`);
  store.set('last', { mi, ti });
  renderOutline();
  scrollMainTop();
  gotoStep(0, { instant: true });
}

function nextTopic() {
  const nb = neighbors(S.mi, S.ti);
  if (nb.next) openLesson(nb.next.mi, nb.next.ti);
  else renderHome();
}
function prevTopic() {
  const nb = neighbors(S.mi, S.ti);
  if (nb.prev) openLesson(nb.prev.mi, nb.prev.ti);
}

/* ============================================================
 * FLOW engine
 * ============================================================ */
function initFlow(rt, stageEl) {
  rt.cases = flowCases(rt.lesson);
  rt.caseIndex = 0;
  rt.compiled = compileFlow(rt.cases[0]);
  rt.frames = rt.compiled.frames;
  rt.nodeInfo = rt.compiled.nodeInfo;
  rt.stage = rt.engine === 'bench'
    ? new BenchStage(stageEl, { onSelect: (id) => onNodeSelect(rt, id) })
    : new Stage(stageEl, { onSelect: (id) => onNodeSelect(rt, id) });
  rt.stage.clearAll();
}

function flowSetCase(rt, i) {
  rt.caseIndex = clamp(i, 0, rt.cases.length - 1);
  rt.compiled = compileFlow(rt.cases[rt.caseIndex]);
  rt.frames = rt.compiled.frames;
  rt.pinned = null;
  rt.stage.clearAll();
  gotoStep(0, { instant: true });
}

/* ============================================================
 * RULES engine
 * ============================================================ */
function initRules(rt, stageEl) {
  const l = rt.lesson;
  rt.rulesState = { reqIndex: 0, on: {} };
  for (const t of l.toggles || []) rt.rulesState.on[t.id] = !!t.def;
  rt.stage = new Stage(stageEl, { onSelect: () => {} });
  recompileRules(rt);
}

function recompileRules(rt, { keepStep = false } = {}) {
  const comp = compileRules(rt.lesson, rt.rulesState);
  rt.frames = comp.frames;
  rt.world = comp.world;
  if (keepStep) gotoStep(S.step, { instant: true });
  else { rt.stage.clearAll(); gotoStep(0, { instant: true }); }
}

/* ============================================================
 * Step navigation (all engines)
 * ============================================================ */
function frameCount(rt) {
  if (rt.engine === 'flow' || rt.engine === 'rules' || rt.engine === 'bench') return rt.frames.length;
  if (rt.engine === 'calc') return rt.calcFrames.length;
  return rt.lesson.scenarios.length;
}

function gotoStep(i, { instant = false, replay = false } = {}) {
  const rt = S.rt;
  if (!rt) return;
  const n = frameCount(rt);
  i = clamp(i, 0, n - 1);
  S.step = i;
  rt.qPicker = rt.qPicker || {};
  if (S.view === 'lesson') store.set('last', { mi: rt.mi, ti: rt.ti, step: i });

  if (rt.engine === 'flow' || rt.engine === 'rules' || rt.engine === 'bench') {
    const frame = rt.frames[i];
    rt.pinned = null;
    let endTime = 0;
    if (replay) { rt.stage.replay(); endTime = 900; }
    else {
      const res = rt.stage.setFrame(frame, { instant });
      endTime = res?.endTime || 500;
    }
    renderFlowChrome(rt);
    renderSide(frame.side, { rt, no: i + 1, total: n, frame });
    renderStrip(rt);
    renderCasebar(rt);
    renderLegend(rt);
    if (i === n - 1) markDone(rt.mi, rt.ti);
    if (!instant) schedulePlay(endTime);
  } else if (rt.engine === 'calc') {
    const frame = rt.calcFrames[i];
    renderSide(frame, { rt, no: i + 1, total: n, frame, calc: true });
    renderCalcInspector(rt);
    $('#strip').innerHTML = '';
    $('#strip').style.display = 'none';
    if (i === n - 1 && !rt.lesson.mission) markDone(rt.mi, rt.ti);
  } else {
    renderQuiz(rt);
  }
  updateHud(rt);
}

function stepNext() {
  const rt = S.rt;
  if (!rt) return;
  const n = frameCount(rt);
  if (S.step < n - 1) { gotoStep(S.step + 1); return; }
  if (rt.engine === 'calc' && rt.lesson.mission && !rt.missionOk) return; // mission still open: stay
  nextTopic();
}
function stepPrev() {
  if (S.step > 0) gotoStep(S.step - 1);
}

/* ============================================================
 * Chrome for flow / rules
 * ============================================================ */
function renderFlowChrome(rt) {
  // nothing structural: stage is live; strip + side are rendered separately
}

function renderCasebar(rt) {
  const l = rt.lesson;
  const el = $('#casebar');
  if (!el) return;
  if (rt.engine === 'rules') {
    const reqs = (l.requests || []).map((r, i) => `<button type="button" class="seg${i === rt.rulesState.reqIndex ? ' on' : ''}" data-act="req" data-i="${i}">${esc(r.tab || r.label)}</button>`).join('');
    const toggles = (l.toggles || []).map((t) => `<button type="button" class="tog${rt.rulesState.on[t.id] ? ' on' : ''}" data-act="toggle" data-id="${esc(t.id)}" aria-pressed="${!!rt.rulesState.on[t.id]}"><i></i>${esc(t.label)}</button>`).join('');
    el.innerHTML = `<span class="cb-label">Try a request</span><div class="seg-group">${reqs}</div>${toggles}`;
    fitAfterCasebar(rt, el);
    return;
  }
  if (rt.cases.length > 1) {
    el.innerHTML = `<span class="cb-label">Try it</span><div class="seg-group">${rt.cases.map((c, i) => `<button type="button" class="seg${i === rt.caseIndex ? ' on' : ''}" data-act="case" data-i="${i}">${esc(c.label)}</button>`).join('')}</div>`;
  } else {
    el.innerHTML = `<span class="cb-hint">${icon('target', 12)} ${esc(l.hint || (rt.engine === 'bench' ? '3D bench · drag to orbit · click a device' : 'Interactive topology · click any box to inspect'))}</span>`;
  }
  fitAfterCasebar(rt, el);
}

/* The case bar overlays the stage; when it wraps to more lines, refit the camera below it. */
function fitAfterCasebar(rt, el) {
  const h = Math.ceil(el.getBoundingClientRect().height);
  if (rt._cbH === h) return;
  rt._cbH = h;
  if (rt.stage?.frame && S.rt === rt) requestAnimationFrame(() => rt.stage.fit(false));
}

function legendItems(rt) {
  if (rt.engine === 'rules') {
    return [['ok', 'allow'], ['warn', 'being checked'], ['bad', 'deny'], ['ink', 'skipped']];
  }
  return rt.lesson.legend || [['ok', 'active / allowed'], ['warn', 'inspecting'], ['bad', 'blocked'], ['spot', 'current hop']];
}

function renderLegend(rt) {
  const el = $('#legend');
  if (!el) return;
  el.innerHTML = legendItems(rt).map(([tone, text]) => `<span class="lg"><i class="tone-${tone}"></i>${esc(text)}</span>`).join('');
  const stage = el.closest('.stage');
  const shown = !!el.innerHTML.trim() && getComputedStyle(el).display !== 'none';
  if (stage) stage.classList.toggle('has-legend', shown);
  const cb = $('#casebar');
  if (cb && rt?.stage) fitAfterCasebar(rt, cb);
}

/* ============================================================
 * Side panels: step card, inspector, code
 * ============================================================ */
function tagClass(tag) {
  return 'tag tag-' + String(tag || 'step').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function qBoxHtml(q, picked, key) {
  if (!q) return '';
  const done = picked != null;
  const ok = picked === q.a;
  return `<div class="qbox${done ? ' done' : ''}${done ? (ok ? ' ok' : ' no') : ''}">
    <div class="qbox-head">${icon('sparkles', 12)} Quick check</div>
    <div class="qbox-q">${q.ask}</div>
    <div class="qbox-opts">${q.opts.map((o, i) => {
      let cls = '';
      if (done && i === q.a) cls = ' right';
      if (done && i === picked && !ok) cls = ' wrong';
      return `<button type="button" class="${cls}" data-act="qpick" data-k="${key}" data-i="${i}" ${done ? 'disabled' : ''}><span>${String.fromCharCode(65 + i)}</span>${esc(o)}</button>`;
    }).join('')}</div>
    ${done ? `<div class="qbox-why">${ok ? '<b>Correct.</b> ' : '<b>Not quite.</b> '}${q.why || ''}</div>` : ''}
  </div>`;
}

function renderSide(side, { rt, no, total, frame, calc = false }) {
  const nb = neighbors(rt.mi, rt.ti);
  const isLast = no >= total;
  let nextLabel, nextKind;
  if (!isLast) { nextKind = 'step'; nextLabel = side.nextTitle || (rt.frames ? rt.frames[no]?.side?.title : '') || ''; }
  else if (nb.next) { nextKind = 'topic'; nextLabel = findLesson(nb.next.mi, nb.next.ti).lesson.title; }
  else { nextKind = 'home'; nextLabel = 'Back to all modules'; }

  const q = side.q;
  const qKey = `${rt.mi}:${rt.ti}:${no}`;
  const picked = rt.qPicker?.[qKey];

  let nav = '';
  if (calc && total === 1) {
    nav = `<button type="button" class="btn primary grow" data-act="next"><span class="bn-txt"><span class="bn-k">${nb.next ? 'Next topic:' : 'Done:'}</span> <span class="bn-t">${esc(nextLabel)}</span></span>${icon('arrowRight', 15)}</button>`;
  } else {
    nav = `<button type="button" class="btn ghost" data-act="prev" ${no <= 1 ? 'disabled' : ''}>${icon('chevL', 15)}<span>Back</span></button>
      <button type="button" class="btn primary" data-act="next"><span class="bn-txt"><span class="bn-k">${nextKind === 'step' ? 'Next:' : nextKind === 'topic' ? 'Next topic:' : 'Finish:'}</span> <span class="bn-t">${esc(nextLabel)}</span></span>${icon('arrowRight', 15)}</button>`;
  }

  const card = $('#stepCard');
  card.classList.remove('no-anim');
  card.innerHTML = `
    <div class="sc-top">
      <span class="step-no">STEP <b>${no}</b> <i>/</i> ${total}</span>
      <span class="${tagClass(side.tag)}">${esc(side.tag || 'STEP')}</span>
    </div>
    <div class="sc-swap">
      <h2 class="sc-title">${esc(side.title || '')}</h2>
      <div class="sc-body">${side.say || ''}</div>
      ${qBoxHtml(q, picked, qKey)}
    </div>
    <div class="sc-nav">${nav}</div>`;

  renderInspector(rt, side);
  renderCode(side.code);
}

function renderInspector(rt, side) {
  const el = $('#inspCard');
  if (!el) return;
  if (rt.engine === 'calc') { renderCalcInspector(rt); return; }
  if (rt.pinned && rt.nodeInfo?.[rt.pinned]) {
    const n = rt.nodeInfo[rt.pinned];
    const rows = [['Resource', n.label], ['Role', n.sub || '—'], ...(n.info || [])];
    el.innerHTML = `
      <div class="card-head"><span class="card-ico">${icon('eye', 14)}</span><h3>Inspector</h3><span class="pill accent">pinned</span></div>
      <div class="kv">${rows.map(([k, v]) => `<div class="kv-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>
      <button type="button" class="link-btn" data-act="unpin">${icon('x', 11)} unpin · back to the current step</button>`;
    return;
  }
  const kv = side?.kv || [];
  el.innerHTML = `
    <div class="card-head"><span class="card-ico">${icon('eye', 14)}</span><h3>Inspector</h3><span class="pill">${esc(side?.inspTag || 'live state')}</span></div>
    <div class="kv">${kv.length ? kv.map(([k, v]) => `<div class="kv-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('') : '<div class="kv-empty">Click any box in the diagram to inspect it.</div>'}</div>`;
}

function renderCode(code) {
  const el = $('#codeCard');
  if (!el) return;
  if (!code || !code.text) { el.style.display = 'none'; el.innerHTML = ''; return; }
  el.style.display = '';
  el.innerHTML = `
    <div class="card-head"><span class="card-ico accent">${icon('terminal', 14)}</span><h3>${esc(code.title || 'Config')}</h3><span class="pill">${esc(code.lang || 'Azure CLI')}</span></div>
    <div class="code-scroll"><div class="code">${codeLines(code.text, code.hl || [], code.lang || 'CLI')}</div></div>`;
}

function onNodeSelect(rt, id) {
  if (!rt.nodeInfo?.[id]) return;
  rt.pinned = rt.pinned === id ? null : id;
  document.querySelectorAll('.stage .an.is-pinned').forEach((e) => e.classList.remove('is-pinned'));
  if (rt.pinned) {
    const el = document.querySelector(`.stage .an[data-id="${CSS.escape(id)}"]`);
    el?.classList.add('is-pinned');
  }
  renderInspector(rt, rt.frames?.[S.step]?.side);
}

function renderStrip(rt) {
  const strip = $('#strip');
  if (!strip) return;
  if (rt.engine === 'calc') { strip.style.display = 'none'; strip.innerHTML = ''; return; }
  strip.style.display = '';
  let items = [];
  if (rt.engine === 'flow' || rt.engine === 'rules' || rt.engine === 'bench') {
    items = rt.frames.map((f, i) => ({ label: f.side.strip || f.side.title, title: f.side.title }));
  } else if (rt.engine === 'quiz') {
    items = rt.lesson.scenarios.map((s, i) => ({ label: s.tab || s.t || `Case ${i + 1}`, title: s.t || `Scenario ${i + 1}`, done: rt.qState?.[i]?.solved }));
  }
  strip.innerHTML = `<div class="strip-inner"><span class="strip-k">${rt.engine === 'quiz' ? 'SCENARIOS' : 'IN THIS TOPIC'}</span><ol class="strip-list">${items.map((it, i) => {
    const done = it.done ?? (rt.engine === 'rules' ? i < S.step : i < S.step);
    return `<li><button type="button" class="st-item${i === S.step ? ' on' : ''}${done ? ' done' : ''}" data-act="gostep" data-i="${i}" title="${esc(it.title)}"><span class="dot">${done ? icon('check', 10) : i + 1}</span><span class="lbl">${esc(it.label)}</span></button></li>`;
  }).join('')}</ol><span class="strip-n">${S.step + 1} / ${items.length}</span></div>`;
  const act = strip.querySelector('.st-item.on');
  if (act) {
    const sc = strip.querySelector('.strip-list');
    const left = act.offsetLeft - sc.clientWidth / 2 + act.offsetWidth / 2;
    sc.scrollTo({ left: Math.max(0, left), behavior: reduced ? 'auto' : 'smooth' });
  }
}

/* ============================================================
 * CALC engine
 * ============================================================ */
function initCalc(rt, stageEl) {
  const l = rt.lesson;
  rt.values = {};
  for (const c of l.controls || []) rt.values[c.id] = c.value;
  rt.calcFrames = l.steps?.length
    ? l.steps.map((s, i) => ({ title: s.t, tag: s.tag || 'CONCEPT', say: s.say, code: s.code || null, q: s.q || null }))
    : [{ title: l.cardTitle || 'How it works', tag: l.tag || 'SANDBOX', say: l.explain || '', code: l.code || null, q: l.q || null }];
  rt.touched = false;

  const ctlHtml = (l.controls || []).map((c) => {
    const v = rt.values[c.id];
    const valTxt = `${typeof c.fmt === 'function' ? c.fmt(v) : v}${c.unit || ''}`;
    if (c.type === 'select') {
      return `<label class="ctl"><span class="ctl-top"><span>${esc(c.label)}</span></span><select data-ctl="${esc(c.id)}">${c.options.map((o) => {
        const [val, txt] = Array.isArray(o) ? o : [o, o];
        return `<option value="${esc(val)}"${String(val) === String(v) ? ' selected' : ''}>${esc(txt)}</option>`;
      }).join('')}</select></label>`;
    }
    if (c.type === 'toggle') {
      return `<label class="ctl ctl--row"><span>${esc(c.label)}</span><input type="checkbox" data-ctl="${esc(c.id)}"${v ? ' checked' : ''}/><i class="sw"></i></label>`;
    }
    if (c.type === 'range') {
      return `<label class="ctl"><span class="ctl-top"><span>${esc(c.label)}</span><output data-out="${esc(c.id)}">${esc(valTxt)}</output></span><input type="range" data-ctl="${esc(c.id)}" min="${c.min}" max="${c.max}" step="${c.step || 1}" value="${v}"/></label>`;
    }
    return `<label class="ctl"><span class="ctl-top"><span>${esc(c.label)}</span>${c.unit ? `<em>${esc(c.unit)}</em>` : ''}</span><input type="number" data-ctl="${esc(c.id)}" value="${esc(v)}" step="${c.step || 1}"/></label>`;
  }).join('');

  $('#stage-alt').innerHTML = `
    <div class="calc">
      <div class="try">
        <div class="try-title">${icon('target', 13)} Try it <span>controls change everything live</span></div>
        <div class="try-controls">${ctlHtml}</div>
      </div>
      <div class="calc-out">
        <div class="stats" id="stats"></div>
        <div class="viz" id="viz"></div>
        <div class="mission" id="mission"></div>
      </div>
    </div>`;
  renderCalc(rt);
}

function ctlValue(c, raw, isCheck) {
  if (c.type === 'range' || c.type === 'number') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : c.value;
  }
  if (c.type === 'toggle') return !!isCheck;
  return raw;
}

function renderCalc(rt) {
  const l = rt.lesson;
  let out = {};
  try { out = l.compute(rt.values) || {}; } catch (err) { console.error('compute failed', l.id, err); out = { stats: [], error: String(err) }; }
  rt.out = out;
  const statsEl = $('#stats'), vizEl = $('#viz'), misEl = $('#mission');
  if (!statsEl) return;
  statsEl.innerHTML = (out.stats || []).map((s) => `<div class="stat${s.tone ? ' tone-' + s.tone : ''}">
      <span class="stat-l">${esc(s.label)}</span>
      <span class="stat-v">${esc(String(s.value))}${s.unit ? `<i>${esc(s.unit)}</i>` : ''}</span>
      ${s.sub ? `<span class="stat-s">${esc(s.sub)}</span>` : ''}
    </div>`).join('');
  const viz = out.vizHtml || '';
  if (vizEl.dataset.html !== viz) { vizEl.innerHTML = viz; vizEl.dataset.html = viz; }
  if (l.mission) {
    let ok = false;
    try { ok = !!l.mission.check(rt.values, out); } catch { ok = false; }
    rt.missionOk = ok;
    misEl.className = `mission${ok ? ' ok' : ''}`;
    misEl.innerHTML = `<span class="mis-ico">${icon(ok ? 'check' : 'target', 15)}</span><div class="mis-txt"><b>Mission ${ok ? 'solved' : 'in progress'}</b><span>${l.mission.text}</span></div><span class="mis-flag">${ok ? 'SOLVED ✓' : 'NOT YET'}</span>`;
    if (ok) markDone(rt.mi, rt.ti);
  } else {
    rt.missionOk = true;
    misEl.className = 'mission mission--verdict' + (out.verdict ? (out.verdict.ok ? ' ok' : ' no') : '');
    misEl.innerHTML = out.verdict ? `<span class="mis-ico">${icon(out.verdict.ok ? 'check' : 'x', 15)}</span><div class="mis-txt"><b>${esc(out.verdict.title || (out.verdict.ok ? 'Allowed' : 'Blocked'))}</b><span>${out.verdict.text || ''}</span></div>` : '';
    if (!out.verdict) misEl.style.display = 'none';
  }
  renderCalcInspector(rt);
}

function renderCalcInspector(rt) {
  const el = $('#inspCard');
  if (!el) return;
  const out = rt.out || {};
  const rows = (out.stats || []).map((s) => [s.label, `${s.value}${s.unit ? ' ' + s.unit : ''}`]);
  if (out.verdict?.text) rows.push(['Verdict', out.verdict.title || (out.verdict.ok ? 'OK' : 'Blocked')]);
  const note = out.inspNote || 'Live output. Move the controls and the numbers, diagram and mission update together.';
  el.innerHTML = `
    <div class="card-head"><span class="card-ico">${icon('eye', 14)}</span><h3>Inspector</h3><span class="pill accent">live output</span></div>
    <div class="kv">${rows.map(([k, v]) => `<div class="kv-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>
    <p class="insp-note">${esc(note)}</p>`;
}

/* ============================================================
 * QUIZ engine
 * ============================================================ */
function shuffled(n, seed = 1) {
  const arr = [...Array(n).keys()];
  let s = (seed * 9301 + 49297) % 233280;
  for (let i = n - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr.every((v, i) => v === i)) arr.push(arr.shift());
  return arr;
}

function initQuiz(rt, stageEl) {
  const l = rt.lesson;
  rt.scenarios = l.scenarios || [];
  rt.qState = rt.scenarios.map((s, i) => ({
    solved: false, wrong: false, picked: null,
    order: [], pool: s.type === 'order' ? shuffled(s.items.length, i + 3) : [],
  }));
}

function renderQuiz(rt) {
  const l = rt.lesson;
  const qi = S.step;
  const sc = rt.scenarios[qi];
  const st = rt.qState[qi];
  const n = rt.scenarios.length;
  const solvedCount = rt.qState.filter((x) => x.solved).length;
  const nb = neighbors(rt.mi, rt.ti);
  const last = qi === n - 1;

  /* stage board */
  const facts = (sc.facts || []).map(([k, v]) => `<div class="kv-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  let stamp;
  if (st.solved) stamp = `<div class="q-stamp ok">${icon('check', 16)} CORRECT</div>`;
  else if (st.wrong) stamp = `<div class="q-stamp no">${icon('x', 16)} NOT QUITE — TRY AGAIN</div>`;
  else stamp = `<div class="q-stamp">${icon('target', 16)} YOUR CALL</div>`;
  let extra = '';
  if (sc.type === 'order') {
    const placed = st.order.map((idx, k) => `<span class="ord-chip${st.solved ? ' ok' : ''}"><i>${k + 1}</i>${esc(sc.items[idx])}</span>`).join('');
    extra = `<div class="ord-track">${placed || '<span class="ord-empty">Click the steps on the right in the order they happen…</span>'}</div>`;
  }
  $('#stage-alt').innerHTML = `
    <div class="quiz">
      <div class="qcard tone-${rt.m.tone}">
        <div class="q-top"><span class="q-no">SCENARIO ${qi + 1} / ${n}</span><span class="q-score">${solvedCount} solved</span></div>
        <h3>${esc(sc.t || 'Scenario')}</h3>
        <p class="q-prompt">${sc.brief || sc.q || ''}</p>
        ${facts ? `<div class="q-facts kv">${facts}</div>` : ''}
        ${extra}
        ${stamp}
      </div>
    </div>`;

  /* side step card */
  let body = '';
  if (sc.type === 'order') {
    const remaining = st.pool.filter((idx) => !st.order.includes(idx));
    body = `<p class="q-ask">${sc.q || 'Put these in the right order.'}</p>
      <div class="ord-pool">${remaining.length ? remaining.map((idx) => `<button type="button" class="ord-btn" data-act="oitem" data-i="${idx}" ${st.solved ? 'disabled' : ''}><span>${esc(sc.items[idx])}</span>${icon('plus', 13)}</button>`).join('') : '<span class="ord-done">All steps placed.</span>'}</div>
      <div class="ord-actions">
        ${st.order.length && !st.solved ? `<button type="button" class="btn ghost sm" data-act="oreset">${icon('refresh', 13)} Reset</button>` : ''}
        ${!st.solved && st.order.length === sc.items.length ? `<button type="button" class="btn primary sm" data-act="ocheck"><span class="bn-txt">Check order</span>${icon('check', 14)}</button>` : ''}
      </div>
      ${st.wrong && !st.solved ? `<div class="qbox-why no"><b>Not the order yet.</b> ${sc.hint || 'One of the steps happens earlier or later than you placed it. Reset and try again.'}</div>` : ''}
      ${st.solved ? `<div class="qbox-why ok"><b>Correct order.</b> ${sc.why || ''}</div>` : ''}`;
  } else {
    body = `<p class="q-ask">${sc.q || ''}</p>
      <div class="mc-opts">${sc.opts.map((o, i) => {
        let cls = '';
        if (st.solved && i === sc.a) cls = ' right';
        else if (st.picked === i && !st.solved) cls = ' wrong';
        else if (st.solved) cls = ' dim';
        return `<button type="button" class="mc-opt${cls}" data-act="qopt" data-i="${i}" ${st.solved ? 'disabled' : ''}><span>${String.fromCharCode(65 + i)}</span><em>${esc(o)}</em></button>`;
      }).join('')}</div>
      ${st.wrong && !st.solved ? `<div class="qbox-why no"><b>Not quite.</b> Read the scenario again — one option fits every constraint. Try another.</div>` : ''}
      ${st.solved ? `<div class="qbox-why ok"><b>Correct.</b> ${sc.why || ''}</div>` : ''}`;
  }
  const nextLabel = last ? (nb.next ? `Next topic: ${findLesson(nb.next.mi, nb.next.ti).lesson.title}` : 'Finish: Back to modules') : `Next: ${rt.scenarios[qi + 1].tab || rt.scenarios[qi + 1].t || 'Next scenario'}`;
  const nextKind = last ? (nb.next ? 'Next topic:' : 'Finish:') : 'Next:';
  $('#stepCard').innerHTML = `
    <div class="sc-top">
      <span class="step-no">SCENARIO <b>${qi + 1}</b> <i>/</i> ${n}</span>
      <span class="tag tag-quiz">${sc.type === 'order' ? 'PUT IN ORDER' : 'YOUR CALL'}</span>
    </div>
    <div class="sc-swap">
      <h2 class="sc-title">${esc(sc.t || 'What would you do?')}</h2>
      ${body}
    </div>
    <div class="sc-nav">
      <button type="button" class="btn ghost" data-act="prev" ${qi <= 0 ? 'disabled' : ''}>${icon('chevL', 15)}<span>Back</span></button>
      <button type="button" class="btn primary" data-act="next" ${st.solved ? '' : 'disabled'}><span class="bn-txt"><span class="bn-k">${nextKind}</span> <span class="bn-t">${esc(nextLabel)}</span></span>${icon('arrowRight', 15)}</button>
    </div>`;

  $('#inspCard').innerHTML = `
    <div class="card-head"><span class="card-ico">${icon('eye', 14)}</span><h3>Scorecard</h3><span class="pill accent">${solvedCount} / ${n} solved</span></div>
    <div class="kv">
      ${rt.scenarios.map((s, i) => `<div class="kv-row"><span>${String(i + 1).padStart(2, '0')} · ${esc(s.tab || s.t || 'Scenario')}</span><b>${rt.qState[i].solved ? '✓' : i === qi ? 'now' : '—'}</b></div>`).join('')}
    </div>`;
  renderCode(sc.code || null);
  renderStrip(rt);
  if (rt.qState.every((x) => x.solved)) markDone(rt.mi, rt.ti);
}

/* ============================================================
 * Progress, HUD, autoplay
 * ============================================================ */
function markDone(mi, ti) {
  const k = keyOf(mi, ti);
  if (S.done.has(k)) return;
  S.done.add(k);
  store.set('done', [...S.done]);
  renderOutline();
  if (S.rt) renderStrip(S.rt);
}

function updateHud(rt) {
  const hud = $('#hud');
  if (!hud) return;
  const play = hud.querySelector('[data-act="hud-play"]');
  if (play) { play.innerHTML = icon(S.playing ? 'pause' : 'play', 15); play.classList.toggle('on', S.playing); }
}

function stopPlay() {
  S.playing = false;
  clearTimeout(S.playT);
  updateHud(S.rt);
}

function schedulePlay(endTime = 600) {
  clearTimeout(S.playT);
  if (!S.playing) return;
  const rt = S.rt;
  if (!rt || (rt.engine !== 'flow' && rt.engine !== 'rules' && rt.engine !== 'bench')) { stopPlay(); return; }
  if (S.step >= frameCount(rt) - 1) { stopPlay(); return; }
  S.playT = setTimeout(() => { if (S.playing) gotoStep(S.step + 1); }, endTime + 3400);
}

function togglePlay() {
  const rt = S.rt;
  if (!rt || (rt.engine !== 'flow' && rt.engine !== 'rules' && rt.engine !== 'bench')) return;
  S.playing = !S.playing;
  updateHud(rt);
  if (S.playing) {
    if (S.step >= frameCount(rt) - 1) { S.playing = true; gotoStep(0); }
    else schedulePlay(600);
  } else clearTimeout(S.playT);
}

function replayStep() {
  const rt = S.rt;
  if (!rt) return;
  if (rt.engine === 'flow' || rt.engine === 'rules' || rt.engine === 'bench') gotoStep(S.step, { replay: true });
}

/* ============================================================
 * Outline drawer, palette, sheet
 * ============================================================ */
function closeOutline() { app.classList.remove('outline-open'); }
function toggleOutline() { app.classList.toggle('outline-open'); }

function closeSheet() { const s = $('#sheet'); if (s.open) s.close(); else s.removeAttribute('open'); }
function openSheet() {
  stopPlay();
  const s = $('#sheet');
  const eng = [
    ['route', 'Flow labs', 'Requests fly across real Azure topologies — VNets, gateways, firewalls, DNS, load balancers. Every hop lights up the resources it touches and the CLI behind it.'],
    ['shield', 'Rules labs', 'Priority-ordered rule lists (NSG, firewall policy, RBAC, Conditional Access) evaluate one row at a time, first match wins. Switch the request or add a rule and watch the verdict change.'],
    ['target', 'Calc labs', 'Live calculators for the maths Azure engineers do daily: CIDR planning, SNAT port budgets, IOPS, RPO/RTO, autoscale. Drag a control and the numbers, diagram and mission update together.'],
    ['flag', 'Quiz labs', 'Scenario trainers: choose the right service, SKU or next step, or put a process in the right order. Instant feedback explains why.'],
  ];
  s.innerHTML = `<div class="sheet-inner">
    <span class="sheet-kicker">${icon('bolt', 12)} HOW BLUEWIRE WORKS</span>
    <h2>Don't read about Azure. Operate it.</h2>
    <p class="sheet-lead">Bluewire turns the 20-module Azure engineering curriculum into ${stats.topics} interactive labs across four engines. Each topic is a small machine you drive: step through it, tweak the controls, answer the checks, inspect every box.</p>
    <div class="sheet-grid">${eng.map(([ic, t, d]) => `<div class="sheet-card"><span class="sheet-ic">${icon(ic, 16)}</span><h4>${t}</h4><p>${d}</p></div>`).join('')}</div>
    <div class="sheet-keys">
      <span><kbd>←</kbd><kbd>→</kbd> step</span><span><kbd>P</kbd> autoplay</span><span><kbd>R</kbd> replay</span><span><kbd>Ctrl</kbd><kbd>K</kbd> search</span><span><kbd>Esc</kbd> close</span>
    </div>
    <div class="sheet-foot"><span class="sheet-note">Progress is stored in this browser only. Bluewire is an independent study project, not affiliated with Microsoft.</span><button type="button" class="btn primary" data-act="sheet-close"><span class="bn-txt">Back to the labs</span>${icon('arrowRight', 15)}</button></div>
  </div>`;
  if (typeof s.showModal === 'function') s.showModal(); else s.setAttribute('open', '');
}

/* ---------- palette ---------- */
const PAL_INDEX = flatLessons.map((f) => ({
  mi: f.mi, ti: f.ti,
  title: f.lesson.title, module: f.m.title, mnum: f.m.n,
  hay: `${f.lesson.title} ${f.lesson.hook || ''} ${f.m.title} ${(f.lesson.tags || []).join(' ')}`.toLowerCase(),
}));

function openPalette() {
  stopPlay(); closeOutline();
  S.pal.open = true;
  app.classList.add('pal-open');
  const inp = $('#pal-input');
  inp.value = '';
  filterPalette('');
  setTimeout(() => inp.focus(), 30);
}
function closePalette() { S.pal.open = false; app.classList.remove('pal-open'); }
function filterPalette(q) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  S.pal.items = PAL_INDEX.filter((it) => words.every((w) => it.hay.includes(w))).slice(0, 40);
  S.pal.active = 0;
  renderPalette();
}
function renderPalette() {
  const { items, active } = S.pal;
  const list = $('#pal-list');
  if (!items.length) { list.innerHTML = `<div class="pal-empty">${icon('search', 18)}<span>Nothing matches. Try “peering”, “NSG”, “ExpressRoute”, “KQL” or “failover”.</span></div>`; return; }
  list.innerHTML = items.map((it, i) => `<button type="button" class="pal-item${i === active ? ' on' : ''}" data-act="pal-pick" data-i="${i}">
    <span class="pal-kind tone-${modules[it.mi].tone}">M${String(it.mnum).padStart(2, '0')}</span>
    <span class="pal-main"><b>${esc(it.title)}</b><i>${esc(it.module)}</i></span>
    <span class="pal-go">${icon('arrowRight', 13)}</span></button>`).join('');
  list.querySelector('.pal-item.on')?.scrollIntoView({ block: 'nearest' });
}

/* ============================================================
 * Routing
 * ============================================================ */
function setHash(h) {
  if (location.hash === h) return;
  try { history.replaceState(null, '', h); } catch { location.hash = h; }
}
function parseHash() {
  const m = location.hash.match(/^#\/m\/(\d+)\/(\d+)/);
  if (!m) return null;
  return { mi: clamp(parseInt(m[1], 10) - 1, 0, modules.length - 1), ti: clamp(parseInt(m[2], 10) - 1, 0, 999) };
}
function routeFromHash() {
  const r = parseHash();
  if (!r) { renderHome(); return; }
  const m = modules[r.mi];
  openLesson(r.mi, clamp(r.ti, 0, m.topics.length - 1), { push: false });
}

function syncTabs(which) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === which));
}

function scrollMainTop() {
  window.scrollTo(0, 0);
  const main = $('#main');
  if (main) main.scrollTop = 0;
}

/* ============================================================
 * Events
 * ============================================================ */
function bind() {
  app.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const act = el.dataset.act;
    const rt = S.rt;
    switch (act) {
      case 'home': renderHome(); setHash('#/'); break;
      case 'how': openSheet(); break;
      case 'search': openPalette(); break;
      case 'outline': toggleOutline(); break;
      case 'sheet-close': closeSheet(); break;
      case 'topic': openLesson(Number(el.dataset.mi), Number(el.dataset.ti)); break;
      case 'module': {
        const mi = Number(el.dataset.mi);
        if (S.view === 'lesson' && S.mi === mi) { /* already open: collapse not needed */ }
        const m = modules[mi];
        const firstUndone = m.topics.findIndex((_, ti) => !isDone(mi, ti));
        openLesson(mi, firstUndone < 0 ? 0 : firstUndone);
        break;
      }
      case 'next': stepNext(); break;
      case 'prev': stepPrev(); break;
      case 'gostep': gotoStep(Number(el.dataset.i)); break;
      case 'case': if (rt?.engine === 'flow' || rt?.engine === 'bench') flowSetCase(rt, Number(el.dataset.i)); break;
      case 'req': if (rt?.engine === 'rules') { rt.rulesState.reqIndex = Number(el.dataset.i); recompileRules(rt); } break;
      case 'toggle': if (rt?.engine === 'rules') { const id = el.dataset.id; rt.rulesState.on[id] = !rt.rulesState.on[id]; recompileRules(rt); } break;
      case 'qpick': if (rt) {
        const k = el.dataset.k; const qi = Number(el.dataset.i);
        if (rt.qPicker[k] == null) { rt.qPicker[k] = qi; gotoStep(S.step, { instant: true, noReplay: true }); }
      } break;
      case 'unpin': if (rt) { rt.pinned = null; document.querySelectorAll('.stage .an.is-pinned').forEach((x) => x.classList.remove('is-pinned')); renderInspector(rt, rt.frames?.[S.step]?.side); } break;
      case 'hud-play': togglePlay(); break;
      case 'hud-replay': replayStep(); break;
      case 'qopt': if (rt?.engine === 'quiz') {
        const qi = S.step, st = rt.qState[qi], sc = rt.scenarios[qi];
        if (st.solved) break;
        const pick = Number(el.dataset.i);
        st.picked = pick;
        if (pick === sc.a) { st.solved = true; st.wrong = false; } else { st.wrong = true; }
        renderQuiz(rt); updateHud(rt);
      } break;
      case 'oitem': if (rt?.engine === 'quiz') {
        const qi = S.step, st = rt.qState[qi];
        if (st.solved) break;
        const idx = Number(el.dataset.i);
        if (!st.order.includes(idx)) { st.order.push(idx); st.wrong = false; renderQuiz(rt); }
      } break;
      case 'oreset': if (rt?.engine === 'quiz') { const st = rt.qState[S.step]; st.order = []; st.wrong = false; renderQuiz(rt); } break;
      case 'ocheck': if (rt?.engine === 'quiz') {
        const qi = S.step, st = rt.qState[qi], sc = rt.scenarios[qi];
        const ok = st.order.length === sc.items.length && st.order.every((v, i) => v === i);
        if (ok) { st.solved = true; st.wrong = false; } else { st.wrong = true; }
        renderQuiz(rt); updateHud(rt);
      } break;
      case 'pal-pick': { const it = S.pal.items[Number(el.dataset.i)]; if (it) { closePalette(); openLesson(it.mi, it.ti); } } break;
    }
  });

  /* calc controls (input + change) */
  app.addEventListener('input', (e) => {
    const el = e.target.closest('[data-ctl]');
    if (!el || S.rt?.engine !== 'calc') return;
    const id = el.dataset.ctl;
    const c = S.rt.lesson.controls.find((x) => x.id === id);
    if (!c) return;
    S.rt.values[id] = ctlValue(c, el.type === 'checkbox' ? el.checked : el.value, el.checked);
    const out = el.closest('.ctl')?.querySelector('output');
    if (out) out.textContent = `${typeof c.fmt === 'function' ? c.fmt(S.rt.values[id]) : S.rt.values[id]}${c.unit || ''}`;
    S.rt.touched = true;
    renderCalc(S.rt);
    if (!S.rt.lesson.mission && S.rt.calcFrames.length === 1) markDone(S.rt.mi, S.rt.ti);
  });
  app.addEventListener('change', (e) => {
    const el = e.target.closest('select[data-ctl], input[type="number"][data-ctl]');
    if (!el || S.rt?.engine !== 'calc') return;
    // also handled by input in modern browsers; harmless double safety
  });

  /* palette */
  $('#pal-input')?.addEventListener('input', (e) => filterPalette(e.target.value));
  $('#palette')?.addEventListener('mousedown', (e) => { if (e.target.id === 'palette') closePalette(); });
  $('#sheet')?.addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });

  window.addEventListener('hashchange', () => {
    if (S.rt && S.view === 'lesson' && location.hash === `#/m/${S.mi + 1}/${S.ti + 1}`) return;
    routeFromHash();
  });

  document.addEventListener('keydown', (e) => {
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) && !(t.type === 'range' || t.type === 'checkbox');
    if (S.pal.open) {
      const n = S.pal.items.length;
      if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); if (n) { S.pal.active = (S.pal.active + 1) % n; renderPalette(); } }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) { S.pal.active = (S.pal.active - 1 + n) % n; renderPalette(); } }
      else if (e.key === 'Enter') { e.preventDefault(); const it = S.pal.items[S.pal.active]; if (it) { closePalette(); openLesson(it.mi, it.ti); } }
      return;
    }
    if ($('#sheet')?.open) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
    if (typing) return;
    if (e.key === 'Escape') { closeOutline(); return; }
    if (mod || e.altKey) return;
    if (S.view !== 'lesson') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); stepNext(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepPrev(); }
    else if (e.key.toLowerCase() === 'p') { e.preventDefault(); togglePlay(); }
    else if (e.key.toLowerCase() === 'r') { e.preventDefault(); replayStep(); }
    else if (e.key === '/') { e.preventDefault(); openPalette(); }
  });
}

/* ============================================================
 * Boot
 * ============================================================ */
function boot() {
  buildShell();
  bind();
  // Resume where the learner left off when they open the root link.
  const last = store.get('last', null);
  const r = parseHash();
  const bareRoot = !location.hash || location.hash === '#';
  if (!r && bareRoot) {
    const m = last && modules[last.mi];
    const topic = m && m.topics[last.ti];
    if (m && topic) {
      openLesson(last.mi, last.ti, { push: false });
      const step = Number.isFinite(last.step) ? Math.max(0, Math.min(last.step, frameCount(S.rt) - 1)) : 0;
      if (step > 0) gotoStep(step, { instant: true });
      setHash(`#/m/${last.mi + 1}/${last.ti + 1}`);
      return;
    }
  }
  routeFromHash();
}

/* exposed for the verification script */
window.__bw = {
  flatLessons,
  lesson: () => S.rt?.lesson,
  steps: () => (S.rt ? frameCount(S.rt) : 0),
  next: () => stepNext(),
  prev: () => stepPrev(),
  goto: (i) => gotoStep(i),
  open: (mi, ti) => openLesson(mi, ti),
  state: () => ({ mi: S.mi, ti: S.ti, step: S.step, done: [...S.done], view: S.view, rt: S.rt }),
};

boot();
