import { N, E, Z, S, Q, SC, F, RG, TG, blocks, bars, note } from './dsl.js';

const VM_FAMILY = {
  B: { name: 'Bsv2 · burstable', ram: 4, tone: 'warn', note: 'Credits for bursts; sustained CPU above the baseline drains them.' },
  D: { name: 'Dsv5 · general purpose', ram: 4, tone: 'ok', note: 'Balanced vCPU:memory for web, app and most enterprise workloads.' },
  F: { name: 'Fsv2 · compute optimised', ram: 2, tone: 'ok', note: 'High vCPU per GB — batch, gaming, analytics.' },
  E: { name: 'Esv5 · memory optimised', ram: 8, tone: 'ok', note: '8 GB per vCPU for in-memory databases and SAP-style apps.' },
  L: { name: 'Lsv3 · storage optimised', ram: 8, tone: 'info', note: 'High local NVMe throughput, not for HA across hosts.' },
};

export const m06 = {
  id: 'compute',
  title: 'Azure Virtual Machines & Compute',
  tone: 'blue',
  blurb: 'VM sizing, scale sets, availability sets and zones, proximity placement groups, images, Compute Gallery, Dedicated Hosts, extensions, Trusted Launch and VM recovery.',
  topics: [
    {
      title: 'VM sizing and performance optimization',
      hook: 'Every VM family trades vCPU, memory and throughput differently. Pick a family and size while the spec sheet updates live.',
      engine: 'calc',
      tags: ['vm', 'sizing'],
      controls: [
        F('family', 'VM family', [['B', 'Bsv2 · burstable'], ['D', 'Dsv5 · general purpose'], ['F', 'Fsv2 · compute optimised'], ['E', 'Esv5 · memory optimised'], ['L', 'Lsv3 · storage optimised']], 'B'),
        RG('vcpu', 'vCPUs', 2, 64, 2, 4),
        RG('cpu', 'Sustained average CPU %', 5, 100, 5, 35, '%'),
      ],
      mission: {
        text: 'A steady workload needs at least 8 vCPUs, 32 GB RAM and sustained CPU near 70%. Pick a family that will not run out of burst credits and has enough memory.',
        check: (v) => v.vcpu >= 8 && v.cpu >= 65 && v.family !== 'B' && v.vcpu * VM_FAMILY[v.family].ram >= 32,
      },
      compute(v) {
        const f = VM_FAMILY[v.family];
        const ram = v.vcpu * f.ram;
        const burst = v.family === 'B';
        const creditsOk = !burst || v.cpu <= 35;
        const tone = !creditsOk ? 'warn' : f.tone;
        return {
          stats: [
            { label: 'Family', value: f.name.split(' · ')[0], sub: f.name.split(' · ')[1] },
            { label: 'vCPU', value: v.vcpu, sub: `${Math.round(v.cpu)}% sustained load` },
            { label: 'Memory', value: `${ram}`, unit: 'GB', sub: `${f.ram} GB per vCPU`, tone: ram >= 32 ? 'ok' : '' },
            { label: 'CPU credits', value: burst ? (creditsOk ? 'OK' : 'Draining') : 'n/a', sub: burst ? (creditsOk ? 'below baseline — bank credits' : 'above baseline — credits run out') : 'no burst model', tone: burst ? (creditsOk ? 'ok' : 'bad') : '' },
          ],
          verdict: { ok: creditsOk && ram >= 4, title: burst ? (creditsOk ? 'Burstable fits' : 'Burstable is a trap here') : 'Fits the profile', text: burst ? (creditsOk ? f.note : 'Sustained CPU above the burst baseline spends credits faster than they accrue. Once they are gone, the VM is throttled hard. Move to D/E/F for steady load.') : f.note },
          vizHtml: blocks('WHAT THE FAMILY IS FOR', [[f.name, f.note, tone], [`${v.vcpu} vCPU · ${ram} GB`, `${Math.round(v.cpu)}% sustained CPU`, creditsOk ? 'info' : 'warn']]),
          inspNote: 'Sizing is a match between the workload profile (CPU, memory, disk, network) and the family ratio — not just the biggest number.',
        };
      },
      explain: 'A VM size fixes four things at once: vCPU count, memory, temporary disk and network/disk limits. Families are built around ratios — <b>B</b> is burstable and cheap until credits run dry, <b>D</b> is balanced, <b>F</b> favours compute, <b>E</b> adds memory, <b>L</b> adds fast local NVMe. Right-size using metrics (CPU, memory, disk IOPS), not guesses; check the size’s disk and NIC limits too, because a larger CPU does not always mean more IOPS.',
      code: { title: 'Right-size a VM', lang: 'Azure CLI', text: `az vm list-sizes -l westeurope --output table\naz vm resize -g rg-app -n app-vm --size Standard_D8s_v5\naz vm show -g rg-app -n app-vm --query "hardwareProfile.vmSize"`, hl: [2] },
      q: Q('Which family would you choose for a steady 80% CPU analytics batch job for 12 hours a day?', ['B-series burstable', 'F-series compute optimised', 'E-series memory optimised', 'The smallest available size'], 1, 'Sustained CPU is the enemy of burstable VMs. Compute-optimised F gives the most vCPU per GB for batch work.'),
    },
    {
      title: 'Virtual Machine Scale Sets (VMSS)',
      hook: 'A scale set creates and deletes identical VM instances from one template. Drag the load and watch autoscale add or shed instances.',
      engine: 'calc',
      tags: ['vmss', 'autoscale'],
      controls: [
        RG('load', 'Incoming load (requests / s)', 100, 6000, 100, 1500),
        RG('per', 'Requests each instance handles', 50, 600, 50, 200),
        F('mode', 'Scaling policy', [['auto', 'Autoscale on target CPU'], ['manual', 'Manual instance count']], 'auto'),
        RG('min', 'Minimum instances', 1, 12, 1, 2),
        RG('max', 'Maximum instances', 1, 20, 1, 10),
      ],
      mission: {
        text: 'Serve at least 3,000 requests/s in autoscale mode, stay within a maximum of 12 instances, and keep 20% headroom at peak.',
        check: (v, out) => v.mode === 'auto' && out.ok && v.max <= 12 && out.headroom >= 0.2 && v.load >= 3000,
      },
      compute(v) {
        const need = Math.ceil(v.load / v.per);
        const manual = v.mode === 'manual';
        const inst = manual ? v.min : Math.min(v.max, Math.max(v.min, need));
        const capacity = inst * v.per;
        const ok = capacity >= v.load;
        const headroom = (capacity - v.load) / Math.max(1, v.load);
        return {
          ok, headroom,
          stats: [
            { label: 'Instances needed', value: need, sub: `ceil(${v.load} ÷ ${v.per})` },
            { label: 'Instances running', value: inst, sub: manual ? `manual: fixed at min (${v.min})` : `autoscale: clamped to [${v.min}, ${v.max}]`, tone: ok ? 'ok' : 'bad' },
            { label: 'Capacity', value: `${capacity.toLocaleString()}`, unit: 'req/s', sub: `${inst} × ${v.per}` },
            { label: 'Headroom', value: `${Math.round(headroom * 100)}%`, sub: ok ? (headroom >= 0.2 ? 'healthy buffer' : 'too thin for spikes') : 'overloaded — requests fail', tone: !ok ? 'bad' : headroom >= 0.2 ? 'ok' : 'warn' },
          ],
          verdict: { ok, title: ok ? (headroom >= 0.2 ? 'Comfortably serving' : 'Serving, but no safety margin') : 'Overloaded', text: ok ? (headroom >= 0.2 ? 'Autoscale can absorb a sudden burst by adding instances up to max.' : 'Any spike above the current capacity will fail until autoscale reacts. Lower requests-per-instance or raise max.') : manual ? 'Manual mode keeps the instance count fixed, so load above capacity fails. Switch to autoscale or add instances.' : 'Demand exceeds max instances × per-instance capacity. Raise max, increase capacity per instance, or spread across regions.' },
          vizHtml: bars([['Load', v.load, Math.max(v.load, capacity), ok ? 'ok' : 'bad', `${v.load.toLocaleString()} req/s`], ['Capacity', capacity, Math.max(v.load, capacity), 'info', `${capacity.toLocaleString()} req/s`]]),
          inspNote: 'Autoscale compares a metric (CPU, queue length, custom) with thresholds and adds or removes instances between min and max.',
        };
      },
      explain: 'A Virtual Machine Scale Set is a group of identical VMs built from one model — image, size, networking, extensions. Autoscale rules watch a metric (target CPU, load balancer requests, queue depth) and change the instance count between a minimum and maximum. With autoscale on, instances are added during spikes and removed when idle, and you pay only for what runs. Pair scale sets with a load balancer or Application Gateway so traffic reaches every instance.',
      q: Q('Autoscale says: scale out when average CPU > 70% for 10 minutes, scale in when < 30%. Load jumps instantly. What happens?', ['New instances appear instantly', 'There is a short lag: the cool-down window plus VM boot time, so keep headroom or use predictive/burst capacity', 'Autoscale adds instances only at night', 'Nothing — autoscale only scales in'], 1, 'Autoscale reacts after the window and new VMs need time to boot and warm up. Capacity planning still matters.'),
    },
    {
      title: 'Availability Sets and Zones',
      hook: 'Three ways to run two VMs: nowhere special (99.9%), an availability set in one datacenter (99.95%), or availability zones across datacenters (99.99%).',
      engine: 'flow',
      caseLabel: 'Availability set · one datacenter',
      tags: ['availability', 'sla', 'zones'],
      nodes: [
        N('dc', 'Region · West Europe', 'region', 0, 1, ''),
        N('fd0', 'Rack FD0', 'host', 1, 0, 'power + network A'),
        N('fd1', 'Rack FD1', 'host', 1, 2, 'power + network B'),
        N('vm1', 'vm-1', 'vm', 2, 0, '10.0.1.4'),
        N('vm2', 'vm-2', 'vm', 2, 2, '10.0.1.5'),
      ],
      edges: [E('dc', 'fd0'), E('dc', 'fd1'), E('fd0', 'vm1'), E('fd1', 'vm2')],
      zones: [Z('ONE DATACENTER', 1, 0, 2, 2, 'blue')],
      steps: [
        S('Fault domains are separate racks', 'CONCEPT', 'An availability set spreads VMs across fault domains (separate power and network) and update domains (separate maintenance batches). Here vm-1 is in FD0 and vm-2 in FD1.', {
          at: 'fd0', ok: ['dc', 'fd0', 'fd1', 'vm1', 'vm2'], kv: [['Fault domains', '2 (up to 3)'], ['Update domains', 'up to 20'], ['Placement', 'one datacenter'], ['SLA', '99.95%']],
        }),
        S('A rack fails — one VM survives', 'FAILOVER', 'If rack FD0 loses power, vm-1 goes down but vm-2 keeps serving. The set protects against hardware and maintenance inside a single datacenter, not against a datacenter failure.', {
          at: 'vm2', pkt: 'traffic → vm-2', pktTone: 'warn', bad: ['fd0', 'vm1'], ok: ['dc', 'fd1', 'vm2'], badges: { vm1: 'rack down', vm2: 'serving' }, kv: [['Blast radius', 'one rack'], ['RTO', 'minutes (LB removes unhealthy VM)'], ['Datacenter loss', 'not covered']],
        }),
      ],
      cases: [
        {
          label: 'Availability zones · 99.99%',
          hook: 'Spread the VMs across physically separate datacenters in the same region.',
          nodes: [
            N('region', 'Region · West Europe', 'region', 0, 1, '3 zones'),
            N('z1', 'Zone 1', 'region', 1, 0, 'datacenter A'),
            N('z2', 'Zone 2', 'region', 1, 2, 'datacenter B'),
            N('vm1', 'vm-1', 'vm', 2, 0, '10.0.1.4'),
            N('vm2', 'vm-2', 'vm', 2, 2, '10.0.1.5'),
          ],
          edges: [E('region', 'z1'), E('region', 'z2'), E('z1', 'vm1'), E('z2', 'vm2')],
          steps: [
            S('Each VM in its own zone', 'CONCEPT', 'Zones are separate datacenters with independent power, cooling and networking. Putting vm-1 in zone 1 and vm-2 in zone 2 gives a 99.99% SLA for multi-zone deployments; zone-redundant services (LB, App Gateway, AKS) span zones automatically.', {
              at: 'z1', ok: ['region', 'z1', 'z2', 'vm1', 'vm2'], kv: [['Zones', '1 and 2 (of 3)'], ['Datacenter failure', 'survived'], ['SLA', '99.99% multi-zone'], ['Latency', '~1–2 ms between zones']],
            }),
            S('A whole datacenter fails', 'FAILOVER', 'Zone 1 goes dark. vm-1 is gone, vm-2 keeps serving in zone 2, and a zone-redundant load balancer or Application Gateway already routes around it. Data must be replicated (ZRS storage, geo-replicated DB) for this to be a real DR story.', {
              at: 'vm2', pkt: 'traffic → vm-2 (zone 2)', pktTone: 'warn', bad: ['z1', 'vm1'], ok: ['region', 'z2', 'vm2'], badges: { z1: 'datacenter down', vm2: 'serving' }, kv: [['Data', 'must use ZRS / zone-redundant DB'], ['Dependency', 'zone-redundant public IP / LB'], ['Cost', 'cross-zone traffic charged']],
              code: { title: 'VM in a zone', lang: 'Azure CLI', text: `az vm create -g rg-app -n vm-1 \\\n  --image Ubuntu2204 --size Standard_D2s_v5 \\\n  --zone 1 --vnet-name vnet-app --subnet snet-app\naz vm create -g rg-app -n vm-2 \\\n  --image Ubuntu2204 --size Standard_D2s_v5 \\\n  --zone 2 --vnet-name vnet-app --subnet snet-app`, hl: [3, 7] },
            }),
          ],
        },
        {
          label: 'Single VM · 99.9%',
          hook: 'One VM, one rack, one SLA. Fine for dev — not for production.',
          steps: [
            S('No redundancy at all', 'PROBLEM', 'A single VM has a 99.9% SLA (~43 minutes of downtime a month allowed) and a single point of failure: host, rack, disk or update. Availability sets need at least two VMs in matching configurations.', {
              at: 'vm1', pkt: 'traffic → vm-1', bad: ['vm1'], ok: ['dc'], badges: { vm1: 'single point of failure' }, kv: [['SLA', '99.9%'], ['Maintenance', 'reboots hit the only VM'], ['Fix', 'two VMs behind a load balancer']],
            }),
          ],
        },
      ],
      q: Q('Which setup gives a 99.99% SLA for two VMs behind a load balancer?', ['Both VMs in one availability set', 'The VMs placed in two different availability zones with a zone-redundant load balancer', 'Two VMs in the same subnet', 'One larger VM'], 1, 'Multi-zone deployments reach 99.99%; availability sets cover a single datacenter at 99.95%.'),
    },
    {
      title: 'Proximity Placement Groups',
      hook: 'Need single-digit-millisecond latency between VMs? A proximity placement group tells Azure to keep them physically close.',
      engine: 'flow',
      caseLabel: 'With a proximity placement group',
      tags: ['latency', 'ppg'],
      nodes: [
        N('ppg', 'Proximity placement group', 'target', 1, 1, 'same datacenter fabric'),
        N('vm1', 'app-vm', 'vm', 0, 1, '10.0.1.4'),
        N('vm2', 'db-vm', 'vm', 2, 1, '10.0.2.5'),
        N('dc', 'Region', 'region', 1, 2, 'co-located racks'),
      ],
      edges: [E('vm1', 'ppg'), E('ppg', 'vm2'), E('dc', 'ppg')],
      steps: [
        S('Co-location, not a network feature', 'CONCEPT', 'A proximity placement group (PPG) is a placement constraint: VMs, scale sets and availability sets in it are placed in the same datacenter to minimise network distance. It changes nothing about IP addressing or routing.', {
          at: 'ppg', ok: ['ppg', 'vm1', 'vm2', 'dc'], kv: [['Effect', 'physical proximity'], ['Used by', 'VMs, VMSS, availability sets, AKS node pools'], ['Latency', 'often sub-2 ms'], ['SLA', 'unchanged']],
        }),
        S('The round trip stays short', 'RESULT', 'app-vm and db-vm sit close enough that chatty request/response traffic stays at single-digit or sub-2 ms latency. Ideal for SAP, high-frequency trading or tightly coupled N-tier apps.', {
          at: 'vm2', pkt: '10.0.1.4 ↔ 10.0.2.5', ok: ['vm1', 'ppg', 'vm2', 'dc'], kv: [['Benefit', 'lowest cross-VM latency in Azure'], ['Cost', 'slightly higher allocation failures / less flexibility']],
          code: { title: 'Create VMs in a PPG', lang: 'Azure CLI', text: `az ppg create -g rg-app -n ppg-app --location westeurope\n\naz vm create -g rg-app -n app-vm \\\n  --image Ubuntu2204 --size Standard_D2s_v5 \\\n  --ppg ppg-app --vnet-name vnet-app --subnet snet-app`, hl: [1, 6] },
        }),
      ],
      cases: [
        {
          label: 'Without a PPG',
          hook: 'The platform may spread the VMs across datacenters for capacity.',
          nodes: [
            N('vm1', 'app-vm', 'vm', 0, 0, 'datacenter A'),
            N('vm2', 'db-vm', 'vm', 2, 2, 'datacenter B'),
            N('dcA', 'Fabric A', 'region', 1, 0, ''),
            N('dcB', 'Fabric B', 'region', 1, 2, ''),
          ],
          edges: [E('vm1', 'dcA'), E('vm2', 'dcB')],
          steps: [
            S('Placement is up to the platform', 'PROBLEM', 'Without a PPG, Azure may place the two VMs in different datacenter fabrics within the region. Latency is still low — typically 1–3 ms — but chatty synchronous calls can add up and jitter is higher.', {
              at: 'vm2', pkt: '10.0.1.4 ↔ 10.0.2.5', ok: ['vm1', 'vm2', 'dcA', 'dcB'], warn: ['dcA', 'dcB'], callout: { at: 'dcB', text: 'extra network hop between fabrics', tone: 'warn' }, kv: [['Typical latency', '1–3 ms, more jitter'], ['Placement', 'platform decides'], ['Fix when latency-sensitive', 'use a PPG']],
            }),
          ],
        },
      ],
      q: Q('Which statement about Proximity Placement Groups is true?', ['They put VMs in the same subnet automatically', 'They co-locate resources physically to reduce latency but do not change the SLA', 'They spread VMs across zones', 'They increase the SLA to 99.99%'], 1, 'PPGs influence physical placement for latency; SLA and networking are unchanged.'),
    },
    {
      title: 'Custom VM images',
      hook: 'Build and harden one VM, generalize it, capture it as an image — then every new VM boots ready in seconds.',
      engine: 'flow',
      tags: ['image', 'sysprep'],
      nodes: [
        N('vm', 'golden-vm', 'vm', 0, 0, 'hardened + software installed'),
        N('gen', 'Generalize', 'scale', 0, 1, 'sysprep / waagent -deprovision'),
        N('img', 'Managed image', 'image', 1, 1, 'captured template'),
        N('new1', 'new-vm-1', 'vm', 2, 0, 'boots customized'),
        N('new2', 'new-vm-2', 'vm', 2, 2, 'boots customized'),
      ],
      edges: [E('vm', 'gen'), E('gen', 'img'), E('img', 'new1'), E('img', 'new2')],
      steps: [
        S('Prepare and generalize the source VM', 'SETUP', 'Install your stack, patch and harden the OS. Then generalize it: Windows <code>sysprep /generalize /oobe /shutdown</code>, Linux <code>waagent -deprovision+user</code>. This strips machine-specific identity so clones do not collide.', {
          at: 'gen', ok: ['vm', 'gen'], kv: [['Windows', 'sysprep /generalize /oobe /shutdown'], ['Linux', 'waagent -deprovision+user'], ['Why', 'unique SID, hostname, SSH host keys']],
        }),
        S('Capture the image', 'CAPTURE', 'Deallocate the VM and capture it into a managed image (or an Azure Compute Gallery image version). The image stores OS disks and data disks as templates.', {
          at: 'img', ok: ['gen', 'img'], kv: [['Result', 'managed image / gallery version'], ['Source VM', 'can be deleted after capture']],
          code: { title: 'Generalize + capture', lang: 'Azure CLI', text: `az vm deallocate -g rg-build -n golden-vm\naz vm generalize -g rg-build -n golden-vm\naz image create -g rg-build -n img-web \\\n  --source golden-vm --hyper-v-generation V2`, hl: [2, 3] },
        }),
        S('Every new VM starts pre-built', 'RESULT', 'New VMs boot from the image with your software already installed. Combine with cloud-init or Custom Script Extension for per-environment settings (hostname, config, secrets).', {
          at: 'new1', pkt: 'boot → ready in ~1 min', ok: ['img', 'new1', 'new2'], kv: [['Boot time', 'image + per-env config'], ['Scale', 'VMSS uses the same image'], ['Versioning', 'prefer Compute Gallery versions']],
        }),
      ],
      q: Q('Why must you generalize a VM before capturing it as an image?', ['To shrink the disk', 'To remove machine-specific identity so clones do not conflict', 'To enable accelerated networking', 'To make it boot faster'], 1, 'Generalizing (sysprep / waagent deprovision) removes unique host and security identifiers so every VM created from the image is unique.'),
    },
    {
      title: 'Azure Compute Gallery',
      hook: 'A private marketplace for your images: definitions, versions, region replication and sharing across tenants and subscriptions.',
      engine: 'flow',
      tags: ['compute gallery', 'image versions'],
      nodes: [
        N('gal', 'Compute Gallery', 'image', 0, 1, 'gal-contoso'),
        N('def', 'Image definition', 'layers', 1, 0, 'web / ubuntu / 22.04'),
        N('v1', 'Version 1.0.0', 'layers', 2, 0, 'replicated: EU, US'),
        N('v2', 'Version 1.1.0', 'layers', 2, 1, 'replicated: EU, US'),
        N('vm', 'VM / VMSS', 'vm', 3, 1, 'uses latest or pinned'),
      ],
      edges: [E('gal', 'def'), E('def', 'v1'), E('def', 'v2'), E('v1', 'vm'), E('v2', 'vm')],
      steps: [
        S('Gallery → definition → version', 'CONCEPT', 'A gallery holds image <b>definitions</b> (publisher, offer, SKU, OS type) and each definition holds <b>versions</b> (1.0.0, 1.1.0…). It is the versioned container for your images.', {
          at: 'def', ok: ['gal', 'def'], kv: [['Gallery', 'gal-contoso'], ['Definition', 'web · ubuntu · 22.04'], ['Versions', '1.0.0, 1.1.0']],
        }),
        S('Versions replicate to regions', 'REPLICATE', 'Each version is replicated to the regions you pick (West Europe, East US). VMs and scale sets then start from a local replica with no cross-region image copy delay.', {
          at: 'v2', ok: ['def', 'v2'], badges: { v2: 'replicated EU · US' }, kv: [['Regions', 'West Europe, East US'], ['Replica count', 'tunable per region'], ['Benefit', 'fast scale-out, regional resiliency']],
        }),
        S('Pin or follow latest', 'DEPLOY', 'Pipelines reference the gallery image: either a pinned version for reproducible builds, or <code>latest</code> for VMSS to pick up the newest hardened image on new instances.', {
          at: 'vm', pkt: 'version 1.1.0 → new-vm', ok: ['v2', 'vm'], kv: [['Pinned', 'reproducible deployments'], ['Latest', 'auto-upgraded new instances'], ['Share', 'RBAC, shared gallery, community gallery']],
          code: { title: 'Create version + use it', lang: 'Azure CLI', text: `az sig image-version create -g rg-images \\\n  --gallery-name galContoso --gallery-image-definition web-ubuntu \\\n  --gallery-image-version 1.1.0 \\\n  --image-version $IMAGE_ID \\\n  --target-regions westeurope eastus\n\naz vm create -g rg-app -n web-1 \\\n  --image "/subscriptions/.../galleries/galContoso/images/web-ubuntu/versions/latest"`, hl: [1, 6, 9] },
        }),
      ],
      q: Q('What does a Compute Gallery image definition describe?', ['A single VM size', 'The identity of the image (publisher, offer, SKU, OS) that versions belong to', 'A virtual network', 'A backup policy'], 1, 'A definition groups versions under one logical image identity; each version is a concrete image that can be replicated to regions.'),
    },
    {
      title: 'Dedicated Hosts',
      hook: 'When compliance says “no other customer on this server”, an Azure Dedicated Host gives you the whole physical machine.',
      engine: 'flow',
      tags: ['dedicated host', 'isolation'],
      nodes: [
        N('hg', 'Host group', 'layers', 0, 1, 'westeurope · zone 1'),
        N('host', 'Dedicated host', 'host', 1, 1, 'physical server · 64 vCPU'),
        N('vm1', 'vm-a', 'vm', 2, 0, '16 vCPU'),
        N('vm2', 'vm-b', 'vm', 2, 1, '16 vCPU'),
        N('vm3', 'vm-c', 'vm', 2, 2, '16 vCPU'),
      ],
      edges: [E('hg', 'host'), E('host', 'vm1'), E('host', 'vm2'), E('host', 'vm3')],
      zones: [Z('ISOLATED TO YOUR TENANT', 1, 0, 2, 2, 'blue')],
      steps: [
        S('A host is a physical server you rent', 'CONCEPT', 'A Dedicated Host is a physical server dedicated to your subscription. VMs you place on it share the machine only with your own workloads — no other tenant is hosted there.', {
          at: 'host', ok: ['hg', 'host'], kv: [['SKU', 'e.g. Dsv5-Type1 · 64 vCPU'], ['Capacity', 'slot-based — you see remaining vCPU'], ['Grouping', 'host group = hosts in one region/zone']],
        }),
        S('VMs are placed on your host', 'PLACE', 'You create VMs with a host reference (or let a host group pick). Here three 16-vCPU VMs land on the same physical machine, isolated from other customers.', {
          at: 'vm2', ok: ['host', 'vm1', 'vm2', 'vm3'], kv: [['Used', '48 of 64 vCPU'], ['Isolation', 'tenant-level, physical'], ['Licensing', 'Azure Hybrid Benefit eligible']],
        }),
        S('Maintenance control and compliance', 'RESULT', 'You choose when platform maintenance happens (maintenance window), and you can bring your own Windows Server / SQL Server licences. Use it for regulatory isolation, BYOL, or host-level licensing of software tied to sockets or cores.', {
          at: 'host', ok: ['hg', 'host', 'vm1', 'vm2', 'vm3'], kv: [['Maintenance', 'you schedule it'], ['BYOL', 'Windows/SQL by core'], ['HA', 'create hosts in pairs / host group across zones']],
          code: { title: 'Dedicated host', lang: 'Azure CLI', text: `az vm host group create -g rg-app -n hg-app \\\n  --platform-fault-domain-count 2\naz vm host create -g rg-app -n host-1 \\\n  --host-group hg-app --sku Dsv5-Type1 \\\n  --platform-fault-domain 0\naz vm create -g rg-app -n vm-a --host host-1 \\\n  --image Ubuntu2204 --size Standard_D16s_v5`, hl: [3, 6] },
        }),
      ],
      q: Q('Which workloads justify Azure Dedicated Hosts?', ['Any small web app to save cost', 'Compliance-driven physical isolation, BYOL licensing by core/socket, or host-level maintenance control', 'Stateless containers', 'When you need a public IP'], 1, 'Dedicated hosts cost more than shared VMs; they pay off for isolation requirements, per-core licensing and maintenance control.'),
    },
    {
      title: 'VM extensions and cloud-init',
      hook: 'VMs need configuration after boot: agents, scripts, certificates. cloud-init handles first boot; extensions manage the VM’s lifecycle.',
      engine: 'flow',
      tags: ['cloud-init', 'extensions'],
      nodes: [
        N('vm', 'New VM boots', 'vm', 0, 1, 'marketplace image'),
        N('ci', 'cloud-init', 'terminal', 1, 0, 'first boot only · Linux'),
        N('ext', 'VM extensions', 'layers', 1, 2, 'agents · scripts · certs'),
        N('ama', 'Azure Monitor Agent', 'monitor', 2, 1, 'metrics + logs → DCR'),
        N('kc', 'Key Vault certs', 'kv', 2, 2, 'auto-rotated certificate'),
      ],
      edges: [E('vm', 'ci'), E('vm', 'ext'), E('ext', 'ama'), E('ext', 'kc')],
      steps: [
        S('cloud-init runs at first boot', 'BOOT', 'For Linux VMs, cloud-init executes user-data on the very first boot: create users, install packages, write config files, register with a config system. It runs once — changing user-data later does not re-run it.', {
          at: 'ci', pkt: 'user-data script', ok: ['vm', 'ci'], kv: [['Runs', 'first boot'], ['Input', 'customData / user-data'], ['Windows equivalent', 'unattend.xml / Custom Script Extension']],
          code: { title: 'cloud-init via CLI', lang: 'Azure CLI', text: `az vm create -g rg-app -n web-1 \\\n  --image Ubuntu2204 --size Standard_D2s_v5 \\\n  --custom-data cloud-init.yaml`, hl: [3] },
        }),
        S('Extensions run for the VM’s lifetime', 'EXTEND', 'VM extensions are Azure-managed agents that can be added, updated or removed at any time: Azure Monitor Agent, Key Vault certificate download, Custom Script, Desired State Configuration, Disk Encryption.', {
          at: 'ext', ok: ['vm', 'ext'], kv: [['Examples', 'AMA, Key Vault, Custom Script, DSC, AAD Login'], ['Managed via', 'Azure control plane, ARM templates'], ['Windows config', 'unattend.xml for first boot']],
        }),
        S('Monitoring and certificates land on the VM', 'RESULT', 'Azure Monitor Agent ships metrics and logs to a Data Collection Rule. The Key Vault extension installs certificates and rotates them automatically — no manual RDP, no copied PFX files.', {
          at: 'ama', pkt: 'metrics + logs → DCR', ok: ['ext', 'ama', 'kc'], kv: [['AMA', 'one agent, many DCRs'], ['Key Vault extension', 'auto-renewed certs'], ['Audit', 'extension provisioning state per VM']],
        }),
        S('Order matters', 'WATCH OUT', 'Extensions download from Azure Storage endpoints and depend on the agent service. On locked-down subnets allow the required endpoints or use private endpoints, and remember cloud-init failures leave no retry — check /var/log/cloud-init-output.log.', {
          at: 'ext', ok: ['ext', 'vm'], warn: ['ext'], kv: [['Diagnose cloud-init', '/var/log/cloud-init-output.log'], ['Diagnose extension', 'Provisioning state + extension logs'], ['No re-run', 'cloud-init is once per instance']],
        }),
      ],
      q: Q('You changed the cloud-init user-data on a running VM and rebooted. The new script did not run. Why?', ['cloud-init requires a VM resize', 'cloud-init runs only on the first boot of an instance', 'cloud-init is Windows-only', 'The NSG blocked it'], 1, 'cloud-init is a first-boot mechanism. Use a VM extension, custom script or a new image version for changes afterwards.'),
    },
    {
      title: 'Trusted Launch and Secure Boot',
      hook: 'Boot integrity from firmware to OS: Secure Boot, a virtual TPM and measured boot, monitored by Azure. Compare with a standard Gen2 VM.',
      engine: 'flow',
      caseLabel: 'Trusted Launch VM',
      tags: ['trusted launch', 'secure boot', 'vtpm'],
      nodes: [
        N('fw', 'UEFI Secure Boot', 'shield', 0, 0, 'signed boot chain only'),
        N('vtpm', 'Virtual TPM 2.0', 'key', 1, 0, 'measured boot · BitLocker key'),
        N('os', 'OS bootloader + kernel', 'server', 2, 0, 'verified'),
        N('mon', 'Microsoft Defender for Cloud', 'monitor', 1, 1, 'boot integrity alerts'),
        N('vm', 'Trusted Launch VM', 'vm', 1, 2, 'Gen2 · vTPM · Secure Boot'),
      ],
      edges: [E('vm', 'fw'), E('fw', 'os'), E('vtpm', 'os'), E('vtpm', 'mon'), E('os', 'mon')],
      steps: [
        S('Secure Boot: only signed code runs', 'CONCEPT', 'The VM boots with UEFI Secure Boot enabled. Bootloaders and kernel modules must carry a valid signature, blocking rootkits and bootkits that try to load before the OS.', {
          at: 'fw', pkt: 'boot chain verified', ok: ['vm', 'fw', 'os'], kv: [['Firmware', 'UEFI · Gen2 VM'], ['Blocked', 'unsigned bootloaders, rootkits'], ['Default on', 'new Gen2 VMs in Trusted Launch']],
        }),
        S('vTPM measures every boot stage', 'MEASURE', 'A virtual TPM 2.0 records hashes of firmware, bootloader and kernel as they load. The measurements seal secrets (BitLocker, measured boot) and can be attested by Azure.', {
          at: 'vtpm', ok: ['vm', 'fw', 'vtpm', 'os'], kv: [['TPM', 'virtual TPM 2.0'], ['Uses', 'BitLocker key release, measured boot'], ['Who sees attestation', 'Defender for Cloud / guest attestation']],
        }),
        S('Tampering gets flagged', 'DETECT', 'If a boot component’s hash changes — a bootkit or a modified kernel — the measurement no longer matches. Defender for Cloud raises a boot integrity alert and the VM can be isolated.', {
          at: 'mon', pkt: 'boot integrity OK', ok: ['vtpm', 'os', 'mon'], kv: [['Signal', 'boot integrity monitoring'], ['Alert', 'Defender for Cloud'], ['Action', 'investigate or rebuild the VM']],
        }),
      ],
      cases: [
        {
          label: 'Standard Gen2 VM',
          hook: 'No vTPM, Secure Boot optional/off by default in many templates.',
          nodes: [
            N('fw', 'BIOS / UEFI (no Secure Boot)', 'server', 0, 0, 'any bootloader accepted'),
            N('os', 'OS bootloader + kernel', 'server', 1, 0, 'can be tampered'),
            N('vm', 'Standard VM', 'vm', 1, 1, 'still has guest monitoring'),
          ],
          edges: [E('vm', 'fw'), E('fw', 'os')],
          steps: [
            S('No measured boot, no signing gate', 'WATCH OUT', 'A standard VM can boot unsigned or modified code and has no vTPM to record measurements. Guest-level agents (Defender for Servers) help, but they cannot see a rootkit that hides beneath the OS.', {
              at: 'fw', pkt: 'boot · unverified', pktTone: 'warn', warn: ['fw'], ok: ['vm', 'os'], kv: [['vTPM', 'none'], ['Secure Boot', 'not enforced'], ['Visibility', 'inside the guest only']],
            }),
          ],
        },
      ],
      q: Q('Which three capabilities make up Trusted Launch?', ['Secure Boot, vTPM 2.0, and boot integrity monitoring', 'BitLocker, NSG, Azure Firewall', 'Availability zones, load balancer, probes', 'Managed identity, Key Vault, RBAC'], 0, 'Trusted Launch = Secure Boot + virtual TPM + boot integrity monitoring, with optional guest attestation.'),
    },
    {
      title: 'Boot diagnostics and VM recovery',
      hook: 'The VM will not boot and RDP/SSH is dead. Three incidents — pick the right recovery tool before reimaging.',
      engine: 'quiz',
      tags: ['troubleshooting', 'boot diagnostics', 'serial console'],
      scenarios: [
        SC('VM unreachable after an update, no RDP/SSH',
          'A Linux VM stopped responding over SSH after a kernel update. The Azure portal shows the VM is running. Azure Serial Console is enabled. What is the best first step?',
          ['Delete and recreate the VM', 'Open the Serial Console, or Boot diagnostics to view the boot screenshot / serial log and find where boot stalls', 'Resize the VM to a larger SKU', 'Detach the NSG'],
          1, 'Serial Console gives console access without networking; Boot diagnostics shows the screenshot and serial output. From there you can edit GRUB, mount the disk via a rescue VM, or reset credentials.',
          { facts: [['State', 'Running'], ['SSH', 'times out'], ['Recent change', 'kernel update']], tab: 'Unreachable after update' }),
        SC('Locked out: password or SSH key lost',
          'An admin left and the only local account password / SSH public key is unknown. The OS is healthy. What is the fastest supported fix?',
          ['Reimage the VM from the original image', 'Run the VMAccess extension / “Reset password” in the portal to reset the local credential or SSH key', 'Attach a new NIC', 'Restore the whole resource group'], 1, 'The VMAccess extension resets the local admin password or replaces the SSH authorized key through the Azure control plane — no reboot of the data disk required.',
          { facts: [['OS', 'healthy'], ['Access', 'local credential lost'], ['Control plane', 'ARM access intact']], tab: 'Lost local credentials' }),
        SC('Application data deleted inside the guest',
          'A script deleted /var/www on a running VM. The VM boots, but the site is gone. Backups are configured with a Recovery Services vault. What do you do?',
          ['Restore the VM completely over the production VM immediately', 'Restore the disk(s) or files from a recovery point — attach the restored disk or do a file-level restore if enabled — after verifying the recovery point', 'Reinstall the OS and hope', 'Use boot diagnostics'],
          1, 'Pick a recovery point, restore disks (and replace) or restore files. Test first; full VM restore replaces the whole VM and its NIC settings. Boot diagnostics is for boot failures, not data recovery.',
          { facts: [['VM', 'running'], ['Data', 'deleted in-guest'], ['Backups', 'Recovery Services vault']], tab: 'Deleted data inside guest' }),
      ],
    },
  ],
};
