import { N, E, Z, S, R, RQ, Q, SC } from './dsl.js';

export const m04 = {
  id: 'loadbalancing',
  title: 'Load Balancing & Traffic Management',
  tone: 'teal',
  blurb: 'Azure Load Balancer, Application Gateway, Front Door, Traffic Manager, L4 vs L7, WAF, TLS termination, probes, session persistence and backend troubleshooting.',
  topics: [
    {
      title: 'Azure Load Balancer',
      hook: 'A layer-4 load balancer spreads TCP and UDP flows across a backend pool. It never reads HTTP — it just forwards packets fast.',
      engine: 'bench',
      tags: ['load balancer', 'l4'],
      nodes: [
        N('client', 'Client', 'user', 0, 1, '203.0.113.9'),
        N('lb', 'Standard Load Balancer', 'lb', 1, 1, 'public IP 20.50.1.10:80'),
        N('vm1', 'vm-1', 'vm', 2, 0, '10.0.1.4 · healthy'),
        N('vm2', 'vm-2', 'vm', 2, 1, '10.0.1.5 · healthy'),
        N('vm3', 'vm-3', 'vm', 2, 2, '10.0.1.6 · failing probe'),
      ],
      edges: [E('client', 'lb'), E('lb', 'vm1'), E('lb', 'vm2'), E('lb', 'vm3')],
      steps: [
        S('A frontend IP and a port', 'CONCEPT', 'The load balancer owns a frontend: here public IP 20.50.1.10 on port 80. Clients connect to that address only. The backend pool holds the VMs’ private IPs.', {
          at: 'lb', ok: ['client', 'lb'], kv: [['Frontend', '20.50.1.10:80'], ['Backend pool', '10.0.1.4, .5, .6'], ['Rule', 'TCP 80 → 80']],
        }),
        S('A flow is hashed to one backend', 'FLOW', 'For each new TCP connection the load balancer picks a backend using a flow hash (5-tuple by default). The same connection always lands on the same VM.', {
          at: 'vm2', pkt: 'TCP 203.0.113.9:51422 → 20.50.1.10:80', ok: ['client', 'lb', 'vm2'], kv: [['Hash', '5-tuple: src/dst IP, port, protocol'], ['Selected', '10.0.1.5'], ['Layer', 'L4 · packet forwarding']],
          code: { title: 'Public Load Balancer', lang: 'Azure CLI', text: `az network lb create -g rg-web -n lb-web \\\n  --sku Standard --public-ip-address pip-lb \\\n  --frontend-ip-name fe --backend-pool-name be-web\n\naz network lb probe create -g rg-web --lb-name lb-web \\\n  -n http --protocol Http --port 80 --path /health\n\naz network lb rule create -g rg-web --lb-name lb-web \\\n  -n http --protocol Tcp --frontend-port 80 --backend-port 80 \\\n  --frontend-ip-name fe --backend-pool-name be-web --probe-name http`, hl: [1, 6, 10] },
        }),
        S('Probes decide who stays in rotation', 'HEALTH', 'Every few seconds the LB calls GET /health on each backend. vm-3 starts returning 503, fails the probe threshold, and is removed from the pool. New connections skip it; existing ones may keep flowing.', {
          at: 'vm1', pkt: 'TCP 203.0.113.9:51877 → 20.50.1.10:80', ok: ['client', 'lb', 'vm1', 'vm2'], bad: ['vm3'], badges: { vm3: 'unhealthy · removed', vm1: 'probe 200', vm2: 'probe 200' }, kv: [['Probe', 'HTTP GET /health :80'], ['vm-3', '503 → removed after 2 failures'], ['Recovery', 're-added after probe succeeds']],
        }),
        S('Standard LB is secure by default', 'WATCH OUT', 'Backend VMs need an NSG rule allowing the probe port from the AzureLoadBalancer service tag, and by default a Standard LB only forwards traffic to the backend if the backend allows it. No inbound internet access is created for the VMs themselves.', {
          at: 'vm2', ok: ['lb', 'vm1', 'vm2'], kv: [['NSG allow', 'AzureLoadBalancer → probe port'], ['SKU', 'Standard (zone-redundant capable)'], ['HA', 'zone-redundant frontend']],
        }),
      ],
      q: Q('Which protocol layer does Azure Load Balancer operate at?', ['Layer 7 (HTTP)', 'Layer 4 (TCP/UDP)', 'DNS layer', 'Layer 2 only'], 1, 'Azure Load Balancer is a layer-4 service: it forwards TCP/UDP flows based on IP and port without inspecting HTTP.'),
    },
    {
      title: 'Azure Application Gateway',
      hook: 'A layer-7 reverse proxy: it reads URLs and headers, terminates TLS, runs WAF, and routes requests to different backend pools by path or host.',
      engine: 'bench',
      tags: ['application gateway', 'l7'],
      nodes: [
        N('client', 'Client', 'user', 0, 1, 'https://shop.contoso.com'),
        N('agw', 'Application Gateway', 'appgw', 1, 1, 'listener · TLS · WAF'),
        N('waf', 'WAF policy', 'waf', 1, 0, 'OWASP CRS · prevention'),
        N('api', 'Pool: api', 'vm', 2, 0, '/api/* → 10.0.2.4, .5'),
        N('web', 'Pool: web', 'vm', 2, 2, '/* → 10.0.1.4, .5'),
      ],
      edges: [E('client', 'agw'), E('agw', 'api'), E('agw', 'web'), E('agw', 'waf')],
      steps: [
        S('A listener receives the request', 'CONCEPT', 'The gateway listens on a public frontend IP with an HTTPS listener for shop.contoso.com. The TLS certificate lives in Key Vault (or is uploaded) and the listener decrypts the request.', {
          at: 'agw', pkt: 'GET /api/orders · Host: shop.contoso.com', ok: ['client', 'agw'], kv: [['Listener', 'HTTPS · shop.contoso.com'], ['Certificate', 'Key Vault · managed identity'], ['TLS', '1.2 / 1.3 terminated here']],
        }),
        S('WAF inspects the decoded request', 'INSPECT', 'The WAF policy evaluates the request against managed rule sets (OWASP CRS) and your custom rules. A SQL-injection-looking query string is blocked with 403 before it ever reaches a backend.', {
          at: 'waf', pkt: "GET /api/orders?id=1' OR 1=1 --", pktTone: 'bad', spot: ['waf', 'agw'], ok: ['client', 'agw'], warn: ['waf'], callout: { at: 'waf', text: 'SQLi rule → 403 blocked', tone: 'bad' }, kv: [['WAF mode', 'Prevention'], ['Match', 'SQLi · rule 942100'], ['Action', 'block + log']],
        }),
        S('A clean request is routed by path', 'ROUTE', 'A valid request matches a rule with a path-based map: /api/* goes to the api pool (health probe /api/health), everything else to the web pool. The gateway opens a new connection to the chosen backend.', {
          at: 'api', pkt: 'GET /api/orders → 10.0.2.4', ok: ['client', 'agw', 'waf', 'api'], kv: [['Path map', '/api/* → pool-api'], ['Backend setting', 'HTTP :80 · probe /api/health'], ['Host header', 'original or rewritten']],
          code: { title: 'Application Gateway', lang: 'Azure CLI', text: `az network application-gateway create -g rg-web -n agw-shop \\\n  --sku WAF_v2 --capacity 2 \\\n  --vnet-name vnet-web --subnet snet-agw \\\n  --public-ip-address pip-agw \\\n  --frontend-port 443 --servers 10.0.1.4 10.0.1.5\n\naz network application-gateway probe create -g rg-web \\\n  --gateway-name agw-shop -n probe-api \\\n  --path /api/health --protocol Http --host 127.0.0.1`, hl: [1, 2, 7] },
        }),
        S('Re-encrypt, or trust the VNet', 'TLS', 'From gateway to backend you choose HTTP (fast, plain inside the VNet) or HTTPS end-to-end (re-encrypt). End-to-end is best when backends must see the client certificate or compliance demands it.', {
          at: 'web', pkt: 'GET / → 10.0.1.4', ok: ['client', 'agw', 'web'], kv: [['Client → AGW', 'TLS 1.2+'], ['AGW → backend', 'HTTP or HTTPS (end-to-end)'], ['Idle timeout', 'tunable, default 4 min']],
        }),
      ],
      q: Q('Which feature requires a layer-7 proxy like Application Gateway rather than Azure Load Balancer?', ['Forwarding TCP 443', 'Routing /api/* to a different backend pool based on the URL path', 'Health probing backends', 'Zone-redundant frontends'], 1, 'URL-path routing needs HTTP parsing, which is layer 7. Load Balancer only sees IPs and ports.'),
    },
    {
      title: 'Azure Front Door',
      hook: 'A global anycast edge that accepts users at the nearest Microsoft PoP, then forwards requests to the healthiest origin — on Azure or anywhere.',
      engine: 'bench',
      tags: ['front door', 'global', 'cdn'],
      nodes: [
        N('u1', 'User · Tokyo', 'user', 0, 0, 'anycast to Tokyo PoP'),
        N('u2', 'User · Dubai', 'user', 0, 2, 'anycast to Dubai PoP'),
        N('edge', 'Front Door edge', 'frontdoor', 1, 1, 'WAF · TLS · cache'),
        N('og', 'Origin group', 'lb', 2, 1, 'health probes · priority/latency'),
        N('o1', 'Origin: App Service', 'app', 3, 0, 'West Europe'),
        N('o2', 'Origin: App Gateway', 'appgw', 3, 2, 'East US (backup)'),
      ],
      edges: [E('u1', 'edge'), E('u2', 'edge'), E('edge', 'og'), E('og', 'o1'), E('og', 'o2')],
      steps: [
        S('Anycast brings the edge to the user', 'CONCEPT', 'Both users connect to the same hostname (www.contoso.com). Front Door’s anycast IP is advertised from Microsoft PoPs worldwide, so each user reaches a nearby edge and TLS is terminated there.', {
          at: 'edge', ok: ['u1', 'u2', 'edge'], kv: [['Entry', 'anycast IP · nearby PoP'], ['TLS', 'terminated at the edge'], ['WAF', 'runs at the edge']],
        }),
        S('The edge decides per request', 'ROUTE', 'Front Door matches routes by domain and path, applies caching and WAF, then picks an origin from the origin group using latency, priority or weights — with health probes steering away from sick origins.', {
          at: 'og', pkt: 'GET /media/logo.png', ok: ['edge', 'og', 'o1'], kv: [['Route', 'www.contoso.com/* → origin group'], ['Policy', 'lowest latency, priority failover'], ['Cache', 'static assets served at the edge']],
          code: { title: 'Front Door origin group', lang: 'Bicep', text: `resource fd 'Microsoft.Cdn/profiles@2023-05-01' = {\n  name: 'afd-contoso'\n  sku: { name: 'Premium_AzureFrontDoor' }\n  properties: { originResponseTimeoutSeconds: 30 }\n}\n// routes + origin groups bind domains to origins\n// with health probes and WAF policies`, hl: [2, 4] },
        }),
        S('Failover without changing DNS', 'FAILOVER', 'When the West Europe origin fails its probe, the origin group stops sending it traffic and sends everything to the East US backup. Users never wait for DNS TTLs — the edge already had the answer.', {
          at: 'o2', pkt: 'GET /media/logo.png → East US', pktTone: 'warn', bad: ['o1'], ok: ['u1', 'u2', 'edge', 'og', 'o2'], badges: { o1: 'probe failed', o2: 'taking traffic' }, kv: [['Failover speed', 'probe interval + latency'], ['DNS', 'unchanged'], ['Compare', 'Traffic Manager fails over by DNS']],
        }),
      ],
      q: Q('How does Front Door differ from Traffic Manager?', ['Front Door forwards traffic at layer 7 through its edge; Traffic Manager only answers DNS queries', 'Traffic Manager terminates TLS', 'Front Door works only inside one region', 'They are the same service'], 0, 'Traffic Manager is DNS-based: the client connects directly to the chosen endpoint. Front Door proxies L7 traffic through Microsoft’s global edge, adding WAF, caching and instant failover.'),
    },
    {
      title: 'Azure Traffic Manager',
      hook: 'DNS is the load balancer. Traffic Manager answers each resolver with the endpoint you want — priority, performance, weighted or geographic.',
      engine: 'bench',
      tags: ['traffic manager', 'dns'],
      nodes: [
        N('client', 'Client', 'user', 0, 0, 'asks resolver for app.contoso.com'),
        N('res', 'Recursive resolver', 'dns', 1, 0, 'caches answers (TTL)'),
        N('tm', 'Traffic Manager', 'tm', 1, 1, 'routing method + probes'),
        N('e1', 'Endpoint · West Europe', 'region', 2, 0, 'app-we.contoso.com'),
        N('e2', 'Endpoint · East US', 'region', 2, 2, 'app-eus.contoso.com'),
      ],
      edges: [E('client', 'res'), E('res', 'tm'), E('tm', 'e1'), E('tm', 'e2')],
      steps: [
        S('The client asks DNS', 'CONCEPT', 'The client resolves app.contoso.com (a CNAME to the Traffic Manager profile). Traffic Manager is an authoritative DNS service: it does not carry traffic, it chooses which endpoint address to return.', {
          at: 'tm', pkt: 'app.contoso.com → ?', ok: ['client', 'res', 'tm'], kv: [['Record', 'app.contoso.com → trafficmanager.net CNAME'], ['Role', 'DNS answer only'], ['TTL', '30–60 s typical']],
        }),
        S('The routing method picks an endpoint', 'DNS', 'With <b>Performance</b> routing, Traffic Manager returns the endpoint closest to the resolver’s network. With Priority it returns the first healthy endpoint; Weighted splits by weights; Geographic maps by country.', {
          at: 'e1', pkt: 'A record: app-we.contoso.com', ok: ['tm', 'e1'], kv: [['Method', 'Performance'], ['Chosen', 'West Europe'], ['Health', 'endpoint probes green']],
          code: { title: 'Traffic Manager profile', lang: 'Azure CLI', text: `az network traffic-manager profile create -g rg-global \\\n  -n tm-app --routing-method Performance \\\n  --unique-dns-name contoso-app --ttl 30 \\\n  --protocol HTTPS --port 443 --path /health\n\naz network traffic-manager endpoint create -g rg-global \\\n  --profile-name tm-app -n we --type azureEndpoints \\\n  --target-resource-id $APP_WE_ID --endpoint-status Enabled`, hl: [2, 6, 7] },
        }),
        S('The client connects directly', 'RESULT', 'DNS returns app-we.contoso.com and the client opens its connection straight to West Europe. If that endpoint fails its probe, the next DNS answer simply omits it — failover is bounded by the TTL and resolver caching.', {
          at: 'client', pkt: 'HTTPS → app-we.contoso.com', ok: ['client', 'e1'], kv: [['Path', 'client → endpoint directly'], ['Caching', 'old answers live until TTL expires'], ['Not inspected', 'no WAF, no caching, no TLS termination']],
        }),
        S('Client caching is the catch', 'WATCH OUT', 'Some resolvers and operating systems ignore short TTLs. For instant global failover and L7 features, put Front Door or Application Gateway in front — or use Traffic Manager to steer between them.', {
          at: 'res', ok: ['res', 'tm'], warn: ['res'], kv: [['Failover time', 'TTL + resolver cache'], ['Best for', 'multi-region endpoints, Azure + external'], ['Fast failover', 'use Front Door instead']],
        }),
      ],
      q: Q('What does Traffic Manager actually do when a client requests app.contoso.com?', ['Proxies the HTTPS request', 'Returns the DNS name of a chosen endpoint', 'Terminates TLS', 'Forwards packets at layer 4'], 1, 'Traffic Manager answers DNS queries. The data path never goes through it.'),
    },
    {
      title: 'Layer 4 vs Layer 7 routing',
      hook: 'Four scenarios. For each one, decide whether a layer-4 or layer-7 service is the right tool.',
      engine: 'quiz',
      tags: ['l4', 'l7', 'load balancing'],
      scenarios: [
        SC('A SQL Server Always On listener on TCP 1433',
          'A two-node SQL Server cluster needs one IP address that forwards TCP 1433 to whichever node is primary. No HTTP, no URLs, no TLS inspection. What fits best?',
          ['Azure Application Gateway', 'Azure Load Balancer (Standard, L4)', 'Azure Front Door', 'Azure Firewall'], 1, 'Pure TCP forwarding with health probes is exactly what a layer-4 Standard Load Balancer does — cheap, fast and protocol-agnostic.',
          { facts: [['Protocol', 'TDS over TCP 1433'], ['Needs', 'port forwarding + probe'], ['Hints', 'no HTTP, no host names']], tab: 'TCP 1433 database' }),
        SC('A multi-tenant SaaS with path-based routing and WAF',
          'shop.contoso.com/api/* must go to an API pool, everything else to a web pool; the security team wants OWASP rules and TLS offload. Which service?',
          ['Standard Load Balancer', 'Application Gateway with WAF_v2', 'Traffic Manager', 'NAT Gateway'], 1, 'Path routing, TLS termination and WAF all require parsing HTTP — layer 7. Application Gateway is the regional L7 option.',
          { facts: [['Paths', '/api/* vs /*'], ['Security', 'OWASP WAF'], ['TLS', 'offload at gateway']], tab: 'Path routing + WAF' }),
        SC('Users on three continents need the nearest healthy region',
          'A global web app runs in West Europe, East US and Southeast Asia. Users should hit the closest healthy region with instant failover and edge caching — no client DNS caching delays. Which service?',
          ['Azure Load Balancer', 'Traffic Manager alone', 'Azure Front Door', 'Application Gateway in one region'], 2, 'Global anycast entry, latency-based origin selection, edge caching and probe-driven failover at layer 7 — that is Front Door. Traffic Manager would work but failover is limited by DNS TTL and it cannot inspect or cache.',
          { facts: [['Regions', 'EU · US · SEA'], ['Needs', 'anycast, cache, fast failover'], ['Layer', 'HTTP(S)']], tab: 'Global multi-region' }),
      ],
    },
    {
      title: 'Web Application Firewall (WAF)',
      hook: 'WAF reads decoded HTTP requests and blocks attacks by signature. Switch the request and watch the matching rule decide.',
      engine: 'rules',
      tags: ['waf', 'owasp', 'security'],
      ruleSet: 'WAF policy · Prevention mode',
      intro: 'A request reaches <b>agw-shop</b> over HTTPS. The gateway decrypts it and evaluates the WAF policy against managed OWASP rules and custom rules. A match with action <b>Block</b> ends the request with <b>403</b>; otherwise it is forwarded to the backend.',
      fields: [['path', 'Path'], ['method', 'Method'], ['ua', 'User-Agent'], ['payload', 'Payload']],
      rules: [
        R('SQLInjection', 100, 'deny', 'payload matches SQLi signatures', (r) => /('\s*OR\s+1=1|UNION\s+SELECT|;\s*DROP)/i.test(r.payload || '')),
        R('CrossSiteScripting', 110, 'deny', 'payload contains script tags', (r) => /<script|onerror\s*=|javascript:/i.test(r.payload || '')),
        R('PathTraversal', 120, 'deny', 'payload tries ../ traversal', (r) => /\.\.\//.test(r.payload || '')),
        R('BlockScannerUA', 130, 'deny', 'user-agent is a known scanner', (r) => /sqlmap|nikto|nmap/i.test(r.ua || '')),
        R('BlockAdminPath', 200, 'deny', 'path starts with /admin from any source', (r) => String(r.path || '').startsWith('/admin')),
      ],
      requests: [
        RQ('Login form with SQL injection', { method: 'POST', path: '/api/login', ua: 'Mozilla/5.0', payload: "id=1' OR 1=1 --" }, { tab: 'SQL injection' }),
        RQ('Product search with XSS payload', { method: 'GET', path: '/search', ua: 'Mozilla/5.0', payload: 'q=<script>alert(1)</script>' }, { tab: 'XSS payload' }),
        RQ('Scanner probing the site', { method: 'GET', path: '/', ua: 'sqlmap/1.7', payload: 'q=shoes' }, { tab: 'Scanner UA' }),
        RQ('Normal product page request', { method: 'GET', path: '/products', ua: 'Mozilla/5.0', payload: 'q=shoes' }, { tab: 'Normal request' }),
      ],
      toggles: [
        { id: 'detect', label: 'Prevention → Detection only', badge: 'detection mode', rule: { name: 'Override: DetectionOnly', pri: 1, action: 'allow', sub: 'log instead of block (toggle demo)', when: () => true } },
      ],
      code: { title: 'WAF policy (Bicep)', lang: 'Bicep', text: `resource waf 'Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies@2023-11-01' = {\n  name: 'waf-shop'\n  location: location\n  properties: {\n    policySettings: {\n      state: 'Enabled'\n      mode: 'Prevention'\n    }\n    managedRules: {\n      managedRuleSets: [ { ruleSetType: 'OWASP', ruleSetVersion: '3.2' } ]\n    }\n  }\n}` },
      q: Q('What is the difference between WAF Detection and Prevention mode?', ['Detection blocks, Prevention logs', 'Detection logs only, Prevention blocks matching requests', 'They are identical', 'Prevention only works on Front Door'], 1, 'Detection mode records matches without blocking, useful for tuning. Prevention mode enforces the block action.'),
    },
    {
      title: 'TLS termination',
      hook: 'Where does encryption stop? Watch a request get decrypted at Application Gateway, inspected, then re-encrypted to the backend.',
      engine: 'bench',
      caseLabel: 'Terminate at gateway, HTTP to backend',
      tags: ['tls', 'certificates'],
      nodes: [
        N('client', 'Client', 'user', 0, 1, 'browser'),
        N('agw', 'Application Gateway', 'appgw', 1, 1, 'listener · cert · TLS 1.2+'),
        N('kv', 'Key Vault', 'kv', 1, 0, 'certificate + managed identity'),
        N('vm', 'Backend VM', 'vm', 2, 1, '10.0.1.4:80'),
      ],
      edges: [E('client', 'agw'), E('agw', 'vm'), E('kv', 'agw')],
      steps: [
        S('TLS ends at the listener', 'CONCEPT', 'The client completes a TLS handshake with the gateway. The certificate (for shop.contoso.com) can be stored in Key Vault and read through a managed identity — no PFX files on disk.', {
          at: 'agw', pkt: 'TLS handshake · shop.contoso.com', ok: ['client', 'agw', 'kv'], kv: [['Certificate', 'Key Vault · managed identity'], ['TLS', '1.2 / 1.3 policy'], ['SNI', 'multiple sites on one IP']],
        }),
        S('In plain text inside the gateway', 'INSPECT', 'Once decrypted, the gateway can read the URL, headers and body: WAF rules run, path-based routing works, and cookie-based affinity can be applied. None of that is possible on an encrypted stream.', {
          at: 'agw', pkt: 'GET /api/orders', ok: ['client', 'agw'], kv: [['Gateway sees', 'method, path, headers, body'], ['Can do', 'WAF, path routing, rewriting, caching']],
        }),
        S('Forwarded to the backend', 'HOP', 'In the default backend setting the gateway opens a plain HTTP connection to 10.0.1.4:80 inside the VNet. Fast and simple — fine when the VNet is trusted and compliant.', {
          at: 'vm', pkt: 'GET /api/orders · Host: shop.contoso.com', ok: ['client', 'agw', 'vm'], kv: [['AGW → VM', 'HTTP :80'], ['Host header', 'shop.contoso.com'], ['Risk', 'plain inside the VNet']],
        }),
      ],
      cases: [
        {
          label: 'End-to-end TLS (re-encrypt)',
          hook: 'The backend also speaks HTTPS with its own certificate.',
          steps: [
            S('Decrypt, inspect, re-encrypt', 'TLS', 'The listener still terminates the client’s TLS so WAF and routing work. For the backend hop, the HTTP setting uses HTTPS with a trusted root certificate (or a well-known CA), so data is encrypted the whole way.', {
              at: 'agw', pkt: 'TLS → decrypt → inspect → TLS', ok: ['client', 'agw', 'kv'], kv: [['Client → AGW', 'TLS 1.2+'], ['AGW → backend', 'HTTPS :443 · trusted root'], ['Backend cert', 'must match the host name or SAN']],
            }),
            S('The backend validates the gateway', 'TLS', 'The backend VM (or App Service) presents its certificate; the gateway checks it against the uploaded root certificate. A name mismatch or expired backend cert produces a 502 from the gateway.', {
              at: 'vm', pkt: 'HTTPS GET /api/orders', ok: ['client', 'agw', 'vm'], kv: [['Failure mode', '502 Bad Gateway'], ['Check', 'backend cert SAN + trust chain']],
              code: { title: 'HTTPS backend setting', lang: 'Azure CLI', text: `az network application-gateway ssl-cert create -g rg-web \\\n  --gateway-name agw-shop -n backend-root \\\n  --cert-file backend-root.cer\n\naz network application-gateway http-settings update -g rg-web \\\n  --gateway-name agw-shop -n https-settings \\\n  --protocol Https --port 443 \\\n  --trusted-root-cert backend-root`, hl: [1, 7, 8] },
            }),
          ],
        },
      ],
      q: Q('After TLS terminates at Application Gateway, what header tells the backend the original host name?', ['X-Forwarded-Proto', 'Host (or X-Original-Host depending on rewrite rules)', 'Content-Type', 'User-Agent'], 1, 'The Host header (and X-Forwarded-* headers for scheme and client IP) preserve the original request context for the backend.'),
    },
    {
      title: 'Health probes',
      hook: 'Load balancers only send traffic to backends that answer the probe. Watch three VMs, one bad deploy, and traffic rerouting in seconds.',
      engine: 'bench',
      tags: ['probes', 'health'],
      nodes: [
        N('lb', 'Load Balancer', 'lb', 0, 1, 'public IP · rule :80'),
        N('probe', 'Health probe', 'probe', 1, 0, 'HTTP GET /health :80'),
        N('vm1', 'vm-1', 'vm', 1, 1, '200 OK'),
        N('vm2', 'vm-2', 'vm', 1, 2, '503 · bad deploy'),
        N('vm3', 'vm-3', 'vm', 2, 1, 'timeout · app hung'),
      ],
      edges: [E('lb', 'vm1'), E('lb', 'vm2'), E('lb', 'vm3'), E('probe', 'vm2')],
      steps: [
        S('A probe is just a request with a verdict', 'CONCEPT', 'The LB sends GET /health every 5 seconds and expects HTTP 200 within the timeout. Two consecutive failures mark a backend unhealthy; two successes bring it back. The app must expose a real readiness endpoint.', {
          at: 'probe', ok: ['lb', 'probe', 'vm1'], kv: [['Probe', 'HTTP GET /health :80'], ['Interval', '5 s'], ['Threshold', '2 → unhealthy, 2 → healthy']],
        }),
        S('A bad deploy fails readiness', 'FAIL', 'vm-2 answers 503 on /health after a deploy that could not reach its database. The probe marks it unhealthy and the LB stops sending new flows there.', {
          at: 'vm2', pkt: 'GET /health → 503', pktTone: 'bad', bad: ['vm2'], ok: ['lb', 'probe', 'vm1', 'vm3'], badges: { vm2: 'unhealthy', vm1: '200', vm3: '200' }, kv: [['vm-2', '503 × 2 → out of rotation'], ['Users', 'new connections go to vm-1 / vm-3']],
        }),
        S('A hung app times out', 'FAIL', 'vm-3 accepts TCP but never answers within the timeout (app deadlock). Timeouts count as failures too — the probe removes it, leaving vm-1.', {
          at: 'vm3', pkt: 'GET /health → timeout', pktTone: 'bad', bad: ['vm2', 'vm3'], ok: ['lb', 'probe', 'vm1'], badges: { vm3: 'timeout → unhealthy' }, kv: [['vm-3', 'timeout > 5 s → unhealthy'], ['Capacity', '1 of 3 backends left'], ['Alert', 'backend health % on LB metrics']],
        }),
        S('Recovery is automatic', 'RECOVER', 'Once vm-2’s new build returns 200 twice, the LB adds it back. No manual action, no DNS change — as long as the probe measures what users actually need.', {
          at: 'vm2', pkt: 'GET /health → 200', ok: ['lb', 'probe', 'vm1', 'vm2', 'vm3'], badges: { vm2: 'healthy again' }, kv: [['Back in rotation', 'after 2 successful probes'], ['Bad probe design', 'returns 200 while DB is down']],
        }),
      ],
      q: Q('An App Service or VM returns 200 on /health even though its database connection is broken. What happens?', ['The load balancer keeps sending it traffic because the probe passes', 'The load balancer reads the logs and removes it', 'The NSG blocks it', 'The load balancer switches to layer 7'], 0, 'Probes only know what the endpoint tells them. A deep readiness check that verifies dependencies is essential.'),
    },
    {
      title: 'Session persistence',
      hook: 'Load balancers map each flow to a backend with a hash. Change the distribution mode and watch which backend the same client lands on.',
      engine: 'bench',
      caseLabel: '5-tuple (default)',
      tags: ['session persistence', 'flow hash'],
      nodes: [
        N('c1', 'Client A', 'user', 0, 0, '203.0.113.10 · browses, → new tab'),
        N('lb', 'Load Balancer', 'lb', 1, 1, 'distribution mode'),
        N('vm1', 'vm-1', 'vm', 2, 0, 'pool member'),
        N('vm2', 'vm-2', 'vm', 2, 2, 'pool member'),
        N('c2', 'Client B', 'user', 0, 2, '198.51.100.7'),
      ],
      edges: [E('c1', 'lb'), E('c2', 'lb'), E('lb', 'vm1'), E('lb', 'vm2')],
      steps: [
        S('Each connection is hashed once', 'CONCEPT', 'Under the default <b>5-tuple</b> hash (source IP, source port, destination IP, destination port, protocol), every new TCP connection gets its own hash and may land on a different backend.', {
          at: 'lb', pkt: 'Client A :51422 → LB :80', ok: ['c1', 'lb', 'vm1'], kv: [['Mode', '5-tuple'], ['Connection 1', 'Client A :51422 → vm-1'], ['Connection 2', 'Client A :51877 → ?']],
        }),
        S('A second connection may land elsewhere', 'WATCH OUT', 'Client A opens a second connection from a new source port — the hash changes and the LB picks vm-2. If the app kept the shopping cart in vm-1’s memory, the cart looks empty. Stateless, shared-session apps do not care.', {
          at: 'vm2', pkt: 'Client A :51877 → LB :80', ok: ['c1', 'lb', 'vm2'], warn: ['vm1', 'vm2'], callout: { at: 'vm2', text: 'local cart not found', tone: 'warn' }, kv: [['Connection 2', 'Client A :51877 → vm-2'], ['Symptom', 'intermittent “logged out” / empty cart'], ['Best fix', 'externalize session state']],
        }),
      ],
      cases: [
        {
          label: 'Source IP affinity (2-tuple)',
          hook: 'Pin every connection from a client IP to one backend — with a cost.',
          steps: [
            S('Same client, same backend', 'CONCEPT', 'With 2-tuple affinity (source IP, destination IP), Client A’s connections all hash to vm-1. Client B may land on vm-2 — and stays there too.', {
              at: 'vm1', pkt: 'Client A :51877 → vm-1', ok: ['c1', 'lb', 'vm1', 'c2', 'vm2'], kv: [['Mode', '2-tuple (source IP affinity)'], ['Client A', 'always vm-1'], ['Client B', 'always vm-2']],
            }),
            S('The trade-offs', 'WATCH OUT', 'Clients behind one corporate NAT appear as one IP and pile onto one backend, and removing that backend breaks all of their sessions. Prefer stateless apps with shared session state (Redis, SQL, signed cookies).', {
              at: 'lb', pkt: 'NAT clients share one source IP', pktTone: 'warn', warn: ['vm1'], ok: ['lb'], kv: [['Risk', 'uneven load behind NAT'], ['Failure', 'backend drain drops pinned sessions'], ['3-tuple', 'source + destination IP + protocol']],
              code: { title: 'LB distribution mode', lang: 'Azure CLI', text: `az network lb rule update -g rg-web --lb-name lb-web -n http \\\n  --load-distribution SourceIP\n# SourceIP = 2-tuple, SourceIPProtocol = 3-tuple, Default = 5-tuple`, hl: [2] },
            }),
          ],
        },
      ],
      q: Q('What is the default distribution mode of an Azure Load Balancer rule?', ['2-tuple (source IP affinity)', '3-tuple', '5-tuple', 'Round robin per HTTP request'], 2, 'Default is the 5-tuple hash. SourceIP and SourceIPProtocol give 2-tuple and 3-tuple affinity.'),
    },
    {
      title: 'Backend pool troubleshooting',
      hook: 'Three “it works from one place but not another” incidents behind a load balancer or gateway. Pick the root cause.',
      engine: 'quiz',
      tags: ['troubleshooting', 'probes', '502'],
      scenarios: [
        SC('All backends show unhealthy',
          'A new Standard Load Balancer forwards TCP 80 to two VMs that serve HTTP fine from their own subnet. From the client, every request times out, and the backend health view shows both VMs unhealthy on port 80. NSGs on the VMs only allow 10.0.1.0/24 inbound. What is the most likely cause?',
          ['The NSG on the VMs does not allow the probe/health traffic on port 80 (AzureLoadBalancer tag or client subnet)', 'The VMs need public IPs', 'The LB frontend is in the wrong zone', 'The listener is missing a WAF policy'],
          0, 'Standard LB probes come from 168.63.129.16 and client traffic is forwarded with the client’s source IP. The VM NSG must allow the probe port from AzureLoadBalancer and the service port from clients (or the LB must use SNAT).',
          { facts: [['Frontend', 'reachable'], ['Backends', 'both unhealthy'], ['NSG', 'allows 10.0.1.0/24 only']], tab: 'All backends unhealthy' }),
        SC('Application Gateway returns 502 on every request',
          'An Application Gateway listener works and the WAF passes requests, but every request ends in “502 Bad Gateway”. The backend pool points at 10.0.1.4 on port 443 with protocol HTTPS, and the backend serves HTTPS with a self-signed certificate. What is wrong?',
          ['Health probe path is /', 'The HTTPS backend setting does not trust the backend’s certificate (or the host name does not match)', 'WAF is in Prevention mode', 'The gateway subnet is too small'],
          1, 'An HTTPS backend setting validates the backend certificate chain and name. Upload the backend root CA to the gateway and reference it in the HTTP setting, or fix the certificate SAN/issuer.',
          { facts: [['Listener', 'HTTPS ✓'], ['Backend', 'HTTPS :443 self-signed'], ['Symptom', '502 on every request']], tab: 'AGW 502 on all requests' }),
        SC('Some users are logged out randomly',
          'A web app runs on three VMs behind a Standard Load Balancer with the default distribution. Sessions are stored in each VM’s memory. About a third of clicks ask users to log in again. What is the best fix?',
          ['Enable 2-tuple affinity as the permanent architecture', 'Move session state to a shared store (Redis/SQL) or signed cookies so any backend can serve any request', 'Reduce the probe interval', 'Add a public IP to each VM'],
          1, 'The 5-tuple hash sends each new connection to a possibly different VM, so in-memory sessions vanish. Sharing session state keeps backends stateless and lets 2-tuple affinity stay off the table.',
          { facts: [['VMs', '3 healthy'], ['Sessions', 'in-memory per VM'], ['Symptom', 'random logouts']], tab: 'Random logouts' }),
      ],
    },
  ],
};
