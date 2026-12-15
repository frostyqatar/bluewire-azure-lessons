import { N, E, Z, S, R, RQ, Q, SC, F, blocks, note } from './dsl.js';

const ARG = {
  publicip: {
    label: 'Public IPs by resource group', q: "Resources | where type =~ 'microsoft.network/publicipaddresses' | summarize count() by resourceGroup | order by count_ desc",
    head: ['resourceGroup', 'count_'], rows: [['rg-app-prod', 6], ['rg-hub', 4], ['rg-app-dev', 3], ['rg-legacy', 2]],
    note: 'Resource Graph is a fast, indexed inventory of all resources across subscriptions. Query it with KQL — no workspace or agents needed.',
  },
  untagged: {
    label: 'Resources missing the costCenter tag', q: "Resources | where isnull(tags['costCenter']) | project name, type, resourceGroup, location | take 100",
    head: ['name', 'type', 'resourceGroup'], rows: [['vm-legacy-01', 'microsoft.compute/virtualmachines', 'rg-legacy'], ['pip-web-2', 'microsoft.network/publicipaddresses', 'rg-app-dev'], ['stolddata', 'microsoft.storage/storageaccounts', 'rg-legacy']],
    note: 'Tag compliance at a glance. Feed the same query into a workbook, an Azure Policy remediation backlog, or a weekly report.',
  },
  disks: {
    label: 'Unattached managed disks', q: "Resources | where type =~ 'microsoft.compute/disks' and properties.diskState =~ 'Unattached' | project name, resourceGroup, sku = sku.name, sizeGB = properties.diskSizeGB | order by sizeGB desc",
    head: ['name', 'resourceGroup', 'sku', 'sizeGB'], rows: [['old-sql-data-01', 'rg-legacy', 'Premium_LRS', 1024], ['vm-backup-tmp-os', 'rg-app-dev', 'StandardSSD_LRS', 128], ['test-disk-3', 'rg-app-dev', 'Premium_LRS', 256]],
    note: 'Unattached disks still cost money. Resource Graph finds orphaned resources across every subscription in one query.',
  },
  nsg: {
    label: 'NSGs allowing RDP from the internet', q: "Resources | where type =~ 'microsoft.network/networksecuritygroups' | mv-expand rule = properties.securityRules | where rule.properties.destinationPortRange == '3389' and rule.properties.access == 'Allow' and rule.properties.sourceAddressPrefix in ('*','0.0.0.0/0','Internet') | project name, rule = rule.name, priority = rule.properties.priority",
    head: ['name', 'rule', 'priority'], rows: [['nsg-web-prod', 'AllowRDP-Any', 200]],
    note: 'Unpack arrays with mv-expand to audit security rules at scale — the same checks Azure Policy does, runnable ad hoc during an incident.',
  },
};

export const m19 = {
  id: 'governance',
  title: 'Azure Governance & Enterprise Architecture',
  tone: 'blue',
  blurb: 'Landing zones, enterprise-scale architecture, management groups, subscription vending, Azure Policy, remediation, DINE and Modify, Resource Graph, Lighthouse, Arc, Defender for Cloud, Sentinel, multi-region design and automated compliance.',
  topics: [
    {
      title: 'Azure Landing Zones',
      hook: 'A landing zone is a ready, governed, networked subscription where a workload team can deploy safely on day one. Platform builds it; the app team uses it.',
      engine: 'flow',
      tags: ['landing zone', 'caf'],
      nodes: [
        N('plat', 'Platform landing zone', 'landing', 1, 0, 'management · connectivity · identity'),
        N('mgmt', 'Management subscription', 'monitor', 0, 1, 'Log Analytics · Automation · Backup'),
        N('conn', 'Connectivity subscription', 'vnet', 1, 1, 'hub VNet · firewall · gateways · DNS'),
        N('ident', 'Identity subscription', 'entra', 2, 1, 'domain controllers (if needed)'),
        N('app1', 'App landing zone A', 'app', 2, 2, 'spoke VNet · subscription'),
        N('app2', 'App landing zone B', 'app', 1, 2, 'spoke VNet · subscription'),
      ],
      edges: [E('mgmt', 'plat'), E('conn', 'plat'), E('ident', 'plat'), E('plat', 'app1'), E('plat', 'app2'), E('app1', 'conn'), E('app2', 'conn')],
      zones: [Z('PLATFORM LANDING ZONE', 0, 0, 2, 1, 'blue'), Z('APPLICATION LANDING ZONES', 1, 2, 2, 2, 'teal')],
      steps: [
        S('Platform landing zone holds shared services', 'CONCEPT', 'The platform team owns subscriptions for management (logging, automation, backup), connectivity (hub VNet, firewall, gateways, DNS) and identity (domain controllers). Every workload subscription connects to this backbone.', {
          at: 'conn', ok: ['plat', 'mgmt', 'conn', 'ident'], kv: [['Management', 'Log Analytics, Automation, Backup vault'], ['Connectivity', 'hub VNet, Azure Firewall, VPN/ER, DNS resolver'], ['Identity', 'AD DS / Entra Domain Services if required'], ['Owned by', 'central platform team']],
        }),
        S('Application landing zones inherit governance and network', 'CONNECT', 'Each workload gets its own subscription, placed in the right management group: policies, RBAC and budgets are inherited, and a spoke VNet is peered to the hub (or Virtual WAN connection) with UDRs forcing traffic through the firewall.', {
          at: 'app1', pkt: 'workload → spoke → hub firewall', ok: ['plat', 'conn', 'app1', 'app2'], kv: [['Network', 'spoke VNet peered to hub, UDR to firewall'], ['Identity', 'managed identities, no local secrets'], ['Governance', 'policy + RBAC from management group'], ['Ownership', 'app team deploys and operates inside guardrails']],
        }),
        S('Choose the architecture flavour', 'RESULT', 'Azure Landing Zone accelerator (portal/Bicep/Terraform) comes in flavours: Virtually enabled hub-and-spoke or Virtual WAN, with or without hybrid connectivity. Start with the reference architecture and customise policies, naming and networking to your organisation — do not design a landing zone from scratch.', {
          at: 'plat', ok: ['plat', 'app1', 'app2', 'conn'], kv: [['Deployment', 'Azure Landing Zone accelerator (IaC)'], ['Topology', 'hub-and-spoke or Virtual WAN'], ['Customise', 'policy sets, IP plan, naming, regions'], ['Outcome', 'teams self-serve inside guardrails']],
          code: { title: 'Portal accelerator / IaC', lang: 'Azure CLI', text: `# Azure Landing Zone accelerator (Bicep/Terraform) via ALZ repo / portal:\n# core: management groups, policies, logging, networking\n# then: subscription vending for each workload\n# Validate with Azure Policy compliance + Defender secure score` },
        }),
      ],
      q: Q('What is the main purpose of an application landing zone?', ['A shared subscription for all apps to save money', 'A dedicated, pre-governed subscription with network connectivity where one workload team can deploy safely within platform guardrails', 'A backup vault for applications', 'A DNS zone'], 1, 'An application landing zone is a workload subscription prepared by the platform: policy and RBAC inherited, network connected, logging in place.'),
    },
    {
      title: 'Enterprise-scale architecture',
      hook: 'The big picture: management groups for governance, platform subscriptions for shared services, landing zones for workloads, and policy as the glue.',
      engine: 'flow',
      tags: ['enterprise-scale', 'caf'],
      nodes: [
        N('root', 'Tenant root group', 'mgmt', 0, 0, ''),
        N('plat', 'Platform MG', 'mgmt', 1, 0, 'management · connectivity · identity'),
        N('lz', 'Landing zones MG', 'mgmt', 1, 1, 'corp · online'),
        N('sbx', 'Sandbox MG', 'mgmt', 1, 2, 'experiments, no network'),
        N('pol', 'Policy + RBAC', 'policy', 2, 0, 'assigned at MG level'),
        N('subs', 'Subscriptions', 'subscription', 2, 1, 'one per workload'),
      ],
      edges: [E('root', 'plat'), E('root', 'lz'), E('root', 'sbx'), E('pol', 'root'), E('lz', 'subs'), E('plat', 'subs')],
      steps: [
        S('Hierarchy first', 'CONCEPT', 'The management group hierarchy is the backbone: Platform (shared services), Landing zones (workloads grouped by compliance/network needs such as corp vs online), Sandbox, and Decommissioned. Policy and RBAC assigned at a management group are inherited by every subscription beneath it.', {
          at: 'root', ok: ['root', 'plat', 'lz', 'sbx'], kv: [['Platform MG', 'management, connectivity, identity'], ['Landing zones MG', 'corp (hybrid connected) · online (internet-facing)'], ['Sandbox MG', 'no network peering, strict budget'], ['Rule', 'few MGs, meaningful groupings — not one per department']],
        }),
        S('Policy and access flow down', 'GOVERN', 'Assign initiatives at management groups: allowed locations, required tags, allowed SKUs, diagnostics to Log Analytics (DeployIfNotExists), no public IPs in corp. RBAC for platform teams is assigned at their MGs; workload teams get Owner on their own subscriptions only.', {
          at: 'pol', pkt: 'policy inherited: sub → MG', ok: ['root', 'pol', 'lz', 'subs'], kv: [['Policy', 'deny + audit + DINE at MG scope'], ['RBAC', 'platform teams at MG, app teams at subscription/RG'], ['Exceptions', 'managed as code, time-boxed, documented'], ['Identity', 'PIM for privileged roles']],
        }),
        S('Subscriptions are the unit of scale', 'SCALE', 'Each workload gets a subscription (scale limits, quota, billing, blast radius). Platform services like logging, networking and identity are shared from Platform subscriptions. Application teams use landing zones with guardrails — self-service without chaos.', {
          at: 'subs', ok: ['plat', 'lz', 'subs', 'pol'], kv: [['Why subscriptions', 'quotas, billing, isolation, policy scope'], ['Naming', 'subscription = workload + env (sub-orders-prod)'], ['Vending', 'automated provisioning pipeline'], ['Maturity', 'start simple, add policies as you learn']],
        }),
      ],
      q: Q('Why assign Azure Policy at a management group instead of on each subscription?', ['It is faster to type', 'Every current and future subscription under the management group inherits the policy automatically, so new landing zones are compliant from day one', 'Management group policies are cheaper', 'Policies cannot be assigned to subscriptions'], 1, 'Inheritance at management group scope makes guardrails apply uniformly to all subscriptions now and in the future.'),
    },
    {
      title: 'Management Group hierarchy',
      hook: 'Management groups are containers for subscriptions that inherit policy and access. Design the tree once — every future subscription lands in the right place.',
      engine: 'flow',
      tags: ['management groups', 'hierarchy'],
      nodes: [
        N('root', 'Tenant Root Group', 'mgmt', 0, 0, 'one per Entra tenant'),
        N('platform', 'Platform', 'mgmt', 1, 0, 'identity · management · connectivity'),
        N('corp', 'Landing zones · Corp', 'mgmt', 1, 1, 'hybrid-connected workloads'),
        N('online', 'Landing zones · Online', 'mgmt', 1, 2, 'internet-facing workloads'),
        N('sandbox', 'Sandbox', 'mgmt', 2, 2, 'experiments · budget cap'),
        N('decom', 'Decommissioned', 'mgmt', 2, 1, 'former subscriptions'),
        N('sub', 'Subscriptions', 'subscription', 2, 0, 'attached at leaf level'),
      ],
      edges: [E('root', 'platform'), E('root', 'corp'), E('root', 'online'), E('root', 'sandbox'), E('corp', 'decom'), E('online', 'sub'), E('platform', 'sub')],
      steps: [
        S('Design for policy differences, not org chart', 'CONCEPT', 'Group subscriptions by how they must be governed: corp workloads that connect to on-premises, online workloads that face the internet, platform services, sandbox. Departments are for RBAC and chargeback, not for policy structure.', {
          at: 'root', ok: ['root', 'platform', 'corp', 'online', 'sandbox', 'decom'], kv: [['Root', 'tenant-wide policy (e.g. allowed locations)'], ['Platform', 'shared services, stricter RBAC'], ['Corp', 'hybrid network, no public IP policy'], ['Online', 'internet-facing, WAF required'], ['Sandbox', 'budget cap, no peering'], ['Decommissioned', 'deny-all policy']],
        }),
        S('Subscriptions attach at the right level', 'PLACE', 'Each subscription has exactly one parent management group. Moving a subscription changes what it inherits immediately — a powerful lever during carve-outs and migrations. A child MG can add policies but cannot remove inherited denies.', {
          at: 'sub', pkt: 'inherits: root → online → sub', ok: ['root', 'online', 'sub'], kv: [['Inheritance', 'additive: root → MG → subscription'], ['Moves', 'policy/RBAC re-evaluated immediately'], ['Limits', '10,000 management groups per tenant; depth limit 6 levels'], ['Audit', 'activity log records MG changes']],
        }),
        S('Operate it as code', 'RESULT', 'Create the hierarchy with IaC (management-group modules in Bicep/Terraform) and protect it with PIM for the MG Administrator role. Keep the tree shallow (4–6 levels), review it quarterly, and document the purpose of every group.', {
          at: 'decom', ok: ['root', 'platform', 'corp', 'decom'], kv: [['IaC', 'mgmt group modules + policy assignments'], ['Access', 'PIM eligible for MG admin'], ['Review', 'quarterly stale MG cleanup'], ['Signals', 'policy compliance per MG, cost per MG']],
        }),
      ],
      q: Q('A subscription under the “Corp” management group has a policy denying public IPs assigned at the group. Can the subscription owner override it?', ['Yes, subscription owners can remove any policy', 'No — policies assigned at a parent management group are inherited and cannot be overridden at the child; only the parent-scope assigner can exempt', 'Only if they are Global Admin', 'Only for VMs'], 1, 'Policy inheritance flows down and is enforced; exemptions and exclusions must be made where the assignment lives (or via managed exemption processes).'),
    },
    {
      title: 'Subscription vending',
      hook: 'A team needs a new subscription today. Vending automates the request: create the subscription, place it, apply baseline, connect the network, hand over keys — in minutes, consistently.',
      engine: 'flow',
      tags: ['subscription vending', 'automation', 'landing zone'],
      nodes: [
        N('req', 'Request form / backlog', 'user', 0, 0, 'workload name · env · cost centre · tier'),
        N('pipe', 'Vending pipeline (IaC)', 'pipeline', 1, 0, 'validate → create → configure'),
        N('sub', 'Subscription created', 'subscription', 2, 0, 'prod-orders · MG placement'),
        N('base', 'Baseline applied', 'shield', 3, 0, 'policy · RBAC · budget · tags · logging'),
        N('net', 'Network connected', 'vnet', 3, 1, 'spoke VNet peering · DNS · UDR'),
        N('team', 'Handover to workload team', 'ok', 2, 1, 'Owner on subscription · docs'),
      ],
      edges: [E('req', 'pipe'), E('pipe', 'sub'), E('sub', 'base'), E('sub', 'net'), E('base', 'team'), E('net', 'team')],
      steps: [
        S('A structured request', 'REQUEST', 'The workload team submits a request: workload name, environment, cost centre, compliance tier, network needs, expected budget. The pipeline validates naming rules, quota limits and management group placement (corp vs online) before touching Azure.', {
          at: 'req', ok: ['req', 'pipe'], kv: [['Inputs', 'workload, env, owner group, cost centre, tier'], ['Validation', 'naming, tier eligibility, budget limits, MG capacity'], ['Approval', 'platform team or auto-approve for low tiers'], ['Record', 'request stored in backlog as audit']],
        }),
        S('The pipeline builds the subscription', 'PROVISION', 'Automation creates the subscription programmatically (subscription alias / billing API), places it in the correct management group, assigns the workload team Owner and platform teams the right roles, applies budget and tags.', {
          at: 'sub', pkt: 'create sub-orders-prod → MG Landing zones/Online', ok: ['pipe', 'sub'], kv: [['Creation', 'subscription alias → subscription ID'], ['Placement', 'management group decides policy set'], ['Identity', 'Entra group for workload owners → Owner at subscription'], ['Guardrails', 'budget + alerts, tags: owner, costCentre, env']],
          code: { title: 'Create a subscription alias', lang: 'Azure CLI', text: `az account alias create --name sub-orders-prod \\\n  --billing-scope "/providers/Microsoft.Billing/billingAccounts/1234:5678" \\\n  --workload Production --display-name "Orders prod"\n\naz managementgroups hierarchy-setting list  # confirm placement via MG move` },
        }),
        S('Network and baseline, then handover', 'HANDOVER', 'IaC deploys the baseline: spoke VNet with a pre-allocated address range, peering to the hub (or vWAN connection), DNS links, UDRs to the firewall, diagnostic settings to the central workspace, Defender plans. The team receives Owner on its subscription plus a wiki page.', {
          at: 'team', pkt: 'subscription ready · 1 of 3 IPs consumed', ok: ['sub', 'base', 'net', 'team'], kv: [['Network', 'IPAM-allocated /24 spoke → hub peering → UDR 0.0.0.0/0 → firewall'], ['Logging', 'diagnostic settings → central Log Analytics'], ['Handover', 'Owner for workload team + platform RBAC intact'], ['Time', 'minutes–hours instead of weeks']],
        }),
      ],
      q: Q('What makes subscription vending better than letting teams create subscriptions manually?', ['It produces prettier subscription names', 'Every subscription lands consistently: right management group, baseline policy, network, budget, logging and ownership — with an auditable request trail', 'It avoids billing', 'It removes the need for Policy'], 1, 'Vending turns landing zone standards into automated, repeatable provisioning, eliminating drift and manual checklist errors.'),
    },
    {
      title: 'Azure Policy definitions and initiatives',
      hook: 'Policy is your guardrail engine. Each resource is evaluated against definitions; three requests arrive and the policy set decides.',
      engine: 'rules',
      tags: ['azure policy', 'guardrails'],
      ruleSet: 'Policy initiative · Corp baseline',
      intro: 'A resource deployment arrives. Azure Policy evaluates every <b>definition</b> in the initiative against it. <b>Deny</b> effects block the request; <b>Audit</b> effects allow it but mark it non-compliant; no violation passes.',
      fields: [['type', 'Resource type'], ['location', 'Location'], ['tags', 'Tags'], ['sku', 'SKU']],
      rules: [
        R('AllowedLocations', 100, 'deny', 'deny resources outside westeurope / northeurope', (r) => !['westeurope', 'northeurope', 'global'].includes(r.location)),
        R('RequireCostCenterTag', 200, 'deny', 'deny resources missing tag costCenter', (r) => !r.tags || !r.tags.costCenter),
        R('DenyPublicIPsInCorp', 300, 'deny', 'deny public IP addresses in Corp tier', (r) => r.type === 'PublicIP' && r.tier === 'Corp'),
        R('AllowedStorageSKUs', 400, 'deny', 'deny storage SKUs below Standard_ZRS', (r) => r.type === 'Storage' && !['Standard_ZRS', 'Standard_GZRS', 'Premium_ZRS', 'Premium_LRS'].includes(r.sku)),
        R('AuditUntaggedEnv', 500, 'allow', 'audit resources missing the env tag', () => true),
      ],
      requests: [
        RQ('Storage account in East US', { type: 'Storage', location: 'eastus', tags: { costCenter: '1042', env: 'prod' }, sku: 'Standard_ZRS', tier: 'Online' }, { tab: 'Wrong region' }),
        RQ('VM in West Europe without costCenter tag', { type: 'VM', location: 'westeurope', tags: { env: 'prod' }, sku: 'D2s_v5', tier: 'Corp' }, { tab: 'Missing tag' }),
        RQ('Public IP in Corp landing zone', { type: 'PublicIP', location: 'westeurope', tags: { costCenter: '1042', env: 'prod' }, sku: 'Standard', tier: 'Corp' }, { tab: 'Public IP in Corp' }),
        RQ('Compliant storage account in West Europe', { type: 'Storage', location: 'westeurope', tags: { costCenter: '1042', env: 'prod' }, sku: 'Standard_ZRS', tier: 'Corp' }, { tab: 'Compliant resource' }),
      ],
      toggles: [
        { id: 'exempt', label: 'Apply a time-boxed exemption for the Corp public IP', badge: 'exemption', rule: { name: 'Exemption: PIP-2026-014', pri: 1, action: 'allow', sub: 'time-boxed exemption on the Public IP policy', when: (r) => r.type === 'PublicIP' } },
      ],
      code: { title: 'Policy definition (Bicep)', lang: 'Bicep', text: `resource allowedLocations 'Microsoft.Authorization/policyDefinitions@2023-04-01' = {\n  name: 'allowed-locations-prod'\n  properties: {\n    policyType: 'Custom'\n    mode: 'All'\n    parameters: { allowedLocations: { type: 'Array' } }\n    policyRule: {\n      if: {\n        not: { field: 'location', in: '[parameters(\\'allowedLocations\\')]' }\n      }\n      then: { effect: 'Deny' }\n    }\n  }\n}` },
      q: Q('What is the difference between the Audit and Deny policy effects?', ['Audit blocks the request, Deny only logs', 'Audit lets the request through and flags the resource as non-compliant; Deny blocks the create/update request', 'They are the same effect with different names', 'Deny works only on tags'], 1, 'Audit is observational — useful for discovery before enforcing. Deny prevents non-compliant resources from being created or updated at all.'),
    },
    {
      title: 'Policy remediation',
      hook: 'Existing resources were deployed before the policy existed. Remediation tasks bring them into compliance without asking every team to redeploy.',
      engine: 'flow',
      tags: ['remediation', 'policy', 'compliance'],
      nodes: [
        N('pol', 'Policy / initiative', 'policy', 0, 0, 'audit or DINE effect'),
        N('eval', 'Evaluation', 'eye', 1, 0, 'compliance scan finds non-compliant resources'),
        N('task', 'Remediation task', 'refresh', 2, 0, 'managed identity + filter (scope, resource types)'),
        N('fix', 'Resource updated', 'ok', 3, 0, 'tag added / diagnostic setting deployed'),
        N('rep', 'Compliance report', 'monitor', 3, 1, 'compliance % rises to target'),
      ],
      edges: [E('pol', 'eval'), E('eval', 'task'), E('task', 'fix'), E('fix', 'rep')],
      steps: [
        S('Evaluate first', 'EVALUATE', 'Azure Policy evaluates resources continuously (and on change). Non-compliant resources show up in the regulatory compliance view. Before enforcing with Deny, teams often start with Audit or DeployIfNotExists at scale.', {
          at: 'eval', ok: ['pol', 'eval'], kv: [['Evaluation triggers', 'resource create/update, policy assignment, periodic scan'], ['Result', 'compliant / non-compliant per resource and policy'], ['Scope', 'policy applies to resources at or below the assignment scope']],
        }),
        S('Create a remediation task', 'REMEDIATE', 'For policies with deployIfNotExists or modify effects, a remediation task applies the effect to existing non-compliant resources. It runs under the policy assignment’s managed identity, with optional filters (resource type, location) and retry settings.', {
          at: 'task', pkt: 'remediate 214 non-compliant resources', ok: ['pol', 'eval', 'task'], kv: [['Effects supported', 'DeployIfNotExists · Modify · (not Deny/Audit)'], ['Identity', 'managed identity with required roles (e.g. Contributor)'], ['Rate', 'bounded per task; large scopes may need multiple tasks'], ['Safety', 'start with a small resource group scope']],
          code: { title: 'Start a remediation task', lang: 'Azure CLI', text: `# list non-compliant resources for a policy\naz policy state list --filter "PolicyDefinitionAction eq 'deployIfNotExists' and ComplianceState eq 'NonCompliant'" -o table\n\naz policy remediation create -g rg-app -n rem-diag \\\n  --policy-assignment $ASSIGNMENT_ID \\\n  --resource-discovery-mode ReEvaluateCompliance` },
        }),
        S('Verify and prevent recurrence', 'RESULT', 'Re-check compliance: the resources receive the setting (for example diagnostic settings deployed to the central workspace, missing tag modified). New resources are fixed automatically at deployment time by the DINE/Modify policy, so the backlog does not come back.', {
          at: 'rep', ok: ['task', 'fix', 'rep'], kv: [['After', 'compliance % rises; audit trail on remediation operations'], ['New resources', 'fixed automatically on create/update'], ['Watch', 'remediation identity role changes, resource locks, unsupported resource types'], ['Report', 'weekly compliance snapshot to owners']],
        }),
      ],
      q: Q('Which policy effects can a remediation task act on?', ['Deny and Audit', 'DeployIfNotExists and Modify — they can change resources using the assignment’s managed identity', 'Any effect, including Deny', 'Only Audit'], 1, 'Remediation applies mutating effects (DINE, Modify) to existing resources. Deny/Audit cannot be remediated — they only block or report.'),
    },
    {
      title: 'DeployIfNotExists and Modify policies',
      hook: 'Deny stops bad deployments. DINE and Modify go further: they fix resources automatically — deploying missing settings or editing properties like tags, at scale.',
      engine: 'flow',
      tags: ['dine', 'modify', 'policy'],
      nodes: [
        N('eval', 'Policy evaluation', 'eye', 0, 0, 'resource created or updated'),
        N('check', 'Exists check', 'scale', 1, 0, 'diagnostic setting / tag missing?'),
        N('id', 'Assignment managed identity', 'mi', 2, 0, 'Contributor / Tag Contributor'),
        N('tpl', 'Deployment template or modify ops', 'terraform', 2, 1, 'deploy diagnostic setting / add tag'),
        N('res', 'Resource becomes compliant', 'ok', 3, 0, 'same request, no ticket to the team'),
      ],
      edges: [E('eval', 'check'), E('check', 'id'), E('id', 'tpl'), E('tpl', 'res')],
      steps: [
        S('DeployIfNotExists: ensure a related resource exists', 'DINE', 'The policy checks a condition (for example: does this VM have the Azure Monitor Agent extension or this storage account a diagnostic setting to the central workspace?). If missing, Azure Policy deploys a template (the DINE definition) using the assignment’s managed identity.', {
          at: 'check', pkt: 'check: diagnostic setting exists? no', ok: ['eval', 'check', 'id'], kv: [['Use cases', 'diagnostic settings, VM extensions, private DNS records, backup enablement'], ['Identity', 'managed identity on the assignment needs Contributor (or specific roles)'], ['Template', 'embedded in the policy definition with parameters'], ['Timing', 'on create/update + remediation for existing resources']],
        }),
        S('Modify: add or change properties', 'MODIFY', 'For simpler changes (add a tag, set an inherited tag value, enforce a property), the Modify effect uses operations like addOrReplace / addIfNotExists — with no deployment template needed. Tags inherit from the resource group or subscription automatically.', {
          at: 'tpl', pkt: 'modify: tags[costCenter] = "1042"', ok: ['check', 'id', 'tpl'], kv: [['Operations', 'addOrReplace, addIfNotExists, remove'], ['Typical use', 'tag inheritance, costCenter, env, owner'], ['No template', 'lighter than DINE'], ['Identity', 'needs permissions for the property being modified']],
          code: { title: 'Modify policy excerpt', lang: 'JSON', text: `{\n  "if": { "field": "tags['costCenter']", "exists": "false" },\n  "then": {\n    "effect": "modify",\n    "details": {\n      "roleDefinitionIds": [ "/providers/Microsoft.Authorization/roleDefinitions/b24988ac-6180-42a0-ab88-20f7382dd24c" ],\n      "operations": [\n        { "operation": "addOrReplace", "field": "tags['costCenter']", "value": "[resourceGroup().tags['costCenter']]" }\n      ]\n    }\n  }\n}` },
        }),
        S('Least privilege and guardrails for the identity', 'RESULT', 'The assignment identity is powerful: scope it tightly (role at the assignment scope, or a custom role with only the needed actions), exclude sanctioned break-glass resources, and monitor policy remediation operations in the activity log.', {
          at: 'res', pkt: 'resource compliant at creation ✓', ok: ['id', 'tpl', 'res'], kv: [['Blast radius', 'identity can only do what the policy templates do'], ['Exclusions', 'break-glass / managed resource groups'], ['Audit', 'policy events show identity and operations'], ['Test', 'deploy to a sandbox scope before assigning at MG']],
        }),
      ],
      q: Q('What identity does a DeployIfNotExists policy use to deploy the missing resource?', ['The user who created the resource', 'The managed identity assigned to the policy assignment (with the roles it was granted)', 'A built-in Microsoft admin account', 'The subscription Owner’s identity'], 1, 'DINE/Modify run as the assignment’s managed identity. Its role assignments define what the policy can deploy or change.'),
    },
    {
      title: 'Azure Resource Graph',
      hook: 'A fast, indexed inventory of every resource across subscriptions. Pick a query to audit your estate — public IPs, untagged resources, unattached disks, risky NSG rules.',
      engine: 'calc',
      tags: ['resource graph', 'kql', 'inventory'],
      controls: [F('q', 'Query', Object.entries(ARG).map(([k, v]) => [k, v.label]), 'publicip')],
      compute(v) {
        const k = ARG[v.q] || ARG.publicip;
        return {
          stats: [
            { label: 'Resource types queried', value: 1, sub: 'table Resources · properties bag' },
            { label: 'Rows returned', value: k.rows.length, sub: 'across all subscriptions in scope' },
            { label: 'Latency', value: 'fast', sub: 'indexed ARG store — paginate with skip/take for huge results', tone: 'ok' },
          ],
          vizHtml: `<div class="kql"><div class="kql-q"><span class="pipe src">${k.q}</span></div><div class="kql-tbl"><div class="kql-tr kql-th">${k.head.map((h) => `<span>${h}</span>`).join('')}</div>${k.rows.map((r) => `<div class="kql-tr">${r.map((c) => `<span>${c}</span>`).join('')}</div>`).join('')}</div><div class="fnote">${k.note}</div></div>`,
          inspNote: 'Resource Graph is not Log Analytics: it is a read-only inventory of current resources. Common uses: compliance audits, cost cleanup, dashboards, policy-driven workbooks, security investigations.',
        };
      },
      explain: 'Azure Resource Graph (ARG) is a Kusto-based query service over Azure Resource Manager data: every resource, its type, location, tags, SKU, properties, across all subscriptions you can read. Queries return in seconds and power the portal’s search, workbooks, and security tools. Use it for inventory and compliance questions (“which VMs have no backup tag?”, “which public IPs are attached?”), and combine it with <code>join</code> against resource groups or subscriptions for richer reports.',
      q: Q('Which service is best for the question “list all unattached managed disks across 40 subscriptions right now”?', ['Log Analytics workspace', 'Azure Resource Graph', 'Application Insights', 'Activity Log alerts'], 1, 'Resource Graph is the fast inventory query service over current resources across subscriptions — ideal for one-off and repeated audits.'),
    },
    {
      title: 'Azure Lighthouse',
      hook: 'A managed service provider needs to operate a customer’s Azure estate. Lighthouse delegates resources to the provider’s own tenant — no guest accounts, RBAC stays the control.',
      engine: 'flow',
      tags: ['lighthouse', 'msp', 'delegation'],
      nodes: [
        N('cust', 'Customer tenant · subscriptions', 'subscription', 0, 0, 'Contoso production'),
        N('offer', 'Lighthouse offer / delegation', 'layers', 1, 0, 'managedByTenants · authorized roles'),
        N('prov', 'Provider tenant · MSP', 'entra', 2, 0, 'service provider engineers + groups'),
        N('rbac', 'Provider RBAC', 'rbac', 2, 1, 'Reader · Contributor (PIM eligible)'),
        N('ops', 'Operate: monitor, patch, deploy', 'monitor', 1, 1, 'from the provider tenant'),
      ],
      edges: [E('cust', 'offer'), E('offer', 'prov'), E('prov', 'rbac'), E('rbac', 'ops'), E('ops', 'cust')],
      steps: [
        S('Customer delegates resources', 'DELEGATE', 'The customer (or an offer deployed to their subscription) creates a delegation: chosen subscriptions or resource groups are associated with the provider’s tenant (managedByTenants) with a list of authorized roles and principal IDs from the provider.', {
          at: 'offer', ok: ['cust', 'offer'], kv: [['Delegated scope', 'subscription or resource groups'], ['Authorizations', 'principal ID + role (e.g. Reader, Contributor)'], ['managedByTenants', 'provider tenant ID on the resource'], ['Revoke', 'customer can remove the delegation at any time']],
        }),
        S('Provider works from its own tenant', 'OPERATE', 'Provider engineers sign in to their own tenant and see the delegated subscriptions in the portal, CLI and APIs — no guest users created in the customer tenant. RBAC is checked against the delegation’s authorizations.', {
          at: 'prov', pkt: 'provider engineer → customer subscription', ok: ['offer', 'prov', 'rbac'], kv: [['No B2B guests', 'no guest accounts in the customer AD'], ['Permissions', 'only the roles in the delegation'], ['JIT', 'combine with PIM-eligible groups on the provider side'], ['Multi-tenant management', 'my customers view in the portal']],
        }),
        S('Audit and boundaries', 'RESULT', 'Every action appears in the customer’s activity log (and optionally the provider’s). Exclude sensitive resource groups or keep read-only on regulated data; make the delegation time-bound through access reviews. Lighthouse scales MSP operations without weakening tenant boundaries.', {
          at: 'ops', pkt: 'deploy patch → logged in customer tenant', ok: ['cust', 'offer', 'ops', 'rbac'], kv: [['Audit', 'customer activity log shows provider identity'], ['Limits', 'customer can revoke; condition tags can scope delegation'], ['Use cases', 'MSPs, internal central IT with separate tenants'], ['Compare', 'guest B2B invites vs structured Lighthouse delegation']],
        }),
      ],
      q: Q('How do provider engineers access a customer subscription with Azure Lighthouse?', ['As guest users invited into the customer tenant', 'Using identities from their own tenant authorized through a Lighthouse delegation with specific RBAC roles', 'With the customer’s Global Administrator password', 'Only through screenshots'], 1, 'Lighthouse projects the provider’s own identities into the customer scope via delegation — no guest accounts needed.'),
    },
    {
      title: 'Azure Arc',
      hook: 'Servers, Kubernetes clusters and databases outside Azure — on-premises, AWS, GCP, edge — can be projected into Azure and managed with the same policies, monitoring and tools.',
      engine: 'flow',
      tags: ['arc', 'hybrid', 'multicloud'],
      nodes: [
        N('srv', 'On-prem / AWS / GCP server', 'server', 0, 0, 'or Kubernetes cluster'),
        N('agent', 'Azure Arc agent', 'agent', 1, 0, 'outbound 443 · managed identity'),
        N('arc', 'Arc-enabled resource in Azure', 'layers', 2, 0, 'resource group · tags · policies'),
        N('gov', 'Azure Policy + Defender + Monitor', 'shield', 3, 0, 'applied like native resources'),
        N('ext', 'Extensions', 'refresh', 2, 1, 'AMA · Defender · custom scripts'),
      ],
      edges: [E('srv', 'agent'), E('agent', 'arc'), E('arc', 'gov'), E('arc', 'ext'), E('ext', 'srv')],
      steps: [
        S('Project the machine into Azure', 'ONBOARD', 'You install the Azure Connected Machine agent on the server or cluster. It authenticates with a service principal or managed identity and creates an Arc-enabled server resource in Azure — a representation of the machine tied to its resource group, tags and identity.', {
          at: 'arc', ok: ['srv', 'agent', 'arc'], kv: [['Agent', 'Azure Connected Machine agent (outbound 443 only)'], ['Representation', 'Microsoft.HybridCompute/machines resource'], ['Identity', 'system-assigned managed identity on the Arc resource'], ['Kubernetes', 'Arc-enabled Kubernetes / Arc data services']],
        }),
        S('Govern and monitor it like Azure', 'GOVERN', 'Once represented, Azure Policy, Defender for Cloud, Azure Monitor and RBAC apply to it. Assign the same initiative you use for Azure VMs (AMA, guest configuration, tag policies) and see compliance and secure score across on-premises and multicloud in one place.', {
          at: 'gov', pkt: 'policy: baseline audit ✓', ok: ['arc', 'gov', 'ext'], kv: [['Policy', 'guest configuration, AMA via DINE extension'], ['Defender', 'Defender for Servers on Arc machines'], ['Monitoring', 'metrics + logs via AMA to Log Analytics'], ['RBAC', 'the Arc resource is the scope for roles']],
        }),
        S('Extend with Azure services', 'EXTEND', 'Deploy VM extensions to Arc servers (custom script, Azure Monitor Agent, Key Vault certificate), run Azure Arc-enabled data services or App Services on Arc, and reach them through Azure Arc Gateway/private link if outbound internet is restricted.', {
          at: 'ext', pkt: 'deploy AMA extension → server', ok: ['arc', 'ext', 'srv', 'gov'], kv: [['Extensions', 'same extension platform as Azure VMs'], ['Network', 'outbound 443 to Arc endpoints; Azure Arc Gateway for proxy scenarios'], ['Limits', 'no control over hardware; updates optional via Arc'], ['Outcome', 'single control plane for hybrid and multicloud']],
        }),
      ],
      q: Q('What does onboarding a server to Azure Arc actually create?', ['A virtual machine running in Azure', 'A resource in Azure Resource Manager representing the server outside Azure, enabling policies, monitoring and extensions through a local agent', 'A VPN gateway', 'A new Entra tenant'], 1, 'Arc creates a managed resource for the external machine; the Connected Machine agent enables Azure management without moving the workload into Azure.'),
    },
    {
      title: 'Microsoft Defender for Cloud',
      hook: 'Posture management plus workload protection: secure score, recommendations, regulatory compliance and Defender plans that detect threats across Azure, multicloud and on-premises.',
      engine: 'flow',
      tags: ['defender for cloud', 'cspm', 'cwpp'],
      nodes: [
        N('est', 'Azure · AWS · GCP · Arc', 'layers', 0, 0, 'servers · storage · DB · containers'),
        N('cspm', 'Foundational CSPM', 'eye', 1, 0, 'secure score · recommendations · inventory'),
        N('plans', 'Defender plans (CWPP)', 'shield', 1, 1, 'Servers · Storage · SQL · Containers · App Service · DNS · Key Vault'),
        N('reg', 'Regulatory compliance', 'check', 2, 0, 'PCI DSS · ISO 27001 · SOC 2 dashboards'),
        N('inc', 'Security alerts → incidents', 'bolt', 2, 1, 'attack path analysis · alerts'),
      ],
      edges: [E('est', 'cspm'), E('est', 'plans'), E('cspm', 'reg'), E('plans', 'inc')],
      steps: [
        S('Assess posture: secure score', 'CSPM', 'Defender for Cloud continuously assesses resources against Microsoft cloud security benchmark and your own recommendations. Secure score shows how well you follow best practices; recommendations explain the risk, remediation steps and quick fix/automation.', {
          at: 'cspm', ok: ['est', 'cspm'], kv: [['Secure score', 'percentage of controls met'], ['Recommendations', 'e.g. enable MFA, restrict public storage, enable encryption'], ['Attack path analysis', 'graph of exploitable paths'], ['Quick fix', 'remediate from the portal (or via policy remediation)']],
        }),
        S('Protect workloads with Defender plans', 'CWPP', 'Enable paid Defender plans per workload type to get advanced threat detection: Defender for Servers (EDR + agentless scanning), Storage (malware/credential access), SQL (anomaly detection), Containers (image/vulnerability + runtime), App Service, DNS, Key Vault.', {
          at: 'plans', pkt: 'alert: anomalous storage access from unusual location', ok: ['est', 'plans', 'inc'], kv: [['Plans', 'Servers, Storage, SQL, Containers, App Service, Key Vault, DNS, Arm, APIs'], ['Coverage', 'Azure, AWS, GCP, on-premises via Arc'], ['Alerts', 'high-signal detections mapped to MITRE ATT&CK'], ['Incidents', 'group related alerts into a correlated incident']],
        }),
        S('Investigate and meet compliance', 'RESPOND', 'Security alerts (and Sentinel incidents) go to the SOC with context: affected resource, MITRE tactics, remediation. Regulatory compliance dashboards map assessments to standards (PCI DSS, ISO 27001, SOC 2) and export evidence for auditors.', {
          at: 'reg', pkt: 'PCI DSS 9.2 compliant ✓ evidence exported', ok: ['cspm', 'plans', 'reg', 'inc'], kv: [['Compliance', 'standards + custom assessments'], ['Export', 'continuous export to Log Analytics / Event Hubs / storage'], ['Integrations', 'Sentinel, Logic Apps, ticketing'], ['Continuous', 'posture trends + governance rules for SLA on recommendations']],
        }),
      ],
      q: Q('Which part of Defender for Cloud provides secure score and security recommendations without extra per-resource charges?', ['Defender for Servers', 'Foundational CSPM (cloud security posture management)', 'Microsoft Sentinel', 'Azure Firewall Premium'], 1, 'Foundational CSPM is free for all Azure subscriptions (and available for multicloud/Arc) and gives secure score, recommendations and inventory.'),
    },
    {
      title: 'Microsoft Sentinel',
      hook: 'A cloud-native SIEM and SOAR: collect security logs, detect with analytics rules, group into incidents, and automate response with playbooks.',
      engine: 'flow',
      tags: ['sentinel', 'siem', 'soar'],
      nodes: [
        N('conn', 'Connectors', 'link', 0, 0, 'Entra ID · Defender · firewall · Syslog · AWS'),
        N('law', 'Log Analytics workspace', 'log', 1, 0, 'SecurityEvents · SigninLogs · CommonSecurityLog'),
        N('ana', 'Analytics rules', 'bolt', 2, 0, 'scheduled KQL · near-real-time · fusion'),
        N('inc', 'Incident', 'flag', 3, 0, 'grouped alerts · severity · owner'),
        N('play', 'Automation playbook', 'pipeline', 3, 1, 'Logic App: block user · isolate VM · notify Teams'),
      ],
      edges: [E('conn', 'law'), E('law', 'ana'), E('ana', 'inc'), E('inc', 'play'), E('play', 'conn')],
      steps: [
        S('Collect security telemetry', 'COLLECT', 'Connectors bring logs into the Sentinel-enabled Log Analytics workspace: Microsoft first-party (Entra sign-in logs, Defender alerts, Office 365) and third-party (firewalls, AWS CloudTrail, syslog from Linux). Data Collection Rules shape what is ingested.', {
          at: 'law', pkt: 'SigninLogs + CommonSecurityLog', ok: ['conn', 'law'], kv: [['Data connectors', 'Entra ID, Defender XDR, Azure Activity, Syslog/CEF, AWS, GCP'], ['Storage', 'Log Analytics workspace with Sentinel enabled'], ['Cost', 'ingestion + retention; use analytics tier / DCR filters'], ['Time sync', 'normalize timestamps to UTC']],
        }),
        S('Detect with analytics rules', 'DETECT', 'Analytics rules run KQL on a schedule (e.g. every 5 min over last 15 min), near-real-time rules, or fusion rules that correlate Microsoft detections into multi-stage attack incidents. Each rule has severity, MITRE tactics and entity mapping.', {
          at: 'ana', pkt: 'rule: sign-in from impossible travel', ok: ['law', 'ana', 'inc'], kv: [['Rule types', 'scheduled · NRT · Microsoft security · fusion · anomaly · threat intelligence'], ['Entity mapping', 'account, IP, host, process → investigation graph'], ['Tuning', 'start alert-only; reduce false positives with exceptions/entity behavior']],
          code: { title: 'Scheduled analytics rule (KQL)', lang: 'KQL', text: `SigninLogs\n| where TimeGenerated > ago(1h)\n| where ResultType == 0\n| summarize Locations = make_set(Location), IPs = make_set(IPAddress), Attempts = count()\n    by UserPrincipalName\n| where array_length(Locations) > 1\n| extend AccountCustomEntity = UserPrincipalName, IPCustomEntity = tostring(IPs[0])` },
        }),
        S('Investigate incidents and automate', 'RESPOND', 'Rules create incidents that group related alerts for an analyst: investigate with the incident graph, entity timelines and notebooks. Automation rules trigger playbooks (Logic Apps) to respond — enrich with threat intel, post to Teams, disable a compromised account, isolate a host.', {
          at: 'play', pkt: 'playbook: disable user + notify SOC', ok: ['ana', 'inc', 'play', 'conn'], kv: [['Investigation', 'incident timeline, entity pages, exploration graph'], ['Automation', 'automation rules (trigger conditions → playbook)'], ['Playbook', 'Logic App with Sentinel connector (manual or automatic trigger)'], ['Metrics', 'MTTD/MTTR tracked per incident']],
        }),
      ],
      q: Q('What is the role of a playbook in Microsoft Sentinel?', ['It stores raw logs', 'It is a Logic App automation triggered by an incident or alert to perform response actions (notify, enrich, disable account, isolate host)', 'It is a KQL analytics rule', 'It is a dashboard'], 1, 'Playbooks are Logic Apps integrated with Sentinel that automate response and enrichment actions, triggered manually or by automation rules.'),
    },
    {
      title: 'Multi-region architecture',
      hook: 'One region is a single point of failure. Multi-region means active-active or active-passive deployments across two or more regions with global routing, replicated data and independent failure domains.',
      engine: 'flow',
      tags: ['multi-region', 'ha', 'dr'],
      nodes: [
        N('user', 'Global users', 'user', 0, 0, 'anycast / DNS'),
        N('fd', 'Front Door · WAF', 'frontdoor', 1, 0, 'global L7 entry · health probes'),
        N('a', 'Region A · West Europe (active)', 'region', 2, 0, 'App GW → App Service/AKS → SQL primary'),
        N('b', 'Region B · East US (active/standby)', 'region', 2, 1, 'App GW → App Service/AKS → SQL secondary'),
        N('data', 'Data replication', 'db', 1, 1, 'failover groups · GRS · Cosmos multi-write · replica'),
        N('ops', 'Independent ops per region', 'monitor', 2, 2, 'Key Vault · ACR replicas · monitoring'),
      ],
      edges: [E('user', 'fd'), E('fd', 'a'), E('fd', 'b'), E('a', 'data'), E('b', 'data'), E('ops', 'a'), E('ops', 'b')],
      steps: [
        S('Global entry with health-based routing', 'ROUTE', 'Front Door (or Traffic Manager) receives users at the nearest edge and routes to a healthy regional deployment. Health probes remove an unhealthy region from rotation automatically. WAF and TLS termination sit at the edge.', {
          at: 'fd', pkt: 'request → nearest healthy region', ok: ['user', 'fd', 'a', 'b'], kv: [['Routing', 'latency-based + priority failover'], ['Health', 'probe per origin group'], ['TLS / WAF', 'at the edge, one certificate'], ['DNS failover', 'Traffic Manager alternative (TTL-bound)']],
        }),
        S('Each region is a full, independent stack', 'DEPLOY', 'Each region holds its own App Service/App Gateway or AKS, Key Vault, ACR replica and monitoring. Regions can be active-active (both serve traffic) or active-passive (standby warm or cold). Avoid cross-region chatty calls in the request path.', {
          at: 'a', pkt: 'Region A: 100% · Region B: ready', ok: ['fd', 'a', 'b', 'ops'], kv: [['Active-active', 'both serve, highest availability, data conflict handling needed'], ['Active-passive', 'standby scaled down, failover by router/weights'], ['Per-region dependencies', 'Key Vault, ACR geo-replica, storage, identities'], ['Latency budget', 'keep requests within one region']],
        }),
        S('Replicate data deliberately', 'DATA', 'Choose per data store: active-active multi-write (Cosmos DB, some caches) or primary-secondary with async replication (SQL failover groups, PostgreSQL replicas, storage GRS). Know the RPO of each choice and match it to the session/routing strategy so users do not read stale or missing data.', {
          at: 'data', pkt: 'SQL: async geo-replica · RPO seconds', ok: ['a', 'b', 'data'], kv: [['Relational', 'failover groups (async) · RPO = replication lag'], ['Cosmos DB', 'multi-region writes, conflict resolution policy'], ['Blob', 'GRS / RA-GRS, failover'], ['Sessions', 'shared state in a replicated store or sticky routing'], ['Test', 'failover drills + chaos experiments']],
        }),
      ],
      q: Q('What is the key data trade-off between active-active and active-passive multi-region designs?', ['Cost only', 'Active-active serves writes in multiple regions and needs conflict handling and multi-write capable data stores; active-passive keeps one writer and relies on replication/failover, with an RPO equal to replication lag', 'Active-passive has no RPO', 'Active-active does not need health probes'], 1, 'Active-active improves availability and latency but requires conflict resolution and multi-master data services. Active-passive is simpler with a single writer but has failover RTO and replication-lag RPO.'),
    },
    {
      title: 'Automated compliance enforcement',
      hook: 'Compliance at scale is a loop: define controls as policy code, assign at management groups, auto-remediate, measure continuously, export evidence.',
      engine: 'flow',
      tags: ['compliance', 'policy as code', 'audit'],
      nodes: [
        N('code', 'Policy as code (Git)', 'terraform', 0, 0, 'definitions · initiatives · exemptions'),
        N('mg', 'Management group assignments', 'mgmt', 1, 0, 'inherited by all subscriptions'),
        N('enforce', 'Enforce + remediate', 'shield', 2, 0, 'Deny · DINE · Modify · audit'),
        N('measure', 'Compliance dashboard', 'monitor', 3, 0, 'Defender for Cloud regulatory standards'),
        N('evidence', 'Evidence export', 'backup', 3, 1, 'continuous export · auditor-ready reports'),
      ],
      edges: [E('code', 'mg'), E('mg', 'enforce'), E('enforce', 'measure'), E('measure', 'evidence'), E('evidence', 'code')],
      steps: [
        S('Turn controls into policy code', 'DEFINE', 'Map each control (e.g. “all data encrypted at rest with CMK”, “diagnostics sent to central workspace”, “no public IPs on corp workloads”) to Azure Policy definitions and group them into initiatives per standard (internal baseline, ISO 27001, PCI DSS). Keep them in Git with tests.', {
          at: 'code', ok: ['code', 'mg'], kv: [['Artifacts', 'policy definitions, initiatives (policy set definitions), assignments, exemptions'], ['Deployment', 'IaC pipeline applies at correct management groups'], ['Exemptions', 'documented, time-boxed, reviewed'], ['Built-ins', 'start with regulatory initiatives + Microsoft cloud security benchmark']],
        }),
        S('Enforce and auto-remediate', 'ENFORCE', 'Assign initiatives at management groups. New resources are checked at deploy time (Deny) or fixed automatically (DINE/Modify); existing ones are remediated by tasks. Defender for Cloud continuously assesses the same resources and maps them to standards.', {
          at: 'enforce', pkt: 'assignment enforced · remediation task running', ok: ['code', 'mg', 'enforce'], kv: [['Prevent', 'Deny policies for hard limits'], ['Fix', 'DINE/modify + remediation tasks'], ['Report', 'Audit policies for visibility before enforcing'], ['Exceptions', 'managed exemptions + compensating controls']],
        }),
        S('Measure, export evidence, improve', 'PROVE', 'Dashboards show compliance per standard and per management group; drift is an incident. Continuous export of assessments and regulatory compliance results to Log Analytics, Event Hubs or Storage gives auditors a queryable history. Feed gaps back into policy code and repeat.', {
          at: 'evidence', pkt: 'PCI DSS: 97% · 3 gaps assigned', ok: ['enforce', 'measure', 'evidence', 'code'], kv: [['Dashboard', 'Defender for Cloud → Regulatory compliance'], ['Export', 'continuous export → Log Analytics / storage (immutable)'], ['Audit', 'who changed policy: activity log + IaC PR history'], ['Cadence', 'monthly compliance review, quarterly control mapping refresh']],
        }),
      ],
      q: Q('Which combination best describes automated compliance enforcement in Azure?', ['Manual spreadsheet audits every year', 'Policy as code assigned at management groups, enforced and auto-remediated by policy effects, measured in Defender for Cloud with continuous evidence export', 'Only Deny policies at a single subscription', 'Turning on Defender plans only'], 1, 'Automated compliance combines IaC-managed policy assignments at MG scope, enforcement effects and remediation, continuous assessment, and exported evidence for auditors.'),
    },
  ],
};
