/* Inline UI icons + Azure resource "glyph" tiles. */

const P = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  play: '<path d="M7.5 5.2v13.6a.7.7 0 0 0 1.06.6l11-6.8a.7.7 0 0 0 0-1.2l-11-6.8a.7.7 0 0 0-1.06.6Z"/>',
  pause: '<rect x="6.5" y="5" width="3.6" height="14" rx="1"/><rect x="13.9" y="5" width="3.6" height="14" rx="1"/>',
  replay: '<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5"/><path d="M4.5 4.5v3.8h3.8"/>',
  fit: '<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9"/><path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9"/><path d="M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15"/><path d="M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  minus: '<path d="M5.5 12h13"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  arrowRight: '<path d="M4.5 12h15"/><path d="m13.5 6 6 6-6 6"/>',
  arrowUpRight: '<path d="M7 17 17 7"/><path d="M8.5 7H17v8.5"/>',
  chevL: '<path d="m14.5 6-6 6 6 6"/>',
  chevR: '<path d="m9.5 6 6 6-6 6"/>',
  chevD: '<path d="m6 9.5 6 6 6-6"/>',
  home: '<path d="M4 11.5 12 4l8 7.5"/><path d="M6 10.5V20h12v-9.5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12.5 9 5 9-5"/><path d="m3 16.5 9 5 9-5"/>',
  bolt: '<path d="M13 3 5.5 13.5H11L10 21l8-11h-5.5L13 3Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".6" fill="currentColor"/>',
  terminal: '<path d="m5 7 5 5-5 5"/><path d="M12.5 17H19"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
  sparkles: '<path d="M12 3.5 13.9 9l5.6 2-5.6 2L12 18.5 10.1 13 4.5 11l5.6-2L12 3.5Z"/><path d="M19 16.5v4M17 18.5h4"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  book: '<path d="M12 6.5C10.4 5 8.4 4.4 5 5v13c3.4-.6 5.4 0 7 1.5 1.6-1.5 3.6-2.1 7-1.5V5c-3.4-.6-5.4 0-7 1.5Z"/><path d="M12 6.5v13"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
  shield: '<path d="M12 3.5 19 6v5.5c0 4.4-2.9 7.6-7 9-4.1-1.4-7-4.6-7-9V6l7-2.5Z"/>',
  route: '<circle cx="5.5" cy="18.5" r="2.2"/><circle cx="18.5" cy="5.5" r="2.2"/><path d="M7.7 18.5H14a3.5 3.5 0 0 0 0-7h-4a3.5 3.5 0 0 1 0-7h6.3"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  flag: '<path d="M6 21V4"/><path d="M6 4.5h11l-2.2 3.8L17 12H6"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-3.5L4 9.5"/><path d="M4 5v4.5h4.5"/><path d="M4 13a8 8 0 0 0 14.5 3.5L20 14.5"/><path d="M20 19v-4.5h-4.5"/>',
  command: '<path d="M9 6.5a2.5 2.5 0 1 0-2.5 2.5H9m0 0V9m0-2.5V9m0 0v6m0 0H6.5A2.5 2.5 0 1 0 9 17.5V15m0 0h6m0 0v2.5a2.5 2.5 0 1 0 2.5-2.5H15m0 0V9m0 0h2.5A2.5 2.5 0 1 0 15 6.5V9m0 0H9"/>',
};

export function icon(name, size = 16, cls = '') {
  return `<svg class="ico${cls ? ' ' + cls : ''}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

/** Azure-flavoured resource glyphs: short monogram + tone. */
export const KIND = {
  vm: ['VM', 'blue'], vnet: ['VNET', 'blue'], subnet: ['SUB', 'blue'], nic: ['NIC', 'blue'],
  gateway: ['VPN', 'violet'], er: ['ER', 'violet'], vwan: ['VWAN', 'violet'], onprem: ['ON-PREM', 'slate'],
  internet: ['NET', 'slate'], user: ['USER', 'slate'], branch: ['BRANCH', 'slate'],
  firewall: ['FW', 'amber'], nsg: ['NSG', 'rose'], asg: ['ASG', 'rose'], waf: ['WAF', 'amber'], nva: ['NVA', 'amber'],
  lb: ['LB', 'teal'], appgw: ['AGW', 'teal'], frontdoor: ['AFD', 'teal'], tm: ['TM', 'teal'], nat: ['NAT', 'teal'],
  dns: ['DNS', 'cyan'], pe: ['PE', 'cyan'], privatelink: ['PLS', 'cyan'], resolver: ['RES', 'cyan'],
  storage: ['ST', 'green'], sql: ['SQL', 'green'], cosmos: ['COS', 'green'], db: ['DB', 'green'], redis: ['RED', 'green'], kv: ['KV', 'green'],
  app: ['APP', 'blue'], func: ['FN', 'blue'], aks: ['AKS', 'blue'], pod: ['POD', 'blue'], acr: ['ACR', 'blue'], apim: ['APIM', 'blue'],
  vmss: ['VMSS', 'blue'], disk: ['DISK', 'blue'], host: ['HOST', 'blue'], image: ['IMG', 'blue'], region: ['REGION', 'slate'],
  sb: ['SB', 'violet'], eh: ['EH', 'violet'], eg: ['EG', 'violet'], kafka: ['KAFKA', 'violet'], logic: ['LOGIC', 'violet'],
  entra: ['ENTRA', 'cyan'], mi: ['MI', 'cyan'], rbac: ['RBAC', 'cyan'], policy: ['POLICY', 'cyan'], monitor: ['MON', 'slate'],
  backup: ['BAK', 'green'], route: ['RT', 'amber'], pipeline: ['CI/CD', 'violet'], agent: ['AGENT', 'slate'],
  fwpolicy: ['FWP', 'amber'], hsm: ['HSM', 'green'], cert: ['CERT', 'green'], key: ['KEY', 'green'], secret: ['SECRET', 'green'],
  ddos: ['DDOS', 'rose'], watcher: ['NW', 'cyan'], log: ['LA', 'slate'], grafana: ['GRAF', 'slate'],
  devops: ['ADO', 'violet'], github: ['GH', 'violet'], terraform: ['TF', 'violet'], bicep: ['BIC', 'violet'],
  landing: ['LZ', 'blue'], mgmt: ['MG', 'blue'], tenant: ['TENANT', 'cyan'], subscription: ['SUB', 'blue'],
  client: ['CLIENT', 'slate'], server: ['SRV', 'blue'], probe: ['PROBE', 'teal'], scale: ['SCALE', 'blue'],
  wal: ['WAL', 'slate'], todo: ['TODO', 'slate'], country: ['GEO', 'slate'], ok: ['OK', 'green'], stop: ['STOP', 'rose'],
};

/* Isometric 3D objects (public/objects/*.png, rendered with Sculta) per resource kind. */
export const OBJ = {
  vm: 'vm', vmss: 'vm', nic: 'vm', host: 'vm', image: 'vm', scale: 'vm',
  vnet: 'vnet', subnet: 'vnet', vwan: 'vnet', landing: 'vnet', mgmt: 'vnet',
  gateway: 'gateway', er: 'gateway', pe: 'gateway', privatelink: 'gateway',
  route: 'route', udr: 'route', nat: 'route',
  firewall: 'firewall', nva: 'firewall', nsg: 'shield', asg: 'shield', waf: 'shield', ddos: 'shield', policy: 'shield', rbac: 'shield', fwpolicy: 'shield',
  lb: 'lb', appgw: 'lb', frontdoor: 'lb', tm: 'lb', probe: 'lb',
  dns: 'dns', resolver: 'dns',
  storage: 'storage', backup: 'storage', log: 'storage', disk: 'storage',
  sql: 'db', cosmos: 'db', db: 'db', redis: 'db',
  kv: 'kv', secret: 'kv', key: 'kv', cert: 'kv', hsm: 'kv',
  aks: 'aks', pod: 'aks', acr: 'aks', kafka: 'aks',
  sb: 'pipeline', eh: 'pipeline', eg: 'pipeline', pipeline: 'pipeline', devops: 'pipeline', github: 'pipeline', terraform: 'pipeline', bicep: 'pipeline', func: 'pipeline', apim: 'cloud', logic: 'pipeline',
  monitor: 'monitor', grafana: 'monitor', watcher: 'monitor',
  internet: 'cloud', region: 'cloud', tenant: 'cloud', subscription: 'cloud', country: 'cloud',
  app: 'monitor', server: 'server',
  onprem: 'building', branch: 'building', client: 'vm', user: 'identity', entra: 'identity', mi: 'identity', clientuser: 'identity',
};

export function kindOf(name) {
  const obj = OBJ[name] || null;
  if (KIND[name]) return { glyph: KIND[name][0], tone: KIND[name][1], obj };
  const g = String(name || '?').toUpperCase().slice(0, 4);
  return { glyph: g, tone: 'slate', obj };
}

export function objImg(obj) {
  return obj ? `<img class="obj" src="./objects/${obj}.png" alt="" draggable="false" loading="lazy"/>` : '';
}

export function brandMark(size = 28) {
  return `<span class="mark" style="width:${size}px;height:${size}px"><svg width="${Math.round(size * 0.68)}" height="${Math.round(size * 0.68)}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h6a5 5 0 0 1 5 5v0a5 5 0 0 0 5 5h-1"/><path d="M5 17h6a5 5 0 0 0 5-5v0a5 5 0 0 1 5-5h-1"/><circle cx="5" cy="7" r="2.1" fill="currentColor" stroke="none"/><circle cx="5" cy="17" r="2.1" fill="currentColor" stroke="none"/><circle cx="19.4" cy="12" r="2.1" fill="currentColor" stroke="none"/></svg></span>`;
}
