import { N, E, Z, S, Q, SC, RG, F, TG, bars, blocks, note } from './dsl.js';

export const m20 = {
  id: 'troubleshooting',
  title: 'Advanced Azure Troubleshooting',
  tone: 'rose',
  blurb: 'Network Watcher, packet capture, VNet flow logs, IP flow verify, effective routes, next hop, Connection Monitor, TCP/IP, DNS, NSG and firewall conflicts, TLS, 502/503/504, SNAT exhaustion, resource bottlenecks, CrashLoopBackOff, throttling and incident investigation.',
  topics: [
    {
      title: 'Azure Network Watcher',
      hook: 'Your network diagnostic toolbox: every tool answers one question about what really happens to a packet. See which tool to reach for first.',
      engine: 'bench',
      tags: ['network watcher', 'diagnostics'],
      nodes: [
        N('vm', 'Source VM', 'vm', 0, 0, 'where the problem starts'),
        N('q1', 'IP flow verify', 'check', 1, 0, 'allowed or denied by which NSG rule?'),
        N('q2', 'Next hop / effective routes', 'route', 1, 1, 'where does traffic go next?'),
        N('q3', 'Connection Monitor', 'eye', 1, 2, 'latency and availability over time'),
        N('q4', 'Packet capture + flow logs', 'layers', 2, 1, 'the actual packets and flows'),
        N('ans', 'Evidence → root cause', 'ok', 3, 1, 'fix with confidence'),
      ],
      edges: [E('vm', 'q1'), E('vm', 'q2'), E('vm', 'q3'), E('q1', 'q4'), E('q2', 'ans'), E('q4', 'ans')],
      steps: [
        S('Start with the fast control-plane checks', 'TRIAGE', 'Network Watcher is enabled automatically in every region you use. IP flow verify answers “would the NSG allow this 5-tuple from this VM?”; Next hop and Effective routes show the routing decision; Topology draws the VNet graph.', {
          at: 'q1', ok: ['vm', 'q1', 'q2'], kv: [['IP flow verify', 'NSG allow/deny + rule name for a 5-tuple'], ['Next hop', 'next hop type + IP for a destination'], ['Effective routes', 'system, UDR, BGP routes on a NIC'], ['Topology', 'visual VNet + resources + relationships'], ['Cost', 'instance-based, regional; some features need an add-on or Standard LB']],
        }),
        S('Go deeper with packets and continuous tests', 'DEEP', 'When control-plane answers are not enough: Connection Monitor runs periodic TCP/HTTP/ICMP tests with latency and availability alerts; packet capture grabs actual packets on the VM NIC to a storage account for Wireshark; VNet flow logs record allowed/denied flows for analytics.', {
          at: 'q4', pkt: 'capture 60 s · filters on port 443', ok: ['vm', 'q3', 'q4'], kv: [['Connection Monitor', 'source agents → test → success %, RTT, hops'], ['Packet capture', 'VM extension, max 10,000 bytes/packet, 5 min default, blob .cap/.pcapng'], ['Flow logs', 'VNet-level, to Storage / Log Analytics'], ['Traffic Analytics', 'top talkers, denied flows, geographic view']],
        }),
        S('Let evidence drive the fix', 'RESOLVE', 'Combine the answers: flow verify (NSG rule), next hop (UDR), connection monitor (intermittent loss), packets (TLS alert/MTU). Fix the actual cause, then re-run the same test to prove it. Network Watcher is also callable from CLI, PowerShell, REST and Logic Apps.', {
          at: 'ans', pkt: 'root cause proven → fixed → verified', ok: ['vm', 'q1', 'q2', 'q3', 'q4', 'ans'], kv: [['CLI', 'az network watcher …'], ['Automation', 'Logic Apps / runbooks use REST'], ['Permissions', 'Network Watcher Contributor / Reader'], ['Habit', 'always verify from the same source VM and 5-tuple users report']],
        }),
      ],
      q: Q('Users report that one VM cannot reach a database on port 1433. Which Network Watcher tool tells you directly whether an NSG rule allows or denies the flow?', ['Packet capture', 'IP flow verify', 'Topology', 'Connection Monitor'], 1, 'IP flow verify evaluates the NSGs along the path for a given 5-tuple and returns allow/deny with the rule name that decided it.'),
    },
    {
      title: 'Packet capture and Wireshark',
      hook: 'When logs and rules do not explain it, look at the packets. Capture on a VM NIC with Network Watcher, pull the .cap file, read the handshake in Wireshark.',
      engine: 'bench',
      tags: ['packet capture', 'wireshark', 'tcp'],
      nodes: [
        N('vm', 'Target VM', 'vm', 0, 0, 'NW agent extension'),
        N('cap', 'Packet capture session', 'eye', 1, 0, 'filters · 60 s · 100 MB limits'),
        N('blob', 'Storage account · .cap', 'storage', 2, 0, 'captures container'),
        N('wire', 'Wireshark', 'terminal', 3, 0, 'read SYN / SYN-ACK / TLS alert'),
        N('fix', 'Evidence → fix', 'ok', 3, 1, 'MTU? TLS? retransmits?'),
      ],
      edges: [E('vm', 'cap'), E('cap', 'blob'), E('blob', 'wire'), E('wire', 'fix')],
      steps: [
        S('Start a capture with filters', 'CAPTURE', 'Create a packet capture on the VM (portal, CLI, REST): target NIC, storage account for the file, duration (max 5 h but default limits), max bytes per packet (default 10,000; 0 = full), and a filter (BPF/5-tuple or just TCP). The Network Watcher agent or VM extension runs the capture.', {
          at: 'cap', pkt: 'capture: TCP 443 · 120 s', ok: ['vm', 'cap'], kv: [['Agent', 'AzureNetworkWatcherExtension on the VM'], ['Filter', 'e.g. TCP, port 443, host x.x.x.x'], ['Limits', 'default up to 5 h, 100 MB per session (configurable)'], ['Non-disruptive', 'capture runs in the host/agent without stopping the VM'], ['Permissions', 'Network Watcher Contributor + Storage write']],
          code: { title: 'Capture with CLI', lang: 'Azure CLI', text: `az network watcher packet-capture create -g rg-app \\\n  --vm app-vm --name cap-https \\\n  --storage-account stnwcaptures \\\n  --storage-path https://stnwcaptures.blob.core.windows.net/captures \\\n  --time-limit 120 --max-bytes 0 \\\n  --filters '[{"protocol":"TCP","localPort":"443"}]'` },
        }),
        S('The .cap file lands in storage', 'FILE', 'When the capture finishes (time or size limit reached, or stopped manually), the file appears in the storage container. Download it and open in Wireshark or tcpdump. The status of the session tells you if it was running, succeeded or failed.', {
          at: 'blob', pkt: 'cap-https → stnwcaptures/captures/vm-app-vm-….cap', ok: ['vm', 'cap', 'blob'], kv: [['File', '.cap (libpcap) readable by Wireshark/tcpdump'], ['Run from automation', 'temporary disk mode option to move directly to blob'], ['Clean up', 'delete old captures — they may contain sensitive data'], ['Privacy', 'capture only what you need; treat as sensitive']],
        }),
        S('Read the conversation in Wireshark', 'ANALYSE', 'Filter by the client and server. Typical findings: SYN with no SYN-ACK (NSG/route dropped), repeated retransmissions (loss/latency), “Packet too big”/ICMP fragmentation needed (MTU black hole), TLS alert (certificate/handshake mismatch), RST from backend (app not listening).', {
          at: 'wire', pkt: 'SYN → (no response) → SYN retransmit', ok: ['cap', 'blob', 'wire', 'fix'], kv: [['SYN, no SYN-ACK', 'NSG / firewall / route dropping, or service not listening'], ['Retransmissions', 'loss, MTU, congestion'], ['TLS alert', 'handshake failure reason is in the alert packet'], ['RST', 'listener absent, LB backend closed'], ['Wireshark filters', 'ip.addr == x && tcp.port == 443, tls.handshake, icmp']],
        }),
      ],
      q: Q('A capture shows the client sending SYN with no SYN-ACK and no RST from the server. What is the most likely class of problem?', ['TLS certificate expired', 'The packets are being dropped before reaching the application (NSG/route/firewall) or the listener is not receiving them', 'DNS resolution failure', 'The application returned HTTP 500'], 1, 'No SYN-ACK and no RST means the SYN never got a response — typically a silent drop by a security rule or route, or a filtered/blackholed path.'),
    },
    {
      title: 'VNet Flow Logs',
      hook: 'Flow logs record every allowed and denied flow through a VNet — who talked to whom, how much, and whether it was accepted. VNet flow logs replace NSG flow logs.',
      engine: 'bench',
      tags: ['vnet flow logs', 'traffic analytics'],
      nodes: [
        N('vm', 'Workloads in VNet', 'vm', 0, 0, 'all NICs / subnets in scope'),
        N('fl', 'VNet flow log', 'log', 1, 0, '5-tuple + bytes + decision + NSG rule'),
        N('sa', 'Storage account', 'storage', 2, 0, 'JSON flow records'),
        N('la', 'Log Analytics', 'monitor', 2, 1, 'Logs + Traffic Analytics'),
        N('an', 'Investigate: top talkers, denied flows', 'eye', 3, 1, 'who spoke to an unexpected IP?'),
      ],
      edges: [E('vm', 'fl'), E('fl', 'sa'), E('fl', 'la'), E('la', 'an')],
      steps: [
        S('Enable a flow log on the VNet', 'ENABLE', 'Create a flow log targeting the VNet (and optionally specific subnets/NICs) with a storage account for raw records, retention (0–365 days) and optional Traffic Analytics to a Log Analytics workspace. It records flows in both directions with decision (Allow/Deny), byte/packet counts, and the deciding NSG rule.', {
          at: 'fl', ok: ['vm', 'fl'], kv: [['Scope', 'VNet → all subnets/NICs or selected'], ['Record fields', 'src/dst IP+port, protocol, direction, action, bytes, rule'], ['Version', 'VNet flow logs (replace NSG flow logs, which are retired)'], ['Cost', 'per GB collected + storage/Log Analytics ingestion']],
          code: { title: 'Create a VNet flow log', lang: 'Azure CLI', text: `az network watcher flow-log create --location westeurope \\\n  --name fl-vnet-app --vnet $VNET_ID \\\n  --storage-account stnwflow --workspace $WORKSPACE_ID \\\n  --retention-policy enabled=true days=30 \\\n  --traffic-analytics enabled=true interval=10` },
        }),
        S('Query denied and unexpected flows', 'QUERY', 'In Log Analytics (or Traffic Analytics), look for Deny decisions, top talkers, and flows to unfamiliar destinations. This exposes NSG over-permissioning and potential compromise (e.g. data exfiltration to an unknown IP).', {
          at: 'la', pkt: 'Deny 10.0.1.4 → 203.0.113.50:22', ok: ['fl', 'sa', 'la'], kv: [['Query', 'AzureNetworkAnalytics_CL / NTANetAnalytics'], ['Find', 'Deny flows, unusual destinations, port scans'], ['Totals', 'bytes per flow for cost/chargeback'], ['Dashboard', 'Traffic Analytics workbook + map']],
        }),
        S('Close the loop', 'RESULT', 'Use the flow evidence to tighten NSGs, route changes or investigate incidents. Flow logs are detective controls — they do not block anything; pair them with alerts (unexpected denied spikes, new external destinations) and retention long enough for investigations.', {
          at: 'an', pkt: 'top denied: 10.0.2.5 → internet:3389 (403 hits)', ok: ['fl', 'la', 'an'], kv: [['Detective', 'not prevention — alerts on log patterns'], ['Retention', 'match incident and compliance needs'], ['Privacy', 'flows can reveal browsing; restrict reader roles'], ['Don’t confuse', 'flow logs (metadata) vs packet capture (full packets)']],
        }),
      ],
      q: Q('What does a VNet flow log record for each network flow?', ['The full packet payload', 'Flow metadata: source/destination IP and port, protocol, direction, allow/deny decision, bytes/packets and the NSG rule', 'Only denied flows', 'DNS names of destinations'], 1, 'Flow logs are metadata records (5-tuple, decision, bytes, rule) — not packet contents. For payloads, use packet capture.'),
    },
    {
      title: 'IP Flow Verify',
      hook: 'Would an NSG allow or deny this connection, and which rule decided? Point IP Flow Verify at a VM NIC and get an instant verdict.',
      engine: 'bench',
      tags: ['ip flow verify', 'nsg', 'verdict'],
      nodes: [
        N('src', 'Client 203.0.113.9:51422', 'user', 0, 0, '5-tuple input'),
        N('nsg', 'NSG on subnet + NIC', 'nsg', 1, 0, 'inbound + outbound evaluation'),
        N('rule', 'Deny-rdp-internet 100', 'shield', 2, 0, 'matched rule'),
        N('nic', 'app-vm 10.0.1.4', 'vm', 2, 1, 'target NIC'),
        N('verdict', 'Verdict: Deny', 'stop', 1, 1, 'Access denied by Deny-rdp-internet'),
      ],
      edges: [E('src', 'nsg'), E('nsg', 'rule'), E('nsg', 'nic'), E('rule', 'verdict')],
      steps: [
        S('Give it a 5-tuple and a VM', 'INPUT', 'IP Flow Verify takes a VM, direction (inbound/outbound), protocol, local port/IP (on the VM) and remote IP/port. It evaluates the NSGs attached to the VM’s NIC and subnet — not UDRs, firewall or the guest OS firewall.', {
          at: 'nsg', pkt: 'inbound TCP 203.0.113.9:51422 → 10.0.1.4:3389', ok: ['src', 'nsg'], kv: [['Direction', 'Inbound to VM · local port 3389'], ['Remote', '203.0.113.9'], ['Evaluates', 'effective NSG rules (subnet + NIC)'], ['Does not check', 'UDRs, Azure Firewall, NVA, guest firewall, listener']],
        }),
        S('NSGs are evaluated, first match wins', 'EVALUATE', 'Inbound rules are sorted by priority. The first rule that matches the 5-tuple decides. If none match, the default DenyAllInBound 65500 (or AllowVnetInBound 65000 / AllowAzureLoadBalancerInBound 65001) applies.', {
          at: 'rule', ok: ['nsg', 'rule', 'nic'], bad: ['rule'], callout: { at: 'rule', text: 'Deny-rdp-internet · priority 100', tone: 'bad' }, kv: [['Rule', 'Deny-rdp-internet'], ['Priority', '100'], ['Action', 'Deny'], ['Logged', 'Network Watcher → IP flow verify result']],
        }),
        S('Act on the verdict', 'VERDICT', 'Access denied → fix the NSG (or source). If IP Flow Verify says Allow but the connection still fails, the drop is somewhere else: a UDR to a firewall, the guest OS firewall, the service not listening, or DNS. Move to Next Hop and packet capture.', {
          at: 'verdict', pkt: 'DENY · rule Deny-rdp-internet', pktTone: 'bad', ok: ['src', 'nic'], bad: ['verdict'], kv: [['If Allow but broken', 'check routes, firewall, guest firewall, app listener'], ['If Deny', 'rule name shows exactly what to change'], ['Both directions', 'also test the reverse 5-tuple (outbound)']],
          code: { title: 'IP flow verify via CLI', lang: 'Azure CLI', text: `az network watcher test-ip-flow -g rg-app \\\n  --vm app-vm --direction Inbound --protocol TCP \\\n  --local 10.0.1.4:3389 --remote 203.0.113.9:51422 \\\n  --nic nic-app-vm` },
        }),
      ],
      q: Q('IP Flow Verify returns “Allow” for HTTPS to a VM, but the connection still times out and the NSG looks fine. What is the next tool?', ['Delete and recreate the NSG', 'Next hop / effective routes (check for a UDR to a firewall or NVA), then packet capture and the guest OS firewall', 'Resize the VM', 'Change the public IP'], 1, 'IP Flow Verify only evaluates NSGs. If it allows traffic, the drop is likely routing (UDR to a firewall/NVA), the firewall itself, the guest firewall, or nothing listening.'),
    },
    {
      title: 'Effective Routes',
      hook: 'The route table a NIC actually uses: system routes, UDRs and BGP routes merged with their source. When traffic goes to the wrong place, read this first.',
      engine: 'bench',
      tags: ['effective routes', 'udr', 'bgp'],
      nodes: [
        N('nic', 'NIC app-vm', 'link', 0, 0, '10.0.1.4 in snet-app'),
        N('sys', 'System routes', 'route', 1, 0, 'source: Default'),
        N('udr', 'UDRs', 'route', 1, 1, 'source: User · rt-app'),
        N('bgp', 'BGP routes', 'route', 1, 2, 'source: VirtualNetworkGateway'),
        N('eff', 'Effective route table', 'layers', 2, 1, 'prefix → next hop type/IP + source'),
        N('diag', 'Next hop test → verdict', 'check', 3, 1, 'where does 10.2.0.5 really go?'),
      ],
      edges: [E('nic', 'sys'), E('nic', 'udr'), E('nic', 'bgp'), E('sys', 'eff'), E('udr', 'eff'), E('bgp', 'eff'), E('eff', 'diag')],
      steps: [
        S('Three sources merge into one table', 'CONCEPT', 'Each NIC’s effective routes combine: default system routes (VNet address space, 0.0.0.0/0 → Internet, RFC1918 / peered spaces), user-defined routes from route tables attached to the subnet, and BGP routes learned from VPN/ExpressRoute gateways. Precedence for the same prefix: UDR > BGP > system.', {
          at: 'eff', ok: ['nic', 'sys', 'udr', 'bgp', 'eff'], kv: [['10.0.0.0/16', 'VnetLocal · Default'], ['10.2.0.0/16', 'VirtualAppliance 10.0.0.4 · User (rt-app)'], ['192.168.0.0/16', 'VirtualNetworkGateway · BGP'], ['0.0.0.0/0', 'VirtualAppliance 10.0.0.4 · User'], ['Look for', 'source column = Default | User | VirtualNetworkGateway']],
        }),
        S('Longest prefix wins, then precedence', 'DECIDE', 'For a destination, the most specific matching prefix is chosen regardless of source. If two routes share the same prefix, UDR beats BGP beats system. A wrong /24 UDR can hijack traffic even if a /16 system route exists.', {
          at: 'udr', pkt: 'destination 10.2.0.5 → ?', ok: ['udr', 'eff', 'diag'], kv: [['Dest 10.2.0.5', 'matches 10.2.0.0/16 (UDR) → 10.0.0.4'], ['Trap', 'a broader UDR 10.0.0.0/8 silently overrides many system routes'], ['Blackhole', 'next hop None drops traffic'], ['Invalid next hop', 'VirtualAppliance unreachable → traffic dropped']],
        }),
        S('Next hop confirms the choice', 'VERIFY', 'Run Next hop for a source VM NIC and destination IP: it returns the next hop type and IP (VirtualAppliance 10.0.0.4, Internet, VnetLocal, VirtualNetworkGateway, None) using the same effective route table. Save it with connection troubleshooting evidence.', {
          at: 'diag', pkt: 'next hop: VirtualAppliance · 10.0.0.4', ok: ['udr', 'eff', 'diag'], kv: [['Common findings', 'traffic to NVA/firewall unexpectedly, no route to on-prem, blackhole None'], ['After fix', 're-check effective routes (propagation can take moments)'], ['Automation', 'az network nic show-effective-route-table'], ['Also check', 'return path on the destination subnet (symmetry)']],
          code: { title: 'Read effective routes and next hop', lang: 'Azure CLI', text: `az network nic show-effective-route-table -g rg-app -n nic-app-vm -o table\n\naz network watcher show-next-hop -g rg-app \\\n  --vm app-vm --source-ip 10.0.1.4 --dest-ip 10.2.0.5` },
        }),
      ],
      q: Q('A NIC has a UDR for 10.0.0.0/8 → VirtualAppliance 10.0.0.4 and a system route 10.1.0.0/16 → VnetLocal. Where does traffic to 10.1.1.5 go?', ['VnetLocal, because system routes win over UDRs', 'VirtualAppliance 10.0.0.4, because 10.0.0.0/8 via UDR beats 10.1.0.0/16 via system? No — the longest prefix match wins: 10.1.0.0/16 is more specific, so VnetLocal', 'Both, load-balanced', 'Nowhere, the routes conflict'], 2, 'Longest prefix match is applied first: /16 is more specific than /8, so the VnetLocal system route is used even though the UDR exists for the broader range.'),
    },
    {
      title: 'Next Hop diagnostics',
      hook: 'One call answers “if this VM sends to that IP, where does the packet go next?” Use it to confirm routing before blaming the firewall.',
      engine: 'bench',
      tags: ['next hop', 'routing', 'troubleshooting'],
      nodes: [
        N('vm', 'Source VM NIC', 'vm', 0, 0, '10.0.1.4'),
        N('nh', 'Next hop lookup', 'route', 1, 0, 'dest IP + source IP'),
        N('types', 'Result: next hop type + IP', 'layers', 2, 0, 'VirtualAppliance · VnetLocal · Internet · VirtualNetworkGateway · None'),
        N('path', 'Actual path validation', 'check', 3, 0, 'does the packet arrive? (flow verify / capture)'),
      ],
      edges: [E('vm', 'nh'), E('nh', 'types'), E('types', 'path')],
      steps: [
        S('Run Next hop from the source VM', 'INPUT', 'Choose the VM (or specify a source IP on its NIC), the destination IP and optionally a NIC. Network Watcher looks up the effective route table on the NIC and returns where the packet would be sent next.', {
          at: 'nh', pkt: 'source 10.0.1.4 → dest 10.2.0.5', ok: ['vm', 'nh'], kv: [['Inputs', 'VM or NIC + source IP + destination IP'], ['Output', 'Next hop type, next hop IP address, route table ID'], ['Same engine as', 'the data plane route lookup'], ['Not checked', 'NSG/firewall allow — that is IP flow verify']],
        }),
        S('Understand each next hop type', 'INTERPRET', 'VnetLocal: destination is inside the VNet. VirtualAppliance: UDR sends to an NVA/firewall IP. VirtualNetworkGateway: VPN/ExpressRoute path. Internet: default egress. None: blackhole — traffic is dropped. Unexpected Internet/VirtualAppliance means a missing or wrong UDR.', {
          at: 'types', ok: ['nh', 'types'], kv: [['Unexpected None', 'a loop or blackhole UDR — remove/fix'], ['Unexpected Internet', 'you expected on-prem via BGP or a firewall — check gateway/route propagation'], ['Unexpected VirtualAppliance', 'UDR inherited from the subnet — check which route table is attached'], ['Loop', 'route points back to the same subnet']],
        }),
        S('Validate the whole path', 'CONFIRM', 'If Next hop looks right, test the full path: IP flow verify for NSG on both ends, check the firewall/NVA rules and its own routes, verify the return path is symmetric, and use Connection Monitor or packet capture for intermittent issues.', {
          at: 'path', pkt: 'next hop ✓ → flow verify → firewall logs', ok: ['nh', 'types', 'path'], kv: [['Sequence', 'DNS → route → NSG source → firewall → NSG dest → guest firewall → listener'], ['Return path', 'next hop from destination back to source'], ['Proof', 'Connection Monitor success or capture showing SYN/SYN-ACK']],
        }),
      ],
      q: Q('Next hop for a destination inside a peered spoke returns Internet instead of VirtualNetworkGateway or VnetLocal. What does that suggest?', ['The destination VM is off', 'The route to that prefix is missing or overridden (peering not connected, UDR to Internet, or wrong route table attached) — traffic is being sent toward the internet', 'The NSG is blocking it', 'DNS is failing'], 1, 'Next hop only reflects routing. Internet for an internal destination means there is no better route: broken peering, missing BGP/UDR, or an overriding route.'),
    },
    {
      title: 'Connection Monitor',
      hook: 'Ping and traceroute are blocked or one-off. Connection Monitor runs continuous probes from agents inside your VMs and shows latency, availability and the hops in between — with alerts.',
      engine: 'flow',
      tags: ['connection monitor', 'synthetic tests'],
      nodes: [
        N('src', 'Source agent', 'agent', 0, 0, 'VM / Arc server with NW agent'),
        N('test', 'Test group', 'check', 1, 0, 'TCP 443 · HTTP GET /health · ICMP'),
        N('dst', 'Destination endpoints', 'app', 2, 0, 'VM · FQDN · URL · on-prem'),
        N('res', 'Results', 'monitor', 2, 1, 'availability % · RTT · hop topology'),
        N('alert', 'Alerts', 'bolt', 1, 1, 'availability < 99% · RTT > 50 ms'),
      ],
      edges: [E('src', 'test'), E('test', 'dst'), E('dst', 'res'), E('res', 'alert')],
      steps: [
        S('Install agents and define tests', 'SETUP', 'Connection Monitor (the successor of Connection Monitor classic) runs from Azure Monitor Agent / Network Watcher agent on source VMs, or agentless for Azure endpoints. Tests specify protocol (TCP, ICMP, HTTP/HTTPS), port/path, frequency (e.g. every 30 s) and success thresholds.', {
          at: 'test', ok: ['src', 'test', 'dst'], kv: [['Source', 'agent on VM/Arc, or any Azure resource endpoint (agentless)'], ['Protocols', 'TCP, ICMP, HTTP/HTTPS (status code checks)'], ['Frequency', 'every 10–60 s typical'], ['Test group', 'multiple sources × destinations with one config'], ['On-prem target', 'via Arc agent or hybrid endpoint']],
        }),
        S('Probes record availability, latency and path', 'PROBE', 'Each probe logs success/failure, round-trip time, and (for network tests) the hop-by-hop topology with loss per hop. You can compare before/after a change and see whether the problem is first mile, backbone, or destination.', {
          at: 'res', pkt: 'probe: TCP 443 ✓ · RTT 12 ms', ok: ['src', 'test', 'dst', 'res'], kv: [['Metrics', 'probe success %, RTT avg/min/max, hop loss'], ['Topology', 'virtual hops (source → network → destination)'], ['History', 'retained for trend and incident review'], ['Cost', 'data collected + agent metrics']],
        }),
        S('Alert on what users feel', 'ALERT', 'Create metric alerts on Connection Monitor metrics: availability below threshold, RTT above threshold, or probe failures over a window. Alerts go to action groups for notification/automation — and the results tell you which source/destination pair degraded.', {
          at: 'alert', pkt: 'alert: RTT > 80 ms from vm-web-01 → db', ok: ['test', 'res', 'alert'], kv: [['Alert scope', 'per test group / monitored resource'], ['Useful during changes', 'watch latency after routing or firewall changes'], ['Compare with app metrics', 'synthetic probe vs App Insights dependency latency'], ['Symptom split', 'all sources fail → destination; one source fails → local path']],
          code: { title: 'Create a connection monitor test (CLI concept)', lang: 'Azure CLI', text: `az network watcher connection-monitor create \\\n  --name cm-web-to-db --location westeurope \\\n  --endpoint-source-resource-id $VM_WEB_ID \\\n  --endpoint-dest-address 10.0.2.5 --endpoint-dest-port 1433 \\\n  --test-config-name tcp-sql --protocol Tcp --frequency 30 \\\n  --success-threshold 90 --test-groups tg-web-db` },
        }),
      ],
      q: Q('Application Insights shows calls to the database are slow, but only from one region. Which Connection Monitor test design finds the scope fastest?', ['One test from one VM to the database', 'Test from source agents in each region to the same database destination, comparing RTT and availability per source', 'Ping from your laptop', 'Check the NSG rules'], 1, 'Multiple sources targeting the same destination isolate whether the latency is local to one region/path or global to the destination.'),
    },
    {
      title: 'TCP/IP troubleshooting',
      hook: 'The network stack has a checklist: DNS, route, port, handshake, MTU, retransmits. Three incidents — follow the evidence to the layer that fails.',
      engine: 'quiz',
      tags: ['tcp', 'mtu', 'packet loss'],
      scenarios: [
        SC('Small requests work, large uploads hang',
          'An API behind a VPN works for small requests, but any response above ~1,400 bytes hangs. Ping with large packets (ping -f -l 1472) shows “packet needs to be fragmented” / 100% loss, small pings work. What is the classic cause?',
          ['DNS caching', 'An MTU black hole: packets larger than the path MTU are dropped and ICMP “fragmentation needed” is blocked — fix with MSS clamping (e.g. 1350–1400) on the tunnel/firewall or correct MTU',
          'The TLS certificate is expired', 'The server is out of memory'], 1, 'Tunnels (IPsec/VPN) add overhead. If the effective MTU shrinks and ICMP fragmentation-needed messages are filtered, TCP sessions stall once they send full-sized segments. Clamp TCP MSS on the gateway or reduce interface MTU so TCP negotiates smaller segments.',
          { facts: [['Symptom', 'small OK, large hang'], ['Test', 'ping -f -l 1472 fails'], ['Path', 'over IPsec VPN']], tab: 'Large packets hang' }),
        SC('Connection refused vs timeout',
          'A client gets “connection refused” immediately when connecting to a VM’s port 8080, while other ports time out. What is the difference?',
          ['Both mean the same thing', 'Connection refused = packets reach the host and the OS sends RST because nothing is listening (app down or wrong port); timeout = packets are dropped silently (NSG/firewall/route) or the host is unreachable', 'Refused means DNS failed', 'Timeout means TLS failed'], 1, 'RST means you reached the TCP stack: check the service is running and bound to the right interface/port (not just localhost). Timeout means the SYN was dropped before reaching a listener — check NSG, firewall, routes.',
          { facts: [['Port 8080', 'connection refused (RST)'], ['Other ports', 'time out'], ['Layer', 'TCP']], tab: 'Refused vs timeout' }),
        SC('High latency and retransmits only on one subnet',
          'Users on one subnet see slow transfers and Wireshark shows many retransmissions and zero-window or duplicate ACKs. CPU/memory are fine. Connection Monitor reports packet loss only from that subnet. What should you investigate?',
          ['TCP window scaling on the client browser', 'Underlying path issues: saturated link/NVA, duplex/misconfigured interface on-premises, packet loss on the VPN tunnel or firewall — check NVA/firewall CPU, tunnel statistics (IPsec drops), interface errors', 'The application log level', 'The size of the VM disk'], 1, 'Retransmissions and zero-window behaviour point to loss or congestion on the path. For a single subnet, check the local egress point (NVA, firewall, on-prem interface, VPN tunnel statistics for drops/rekeys), not the application.',
          { facts: [['Symptom', 'slow transfers, retransmits'], ['Scope', 'one subnet only'], ['Health', 'CPU/memory normal']], tab: 'Loss on one subnet' }),
      ],
    },
    {
      title: 'DNS resolution failures',
      hook: '“It resolves but to the wrong IP” and “NXDOMAIN” are different bugs. Three DNS incidents — match each symptom with the broken link in the resolution chain.',
      engine: 'quiz',
      tags: ['dns', 'troubleshooting', 'nxdomain'],
      scenarios: [
        SC('On-premises cannot resolve a private endpoint name',
          'On-premises clients get NXDOMAIN for stappprod.blob.core.windows.net after a private endpoint was created. VMs in Azure resolve it to 10.0.1.5 correctly. What is missing?',
          ['A public DNS record', 'On-premises DNS has no forwarder (conditional forwarder / inbound endpoint) for the privatelink zone or the service zone to reach Azure DNS / the resolver', 'The storage account needs a public IP', 'The VM needs a new NIC'], 1, 'Azure VMs use 168.63.129.16 and private zone links. On-premises resolvers know nothing about the private zone unless they forward the relevant zone (privatelink.blob.core.windows.net) to an Azure DNS Private Resolver inbound endpoint (or DNS server VM) reachable over VPN/ER.',
          { facts: [['Azure VMs', 'resolve ✓'], ['On-premises', 'NXDOMAIN'], ['Recent change', 'private endpoint added']], tab: 'On-prem NXDOMAIN' }),
        SC('Inside Azure the name resolves to the public IP',
          'A VM in vnet-app resolves stappprod.blob.core.windows.net to the public IP (20.60.x.x) instead of the private endpoint 10.0.1.5. The privatelink zone exists in another subscription and is linked to vnet-hub, not vnet-app. What is the cause?',
          ['The private endpoint was deleted', 'The private DNS zone link does not cover vnet-app (links are not transitive over peering); link vnet-app to the zone or forward DNS via a resolver in vnet-hub', 'Public network access is enabled', 'The storage firewall is blocking'], 1, 'Private DNS zones only answer for directly linked VNets. A peered spoke does not inherit the hub’s links unless “auto-registration”/links are added for it, or DNS is forwarded to a resolver whose VNet is linked.',
          { facts: [['Expected', '10.0.1.5'], ['Actual', '20.60.x.x public'], ['Zone link', 'vnet-hub only']], tab: 'Resolves public IP' }),
        SC('Resolutions are intermittent after TTL change',
          'Some clients still connect to a decommissioned IP hours after the DNS record was changed. The record TTL was 3600 seconds. What happened?',
          ['DNS records cannot be changed', 'Resolvers and client caches keep the old answer until the TTL expires; lower the TTL before planned changes and verify with nslookup against multiple resolvers', 'The zone was deleted', 'DNSSEC rejected the answer'], 1, 'Negative and positive caching honour the TTL. For migrations, pre-lower the TTL (e.g. 60–300 s), make the change, keep the old endpoint alive for the old TTL window, then decommission.',
          { facts: [['Change', 'A record updated'], ['TTL', '3600 s'], ['Symptom', 'some clients on old IP']], tab: 'Stale answers after change' }),
      ],
    },
    {
      title: 'NSG and firewall conflicts',
      hook: 'The packet must pass every gate: NSG at source, firewall, NSG at destination, guest firewall. One deny anywhere wins. Three incidents — find the gate that says no.',
      engine: 'quiz',
      tags: ['nsg', 'firewall', 'troubleshooting'],
      scenarios: [
        SC('App Gateway returns 502 and backend shows unhealthy; VM works from its own subnet',
          'A web app behind Application Gateway fails with 502. Backend health shows “unhealthy”. From another VM in the same subnet, curl to the backend works. The backend subnet NSG allows 80 from 10.0.1.0/24 only. Application Gateway sits in a different subnet (10.0.2.0/24). What is the cause?',
          ['The backend app is down', 'The backend NSG does not allow the Application Gateway subnet on the health-probe/backend port (needs the Application Gateway service tag or the gateway subnet range)', 'The listener certificate expired', 'DNS for the backend failed'],
          1, 'Application Gateway probes and forwards originate from its own subnet. Real client traffic is SNATed to the gateway subnet IPs. The NSG must allow the gateway subnet/service tag on the backend port (and the probe port/path must return 200).',
          { facts: [['Symptom', '502 + backend unhealthy'], ['Works from', 'same subnet only'], ['NSG allows', '10.0.1.0/24 only']], tab: 'AGW backend unhealthy' }),
        SC('Connection works from A to B but B to A times out',
          'VM A (10.1.0.4) can connect to VM B (10.2.0.5:8080). But B cannot connect to A on 8080, which it needs for callbacks. What do you check?',
          ['Both NSGs and the route for the B → A direction: NSG on A must allow inbound 8080 from B’s subnet, NSG on B must allow outbound, and the return route must be symmetric', 'Only the TLS certificate on A', 'The disk size of B', 'The public IP of A'],
          0, 'NSGs are stateful per flow: the A→B flow’s return traffic is allowed automatically, but a new connection initiated by B is a separate flow that needs explicit rules on both ends and a valid symmetric route for the callback.',
          { facts: [['A → B:8080', 'works'], ['B → A:8080', 'times out'], ['Need', 'bidirectional callbacks']], tab: 'One-way traffic works' }),
        SC('SSH through the firewall fails although the UDR points to it',
          'Traffic from a spoke VM to an on-prem server on port 22 fails. Effective routes show 192.168.0.0/16 → VirtualAppliance (Azure Firewall). On-prem firewall logs show no connections. Azure Firewall network rules have no rule for SSH. What is the cause?',
          ['The spoke VM’s NSG is blocking DNS', 'Azure Firewall has no allow rule for TCP 22 to 192.168.0.0/16, so it drops the flow (implicit deny) before anything reaches on-premises', 'The VPN tunnel is down (but on-prem logs show nothing)', 'The VM has the wrong time zone'],
          1, 'Routing to the firewall is only half the path: the firewall must have a network rule (or application rule for HTTP/S) permitting the flow. No match = implicit deny, which is the most common “the firewall is silently dropping it” cause.',
          { facts: [['Route', 'spoke → firewall ✓'], ['Firewall rules', 'no rule for 22'], ['On-prem logs', 'nothing arrives']], tab: 'Firewall silently drops' }),
      ],
    },
    {
      title: 'TLS handshake failures',
      hook: 'The TCP connection opens, then the handshake dies. The alert packet tells you why — expired certificate, wrong name, no shared cipher, missing client cert. Diagnose three cases.',
      engine: 'quiz',
      tags: ['tls', 'certificates', 'handshake'],
      scenarios: [
        SC('Users get NET::ERR_CERT_DATE_INVALID on one region only',
          'After a certificate renewal, users hitting the East US endpoint see an expired-certificate warning; West Europe is fine. The new certificate was uploaded to the gateway in West Europe only. What is the issue?',
          ['TLS 1.3 is not supported in East US', 'The new certificate was not deployed/bound in the East US endpoint (or Front Door/App Gateway still serves the old certificate there) — deploy the renewed cert to all listeners/regions', 'The DNS record is wrong', 'The WAF is blocking HTTPS'],
          1, 'Multi-region endpoints each need the renewed certificate (or a central Key Vault-backed certificate with managed identity access in each region). Check the served certificate chain with openssl s_client per region.',
          { facts: [['West Europe', 'new cert ✓'], ['East US', 'expired cert'], ['Recent change', 'certificate renewal']], tab: 'Expired cert in one region' }),
        SC('Mobile app handshake fails, browsers work',
          'An Android app calling your API fails with SSLHandshakeException “Trust anchor for certification path not found”. The certificate is valid in browsers. The app pins the old intermediate CA that was rotated by the CA. What is the fix?',
          ['Disable HTTPS on the API', 'Update the app’s trusted certificate / pinning configuration to include the new intermediate or root (or pin the leaf public key with a backup pin) and ship a new app version; keep the old chain valid during transition', 'Increase the TLS version on the client', 'Change the API port'], 1, 'Browsers and OS trust stores follow the new chain, but hard-coded pinning or bundled trust stores do not. Plan CA rotations with overlap and backup pins.',
          { facts: [['Client', 'Android with pinning'], ['Error', 'trust anchor not found'], ['Change', 'CA rotated intermediate']], tab: 'Pinned CA rotated' }),
        SC('Some clients fail with “no shared cipher” or protocol version',
          'A legacy integration fails TLS handshake with “no protocols available / handshake failure”, while modern clients connect. App Gateway minimum TLS version is set to 1.2. The client only supports TLS 1.0. What is the right response?',
          ['Lower the gateway minimum TLS to 1.0 for everyone', 'Keep TLS 1.2 minimum, fix or upgrade the client (support TLS 1.2 / modern cipher suites); if unavoidable, isolate a separate legacy endpoint with a documented risk exception', 'Disable the WAF', 'Use HTTP instead'], 1, 'Do not weaken TLS globally for one legacy client. Upgrade the client or isolate it behind a tightly controlled exception with compensating controls, and monitor it for retirement.',
          { facts: [['Gateway min TLS', '1.2'], ['Failing client', 'TLS 1.0 only'], ['Modern clients', 'OK']], tab: 'Legacy client TLS 1.0' }),
      ],
    },
    {
      title: 'HTTP 502, 503 and 504 errors',
      hook: 'Three gateway errors with different meanings: 502 = bad response from the backend, 503 = no capacity or unavailable, 504 = backend too slow. Diagnose each incident.',
      engine: 'quiz',
      tags: ['http errors', '502', '503', '504', 'troubleshooting'],
      scenarios: [
        SC('Application Gateway returns 502 on every request',
          'Application Gateway returns 502 Bad Gateway for all requests. Listener is fine, WAF passes. Backend pool VMs respond on port 80 locally. Backend health probe is set to HTTPS on port 443, but the backend only listens on HTTP 80. What is wrong?',
          ['The WAF is blocking the health probe', 'The health probe/backend setting points at the wrong protocol/port (HTTPS 443 vs HTTP 80), so the gateway marks backends unhealthy and returns 502', 'The public IP is not attached', 'The VNet is missing'], 1, '502 from Application Gateway usually means no healthy backend or a protocol mismatch talking to the backend (HTTP setting vs what listens, HTTPS root cert trust, or host header). Check Backend Health in the portal first.',
          { facts: [['Error', '502 on all requests'], ['Backend', 'HTTP :80'], ['Probe', 'HTTPS :443']], tab: 'AGW 502 every request' }),
        SC('App Service returns 503 during a traffic spike',
          'An App Service app returns HTTP 503 “Service Unavailable” for ~2 minutes during a flash sale. Metrics show CPU at 95%, requests queued, instance count unchanged. What is the best fix?',
          ['Enable Always On', 'The workers are saturated: configure autoscale (scale out on CPU/queue) with enough minimum instances, and scale up the plan if per-request CPU is high — 503 means the platform had no free worker to accept the request', 'Renew the TLS certificate', 'Add a custom domain'],
          1, '503 from App Service occurs when no worker can accept the request (overload, platform maintenance, or app stopped). Answer: capacity planning + autoscale + optimizing the hot path. Always On solves idle unload (slow first request), not overload.',
          { facts: [['Error', '503 during spike'], ['CPU', '95%'], ['Instances', 'flat (no autoscale)']], tab: 'App Service 503 at peak' }),
        SC('Front Door / App Gateway returns 504 on one slow endpoint',
          'Users get 504 Gateway Timeout on POST /api/reports (a heavy report), while other endpoints respond quickly. Backend logs show the report takes 95 seconds; the gateway’s response timeout is 30 seconds. What is the right approach?',
          ['Increase timeout to 10 minutes and keep synchronous', '504 means the gateway gave up waiting for the backend: make the report asynchronous (202 Accepted + job ID + polling/webhook) or optimize it; raising the timeout only slightly may be a stopgap but ties up connections', 'Switch TLS to 1.3', 'Disable health probes'],
          1, '504 is a timeout between gateway and backend. Long-running work should be offloaded to a queue/background job with progress polling, so the HTTP request finishes in time. Tune timeouts only alongside that redesign.',
          { facts: [['Error', '504 on POST /api/reports'], ['Backend time', '95 s'], ['Gateway timeout', '30 s']], tab: '504 on slow report' }),
      ],
    },
    {
      title: 'SNAT port exhaustion',
      hook: 'Intermittent outbound timeouts at peak: too many connections share too few SNAT ports. Tune the knobs and watch the utilisation drop below the safe line.',
      engine: 'calc',
      tags: ['snat', 'outbound', 'app service'],
      controls: [
        RG('insts', 'Outbound instances / nodes', 1, 60, 1, 10),
        RG('ports', 'SNAT ports available per instance', 128, 64000, 64, 128, ' ports'),
        RG('conn', 'New outbound connections per instance per minute', 10, 2000, 10, 180, ' /min'),
        RG('idle', 'Connection idle timeout before port reuse (s)', 60, 2400, 60, 240, ' s'),
      ],
      mission: {
        text: 'Bring SNAT port utilisation under 70% for 10 instances that open 180 connections/min each, keeping the idle timeout at 240 s — without adding instances.',
        check: (v, out) => out.util <= 0.7 && v.idle === 240 && v.insts <= 10,
      },
      compute(v) {
        const held = Math.ceil(Number(v.conn) * (v.idle / 60) * 1.5); // concurrency estimate
        const util = held / v.ports;
        const ok = util <= 1;
        const safe = util <= 0.7;
        return {
          ok, util, held,
          stats: [
            { label: 'Ports needed per instance', value: held.toLocaleString(), sub: `${v.conn}/min × ${v.idle / 60} min × 1.5 burst`, tone: ok ? '' : 'bad' },
            { label: 'Ports available', value: Number(v.ports).toLocaleString(), sub: 'per instance (App Service default 128, or add public IPs / NAT Gateway)' },
            { label: 'Utilisation', value: `${Math.round(util * 100)}%`, sub: safe ? 'healthy headroom' : ok ? 'tight — spikes will fail' : 'exhaustion: new connections wait/fail', tone: util > 1 ? 'bad' : safe ? 'ok' : 'warn' },
            { label: 'Instances', value: v.insts, sub: 'more instances = more ports in total' },
          ],
          verdict: { ok: safe, title: util > 1 ? 'SNAT port exhaustion' : safe ? 'Healthy outbound capacity' : 'Above the 70% safety line', text: util > 1 ? 'Connections will queue and time out intermittently (often “connection timed out” after 4–21 minutes). Add outbound capacity: more instances, more outbound IPs / NAT Gateway, shorter idle timeout, or connection reuse (HTTP keep-alive / pooling) in the app.' : safe ? 'Utilisation is comfortably below 70%. Good practices still apply: reuse connections, set a sensible idle timeout, and keep an eye on the SNAT connection count metric.' : 'It works until a burst or a slow dependency holds ports longer. Reduce idle timeout, reuse connections (keep-alive pooling), add outbound IPs or a NAT Gateway.' },
          vizHtml: bars([['Ports needed per instance', held, Math.max(held, v.ports), util > 1 ? 'bad' : safe ? 'ok' : 'warn', held.toLocaleString()], ['Ports available per instance', v.ports, Math.max(held, v.ports), 'info', Number(v.ports).toLocaleString()]]),
          inspNote: 'Classic SNAT exhaustion symptom: outbound calls fail after several minutes with timeouts, while inbound requests work. Look at the “SNAT connection count” / “Socket connections” metrics.',
        };
      },
      explain: 'Outbound connections from App Service (without VNet integration/NAT Gateway) or from VMs behind a Load Balancer outbound rule share a pool of SNAT ports. Each port can serve one connection to one destination at a time and is held until the connection closes or idles out. Long idle timeouts, chatty apps that open a new TCP connection per request, and many instances behind few outbound IPs exhaust the pool. Fixes: connection reuse (HTTP keep-alive, pooling DB connections), shorter idle timeouts, more outbound IPs or a NAT Gateway, scale out.',
      q: Q('Why does SNAT exhaustion often look like random timeouts after several minutes, while new inbound requests are fine?', ['Because inbound uses the same ports', 'Outbound connections have to wait for a free SNAT port; retries can hang for minutes before failing, while inbound traffic uses different paths', 'Because DNS stops resolving', 'Because TLS certificates expire'], 1, 'Inbound and outbound port pools are separate. When the outbound pool is exhausted, new connections queue or fail after retries/timeouts, which looks like intermittent outbound slowness.'),
    },
    {
      title: 'CPU, memory and disk bottlenecks',
      hook: 'Three slow incidents, three resources: CPU saturation, memory pressure, and disk I/O capped by the VM size. Find the bottleneck with evidence.',
      engine: 'quiz',
      tags: ['cpu', 'memory', 'disk', 'performance'],
      scenarios: [
        SC('CPU at 100% after a memory upgrade',
          'A VM with 4 vCPU and 16 GB RAM runs a Java service at 70–100% CPU after its heap was raised from 4 GB to 10 GB. GC logs show long stop-the-world pauses. Host CPU metrics show 100%. What is the bottleneck?',
          ['The disk is too slow', 'CPU saturation worsened by more GC threads and larger heap work; the VM is CPU-bound — add vCPUs (vertical scale) and tune the heap/GC (e.g. use G1/ZGC, cap GC threads)', 'The network is congested', 'The TLS handshake is slow'],
          1, 'More heap means more garbage collection work. Check CPU usage breakdown and GC logs: if CPU is pinned by GC, scale up vCPU, right-size the heap, and choose a collector suited to latency. Resizing memory without CPU caused the problem.',
          { facts: [['Change', 'heap 4 GB → 10 GB'], ['CPU', '100%'], ['GC', 'long pauses']], tab: 'CPU pinned by GC' }),
        SC('VM becomes unresponsive every afternoon, memory at 99%',
          'A Windows VM serving IIS slows to a crawl every afternoon. Memory metrics climb steadily from morning and stay at 99% until the nightly reboot. CPU is low. What is the most likely issue?',
          ['A memory leak or missing cache limits in the application/system — investigate top processes (w3wp worker, third-party agents), configure memory limits/recycling, or add RAM if the working set legitimately grew; check commit charge and available memory, not just “cached”', 'The disk is full', 'The NSG is blocking traffic', 'DNS is slow'],
          1, 'A monotonic memory climb to 99% with low CPU is the classic leak/working-set growth pattern. Use Perf Mon / Azure Monitor memory metrics (available MBytes, committed bytes, pool nonpaged), identify the growing process, set recycling/limits or fix the leak.',
          { facts: [['Pattern', 'memory climbs → 99% daily'], ['CPU', 'low'], ['Fix so far', 'nightly reboot']], tab: 'Memory climbs daily' }),
        SC('Database VM disk latency high although premium disks are attached',
          'A D4s_v5 VM has 3 × P30 Premium SSD data disks striped for a database. Metrics show disk latency above 50 ms and IOPS capped around 6,400 even under heavier demand, while the disks themselves report they are not saturated. What is the limit?',
          ['The storage account replication', 'The VM size caps uncached/cached IOPS and throughput: D4s_v5 supports far fewer IOPS than the stripe can deliver (and per-disk VM limits apply) — scale up the VM series/size or spread disks/workload across more VMs', 'The NSG is throttling storage traffic', 'Premium SSD does not support striping'],
          1, 'VM sizes have their own cached/uncached IOPS and throughput ceilings. Read the VM size’s storage limits and compare with the stripe’s theoretical performance; if the VM caps first, scaling the VM (or using a storage-optimised series like Lsv3/Ebsv5) is required.',
          { facts: [['Disks', '3 × P30 striped'], ['Disk-reported load', 'not saturated'], ['VM', 'D4s_v5']], tab: 'Disk capped by VM size' }),
      ],
    },
    {
      title: 'Kubernetes CrashLoopBackOff',
      hook: 'The pod starts, exits, and the kubelet restarts it with growing backoff. Follow the diagnosis: describe → previous logs → fix the cause → watch a new rollout succeed.',
      engine: 'flow',
      tags: ['aks', 'crashloopbackoff', 'pods'],
      nodes: [
        N('pod', 'Pod orders-7f9c', 'pod', 0, 0, 'status: CrashLoopBackOff · restarts 6'),
        N('desc', 'kubectl describe pod', 'eye', 1, 0, 'events + last state + exit code'),
        N('logs', 'kubectl logs --previous', 'terminal', 1, 1, 'app error before crash'),
        N('cause', 'Cause found', 'stop', 2, 1, 'missing env var / bad config / OOMKilled'),
        N('fix', 'Fix + rollout', 'ok', 3, 1, 'new ReplicaSet → Running'),
      ],
      edges: [E('pod', 'desc'), E('pod', 'logs'), E('desc', 'cause'), E('logs', 'cause'), E('cause', 'fix')],
      steps: [
        S('Describe the pod for events and exit reason', 'INSPECT', 'kubectl describe pod shows the container’s Last State: exit code, reason (Error, OOMKilled, Completed) and Events (Back-off restarting failed container, FailedMount, FailedScheduling). Exit code 137 = SIGKILL often OOMKilled; exit 1 = app error; exit 0 with restart = job-like process that ended.', {
          at: 'desc', pkt: 'Last State: Terminated · Exit Code 1 · Reason Error', ok: ['pod', 'desc'], kv: [['Restarts', '6 · backoff 10s → 20s → 40s … up to 5 min'], ['Exit 1', 'application error (config, startup dependency)'], ['Exit 137', 'OOMKilled — memory limit too low or leak'], ['Events', 'FailedMount, FailedScheduling, Back-off restarting']],
          code: { title: 'First three commands', lang: 'Bash', text: `kubectl get pods -n shop -w\nkubectl describe pod orders-7f9c-abcde -n shop\nkubectl logs orders-7f9c-abcde -n shop --previous --tail=100` },
        }),
        S('Read the previous container’s logs', 'LOGS', 'kubectl logs --previous shows output from the crashed instance (not the current one that has not produced logs yet). Typical lines: missing environment variable, cannot connect to database (wrong endpoint/DNS/credentials), migration failure, panic stack trace.', {
          at: 'logs', pkt: 'FATAL: required environment variable DB_HOST is missing', ok: ['pod', 'logs'], kv: [['--previous', 'logs from the last terminated instance'], ['No logs at all?', 'entrypoint wrong, image crash, or OOMKilled before logging'], ['Sidecar logs', 'kubectl logs pod -c sidecar'], ['Events vs logs', 'events = kubelet/scheduler view, logs = app view']],
        }),
        S('Fix the cause and verify convergence', 'RESOLVE', 'Fix the ConfigMap/Secret reference or env var (or raise memory limits for OOM), update the Deployment — a new ReplicaSet rolls out. Watch kubectl rollout status; if the new pods become Running and Ready, the old CrashLoop pods disappear. Add readiness/liveness probes so bad pods never receive traffic.', {
          at: 'fix', pkt: 'rollout ✓ · pods Running 3/3 · restarts 0', ok: ['desc', 'logs', 'cause', 'fix'], kv: [['Fix', 'ConfigMap key DB_HOST or envFrom reference corrected'], ['Rollout', 'kubectl rollout status deploy/orders'], ['Prevent', 'startupProbe + readinessProbe + livenessProbe'], ['History', 'kubectl rollout history / undo if needed']],
        }),
      ],
      q: Q('A pod shows CrashLoopBackOff and kubectl logs (without --previous) returns “previous terminated container not found” or only shows logs from a container that is waiting. What should you run?', ['kubectl delete pod', 'kubectl logs <pod> --previous (and kubectl describe pod to see whether the container ever started, e.g. CreateContainerConfigError or OOMKilled)', 'kubectl scale deployment to 0', 'kubectl drain the node'], 1, 'When a container is in backoff, the current instance may be waiting, not running. --previous shows the last crashed instance; describe reveals config/OOM errors that never produced logs.'),
    },
    {
      title: 'Azure API throttling',
      hook: 'Deployments or scripts suddenly fail with 429 Too Many Requests. Understand quotas vs throttling, honour Retry-After, and see why the same request succeeds on retry.',
      engine: 'flow',
      tags: ['throttling', '429', 'limits'],
      nodes: [
        N('cli', 'Script / pipeline / app', 'terminal', 0, 0, 'loops over 500 resources'),
        N('api', 'Azure Resource Manager / service API', 'entra', 1, 0, 'subscription + tenant rate limits'),
        N('429', 'HTTP 429 Too Many Requests', 'stop', 2, 0, 'Retry-After: 30 s header'),
        N('wait', 'Backoff + retry', 'clock', 2, 1, 'sleep Retry-After, exponential backoff'),
        N('ok', 'Request succeeds', 'ok', 3, 1, 'throttling is temporary'),
      ],
      edges: [E('cli', 'api'), E('api', '429'), E('429', 'wait'), E('wait', 'cli'), E('wait', 'ok')],
      steps: [
        S('Hit the rate limit', 'THROTTLE', 'Azure Resource Manager enforces per-subscription and per-tenant read/write limits (for example ~12,000 reads and 1,200 writes per hour per subscription, with burst allowances; data-plane services have their own limits). Bursts of parallel calls return HTTP 429 with a Retry-After header, or 503 for some services.', {
          at: '429', pkt: '429 · Retry-After: 30', pktTone: 'bad', bad: ['429'], ok: ['cli', 'api'], kv: [['Status', '429 Too Many Requests (sometimes 503)'], ['Header', 'Retry-After (seconds)'], ['Scope', 'per subscription + tenant, per read/write category, per service'], ['Not the same as', 'quota limits (resource counts) — those return 409/400 quota exceeded']],
        }),
        S('Back off and retry', 'RETRY', 'Well-behaved clients read Retry-After, wait, and retry with exponential backoff and jitter. Azure SDKs, Bicep/ARM deployments and az CLI do this automatically; custom scripts and HTTP calls must implement it. Reduce concurrency and request only what you need (server-side filtering, paging).', {
          at: 'wait', pkt: 'sleep 30 s → retry #1', ok: ['429', 'wait', 'cli'], kv: [['Respect', 'Retry-After header first'], ['Backoff', 'exponential + jitter for subsequent retries'], ['Concurrency', 'limit parallelism (e.g. 4–8) in scripts'], ['Efficiency', 'use Resource Graph for bulk inventory instead of per-resource GETs']],
          code: { title: 'Retry pattern (pseudocode)', lang: 'Bash', text: `retry=0\nuntil [ $retry -ge 6 ]; do\n  code=$(curl -s -o out.json -w "%{http_code}" "$URL")\n  [ "$code" != "429" ] && break\n  wait=$(curl -sI "$URL" | awk -F': ' 'tolower($1)==\"retry-after\"{print $2}' | tr -d '\\r')\n  [ -z "$wait" ] && wait=$((2 ** retry)); sleep "$wait"\n  retry=$((retry + 1))\ndone` },
        }),
        S('Succeed and prevent repeat throttling', 'RESOLVE', 'After the wait the call succeeds. To avoid throttling: batch with deployment templates/Bicep, cache responses, ask for delta changes (change tracking / Resource Graph), paginate with skipToken, spread automation across time, and monitor the throttled requests metric (e.g. ARM throttled requests) with alerts.', {
          at: 'ok', pkt: '200 OK · retry #1 ✓', ok: ['api', 'wait', 'ok'], kv: [['Bulk work', 'ARM deployment loops, Resource Graph, batch APIs'], ['Paging', 'follow nextLink / skipToken instead of large top values'], ['Monitor', 'ARM throttled requests / service-specific throttling metrics'], ['Design', 'idempotent retries — a retried PUT is safe, a retried POST may duplicate']],
        }),
      ],
      q: Q('Which response header should a client honour before retrying a throttled (429) Azure API call?', ['Content-Length', 'Retry-After', 'ETag', 'Location'], 1, 'Retry-After tells the client how many seconds to wait before retrying. SDKs and ARM deployments handle it automatically.'),
    },
    {
      title: 'Production incident investigation',
      hook: 'It is 02:14 and checkout is down. A disciplined incident flow: detect → assess impact → mitigate → find root cause → learn. Follow one incident end to end.',
      engine: 'flow',
      tags: ['incident', 'on-call', 'postmortem'],
      nodes: [
        N('alert', 'Alert + page', 'bolt', 0, 0, 'Sev 1: checkout success < 95%'),
        N('triage', 'Triage + declare incident', 'flag', 1, 0, 'incident commander · channel · status page'),
        N('mitigate', 'Mitigate', 'shield', 2, 0, 'roll back · fail over · scale'),
        N('rca', 'Root cause', 'eye', 2, 1, 'traces · logs · recent changes'),
        N('learn', 'Postmortem + actions', 'ok', 3, 1, 'blameless · owners · dates'),
      ],
      edges: [E('alert', 'triage'), E('triage', 'mitigate'), E('triage', 'rca'), E('mitigate', 'learn'), E('rca', 'learn')],
      steps: [
        S('Detect, declare, communicate', 'DETECT', 'An alert fires (synthetic checkout success rate drops below SLO). The on-call engineer acknowledges, confirms user impact with dashboards/ synthetic tests, declares an incident with a severity, opens a single incident channel, names an incident commander, and posts the first status update with impact and next update time.', {
          at: 'triage', pkt: 'INC-2041 · Sev 1 · checkout errors 14%', ok: ['alert', 'triage'], kv: [['Impact', 'checkout failing for ~14% of users since 02:10 UTC'], ['Roles', 'IC, ops lead, comms lead'], ['Comms', 'status page + support + stakeholders every 15 min'], ['Log', 'timeline started in the incident channel']],
        }),
        S('Mitigate first — stop the bleeding', 'MITIGATE', 'Mitigation restores service even before root cause is fully known: roll back the latest deployment (slot swap / Front Door weight), fail over to the secondary region, scale out, or disable the failing feature flag. Here a deploy at 02:07 correlates with the errors → roll back.', {
          at: 'mitigate', pkt: 'rollback v1.5 → v1.4 ✓ errors back to 0.3%', ok: ['alert', 'triage', 'mitigate'], kv: [['Correlation', 'deploy at 02:07, alert 02:10'], ['Action', 'rollback to previous known-good version'], ['Verify', 'synthetic checkout + error rate normal for 10 min'], ['Resolve', 'close incident when SLO is restored; schedule RCA']],
        }),
        S('Find root cause with evidence', 'RCA', 'With service stable, investigate: traces show the new version added a synchronous call to a third-party tax API with no timeout/circuit breaker; when that dependency slowed, threads exhausted. Confirm with logs, metrics, diffs — not guesses. Distinguish trigger (deploy) from root cause (missing timeout/retry isolation).', {
          at: 'rca', pkt: 'span: POST tax-api 8.2 s · no timeout', ok: ['triage', 'mitigate', 'rca'], kv: [['Evidence', 'App Insights traces, deployment diff, dependency latency'], ['Trigger vs cause', 'deploy vs missing timeout/circuit breaker'], ['5 whys', 'why → why → why until a system condition'], ['Blameless', 'ask what made the error easy, not who made it']],
        }),
        S('Postmortem and systemic fixes', 'LEARN', 'Write a blameless postmortem: timeline, impact, trigger, root cause, what went well/poorly, and action items with owners and due dates (add timeout + circuit breaker, canary all releases with automatic rollback, alert on dependency latency, improve runbook). Track actions to completion and share the learnings.', {
          at: 'learn', pkt: 'action items: 5 · owners assigned', ok: ['mitigate', 'rca', 'learn', 'triage'], kv: [['Actions', 'code timeout/circuit breaker; automated canary rollback; dependency SLO alert'], ['Follow-up', 'review in 2 weeks; verify actions shipped'], ['Metrics', 'MTTD 3 min · MTTM 8 min · MTTR 22 min'], ['Culture', 'blameless, learning-focused, transparent']],
          code: { title: 'Postmortem skeleton', lang: 'YAML', text: `# Postmortem: INC-2041 Checkout errors after v1.5 deploy\n## Summary      (1-2 sentences: impact, duration, cause)\n## Timeline     (UTC timestamps: alert, declared, mitigations, resolved)\n## Impact       (users, revenue, SLO burn)\n## Root cause   (third-party call without timeout/circuit breaker)\n## What went well / what went poorly\n## Action items (owner, due date, ticket)` },
        }),
      ],
      q: Q('During an active Sev 1 incident, what should the team prioritise first?', ['Finding the complete root cause before acting', 'Mitigating user impact (rollback, failover, feature flag) while gathering evidence, then doing root cause analysis once service is restored', 'Writing the postmortem', 'Updating all dependencies'], 1, 'Mitigate first to restore service. Preserve evidence (logs, metrics, diffs) during mitigation, then investigate root cause thoroughly once impact has stopped.'),
    },
  ],
};
