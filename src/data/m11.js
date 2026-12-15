import { N, E, Z, S, Q, SC, F, RG, TG, bars, blocks, note } from './dsl.js';

const PLANS = {
  F1: { vcpu: 1, ram: 1, max: 1, auto: false, slots: 0, vnet: false, pe: false, scale: 'shared, no SLA', cost: 0, ok: false },
  B1: { vcpu: 1, ram: 1.75, max: 3, auto: true, slots: 0, vnet: false, pe: false, scale: 'manual only', cost: 13, ok: false },
  S1: { vcpu: 1, ram: 1.75, max: 10, auto: true, slots: 5, vnet: false, pe: false, scale: 'autoscale to 10', cost: 70, ok: false },
  P1v3: { vcpu: 2, ram: 8, max: 30, auto: true, slots: 4, vnet: true, pe: true, scale: 'autoscale to 30', cost: 140, ok: true },
  I1v2: { vcpu: 2, ram: 8, max: 100, auto: true, slots: 4, vnet: true, pe: true, scale: 'autoscale to 100', cost: 400, ok: true },
};

export const m11 = {
  id: 'appservice',
  title: 'Azure App Service & Serverless',
  tone: 'blue',
  blurb: 'App Service plans and scaling, deployment slots, VNet integration, private endpoints, custom domains and TLS, Functions triggers and bindings, Durable Functions, cold starts, Logic Apps, API Management and performance troubleshooting.',
  topics: [
    {
      title: 'App Service Plans and scaling',
      hook: 'The plan decides your CPU, memory, features and monthly bill. Choose a tier, toggle requirements and watch what scales — and what it costs.',
      engine: 'calc',
      tags: ['app service', 'scaling'],
      controls: [
        F('tier', 'App Service Plan tier', Object.keys(PLANS), 'B1'),
        RG('min', 'Minimum instances', 1, 10, 1, 1),
        RG('max', 'Maximum instances (autoscale)', 1, 40, 1, 3),
        TG('need', 'Need deployment slots + VNet integration + private endpoint', false),
      ],
      mission: {
        text: 'Pick a plan that supports deployment slots, VNet integration and private endpoints, can autoscale to at least 8 instances, and start with 2 warm instances.',
        check: (v) => PLANS[v.tier].slots > 0 && PLANS[v.tier].vnet && PLANS[v.tier].pe && v.max >= 8 && v.min >= 2,
      },
      compute(v) {
        const p = PLANS[v.tier];
        const max = Math.min(v.max, p.max);
        const needOk = !v.need || (p.slots > 0 && p.vnet && p.pe);
        return {
          stats: [
            { label: 'Compute per instance', value: `${p.vcpu} vCPU`, sub: `${p.ram} GB RAM` },
            { label: 'Scale range', value: `${v.min} → ${max}`, sub: v.min > p.max ? 'min exceeds tier max' : p.scale, tone: max >= 8 ? 'ok' : 'warn' },
            { label: 'Premium features', value: needOk ? 'Supported' : 'Not on this tier', sub: p.ok || needOk ? `${p.slots} slots · VNet integration · private endpoint` : 'need Standard+ for slots; Premium for VNet/PE', tone: needOk ? 'ok' : 'bad' },
            { label: 'Est. compute / month', value: `~$${(p.cost * Math.max(v.min, 1)).toLocaleString()}`, sub: `${v.min} × $${p.cost} · list price estimate`, tone: p.cost * v.min > 500 ? 'warn' : '' },
          ],
          verdict: { ok: needOk && max >= v.min, title: !needOk ? 'Tier cannot do what you toggled' : max < v.min ? 'Min exceeds max' : 'Plan fits', text: !needOk ? 'Deployment slots + VNet integration + private endpoints require at least Premium v3. Step up the tier.' : 'Autoscale moves instance count between min and max using rules or a schedule. Scale up (bigger instance) for more CPU/RAM per request; scale out (more instances) for more concurrency and HA.' },
          vizHtml: bars([['Instances at max load', max, 40, max >= 8 ? 'ok' : 'warn', String(max)], ['Monthly cost index', p.cost * v.min, 2000, p.cost * v.min > 800 ? 'warn' : 'info', `~$${(p.cost * v.min).toLocaleString()}`]]),
          inspNote: 'All apps in one App Service Plan share its instances and you pay for the plan, not per app. Isolate noisy apps into their own plans.',
        };
      },
      explain: 'An App Service Plan is the set of compute instances your apps run on. <b>Tier</b> decides features (custom domains, slots, VNet integration, private endpoints, isolated networking), <b>instance size</b> decides CPU/RAM/disk per instance, and <b>instance count</b> decides scale. Autoscale adds or removes instances between a minimum and maximum based on metrics or schedules. Scale <i>up</i> for heavier per-request work; scale <i>out</i> for more concurrent traffic and high availability — and keep at least two instances for anything production.',
      code: { title: 'Scale out on CPU', lang: 'Azure CLI', text: `az appservice plan create -g rg-app -n plan-orders \\\n  --sku P1v3 --is-linux --elastic-scale false\n\naz monitor autoscale create -g rg-app \\\n  --resource plan-orders --resource-type Microsoft.Web/serverfarms \\\n  --name autoscale-orders --min-count 2 --max-count 10 --count 2\n\naz monitor autoscale rule create -g rg-app \\\n  --autoscale-name autoscale-orders \\\n  --condition "CpuPercentage > 70 avg 10m" --scale out 1`, hl: [1, 5, 8] },
      q: Q('An App Service app is CPU-bound on every request. What is the first scaling move?', ['Scale out to more instances', 'Scale up to a larger instance size', 'Enable deployment slots', 'Move to a Free tier'], 1, 'If each request needs more CPU than one instance provides, scale up first. Scale out helps with concurrency and availability.'),
    },
    {
      title: 'Deployment Slots',
      hook: 'Deploy to a staging slot, warm it up, then swap it into production with no downtime — and swap back just as fast if something is wrong.',
      engine: 'flow',
      tags: ['slots', 'blue-green'],
      nodes: [
        N('ci', 'CI/CD pipeline', 'pipeline', 0, 0, 'build v2.4.1'),
        N('stage', 'Staging slot', 'app', 1, 0, 'orders-staging.azurewebsites.net'),
        N('prod', 'Production slot', 'app', 2, 1, 'orders.contoso.com'),
        N('users', 'Users', 'user', 3, 1, 'no downtime'),
        N('warm', 'Warm-up', 'bolt', 1, 2, 'app initialized before swap'),
      ],
      edges: [E('ci', 'stage'), E('stage', 'prod'), E('prod', 'users'), E('warm', 'stage')],
      steps: [
        S('Deploy to the staging slot — production is untouched', 'DEPLOY', 'The pipeline deploys the new build to the staging slot. Both slots run on the same plan, each with its own hostname, settings and warm processes. Users still hit production.', {
          at: 'stage', pkt: 'deploy v2.4.1 → staging', ok: ['ci', 'stage'], off: ['prod'], kv: [['Slots', 'production + staging'], ['Staging URL', 'orders-staging.azurewebsites.net'], ['Prod traffic', 'unaffected']],
        }),
        S('Warm it up, then swap', 'SWAP', 'Hit the staging URL to warm caches and verify. Then swap: App Service switches the virtual IPs behind the hostnames. Production is now v2.4.1, and the previous production build sits in staging — ready for an instant rollback.', {
          at: 'prod', pkt: 'swap: staging ⇄ production', ok: ['stage', 'prod', 'warm'], kv: [['Swap', 'virtual IP swap, seconds'], ['Downtime', 'none for warm apps; connections drain'], ['Slot settings', 'sticky settings stay with the slot (e.g. connection strings)'], ['Rollback', 'swap back']],
          code: { title: 'Swap with preview', lang: 'Azure CLI', text: `az webapp deployment slot create -g rg-app -n app-orders --slot staging\naz webapp deployment source config-zip -g rg-app -n app-orders \\\n  --slot staging --src build.zip\n\naz webapp deployment slot swap -g rg-app -n app-orders \\\n  --slot staging --target-slot production`, hl: [1, 5] },
        }),
        S('Users never saw a cold start', 'RESULT', 'Because the swap switches already-warm instances, there is no cold start and no half-deployed state. Deployment slots need Standard tier or higher.', {
          at: 'users', pkt: 'requests → v2.4.1', ok: ['prod', 'users', 'stage'], kv: [['Requirement', 'Standard tier or higher'], ['Trade-off', 'slots share the same plan capacity'], ['Tip', 'combine with slot-specific app settings']],
        }),
      ],
      q: Q('What does swapping a staging slot into production actually change?', ['It copies files between slots', 'It switches the virtual IP / hostname bindings behind the slots, so traffic moves to the already-warm staging instances', 'It restarts the production slot', 'It deletes the old production deployment'], 1, 'Swap is a virtual IP swap — both slots stay warm, traffic is redirected in seconds, and the old production build remains in the staging slot for rollback.'),
    },
    {
      title: 'VNet Integration',
      hook: 'By default App Service talks to the internet. Regional VNet Integration gives outbound traffic a private IP in your subnet so it can reach VNet and on-premises resources.',
      engine: 'bench',
      tags: ['vnet integration', 'app service'],
      nodes: [
        N('app', 'App Service', 'app', 0, 1, 'outbound via delegation subnet'),
        N('sub', 'snet-appint', 'subnet', 1, 1, 'delegated: Microsoft.Web/serverFarms'),
        N('vnet', 'VNet 10.0.0.0/16', 'vnet', 2, 1, 'UDR + NSG apply'),
        N('sql', 'Private SQL', 'sql', 2, 0, '10.0.2.5 · no public access'),
        N('onprem', 'On-premises', 'onprem', 2, 2, '192.168.0.0/16 via VPN'),
      ],
      edges: [E('app', 'sub'), E('sub', 'vnet'), E('vnet', 'sql'), E('vnet', 'onprem')],
      zones: [Z('VNET 10.0.0.0/16', 1, 0, 2, 2, 'blue')],
      steps: [
        S('Delegated subnet, platform-injected NIC', 'CONCEPT', 'Enable regional VNet Integration on the app and pick a subnet delegated to Microsoft.Web/serverFarms. App Service injects a NIC from that subnet: outbound traffic from the app now originates in your VNet.', {
          at: 'sub', ok: ['app', 'sub', 'vnet'], kv: [['Subnet', 'snet-appint · /27 or larger'], ['Delegation', 'Microsoft.Web/serverFarms'], ['Outbound IP', 'from the subnet range']],
        }),
        S('Reach private resources and on-premises', 'ROUTE', 'With the route table on the subnet you can send traffic to a firewall or on-premises via VPN/ExpressRoute. The app reaches the private SQL endpoint (10.0.2.5) that has no public access.', {
          at: 'sql', pkt: '10.0.1.x → 10.0.2.5:1433', ok: ['app', 'sub', 'vnet', 'sql'], kv: [['Route table', 'optional, supported on the integration subnet'], ['On-premises', 'reachable if the VNet is connected'], ['Ports', 'destination ports 443 and 1433 etc. opened on the subnet NSG']],
          code: { title: 'Regional VNet integration', lang: 'Azure CLI', text: `az appservice plan update -g rg-app -n plan-orders \\\n  --sku P1v3\n\naz webapp vnet-integration add -g rg-app -n app-orders \\\n  --vnet vnet-app --subnet snet-appint`, hl: [4, 5] },
        }),
        S('Outbound only — inbound still needs its own door', 'WATCH OUT', 'VNet Integration affects traffic going <em>out</em> of the app. Incoming requests still arrive at the public endpoint unless you add a private endpoint and disable public access. Put the integration subnet NSG and route table rules in order: they apply to outbound flows.', {
          at: 'app', pkt: 'inbound: still public', pktTone: 'warn', ok: ['app', 'sub'], warn: ['app'], callout: { at: 'app', text: 'inbound needs a private endpoint', tone: 'warn' }, kv: [['Outbound', 'via VNet subnet'], ['Inbound', 'public unless private endpoint + public access disabled'], ['DNS', 'custom DNS needed for private zones']],
        }),
      ],
      q: Q('An app calls a private SQL server in a peered VNet. Which two things must be true?', ['VNet Integration on the app for outbound traffic, and DNS resolving the SQL FQDN to its private IP', 'A public IP on SQL', 'Deployment slots enabled', 'The app must be on the Free tier'], 0, 'VNet Integration gives outbound path/private IP; DNS must resolve the SQL server name to the private address (custom DNS or private DNS zone linked to the VNet).'),
    },
    {
      title: 'Private Endpoints (App Service)',
      hook: 'Make the app reachable only from your VNet: a private endpoint gives it a private IP, and public access is switched off.',
      engine: 'bench',
      tags: ['private endpoint', 'app service'],
      nodes: [
        N('vm', 'Client VM', 'vm', 0, 1, '10.0.1.4 · in vnet-app'),
        N('pe', 'Private endpoint', 'pe', 1, 1, 'NIC 10.0.1.9'),
        N('app', 'App Service', 'app', 2, 1, 'app-orders · public access off'),
        N('dns', 'privatelink zone', 'dns', 1, 2, 'privatelink.azurewebsites.net'),
        N('inet', 'Internet', 'internet', 2, 0, 'no route in'),
      ],
      edges: [E('vm', 'pe'), E('pe', 'app'), E('vm', 'dns'), E('dns', 'pe'), E('inet', 'app')],
      steps: [
        S('Private endpoint in your subnet', 'CONCEPT', 'Create a private endpoint for the App Service (sub-resource sites) in vnet-app. It gets private IP 10.0.1.9. An approved private endpoint connection is added to the app’s inbound access restrictions.', {
          at: 'pe', ok: ['vm', 'pe', 'app'], kv: [['Private IP', '10.0.1.9'], ['Sub-resource', 'sites'], ['Access restrictions', 'allow the private endpoint connection']],
        }),
        S('DNS points the app hostname at the private IP', 'DNS', 'app-orders.azurewebsites.net resolves through privatelink.azurewebsites.net to 10.0.1.9 for VMs in linked VNets. The app still answers on its normal hostname — and TLS still works.', {
          at: 'dns', pkt: 'app-orders → 10.0.1.9', ok: ['vm', 'dns', 'pe'], badges: { dns: 'CNAME → A 10.0.1.9' }, kv: [['Zone', 'privatelink.azurewebsites.net'], ['Record', 'app-orders → 10.0.1.9'], ['SNI', 'still app-orders.azurewebsites.net']],
          code: { title: 'Private endpoint + lock down', lang: 'Azure CLI', text: `az network private-endpoint create -g rg-app -n pe-orders \\\n  --vnet-name vnet-app --subnet snet-app \\\n  --private-connection-resource-id $APP_ID \\\n  --group-id sites --connection-name conn-orders\n\naz webapp config access-restriction add -g rg-app -n app-orders \\\n  --rule-name deny-all --priority 200 --action Deny --ip-address Any \\\n  --rule-name allow-pe --priority 100 --action Allow --ip-address 10.0.1.9/32`, hl: [1, 4, 6, 8] },
        }),
        S('The internet is shut out', 'RESULT', 'With “Public network access” disabled (or the deny-all access restriction in place), requests from the internet cannot reach the app. Only clients that can route to 10.0.1.9 and resolve the DNS name get in.', {
          at: 'inet', pkt: 'HTTPS from internet', pktTone: 'bad', bad: ['inet'], ok: ['vm', 'pe', 'app', 'dns'], callout: { at: 'app', text: 'public access disabled', tone: 'warn' }, kv: [['Public network access', 'Disabled'], ['Works from', 'linked VNets, on-prem via resolver'], ['Watch out', 'App Service inbound needs route + DNS from on-prem too']],
        }),
      ],
      q: Q('After creating an App Service private endpoint, a VM in the linked VNet still connects to the public IP. Why?', ['Private endpoints do not support App Service', 'DNS is still resolving the app hostname to its public address — the privatelink zone is not linked to the VNet or the record is missing', 'The private endpoint needs a public IP', 'The App Service plan is too small'], 1, 'Without the privatelink.azurewebsites.net zone (linked to the VNet and containing the record), clients resolve the public address and never use the endpoint.'),
    },
    {
      title: 'Custom domains and TLS certificates',
      hook: 'Bring your own name and certificate, or let App Service issue and renew a free one. Verify the domain, bind it, enforce HTTPS.',
      engine: 'flow',
      tags: ['custom domain', 'tls', 'certificates'],
      nodes: [
        N('dns', 'DNS zone contoso.com', 'dns', 0, 0, 'TXT asuid + CNAME www'),
        N('verify', 'Domain verification', 'shield', 1, 0, 'asuid.www → customDomainVerificationId'),
        N('app', 'App Service', 'app', 1, 1, 'app-orders.azurewebsites.net'),
        N('cert', 'TLS certificate', 'cert', 2, 1, 'managed cert or Key Vault cert'),
        N('user', 'Browser', 'user', 2, 2, 'https://www.contoso.com'),
      ],
      edges: [E('dns', 'verify'), E('verify', 'app'), E('app', 'cert'), E('user', 'app')],
      steps: [
        S('Prove you own the name', 'VERIFY', 'App Service gives you a verification ID. Add a TXT record <code>asuid.www → &lt;verification id&gt;</code> and a CNAME <code>www → app-orders.azurewebsites.net</code> (or an A record + TXT for apex domains). Only then can the custom domain be added.', {
          at: 'verify', ok: ['dns', 'verify', 'app'], kv: [['TXT', 'asuid.www → customDomainVerificationId'], ['CNAME', 'www → app-orders.azurewebsites.net'], ['Apex', 'A record + asuid TXT (or alias)']],
        }),
        S('Bind the domain and get a certificate', 'TLS', 'Add the custom domain, then either create a free <b>App Service Managed Certificate</b> (HTTP validation, auto-renewed, no export) or import/bind a certificate from Key Vault. SNI binding serves multiple hostnames on the shared frontend.', {
          at: 'cert', ok: ['app', 'cert'], kv: [['Managed certificate', 'free, auto-renews, not exportable'], ['Key Vault certificate', 'full control, use for wildcard / EV / pinning'], ['Binding', 'SNI-based TLS'], ['Minimum TLS', 'set TLS 1.2 or 1.3']],
        }),
        S('Enforce HTTPS and test the redirect', 'RESULT', 'With “HTTPS Only” on, HTTP requests get a 301 redirect to https://www.contoso.com. Check the certificate chain and hostname with openssl or a browser before switching DNS for real users.', {
          at: 'user', pkt: 'https://www.contoso.com → app', ok: ['user', 'app', 'cert', 'dns'], kv: [['HTTPS Only', 'On'], ['TLS', '1.2+'], ['HSTS', 'optional, only after HTTPS is stable everywhere']],
          code: { title: 'Bind domain + free certificate', lang: 'Azure CLI', text: `az webapp config hostname add -g rg-app -n app-orders \\\n  --hostname www.contoso.com\n\naz webapp config ssl create -g rg-app -n app-orders \\\n  --hostname www.contoso.com\n\naz webapp update -g rg-app -n app-orders --https-only true`, hl: [1, 4, 7] },
        }),
      ],
      q: Q('Which record must exist in DNS before App Service will accept a custom domain?', ['MX record', 'TXT record (or CNAME) proving domain ownership, e.g. asuid.<subdomain> for a CNAME-based domain', 'SRV record', 'A PTR record'], 1, 'App Service verifies ownership with the asuid TXT record (or the corresponding verification record) before binding the hostname.'),
    },
    {
      title: 'Azure Functions triggers and bindings',
      hook: 'A function is code plus a trigger and zero or more bindings. A queue message lands, the function runs, writes to Table Storage and drops an output message — no SDK boilerplate.',
      engine: 'flow',
      tags: ['functions', 'triggers', 'bindings'],
      nodes: [
        N('q', 'Queue: orders', 'sb', 0, 0, 'trigger: queue message'),
        N('fn', 'Function ProcessOrder', 'func', 1, 1, 'runs on each message'),
        N('table', 'Table output binding', 'db', 2, 0, 'Orders table'),
        N('outq', 'Queue output binding', 'sb', 2, 2, 'confirmations'),
        N('blob', 'Blob input binding', 'storage', 1, 2, 'receipt template'),
      ],
      edges: [E('q', 'fn'), E('fn', 'table'), E('fn', 'outq'), E('blob', 'fn')],
      steps: [
        S('The trigger starts the function', 'TRIGGER', 'The queue trigger polls <b>orders</b>. When a message arrives, the Functions host invokes the function with the message body and metadata. One function instance runs per message (with configurable concurrency).', {
          at: 'q', pkt: 'message · order 1042', ok: ['q', 'fn'], kv: [['Trigger', 'Queue · orders'], ['Batch', 'single message by default'], ['Concurrency', 'configurable (maxConcurrentRequests)']],
        }),
        S('Bindings pass data in and out declaratively', 'BINDINGS', 'The function reads a blob via an input binding and writes to Table Storage and another queue via output bindings. In C#/JS you declare them in function.json or with attributes; the host handles connections and retries.', {
          at: 'fn', pkt: 'process order 1042', ok: ['q', 'fn', 'blob', 'table', 'outq'], kv: [['Input', 'blob: receipt template'], ['Outputs', 'Table Orders · Queue confirmations'], ['Code', 'just the business logic']],
          code: { title: 'function.json bindings', lang: 'JSON', text: `{\n  "bindings": [\n    { "type": "queueTrigger", "direction": "in", "name": "msg",\n      "queueName": "orders", "connection": "StorageConn" },\n    { "type": "table", "direction": "out", "name": "orderRow",\n      "tableName": "Orders", "connection": "StorageConn" },\n    { "type": "queue", "direction": "out", "name": "confirmation",\n      "queueName": "confirmations", "connection": "StorageConn" }\n  ]\n}` },
        }),
        S('Row written, confirmation queued, message completed', 'RESULT', 'When the function succeeds, the host marks the queue message complete (it is deleted) and commits output bindings. On failure, the message becomes visible again and is retried — after max dequeue count it goes to the poison queue.', {
          at: 'table', pkt: 'order 1042 → written', ok: ['fn', 'table', 'outq'], kv: [['Success', 'message completed'], ['Failure', 'retry → poison queue after N attempts'], ['Idempotency', 'design for at-least-once delivery']],
        }),
      ],
      q: Q('What happens to a queue-triggered function’s message when the function throws an exception?', ['It is deleted immediately', 'It is retried; after the maximum dequeue count it is moved to a poison queue', 'The queue is paused forever', 'It is moved to Blob Storage'], 1, 'Queue triggers retry failed messages with backoff; after maxDequeueCount (default 5) the message lands in <queue>-poison for investigation.'),
    },
    {
      title: 'Durable Functions',
      hook: 'Stateful workflows in serverless code: an orchestrator calls activities, waits for an approval or a timer, then continues — surviving restarts.',
      engine: 'flow',
      tags: ['durable functions', 'orchestration'],
      nodes: [
        N('client', 'Client / HTTP trigger', 'app', 0, 0, 'start orchestration'),
        N('orch', 'Orchestrator', 'pipeline', 1, 1, 'OrderApproval workflow'),
        N('act1', 'Activity: reserve stock', 'func', 2, 0, 'step 1'),
        N('ext', 'Wait: approval event', 'clock', 1, 2, 'human approval · up to 7 days'),
        N('act2', 'Activity: ship order', 'func', 2, 2, 'step 2'),
      ],
      edges: [E('client', 'orch'), E('orch', 'act1'), E('act1', 'ext'), E('ext', 'act2')],
      steps: [
        S('Start the orchestration', 'START', 'An HTTP trigger starts the orchestrator and returns instance management URIs (status, terminate, raise event). The orchestrator itself is deterministic code that never does I/O directly — it calls activities.', {
          at: 'orch', pkt: 'start: order 1042', ok: ['client', 'orch'], kv: [['Orchestrator', 'OrderApproval'], ['Pattern', 'function chaining + human interaction'], ['Storage', 'state persisted in a task hub (Azure Storage / MSSQL / Netherite)']],
        }),
        S('Call activities and wait for an external event', 'WAIT', 'The orchestrator awaits the reserve-stock activity, then waits for an external event “ApprovalReceived” (with a timeout via durable timer). While waiting, nothing runs and nothing is billed — the state lives in the task hub.', {
          at: 'ext', pkt: 'waiting for ApprovalReceived', ok: ['orch', 'act1', 'ext'], kv: [['Activity', 'ReserveStock → reserved'], ['External event', 'ApprovalReceived'], ['Timer', 'escalate after 48 h']],
        }),
        S('Resume and ship', 'COMPLETE', 'When the approval event arrives (from the client API, a Logic App, or an Teams action), the orchestrator wakes, calls ShipOrder, and completes. Restarts and scale-in do not lose the workflow.', {
          at: 'act2', pkt: 'approval ✓ → ship', ok: ['orch', 'ext', 'act2', 'act1'], kv: [['Patterns', 'chaining, fan-out/fan-in, async HTTP APIs, monitors, human interaction'], ['Best for', 'long-running, multi-step workflows with waits']],
          code: { title: 'Orchestrator (C# shape)', lang: 'C#', text: `[Function(nameof(OrderApproval))]\npublic static async Task OrderApproval(\n    [OrchestrationTrigger] TaskOrchestrationContext ctx)\n{\n    var order = ctx.GetInput<Order>();\n    await ctx.CallActivityAsync("ReserveStock", order);\n    var approved = await ctx.WaitForExternalEvent<bool>("ApprovalReceived");\n    if (approved) await ctx.CallActivityAsync("ShipOrder", order);\n}` },
        }),
      ],
      q: Q('Why must an orchestrator function avoid doing I/O or reading the current time directly?', ['It runs in a browser', 'Orchestrators replay from history to rebuild state; non-deterministic actions must go through activities or durable APIs (timers, currentUtcDateTime)', 'It has no network access', 'Activities are cheaper'], 1, 'Orchestrator code is replayed on each wake-up. Only deterministic code and activity calls are allowed so replay rebuilds identical state.'),
    },
    {
      title: 'Cold starts',
      hook: 'The first request after idle takes seconds. Three scenarios — pick the right fix and avoid paying for Premium when a warm-up call would do.',
      engine: 'quiz',
      tags: ['cold start', 'functions', 'performance'],
      scenarios: [
        SC('A consumption-plan HTTP API is slow on the first request after idle',
          'An internal tool calls an HTTP-triggered function a few times an hour. The first call after 20 minutes idle takes 6 seconds; later calls are 200 ms. What is the most cost-effective fix?',
          ['Move to the Premium plan or always-ready instances (or add a warm-up/keep-alive ping) and reduce deployment package size', 'Increase the function timeout', 'Switch to Durable Functions', 'Add more memory only'], 0, 'Consumption scales to zero, so the host and your runtime must cold-start. Premium/Flex Consumption with always-ready instances keep workers warm; a ping can help HTTP but does not beat a pre-warmed plan for strict latency.',
          { facts: [['Plan', 'Consumption'], ['Idle', '20 minutes'], ['First call', '6 s']], tab: 'HTTP API after idle' }),
        SC('A queue-triggered function scales from 0 to 50 after a spike',
          'A burst of 2,000 queue messages arrives. The function takes 30 seconds per message and starts on the Consumption plan with one instance. What causes the initial slow processing?',
          ['The queue is paused', 'Cold start plus scale-out ramp: new instances must boot, and the default queue batch/concurrency limits how fast it drains', 'Durable Functions are blocking it', 'TLS handshake'], 1, 'Consumption scales out gradually as new hosts start. Set batch size / concurrency in host.json, or use Premium with pre-warmed instances for bursts.',
          { facts: [['Trigger', 'Queue'], ['Burst', '2,000 messages'], ['Per message', '30 s']], tab: 'Queue burst ramp-up' }),
        SC('Java function uses a 40 MB dependency bundle',
          'A Java function cold-starts in 9 seconds even on Premium with one always-ready instance. Deployment is a 40 MB fat JAR. What should you try first?',
          ['Reduce startup work: smaller package, fewer classpath scans, trim dependencies, enable class data sharing/ready-to-run where available, or split into separate functions', 'Double the memory to 14 GB', 'Add a second region', 'Use Windows instead of Linux'], 0, 'Always-ready instances remove host cold start but your application still has its own startup cost. Shrinking the bundle and startup work is the highest-leverage fix.',
          { facts: [['Plan', 'Premium · always ready'], ['Runtime', 'Java'], ['Startup', '9 s']], tab: 'Java fat JAR slow startup' }),
      ],
    },
    {
      title: 'Azure Logic Apps',
      hook: 'A visual workflow engine with 400+ connectors: a trigger fires, conditions branch, loops iterate, and each step is visible in run history.',
      engine: 'flow',
      tags: ['logic apps', 'workflow', 'connectors'],
      nodes: [
        N('trig', 'Trigger: new email', 'entra', 0, 0, 'Office 365 Outlook connector'),
        N('cond', 'Condition', 'route', 1, 0, 'subject contains “Invoice”'),
        N('act', 'Action: create file', 'storage', 2, 0, 'OneDrive / SharePoint'),
        N('loop', 'For each attachment', 'refresh', 2, 1, 'apply to each'),
        N('notify', 'Action: post to Teams', 'app', 1, 2, 'channel: Finance'),
      ],
      edges: [E('trig', 'cond'), E('cond', 'act'), E('act', 'loop'), E('loop', 'notify')],
      steps: [
        S('A trigger fires', 'TRIGGER', 'The workflow starts when the connector event happens — new email, new blob, HTTP request, a schedule. Polling triggers check at intervals; webhook triggers are pushed. Stateful workflows keep run history for every execution.', {
          at: 'trig', pkt: 'new email · subject “Invoice 2041”', ok: ['trig'], kv: [['Trigger', 'When a new email arrives (V3)'], ['Type', 'Stateful (run history) vs Stateless (fast, no history)'], ['Connector auth', 'connection / managed identity']],
        }),
        S('Conditions and branches route the flow', 'BRANCH', 'A Condition tests the subject. True branch saves the attachment to SharePoint; the false branch does nothing. Each branch becomes a green check or grey skip in run history.', {
          at: 'cond', ok: ['trig', 'cond', 'act', 'loop'], kv: [['Condition', 'subject contains “Invoice” → true'], ['True', 'create file + loop attachments'], ['False', 'skipped']],
        }),
        S('Loops and notifications', 'ACTION', 'A For each loop processes each attachment, then a Teams action posts to the Finance channel. Failures retry per policy (default 4 retries with backoff) and can be caught with a run-after “has failed” branch.', {
          at: 'notify', pkt: 'posted to Finance ✓', ok: ['trig', 'cond', 'act', 'loop', 'notify'], kv: [['Retry policy', 'exponential backoff'], ['Error handling', 'run after → has failed'], ['Run history', 'inputs and outputs per step, resubmit from a failed run']],
          code: { title: 'Workflow definition (excerpt)', lang: 'JSON', text: `"triggers": {\n  "When_new_email": {\n    "type": "ApiConnection",\n    "inputs": { "host": { "connection": "office365" },\n      "method": "get", "path": "/Mail/OnNewEmail" }\n  }\n},\n"actions": {\n  "Condition_invoice": {\n    "type": "If", "expression": { "contains": ["@triggerOutputs()?['body/subject']", "Invoice"] }\n  }\n}` },
        }),
      ],
      q: Q('What is the difference between a Stateful and a Stateless Logic App workflow (Standard plan)?', ['Stateful is cheaper', 'Stateful keeps run history and supports long-running, resumable flows; stateless runs in memory for faster, short-lived flows without run history', 'Stateless cannot use connectors', 'There is no difference'], 1, 'Stateful workflows persist state and history; stateless workflows are fast and lightweight for short request/response jobs.'),
    },
    {
      title: 'Azure API Management',
      hook: 'One gateway in front of all your APIs: validate tokens, throttle callers, cache responses, transform payloads — without touching backend code.',
      engine: 'flow',
      tags: ['api management', 'gateway', 'policies'],
      nodes: [
        N('client', 'Partner app', 'app', 0, 0, 'subscription key + JWT'),
        N('apim', 'API Management gateway', 'apim', 1, 1, 'policies pipeline'),
        N('sub', 'Subscription + product', 'key', 1, 0, 'rate limit per product'),
        N('be1', 'Orders API', 'server', 2, 0, 'Function / App Service'),
        N('be2', 'Legacy SOAP', 'server', 2, 2, 'transformed to REST'),
      ],
      edges: [E('client', 'apim'), E('sub', 'apim'), E('apim', 'be1'), E('apim', 'be2')],
      steps: [
        S('Every caller enters through the gateway', 'GATEWAY', 'Clients call the APIM endpoint (https://apim-contoso.azure-api.net/orders). Requests are tied to a subscription (key in header or query) that belongs to a product grouping APIs with quotas and terms.', {
          at: 'apim', pkt: 'GET /orders/42 · Ocp-Apim-Subscription-Key', ok: ['client', 'apim', 'sub'], kv: [['Endpoint', 'apim-contoso.azure-api.net'], ['Subscription', 'partner-a'], ['Product', 'Partners · 100 calls/min']],
        }),
        S('Inbound policies: auth, limits, cache', 'POLICY', 'Policies run in the gateway: validate-jwt checks the token against Entra ID, rate-limit throttles per subscription, caching stores GET responses. A bad token or over-quota caller is stopped here — the backend never sees it.', {
          at: 'apim', ok: ['client', 'apim', 'sub'], kv: [['validate-jwt', 'issuer + audience + required claims'], ['rate-limit', 'by subscription · 100/min'], ['cors / headers', 'strip server headers']],
          code: { title: 'Inbound policy', lang: 'XML', text: `<policies>\n  <inbound>\n    <validate-jwt header-name="Authorization"\n      failed-validation-httpcode="401" failed-validation-error-message="Invalid token">\n      <openid-config url="https://login.microsoftonline.com/{tenant}/v2.0/.well-known/openid-configuration" />\n      <audiences><audience>api://orders</audience></audiences>\n    </validate-jwt>\n    <rate-limit calls="100" renewal-period="60" />\n    <set-backend-service base-url="https://func-orders.azurewebsites.net/api" />\n  </inbound>\n</policies>` },
        }),
        S('Backend call and response shaping', 'BACKEND', 'APIM forwards to the backend over the VNet or public endpoint, optionally rewriting the URL or converting between SOAP and REST. Outbound policies can mask fields, add headers or cache the response.', {
          at: 'be1', pkt: 'GET /api/orders/42', ok: ['apim', 'be1'], kv: [['Backend', 'Function App or App Service'], ['Transform', 'rewrite-uri, set-body, xml-to-json'], ['Resilience', 'retry + circuit breaker policy']],
        }),
        S('What the caller sees', 'RESULT', 'The partner gets a clean response plus APIM headers (remaining calls, quota). Developers get analytics, tracing to App Insights, and can publish a developer portal with docs and keys. Tiers differ by SLA, VNet support and scale units.', {
          at: 'client', pkt: '200 OK · x-ratelimit-remaining', ok: ['client', 'apim', 'be1', 'sub'], kv: [['Observed', 'requests, latency, failures per API/subscription'], ['SKUs', 'Consumption, Developer, Basic, Standard, Premium (VNet), v2 tiers'], ['Use when', 'many APIs, external partners, quotas']],
        }),
      ],
      q: Q('What is the main reason to put API Management in front of a single internal Function App?', ['It makes functions run faster', 'Centralized policy: token validation, rate limiting, caching, versioning and consistent analytics without changing the backend', 'It replaces the function runtime', 'It provides free compute'], 1, 'APIM is a policy and lifecycle layer, not compute. It shines when you need consistent auth, throttling, versioning and observability across APIs and consumers.'),
    },
    {
      title: 'Application performance troubleshooting',
      hook: 'The app is slow or returning 5xx. Three App Service incidents — find the bottleneck before you scale anything.',
      engine: 'quiz',
      tags: ['troubleshooting', 'app service', 'performance'],
      scenarios: [
        SC('Requests take 30 seconds after idle periods',
          'An App Service app on Standard S1 responds in 200 ms when busy, but the first request after ~20 minutes idle takes 30 seconds and then times out once. CPU is low. What is the likely cause?',
          ['Always On is off, so the app was unloaded and has to cold-start; also check the app’s startup and dependency warm-up', 'The plan needs more instances', 'The NSG is blocking traffic', 'The certificate expired'],
          0, 'With Always On disabled, the platform unloads idle apps. Enable Always On (keep the app warm), run a warm-up/health-check ping, and move heavy initialization out of the request path.',
          { facts: [['Plan', 'S1 Standard'], ['Idle', '~20 minutes'], ['First request', '30 s, then recovers']], tab: 'Idle then 30 s' }),
        SC('503 Service Unavailable during traffic spikes',
          'During a flash sale, about a third of requests get HTTP 503 and response times climb for everyone. App Service metrics show CPU ~95% and the instance count is flat at 2. What happened?',
          ['The application is starved of CPU and autoscale is not configured (or not keeping up), so requests queue until they time out', 'The TLS certificate needs renewal', 'The custom domain is misconfigured', 'Always On causes 503s'],
          0, '503 with saturated workers means no capacity to accept requests. Configure autoscale on CPU/queue length with a minimum that covers peak, or scale up the instance size. Also identify the slow dependency that is pinning CPU.',
          { facts: [['Instances', '2 (no autoscale)'], ['CPU', '95%'], ['Symptom', '503 + high latency']], tab: '503 at peak' }),
        SC('App works, but calls to an internal API intermittently fail with 403',
          'An App Service app calls a private internal API. After enabling VNet Integration, calls mostly work but during scale-out new instances get 403 from the API’s firewall for a few minutes. What explains this?',
          ['New instances get new outbound IPs from the integration subnet; the API allow-list still references old public outbound IPs from before VNet Integration', 'The API requires TLS 1.3', 'The App Service plan is too small', 'The deployment slot is swapped'],
          0, 'VNet Integration changes the source of outbound traffic to addresses from the delegated subnet. Update the downstream allow-lists to the subnet range (or use private endpoints), and remember outbound IPs are shared by the whole plan.',
          { facts: [['Path', 'App Service → internal API'], ['After', 'VNet Integration + scale-out'], ['Symptom', '403 from API firewall on new instances']], tab: 'Intermittent 403 to internal API' }),
      ],
    },
  ],
};
