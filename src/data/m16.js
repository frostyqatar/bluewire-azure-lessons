import { N, E, Z, S, Q, SC } from './dsl.js';

export const m16 = {
  id: 'devops',
  title: 'Azure DevOps & CI/CD',
  tone: 'violet',
  blurb: 'Git branching, YAML pipelines, GitHub Actions, build and release pipelines, self-hosted agents, service connections, workload identity federation, artifacts, secrets, blue-green, canary, GitOps with Flux and rollback strategies.',
  topics: [
    {
      title: 'Git repositories and branching strategies',
      hook: 'How many branches? Three teams, three delivery rhythms — pick the branching model that fits each one.',
      engine: 'quiz',
      tags: ['git', 'branching', 'trunk-based'],
      scenarios: [
        SC('A SaaS team deploying several times a day',
          'A 12-person team releases multiple times per day and wants small, low-risk changes with fast feedback. Which branching strategy fits best?',
          ['GitFlow with long-lived develop and release branches', 'Trunk-based development: short-lived feature branches (under a day or two) merged to main behind feature flags', 'One branch per customer', 'No branches at all'], 1, 'Trunk-based development with small PRs and feature flags keeps integration continuous and makes releases boring. Long-lived branches create merge pain and delay feedback.',
          { facts: [['Deploys', 'many per day'], ['Team', '12 engineers'], ['Goal', 'small, low-risk changes']], tab: 'Daily SaaS releases' }),
        SC('A regulated product with scheduled quarterly releases',
          'An enterprise product releases twice a year with formal audit evidence, hotfixes needed for older versions, and testers working in parallel. What is a reasonable approach?',
          ['Trunk-based with no branches', 'Release branches (e.g. release/2026.1) cut from main, with cherry-picked hotfixes back to the release branch and forward-merged to main; GitFlow-like rigor where needed', 'A single shared branch and manual zip uploads', 'Forking the repo per release'], 1, 'Release branches let testers stabilize while main moves on. Hotfixes are cherry-picked and merged back so main does not lose fixes. Keep the ceremony proportional to the release cadence.',
          { facts: [['Releases', '2 per year'], ['Audit', 'required'], ['Hotfixes', 'needed for older versions']], tab: 'Quarterly regulated releases' }),
        SC('Two engineers disagree about a 3-week feature branch',
          'An engineer has worked on a branch for three weeks. Merging it triggers a day of conflict resolution and breaks main. What is the main lesson?',
          ['Use a bigger merge commit', 'Long-lived branches are the problem: integrate small changes frequently, hide incomplete work behind feature flags, and keep branches short-lived', 'Stop using Git', 'Rebase without review'], 1, 'Integration pain grows with branch age. Short-lived branches and feature flags decouple deploy from release so partial work can merge safely.',
          { facts: [['Branch age', '3 weeks'], ['Merge', 'conflicts + broken main'], ['Symptom', 'integration hell']], tab: 'Three-week branch' }),
      ],
    },
    {
      title: 'YAML pipelines',
      hook: 'One YAML file describes triggers, stages, jobs and steps. Push to main, watch validate → build → test → publish run in order.',
      engine: 'flow',
      tags: ['azure pipelines', 'yaml'],
      nodes: [
        N('git', 'Git push to main', 'github', 0, 0, 'trigger'),
        N('pipe', 'Pipeline: orders-ci', 'pipeline', 1, 0, 'azure-pipelines.yml'),
        N('agent', 'Agent (ubuntu-latest)', 'agent', 1, 1, 'Microsoft-hosted / self-hosted'),
        N('stages', 'Stages: Build → Test', 'layers', 2, 0, 'jobs run in parallel where possible'),
        N('art', 'Published artifact: drop', 'storage', 2, 1, 'app.zip · built once'),
      ],
      edges: [E('git', 'pipe'), E('pipe', 'agent'), E('agent', 'stages'), E('stages', 'art')],
      steps: [
        S('Trigger: the pipeline starts on an event', 'TRIGGER', 'The YAML declares triggers (branches, PRs, schedules). A push to main queues a new run: the pipeline is versioned with the code, so changes to CI are reviewed like code.', {
          at: 'git', pkt: 'push · commit a1b2c3 → main', ok: ['git', 'pipe'], kv: [['Trigger', 'branches: [ main ] · PR validation'], ['File', 'azure-pipelines.yml in repo root'], ['Run', 'queued with the commit SHA'], ['Benefit', 'reviewed, versioned, reproducible']],
        }),
        S('Stages, jobs, steps run on agents', 'RUN', 'Stages contain jobs, jobs run on agents, steps are scripts or tasks. Build compiles and runs unit tests, publishes test results and coverage, and publishes the artifact — once, to be promoted later.', {
          at: 'stages', pkt: 'job Build · checkout → restore → build → test', ok: ['pipe', 'agent', 'stages', 'art'], kv: [['Agent', 'ubuntu-latest (fresh VM per job)'], ['Stages', 'Build → Test → (deploy in separate pipeline)'], ['Fail fast', 'any failing step fails the job'], ['Artifact', 'drop/app.zip published once']],
          code: { title: 'azure-pipelines.yml', lang: 'YAML', text: `trigger:\n  branches: [ main ]\n\npool:\n  vmImage: ubuntu-latest\n\nvariables:\n  buildConfiguration: Release\n\nstages:\n- stage: Build\n  jobs:\n  - job: build\n    steps:\n    - task: UseDotNet@2\n      inputs: { version: '8.x' }\n    - script: dotnet restore && dotnet build -c $(buildConfiguration)\n    - script: dotnet test --logger trx --collect "Code coverage"\n    - publish: $(Build.ArtifactStagingDirectory)\n      artifact: drop` },
        }),
        S('Outputs are consumed downstream', 'HANDOFF', 'The published artifact (and test results, symbols) are attached to the run. A release pipeline or a later stage downloads the exact same artifact and deploys it with environment-specific settings — no rebuild per environment.', {
          at: 'art', pkt: 'artifact drop → deploy stage', ok: ['stages', 'art', 'pipe'], kv: [['Immutability', 'build once, deploy many'], ['Traceability', 'artifact linked to commit SHA'], ['Retention', 'policy per pipeline'], ['Environments', 'config injected at deploy, not baked in']],
        }),
      ],
      q: Q('Why should the release stage deploy the artifact built by CI instead of rebuilding the code for each environment?', ['Rebuilding is faster', 'The exact binaries that were tested are promoted; rebuilding risks different output and wastes time', 'Artifacts are required by Azure', 'YAML cannot run builds twice'], 1, 'Build once and promote the same artifact through environments so what you tested is what you ship.'),
    },
    {
      title: 'GitHub Actions',
      hook: 'A workflow in .github/workflows reacts to a GitHub event, runs jobs on runners, and logs in to Azure with OIDC — no stored cloud secret.',
      engine: 'flow',
      tags: ['github actions', 'workflow', 'oidc'],
      nodes: [
        N('ev', 'Event: push / PR', 'github', 0, 0, 'GitHub event'),
        N('wf', 'Workflow (.github/workflows)', 'pipeline', 1, 0, 'jobs · steps · needs'),
        N('run', 'Runner (ubuntu-latest)', 'agent', 1, 1, 'fresh VM per job'),
        N('oidc', 'azure/login with OIDC id-token', 'entra', 2, 1, 'federated credential exchange'),
        N('az', 'Azure deployment', 'app', 2, 2, 'webapp / app service / AKS'),
      ],
      edges: [E('ev', 'wf'), E('wf', 'run'), E('run', 'oidc'), E('oidc', 'az')],
      steps: [
        S('Events trigger workflows', 'TRIGGER', 'A workflow declares its trigger events (push, pull_request, workflow_dispatch, schedule). Jobs run on GitHub-hosted or self-hosted runners, and <code>needs</code> chains them (build → deploy).', {
          at: 'wf', ok: ['ev', 'wf'], kv: [['Events', 'push · pull_request · workflow_dispatch'], ['Jobs', 'build, deploy · needs: build'], ['Permissions', 'least privilege: contents: read, id-token: write'], ['Secrets', 'GitHub secrets or OIDC — never in YAML']],
        }),
        S('Log in to Azure without secrets', 'OIDC', 'With <code>permissions: id-token: write</code>, the job requests an OIDC token from GitHub. azure/login sends it to Entra ID, which matches the federated credential on the app registration and returns an Azure access token.', {
          at: 'oidc', pkt: 'GitHub OIDC JWT → Entra token', ok: ['run', 'oidc'], kv: [['Action', 'azure/login@v2 with client-id, tenant-id, subscription-id, OIDC'], ['Federated credential', 'issuer token.actions.githubusercontent.com · subject repo:org/repo:environment:prod'], ['No secret', 'nothing stored in GitHub']],
          code: { title: '.github/workflows/deploy.yml', lang: 'YAML', text: `name: deploy\non:\n  push: { branches: [ main ] }\npermissions:\n  id-token: write\n  contents: read\njobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n    - uses: actions/checkout@v4\n    - run: dotnet publish -c Release -o publish\n    - uses: actions/upload-artifact@v4\n      with: { name: app, path: publish }\n  deploy:\n    needs: build\n    runs-on: ubuntu-latest\n    environment: prod\n    steps:\n    - uses: actions/download-artifact@v4\n      with: { name: app, path: publish }\n    - uses: azure/login@v2\n      with:\n        client-id: \${{ vars.AZURE_CLIENT_ID }}\n        tenant-id: \${{ vars.AZURE_TENANT_ID }}\n        subscription-id: \${{ vars.AZURE_SUBSCRIPTION_ID }}\n    - uses: azure/webapps-deploy@v3\n      with: { app-name: app-orders, package: publish }` },
        }),
        S('Deploy with the federated identity', 'DEPLOY', 'The job now has a short-lived Azure token and deploys (web app, container, AKS, IaC). Environment protection rules can require reviewers before the prod job runs.', {
          at: 'az', pkt: 'deploy app.zip → app-orders', ok: ['wf', 'run', 'oidc', 'az'], kv: [['Scope', 'RBAC role on the target resource group/app'], ['Approvals', 'GitHub Environments protection rules'], ['Audit', 'workflow run + Entra sign-in logs'], ['Reusable', 'reusable workflows / composite actions']],
        }),
      ],
      q: Q('What must the federated credential on the Entra app registration match for azure/login to succeed?', ['The GitHub username', 'The issuer, the subject (repo and branch/environment) and the audience api://AzureADTokenExchange', 'The runner IP address', 'The GitHub personal access token'], 1, 'Entra only exchanges tokens whose issuer, subject and audience match the federated credential exactly.'),
    },
    {
      title: 'Build and release pipelines',
      hook: 'CI proves the code and produces an artifact; CD takes that exact artifact through environments with gates. Build once, deploy many.',
      engine: 'flow',
      tags: ['ci/cd', 'release', 'stages'],
      nodes: [
        N('ci', 'CI pipeline (build)', 'pipeline', 0, 0, 'restore · build · test · scan · publish'),
        N('art', 'Artifact drop', 'storage', 1, 0, 'immutable versioned package'),
        N('dev', 'Release stage: Dev', 'app', 2, 0, 'auto-deploy on every build'),
        N('test', 'Release stage: Test', 'app', 2, 1, 'integration tests + approval'),
        N('prod', 'Release stage: Prod', 'app', 3, 1, 'manual approval gate · prod config'),
      ],
      edges: [E('ci', 'art'), E('art', 'dev'), E('dev', 'test'), E('test', 'prod')],
      steps: [
        S('CI produces one artifact', 'BUILD', 'The build pipeline restores, compiles, runs unit tests, scans (SAST, dependencies, secrets) and publishes a versioned artifact. The version is unique and tied to a commit.', {
          at: 'ci', pkt: 'build #4821 ✓ → artifact app-1.4.2.zip', ok: ['ci', 'art'], kv: [['Output', 'versioned artifact + symbols + test results'], ['Versioning', 'semver or build number; never overwrite'], ['Quality gates', 'tests, coverage threshold, security scan'], ['Immutability', 'artifacts are never rebuilt']],
        }),
        S('CD promotes the same artifact through environments', 'PROMOTE', 'The release pipeline downloads the artifact and deploys to Dev automatically, runs integration tests in Test, and stops at an approval gate before Prod. Configuration comes from the environment, not the build.', {
          at: 'test', pkt: 'deploy app-1.4.2 → test', ok: ['art', 'dev', 'test'], kv: [['Dev', 'automatic, latest build'], ['Test', 'same artifact + integration tests'], ['Prod', 'approval gate (environment check)'], ['Config', 'app settings / Key Vault references per environment']],
        }),
        S('Gates and rollback', 'RESULT', 'Before Prod: approvals, business-hours checks, deployment gates (health checks, Azure Monitor alerts). If release succeeds, smoke tests confirm and the previous version remains deployable for rollback.', {
          at: 'prod', pkt: 'deploy app-1.4.2 → prod ✓', ok: ['dev', 'test', 'prod', 'art'], kv: [['Approvals', 'named approvers, audited'], ['Gates', 'invoke REST / query alerts before deploy'], ['Rollback', 'redeploy the previous artifact version'], ['Hygiene', 'artifact retention keeps rollback versions']],
          code: { title: 'Multi-stage deploy (shape)', lang: 'YAML', text: `stages:\n- stage: DeployDev\n  jobs:\n  - deployment: dev\n    environment: dev\n    strategy:\n      runOnce:\n        deploy:\n          steps:\n          - download: current\n            artifact: drop\n          - task: AzureWebApp@1\n            inputs: { azureSubscription: sc-orders, appName: app-orders-dev }\n- stage: DeployProd\n  dependsOn: DeployDev\n  jobs:\n  - deployment: prod\n    environment: prod     # approvals + checks here` },
        }),
      ],
      q: Q('Which gate belongs right before deploying to production?', ['Rebuilding the artifact', 'Environment approval(s) plus automated checks (tests, health gates, change window)', 'Deleting the previous release', 'Running the unit tests again for the first time'], 1, 'Production deployment should be gated by approvals and automated checks, using the artifact that already passed CI and lower environments.'),
    },
    {
      title: 'Self-hosted agents',
      hook: 'When pipelines must reach private endpoints or need specific hardware, run agents inside your network — and keep them patched and ephemeral.',
      engine: 'flow',
      tags: ['agents', 'private network'],
      nodes: [
        N('pipe', 'Pipeline job', 'pipeline', 0, 0, 'queued to agent pool'),
        N('pool', 'Agent pool: self-hosted-vnet', 'layers', 1, 0, 'ephemeral agents'),
        N('agent', 'Agent in subnet snet-agents', 'agent', 1, 1, '10.0.3.5 · managed identity'),
        N('pe', 'Private endpoints', 'pe', 2, 1, 'Key Vault · Storage · AKS API'),
        N('az', 'Deploy to private resources', 'app', 2, 2, 'no public exposure needed'),
      ],
      edges: [E('pipe', 'pool'), E('pool', 'agent'), E('agent', 'pe'), E('pe', 'az')],
      steps: [
        S('Microsoft-hosted vs self-hosted', 'CONCEPT', 'Microsoft-hosted agents are fresh VMs with public IPs, ideal for building and testing. They cannot reach resources behind private endpoints. Self-hosted agents run on VMs, VMSS or containers inside your VNet (or on-premises with network line of sight).', {
          at: 'agent', ok: ['pipe', 'pool', 'agent'], kv: [['Agent', 'Azure Pipelines agent (or Actions runner)'], ['Placement', 'subnet with route to private endpoints'], ['Identity', 'managed identity on the VMSS — no PATs/secrets in jobs'], ['Scaling', 'Azure Virtual Machine Scale Set agents (ephemeral)']],
        }),
        S('The job reaches private resources', 'RUN', 'The job is dispatched to an agent with network access to the private endpoints and private DNS (AKS API, Key Vault, ACR, Storage). Deployments to private clusters and databases work without opening anything to the internet.', {
          at: 'pe', pkt: 'deploy → private endpoint 10.0.2.10', ok: ['pool', 'agent', 'pe'], kv: [['Network', 'VNet integration + private DNS zone links'], ['NSG', 'allow agent subnet to private endpoints on 443'], ['No public IP', 'on targets'], ['DNS', 'private zone resolves target names to 10.x']],
        }),
        S('Treat agents as cattle', 'RESULT', 'Self-hosted agents are a security risk if long-lived and dirty: one job can leave credentials or files for the next. Use ephemeral scale-set agents destroyed after one job, patch images regularly, and restrict who can queue jobs to the pool.', {
          at: 'az', pkt: 'ephemeral agent destroyed after job', ok: ['agent', 'pe', 'az'], kv: [['Ephemeral', 'one job per agent instance'], ['Image', 'golden image rebuilt monthly with OS patches'], ['Permissions', 'pool-scoped, no secrets stored on the VM'], ['Cost', 'scale set scales to zero when idle']],
          code: { title: 'VM scale set agent pool registration', lang: 'Azure CLI', text: `# Create an Azure Virtual Machine Scale Set agent pool in Azure Pipelines:\n# Organization settings → Agent pools → Add pool → Azure virtual machine scale sets\n# - subscription, resource group, VMSS image, subnet, max agents\n# - organization-level managed identity gets Contributor on the resource group\n# Agents are created on demand and removed after one job.` },
        }),
      ],
      q: Q('Why are ephemeral self-hosted agents preferred over long-lived ones?', ['They are cheaper to run', 'Each job gets a clean machine, so artifacts, credentials or tampering from one job cannot affect the next', 'They do not need network access', 'They support more YAML features'], 1, 'Ephemeral agents prevent cross-job contamination and drift; long-lived agents accumulate state and become attractive targets.'),
    },
    {
      title: 'Service Connections',
      hook: 'A pipeline needs permission to deploy to Azure. A service connection is that trusted link — ideally using workload identity federation, not a stored secret.',
      engine: 'flow',
      tags: ['service connection', 'azure devops'],
      nodes: [
        N('job', 'Pipeline job', 'pipeline', 0, 0, 'uses service connection sc-orders'),
        N('sc', 'Service connection', 'link', 1, 0, 'ARM · workload identity federation'),
        N('sp', 'Entra app + service principal', 'entra', 2, 0, 'federated credential trusted'),
        N('rbac', 'Azure RBAC role', 'rbac', 2, 1, 'Contributor on rg-orders only'),
        N('az', 'Target resources', 'app', 3, 1, 'deployed by the pipeline'),
      ],
      edges: [E('job', 'sc'), E('sc', 'sp'), E('sp', 'rbac'), E('rbac', 'az')],
      steps: [
        S('The pipeline asks for the connection', 'CONNECT', 'Tasks reference the service connection by name (azureSubscription: sc-orders). Azure DevOps checks that the pipeline is authorized to use it and issues a credential to the task.', {
          at: 'sc', ok: ['job', 'sc'], kv: [['Type', 'Azure Resource Manager · workload identity federation (recommended)'], ['Scope', 'subscription or management group'], ['Authorization', 'all pipelines vs selected pipelines only'], ['Least privilege', 'one connection per environment / team']],
        }),
        S('Federation, not stored secrets', 'FEDERATE', 'The service connection is backed by an Entra app registration with a federated credential trusting Azure DevOps’ issuer (vstoken.dev.azure.com) and the connection’s subject. The task presents an OIDC token and gets a short Azure token — no secret to rotate or leak.', {
          at: 'sp', pkt: 'ADO OIDC token → Entra token', ok: ['job', 'sc', 'sp'], kv: [['Issuer', 'vstoken.dev.azure.com/<org-id>'], ['Subject', 'service connection / project / org identifiers'], ['Secret', 'none stored'], ['Rotation', 'automatic behind the scenes']],
        }),
        S('RBAC limits the blast radius', 'AUTHORIZE', 'The service principal has only the RBAC roles it needs at the narrowest scope: Contributor on the target resource group, or a custom deployment role. Keep prod and non-prod connections separate.', {
          at: 'az', pkt: 'deploy with scoped Contributor', ok: ['sc', 'sp', 'rbac', 'az'], kv: [['Scope', 'rg-orders-prod (not the subscription)'], ['Role', 'Website Contributor / custom deploy role'], ['Prod', 'separate connection + approval'], ['Audit', 'service connection usage in pipeline logs + Entra sign-in logs']],
          code: { title: 'Grant least-privilege RBAC to the service connection', lang: 'Azure CLI', text: `az role assignment create \\\n  --assignee-object-id $SC_PRINCIPAL_ID \\\n  --assignee-principal-type ServicePrincipal \\\n  --role "Website Contributor" \\\n  --scope /subscriptions/$SUB/resourceGroups/rg-orders-prod` },
        }),
      ],
      q: Q('Why is a workload identity federation service connection safer than one storing a client secret?', ['It is faster', 'Nothing long-lived is stored: the pipeline exchanges a short-lived OIDC token from Azure DevOps, and the federated credential only trusts that specific connection', 'It does not need RBAC roles', 'It works without a service principal'], 1, 'Federation removes stored secrets. The trust is pinned to the DevOps issuer and the connection’s subject, so there is no credential to leak or rotate manually.'),
    },
    {
      title: 'Workload Identity Federation',
      hook: 'Connect Azure DevOps to Azure with zero secrets: the pipeline’s OIDC token is exchanged for an Entra access token through a federated credential.',
      engine: 'flow',
      tags: ['oidc', 'federation', 'azure devops'],
      nodes: [
        N('job', 'Azure DevOps job', 'pipeline', 0, 0, 'System.AccessToken / OIDC'),
        N('ado', 'Azure DevOps OIDC issuer', 'entra', 1, 0, 'vstoken.dev.azure.com/<org-id>'),
        N('fc', 'Federated credential', 'key', 2, 0, 'issuer + subject + audience'),
        N('sp', 'App registration / SP', 'entra', 2, 1, 'API.AzureDevOps / service connection'),
        N('az', 'Azure resource', 'app', 3, 1, 'deployed with scoped RBAC'),
      ],
      edges: [E('job', 'ado'), E('ado', 'fc'), E('fc', 'sp'), E('sp', 'az')],
      steps: [
        S('The job requests an id-token', 'TOKEN', 'Azure Pipelines tasks that support workload identity federation request an OIDC token for the service connection. The token is a signed JWT from Azure DevOps with issuer, subject and audience describing the organization, project and connection.', {
          at: 'ado', pkt: 'OIDC JWT · iss vstoken.dev.azure.com', ok: ['job', 'ado'], kv: [['Issuer', 'vstoken.dev.azure.com/<org-guid>'], ['Subject', 'sc://<org>/<project>/<connection>/<guid> (varies by scenario)'], ['Lifetime', 'short-lived'], ['Audience', 'api://AzureADTokenExchange']],
        }),
        S('Entra validates against the federated credential', 'EXCHANGE', 'The app registration holds a federated credential created by the service connection wizard. Entra checks issuer and subject match, then returns an Azure access token for the service principal.', {
          at: 'fc', pkt: 'match ✓ → Entra access token', ok: ['ado', 'fc', 'sp'], kv: [['Match', 'issuer + subject + audience'], ['Result', 'access token for management.azure.com / target resource'], ['No secret', 'no client secret, certificate or PAT in the flow'], ['Multi-tenant?', 'credential lives on that one app registration']],
        }),
        S('Least-privilege deployment', 'DEPLOY', 'The token carries the service principal’s RBAC roles. Grant narrow roles per environment, review service connection users, and use separate connections for dev and prod.', {
          at: 'az', pkt: 'deploy ✓', ok: ['fc', 'sp', 'az'], kv: [['Access', 'service connection users / pipeline permissions'], ['Roles', 'scoped to resource group'], ['Monitor', 'Entra sign-in logs show the app and the federated credential'], ['Other scenarios', 'GitHub Actions, AKS workload identity, Terraform Cloud, GitHub-hosted runners']],
        }),
      ],
      q: Q('During a federated login, who issues the token that Entra ID validates against the federated credential?', ['Microsoft Entra ID itself', 'The external identity provider — for Azure DevOps it is the Azure DevOps OIDC issuer (vstoken.dev.azure.com)', 'The self-hosted agent', 'Azure Key Vault'], 1, 'The workload’s platform (Azure DevOps, GitHub, AKS) issues a signed OIDC token; Entra validates it against the federated credential and issues the Azure token.'),
    },
    {
      title: 'Artifact management',
      hook: 'Packages, shared libraries and pipeline outputs belong in a versioned feed — not in someone’s Downloads folder.',
      engine: 'flow',
      tags: ['artifacts', 'feeds', 'packages'],
      nodes: [
        N('build', 'Producer pipeline', 'pipeline', 0, 0, 'publishes package 1.4.2'),
        N('feed', 'Azure Artifacts feed', 'storage', 1, 0, 'nuget · npm · maven · python · universal'),
        N('ver', 'Versions', 'layers', 1, 1, '1.4.2 (immutable) · views @release'),
        N('down', 'Consumer pipeline / project', 'app', 2, 0, 'upstream source → restore'),
        N('ret', 'Retention & policies', 'clock', 2, 1, 'keep last N versions · quarantine'),
      ],
      edges: [E('build', 'feed'), E('feed', 'ver'), E('feed', 'down'), E('ret', 'feed')],
      steps: [
        S('Publish versioned packages', 'PUBLISH', 'A build pipeline packs its output (NuGet, npm, Maven, Python or universal packages) and pushes it to an Azure Artifacts feed with an immutable version. Consumers restore from the feed instead of copying binaries.', {
          at: 'feed', pkt: 'push Orders.Contracts 1.4.2', ok: ['build', 'feed'], kv: [['Feed', 'shared internal feed'], ['Version', 'immutable — a published version cannot be overwritten'], ['Immutability', 'prevents supply-chain surprises'], ['Pipeline artifacts', 'also accepted for direct deploy handoff']],
        }),
        S('Consume through upstreams and views', 'CONSUME', 'Consumer projects add the feed as a package source (plus upstreams like nuget.org) and pin versions. Views such as @release expose only packages promoted as good, so consumers do not pick up pre-release builds accidentally.', {
          at: 'down', pkt: 'dotnet restore → 1.4.2', ok: ['feed', 'ver', 'down'], kv: [['Upstreams', 'npmjs, nuget.org, PyPI — cached in the feed'], ['Views', '@local, @prerelease, @release'], ['Pinning', 'exact versions in lock files'], ['Audit', 'who published what and when']],
          code: { title: 'Publish + consume', lang: 'YAML', text: `# producer\n- task: NuGetCommand@2\n  inputs:\n    command: push\n    packagesToPush: $(Build.ArtifactStagingDirectory)/*.nupkg\n    publishVstsFeed: orders/orders-feed\n\n# consumer\n- task: NuGetAuthenticate@1\n- script: dotnet restore --source https://pkgs.dev.azure.com/contoso/_packaging/orders-feed/nuget/v3/index.json` },
        }),
        S('Retention, quarantine and permissions', 'GOVERN', 'Retention policies keep the last N versions and recover deleted packages for a window. Configure feed permissions (who can publish vs read) and review package quarantine/security scanning for suspicious publishes.', {
          at: 'ret', pkt: 'retention: last 30 versions', ok: ['feed', 'ver', 'ret'], kv: [['Retention', 'max versions per package + days to keep deleted'], ['Permissions', 'readers vs contributors per feed'], ['Quarantine', 'review potentially malicious packages on publish'], ['Dependencies', 'one feed per org, not per team sprawl']],
        }),
      ],
      q: Q('Why must a package version in a feed be immutable?', ['To save storage', 'So builds are reproducible: restoring 1.4.2 always yields the same bits, and nobody can silently change a published package', 'Because Azure Artifacts requires it for billing', 'To make restores faster'], 1, 'Immutable versions guarantee reproducibility and supply-chain integrity — consumers pin a version they can trust.'),
    },
    {
      title: 'Pipeline secrets management',
      hook: 'Secrets in YAML are one git commit away from a leak. Keep them in Key Vault, fetch them at runtime with an identity, and mask them in logs.',
      engine: 'flow',
      tags: ['secrets', 'key vault', 'pipelines'],
      nodes: [
        N('pipe', 'Pipeline', 'pipeline', 0, 0, 'no secrets in YAML'),
        N('kv', 'Key Vault', 'kv', 1, 0, 'secrets · RBAC · private endpoint'),
        N('id', 'Workload identity (service connection)', 'mi', 1, 1, 'Key Vault Secrets User'),
        N('var', 'Secret variable → task input', 'lock', 2, 0, 'masked in logs · runtime only'),
        N('target', 'Deployment target', 'app', 2, 1, 'App Service settings / AKS secret'),
      ],
      edges: [E('pipe', 'kv'), E('id', 'kv'), E('kv', 'var'), E('var', 'target')],
      steps: [
        S('Nothing secret lives in the repository', 'CONCEPT', 'YAML, variable files and Dockerfiles stay in git; none of them contain secrets. The pipeline reads secrets at runtime from Key Vault (or a variable group linked to Key Vault) using its workload identity.', {
          at: 'kv', ok: ['pipe', 'id', 'kv'], kv: [['Store', 'Azure Key Vault · secrets, certs, keys'], ['Access', 'service connection identity has Key Vault Secrets User'], ['Prevent', 'secret scanning + pre-commit hooks + push protection'], ['Never', 'echo $SECRET or print env in scripts']],
        }),
        S('Secrets are fetched, masked, used', 'FETCH', 'Tasks request only the secret names they need (e.g. KeyVault@2 or a Key Vault variable group). The agent registers each value as a secret so logs print *** even if echoed. Values live in the job process memory only.', {
          at: 'var', pkt: 'SqlPassword = *** (masked)', ok: ['pipe', 'kv', 'id', 'var'], kv: [['Fetch', 'task with service connection to Key Vault'], ['Masking', 'registered secrets replaced with *** in logs'], ['Scope', 'secret variables not automatically mapped to env — map only what is needed'], ['Fork PRs', 'no access to secrets by default']],
          code: { title: 'Fetch secrets at runtime', lang: 'YAML', text: `steps:\n- task: AzureKeyVault@2\n  inputs:\n    azureSubscription: sc-orders-prod   # workload identity federation\n    KeyVaultName: kv-orders-prod\n    SecretsFilter: 'SqlAdminPassword,ApiKey'\n    RunAsPreJob: false\n\n- script: |\n    # never echo secrets; map explicitly to the process that needs them\n    az webapp config appsettings set -g rg-orders -n app-orders \\\n      --settings "SqlPassword=$(SqlAdminPassword)"\n  env:\n    SqlAdminPassword: $(SqlAdminPassword)` },
        }),
        S('Prefer federation to stored secrets', 'RESULT', 'For Azure deployments, workload identity federation removes long-lived cloud secrets entirely. When an app needs a secret at runtime, store it in Key Vault and use managed identity/Key Vault references instead of baking it into pipeline variables.', {
          at: 'target', pkt: 'deploy without secret in logs', ok: ['kv', 'var', 'id', 'target'], kv: [['Deployment auth', 'federated service connection'], ['App runtime', 'managed identity + Key Vault reference'], ['Rotation', 'Key Vault versioning — pipelines fetch latest'], ['Audit', 'Key Vault access logs tie each read to the pipeline identity']],
        }),
      ],
      q: Q('Which practice is required so that an accidentally echoed secret variable does not appear in pipeline logs?', ['Base64-encoding the secret in YAML', 'Registering the value as a secret (Key Vault task / secret variable), which makes the agent mask it as *** in logs', 'Putting secrets only in the prod stage', 'Storing secrets in the pipeline name'], 1, 'Secret variables and Key Vault task outputs are registered with the agent and masked in logs — but the primary rule is still never to echo them.'),
    },
    {
      title: 'Blue-Green deployments',
      hook: 'Two identical environments: Blue serves production, Green gets the new release. Switch the router once Green passes smoke tests — rollback is just switching back.',
      engine: 'flow',
      tags: ['blue-green', 'zero downtime'],
      nodes: [
        N('user', 'Users', 'user', 0, 0, 'shop.contoso.com'),
        N('router', 'Router · Front Door / App GW', 'frontdoor', 1, 0, '100% → Blue'),
        N('blue', 'Blue · v1.4 LIVE', 'app', 2, 0, 'serving 100% traffic'),
        N('green', 'Green · v1.5', 'app', 2, 1, 'deployed + smoke tested'),
        N('db', 'Database', 'db', 3, 1, 'backward-compatible schema'),
      ],
      edges: [E('user', 'router'), E('router', 'blue'), E('router', 'green'), E('blue', 'db'), E('green', 'db')],
      steps: [
        S('Blue is live; Green is deployed beside it', 'DEPLOY', 'Production traffic goes to Blue (v1.4). The pipeline deploys v1.5 to the idle Green environment — same infrastructure spec — and runs smoke tests there without touching users.', {
          at: 'green', pkt: 'deploy v1.5 → green', ok: ['router', 'blue', 'green'], kv: [['Blue', 'v1.4 · 100% traffic'], ['Green', 'v1.5 · deployed, tested'], ['Smoke tests', 'health, critical paths, synthetic checks against Green’s own hostname'], ['Database', 'shared — schema must be compatible with both versions']],
        }),
        S('Flip the router', 'SWITCH', 'Change the router to send traffic to Green: a Front Door origin weight, Traffic Manager weight, Application Gateway backend pool, App Service slot swap, or DNS switch. Users land on v1.5 within seconds.', {
          at: 'router', pkt: 'shop.contoso.com → Green (v1.5)', ok: ['user', 'router', 'green'], off: ['blue'], callout: { at: 'router', text: 'traffic switch — not a rebuild', tone: 'info' }, kv: [['Mechanism', 'Front Door / TM weight, App GW pool, slot swap, DNS'], ['Cutover time', 'seconds–minutes (no rebuild)'], ['Sessions', 'drain or accept re-login; sticky sessions on old backend end'], ['Monitor', 'error rate, latency, business KPIs right after the flip']],
        }),
        S('Blue stays warm for instant rollback', 'ROLLBACK', 'If v1.5 misbehaves, flip the router back to Blue — still running the last known good version — and investigate Green offline. On the next release the colours swap roles. Clean up carefully: keep Blue until Green proves stable for an agreed bake time.', {
          at: 'blue', pkt: 'rollback → Blue (v1.4)', pktTone: 'warn', ok: ['user', 'router', 'blue'], warn: ['green'], kv: [['Rollback', 'router flip back, seconds'], ['Cost', 'double infrastructure during cutover'], ['DB changes', 'expand-contract migrations: never break v1.4 while Blue can receive traffic'], ['Bake time', 'e.g. 24–48 h before decommissioning Blue']],
          code: { title: 'App Service slot swap (blue-green)', lang: 'Azure CLI', text: `# deploy new version to the staging slot (green)\naz webapp deployment source config-zip -g rg-app -n app-orders \\\n  --slot staging --src app-1.5.zip\n\n# smoke test: https://app-orders-staging.azurewebsites.net/health\n# swap: production <-> staging\naz webapp deployment slot swap -g rg-app -n app-orders \\\n  --slot staging --target-slot production\n\n# rollback = swap again` },
        }),
      ],
      q: Q('What database rule makes blue-green deployments safe?', ['Never change the database', 'Schema changes must be backward compatible with both versions (expand-contract) because Blue may still serve or receive rollback traffic', 'Apply migrations only after the traffic switch', 'Use a separate database per colour permanently'], 1, 'Both colours share the data. Expand-contract migrations keep the old and new code working during the switch and the rollback window.'),
    },
    {
      title: 'Canary deployments',
      hook: 'Release to 1% of users first. If the metrics stay healthy, widen to 5%, 25%, 100% — if not, shift traffic back automatically.',
      engine: 'flow',
      tags: ['canary', 'progressive delivery'],
      nodes: [
        N('user', 'Users', 'user', 0, 0, 'weighted routing'),
        N('router', 'Front Door / TM / App GW', 'frontdoor', 1, 0, 'traffic split by weight'),
        N('stable', 'Stable · v1.4', 'app', 2, 0, '95% of traffic'),
        N('canary', 'Canary · v1.5', 'app', 2, 1, '5% of traffic'),
        N('metrics', 'Metrics + health', 'monitor', 3, 1, 'error rate · latency · business KPIs'),
      ],
      edges: [E('user', 'router'), E('router', 'stable'), E('router', 'canary'), E('canary', 'metrics')],
      steps: [
        S('Route a small slice to the canary', 'SHIFT 5%', 'Deploy v1.5 to a separate backend/canary target and send 5% of traffic to it (weighted routing at Front Door, Traffic Manager, Application Gateway, or a service mesh). Real users exercise the new code under production load.', {
          at: 'canary', pkt: '5% of requests → v1.5', ok: ['user', 'router', 'stable', 'canary', 'metrics'], kv: [['Canary', '5% of traffic'], ['Stable', '95%'], ['Blast radius', '5% of users'], ['Session affinity', 'keep a user on one version during the test']],
        }),
        S('Metrics decide: promote or abort', 'EVALUATE', 'After a soak period (e.g. 30–60 minutes), compare canary and stable: error rate, p95 latency, saturation, and business signals (conversion, checkout success). Automated analysis or a release gate approves the next step.', {
          at: 'metrics', pkt: 'canary error rate 0.2% vs stable 0.2% ✓', ok: ['canary', 'metrics', 'router'], kv: [['Healthy', 'error rate, latency, KPIs within thresholds'], ['Unhealthy', 'rollback: weight → 0%'], ['Automation', 'Flagger / Argo Rollouts / Azure Load Testing + pipelines'], ['Sample size', 'enough traffic for statistical signal']],
        }),
        S('Progressive promotion', 'SHIFT 100%', 'Widen in steps — 5% → 25% → 50% → 100% — with an evaluation between each. If anything degrades, shift traffic back to stable and keep v1.5 for offline debugging.', {
          at: 'stable', pkt: '100% → v1.5 (new stable)', ok: ['user', 'router', 'stable', 'canary'], kv: [['Steps', '5 → 25 → 50 → 100'], ['Rollback', 'set canary weight to 0'], ['Observability', 'deploy markers in App Insights so metrics can be split by version'], ['Compare', 'blue-green = 0/100 switch; canary = gradual']],
          code: { title: 'Weighted routing (concept)', lang: 'Azure CLI', text: `# Front Door / Traffic Manager style weighted split:\n#   stable  endpoint weight 95\n#   canary  endpoint weight 5\n# After evaluation:\n#   stable 50 / canary 50  ->  stable 0 / canary 100 (promoted)\n# Or rollback:\n#   stable 100 / canary 0` },
        }),
      ],
      q: Q('What is the main advantage of a canary release over a full blue-green switch?', ['It needs no monitoring', 'It limits exposure: only a small slice of real traffic hits the new version before full rollout, and metrics decide promotion', 'It avoids databases', 'It requires no second environment'], 1, 'Canary exposes a small percentage of real users first, so problems affect fewer people and are caught with real production signals before full promotion.'),
    },
    {
      title: 'GitOps with Flux',
      hook: 'Git is the source of truth for the cluster. Flux inside AKS pulls manifests and reconciles continuously — even after manual kubectl changes.',
      engine: 'flow',
      tags: ['gitops', 'flux', 'aks'],
      nodes: [
        N('git', 'Git repo · manifests', 'github', 0, 0, 'apps/orders · overlays/prod'),
        N('flux', 'Flux controller in AKS', 'refresh', 1, 1, 'source + kustomize + helm controllers'),
        N('k8s', 'Kubernetes API', 'vnet', 2, 1, 'desired objects applied'),
        N('pods', 'Workloads', 'pod', 3, 1, 'new image rolled out'),
        N('drift', 'Manual kubectl edit', 'user', 2, 2, 'reverted by reconciliation'),
      ],
      edges: [E('git', 'flux'), E('flux', 'k8s'), E('k8s', 'pods'), E('drift', 'k8s'), E('flux', 'drift')],
      steps: [
        S('Flux watches Git, not CI', 'CONCEPT', 'Flux is a set of controllers running in the cluster (source, kustomize, helm). It polls the Git repository (or receives webhooks) and treats the declared manifests as the desired state. There is no push from CI to the cluster.', {
          at: 'flux', ok: ['git', 'flux'], kv: [['GitRepository', 'url, branch, interval'], ['Kustomization', 'path, prune, health checks'], ['HelmRelease', 'chart + values from Git'], ['Credentials', 'SSH deploy key / workload identity for the repo']],
        }),
        S('Reconcile: apply what differs', 'RECONCILE', 'Flux compares Git manifests with live cluster objects and applies only differences. A new image tag in Git becomes a rollout. Health checks surface failed rollouts in Flux status.', {
          at: 'k8s', pkt: 'image orders:1.5 → applied', ok: ['git', 'flux', 'k8s', 'pods'], kv: [['Interval', 'e.g. 1m poll + webhook instant'], ['Prune', 'objects removed from Git are deleted in cluster'], ['Change flow', 'edit manifests → PR → merge (reviewed)'], ['Secrets', 'Sealed Secrets / SOPS / Key Vault CSI — encrypted in Git']],
          code: { title: 'Flux Kustomization + HelmRelease (shape)', lang: 'YAML', text: `apiVersion: kustomize.toolkit.fluxcd.io/v1\nkind: Kustomization\nmetadata: { name: apps, namespace: flux-system }\nspec:\n  interval: 5m\n  path: ./apps/prod\n  prune: true\n  sourceRef: { kind: GitRepository, name: repo }\n  healthChecks:\n  - { apiVersion: apps/v1, kind: Deployment, name: orders, namespace: shop }\n---\napiVersion: helm.toolkit.fluxcd.io/v2\nkind: HelmRelease\nmetadata: { name: orders, namespace: shop }\nspec:\n  chart: { spec: { chart: orders, sourceRef: { kind: HelmRepository, name: charts } } }\n  values: { image: { tag: "1.5.0" }, replicaCount: 3 }` },
        }),
        S('Drift is reverted automatically', 'DRIFT', 'Someone runs kubectl edit and scales the deployment or changes an image. Flux detects the difference from Git on the next reconciliation and resets it. Emergencies are handled by pausing reconciliation or reverting via a Git revert.', {
          at: 'drift', pkt: 'manual change → reverted', pktTone: 'warn', ok: ['flux', 'k8s', 'pods'], warn: ['drift'], callout: { at: 'drift', text: 'drift corrected on next reconcile', tone: 'warn' }, kv: [['Rollback', 'git revert → Flux applies previous state'], ['Emergency', 'flux suspend kustomization, fix in Git'], ['Audit', 'Git history = deployment history'], ['Alerting', 'Flux notification controller → Teams/Slack']],
        }),
      ],
      q: Q('How does Flux handle a manual kubectl change to a resource that is managed in Git?', ['It ignores it — Git and cluster can diverge', 'On the next reconciliation it detects the drift from the Git desired state and applies the Git version again', 'It commits the change back to Git automatically', 'It deletes the namespace'], 1, 'GitOps controllers continuously reconcile: the cluster is driven back to whatever Git declares.'),
    },
    {
      title: 'Automated rollback strategies',
      hook: 'Deployments fail. The only question is how fast and how safely you get back. Three failures — choose the right rollback move.',
      engine: 'quiz',
      tags: ['rollback', 'deployment', 'reliability'],
      scenarios: [
        SC('Health checks fail right after a slot swap',
          'A new version passed staging smoke tests and was swapped into production with App Service slots. Within two minutes, the platform health check and error rate alarms fire. What is the fastest safe action?',
          ['Run the database rollback script first', 'Swap the slots back (the previous production build is still warm in the other slot), then investigate the failed build', 'Scale out to 10 instances', 'Disable the health check'], 1, 'With blue-green / slot swap, the previous version is still running. Swap back restores service in seconds. Fix forward only after the incident is contained and you know the root cause.',
          { facts: [['Method', 'App Service slot swap'], ['Symptom', 'health check + 5xx alarms'], ['Previous build', 'warm in other slot']], tab: 'Slot swap: bad health' }),
        SC('Canary shows higher error rate at 10% traffic',
          'A progressive rollout sends 10% of traffic to v2. Within 15 minutes, canary error rate is 4% vs 0.1% on stable, and p95 latency doubled. What should automation do?',
          ['Promote to 50% to gather more data', 'Shift traffic back to 100% stable (rollback the canary weight) and fail the pipeline run with the metrics attached', 'Restart the canary pods', 'Ignore it — 10% is small'], 1, 'A canary exists to catch this. Automated analysis (Flagger/Argo Rollouts or pipeline gates) should abort and return weight to stable, keeping the failed deployment for debugging.',
          { facts: [['Canary weight', '10%'], ['Error rate', '4% vs 0.1%'], ['Latency', 'p95 doubled']], tab: 'Canary error spike' }),
        SC('A release includes a non-backward-compatible DB migration',
          'A deployment renames a database column and the old app version starts throwing 500s. A rollback to the previous app build is requested. Why might the rollback also fail?',
          ['Rollbacks never fail', 'The old app code expects the old schema, but the migration already changed the database — deployments and DB changes were not decoupled', 'The load balancer blocks old versions', 'TLS certificates reject old builds'], 1, 'Code rollback only works if the database is still compatible. Use expand-contract migrations (add new column → deploy code writing both → backfill → switch reads → remove old later) so any app version can run against the schema.',
          { facts: [['Change', 'rename column in same release'], ['Old app', 'expects old column'], ['Rollback request', 'fails on schema mismatch']], tab: 'Rollback vs DB migration' }),
      ],
    },
  ],
};
