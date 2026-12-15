/*
 * rules.js — compiles a priority-ordered rule list (NSG, firewall policy,
 * RBAC, Conditional Access, …) into Stage frames for a chosen request and
 * toggle state. Evaluation is first-match-wins, top to bottom.
 *
 * Spec: { engine:'rules', hook, intro, rules:[{name, pri, action, sub, when(attrs)}],
 *         requests:[{label, sub, attrs}], toggles?:[{id, label, rule}],
 *         fields?:[[key,label]], code?, codeByRule?:{name:{lang,text,hl}}, q? }
 */

const X = 84, W = 560, ROW_H = 58, ROW_GAP = 14, TOP = 26, GAP_REQ = 30;

function rectY(i) { return TOP + 56 + GAP_REQ + i * (ROW_H + ROW_GAP); }
function curve(a, b) {
  const x1 = a.x + a.w / 2, y1 = a.y + a.h;
  const x2 = b.x + b.w / 2, y2 = b.y;
  const my = (y1 + y2) / 2;
  return `M ${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`;
}

function fieldRows(spec, attrs) {
  if (spec.fields?.length) return spec.fields.map(([k, label]) => [label, attrs[k] ?? '—']);
  return Object.entries(attrs).map(([k, v]) => [k[0].toUpperCase() + k.slice(1), v]);
}

export function compileRules(spec, state = {}) {
  const reqIndex = state.reqIndex ?? 0;
  const on = state.on || {};
  const req = spec.requests[reqIndex] || spec.requests[0];
  const attrs = req.attrs || {};

  // active rules sorted by priority
  let rules = [...(spec.rules || [])];
  const toggleBadge = {};
  for (const t of spec.toggles || []) {
    if (on[t.id]) {
      rules.push({ ...t.rule, _toggled: true });
      toggleBadge[t.rule.name] = t.badge || 'you added this';
    }
  }
  rules = rules.map((r, i) => ({ ...r, _i: i })).sort((a, b) => a.pri - b.pri);

  // layout
  const reqNode = { id: 'req', kind: 'node', x: X, y: TOP, w: W, h: 56, glyph: 'REQ', tone: 'cyan', label: req.label, sub: req.sub || '', status: 'idle', badges: [] };
  const ruleNodes = rules.map((r, i) => ({
    id: `rule:${i}`, kind: 'rule', x: X, y: rectY(i), w: W, h: ROW_H,
    pri: String(r.pri), action: r.action, label: r.name, sub: r.sub || '', status: 'idle', badges: [],
  }));
  const verdictY = rectY(rules.length) + 12;
  const verdictNode = { id: 'verdict', kind: 'verdict', x: X, y: verdictY, w: W, h: ROW_H, label: '…', sub: 'waiting for the rules above', tone: 'idle', status: 'idle', badges: [] };
  const allNodes = [reqNode, ...ruleNodes, verdictNode];
  const world = { w: 900, h: verdictY + ROW_H + 44 };

  const chainEdges = (activeIds) => {
    const seq = ['req', ...activeIds, 'verdict'];
    const out = [];
    for (let i = 0; i < seq.length - 1; i++) {
      const a = allNodes.find((n) => n.id === seq[i]);
      const b = allNodes.find((n) => n.id === seq[i + 1]);
      out.push({ id: `${seq[i]}>${seq[i + 1]}`, d: curve(a, b), status: 'idle' });
    }
    return out;
  };

  const setPktOn = (nodeSpec, label, tone) => {
    const w = Math.ceil(label.length * 6.15) + 42, h = 26;
    return { x: nodeSpec.x + nodeSpec.w + 14, y: nodeSpec.y + (nodeSpec.h - h) / 2, w, h, label, tone };
  };

  const attrsSummary = Object.values(attrs).slice(0, 3).join(' · ');
  const pktLabel = req.pkt || attrsSummary;
  const frames = [];

  /* step 1: request arrives */
  frames.push({
    world, zones: [],
    edges: chainEdges([]),
    nodes: [{ ...reqNode, status: 'spot' }, ...ruleNodes, verdictNode],
    packet: setPktOn(reqNode, pktLabel, 'info'),
    callouts: [],
    side: {
      title: 'The request arrives', tag: 'REQUEST',
      say: spec.intro || `A request reaches **${spec.ruleSet || 'the rule list'}**. Rules are checked strictly in priority order — lowest number first, and the first match decides everything.`,
      kv: [...fieldRows(spec, attrs), ['Rule set', spec.ruleSet || `${rules.length} rules, first match wins`]],
      code: spec.code || null, q: null,
      no: 1, total: 0,
    },
  });

  /* steps: evaluate each rule in order */
  let decidedBy = null;
  rules.forEach((r, i) => {
    if (decidedBy) return; // first match ends the evaluation
    const matched = !!r.when(attrs);
    const act = r.action === 'deny' ? 'deny' : 'allow';
    const prevPktNode = i === 0 ? reqNode : ruleNodes[i - 1];
    const nodes = [reqNode, ...ruleNodes, verdictNode].map((n) => {
      if (n.id === reqNode.id) return { ...n, status: 'ok' };
      if (n.id === verdictNode.id) return { ...n };
      const idx = Number(n.id.split(':')[1]);
      if (idx < i) return { ...n, status: 'off', badges: [{ text: 'no match', tone: 'ink' }] };
      if (idx === i) {
        return {
          ...n,
          status: matched ? (act === 'deny' ? 'bad' : 'ok') : 'spot',
          badges: [{ text: matched ? '✓ match' : 'no match', tone: matched ? (act === 'deny' ? 'bad' : 'ok') : 'warn' }, ...(toggleBadge[r.name] ? [{ text: toggleBadge[r.name], tone: 'info' }] : [])],
        };
      }
      return n;
    });
    const cond = r.sub ? `Rule: <code>${r.sub}</code>. ` : '';
    frames.push({
      world, zones: [],
      edges: chainEdges([...rules.slice(0, i).map((_, k) => `rule:${k}`), `rule:${i}`]).map((e) => ({
        ...e,
        status: e.id.endsWith(`>rule:${i}`) ? (matched ? (act === 'deny' ? 'bad' : 'ok') : 'warn') : e.id.startsWith(`rule:${i}>`) ? 'idle' : e.id.startsWith('req>') ? 'ok' : 'off',
      })),
      nodes,
      packet: setPktOn(ruleNodes[i], pktLabel, matched ? (act === 'deny' ? 'bad' : 'ok') : 'info'),
      callouts: [],
      side: {
        title: matched ? `Priority ${r.pri} — ${r.name}: ${act === 'deny' ? 'deny' : 'allow'}` : `Priority ${r.pri} — ${r.name}: no match`,
        tag: matched ? (act === 'deny' ? 'DENY' : 'ALLOW') : 'NO MATCH',
        say: matched
          ? `${cond}It matches this request, and priority <b>${r.pri}</b> is checked before anything below it — so this rule decides the outcome: <b>${act === 'deny' ? 'Deny' : 'Allow'}</b>. The rules underneath are never evaluated.`
          : `${cond}The request does not match, so evaluation moves down to the next priority.`,
        kv: [...fieldRows(spec, attrs), ['Checking', `${r.pri} · ${r.name}`], ['Result', matched ? (act === 'deny' ? 'DENY' : 'ALLOW') : 'no match']],
        code: spec.codeByRule?.[r.name] || null, q: null,
        no: 0, total: 0,
      },
    });
    if (matched && !decidedBy) decidedBy = { r, i, act };
  });

  /* final verdict step */
  const rulesRun = decidedBy ? decidedBy.i + 1 : rules.length;
  const vAllow = decidedBy ? decidedBy.act === 'allow' : false; // implicit deny
  const verdictTone = vAllow ? 'ok' : 'bad';
  const verdictLabel = vAllow ? 'ALLOWED' : 'DENIED';
  const verdictSub = decidedBy
    ? `first match: priority ${decidedBy.r.pri} · ${decidedBy.r.name}`
    : rules.length ? 'no rule matched · implicit deny at the end' : 'empty rule list · implicit deny';

  const finalNodes = [reqNode, ...ruleNodes, verdictNode].map((n) => {
    if (n.id === 'req') return { ...n, status: 'ok' };
    if (n.id === 'verdict') return { ...n, status: verdictTone, tone: verdictTone, label: verdictLabel, sub: verdictSub, badges: [] };
    const idx = Number(n.id.split(':')[1]);
    if (decidedBy && idx === decidedBy.i) return { ...n, status: verdictTone, badges: [{ text: 'decided here', tone: verdictTone }] };
    return { ...n, status: 'off', badges: [{ text: idx < rulesRun ? 'no match' : 'not reached', tone: 'ink' }] };
  });
  const finalEdges = chainEdges([...rules.slice(0, rulesRun).map((_, k) => `rule:${k}`)]).map((e) => ({
    ...e,
    status: e.id.endsWith('>verdict') ? verdictTone : e.id.endsWith(`>rule:${rulesRun - 1}`) ? verdictTone : e.id.startsWith('req>rule:0') ? 'ok' : 'off',
  }));
  frames.push({
    world, zones: [],
    edges: finalEdges,
    nodes: finalNodes,
    packet: setPktOn(verdictNode, vAllow ? 'ALLOW ✓' : 'DENY ✕', verdictTone),
    callouts: [],
    side: {
      title: vAllow ? 'Allowed' : 'Denied', tag: vAllow ? 'ALLOW' : 'DENY',
      say: decidedBy
        ? `The request is <b>${vAllow ? 'allowed' : 'denied'}</b>. Priority ${decidedBy.r.pri} (<code>${decidedBy.r.name}</code>) was the first rule to match, so nothing below it mattered.`
        : `Nobody allowed it: when no rule matches, the platform takes the safe default — <b>deny</b>. An explicit deny at the bottom simply makes that default visible.`,
      kv: [...fieldRows(spec, attrs), ['Verdict', verdictLabel], ['Decided by', decidedBy ? `${decidedBy.r.pri} · ${decidedBy.r.name}` : 'implicit deny']],
      code: (decidedBy && spec.codeByRule?.[decidedBy.r.name]) || spec.code || null,
      q: spec.q || null,
      no: 0, total: 0,
    },
  });

  // number the steps
  frames.forEach((f, i) => { f.side.no = i + 1; f.side.total = frames.length; });
  return { frames, world };
}
