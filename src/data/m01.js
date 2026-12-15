import { N, E, Z, S, R, RQ, Q, F, RG, parseCidr, cidrViz, blocks, bars, note, intToIp } from './dsl.js';

export const m01 = {
  id: 'networking',
  title: 'Advanced Azure Networking',
  tone: 'blue',
  blurb: 'VNets, subnets, CIDR planning, peering, UDRs, NSGs, NAT, accelerated networking, hub-and-spoke and Virtual WAN.',
  topics: [
    {
      title: 'Virtual Networks (VNets) and subnetting',
      hook: 'A VNet is your own isolated address space in Azure. Subnets carve it into segments you can secure, delegate and route separately.',
      engine: 'bench',
      tags: ['vnet', 'subnet'],
      nodes: [
        N('inet', 'Internet', 'internet', 0, 0, 'public network'),
        N('vnet', 'VNet', 'vnet', 1, 1, '10.0.0.0/16'),
        N('web', 'web', 'subnet', 0, 2, '10.0.1.0/24'),
        N('app', 'app', 'subnet', 1, 2, '10.0.2.0/24'),
        N('data', 'data', 'subnet', 2, 2, '10.0.3.0/24'),
        N('vm', 'web-vm', 'vm', 0, 3, '10.0.1.4'),
        N('db', 'orders-db', 'sql', 2, 3, '10.0.3.5'),
      ],
      edges: [E('inet', 'vnet'), E('vnet', 'web'), E('vnet', 'app'), E('vnet', 'data'), E('web', 'vm'), E('data', 'db')],
      zones: [Z('YOUR VNET · 10.0.0.0/16', 0, 1, 2, 3, 'blue')],
      steps: [
        S('One private network', 'CONCEPT', 'A VNet is your own isolated address space in a single region and subscription. Nothing reaches a resource inside it unless a path is allowed — existing on the network is not the same as being reachable.', {
          at: 'vnet', ok: ['vnet'], kv: [['Address space', '10.0.0.0/16'], ['Scope', 'region + subscription'], ['Default reachability', 'none from outside']],
        }),
        S('Subnets segment the space', 'CONCEPT', 'Subnets carve the VNet into smaller ranges, each with its own NSG, route table and delegation. Azure reserves five addresses in every subnet: the first four and the last.', {
          at: 'web', ok: ['vnet', 'web', 'app', 'data'], kv: [['web', '10.0.1.0/24 · 251 usable'], ['app', '10.0.2.0/24 · 251 usable'], ['data', '10.0.3.0/24 · 251 usable']],
        }),
        S('Inside a VNet, subnets talk', 'ROUTE', 'By default every subnet can reach every other subnet through system routes. The web VM reaches the database directly — security groups are how you say no.', {
          pkt: '10.0.1.4 → 10.0.3.5', at: 'data', ok: ['vnet', 'web', 'app', 'data', 'vm', 'db'], kv: [['Source', '10.0.1.4'], ['Destination', '10.0.3.5'], ['Route', 'system · VNet-local']],
        }),
        S('Internet access is opt-in', 'DENY', 'A VM has no public address by default, and even with one an NSG can drop the flow at the subnet edge. Here an inbound rule denies RDP from the internet, so the packet dies at web.', {
          pkt: '203.0.113.9 → :3389', pktTone: 'bad', at: 'web', bad: ['web'], ok: ['inet'], off: ['app', 'data', 'vm', 'db'],
          badges: { web: 'deny 3389' }, callout: { at: 'web', text: 'dropped at the subnet edge', tone: 'bad' },
          kv: [['Source', '203.0.113.9'], ['Port', '3389'], ['NSG', 'Deny-rdp-internet']],
        }),
        S('Reserve space before you build', 'BEST PRACTICE', 'Plan address space the way you plan a city: /24 subnets, dedicated GatewaySubnet for VPN or ExpressRoute, AzureFirewallSubnet for the firewall, and room left over for future spokes.', {
          at: 'vnet', ok: ['vnet', 'web', 'app', 'data'], callout: { at: 'vnet', text: 'leave gaps for growth', tone: 'info' },
          kv: [['GatewaySubnet', '10.0.255.0/27'], ['AzureFirewallSubnet', '10.0.254.0/26'], ['Next spoke', '10.1.0.0/16']],
        }),
      ],
      q: Q('How many usable IP addresses does a /24 subnet have in Azure?', ['256', '254', '251', '250'], 2, 'A /24 has 256 addresses. Azure reserves the first four and the last in every subnet, leaving 251.'),
    },
    {
      title: 'CIDR and IP address planning',
      hook: 'Every extra bit in the prefix halves the block. Move the sliders and watch the subnet plan redraw — no overlap allowed in a real address plan.',
      engine: 'calc',
      tags: ['cidr', 'subnet'],
      controls: [
        F('cidr', 'Address block', ['10.0.0.0/16', '10.0.0.0/20', '10.0.0.0/22', '192.168.10.0/24', '172.16.8.0/26']),
        RG('split', 'Extra prefix bits (subnetting)', 1, 8, 1, 1),
      ],
      mission: {
        text: 'Split the chosen block into at least 4 subnets, each keeping 250 or more Azure-usable addresses (a /24 or larger).',
        check: (v) => {
          const c = parseCidr(v.cidr);
          const p = c.prefix + v.split;
          return !c.error && 2 ** v.split >= 4 && p <= 24 && 2 ** (32 - p) - 5 >= 250;
        },
      },
      compute(v) {
        const c = parseCidr(v.cidr);
        if (c.error) return { stats: [{ label: 'Input', value: '—', sub: c.error }], vizHtml: '' };
        const prefix = Math.min(30, c.prefix + v.split);
        const count = 2 ** Math.min(v.split, 30 - c.prefix);
        const sub = parseCidr(`${c.network}/${prefix}`);
        const plan = Array.from({ length: Math.min(count, 8) }, (_, i) => [`${intToIp(sub.netInt + i * sub.size)}/${prefix}`, `${sub.azureHosts.toLocaleString()} usable`, i === 0 ? 'info' : '']);
        return {
          stats: [
            { label: 'Addresses in block', value: c.size.toLocaleString(), sub: `/${c.prefix} · mask ${c.mask}` },
            { label: 'Subnets', value: count.toLocaleString(), sub: `/${prefix} each`, tone: count >= 4 ? 'ok' : '' },
            { label: 'Useable per subnet', value: sub.azureHosts.toLocaleString(), sub: 'Azure reserves 5', tone: sub.azureHosts >= 250 ? 'ok' : 'warn' },
            { label: 'Useable in total', value: (count * sub.azureHosts).toLocaleString(), sub: `${count} × ${sub.azureHosts.toLocaleString()}` },
          ],
          vizHtml: cidrViz(c.netInt, prefix, `Network <b>${sub.network}</b> · broadcast ${sub.broadcast} · ${32 - prefix} host bits = ${sub.size.toLocaleString()} addresses`) + blocks(`SUBNET PLAN · first ${Math.min(count, 8)} of ${count}`, plan),
          inspNote: 'Every extra prefix bit splits each block in two. Two subnets can never share an address — overlap breaks routing.',
        };
      },
      explain: 'CIDR notation — <code>10.0.4.0/22</code> — says how many leading bits of the address identify the network. The remaining bits are hosts. A <b>/16</b> has 16 host bits: 65,536 addresses. Add two bits to the prefix and you get four <b>/18</b> subnets of 16,384 addresses. Azure keeps five addresses per subnet for itself, so a /24 gives you 251, not 254. Good plans pick a block per region and per workload class, leave gaps for hub services, and never overlap with on-premises ranges you might later connect.',
      code: { title: 'Subnet in Bicep', lang: 'Bicep', text: `resource vnet 'Microsoft.Network/virtualNetworks@2023-11-01' = {\n  name: 'vnet-app'\n  location: resourceGroup().location\n  properties: {\n    addressSpace: { addressPrefixes: [ '10.0.0.0/16' ] }\n    subnets: [\n      { name: 'web', properties: { addressPrefix: '10.0.1.0/24' } }\n    ]\n  }\n}` },
      q: Q('How many /24 subnets fit inside a /20?', ['4', '8', '16', '32'], 2, 'A /20 has four more host bits than a /24, so it splits into 2⁴ = 16 subnets of /24.'),
    },
    {
      title: 'VNet Peering and gateway transit',
      hook: 'Peering joins two VNets over Microsoft’s backbone as if they were one network. Gateway transit lets a spoke borrow the hub’s gateway to reach on-premises.',
      engine: 'bench',
      caseLabel: 'Peering + gateway transit',
      tags: ['peering', 'gateway transit'],
      nodes: [
        N('onprem', 'On-premises', 'onprem', 0, 0, '192.168.0.0/16'),
        N('gw', 'VPN Gateway', 'gateway', 0, 1, 'in GatewaySubnet'),
        N('hub', 'Hub VNet', 'vnet', 1, 1, '10.0.0.0/16'),
        N('spoke', 'Spoke VNet', 'vnet', 2, 1, '10.1.0.0/16'),
        N('vm', 'app-vm', 'vm', 2, 2, '10.1.1.4'),
      ],
      edges: [E('onprem', 'gw'), E('gw', 'hub'), E('hub', 'spoke'), E('spoke', 'vm')],
      zones: [Z('SPOKE', 2, 1, 2, 2, 'teal')],
      steps: [
        S('Peering is one link, created on both sides', 'CONCEPT', 'A peering connects two VNets over the Azure backbone with no gateway and no public internet. Both VNets must run the peering configuration — a one-sided peering stays in Initiated state.', {
          at: 'hub', ok: ['hub', 'spoke'], kv: [['Hub', '10.0.0.0/16'], ['Spoke', '10.1.0.0/16'], ['State', 'Connected (both directions)']],
        }),
        S('Traffic crosses the peer link', 'ROUTE', 'The app VM (10.1.1.4) reaches a service in the hub (10.0.2.5) through a system route that peers create automatically. No overlap in address space is allowed.', {
          at: 'spoke', pkt: '10.1.1.4 → 10.0.2.5', ok: ['spoke', 'hub', 'vm'], kv: [['Source', '10.1.1.4'], ['Destination', '10.0.2.5'], ['Route', 'system · VNet peering']],
        }),
        S('Borrow the hub gateway', 'TRANSIT', 'With <b>Allow gateway transit</b> on the hub peering and <b>Use remote gateways</b> on the spoke, the spoke sends on-premises traffic through the hub’s VPN or ExpressRoute gateway. One gateway serves many spokes.', {
          at: 'gw', pkt: '10.1.1.4 → 192.168.1.10', ok: ['vm', 'spoke', 'hub', 'gw', 'onprem'], badges: { gw: 'transit ✓', spoke: 'useRemoteGateways' },
          callout: { at: 'gw', text: 'one gateway, many spokes', tone: 'ok' },
          kv: [['Hub peering', 'allowGatewayTransit = true'], ['Spoke peering', 'useRemoteGateways = true'], ['Path', 'spoke → hub GW → on-prem']],
          code: { title: 'Peering with transit', lang: 'Azure CLI', text: `az network vnet peering create -g rg-hub -n hub-to-spoke \\\n  --vnet-name vnet-hub --remote-vnet vnet-spoke \\\n  --allow-gateway-transit --allow-vnet-access\n\naz network vnet peering create -g rg-spoke -n spoke-to-hub \\\n  --vnet-name vnet-spoke --remote-vnet vnet-hub \\\n  --use-remote-gateways --allow-vnet-access`, hl: [3, 7] },
        }),
        S('Peering is not transitive', 'WATCH OUT', 'A second spoke (10.2.0.0/16) can reach the hub, but spoke-to-spoke traffic has no automatic route. To connect spokes, route through a firewall or NVA in the hub.', {
          at: 'spoke', pkt: '10.1.1.4 → 10.2.1.4', pktTone: 'bad', ok: ['spoke', 'hub'], bad: ['vm'], off: ['onprem', 'gw'],
          callout: { at: 'hub', text: 'no spoke-to-spoke route', tone: 'warn' },
          kv: [['Spoke A', '10.1.0.0/16'], ['Spoke B', '10.2.0.0/16'], ['Peering', 'hub↔A, hub↔B (not A↔B)']],
        }),
      ],
      cases: [
        {
          label: 'No gateway transit',
          hook: 'Same two VNets, but the spoke is not allowed to use the hub gateway. Peering still works — on-premises does not.',
          steps: [
            S('Peering still connects the VNets', 'CONCEPT', 'The VNet peer link is healthy: hub and spoke can reach each other directly.', { at: 'hub', ok: ['hub', 'spoke'], kv: [['Peering state', 'Connected']] }),
            S('On-premises traffic hits a wall', 'DENY', 'The spoke sends 192.168.1.10 to its own gateway — and there is none. Without <b>useRemoteGateways</b> on the spoke and <b>allowGatewayTransit</b> on the hub, the packet is dropped.', {
              at: 'spoke', pkt: '10.1.1.4 → 192.168.1.10', pktTone: 'bad', ok: ['spoke', 'vm'], bad: ['spoke'], off: ['onprem', 'gw', 'hub'],
              callout: { at: 'spoke', text: 'no route to 192.168.0.0/16', tone: 'bad' },
              kv: [['Hub peering', 'allowGatewayTransit = false'], ['Spoke peering', 'useRemoteGateways = false'], ['Result', 'no route to on-prem']],
            }),
            S('The fix is two checkboxes', 'FIX', 'Turn on allowGatewayTransit on the hub side and useRemoteGateways on the spoke side. Traffic then flows spoke → hub gateway → on-premises.', {
              at: 'gw', pkt: '10.1.1.4 → 192.168.1.10', ok: ['vm', 'spoke', 'hub', 'gw', 'onprem'], kv: [['Change', 'both flags = true'], ['Result', 'transit works']],
            }),
          ],
        },
      ],
      q: Q('Spoke A is peered to the hub, and Spoke B is peered to the hub. Can A reach B over peering alone?', ['Yes, peering routes transitively', 'No, peering is not transitive', 'Only if both use remote gateways', 'Only with Global peering'], 1, 'VNet peering is non-transitive. Spoke-to-spoke needs a firewall or NVA in the hub plus UDRs.'),
    },
    {
      title: 'User-Defined Routes (UDR)',
      hook: 'System routes get traffic moving. A route table overrides them, letting you steer subnets through a firewall, an NVA or a black hole.',
      engine: 'bench',
      caseLabel: 'Force traffic through a firewall',
      tags: ['udr', 'route table', 'next hop'],
      nodes: [
        N('vm', 'web-vm', 'vm', 0, 1, '10.0.1.4'),
        N('rt', 'Route table', 'route', 0, 2, 'rt-spoke · attached to web'),
        N('fw', 'Azure Firewall', 'firewall', 1, 1, '10.0.0.4'),
        N('inet', 'Internet', 'internet', 1, 0, '0.0.0.0/0'),
        N('sb', 'Spoke B', 'vnet', 2, 1, '10.2.0.0/16'),
        N('sql', 'orders-db', 'sql', 2, 2, '10.2.0.5'),
      ],
      edges: [E('vm', 'fw'), E('fw', 'sb'), E('sb', 'sql'), E('vm', 'rt'), E('fw', 'inet')],
      steps: [
        S('Without a UDR, the firewall is skipped', 'CONCEPT', 'Azure creates system routes for you: VNet-local, peered address spaces, and 0.0.0.0/0 → Internet. Traffic from web-vm to 10.2.0.5 would go straight to Spoke B.', {
          at: 'vm', ok: ['vm', 'sb', 'sql'], kv: [['10.0.0.0/16', 'Virtual network'], ['10.2.0.0/16', 'VNet peering'], ['0.0.0.0/0', 'Internet']],
        }),
        S('Attach a route table to the subnet', 'CONCEPT', 'A route table holds UDRs and is attached to subnets, not VNets. Next hop choices: virtual appliance, virtual network gateway, virtual network, Internet, or None (black hole).', {
          at: 'rt', spot: ['rt', 'vm'], ok: ['rt'], kv: [['Attached to', 'web subnet'], ['Next hop types', 'VNet, Gateway, Appliance, Internet, None']],
          callout: { at: 'rt', text: 'rules override system routes', tone: 'info' },
        }),
        S('Longest prefix match wins', 'ROUTE', 'The table has 0.0.0.0/0 → firewall and 10.2.0.0/16 → firewall. Both point to the virtual appliance 10.0.0.4, and /16 is more specific than /0. User routes beat system routes for the same prefix.', {
          at: 'rt', pkt: '10.0.1.4 → 10.2.0.5', spot: ['rt'], ok: ['rt', 'vm'], badges: { rt: '10.2.0.0/16 → FW' },
          kv: [['Destination', '10.2.0.0/16'], ['Next hop', 'VirtualAppliance · 10.0.0.4'], ['Beats', 'system peering route']],
          code: { title: 'Create the route', lang: 'Azure CLI', text: `az network route-table create -g rg-hub -n rt-spoke\n\naz network route-table route create -g rg-hub \\\n  --route-table-name rt-spoke -n to-spoke-b \\\n  --address-prefix 10.2.0.0/16 \\\n  --next-hop-type VirtualAppliance \\\n  --next-hop-ip-address 10.0.0.4`, hl: [3, 4, 6, 7] },
        }),
        S('The packet enters the firewall', 'INSPECT', 'Azure delivers the packet to the firewall’s private IP. The firewall inspects it, allows it, and forwards it on to 10.2.0.5 — the destination never knew a detour happened.', {
          at: 'fw', pkt: '10.0.1.4 → 10.2.0.5', ok: ['vm', 'rt', 'fw', 'sb', 'sql'],
          badges: { fw: 'allowed ✓' }, kv: [['Firewall sees', '10.0.1.4 → 10.2.0.5:1433'], ['Then', 'forwards to Spoke B']],
        }),
        S('Return traffic needs the same symmetry', 'WATCH OUT', 'Spoke B must also route 10.0.1.0/24 back through the firewall. If it replies directly to web-vm, the firewall sees a one-sided flow and drops the return — classic asymmetric routing.', {
          at: 'sql', pkt: '10.2.0.5 → 10.0.1.4', pktTone: 'warn', warn: ['sb', 'sql', 'fw'], ok: ['vm', 'rt'],
          callout: { at: 'sb', text: 'route the reply through the firewall too', tone: 'warn' },
          kv: [['Symmetric routing', 'both directions via 10.0.0.4'], ['Diagnose', 'Effective routes / Next hop']],
        }),
      ],
      cases: [
        {
          label: 'Blackhole route (next hop: None)',
          hook: 'What happens when a route points nowhere on purpose?',
          steps: [
            S('A deliberate dead end', 'DENY', 'Next hop <b>None</b> silently drops matching traffic. Teams use it to quarantine a prefix or block a decommissioned range.', {
              at: 'rt', pkt: '10.0.1.4 → 10.2.0.5', pktTone: 'bad', bad: ['rt'], ok: ['vm'], off: ['fw', 'sb', 'sql'],
              badges: { rt: '10.2.0.0/16 → None' }, callout: { at: 'rt', text: 'dropped — never sent', tone: 'bad' },
              kv: [['Route', '10.2.0.0/16'], ['Next hop', 'None'], ['Result', 'packet discarded']],
            }),
            S('Check effective routes, not the portal', 'DIAGNOSE', 'A NIC’s effective route table shows system routes, UDRs, BGP routes and where each came from. Network Watcher → Next hop confirms the decision in one call.', {
              at: 'vm', ok: ['vm', 'rt'], kv: [['Tool', 'Effective routes'], ['Tool', 'Next hop'], ['Owner', 'Network Watcher']],
              code: { title: 'Verify the next hop', lang: 'Azure CLI', text: `az network nic show-effective-route-table \\\n  -g rg-spoke -n nic-web -o table\n\naz network watcher show-next-hop -g rg-spoke \\\n  --vm web-vm --source-ip 10.0.1.4 \\\n  --dest-ip 10.2.0.5`, hl: [1, 4] },
            }),
          ],
        },
      ],
      q: Q('A subnet has a UDR for 10.2.0.0/16 → VirtualAppliance 10.0.0.4 and a system route for 10.2.0.0/16 from peering. Which one is used?', ['The system route', 'The UDR — user routes win for the same prefix', 'Both, load-balanced', 'Neither; peering blocks UDRs'], 1, 'For an identical prefix, a user-defined route overrides the system route.'),
    },
    {
      title: 'Network Security Groups (NSG)',
      hook: 'An NSG is a priority-ordered allow/deny list evaluated per direction. Switch the request or add a rule — watch the first match decide.',
      engine: 'rules',
      tags: ['nsg', 'rules', 'priority'],
      ruleSet: 'Inbound NSG · nsg-web',
      intro: 'An inbound request arrives at <b>nsg-web</b>. Rules are read by priority — lowest number first — and the <b>first match wins</b>. If nothing matches, the built-in <b>DenyAllInBound (65500)</b> ends the story.',
      fields: [['src', 'Source'], ['dst', 'Destination'], ['port', 'Port'], ['proto', 'Protocol']],
      rules: [
        R('AllowHTTPS', 100, 'allow', 'TCP 443 from any', (r) => r.port === 443 && r.proto === 'TCP'),
        R('AllowAppFromVNet', 110, 'allow', 'TCP 8080 from 10.0.0.0/16', (r) => r.port === 8080 && String(r.src).startsWith('10.')),
        R('AllowRDPFromBastion', 120, 'allow', 'TCP 3389 from 10.0.1.0/24', (r) => r.port === 3389 && r.src === '10.0.1.0/24'),
      ],
      requests: [
        RQ('HTTPS from the internet', { src: 'Internet', dst: '10.0.1.4', port: 443, proto: 'TCP' }, { tab: 'HTTPS · Internet' }),
        RQ('RDP from the internet', { src: 'Internet', dst: '10.0.1.4', port: 3389, proto: 'TCP' }, { tab: 'RDP · Internet' }),
        RQ('RDP from the bastion subnet', { src: '10.0.1.0/24', dst: '10.0.1.4', port: 3389, proto: 'TCP' }, { tab: 'RDP · bastion' }),
        RQ('App port 8080 from the internet', { src: 'Internet', dst: '10.0.1.4', port: 8080, proto: 'TCP' }, { tab: '8080 · Internet' }),
      ],
      toggles: [
        { id: 'deny8080', label: 'Add Deny-8080 at priority 150', badge: 'you added this', rule: R('DenyWeb8080', 150, 'deny', 'TCP 8080 from any', (r) => r.port === 8080) },
      ],
      code: { title: 'NSG rule', lang: 'Azure CLI', text: `az network nsg rule create -g rg-web --nsg-name nsg-web \\\n  -n AllowHTTPS --priority 100 \\\n  --direction Inbound --access Allow --protocol Tcp \\\n  --source-address-prefixes '*' \\\n  --destination-port-ranges 443` },
      codeByRule: {
        AllowHTTPS: { title: 'NSG rule · AllowHTTPS', lang: 'Azure CLI', text: `az network nsg rule create -g rg-web --nsg-name nsg-web \\\n  -n AllowHTTPS --priority 100 \\\n  --direction Inbound --access Allow --protocol Tcp \\\n  --source-address-prefixes '*' \\\n  --destination-port-ranges 443` },
        AllowRDPFromBastion: { title: 'NSG rule · AllowRDPFromBastion', lang: 'Azure CLI', text: `az network nsg rule create -g rg-web --nsg-name nsg-web \\\n  -n AllowRDPFromBastion --priority 120 \\\n  --direction Inbound --access Allow --protocol Tcp \\\n  --source-address-prefixes 10.0.1.0/24 \\\n  --destination-port-ranges 3389` },
      },
      q: Q('Rule 100 allows TCP 443 from any. Rule 200 denies TCP 443 from any. What happens to HTTPS?', ['Allowed — rule 100 matches first', 'Denied — deny always wins', 'Denied — the default rule applies', 'It loops between the rules'], 0, 'NSGs are first-match-wins by priority. A lower number is evaluated first, so the later deny never runs.'),
    },
    {
      title: 'Application Security Groups (ASG)',
      hook: 'Stop writing IP addresses into security rules. Put NICs into named groups, then write rules from group to group.',
      engine: 'flow',
      tags: ['asg', 'nsg'],
      nodes: [
        N('vm1', 'web-1', 'vm', 0, 0, 'asg-web'),
        N('vm2', 'web-2', 'vm', 0, 2, 'asg-web'),
        N('rule', 'NSG rule', 'shield', 1, 1, '8080: asg-web → asg-app'),
        N('vm3', 'app-1', 'vm', 2, 0, 'asg-app'),
        N('vm4', 'app-2', 'vm', 2, 2, 'asg-app'),
      ],
      edges: [E('vm1', 'rule'), E('vm2', 'rule'), E('rule', 'vm3'), E('rule', 'vm4')],
      steps: [
        S('IP rules do not scale', 'PROBLEM', 'A rule that allows 10.0.1.4–10.0.1.9 on port 8080 works — until autoscale adds web-3, or the subnet is renumbered. Every change is an NSG edit waiting to be forgotten.', {
          at: 'vm1', ok: ['vm1', 'vm2'], kv: [['Rule today', '8080 from 10.0.1.4/32 … 10.0.1.9/32'], ['Tomorrow', '10 new VMs, 10 edits']],
        }),
        S('Group NICs into ASGs', 'CONCEPT', 'An Application Security Group is a label attached to NICs. web-1 and web-2 join <b>asg-web</b>; app-1 and app-2 join <b>asg-app</b>. No addresses appear in the rule.', {
          at: 'vm2', ok: ['vm1', 'vm2'], badges: { vm1: 'asg-web', vm2: 'asg-web' }, kv: [['asg-web', 'web-1, web-2'], ['asg-app', 'app-1, app-2']],
        }),
        S('Write the rule group to group', 'ALLOW', 'The NSG rule on the app subnet allows TCP 8080 whose source is <b>asg-web</b> and destination is <b>asg-app</b>. One rule covers every current and future member.', {
          at: 'rule', pkt: 'asg-web → asg-app : 8080', ok: ['vm1', 'rule', 'vm3'], spot: ['rule'], badges: { rule: 'source asg-web → dest asg-app' },
          kv: [['Source', 'ApplicationSecurityGroup · asg-web'], ['Destination', 'ApplicationSecurityGroup · asg-app'], ['Port', '8080']],
          code: { title: 'ASG in an NSG rule', lang: 'Azure CLI', text: `az network nsg rule create -g rg-app --nsg-name nsg-app \\\n  -n AllowWebToApp --priority 100 --access Allow \\\n  --direction Inbound --protocol Tcp \\\n  --destination-port-ranges 8080 \\\n  --source-asgs asg-web --destination-asgs asg-app`, hl: [5] },
        }),
        S('Scale out and the rule still holds', 'RESULT', 'Add app-3 to asg-app and it is instantly covered — no rule change, no ticket. ASGs work across the VNet and with peered VNets in scope, and only for NICs.', {
          at: 'vm4', pkt: 'web-2 → app-3 : 8080', ok: ['vm1', 'vm2', 'rule', 'vm3', 'vm4'], badges: { vm4: 'new · asg-app' }, kv: [['Action', 'attach NIC to asg-app'], ['NSG change', 'none']],
        }),
      ],
      q: Q('Which resources can be members of an Application Security Group?', ['Subnets', 'Network interfaces (NICs)', 'VNet peerings', 'Storage accounts'], 1, 'ASGs are applied to NICs, not subnets. Subnets get NSGs; NICs get NSG and ASG membership.'),
    },
    {
      title: 'NAT Gateway and SNAT port exhaustion',
      hook: 'Outbound traffic needs a public identity and a source port. When thousands of connections fight over 64,000 ports, things start to time out.',
      engine: 'calc',
      tags: ['nat gateway', 'snat'],
      controls: [
        RG('vms', 'VMs behind the NAT Gateway', 1, 300, 1, 40),
        RG('ips', 'Public IPs on the NAT Gateway', 1, 16, 1, 1),
        F('conn', 'New outbound connections / VM / minute', [['60', '60 · one per second'], ['300', '300 · chatty API'], ['1200', '1,200 · aggressive']], '60'),
        RG('secs', 'Idle timeout before a SNAT port is reused (s)', 60, 7200, 60, 240),
      ],
      mission: {
        text: 'Keep every VM under 70% SNAT-port utilisation without adding more public IPs — lower the idle timeout or reduce the VM count.',
        check: (v, out) => out.ok && out.util <= 0.7,
      },
      compute(v) {
        const total = v.ips * 64000;
        const perVm = Math.floor(total / v.vms);
        const rate = Number(v.conn);
        const needed = Math.ceil(rate * (v.secs / 60) * 1.6); // 1.6 ≈ extra short-lived connections (DNS, probes…)
        const util = needed / perVm;
        const ok = util <= 1;
        return {
          ok,
          util,
          stats: [
            { label: 'SNAT ports available', value: total.toLocaleString(), sub: `${v.ips} × 64,000` },
            { label: 'Ports per VM', value: perVm.toLocaleString(), sub: 'evenly spread across connections' },
            { label: 'Ports needed per VM', value: needed.toLocaleString(), sub: `${rate}/min × ${Math.round(v.secs / 60)} min × 1.6 burst`, tone: ok ? '' : 'bad' },
            { label: 'Utilisation', value: `${Math.round(util * 100)}%`, sub: ok ? 'headroom remains' : 'port exhaustion likely', tone: util > 1 ? 'bad' : util > 0.7 ? 'warn' : 'ok' },
          ],
          verdict: ok
            ? { ok: true, title: util > 0.7 ? 'Working — but tight' : 'Healthy', text: ok ? `Each VM can hold about ${perVm.toLocaleString()} simultaneous flows; the workload peaks near ${needed.toLocaleString()}.` : '' }
            : { ok: false, title: 'SNAT port exhaustion', text: `VMs need ~${needed.toLocaleString()} ports each but only have ${perVm.toLocaleString()}. New outbound connections wait for a free port and fail after retries.` },
          vizHtml: bars([
            ['Ports needed per VM', needed, Math.max(needed, perVm), util > 1 ? 'bad' : util > 0.7 ? 'warn' : 'ok', needed.toLocaleString()],
            ['Ports available per VM', perVm, Math.max(needed, perVm), 'info', perVm.toLocaleString()],
          ]) + note('<b>Why × 1.6?</b> Real workloads also open short-lived DNS, health-probe and metadata flows alongside the steady rate.'),
          inspNote: 'A NAT Gateway allocates 64,000 SNAT ports per public IP (up to 16 IPs) to the whole subnet, shared across its VMs.',
        };
      },
      explain: 'A VM without a public IP still needs outbound internet access. Azure hides it behind a shared SNAT pool — default load balancer rules, the platform’s implicit SNAT, or a <b>NAT Gateway</b> you control. Each public IP on the gateway provides 64,000 ports, handed out across the subnet. Long idle timeouts and many connections per VM exhaust the pool; symptoms are intermittent timeouts and new connections hanging. Fixes: more public IPs, shorter timeouts, connection pooling, or move to private endpoints.',
      code: { title: 'NAT Gateway', lang: 'Bicep', text: `resource nat 'Microsoft.Network/natGateways@2023-11-01' = {\n  name: 'nat-prod'\n  location: location\n  sku: { name: 'Standard' }\n  properties: {\n    idleTimeoutInMinutes: 4\n    publicIpAddresses: [ { id: pip.id } ]\n  }\n}\nresource assoc 'Microsoft.Network/virtualNetworks/subnets@2023-11-01' = {\n  name: 'app'\n  properties: { natGateway: { id: nat.id } }\n}` },
      q: Q('How many SNAT ports does one public IP on a NAT Gateway provide?', ['1,024', '16,384', '64,000', '1,000,000'], 2, 'Each public IP contributes 64,000 SNAT ports; a NAT Gateway supports up to 16 public IPs.'),
    },
    {
      title: 'Accelerated Networking',
      hook: 'SR-IOV hands a virtual machine a hardware queue on the NIC, letting packets skip the host’s virtual switch. Flip between the two paths and watch the hops disappear.',
      engine: 'flow',
      caseLabel: 'Without accelerated networking',
      tags: ['sr-iov', 'networking'],
      nodes: [
        N('vm', 'VM', 'vm', 0, 0, 'guest OS'),
        N('host', 'Host vSwitch', 'scale', 1, 0, 'vFilter + CPU-bound'),
        N('nic', 'Synthetic NIC', 'link', 2, 0, 'software datapath'),
        N('wire', 'VNet', 'vnet', 3, 0, '10.0.1.0/24'),
      ],
      edges: [E('vm', 'host'), E('host', 'nic'), E('nic', 'wire')],
      steps: [
        S('Every packet enters the host stack', 'HOP', 'Without acceleration, each packet leaves the guest, crosses the host’s virtual switch, passes the virtual filter and is copied through the synthetic NIC. Every hop costs CPU cycles on the host.', {
          at: 'vm', pkt: 'packet · 1.5 KB', ok: ['vm'], kv: [['Path', 'guest → host vSwitch → synthetic NIC'], ['Cost', 'host CPU per packet']],
        }),
        S('The virtual switch does the routing', 'INSPECT', 'NSG rules, VNet routing and IP rewriting happen in software here. That is flexible, but at high packet rates the host spends real CPU on every frame.', {
          at: 'host', pkt: 'packet · 1.5 KB', ok: ['vm', 'host'], kv: [['vFilter', 'NSG evaluation in software'], ['Bottleneck', 'packets per second, host CPU']],
        }),
        S('Into the VNet', 'HOP', 'Packets are slower and latency is higher, especially with small packets. This is the default path for most VM sizes.', {
          at: 'wire', pkt: 'packet · 1.5 KB', ok: ['vm', 'host', 'nic', 'wire'], kv: [['Typical cap', '~1–2 Gbps per flow on older sizes'], ['Latency', 'higher, more jitter']],
        }),
      ],
      cases: [
        {
          label: 'With accelerated networking',
          hook: 'Same VM, same VNet — but the data plane moves into hardware.',
          nodes: [
            N('vm', 'VM', 'vm', 0, 0, 'guest OS'),
            N('vf', 'SR-IOV VF', 'bolt', 1, 0, 'hardware queue'),
            N('wire', 'VNet', 'vnet', 2, 0, '10.0.1.0/24'),
            N('host', 'Host vSwitch', 'scale', 1, 1, 'bypassed for data'),
          ],
          edges: [E('vm', 'vf'), E('vf', 'wire'), E('host', 'vf')],
          steps: [
            S('A virtual function is mapped into the guest', 'CONCEPT', 'With accelerated networking enabled, the NIC exposes an SR-IOV virtual function (VF) directly to the VM. The guest driver sends packets straight to hardware.', {
              at: 'vm', pkt: 'packet · 1.5 KB', ok: ['vm'], kv: [['Feature', 'SR-IOV'], ['Enable at', 'NIC or VM creation'], ['Supported', 'most general-purpose sizes']],
            }),
            S('The host stack is bypassed', 'HOP', 'The data plane skips the host virtual switch and virtual filter, so the host CPU no longer touches each packet. Control plane operations like NSG still apply.', {
              at: 'vf', pkt: 'packet · 1.5 KB', ok: ['vm', 'vf', 'wire'], off: ['host'], badges: { vf: 'hardware path', host: 'bypassed' },
              callout: { at: 'host', text: 'still enforces policy', tone: 'info' },
              kv: [['Data plane', 'VM ↔ NIC hardware'], ['Control plane', 'still guarded by NSG'], ['Result', 'lower latency, higher PPS']],
            }),
            S('Turn it on when you need throughput', 'RESULT', 'Accelerated networking is free but requires a supported VM size and must be enabled before or at creation (a stop/start may be needed). It is the first thing to check when a network-bound VM underperforms.', {
              at: 'wire', pkt: 'packet · 1.5 KB', ok: ['vm', 'vf', 'wire'], kv: [['Gains', 'lower latency, higher packets/sec'], ['Watch out', 'not all sizes or OS images support it']],
              code: { title: 'Enable accelerated networking', lang: 'Azure CLI', text: `az network nic update -g rg-app -n nic-web \\\n  --accelerated-networking true\n\naz network nic show -g rg-app -n nic-web \\\n  --query enableAcceleratedNetworking`, hl: [2, 4] },
            }),
          ],
        },
      ],
      q: Q('What does accelerated networking bypass for data packets?', ['The NSG rules completely', 'The host virtual switch and virtual filter datapath', 'The VNet routing table', 'The guest operating system'], 1, 'SR-IOV maps a hardware virtual function into the VM, bypassing the host datapath; policy is still enforced.'),
    },
    {
      title: 'Hub-and-Spoke architecture',
      hook: 'One hub holds the shared plumbing — gateway, firewall, DNS, Bastion. Spokes hold workloads and reach each other only through the hub.',
      engine: 'bench',
      tags: ['hub', 'spoke', 'firewall'],
      nodes: [
        N('onprem', 'On-premises', 'onprem', 0, 0, '192.168.0.0/16'),
        N('gw', 'Gateway', 'gateway', 0, 1, 'VPN / ExpressRoute'),
        N('hub', 'Hub VNet', 'vnet', 1, 1, '10.0.0.0/16'),
        N('fw', 'Azure Firewall', 'firewall', 1, 2, '10.0.0.4'),
        N('spokeA', 'Spoke: web', 'vnet', 2, 0, '10.1.0.0/16'),
        N('spokeB', 'Spoke: data', 'vnet', 2, 2, '10.2.0.0/16'),
      ],
      edges: [E('onprem', 'gw'), E('gw', 'hub'), E('hub', 'fw'), E('hub', 'spokeA'), E('hub', 'spokeB')],
      zones: [Z('HUB · shared services', 1, 1, 1, 2, 'blue'), Z('SPOKES · workloads', 2, 0, 2, 2, 'teal')],
      steps: [
        S('Shared plumbing lives once', 'CONCEPT', 'The hub VNet hosts the VPN/ExpressRoute gateway, Azure Firewall, DNS forwarders and Bastion. Each spoke VNet is peered to the hub and owns one workload’s address space.', {
          at: 'hub', ok: ['hub', 'gw'], kv: [['Hub', '10.0.0.0/16'], ['Spokes', '10.1.0.0/16, 10.2.0.0/16'], ['Peering', 'non-transitive — by design']],
        }),
        S('Spoke-to-spoke goes through the firewall', 'ROUTE', 'A UDR on every spoke sends 0.0.0.0/0 (or the other spokes’ ranges) to the firewall’s private IP 10.0.0.4. The hub peering has gateway transit on; spokes use remote gateways.', {
          at: 'fw', pkt: '10.1.1.4 → 10.2.1.5', ok: ['spokeA', 'hub', 'fw', 'spokeB'], badges: { fw: 'inspect + forward' },
          callout: { at: 'fw', text: 'east-west inspection point', tone: 'info' },
          kv: [['Spoke UDR', '0.0.0.0/0 → 10.0.0.4'], ['Return path', 'also via 10.0.0.4'], ['Benefit', 'one policy for all spokes']],
        }),
        S('On-premises reaches every spoke', 'TRANSIT', 'On-prem traffic lands on the hub gateway, then follows the same UDR into the firewall and out to the destination spoke. One gateway, one inspection layer, many spokes.', {
          at: 'spokeA', pkt: '192.168.1.10 → 10.1.1.4', ok: ['onprem', 'gw', 'hub', 'fw', 'spokeA'], kv: [['Gateway', 'shared via transit'], ['Firewall', 'sees both directions']],
        }),
        S('Watch the costs and limits', 'WATCH OUT', 'Peering traffic is billed per GB in each direction, firewall throughput is a SKU ceiling, and forced tunnelling of 0.0.0.0/0 also captures Azure Storage and Microsoft 365 endpoints unless you add service tags or private endpoints.', {
          at: 'hub', ok: ['hub', 'fw', 'spokeA', 'spokeB'], warn: ['fw'], kv: [['Peering', 'charged per GB, both sides'], ['Gateway transit', 'hub peering flag'], ['Before you force 0.0.0.0/0', 'exclude Azure services you rely on']],
        }),
      ],
      q: Q('A new spoke must be able to talk to existing spokes. What is required?', ['Just peer it to the hub', 'Peer it to the hub, add UDRs to the firewall, and make return routing symmetric', 'Mesh-peer every spoke to every other spoke', 'Add a NAT Gateway in the hub'], 1, 'The hub carries traffic, but peering is not transitive: UDRs to the firewall plus symmetric return routes are what make spoke-to-spoke work.'),
    },
    {
      title: 'Azure Virtual WAN',
      hook: 'A managed networking fabric: branches, sites, VNets and users connect to a Microsoft-run hub and get any-to-any transit without hand-building gateways.',
      engine: 'bench',
      tags: ['virtual wan', 'branch', 'bgp'],
      nodes: [
        N('br1', 'Branch · Tokyo', 'branch', 0, 0, 'BGP ASN 65001'),
        N('br2', 'Branch · Oslo', 'branch', 0, 2, 'BGP ASN 65002'),
        N('hub', 'Virtual WAN hub', 'vwan', 1, 1, 'managed any-to-any'),
        N('s1', 'Spoke VNet · app', 'vnet', 2, 0, '10.1.0.0/16'),
        N('s2', 'Spoke VNet · data', 'vnet', 2, 2, '10.2.0.0/16'),
      ],
      edges: [E('br1', 'hub'), E('br2', 'hub'), E('hub', 's1'), E('hub', 's2')],
      steps: [
        S('Microsoft runs the router', 'CONCEPT', 'A Virtual WAN hub is a Microsoft-managed virtual router that bundles site-to-site VPN, point-to-site VPN, ExpressRoute and VNet connections. You create connections; Microsoft runs availability, scale and routing.', {
          at: 'hub', ok: ['hub'], kv: [['Managed by', 'Microsoft'], ['Connections', 'VPN · ExpressRoute · P2S · VNets'], ['Routing', 'automatic, any-to-any']],
        }),
        S('Branches connect once and reach everything', 'ROUTE', 'Branch Tokyo advertises 192.168.10.0/24 over BGP into the hub. The hub advertises it to Oslo and to the spokes — no full mesh of site-to-site tunnels to maintain.', {
          at: 'br1', pkt: 'BGP · 192.168.10.0/24', ok: ['br1', 'hub'], kv: [['Protocol', 'BGP over IPsec'], ['Hub routing', 'propagated automatically']],
        }),
        S('Spoke to spoke without a firewall', 'ROUTE', 'Spokes connect to the hub with a VNet connection, not a manual peering. By default the hub routes spoke traffic to spoke traffic directly — any-to-any transit is built in.', {
          at: 's1', pkt: '10.1.1.4 → 10.2.1.5', ok: ['hub', 's1', 's2'], kv: [['Connection', 'VNet connection'], ['Transit', 'hub-routed'], ['Cost', 'hub processing + connection units']],
        }),
        S('Secure it with routing intent', 'INSPECT', 'Add Azure Firewall to the hub and turn on routing intent: private and internet traffic are steered through the firewall centrally, so every branch and spoke is inspected.', {
          at: 'hub', pkt: '10.1.1.4 → 192.168.20.5', ok: ['hub', 's1', 's2', 'br2'], warn: ['hub'], badges: { hub: 'secured hub · routing intent' }, kv: [['Optional', 'Azure Firewall in the hub'], ['Routing intent', 'private + internet policies'], ['Alternative', 'DIY hub-and-spoke with UDRs']],
        }),
      ],
      q: Q('What is the main difference between Virtual WAN and a classic hub-and-spoke you build yourself?', ['Virtual WAN has no firewall option', 'Virtual WAN hubs are Microsoft-managed with built-in any-to-any transit, while classic hubs are VNets you operate', 'Virtual WAN only works inside one region', 'Virtual WAN replaces VNets entirely'], 1, 'vWAN is a managed hub service with automatic any-to-any routing; classic hub-and-spoke is a VNet you design, peer and route yourself.'),
    },
  ],
};
