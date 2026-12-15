/* Lightweight syntax highlighter for CLI, Bicep, JSON, YAML and KQL snippets. */

const KEYWORDS = new Set([
  'resource', 'param', 'var', 'module', 'output', 'targetScope', 'existing', 'if', 'for', 'in', 'true', 'false', 'null',
  'string', 'int', 'bool', 'array', 'object', 'type', 'import', 'using', 'extends', 'func',
  'apiVersion', 'kind', 'metadata', 'spec', 'properties', 'name', 'location', 'sku', 'tags', 'dependsOn',
  'on', 'jobs', 'steps', 'stage', 'stages', 'variables', 'pool', 'trigger', 'pr', 'script', 'task', 'displayName',
  'resources', 'inputs', 'parameters', 'runs', 'uses', 'with', 'needs', 'strategy', 'matrix',
  'where', 'project', 'summarize', 'extend', 'order', 'by', 'take', 'top', 'join', 'union', 'let', 'render', 'count', 'ago', 'and', 'or', 'not', 'in', 'has', 'contains',
]);

const CMDS = new Set(['az', 'kubectl', 'terraform', 'helm', 'git', 'nslookup', 'dig', 'curl', 'openssl', 'docker', 'psql', 'gh', 'pwsh', 'bash', 'chmod', 'telnet', 'traceroute', 'tcpdump']);

const escH = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function langKind(lang = '') {
  const l = String(lang).toLowerCase();
  if (l.includes('bicep') || l.includes('json') || l.includes('arm')) return 'bicep';
  if (l.includes('kql')) return 'kql';
  if (l.includes('browser') || l.includes('http') || l.includes('text') || l.includes('yaml')) return 'text';
  return 'cli';
}

function highlightLine(line, kind) {
  if (kind === 'text') return escH(line);
  const commentTok = kind === 'bicep' ? '//' : '#';
  let i = 0, html = '';
  const n = line.length;
  let expectCmd = kind === 'cli';
  while (i < n) {
    const rest = line.slice(i);
    if (rest.startsWith(commentTok) && (commentTok === '//' || i === 0 || /[\s;]/.test(line[i - 1]))) {
      html += `<span class="tk-com">${escH(rest)}</span>`; break;
    }
    const sm = rest.match(/^"(?:[^"\\]|\\.)*"?|^'(?:[^'\\]|\\.)*'?/);
    if (sm) { html += `<span class="tk-str">${escH(sm[0])}</span>`; i += sm[0].length; expectCmd = false; continue; }
    const fm = rest.match(/^--?[A-Za-z][\w-]*/);
    if (fm && kind === 'cli') { html += `<span class="tk-flag">${escH(fm[0])}</span>`; i += fm[0].length; expectCmd = false; continue; }
    const nm = rest.match(/^\d+(?:\.\d+)?/);
    if (nm && !/[A-Za-z_]$/.test(line.slice(0, i))) { html += `<span class="tk-num">${nm[0]}</span>`; i += nm[0].length; expectCmd = false; continue; }
    const wm = rest.match(/^[A-Za-z_][\w.-]*/);
    if (wm) {
      const w = wm[0];
      const next = line.slice(i + w.length).trimStart()[0];
      let cls = '';
      if (kind === 'cli' && expectCmd && CMDS.has(w)) cls = 'tk-cmd';
      else if (KEYWORDS.has(w)) cls = 'tk-kw';
      else if (kind === 'bicep' && next === '(') cls = 'tk-fn';
      else if (kind === 'cli' && w.startsWith('Microsoft.')) cls = 'tk-kw';
      html += cls ? `<span class="${cls}">${escH(w)}</span>` : escH(w);
      i += w.length; expectCmd = false; continue;
    }
    const ch = line[i];
    if (/[{}[\](),:=<>|&;]/.test(ch)) {
      html += `<span class="tk-pun">${escH(ch)}</span>`;
      if (';|&'.includes(ch)) expectCmd = kind === 'cli';
      i++; continue;
    }
    html += escH(ch); i++;
  }
  return html || ' ';
}

export function highlightCode(text, lang = 'CLI') {
  const kind = langKind(lang);
  return String(text || '').split('\n').map((line) => highlightLine(line, kind)).join('\n');
}

/** Render the code card body: numbered lines, highlighted 1-based line numbers. */
export function codeLines(text, hl = [], lang = 'CLI') {
  const set = new Set(hl || []);
  const kind = langKind(lang);
  return String(text || '').split('\n').map((line, i) => {
    const no = i + 1;
    return `<div class="cl${set.has(no) ? ' hl' : ''}"><span class="ln">${no}</span><span class="lc">${highlightLine(line, kind)}</span></div>`;
  }).join('\n');
}
