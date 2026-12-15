import { N, E, Z, S, Q, SC, F, TG } from './dsl.js';

export const m02 = {
  id: 'hybrid',
  title: 'Hybrid Network Connectivity',
  tone: 'violet',
  blurb: 'Site-to-Site and Point-to-Site VPN, ExpressRoute, BGP, IPsec policy, active-active gateways, forced tunneling and asymmetric routing.',
  topics: [
    {
      title: 'Site-to-Site VPN',
      hook: 'A Site-to-Site VPN stitches an on-premises network to a VNet with an IPsec tunnel over the public internet.',
      engine: 'bench',
      tags: ['vpn', 'ipsec', 'gateway'],
      nodes: [
        N('onprem', 'On-premises LAN', 'onprem', 0, 0, '192.168.1.0/24'),
        N('lng', 'Local network gateway', 'route', 0, 1, '203.0.113.2 · 192.168.1.0/24'),
        N('gw', 'VPN Gateway', 'gateway', 1, 1, 'GatewaySubnet · 203.0.113.50'),
        N('vnet', 'VNet', 'vnet', 2, 1, '10.0.0.0/16'),
        N('vm', 'app-vm', 'vm', 2, 2, '10.0.1.4'),
      ],
      edges: [E('onprem', 'lng'), E('lng', 'gw'), E('gw', 'vnet'), E('vnet', 'vm')],
      zones: [Z('AZURE · WEST EUROPE', 1, 0, 2, 2, 'violet')],
      steps: [
        S('Describe the on-premises side', 'SETUP', 'A <b>Local network gateway</b> is Azure’s note about your site: its public IP address and the address ranges behind it. Here that is 203.0.113.2 and 192.168.1.0/24.', {
          at: 'lng', ok: ['onprem', 'lng'], kv: [['Public IP', '203.0.113.2'], ['Address spaces', '192.168.1.0/24'], ['BGP', 'optional (ASN 65001)']],
        }),
        S('Two gateways, one IPsec tunnel', 'TUNNEL', 'Azure’s VPN gateway sits in a dedicated <code>GatewaySubnet</code> with its own public IP. It negotiates IKEv2 and IPsec with the on-premises device — both sides must agree on pre-shared key, encryption and DH group.', {
          at: 'gw', pkt: 'IKEv2 → IPsec SA', ok: ['lng', 'gw'], kv: [['Tunnel', '203.0.113.2 ⇄ 203.0.113.50'], ['Routes', 'static or BGP'], ['GatewaySubnet', '/27 or larger recommended']],
          code: { title: 'Site-to-Site gateway', lang: 'Azure CLI', text: `az network vnet-gateway create -g rg-hub -n vpngw-hub \\\n  --vnet vnet-hub --gateway-type Vpn --vpn-type RouteBased \\\n  --sku VpnGw2 --public-ip-address pip-vpngw\n\naz network vpn-connection create -g rg-hub -n to-onprem \\\n  --vnet-gateway1 vpngw-hub --local-gateway2 lng-onprem \\\n  --shared-key 'use-a-key-vault-secret'`, hl: [1, 5] },
        }),
        S('Traffic crosses as if local', 'ROUTE', 'An on-premises host (192.168.1.10) reaches the VM (10.0.1.4) through the tunnel. Return traffic goes back through the tunnel because the VNet learns 192.168.1.0/24 from the gateway.', {
          at: 'vm', pkt: '192.168.1.10 → 10.0.1.4', ok: ['onprem', 'lng', 'gw', 'vnet', 'vm'], kv: [['Encrypted', 'IPsec · yes'], ['Bandwidth', 'gateway SKU ceiling'], ['Internet path', 'still used for transport']],
        }),
        S('Know the limits', 'WATCH OUT', 'VPN throughput is capped by the gateway SKU (not the circuit), the tunnel rides the public internet so latency is best-effort, and Active-passive vs Active-active changes how many tunnels you configure.', {
          at: 'gw', ok: ['gw', 'vnet'], warn: ['gw'], kv: [['Gateway SKUs', 'VpnGw1 → VpnGw5, AZ variants'], ['Tunnels', 'up to 30 on larger SKUs'], ['HA', 'active-active or zone-redundant SKU']],
        }),
      ],
      q: Q('Which Azure object stores your on-premises public IP and address ranges for a Site-to-Site VPN?', ['Route table', 'Local network gateway', 'NAT gateway', 'Private endpoint'], 1, 'The local network gateway represents the on-premises site: one public IP (or two) and its address prefixes.'),
    },
    {
      title: 'Point-to-Site VPN',
      hook: 'Individual laptops join the VNet with a VPN client — no on-premises gateway appliance required.',
      engine: 'bench',
      tags: ['p2s', 'vpn', 'certificate'],
      nodes: [
        N('laptop', 'Developer laptop', 'client', 0, 0, 'VPN client'),
        N('gw', 'VPN Gateway', 'gateway', 1, 1, 'P2S enabled · IKEv2 / OpenVPN'),
        N('pool', 'P2S address pool', 'subnet', 1, 2, '172.16.201.0/24'),
        N('vnet', 'VNet', 'vnet', 2, 1, '10.0.0.0/16'),
        N('vm', 'app-vm', 'vm', 2, 2, '10.0.1.4'),
      ],
      edges: [E('laptop', 'gw'), E('gw', 'vnet'), E('vnet', 'vm'), E('gw', 'pool')],
      steps: [
        S('The client dials the gateway', 'CONCEPT', 'A Point-to-Site gateway accepts client connections over IKEv2, OpenVPN (TCP 443) or SSTP. Authentication is Microsoft Entra ID, certificates, or RADIUS with MFA.', {
          at: 'laptop', ok: ['laptop', 'gw'], kv: [['Protocols', 'IKEv2 · OpenVPN · SSTP'], ['Auth', 'Entra ID · certificate · RADIUS'], ['Client', 'Azure VPN Client / OpenVPN']],
        }),
        S('The client gets a pool address', 'ADDRESS', 'Connected clients receive an address from the P2S address pool (172.16.201.x) — a range that must not overlap the VNet or on-premises networks.', {
          at: 'pool', pkt: '172.16.201.10', ok: ['laptop', 'gw', 'pool'], callout: { at: 'pool', text: 'must not overlap anything', tone: 'warn' }, kv: [['Pool', '172.16.201.0/24'], ['Assigned', '172.16.201.10']],
        }),
        S('The laptop reaches private IPs', 'ROUTE', 'Traffic from the laptop to 10.0.1.4 is tunnelled to the gateway and delivered inside the VNet. The VM needs no public IP and no inbound rule.', {
          at: 'vm', pkt: '172.16.201.10 → 10.0.1.4', ok: ['laptop', 'gw', 'vnet', 'vm'], kv: [['Destination', '10.0.1.4 (private)'], ['DNS', 'optional custom DNS servers']],
        }),
        S('Pick the right gateway for scale', 'WATCH OUT', 'P2S and S2S can share one gateway, but client counts and aggregate bandwidth are bounded by the SKU and gateway type. OpenVPN over TCP 443 is the reliable choice on restrictive hotel and airport networks.', {
          at: 'gw', ok: ['gw', 'pool', 'vnet'], kv: [['Concurrent clients', 'SKU-dependent, up to thousands'], ['Port fallback', 'OpenVPN TCP 443'], ['SSTP', 'Windows only, legacy']],
          code: { title: 'Enable Point-to-Site', lang: 'Azure CLI', text: `az network vnet-gateway update -g rg-hub -n vpngw-hub \\\n  --address-prefixes 172.16.201.0/24 \\\n  --client-protocol OpenVPN \\\n  --vpn-auth-type AAD \\\n  --aad-tenant "https://login.microsoftonline.com/<tenant-id>" \\\n  --aad-audience "41b23e61-6c1e-4545-9c3c-8961d0300f3a" \\\n  --aad-issuer "https://sts.windows.net/<tenant-id>/"`, hl: [2, 3, 4] },
        }),
      ],
      q: Q('Which address should the Point-to-Site client pool use?', ['Any range — overlap does not matter', 'A range that does not overlap the VNet or on-premises networks', 'The same range as GatewaySubnet', 'Public IP addresses'], 1, 'P2S clients act like an extra network on your routable fabric, so the pool must be unique and non-overlapping.'),
    },
    {
      title: 'Azure ExpressRoute',
      hook: 'A private, dedicated circuit from your datacenter into Microsoft’s network — no public internet on the data path.',
      engine: 'bench',
      tags: ['expressroute', 'private peering', 'bgp'],
      nodes: [
        N('onprem', 'On-premises', 'onprem', 0, 0, '192.168.1.0/24'),
        N('msee', 'Provider edge', 'link', 0, 1, 'Meet-Me · private peering'),
        N('circuit', 'ExpressRoute circuit', 'route', 1, 1, 'provider-managed · BGP'),
        N('ergw', 'ExpressRoute Gateway', 'gateway', 1, 2, 'GatewaySubnet · ErGw2AZ'),
        N('vnet', 'VNet', 'vnet', 2, 1, '10.0.0.0/16'),
        N('vm', 'app-vm', 'vm', 2, 2, '10.0.1.4'),
      ],
      edges: [E('onprem', 'msee'), E('msee', 'circuit'), E('circuit', 'ergw'), E('ergw', 'vnet'), E('vnet', 'vm')],
      steps: [
        S('A circuit is a logical pipe', 'CONCEPT', 'You order a circuit from a connectivity provider (or ExpressRoute Direct). The provider hands you a service key; the circuit stays in “Provisioned” until the provider turns it up.', {
          at: 'circuit', ok: ['onprem', 'msee', 'circuit'], kv: [['Bandwidth', '50 Mbps up to 100 Gbps'], ['State', 'Enabled → Provisioned'], ['Peering', 'Azure private (or Microsoft)']],
        }),
        S('Private peering runs BGP', 'BGP', 'Over the private peering VLAN, your edge router peers with Microsoft Enterprise Edge (ASN 12076). You advertise on-premises prefixes; Microsoft advertises your VNet ranges.', {
          at: 'msee', pkt: 'BGP · AS 65001 ⇄ AS 12076', ok: ['msee', 'circuit'], kv: [['Customer ASN', '65001 (or private]'], ['Microsoft ASN', '12076'], ['VLAN', '802.1Q, /30 peer link']],
        }),
        S('The gateway joins circuit to VNet', 'CONCEPT', 'An ExpressRoute gateway in GatewaySubnet (FastPath can bypass it for the data path) connects the circuit to the VNet; a connection object links gateway and circuit.', {
          at: 'ergw', ok: ['circuit', 'ergw', 'vnet'], kv: [['Gateway SKU', 'ErGw1AZ → ErGw3AZ'], ['FastPath', 'data path direct to VM (UltraPerformance)']],
          code: { title: 'ExpressRoute gateway + connection', lang: 'Azure CLI', text: `az network vnet-gateway create -g rg-hub -n ergw-hub \\\n  --vnet vnet-hub --gateway-type ExpressRoute \\\n  --sku ErGw2AZ\n\naz network vpn-connection create -g rg-hub -n er-conn \\\n  --vnet-gateway1 ergw-hub \\\n  --express-route-circuit2 $CIRCUIT_ID \\\n  --routing-weight 0`, hl: [2, 5, 6] },
        }),
        S('Private, fast — and not encrypted by default', 'ROUTE', 'Packets from 192.168.1.10 to 10.0.1.4 never touch the public internet. ExpressRoute does not encrypt traffic on its own: add IPsec over the private peering or use ExpressRoute Direct with MACsec if you need confidentiality.', {
          at: 'vm', pkt: '192.168.1.10 → 10.0.1.4', ok: ['onprem', 'msee', 'circuit', 'ergw', 'vnet', 'vm'], warn: ['circuit'], callout: { at: 'circuit', text: 'private ≠ encrypted', tone: 'warn' }, kv: [['Path', 'private, provider backbone'], ['Encryption', 'not built-in'], ['SLA', '99.95% on dual circuits']],
        }),
      ],
      q: Q('What does ExpressRoute encrypt by default?', ['All traffic with IPsec', 'Nothing — you add encryption yourself (IPsec over ER or MACsec on ER Direct)', 'Only BGP sessions', 'Only management traffic'], 1, 'ExpressRoute is private connectivity, not encryption. Add IPsec over private peering or MACsec with ExpressRoute Direct.'),
    },
    {
      title: 'BGP routing and route propagation',
      hook: 'BGP is how hybrid routes learn about each other. Watch an on-premises prefix travel: on-prem router → VPN gateway → VNet subnets → peered spokes.',
      engine: 'bench',
      tags: ['bgp', 'route propagation'],
      nodes: [
        N('onprem', 'On-prem router', 'onprem', 0, 0, 'ASN 65001'),
        N('gw', 'VPN Gateway', 'gateway', 1, 1, 'ASN 65515 · GatewaySubnet'),
        N('vnet', 'Hub VNet', 'vnet', 2, 1, '10.0.0.0/16'),
        N('sub', 'app subnet', 'subnet', 2, 2, '10.0.1.0/24'),
        N('spoke', 'Spoke VNet', 'vnet', 3, 1, '10.1.0.0/16'),
      ],
      edges: [E('onprem', 'gw'), E('gw', 'vnet'), E('vnet', 'sub'), E('vnet', 'spoke')],
      steps: [
        S('BGP peers exchange reachability', 'BGP', 'The on-premises router (AS 65001) and the Azure VPN gateway (AS 65515 by default) establish a BGP session inside the tunnel. On-prem advertises 192.168.0.0/16 and 10.50.0.0/16; Azure advertises 10.0.0.0/16 and the GatewaySubnet.', {
          at: 'gw', pkt: 'BGP UPDATE · 192.168.0.0/16', ok: ['onprem', 'gw'], kv: [['On-prem ASN', '65001'], ['Azure ASN', '65515'], ['Learned', '192.168.0.0/16, 10.50.0.0/16']],
        }),
        S('The gateway installs routes in the VNet', 'PROPAGATE', 'Routes learned over BGP appear on every subnet’s NIC as <b>BGP</b> routes, next hop Virtual network gateway. You do not write UDRs for them.', {
          at: 'vnet', pkt: 'BGP · 192.168.0.0/16', ok: ['gw', 'vnet', 'sub'], badges: { sub: 'BGP route · 192.168.0.0/16' }, kv: [['Route source', 'BGP'], ['Next hop', 'Virtual network gateway'], ['GatewaySubnet', 'not advertised to peers by design']],
        }),
        S('Spokes learn them through gateway transit', 'TRANSIT', 'A peered spoke with Use remote gateways receives the same on-premises prefixes. Without gateway transit, only the hub knows the way back.', {
          at: 'spoke', pkt: '10.1.1.4 → 192.168.1.10', ok: ['spoke', 'vnet', 'gw', 'onprem'], kv: [['Spoke peering', 'useRemoteGateways = true'], ['Result', 'BGP routes on spoke NICs']],
        }),
        S('Preference: UDR, then BGP, then system', 'WATCH OUT', 'If a UDR and a BGP route share a prefix, the UDR wins. Among BGP routes, the shortest AS path wins. Changing the gateway ASN from 65515 must happen at creation — later it forces a gateway rebuild.', {
          at: 'vnet', ok: ['vnet', 'gw'], warn: ['gw'], kv: [['Same prefix', 'UDR > BGP > system'], ['Tie-break', 'AS path length, then origin'], ['Default ASN', '65515']],
        }),
      ],
      q: Q('What is the default BGP ASN of an Azure VPN gateway?', ['65001', '65515', '12076', '65500'], 1, 'Azure VPN gateways default to ASN 65515. ExpressRoute’s Microsoft edge uses 12076.'),
    },
    {
      title: 'IPsec and IKE configuration',
      hook: 'When the default policy is not allowed, both ends must agree on the exact IKE and IPsec parameters. Try to reach the security baseline.',
      engine: 'calc',
      tags: ['ipsec', 'ike'],
      controls: [
        F('ike', 'IKE version', ['IKEv2', 'IKEv1']),
        F('enc', 'Encryption', ['GCMAES256', 'AES256', 'AES128', '3DES']),
        F('int', 'Integrity', ['SHA384', 'SHA256', 'SHA1']),
        F('dh', 'Diffie-Hellman group', ['DHGroup14', 'DHGroup24', 'ECP384', 'DHGroup2']),
      ],
      mission: {
        text: 'Meet the baseline: IKEv2, AES-256 or GCM, SHA-256 or stronger integrity, and DH group 14 or stronger.',
        check: (v) => v.ike === 'IKEv2' && ['GCMAES256', 'AES256'].includes(v.enc) && ['SHA384', 'SHA256'].includes(v.int) && ['DHGroup14', 'DHGroup24', 'ECP384'].includes(v.dh),
      },
      compute(v) {
        const ik = v.ike === 'IKEv2';
        const weakEnc = v.enc === '3DES';
        const weakInt = v.int === 'SHA1';
        const weakDh = v.dh === 'DHGroup2';
        const ok = ik && !weakEnc && !weakInt && !weakDh;
        return {
          stats: [
            { label: 'IKE version', value: v.ike, sub: ik ? 'modern, survival of NAT-T' : 'legacy — avoid for new tunnels', tone: ik ? 'ok' : 'bad' },
            { label: 'Encryption', value: v.enc, sub: weakEnc ? '3DES is broken for new designs' : 'strong cipher', tone: weakEnc ? 'bad' : 'ok' },
            { label: 'Integrity', value: v.int, sub: weakInt ? 'SHA1 is deprecated' : 'good hash', tone: weakInt ? 'bad' : 'ok' },
            { label: 'DH group', value: v.dh, sub: weakDh ? 'too weak for IPsec' : 'strong key exchange', tone: weakDh ? 'bad' : 'ok' },
          ],
          verdict: { ok, title: ok ? 'Baseline met' : 'Below baseline', text: ok ? 'Both ends can use a custom IPsec policy with these parameters. Remember: the on-premises device must match every value exactly.' : 'One or more parameters are below the baseline — weak ciphers, SHA1, DHGroup2 or IKEv1. Modern peers should use IKEv2 with AES-256/GCM, SHA-256+ and DH14+.' },
          vizHtml: '',
          inspNote: 'Azure default policy is a set of IKEv2/IPsec combinations; custom policies let you force exact values per IKE phase.',
        };
      },
      explain: 'A VPN tunnel is negotiated in two stages. <b>IKE phase 1</b> builds a secure control channel (encryption, integrity, Diffie-Hellman group, authentication). <b>IPsec phase 2</b> negotiates the security association that protects your data (ESP encryption and integrity, PFS group). Azure has sensible defaults, but many on-premises firewalls need an explicit custom policy. The most common cause of a tunnel that stays “Connecting” is a mismatch on either side — PSK, IKE version, or one cipher — so keep both ends’ parameter tables side by side.',
      code: { title: 'Custom IPsec policy', lang: 'Bicep', text: `properties: {\n  ipsecPolicies: [\n    {\n      saLifeTimeSeconds: 28800\n      saDataSizeKilobytes: 102400000\n      ipsecEncryption: 'GCMAES256'\n      ipsecIntegrity: 'SHA256'\n      ikeEncryption: 'AES256'\n      ikeIntegrity: 'SHA384'\n      dhGroup: 'DHGroup14'\n      pfsGroup: 'PFS14'\n    }\n  ]\n}` },
      q: Q('The Azure VPN tunnel stays in “Connecting”. Both public IPs are reachable. What is the most likely cause?', ['BGP is disabled', 'IKE/IPsec parameters or pre-shared key do not match on the two ends', 'The VNet has no DNS server', 'The gateway SKU is too small'], 1, 'Reachability gets you to the negotiation; a stuck “Connecting” state is almost always a phase-1 parameter or PSK mismatch.'),
    },
    {
      title: 'Active-active VPN gateways',
      hook: 'One tunnel is a single point of failure. Active-active gives the gateway two public IPs, two instances and two tunnels from day one.',
      engine: 'bench',
      caseLabel: 'Active-passive (default)',
      tags: ['ha', 'vpn', 'gateway'],
      nodes: [
        N('onprem', 'On-premises edge', 'onprem', 0, 1, 'one IP, one tunnel'),
        N('gw1', 'Gateway instance 0', 'gateway', 1, 0, 'active'),
        N('gw2', 'Gateway instance 1', 'gateway', 1, 2, 'standby'),
        N('vnet', 'VNet', 'vnet', 2, 1, '10.0.0.0/16'),
      ],
      edges: [E('onprem', 'gw1'), E('onprem', 'gw2'), E('gw1', 'vnet'), E('gw2', 'vnet')],
      steps: [
        S('One instance carries the traffic', 'CONCEPT', 'In active-passive mode the gateway has two instances, but the on-premises device has one tunnel — to the active instance. The standby holds no traffic.', {
          at: 'gw1', pkt: '192.168.1.10 → 10.0.1.4', ok: ['onprem', 'gw1', 'vnet'], off: ['gw2'], badges: { gw1: 'active', gw2: 'standby' }, kv: [['Tunnels', '1'], ['Throughput', 'SKU ceiling once'], ['IPs', '1 public IP']],
        }),
        S('Failover is automatic but not free', 'FAILOVER', 'If the active instance fails, Azure promotes the standby. Traffic pauses until the on-premises device renegotiates its tunnel — typically seconds, not zero.', {
          at: 'gw1', pkt: '192.168.1.10 → 10.0.1.4', pktTone: 'warn', bad: ['gw1'], ok: ['gw2', 'vnet', 'onprem'], off: [], badges: { gw1: 'failed', gw2: 'now active' }, kv: [['On-prem device', 'must support rekey/failover'], ['Pause', 'seconds while IKE re-establishes']],
        }),
      ],
      cases: [
        {
          label: 'Active-active (recommended)',
          hook: 'Two public IPs, two tunnels, both instances carrying traffic at once.',
          nodes: [
            N('onprem', 'On-premises edge', 'onprem', 0, 1, 'two tunnels · BGP'),
            N('gw1', 'Gateway instance 0', 'gateway', 1, 0, 'active · IP 1'),
            N('gw2', 'Gateway instance 1', 'gateway', 1, 2, 'active · IP 2'),
            N('vnet', 'VNet', 'vnet', 2, 1, '10.0.0.0/16'),
          ],
          steps: [
            S('Both instances are live', 'CONCEPT', 'Active-active gateways get two public IPs and two instances. Your on-premises device builds two tunnels — one to each instance — and both carry traffic simultaneously.', {
              at: 'gw1', pkt: '192.168.1.10 → 10.0.1.4', ok: ['onprem', 'gw1', 'gw2', 'vnet'], badges: { gw1: 'active · tunnel 1', gw2: 'active · tunnel 2' }, kv: [['Public IPs', '2'], ['Tunnels', '2 (on-prem device must support 2)'], ['Throughput', 'aggregate across both']],
            }),
            S('BGP keeps both paths healthy', 'BGP', 'With BGP, the on-premises router learns both paths and steers across them. Losing one instance leaves the other carrying the load — without a tunnel rebuild.', {
              at: 'gw2', pkt: '192.168.1.10 → 10.0.1.4', pktTone: 'warn', bad: ['gw1'], ok: ['gw2', 'vnet', 'onprem'], badges: { gw1: 'down', gw2: 'still active' }, kv: [['BGP', 'recommended'], ['Traffic after failure', 'continues on surviving tunnel']],
              code: { title: 'Active-active gateway', lang: 'Azure CLI', text: `az network vnet-gateway create -g rg-hub -n vpngw-hub \\\n  --vnet vnet-hub --gateway-type Vpn --vpn-type RouteBased \\\n  --sku VpnGw2 --active-active true \\\n  --public-ip-address pip-gw1 pip-gw2 \\\n  --asn 65515`, hl: [3, 4] },
            }),
          ],
        },
      ],
      q: Q('What does active-active require on the on-premises side?', ['Nothing — Azure handles both tunnels alone', 'An edge device that terminates two tunnels (and ideally speaks BGP) using two public IPs', 'A second ExpressRoute circuit', 'Two local network gateways with the same IP'], 1, 'Active-active gives Azure two gateway instances and two public IPs; the customer edge must terminate a tunnel to each of them.'),
    },
    {
      title: 'Forced tunneling',
      hook: 'By default VMs reach the internet directly. Forced tunneling sends that traffic back down the VPN or ExpressRoute so on-premises controls inspect it.',
      engine: 'bench',
      tags: ['forced tunneling', 'udr', 'egress'],
      nodes: [
        N('vm', 'app-vm', 'vm', 0, 1, '10.0.1.4'),
        N('rt', 'Route table', 'route', 0, 2, '0.0.0.0/0 → VPN gateway'),
        N('gw', 'VPN Gateway', 'gateway', 1, 1, 'GatewaySubnet'),
        N('inet', 'Internet', 'internet', 1, 0, '0.0.0.0/0 (default)'),
        N('fw', 'On-premises firewall', 'firewall', 2, 1, 'inspects all egress'),
      ],
      edges: [E('vm', 'gw'), E('gw', 'fw'), E('vm', 'inet'), E('vm', 'rt')],
      steps: [
        S('Default egress goes straight out', 'CONCEPT', 'Every subnet has a system route 0.0.0.0/0 → Internet. Outbound traffic from the VM leaves through Azure’s edge and is SNATed to an Azure public IP.', {
          at: 'inet', pkt: '10.0.1.4 → api.example.com', ok: ['vm', 'inet'], off: ['gw', 'fw'], kv: [['Default route', '0.0.0.0/0 → Internet'], ['Egress IP', 'Azure SNAT address']],
        }),
        S('Override 0.0.0.0/0', 'ROUTE', 'Forced tunneling adds a route for 0.0.0.0/0 pointing at <b>Virtual network gateway</b> — either an explicit UDR or an on-premises BGP advertisement of a default route.', {
          at: 'rt', spot: ['rt', 'vm'], ok: ['rt'], kv: [['0.0.0.0/0', 'Virtual network gateway'], ['Also possible', 'BGP default route from on-premises']],
          code: { title: 'Force internet back on-premises', lang: 'Azure CLI', text: `az network route-table route create -g rg-spoke \\\n  --route-table-name rt-app -n default-via-onprem \\\n  --address-prefix 0.0.0.0/0 \\\n  --next-hop-type VirtualNetworkGateway`, hl: [3, 4] },
        }),
        S('Internet-bound traffic takes the tunnel', 'INSPECT', 'Now the VM’s web request goes down the gateway to the on-premises firewall, which NATs and inspects it before it reaches the internet. This is forced tunneling.', {
          at: 'fw', pkt: '10.0.1.4 → api.example.com', ok: ['vm', 'rt', 'gw', 'fw'], off: ['inet'], kv: [['Path', 'VM → VPN GW → on-prem firewall → internet'], ['Seen by', 'on-premises security stack']],
        }),
        S('Leave exits for Azure platform services', 'WATCH OUT', 'Forcing 0.0.0.0/0 captures Azure Storage, Azure DNS (168.63.129.16) and the wire server unless you add more-specific routes or service endpoints or private endpoints for those services.', {
          at: 'vm', ok: ['vm', 'rt', 'gw'], warn: ['fw'], callout: { at: 'vm', text: '0.0.0.0/0 also catches Azure services', tone: 'warn' }, kv: [['Keep direct', 'Azure DNS 168.63.129.16'], ['Keep direct', 'Storage via private endpoint or service endpoint']],
        }),
      ],
      q: Q('Which route achieves forced tunneling for internet-bound traffic?', ['10.0.0.0/8 → VirtualAppliance', '0.0.0.0/0 → Virtual network gateway', '168.63.129.16/32 → Internet', 'Delete the default route'], 1, 'A default route (0.0.0.0/0) pointing at the VPN or ExpressRoute gateway sends internet egress back on-premises.'),
    },
    {
      title: 'Asymmetric routing',
      hook: 'Request goes one way, reply goes another. Stateful firewalls and gateways hate it — and this is the classic “ping works, TCP times out” hybrid bug.',
      engine: 'bench',
      caseLabel: 'Broken: return path skips the firewall',
      tags: ['asymmetric', 'routing', 'firewall'],
      nodes: [
        N('onprem', 'On-premises', 'onprem', 0, 0, '192.168.1.0/24'),
        N('gw', 'VPN Gateway', 'gateway', 1, 0, '192.168.1.0/24 via BGP'),
        N('fw', 'Azure Firewall', 'firewall', 1, 1, '10.0.0.4'),
        N('vm', 'app-vm', 'vm', 2, 1, '10.0.1.4'),
      ],
      edges: [E('onprem', 'gw'), E('gw', 'fw'), E('fw', 'vm'), E('gw', 'vm')],
      steps: [
        S('The request takes the inspected path', 'ROUTE', 'A UDR on the app subnet sends 192.168.0.0/16 to Azure Firewall. The SYN from on-premises arrives via the gateway, goes through the firewall and reaches the VM.', {
          at: 'vm', pkt: 'SYN · 192.168.1.10 → 10.0.1.4', ok: ['onprem', 'gw', 'fw', 'vm'], kv: [['Inbound', 'GW → firewall → VM'], ['Firewall state', 'flow created']],
        }),
        S('The reply takes a shortcut', 'DENY', 'The VM replies to 192.168.1.10. Its NIC has no UDR for the on-premises prefix, so the BGP route sends the SYN-ACK straight to the VPN gateway — bypassing the firewall.', {
          at: 'gw', pkt: 'SYN-ACK · 10.0.1.4 → 192.168.1.10', pktTone: 'warn', ok: ['vm', 'gw'], bad: ['fw'], warn: ['gw'], callout: { at: 'fw', text: 'never sees the reply', tone: 'warn' },
          kv: [['Reply path', 'VM → VPN GW (direct)'], ['Firewall', 'sees only half a flow']],
        }),
        S('The stateful device drops it', 'RESULT', 'The firewall (or a stateful NVA) never saw the SYN-ACK, or the on-prem firewall sees a reply for a connection it did not track. The packet is discarded, the client retries and times out.', {
          at: 'fw', pkt: 'state mismatch', pktTone: 'bad', bad: ['fw'], ok: ['onprem', 'gw', 'vm'], kv: [['Symptom', 'TCP connects hang, ICMP may pass'], ['Cause', 'asymmetric path'], ['Fix', 'make both directions use 10.0.0.4']],
        }),
      ],
      cases: [
        {
          label: 'Fixed: symmetric return path',
          hook: 'One extra UDR on the VM subnet sends replies through the same firewall.',
          steps: [
            S('Add the UDR for the return direction', 'FIX', 'A UDR on the app subnet for 192.168.0.0/16 with next hop 10.0.0.4 matches the reply too. Now both directions follow gateway → firewall → VM.', {
              at: 'gw', pkt: 'SYN · 192.168.1.10 → 10.0.1.4', ok: ['onprem', 'gw', 'fw', 'vm'], badges: { fw: 'sees both directions' }, kv: [['UDR', '192.168.0.0/16 → VirtualAppliance 10.0.0.4'], ['State', 'symmetric ✓']],
            }),
            S('The reply comes back the same way', 'RESULT', 'The firewall sees the SYN-ACK and forwards it to the gateway. The client completes the handshake and the session works.', {
              at: 'vm', pkt: 'SYN-ACK · 10.0.1.4 → 192.168.1.10', ok: ['onprem', 'gw', 'fw', 'vm'], kv: [['Both directions', 'via 10.0.0.4'], ['Tools', 'Effective routes, Next hop, Connection Monitor']],
              code: { title: 'Symmetric return route', lang: 'Azure CLI', text: `az network route-table route create -g rg-spoke \\\n  --route-table-name rt-app -n to-onprem \\\n  --address-prefix 192.168.0.0/16 \\\n  --next-hop-type VirtualAppliance \\\n  --next-hop-ip-address 10.0.0.4`, hl: [3, 5] },
            }),
          ],
        },
      ],
      q: Q('On-premises to VM connections time out after a firewall was inserted, and effective routes on the VM subnet only route inbound prefixes via the firewall. What is wrong?', ['MTU mismatch', 'The return path is asymmetric — replies bypass the firewall', 'The VM has no public IP', 'BGP is not enabled on the firewall'], 1, 'Stateful devices drop flows they only see one direction of. Route the on-premises prefix through the firewall on the workload subnet too.'),
    },
    {
      title: 'Hybrid connectivity troubleshooting',
      hook: 'Three incidents, three root causes. Diagnose each one before you touch a single configuration.',
      engine: 'quiz',
      tags: ['troubleshooting', 'vpn', 'expressroute'],
      scenarios: [
        SC('Tunnel is “Connected”, nothing flows',
          'The Azure VPN gateway shows Connected and the on-premises firewall shows an established IKE SA. BGP is up, but pings from on-premises to 10.0.1.4 time out. The local network gateway lists 192.168.1.0/24 and the on-prem router advertises 10.50.0.0/16 through BGP. What do you check first?',
          ['Whether the VM subnet has a UDR for 192.168.1.0/24 pointing to the firewall', 'Whether the on-premises route table has a route for 10.0.1.0/24 (and the VM allows ICMP)', 'Whether the gateway SKU is VpnGw1', 'Whether ExpressRoute is provisioned'],
          1, 'Tunnel and BGP are healthy, so the gap is routing or host firewall on the on-premises side — the on-prem router must know to send 10.0.1.0/24 into the tunnel (or receive it by BGP), and the VM must allow ICMP.',
          { facts: [['Tunnel', 'Connected'], ['BGP', 'Established'], ['Symptom', 'ping 10.0.1.4 times out']], tab: 'Tunnel up, no ping' }),
        SC('Circuit is provisioned, no routes appear',
          'An ExpressRoute circuit shows Provisioned and Enabled. The VNet’s subnets show no on-premises routes. GatewaySubnet contains no gateway. What is missing?',
          ['An ExpressRoute gateway in GatewaySubnet plus a connection to the circuit', 'A second ExpressRoute circuit for redundancy', 'A NAT gateway on GatewaySubnet', 'A public IP on the VNet'],
          0, 'A provisioned circuit is only the pipe. You need an ExpressRoute gateway, a connection resource linking the gateway and circuit, and established BGP peering before routes propagate into the VNet.',
          { facts: [['Circuit', 'Provisioned · Enabled'], ['GatewaySubnet', 'empty'], ['Symptom', 'no on-prem routes']], tab: 'ER: no routes' }),
        SC('Pings pass, TCP hangs after firewall insertion',
          'After adding Azure Firewall with UDRs on the web subnet, ICMP to on-premises still works from some hosts, but new TCP connections hang. Effective routes show 192.168.0.0/16 via the gateway (BGP) on the web NIC. What is the cause?',
          ['ExpressRoute FastPath is disabled', 'Asymmetric routing: replies skip the firewall', 'The firewall SKU is Basic', 'The VM is out of SNAT ports'],
          1, 'The inbound path goes through the firewall but the reply uses the BGP route direct to the gateway. Add a UDR for the on-premises prefix on the workload subnet pointing to the firewall’s private IP.',
          { facts: [['Inbound', 'GW → firewall → VM'], ['Return', 'VM → GW directly'], ['Symptom', 'new TCP hangs']], tab: 'Firewall: TCP hangs' }),
      ],
    },
  ],
};
