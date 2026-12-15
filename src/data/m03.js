import { N, E, Z, S, Q, SC } from './dsl.js';

export const m03 = {
  id: 'dns',
  title: 'Azure DNS & Private Connectivity',
  tone: 'cyan',
  blurb: 'Public and private zones, DNS Private Resolver, conditional forwarding, Private Endpoints, Private Link, Service Endpoints, split-horizon DNS and troubleshooting.',
  topics: [
    {
      title: 'Azure Public and Private DNS Zones',
      hook: 'Public zones answer the internet; private zones answer only the VNets you link. Same DNS service, two very different audiences.',
      engine: 'bench',
      tags: ['dns', 'private zone'],
      nodes: [
        N('user', 'Internet client', 'user', 0, 0, 'resolver 8.8.8.8'),
        N('pub', 'Public zone', 'dns', 1, 0, 'app.contoso.com → 203.0.113.10'),
        N('app', 'Public endpoint', 'app', 2, 0, '203.0.113.10'),
        N('vm', 'VM in VNet', 'vm', 0, 2, '10.0.1.4'),
        N('priv', 'Private zone', 'dns', 1, 2, 'internal.contoso.com'),
        N('db', 'orders-db', 'sql', 2, 2, '10.0.2.5'),
      ],
      edges: [E('user', 'pub'), E('pub', 'app'), E('vm', 'priv'), E('priv', 'db')],
      steps: [
        S('A public zone faces the internet', 'CONCEPT', 'An Azure public DNS zone hosts records for a domain you own — here app.contoso.com → 203.0.113.10. Any resolver on the internet can look it up, and Azure’s name servers answer authoritatively.', {
          at: 'pub', ok: ['user', 'pub', 'app'], kv: [['Zone', 'contoso.com (public)'], ['Record', 'app → A 203.0.113.10'], ['Reachable by', 'the whole internet']],
        }),
        S('A private zone faces linked VNets only', 'CONCEPT', 'A private DNS zone (internal.contoso.com) answers only from VNets you link to it. It can hold any name — even one that also exists publicly.', {
          at: 'priv', ok: ['vm', 'priv', 'db'], kv: [['Zone', 'internal.contoso.com (private)'], ['Record', 'orders-db → A 10.0.2.5'], ['Reachable by', 'linked VNets only']],
        }),
        S('Resolution follows the link', 'DNS', 'The VM asks Azure DNS (168.63.129.16). Because the VNet is linked to the private zone, it gets 10.0.2.5 — an address no internet resolver can see. Enable auto-registration to publish VM A records automatically.', {
          at: 'db', pkt: 'orders-db.internal.contoso.com → 10.0.2.5', ok: ['vm', 'priv', 'db'], badges: { priv: 'linked: vnet-app' }, kv: [['Resolver', '168.63.129.16'], ['Link', 'vnet-app → private zone'], ['Auto-registration', 'optional']],
        }),
        S('On-premises needs a bridge', 'WATCH OUT', 'On-premises servers do not use Azure DNS by default. They need a forwarder or an Azure DNS Private Resolver inbound endpoint — covered in the next topics.', {
          at: 'priv', ok: ['priv', 'db'], kv: [['Linked VNet', 'gets answers'], ['On-prem / other VNets', 'need forwarding or peering + link']],
        }),
      ],
      q: Q('Who can resolve records in an Azure private DNS zone?', ['Anyone on the internet', 'Only VNets linked to the zone (and resolvers forwarded to it)', 'Only the subscription owner', 'Any Azure region automatically'], 1, 'Private zones answer only through virtual network links. Other networks need peering plus a link, or forwarding to a resolver.'),
    },
    {
      title: 'Azure DNS Private Resolver',
      hook: 'A managed DNS forwarder inside a subnet: one endpoint receives queries from on-premises, another forwards to on-premises.',
      engine: 'bench',
      tags: ['dns', 'private resolver'],
      nodes: [
        N('client', 'On-prem client', 'onprem', 0, 0, 'asks 192.168.1.10'),
        N('dns', 'On-prem DNS', 'dns', 0, 1, 'forwards *.contoso.com'),
        N('inb', 'Inbound endpoint', 'resolver', 1, 1, '10.0.0.4 in snet-dns-in'),
        N('zone', 'Private zone', 'dns', 2, 1, 'contoso.com · linked'),
        N('db', 'orders-db', 'sql', 2, 2, '10.0.2.5'),
        N('vnet', 'VNet', 'vnet', 1, 0, '10.0.0.0/16'),
      ],
      edges: [E('client', 'dns'), E('dns', 'inb'), E('inb', 'zone'), E('zone', 'db'), E('vnet', 'inb')],
      steps: [
        S('Inbound endpoint: a DNS door into Azure', 'CONCEPT', 'An inbound endpoint gets a private IP from a dedicated subnet (10.0.0.4). On-premises DNS servers send queries for Azure private zones to that IP — usually via a conditional forwarder.', {
          at: 'inb', ok: ['dns', 'inb'], kv: [['Inbound IP', '10.0.0.4'], ['Subnet', 'snet-dns-in · /28 or larger'], ['Delegated to', 'Microsoft.Network/dnsResolvers']],
        }),
        S('On-prem resolves an Azure private name', 'DNS', 'The on-prem DNS forwards orders-db.contoso.com to 10.0.0.4. The resolver looks in the private zone linked to the VNet and returns 10.0.2.5 to the on-prem client.', {
          at: 'zone', pkt: 'orders-db.contoso.com → 10.0.2.5', ok: ['client', 'dns', 'inb', 'zone', 'vnet'], badges: { zone: 'answer 10.0.2.5' }, kv: [['Query', 'orders-db.contoso.com'], ['Answer', '10.0.2.5'], ['Logs', 'optional diagnostics to Log Analytics']],
          code: { title: 'Inbound endpoint', lang: 'Azure CLI', text: `az dns-resolver inbound-endpoint create \\\n  -g rg-hub --dns-resolver-name dnspr-hub \\\n  -n inbound --ip-configurations \\\n  "[{private-ip-address:10.0.0.4,private-ip-allocation-method:Static,\\\n     subnet:{id:'/subscriptions/.../subnets/snet-dns-in'}}]"`, hl: [1, 4] },
        }),
        S('Outbound endpoint: Azure asks on-premises', 'OUTBOUND', 'The reverse direction uses an outbound endpoint (another subnet IP) and a forwarding ruleset. VMs can now resolve on-premises names like files.corp.local without custom DNS servers on every VNet.', {
          at: 'dns', pkt: 'files.corp.local → ?', ok: ['vnet', 'dns'], kv: [['Outbound endpoint', '10.0.0.5'], ['Ruleset', 'corp.local → 192.168.1.10'], ['Benefit', 'no VM-level custom DNS']],
        }),
      ],
      q: Q('Which DNS Private Resolver component receives queries from on-premises servers?', ['Outbound endpoint', 'Inbound endpoint', 'Forwarding ruleset', 'Private DNS zone link'], 1, 'Inbound endpoints listen on a private IP in a delegated subnet for queries coming from outside the VNet.'),
    },
    {
      title: 'Conditional DNS forwarding',
      hook: 'Send only the names your on-premises DNS cannot answer to Azure — and only the names Azure cannot answer back on-premises.',
      engine: 'bench',
      tags: ['dns', 'forwarding'],
      nodes: [
        N('vm', 'VM in Azure', 'vm', 0, 0, '10.0.1.4'),
        N('azdns', 'Azure DNS', 'dns', 0, 1, '168.63.129.16'),
        N('outb', 'Outbound endpoint', 'resolver', 1, 1, 'snet-dns-out · ruleset'),
        N('corp', 'On-prem DNS', 'dns', 2, 1, '192.168.1.10'),
        N('file', 'files.corp.local', 'server', 2, 2, '192.168.1.20'),
        N('priv', 'Private zone', 'dns', 1, 0, 'contoso.com'),
      ],
      edges: [E('vm', 'azdns'), E('azdns', 'outb'), E('outb', 'corp'), E('corp', 'file'), E('azdns', 'priv')],
      steps: [
        S('Azure answers what it owns first', 'DNS', 'Every VM uses 168.63.129.16. Queries for private zones linked to the VNet (contoso.com) are answered locally. Queries for corp.local have no zone in Azure.', {
          at: 'azdns', pkt: 'files.corp.local → ?', ok: ['vm', 'azdns'], kv: [['contoso.com', 'private zone · answered'], ['corp.local', 'not found → forward']],
        }),
        S('A ruleset matches by domain suffix', 'FORWARD', 'A forwarding ruleset attached to the outbound endpoint says: corp.local → 192.168.1.10:53. Only matching names leave Azure; everything else is resolved normally or returns NXDOMAIN.', {
          at: 'outb', pkt: 'files.corp.local → 192.168.1.10', ok: ['azdns', 'outb', 'corp'], kv: [['Rule', 'corp.local → 192.168.1.10:53'], ['Only matching suffixes', 'yes']],
          code: { title: 'Forwarding rule', lang: 'Azure CLI', text: `az dns-resolver forwarding-rule create \\\n  -g rg-hub --ruleset-name rs-onprem -n corp-local \\\n  --domain-name corp.local. \\\n  --target-dns-servers "[{ip-address:192.168.1.10,port:53}]"`, hl: [1, 3, 4] },
        }),
        S('On-prem DNS answers', 'RESULT', 'The on-prem DNS server resolves files.corp.local → 192.168.1.20 and the answer flows back through the outbound endpoint and Azure DNS to the VM. No query ever went to the public internet.', {
          at: 'file', pkt: 'files.corp.local → 192.168.1.20', ok: ['vm', 'azdns', 'outb', 'corp', 'file'], kv: [['Answer', '192.168.1.20'], ['Path', 'private, hub-to-on-prem']],
        }),
        S('Avoid the forwarding loops', 'WATCH OUT', 'Do not point a rule for corp.local back at the same server, and keep on-prem servers forwarding Azure zones to the inbound endpoint. A loop shows up as timeouts or SERVFAIL.', {
          at: 'outb', ok: ['outb', 'corp'], warn: ['outb'], kv: [['Loop symptom', 'SERVFAIL, 5-second timeouts'], ['Rule of thumb', 'each zone forwarded exactly one hop']],
        }),
      ],
      q: Q('What decides which queries an Azure DNS Private Resolver outbound endpoint forwards to on-premises?', ['The VNet link', 'The forwarding ruleset attached to the endpoint', 'The public zone', 'The VM’s hosts file'], 1, 'Forwarding rulesets contain rules keyed by domain suffix, each with target DNS servers.'),
    },
    {
      title: 'Private Endpoints',
      hook: 'A private endpoint gives a PaaS service a private IP inside your VNet. The service keeps its identity; the traffic stops using the public internet.',
      engine: 'bench',
      tags: ['private endpoint', 'paas'],
      nodes: [
        N('vm', 'app-vm', 'vm', 0, 1, '10.0.1.4'),
        N('pe', 'Private endpoint', 'pe', 1, 1, 'NIC 10.0.1.5'),
        N('st', 'Storage account', 'storage', 2, 1, 'stappprod · blob'),
        N('pub', 'Public endpoint', 'internet', 2, 0, 'stappprod.blob.core.windows.net'),
        N('dns', 'privatelink zone', 'dns', 1, 2, 'privatelink.blob.core.windows.net'),
      ],
      edges: [E('vm', 'pe'), E('pe', 'st'), E('vm', 'dns'), E('dns', 'pe')],
      steps: [
        S('Approved connection, private IP', 'CONCEPT', 'You create a private endpoint for the storage account’s <b>blob</b> sub-resource. Azure places a NIC with private IP 10.0.1.5 in your subnet and approves the connection to the storage account.', {
          at: 'pe', ok: ['vm', 'pe', 'st'], kv: [['Resource', 'stappprod · blob'], ['Private IP', '10.0.1.5'], ['Approval', 'auto-approved (same tenant)']],
          code: { title: 'Private endpoint', lang: 'Azure CLI', text: `az network private-endpoint create -g rg-app -n pe-stapp \\\n  --vnet-name vnet-app --subnet snet-app \\\n  --private-connection-resource-id $STORAGE_ID \\\n  --group-id blob \\\n  --connection-name conn-stapp`, hl: [1, 4] },
        }),
        S('DNS decides whether it is used', 'DNS', 'Clients still ask for stappprod.blob.core.windows.net. A CNAME sends them to stappprod.privatelink.blob.core.windows.net, which the linked private DNS zone resolves to 10.0.1.5. Wrong or missing DNS means clients resolve the public IP and bypass the endpoint.', {
          at: 'dns', pkt: 'stappprod.blob... → 10.0.1.5', ok: ['vm', 'dns', 'pe'], badges: { dns: 'CNAME → A 10.0.1.5' }, kv: [['Public name', 'stappprod.blob.core.windows.net'], ['Private answer', '10.0.1.5'], ['Zone', 'privatelink.blob.core.windows.net']],
        }),
        S('Traffic stays inside the VNet', 'RESULT', 'With the public network access disabled on the storage account, the only way in is the endpoint. Packets from the VM to 10.0.1.5 go over the VNet fabric, never the internet.', {
          at: 'st', pkt: '10.0.1.4 → 10.0.1.5:443', ok: ['vm', 'pe', 'dns', 'st'], off: ['pub'], kv: [['Public access', 'Disabled'], ['Path', 'private IP inside the VNet'], ['NSG', 'can now govern the endpoint subnet']],
        }),
      ],
      q: Q('The private endpoint exists and is approved, but clients still connect over the public IP. What is almost always the cause?', ['The endpoint subnet is too small', 'DNS — the public name does not resolve to the private endpoint IP', 'The storage account is in the wrong region', 'Peering is missing'], 1, 'Private endpoints depend on DNS: the service’s public name must resolve through the privatelink zone to the endpoint’s private IP.'),
    },
    {
      title: 'Private Link Service',
      hook: 'Private endpoints consume services. Private Link Service lets you publish your own service behind a Standard Load Balancer for customers to consume privately.',
      engine: 'bench',
      tags: ['private link', 'pls'],
      nodes: [
        N('cust', 'Customer VNet', 'vnet', 0, 0, '10.5.0.0/16'),
        N('cpe', 'Their private endpoint', 'pe', 0, 1, '10.5.1.5'),
        N('pls', 'Your Private Link Service', 'privatelink', 1, 1, 'NAT to backend pool'),
        N('lb', 'Standard Load Balancer', 'lb', 2, 1, 'backend pool'),
        N('app', 'your-service-vm', 'vm', 2, 2, '10.0.1.4'),
      ],
      edges: [E('cust', 'cpe'), E('cpe', 'pls'), E('pls', 'lb'), E('lb', 'app')],
      zones: [Z('YOUR VNET · 10.0.0.0/16', 1, 1, 2, 2, 'cyan'), Z('CUSTOMER', 0, 0, 0, 1, 'slate')],
      steps: [
        S('Your service sits behind a Standard LB', 'CONCEPT', 'You run the service in your own VNet behind a Standard Load Balancer. A Private Link Service is associated with the LB frontend and the NAT IPs that customer traffic will appear from.', {
          at: 'pls', ok: ['lb', 'app', 'pls'], kv: [['Frontend', 'Standard LB in your subnet'], ['NAT IP', 'source IP seen by backends'], ['Visibility', 'subscription IDs or public alias']],
        }),
        S('The customer creates a private endpoint to your alias', 'CONNECT', 'In their own VNet (10.5.0.0/16), the customer creates a private endpoint pointing at your Private Link Service alias. You approve the connection request — no VNet peering, no overlapping-address worry.', {
          at: 'cpe', pkt: '10.5.1.5 → your alias', ok: ['cust', 'cpe', 'pls'], badges: { cpe: 'connection approved ✓' }, kv: [['Customer IP', '10.5.1.5'], ['Peering required', 'none'], ['Approval', 'you approve the request']],
        }),
        S('Traffic arrives NATed from your NAT IP', 'INSPECT', 'Packets from the customer arrive at your backend with a source address from your configured NAT IPs — not the customer’s 10.5.x address. Your backends never need to know the customer’s address plan.', {
          at: 'app', pkt: '192.168.100.5 → 10.0.1.4', ok: ['cust', 'cpe', 'pls', 'lb', 'app'], callout: { at: 'app', text: 'source is your NAT IP', tone: 'info' }, kv: [['Source seen', 'your NAT IP'], ['Transport', 'Azure backbone'], ['Customer side', 'stays in their VNet']],
          code: { title: 'Publish a Private Link Service', lang: 'Azure CLI', text: `az network private-link-service create -g rg-app \\\n  -n pls-orders --vnet-name vnet-app --subnet snet-app \\\n  --lb-name lb-orders --lb-frontend-ip-configurations-name fe \\\n  --nat-ip-addresses 10.0.1.20 \\\n  --visibility $CUSTOMER_SUBSCRIPTION_ID`, hl: [1, 5] },
        }),
      ],
      q: Q('What does the customer need in order to consume your Private Link Service?', ['VNet peering to your VNet', 'A private endpoint in their VNet pointing at your Private Link Service alias, approved by you', 'Your backend subnet address space', 'A VPN gateway'], 1, 'Private Link Service is consumed through a private endpoint in the customer’s own VNet; peering is not needed and address spaces may overlap.'),
    },
    {
      title: 'Service Endpoints',
      hook: 'Service endpoints keep traffic to Azure PaaS on the Microsoft backbone — but the service keeps its public IP and the endpoint has no private address of its own.',
      engine: 'bench',
      tags: ['service endpoint', 'storage'],
      nodes: [
        N('vm', 'app-vm', 'vm', 0, 1, '10.0.1.4'),
        N('sub', 'snet-app', 'subnet', 1, 1, 'Microsoft.Storage endpoint'),
        N('st', 'Storage account', 'storage', 2, 1, 'stappprod · public IP kept'),
        N('inet', 'Public internet', 'internet', 1, 0, 'routes exist, not used for Azure→Azure'),
      ],
      edges: [E('vm', 'sub'), E('sub', 'st'), E('vm', 'inet')],
      steps: [
        S('One property on the subnet', 'CONCEPT', 'You enable the <b>Microsoft.Storage</b> service endpoint on the subnet. Azure adds routes that send storage-bound traffic directly to storage over the Microsoft backbone instead of the internet.', {
          at: 'sub', ok: ['vm', 'sub'], kv: [['Subnet', 'snet-app'], ['Service', 'Microsoft.Storage'], ['Cost', 'free']],
          code: { title: 'Service endpoint on a subnet', lang: 'Azure CLI', text: `az network vnet subnet update -g rg-app \\\n  --vnet-name vnet-app -n snet-app \\\n  --service-endpoints Microsoft.Storage`, hl: [3] },
        }),
        S('Storage learns the source subnet', 'ALLOW', 'On the storage firewall you allow the VNet/subnet. Storage sees the private subnet as the source, which is how “Selected networks” rules recognize traffic from your VNet.', {
          at: 'st', pkt: '10.0.1.4 → stappprod', ok: ['vm', 'sub', 'st'], kv: [['Storage firewall', 'allow vnet-app/snet-app'], ['Source identity', 'subnet, not a private IP'], ['Address family', 'still public endpoint']],
        }),
        S('Public name, public IP, private path', 'WATCH OUT', 'stappprod.blob.core.windows.net still resolves to a public IP. The route is what changes. That is fine for Azure-to-Azure, but on-premises clients cannot use service endpoints — they need a private endpoint.', {
          at: 'inet', pkt: 'on-prem → public IP', off: ['vm', 'sub'], bad: ['inet'], callout: { at: 'inet', text: 'service endpoints are VNet-only', tone: 'warn' }, kv: [['Who benefits', 'workloads inside the VNet'], ['Not covered', 'on-premises, other VNets'], ['Alternative', 'private endpoint']],
        }),
      ],
      q: Q('Which statement is true about a Service Endpoint?', ['It assigns a private IP to the storage account', 'Traffic uses the Microsoft backbone, but the service keeps its public IP and only VNet workloads benefit', 'It works for on-premises clients as well', 'It replaces the storage firewall'], 1, 'Service endpoints optimize the route from a subnet to a PaaS public endpoint; they do not create a private IP and do not cover on-premises clients.'),
    },
    {
      title: 'Hybrid DNS resolution',
      hook: 'Follow one query end-to-end: on-prem client → on-prem DNS → conditional forwarder → inbound endpoint → private zone → private endpoint IP.',
      engine: 'bench',
      tags: ['hybrid dns', 'private endpoint'],
      nodes: [
        N('client', 'On-prem app server', 'onprem', 0, 0, '192.168.1.20'),
        N('dns', 'On-prem DNS', 'dns', 0, 1, 'conditional forwarder'),
        N('inb', 'Inbound endpoint', 'resolver', 1, 1, '10.0.0.4'),
        N('zone', 'privatelink zone', 'dns', 2, 1, 'blob.core.windows.net'),
        N('pe', 'Private endpoint', 'pe', 2, 2, '10.0.1.5'),
        N('st', 'Storage account', 'storage', 1, 2, 'stappprod'),
      ],
      edges: [E('client', 'dns'), E('dns', 'inb'), E('inb', 'zone'), E('zone', 'pe'), E('pe', 'st')],
      steps: [
        S('The on-premises app asks its DNS', 'DNS', 'The app server wants stappprod.blob.core.windows.net. Its DNS server has a conditional forwarder for that zone (or for privatelink.blob.core.windows.net) pointing at 10.0.0.4 — the resolver’s inbound endpoint.', {
          at: 'dns', pkt: 'stappprod.blob.core.windows.net → ?', ok: ['client', 'dns'], kv: [['Forwarder', '*.blob.core.windows.net → 10.0.0.4'], ['Reachability', 'VPN / ExpressRoute to the hub']],
        }),
        S('The resolver checks the linked private zone', 'DNS', 'The inbound endpoint forwards internally to Azure DNS. The VNet hosting the resolver is linked to the privatelink zone, so Azure answers with the endpoint record.', {
          at: 'zone', pkt: 'stappprod.blob.core.windows.net → 10.0.1.5', ok: ['client', 'dns', 'inb', 'zone'], badges: { zone: 'A 10.0.1.5 via CNAME' }, kv: [['CNAME', 'stappprod.privatelink.blob...'], ['A record', '10.0.1.5']],
        }),
        S('The packet takes the private path', 'RESULT', 'The on-prem server now connects to 10.0.1.5 over its hybrid link, reaching the private endpoint directly. The public IP of the storage account is never used.', {
          at: 'pe', pkt: '192.168.1.20 → 10.0.1.5:443', ok: ['client', 'dns', 'inb', 'zone', 'pe', 'st'], kv: [['Path', 'on-prem → hybrid link → private endpoint'], ['DNS answer', '10.0.1.5']],
        }),
        S('Every hop must be linked', 'WATCH OUT', 'If the resolver’s VNet is not linked to the privatelink zone, the answer is NXDOMAIN or a public IP. If the on-prem forwarder targets *.blob.core.windows.net, include the public wildcard carefully — only the specific zones you own should go to Azure.', {
          at: 'zone', ok: ['zone', 'inb'], warn: ['zone'], kv: [['Check 1', 'zone linked to resolver VNet'], ['Check 2', 'forwarder points at 10.0.0.4'], ['Check 3', 'NSG/UDR allows UDP/TCP 53 to the resolver']],
        }),
      ],
      q: Q('On-premises clients must resolve an Azure Private Endpoint’s FQDN. Which chain works?', ['On-prem DNS → conditional forwarder → inbound endpoint → linked privatelink private zone', 'On-prem hosts file → public IP', 'Public DNS zone → private endpoint IP', 'Private endpoint → on-prem DNS'], 0, 'On-prem resolvers forward the privatelink zone (or the service zone) to the inbound endpoint, which answers from the linked private zone.'),
    },
    {
      title: 'Split-horizon DNS',
      hook: 'One name, two answers: the public internet reaches a public IP, while VNets and on-premises resolve the same name to a private address.',
      engine: 'bench',
      tags: ['split-horizon', 'private zone'],
      nodes: [
        N('user', 'Internet user', 'user', 0, 0, 'public resolver'),
        N('pub', 'Public zone', 'dns', 1, 0, 'api.contoso.com → 203.0.113.10'),
        N('afd', 'Public endpoint', 'frontdoor', 2, 0, '203.0.113.10'),
        N('vm', 'Internal client', 'vm', 0, 2, '10.0.1.4'),
        N('priv', 'Private zone', 'dns', 1, 2, 'api.contoso.com → 10.0.1.50'),
        N('ilb', 'Internal IP', 'appgw', 2, 2, '10.0.1.50'),
      ],
      edges: [E('user', 'pub'), E('pub', 'afd'), E('vm', 'priv'), E('priv', 'ilb')],
      steps: [
        S('Public users get the public address', 'DNS', 'The public zone for contoso.com answers api.contoso.com with 203.0.113.10 — a Front Door or public IP that fronts the application for the internet.', {
          at: 'pub', pkt: 'api.contoso.com → 203.0.113.10', ok: ['user', 'pub', 'afd'], kv: [['Zone', 'contoso.com (public)'], ['Record', 'api → 203.0.113.10']],
        }),
        S('Internal clients get the private address', 'DNS', 'The same name — api.contoso.com — exists in a private zone linked to the workload VNet, pointing at 10.0.1.50. Azure DNS answers linked VNets from the private zone, so internal traffic never hairpins through the public edge.', {
          at: 'priv', pkt: 'api.contoso.com → 10.0.1.50', ok: ['vm', 'priv', 'ilb'], kv: [['Zone', 'contoso.com (private)'], ['Record', 'api → 10.0.1.50'], ['Answer depends on', 'who is asking']],
        }),
        S('Same name, two answers', 'RESULT', 'Internet clients take the public path; internal clients take the private one. Both use one certificate name, one URL, and no application changes.', {
          at: 'ilb', pkt: '10.0.1.4 → 10.0.1.50', ok: ['user', 'pub', 'afd', 'vm', 'priv', 'ilb'], kv: [['TLS name', 'api.contoso.com (same cert)'], ['Benefit', 'no split URLs, no hairpin']],
        }),
        S('Keep the two zones in step', 'WATCH OUT', 'Private zones win inside linked VNets, so a stale private record silently overrides public changes. Automate both zones from the same pipeline, and remember on-premises resolvers need the private zone through the inbound endpoint too.', {
          at: 'priv', ok: ['priv'], warn: ['priv'], kv: [['Drift risk', 'private record shadows public'], ['Cure', 'manage both zones as code']],
        }),
      ],
      q: Q('Inside a VNet linked to both a public and a private zone for contoso.com, which answer does a VM receive for api.contoso.com?', ['The public zone’s answer', 'The private zone’s answer', 'Both, alternating', 'NXDOMAIN'], 1, 'For linked VNets, Azure DNS resolves from the private zone when the name exists there.'),
    },
    {
      title: 'Private Endpoint DNS troubleshooting',
      hook: 'The endpoint is approved, the firewall is open, and it still fails. Three real incidents — find the DNS break.',
      engine: 'quiz',
      tags: ['troubleshooting', 'private endpoint', 'dns'],
      scenarios: [
        SC('Resolves to the public IP',
          'A VM in vnet-app cannot reach a storage account through its approved private endpoint. From the VM, nslookup stappprod.blob.core.windows.net returns 20.60.x.x (public). The privatelink zone exists in another subscription. What is the most likely cause?',
          ['The private endpoint is not approved', 'The privatelink private DNS zone is not linked to vnet-app', 'The storage account is in a different region', 'The VM needs a public IP'],
          1, 'If the name resolves to the public address, DNS never reached the privatelink zone. Link privatelink.blob.core.windows.net to vnet-app (or forward DNS to a resolver whose VNet is linked). For A-record zones created manually, also confirm the A record for the specific service.',
          { facts: [['Endpoint state', 'Approved'], ['nslookup answer', '20.60.x.x (public)'], ['Zone location', 'another subscription']], tab: 'Resolves public IP' }),
        SC('Right IP, connection refused',
          'nslookup now returns 10.0.1.5 as expected. But the application still gets connection timeouts to stappprod.blob.core.windows.net. An NSG on snet-app denies outbound 443 to 10.0.1.0/24. What is the issue?',
          ['DNS is still wrong', 'The NSG on the client or endpoint subnet blocks TCP 443 to the private IP', 'Private endpoints do not support HTTPS', 'The storage firewall must allow the internet'],
          1, 'Once DNS resolves to the private IP, traffic is governed by NSGs and UDRs on the VNet path. Check the effective NSG rules on the client subnet and the endpoint subnet for TCP 443 to 10.0.1.5.',
          { facts: [['nslookup', '10.0.1.5 ✓'], ['Symptom', 'TCP 443 timeout'], ['NSG', 'deny outbound to 10.0.1.0/24']], tab: 'Right IP, timeout' }),
        SC('Works from the hub, fails from the spoke',
          'The storage private endpoint resolves and works from a VM in the hub VNet. A VM in a peered spoke VNet still gets the public IP from nslookup. Why?',
          ['Peering does not carry DNS answers; the spoke is not linked to the privatelink zone', 'The spoke needs its own private endpoint', 'The hub gateway blocks DNS', 'The storage firewall is regional'],
          0, 'Private DNS zones answer for the VNets linked to them (enable “auto-registration” or link each spoke). Peering shares routes, not zone links — link the spoke VNet to the privatelink zone, or use forwarding via a resolver.',
          { facts: [['Hub VM', 'resolves 10.0.1.5 ✓'], ['Spoke VM', 'resolves public IP'], ['Topology', 'hub ↔ spoke peering']], tab: 'Hub vs spoke' }),
      ],
    },
  ],
};
