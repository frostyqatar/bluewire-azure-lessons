import { N, E, Z, S, Q, SC } from './dsl.js';

export const m15 = {
  id: 'iac',
  title: 'Infrastructure as Code (IaC)',
  tone: 'amber',
  blurb: 'Terraform, Bicep, ARM templates, state and locking, modules, Azure Verified Modules, dependencies, importing, drift, validation and deployment pipelines.',
  topics: [
    {
      title: 'Terraform',
      hook: 'Describe the desired infrastructure in HCL, preview the diff with plan, then let Terraform call Azure to make it real.',
      engine: 'flow',
      tags: ['terraform', 'hcl', 'plan'],
      nodes: [
        N('cfg', 'main.tf', 'terraform', 0, 0, 'resource azurerm_*'),
        N('init', 'terraform init', 'refresh', 1, 0, 'download providers'),
        N('plan', 'terraform plan', 'eye', 2, 0, 'refresh + diff + state'),
        N('apply', 'terraform apply', 'bolt', 2, 1, 'AzureRM API calls'),
        N('state', 'State', 'db', 1, 1, 'config ↔ real resource IDs'),
        N('az', 'Azure', 'vnet', 3, 1, 'created / updated resources'),
      ],
      edges: [E('cfg', 'init'), E('init', 'plan'), E('plan', 'apply'), E('apply', 'az'), E('plan', 'state'), E('apply', 'state')],
      steps: [
        S('Write the desired state', 'AUTHOR', 'Terraform configurations are declarative HCL files: providers, variables, resources and outputs. You describe what should exist (an Azure resource group, a VNet, a VM), not the steps to create it.', {
          at: 'cfg', ok: ['cfg'], kv: [['Provider', 'azurerm / azapi'], ['Resources', 'azurerm_resource_group · azurerm_virtual_network'], ['Variables', 'environment, location, address_space'], ['Remote state', 'configure the backend before the first apply']],
          code: { title: 'main.tf', lang: 'Bicep', text: `terraform {\n  required_providers { azurerm = { source = "hashicorp/azurerm", version = "~> 4.0" } }\n}\nresource "azurerm_resource_group" "app" {\n  name = "rg-orders-prod"\n  location = "westeurope"\n}\nresource "azurerm_virtual_network" "app" {\n  name = "vnet-orders"\n  location = azurerm_resource_group.app.location\n  resource_group_name = azurerm_resource_group.app.name\n  address_space = ["10.0.0.0/16"]\n}` },
        }),
        S('Plan compares config, state and reality', 'PLAN', 'terraform plan reads the state file (what Terraform believes exists), refreshes resources (optional), and computes a diff: + create, ~ update in place, - destroy, -/+ replace. Nothing changes in Azure during plan.', {
          at: 'plan', pkt: 'plan: +2 to add, ~1 to update, 0 to destroy', ok: ['cfg', 'init', 'plan', 'state'], kv: [['Reads', 'state + real resources + config'], ['Output', 'execution plan (review it in PRs)'], ['Sensitive', 'mark variables sensitive; they still land in state'], ['Lock', 'state is locked while plan/apply runs']],
        }),
        S('Apply converges Azure to the plan', 'APPLY', 'terraform apply executes the planned API calls through the AzureRM provider and updates the state file. Run it again with no changes and the plan is empty — idempotent convergence.', {
          at: 'apply', pkt: 'apply: creating vnet-orders…', ok: ['plan', 'apply', 'az', 'state'], kv: [['Order', 'dependency graph (implicit references)'], ['State update', 'after each resource'], ['Drift', 'next plan notices manual changes'], ['CI', 'plan on PR, apply on main with approvals']],
        }),
      ],
      q: Q('What does terraform plan compare to produce its diff?', ['Only the Terraform files', 'Your configuration, the Terraform state, and (after refresh) the real resources in Azure', 'The Azure bill and your budget', 'The last git commit'], 1, 'Plan refreshes current resource attributes, reads state and config, and shows the actions needed to converge.'),
    },
    {
      title: 'Azure Bicep',
      hook: 'Bicep is Azure’s first-party IaC language: cleaner syntax than ARM JSON, compiled to ARM templates, and no state file to manage.',
      engine: 'flow',
      tags: ['bicep', 'arm'],
      nodes: [
        N('b', 'main.bicep', 'terraform', 0, 0, 'resource · param · module'),
        N('c', 'bicep build', 'refresh', 1, 0, '→ ARM JSON (main.json)'),
        N('d', 'az deployment group create', 'bolt', 2, 0, 'deployment at scope'),
        N('arm', 'ARM deployment engine', 'scale', 2, 1, 'resource providers · idempotent'),
        N('what', 'what-if', 'eye', 1, 1, 'preview changes before deploy'),
        N('az', 'Azure resources', 'vnet', 3, 1, 'declared in the file'),
      ],
      edges: [E('b', 'c'), E('c', 'd'), E('d', 'arm'), E('arm', 'az'), E('what', 'arm')],
      steps: [
        S('Write Bicep', 'AUTHOR', 'Bicep files declare parameters, variables, resources and outputs. Resource types, API versions and properties mirror ARM. Modules (<code>module</code>) let you compose reusable files.', {
          at: 'b', ok: ['b'], kv: [['Clean syntax', 'no JSON brackets, comments, string interpolation'], ['Compiles to', 'ARM template JSON — same engine'], ['VS Code', 'extension gives validation + IntelliSense']],
          code: { title: 'main.bicep', lang: 'Bicep', text: `param location string = resourceGroup().location\nresource vnet 'Microsoft.Network/virtualNetworks@2023-11-01' = {\n  name: 'vnet-orders'\n  location: location\n  properties: {\n    addressSpace: { addressPrefixes: [ '10.0.0.0/16' ] }\n    subnets: [ { name: 'app', properties: { addressPrefix: '10.0.1.0/24' } } ]\n  }\n}\noutput vnetId string = vnet.id` },
        }),
        S('Preview with what-if', 'PREVIEW', 'bicep build compiles to ARM JSON (or the CLI transpiles on the fly). <code>az deployment group what-if</code> shows what the deployment would create, modify or delete — a plan without a state file.', {
          at: 'what', pkt: 'what-if: + create vnet-orders', ok: ['b', 'what', 'c'], kv: [['Scope', 'resource group / subscription / management group / tenant'], ['Preview', 'az deployment group what-if'], ['State', 'kept by Azure (deployment history), not by you']],
        }),
        S('Idempotent deployment', 'DEPLOY', 'az deployment group create sends the compiled template to Azure Resource Manager, which determines the operations and calls each resource provider. Re-running the same template changes nothing. Deployment history lives in Azure per resource group.', {
          at: 'az', pkt: 'deploying vnet-orders…', ok: ['c', 'd', 'arm', 'az'], kv: [['Engine', 'same ARM engine as templates'], ['Idempotent', 'desired state, incremental mode'], ['History', 'deployment records in the resource group'], ['Drift', 'not detected automatically — keep pipelines as the only path']],
        }),
      ],
      q: Q('Why does Bicep not need a state file like Terraform?', ['It does — stored in your repo', 'Azure Resource Manager tracks deployments and evaluates the template against live resources, so state is kept by the platform', 'Bicep only creates resources, never updates them', 'State is stored in Key Vault'], 1, 'ARM is a declarative deployment engine: it compares the template with current resource state each time, so no external state file is required.'),
    },
    {
      title: 'ARM Templates',
      hook: 'The native deployment language: a JSON document with parameters, variables, resources and outputs, executed by Azure Resource Manager.',
      engine: 'flow',
      tags: ['arm', 'json'],
      nodes: [
        N('t', 'template.json', 'terraform', 0, 0, 'schema · parameters · resources'),
        N('p', 'parameters file', 'terminal', 0, 1, 'dev.parameters.json'),
        N('arm', 'Azure Resource Manager', 'scale', 1, 1, 'validates + plans deployment'),
        N('rp', 'Resource providers', 'layers', 2, 1, 'Microsoft.Compute · Network · Storage'),
        N('az', 'Resources in scope', 'vnet', 3, 1, 'resource group / subscription'),
      ],
      edges: [E('t', 'arm'), E('p', 'arm'), E('arm', 'rp'), E('rp', 'az')],
      steps: [
        S('Template structure', 'CONCEPT', 'An ARM template has a schema, contentVersion, parameters, variables, resources and outputs. Resources reference each other with expressions like <code>[resourceId(...)]</code>; ARM derives the dependency order from those references.', {
          at: 't', ok: ['t', 'p'], kv: [['$schema', 'deploymentTemplate.json#'], ['parameters', 'typed inputs with defaults/allowed values'], ['resources', 'type, apiVersion, name, location, properties'], ['outputs', 'values returned to callers']],
          code: { title: 'template.json (excerpt)', lang: 'JSON', text: `{\n  "$schema": "https://schema.management.azure.com/schemas/2019-04-01/deploymentTemplate.json#",\n  "contentVersion": "1.0.0.0",\n  "parameters": {\n    "storageName": { "type": "string", "minLength": 3, "maxLength": 24 }\n  },\n  "resources": [\n    {\n      "type": "Microsoft.Storage/storageAccounts",\n      "apiVersion": "2023-05-01",\n      "name": "[parameters('storageName')]",\n      "location": "[resourceGroup().location]",\n      "sku": { "name": "Standard_ZRS" },\n      "kind": "StorageV2"\n    }\n  ]\n}` },
        }),
        S('Deploy at a scope', 'DEPLOY', 'You deploy the template with a scope: resource group, subscription, management group or tenant. A parameters file supplies environment-specific values. ARM validates the template and evaluates expressions before touching resources.', {
          at: 'arm', pkt: 'PUT deployments/orders-2026 …', ok: ['t', 'p', 'arm'], kv: [['Scopes', 'resourceGroup · subscription · managementGroup · tenant'], ['Modes', 'Incremental (default) · Complete (delete unlisted)'], ['Preview', 'what-if / validation'], ['Params file', 'dev.parameters.json · prod.parameters.json']],
        }),
        S('Providers do the work, idempotently', 'RESULT', 'ARM resolves dependencies and calls each resource provider (Microsoft.Network, Microsoft.Compute…). Running the same template again is idempotent; the deployment record shows every operation and error.', {
          at: 'az', pkt: 'storage account created', ok: ['arm', 'rp', 'az'], kv: [['Idempotent', 'same template + params = no change'], ['Dependencies', 'implicit via resourceId references, explicit dependsOn'], ['Debug', 'deployment operations list per resource'], ['Modern authoring', 'Bicep compiles to this — or export from the portal']],
        }),
      ],
      q: Q('How does an ARM template know to create the VNet before the VM that uses it?', ['It runs resources in the order they appear in the file', 'It derives dependencies from references (implicit) and dependsOn (explicit) and deploys in parallel where possible', 'You must list a manual order', 'ARM creates all resources at the same time regardless'], 1, 'ARM builds a dependency graph from resourceId/ reference expressions and explicit dependsOn, then deploys independent resources in parallel.'),
    },
    {
      title: 'Terraform state management',
      hook: 'The state file is Terraform’s memory: a map from your config to real Azure resource IDs and attributes. Lose it or corrupt it and Terraform forgets what it owns.',
      engine: 'flow',
      tags: ['state', 'terraform'],
      nodes: [
        N('cfg', 'Configuration', 'terraform', 0, 0, 'resource "azurerm_*"'),
        N('st', 'State file', 'db', 1, 0, 'resources[] → azure IDs + attributes'),
        N('az', 'Real Azure resources', 'vnet', 2, 0, '/subscriptions/…/virtualNetworks/…'),
        N('drift', 'Manual change', 'user', 2, 1, 'someone edits in the portal'),
        N('plan', 'Next plan', 'eye', 1, 1, 'refresh reads real attrs vs state vs config'),
      ],
      edges: [E('cfg', 'st'), E('st', 'az'), E('drift', 'az'), E('st', 'plan'), E('az', 'plan')],
      steps: [
        S('State maps code to real resources', 'CONCEPT', 'After apply, Terraform writes every managed resource to the state file: its type, name, Azure resource ID and attributes. On the next run, plan uses state to know which real objects correspond to which config blocks.', {
          at: 'st', ok: ['cfg', 'st', 'az'], kv: [['Contains', 'resource IDs, attributes, dependencies'], ['Count', '1 state object per resource instance'], ['Warning', 'state can contain secrets in plain text — protect it'], ['Rule', 'never edit state by hand — use terraform state commands']],
        }),
        S('Manual changes cause drift', 'DRIFT', 'Someone changes a tag or SKU in the portal. Terraform does not know until the next plan refreshes: it reads the real attributes, sees they differ from config, and proposes an update to bring them back.', {
          at: 'drift', pkt: 'portal: SKU changed to Premium', pktTone: 'warn', ok: ['az', 'drift'], warn: ['drift'], kv: [['Symptom', 'plan shows unexpected update/replace'], ['Cause', 'out-of-band change or provider drift'], ['Fix', 'apply to reconcile or import/refresh if intentional']],
        }),
        S('Move, import, split — carefully', 'OPERATE', 'Use <code>terraform state mv</code> when refactoring modules, <code>terraform import</code> to adopt existing resources, and treat state as sensitive data: remote backend, encryption, restricted access, versioning.', {
          at: 'plan', pkt: 'plan: ~ update tags …', ok: ['cfg', 'st', 'az', 'plan'], kv: [['Commands', 'state list · state show · state mv · state rm · import'], ['Backend', 'remote, locked, versioned'], ['Secrets', 'use sensitive = true; keep state access least-privilege'], ['Recovery', 'state rm + import re-adopts a resource']],
          code: { title: 'Everyday state commands', lang: 'Bash', text: `terraform state list\nterraform state show azurerm_virtual_network.app\nterraform import azurerm_resource_group.existing \\\n  /subscriptions/<sub>/resourceGroups/rg-existing\nterraform state mv azurerm_storage_account.old azurerm_storage_account.new` },
        }),
      ],
      q: Q('A resource created outside Terraform must now be managed by it. What do you do first?', ['Delete it and recreate with Terraform', 'Import it into state (terraform import) and align configuration until plan shows no changes', 'Hand-edit the state JSON to add it', 'Ignore it — Terraform will adopt it automatically'], 1, 'terraform import attaches an existing resource to a config block, then you refine config until the plan reports no changes.'),
    },
    {
      title: 'Remote backends and state locking',
      hook: 'Local state on one laptop does not work for a team. Move it to Azure Storage, lock it, and let pipelines own the applies.',
      engine: 'flow',
      tags: ['backend', 'locking', 'azure storage'],
      nodes: [
        N('dev', 'Developer / CI', 'terminal', 0, 0, 'terraform init + plan + apply'),
        N('stg', 'Storage account · tfstate', 'storage', 1, 0, 'container: tfstate · key: prod.tfstate'),
        N('lock', 'Blob lease lock', 'lock', 2, 0, 'one writer at a time'),
        N('az', 'Azure resources', 'vnet', 2, 1, 'managed by this state'),
        N('other', 'Second pipeline run', 'app', 1, 1, 'waits or fails on lock'),
      ],
      edges: [E('dev', 'stg'), E('dev', 'lock'), E('stg', 'az'), E('other', 'lock')],
      steps: [
        S('Configure a remote backend', 'CONCEPT', 'The azurerm backend stores state as a blob in an Azure Storage container. <code>terraform init</code> downloads it, and every command reads and writes state there. State is encrypted at rest, versioned and backed up.', {
          at: 'stg', ok: ['dev', 'stg'], kv: [['Backend', 'azurerm'], ['Storage', 'sttfstateprod / container tfstate'], ['Key', 'prod/orders.tfstate'], ['Security', 'no public access · Entra ID / SAS · versioning on']],
          code: { title: 'Backend block', lang: 'Bicep', text: `terraform {\n  backend "azurerm" {\n    resource_group_name  = "rg-tfstate"\n    storage_account_name = "sttfstateprod"\n    container_name       = "tfstate"\n    key                  = "prod/orders.tfstate"\n    use_azuread_auth     = true\n  }\n}` },
        }),
        S('Locking stops concurrent applies', 'LOCK', 'During plan/apply Terraform acquires a blob lease on the state blob. A second run gets “state locked” with the lock ID and waits or fails instead of corrupting state with parallel applies.', {
          at: 'lock', pkt: 'lease acquired · 1 writer', ok: ['dev', 'lock', 'stg'], off: ['other'], kv: [['Mechanism', 'Azure blob lease'], ['Second run', 'blocked: Error acquiring the state lock'], ['Force unlock', 'only after confirming the first run is dead'], ['CI', 'one pipeline stage applies per environment']],
        }),
        S('Pipelines own the apply', 'RESULT', 'Developers and CI run plan against the shared state; only the pipeline (with approvals) runs apply for prod. Enable blob versioning and soft delete so a corrupted or deleted state can be rolled back.', {
          at: 'az', pkt: 'apply from CI · state updated', ok: ['dev', 'stg', 'lock', 'az'], kv: [['Plan in PR', 'read-only with lock'], ['Apply', 'only on main/prod approval'], ['Recovery', 'blob versioning + soft delete'], ['Isolation', 'one state per environment and component']],
        }),
      ],
      q: Q('Two pipeline runs start terraform apply against the same remote state at the same time. What prevents them from corrupting state?', ['Nothing — Terraform allows concurrent applies', 'State locking (a blob lease in the azurerm backend) lets only one run hold the state at a time', 'The Azure API rejects concurrent calls', 'Terraform automatically merges states'], 1, 'The backend lock (blob lease) ensures a single writer; the second run waits or errors with the lock ID.'),
    },
    {
      title: 'Reusable infrastructure modules',
      hook: 'Stop copy-pasting VNet definitions. Package them as modules with inputs and outputs, version them, and compose them like functions.',
      engine: 'flow',
      tags: ['modules', 'reuse'],
      nodes: [
        N('root', 'Root module (env: prod)', 'terraform', 0, 0, 'calls modules with inputs'),
        N('net', 'Module: network', 'vnet', 1, 0, 'inputs: vnetName, addressSpace → outputs: subnetId'),
        N('app', 'Module: app-service', 'app', 1, 1, 'inputs: appName, subnetId'),
        N('reg', 'Registry / repo', 'layers', 2, 0, 'versioned module source'),
        N('state', 'State', 'db', 2, 1, 'root state references module resources'),
      ],
      edges: [E('root', 'net'), E('root', 'app'), E('net', 'app'), E('reg', 'net'), E('reg', 'app')],
      steps: [
        S('A module is a folder with inputs and outputs', 'CONCEPT', 'A module is any directory of Terraform (or Bicep) files. Variables/parameters are its inputs, outputs expose resource IDs to callers, and internal resources stay encapsulated. The root module composes children for each environment.', {
          at: 'net', ok: ['root', 'net', 'app'], kv: [['Inputs', 'vnetName, location, addressSpace'], ['Outputs', 'subnetId, vnetId'], ['Consumers', 'root module, or other modules via output wiring'], ['Naming', 'one module = one responsibility']],
        }),
        S('Wire outputs to inputs', 'COMPOSE', 'The root passes the network module’s <code>subnetId</code> output into the app module’s input. Terraform builds the dependency graph across modules automatically — the app waits for the subnet.', {
          at: 'app', pkt: 'subnetId → app module input', ok: ['root', 'net', 'app'], kv: [['Passing data', 'module.net.subnet_id'], ['Isolation', 'modules cannot see each other’s internals'], ['Environment variance', 'prod passes bigger SKUs via tfvars'], ['Avoid', 'god modules with 80 variables']],
          code: { title: 'Calling modules', lang: 'Bicep', text: `module network './modules/network/main.bicep' = {\n  name: 'network'\n  params: {\n    vnetName: 'vnet-orders-prod'\n    addressSpace: '10.0.0.0/16'\n  }\n}\n\nmodule app './modules/app/main.bicep' = {\n  name: 'app'\n  params: {\n    appName: 'app-orders-prod'\n    subnetId: network.outputs.subnetId\n  }\n}` },
        }),
        S('Version and test modules', 'RESULT', 'Publish modules to a registry or reference a git tag. Pin versions so a module change is a deliberate upgrade (review the plan!). Keep modules small, documented and tested with examples and automated plan/validate checks.', {
          at: 'reg', pkt: 'v2.1.0 pinned', ok: ['root', 'net', 'app', 'reg'], kv: [['Version pin', 'git ref / registry version'], ['Upgrades', 'bump version → review plan in PR'], ['Testing', 'terraform validate, plan in CI, unit tests (Terratest / Pester)'], ['Alternative', 'Azure Verified Modules for common resources']],
        }),
      ],
      q: Q('What is the main benefit of pinning a module to a specific version?', ['Deployments run faster', 'Module upgrades become deliberate and reviewable; the plan shows exactly what the new version changes', 'It removes the need for a state file', 'It prevents all drift'], 1, 'Version pinning keeps infrastructure reproducible and turns module updates into explicit, reviewable changes.'),
    },
    {
      title: 'Azure Verified Modules',
      hook: 'Microsoft-maintained Bicep and Terraform modules that follow the Well-Architected recommendations. Use them instead of writing yet another VNet module.',
      engine: 'flow',
      tags: ['avm', 'modules', 'best practice'],
      nodes: [
        N('avm', 'Azure Verified Module', 'layers', 0, 0, 'avm/res/network/virtual-network'),
        N('root', 'Your root deployment', 'terraform', 1, 0, 'module reference + params'),
        N('waf', 'WAF-aligned defaults', 'shield', 1, 1, 'zones · diagnostics · RBAC · naming'),
        N('az', 'Standardized resources', 'vnet', 2, 1, 'consistent, tested, supported'),
      ],
      edges: [E('avm', 'root'), E('root', 'az'), E('waf', 'avm')],
      steps: [
        S('What AVM is', 'CONCEPT', 'Azure Verified Modules (AVM) are Microsoft-owned, community-reviewed modules for Bicep and Terraform covering common Azure resources. Each has a consistent interface (names, parameters, outputs), tests, documentation and versioning.', {
          at: 'avm', ok: ['avm'], kv: [['Kinds', 'Resource modules (one resource) · Pattern modules (architectures)'], ['Languages', 'Bicep (public registry mcr.microsoft.com/bicep/avm/…) and Terraform (registry.terraform.io/modules/Azure/…)'], ['Lifecycle', 'Microsoft owns, versions, supports'], ['License', 'open source (MIT)']],
        }),
        S('Consume it like any module', 'CONSUME', 'Reference the module at a pinned version and pass parameters. You get secure defaults: TLS versions, diagnostic settings, zone redundancy, managed identity, locks and network rules — with overrides where your design differs.', {
          at: 'root', pkt: 'module avm/res/storage/storage-account', ok: ['avm', 'root', 'waf', 'az'], kv: [['Pinned', '0.14.3'], ['Defaults', 'HTTPS only, TLS 1.2, no public blob access, diagnostics'], ['Overrides', 'network rules, SKU, CMK'], ['Outputs', 'resourceId + resource name']],
          code: { title: 'Bicep AVM reference', lang: 'Bicep', text: `module storage 'br/public:avm/res/storage/storage-account:0.14.3' = {\n  name: 'storage'\n  params: {\n    name: 'stordersprod'\n    location: location\n    skuName: 'Standard_ZRS'\n    minimumTlsVersion: 'TLS1_2'\n    supportsHttpsTrafficOnly: true\n    allowBlobPublicAccess: false\n  }\n}` },
        }),
        S('When to use — and when not', 'RESULT', 'Use AVM for common building blocks to get tested, WAF-aligned defaults and faster delivery. Write your own module when you need organization-specific composition, or wrap AVM inside your platform modules to enforce your standards.', {
          at: 'az', pkt: 'deployed with AVM', ok: ['root', 'az', 'avm'], kv: [['Good fit', 'standard resources, landing zones, speed'], ['Wrap', 'platform module calls AVM + adds policy/tags'], ['Check', 'module version support policy and breaking changes'], ['Test', 'deploy to a sandbox subscription first']],
        }),
      ],
      q: Q('Why would a team choose Azure Verified Modules over writing their own resource modules from scratch?', ['They are the only way to deploy to Azure', 'They are Microsoft-maintained, tested, versioned and default to Well-Architected settings, saving time and reducing misconfiguration', 'They remove the need for pipelines', 'They are faster at runtime'], 1, 'AVM gives you supported, tested modules with consistent interfaces and secure defaults; your team can focus on composition and business-specific modules.'),
    },
    {
      title: 'Dependency management',
      hook: 'Azure will not let you create a NIC before its subnet exists. Declare resources and let implicit and explicit dependencies order the deployment.',
      engine: 'flow',
      tags: ['dependencies', 'dependsOn'],
      nodes: [
        N('rg', 'Resource group', 'layers', 0, 0, ''),
        N('vnet', 'VNet', 'vnet', 1, 0, '10.0.0.0/16'),
        N('sub', 'Subnet app', 'subnet', 2, 0, '10.0.1.0/24'),
        N('nic', 'NIC', 'link', 2, 1, 'needs subnet'),
        N('pip', 'Public IP', 'layers', 1, 1, 'independent of VNet'),
        N('vm', 'VM', 'vm', 3, 1, 'needs NIC (and maybe PIP)'),
      ],
      edges: [E('rg', 'vnet'), E('vnet', 'sub'), E('sub', 'nic'), E('nic', 'vm'), E('pip', 'vm')],
      steps: [
        S('Implicit dependencies come from references', 'IMPLICIT', 'When the NIC references <code>subnet.id</code>, the tool knows the NIC depends on the subnet. ARM/Bicep and Terraform build a directed graph and create independent resources (VNet and Public IP) in parallel.', {
          at: 'nic', ok: ['rg', 'vnet', 'sub', 'nic'], kv: [['Depends on', 'subnet app'], ['Declared by', 'referencing subnet.id / resourceId(...)'], ['Parallel', 'public IP can be created at the same time as the VNet']],
        }),
        S('Explicit dependsOn is the exception', 'EXPLICIT', 'Use <code>dependsOn</code> only when the dependency is not expressed through a property reference — for example a script extension that must run after a VM extension, or role assignments that must exist before a resource uses them.', {
          at: 'vm', pkt: 'create VM', ok: ['rg', 'vnet', 'sub', 'nic', 'pip', 'vm'], kv: [['Implicit', 'preferred — visible in the graph'], ['Explicit', 'dependsOn: [ resource ]'], ['Avoid', 'chains of dependsOn hiding real data flow'], ['Error clue', 'ResourceNotFound / not ready → missing dependency']],
        }),
        S('Dependency cycles and drift', 'WATCH OUT', 'Circular references are rejected at validation. Across tools, dependencies do not cross state boundaries — use outputs/remote state. And never rely on alphabetical ordering or luck: if a property does not carry the reference, add the explicit dependency.', {
          at: 'vm', ok: ['nic', 'vm', 'sub'], warn: ['vm'], kv: [['Cycle', 'A references B and B references A → validation error'], ['Cross-stack', 'terraform_remote_state / Bicep outputs'], ['Review', 'what-if / plan shows deployment order'], ['Failure', '“resource not found” often means a missing reference']],
        }),
      ],
      q: Q('You add a Custom Script Extension that must run after the VM extension. The template has no property referencing the earlier extension. What do you add?', ['Nothing — order in the file is enough', 'An explicit dependsOn on the earlier extension resource', 'A second resource group', 'A longer timeout'], 1, 'Without a property reference there is no implicit edge in the graph. dependsOn tells the engine to wait for the earlier resource.'),
    },
    {
      title: 'Resource importing',
      hook: 'Already have resources in Azure? Bring them under IaC without deleting them: import into Terraform state or generate Bicep from existing resources.',
      engine: 'flow',
      tags: ['import', 'brownfield'],
      nodes: [
        N('exist', 'Existing Azure resources', 'vnet', 0, 1, 'created in portal / clickops'),
        N('id', 'Resource IDs', 'terminal', 1, 0, 'az resource list / Resource Graph'),
        N('cfg', 'Matching config', 'terraform', 1, 1, 'resource blocks written to match'),
        N('imp', 'terraform import / generate', 'refresh', 2, 1, 'attach to state'),
        N('plan', 'Plan shows no changes', 'ok', 3, 1, 'now managed as code'),
      ],
      edges: [E('exist', 'id'), E('id', 'imp'), E('cfg', 'imp'), E('imp', 'plan')],
      steps: [
        S('Find the resource IDs', 'DISCOVER', 'List the existing resources and their Azure resource IDs (Azure Resource Graph, <code>az resource list</code>, portal JSON view). You need the exact ID to import, and the resource must be in the same tenant/subscription scope your provider is configured for.', {
          at: 'id', ok: ['exist', 'id'], kv: [['ID format', '/subscriptions/{sub}/resourceGroups/{rg}/providers/{type}/{name}'], ['Tools', 'az resource list · Azure Resource Graph · portal JSON view'], ['Tip', 'export a resource group template from the portal as a starting point']],
        }),
        S('Write config, then import', 'IMPORT', 'Write the resource block(s) and import each resource into state: <code>terraform import azurerm_linux_virtual_machine.app &lt;id&gt;</code>, or use import blocks. For Bicep/Terraform you can also start from generated config (aztfexport, portal export template).', {
          at: 'imp', pkt: 'import → state entry added', ok: ['exist', 'id', 'cfg', 'imp'], kv: [['Terraform', 'import block or terraform import'], ['Export tools', 'aztfexport (Terraform) · portal “Export template” → decompile to Bicep'], ['No downtime', 'resources are adopted, not recreated']],
          code: { title: 'Import block (Terraform 1.5+)', lang: 'Bicep', text: `import {\n  to = azurerm_virtual_network.app\n  id = "/subscriptions/00000000-0000-0000-0000-000000000000/resourceGroups/rg-orders/providers/Microsoft.Network/virtualNetworks/vnet-orders"\n}\n\nresource "azurerm_virtual_network" "app" {\n  name                = "vnet-orders"\n  resource_group_name = "rg-orders"\n  location            = "westeurope"\n  address_space       = ["10.0.0.0/16"]\n}` },
        }),
        S('Iterate until the plan is empty', 'VERIFY', 'The first plan after import usually shows differences (tags, sku, optional properties). Adjust the configuration to match reality (or decide to change reality) until the plan reports no changes. Then move apply into the pipeline.', {
          at: 'plan', pkt: 'plan: no changes ✓', ok: ['cfg', 'imp', 'plan'], kv: [['Goal', 'empty plan / what-if “no change”'], ['Then', 'pipeline owns applies'], ['Watch', 'secrets, diagnostic settings, locks generated outside your config'], ['Record', 'document imported scope in the repo']],
        }),
      ],
      q: Q('What is the goal state right after importing existing resources into IaC?', ['A plan that recreates everything', 'A plan with no changes — config matches reality — so future changes are intentional', 'Deleting the state', 'A second copy of the resources'], 1, 'Import adopts resources; aligning config until plan is empty proves the code now describes reality before you change anything.'),
    },
    {
      title: 'Configuration drift',
      hook: 'Someone changes a setting in the portal on Friday. By Monday your code and reality disagree. Drift detection is how IaC stays the source of truth.',
      engine: 'flow',
      tags: ['drift', 'compliance', 'reconcile'],
      nodes: [
        N('code', 'Git: desired state', 'terraform', 0, 0, 'main branch, PR-reviewed'),
        N('drift', 'Out-of-band change', 'user', 1, 0, 'portal / CLI / script'),
        N('az', 'Real Azure resources', 'vnet', 2, 0, 'now differs from code'),
        N('det', 'Detect: plan / what-if / drift job', 'eye', 1, 1, 'scheduled or PR-time'),
        N('fix', 'Reconcile: apply or update code', 'refresh', 2, 1, 'converge deliberately'),
      ],
      edges: [E('code', 'az'), E('drift', 'az'), E('az', 'det'), E('det', 'fix'), E('fix', 'az')],
      steps: [
        S('Drift is any difference between code and reality', 'CONCEPT', 'Configuration drift happens when Azure resources are changed outside the IaC pipeline: a hotfix in the portal, a script, or a manual scaling action. The code no longer describes what is deployed.', {
          at: 'drift', pkt: 'portal: added 0.0.0.0/0 to NSG', pktTone: 'warn', ok: ['code', 'az', 'drift'], warn: ['drift'], kv: [['Example', 'NSG rule opened to the internet'], ['Risk', 'security gap, inconsistent environments, failed next deploy'], ['Not drift', 'Azure platform updates / auto-scaling replicas (managed fields)']],
        }),
        S('Detect it on a schedule', 'DETECT', 'Terraform plan with refresh (or Azure Bicep/Landing Zone “what-if” / Azure Policy drift) surfaces differences. Run it on a schedule (nightly) and in PRs; alert on unexpected changes to security-relevant resources.', {
          at: 'det', pkt: 'plan: ~ NSG rule differs', ok: ['code', 'az', 'det'], warn: ['det'], kv: [['Terraform', 'terraform plan -detailed-exitcode (2 = drift)'], ['Native', 'what-if · Azure Policy · Deployment drift in ARM'], ['Pick', 'if the change is approved → update code; if not → apply']],
        }),
        S('Reconcile deliberately', 'RECONCILE', 'If the out-of-band change was a mistake, apply the code to revert it. If it was a legitimate hotfix, write it in code (PR) and re-apply so the next deployment does not undo it. Deny portal changes for critical scopes via Azure Policy or RBAC (Contributor PIM).', {
          at: 'fix', pkt: 'apply → back to desired state', ok: ['det', 'fix', 'az', 'code'], kv: [['Revert', 'apply code → drift removed'], ['Adopt', 'update code + PR → apply (no-op)'], ['Prevent', 'custom roles without write, deny locks, Azure Policy deny'], ['Audit', 'who changed what: Activity Log / Resource Graph']],
        }),
      ],
      q: Q('A hotfix was made directly in the Azure portal and works. Drift detection reports it. What is the right way to keep it?', ['Ignore the drift alert', 'Capture the change in code (pull request), review, merge, and run the pipeline so code and reality match', 'Run apply immediately to undo the hotfix', 'Delete the pipeline'], 1, 'Legitimate changes must flow back into the source of truth. Apply-then-ignore would revert the hotfix on the next deployment.'),
    },
    {
      title: 'Deployment validation',
      hook: 'Catch bad infrastructure before Azure sees it: lint, build, validate, plan/what-if, policy preflight — each gate cheaper than the next.',
      engine: 'flow',
      tags: ['validation', 'what-if', 'preflight'],
      nodes: [
        N('edit', 'Author edits', 'terminal', 0, 0, 'IDE + pre-commit hooks'),
        N('lint', 'Lint + format/compile', 'check', 1, 0, 'bicep build · terraform fmt/validate'),
        N('plan', 'Plan / what-if', 'eye', 2, 0, 'reviewable diff + cost estimate'),
        N('pol', 'Policy preflight', 'policy', 2, 1, 'what-if shows denied changes'),
        N('deploy', 'Deploy', 'bolt', 3, 1, 'only what passed the gates'),
      ],
      edges: [E('edit', 'lint'), E('lint', 'plan'), E('plan', 'pol'), E('pol', 'deploy')],
      steps: [
        S('Fast local checks first', 'LINT', 'Editors validate syntax and types as you type. Pre-commit hooks run formatters and linters: <code>bicep build</code> (catches syntax/type errors), <code>terraform fmt -check</code> and <code>terraform validate</code> (provider schema validation). Seconds, no Azure calls.', {
          at: 'lint', ok: ['edit', 'lint'], kv: [['Bicep', 'bicep build / lint (use the latest linter rules)'], ['Terraform', 'fmt -check · validate · tflint'], ['Security scanners', 'checkov / tfsec / trivy for misconfigurations'], ['Cost', 'milliseconds–seconds']],
        }),
        S('Plan and what-if: the reviewable diff', 'PLAN', 'The pipeline produces a plan/what-if on every PR: resources to add, change, delete. Reviewers see exactly what will happen. For Terraform, the plan file (or saved plan artifact) is what gets applied.', {
          at: 'plan', pkt: 'PR comment: plan +2 ~1 -0', ok: ['lint', 'plan', 'pol'], kv: [['Terraform', 'terraform plan -out=tfplan → apply tfplan'], ['Bicep/ARM', 'az deployment group what-if'], ['Review', 'required reviewer checks destructive changes'], ['Drift preview', 'refresh/compare against real resources']],
        }),
        S('Policy and deployment gates', 'PREFLIGHT', 'Azure Policy evaluates at deployment: what-if previews policy effects; during deployment, Deny policies block non-compliant resources, audit logs the rest. Add approvals for prod and a smoke test after deploy.', {
          at: 'pol', pkt: 'policy: allowed locations ✓', ok: ['plan', 'pol', 'deploy'], kv: [['Policy', 'deny: disallowed locations, SKUs, public IPs'], ['What-if', 'reports changes that would be denied'], ['Gates', 'PR approval + environment approval + smoke tests'], ['Post-deploy', 'verify outputs, run health checks, close the loop']],
          code: { title: 'Preview a deployment', lang: 'Azure CLI', text: `az bicep build --file main.bicep\naz deployment group what-if -g rg-orders -f main.json \\\n  -p @prod.parameters.json --result-format FullResourcePayloads\n\nterraform fmt -check -recursive\nterraform validate\nterraform plan -out=tfplan -detailed-exitcode` },
        }),
      ],
      q: Q('Why run what-if / terraform plan in the pull request instead of only during deployment?', ['It makes deployments faster', 'Reviewers see exactly what will be created, changed or deleted — and destructive or policy-blocked changes are caught before production', 'It replaces the need for tests', 'It is required by Azure'], 1, 'Plan/what-if turns infrastructure changes into a reviewable diff and a preflight for policy, long before apply touches production.'),
    },
    {
      title: 'Infrastructure deployment pipelines',
      hook: 'The pipeline is the only path to production. PR plan → review → merge → gated apply with locked state, approvals and automatic drift checks.',
      engine: 'flow',
      tags: ['pipeline', 'ci/cd', 'iac'],
      nodes: [
        N('pr', 'Pull request', 'pipeline', 0, 0, 'plan / what-if posted as comment'),
        N('rev', 'Review + policy check', 'eye', 1, 0, 'human + policy-as-code + cost'),
        N('ci', 'CI: validate + plan', 'check', 1, 1, 'on merge to main'),
        N('gate', 'Approval gate', 'lock', 2, 0, 'manual approval for prod'),
        N('apply', 'Apply job', 'bolt', 2, 1, 'apply saved plan · state locked'),
        N('smoke', 'Smoke test + drift job', 'monitor', 3, 1, 'verify · nightly plan'),
      ],
      edges: [E('pr', 'rev'), E('rev', 'ci'), E('ci', 'gate'), E('gate', 'apply'), E('apply', 'smoke')],
      steps: [
        S('Pull request: plan is part of the review', 'PR', 'A PR changing IaC runs validation and plan/what-if. The diff is posted to the PR: what is added, changed, replaced or destroyed. Reviewers comment on the plan, not only on the code.', {
          at: 'pr', pkt: 'plan → PR comment', ok: ['pr', 'rev'], kv: [['Checks', 'format, validate, lint, security scan, plan'], ['Artifact', 'saved plan / what-if output'], ['Secrets', 'pipeline uses workload identity federation, no stored keys'], ['Rule', 'no apply from laptops to prod']],
        }),
        S('Merge → CI → approval → apply', 'APPLY', 'On merge, CI runs plan again against the latest state and stores the plan artifact. The prod stage waits for an approval (environment check). Then apply runs with the locked remote state, using the exact plan that was approved.', {
          at: 'gate', pkt: 'awaiting approval · prod', ok: ['pr', 'rev', 'ci', 'gate'], kv: [['Identity', 'service connection / workload identity federation'], ['Approvals', 'environment approvals + business hours checks'], ['Locking', 'state backend lock held during apply'], ['Concurrency', 'one apply per environment at a time']],
        }),
        S('Verify and watch for drift', 'VERIFY', 'After apply, run smoke tests against outputs and endpoints. Schedule a nightly plan (read-only) to detect drift and alert if it is non-empty. Every deployment is tied to a commit, a plan and an approver.', {
          at: 'smoke', pkt: 'smoke ✓ · nightly drift: none', ok: ['gate', 'apply', 'smoke'], kv: [['Smoke tests', 'HTTP checks, resource queries, policy compliance'], ['Drift job', 'nightly plan → alert on changes'], ['Rollback', 'revert commit → pipeline applies previous known-good state'], ['Audit', 'pipeline logs + Azure Activity Log']],
          code: { title: 'Azure DevOps stage (shape)', lang: 'YAML', text: `stages:\n- stage: Plan\n  jobs:\n  - job: plan\n    steps:\n    - script: terraform plan -out=tfplan -detailed-exitcode\n    - publish: tfplan\n      artifact: tfplan\n- stage: Apply\n  dependsOn: Plan\n  jobs:\n  - deployment: apply\n    environment: prod        # approvals configured here\n    strategy:\n      runOnce:\n        deploy:\n          steps:\n          - download: current\n            artifact: tfplan\n          - script: terraform apply tfplan` },
        }),
      ],
      q: Q('Why does the apply job use the plan artifact produced earlier instead of running terraform apply directly?', ['It is faster', 'It guarantees production applies exactly the changes that were reviewed and approved, rather than a fresh plan that might differ', 'Artifacts are required by Terraform', 'It avoids the need for state locking'], 1, 'A saved plan is a promise: applying it executes precisely the reviewed diff. A fresh apply could include new changes since the review.'),
    },
  ],
};
