import { N, E, Z, S, R, RQ, Q, SC, F, TG, bars, blocks, note } from './dsl.js';

export const m09 = {
  id: 'identity',
  title: 'Azure Identity Security & Access Control',
  tone: 'rose',
  blurb: 'RBAC inheritance, custom roles, control vs data plane, PIM, Conditional Access, Identity Protection, Administrative Units, Access Reviews, Deny Assignments, JIT and cross-tenant access.',
  topics: [
    {
      title: 'Azure RBAC inheritance',
      hook: 'A role assignment at a high scope flows down to everything beneath it. Watch why “Owner on the subscription” is such a dangerous sentence.',
      engine: 'flow',
      tags: ['rbac', 'inheritance'],
      nodes: [
        N('mg', 'Management group', 'mgmt', 0, 0, 'Contoso'),
        N('sub', 'Subscription', 'subscription', 1, 1, 'sub-prod'),
        N('rg', 'Resource group', 'layers', 2, 2, 'rg-web'),
        N('vm', 'VM', 'vm', 3, 2, 'web-vm'),
        N('sa', 'Storage account', 'storage', 3, 1, 'stappprod'),
      ],
      edges: [E('mg', 'sub'), E('sub', 'rg'), E('rg', 'vm'), E('rg', 'sa')],
      steps: [
        S('Assignments flow down the hierarchy', 'CONCEPT', 'Azure RBAC scopes nest: management groups → subscriptions → resource groups → resources. A role assigned at a parent scope applies to every child resource, and child scopes cannot remove it.', {
          at: 'sub', ok: ['mg', 'sub', 'rg', 'vm', 'sa'], badges: { sub: 'Reader assigned' }, kv: [['Assignment', 'Reader · group helpdesk'], ['Scope', 'subscription sub-prod'], ['Inherited by', 'every RG and resource below']],
        }),
        S('A resource group Contributor can act on everything inside', 'ALLOW', 'Assigning Contributor on rg-web lets the team create, change and delete any resource in that resource group — but not manage access (that needs Owner or User Access Administrator) and not touch other RGs.', {
          at: 'rg', pkt: 'Contributor · team-web', ok: ['sub', 'rg', 'vm', 'sa'], badges: { rg: 'Contributor ✓' }, kv: [['Can', 'create/update/delete resources in rg-web'], ['Cannot', 'grant access · delete the RG itself? (Contributor cannot manage access)'], ['Other RGs', 'no access']],
        }),
        S('Least privilege means the lowest scope that works', 'RESULT', 'Prefer resource-group or resource scope over subscription, and Reader/Contributor/resource-specific roles over Owner. Virtual Machine Contributor on one VM beats Contributor on the whole RG.', {
          at: 'vm', pkt: 'VM Contributor · on web-vm', ok: ['rg', 'vm'], kv: [['Bad', 'Owner on subscription'], ['Better', 'Contributor on rg-web'], ['Best', 'Virtual Machine Contributor on web-vm']],
          code: { title: 'Scoped role assignment', lang: 'Azure CLI', text: `az role assignment create \\\n  --assignee team-web-group-id \\\n  --role "Virtual Machine Contributor" \\\n  --scope /subscriptions/$SUB/resourceGroups/rg-web\n\naz role assignment list --scope /subscriptions/$SUB -o table`, hl: [3, 4] },
        }),
        S('Deny assignments override even Owners', 'WATCH OUT', 'A deny assignment (created by Blueprints/managed applications or some platform controls) blocks the action for everyone at that scope — even if they hold Owner. RBAC only adds allow; deny assignments subtract.', {
          at: 'rg', ok: ['rg'], warn: ['rg'], kv: [['Deny assignment', 'blocks actions for all principals'], ['Created by', 'managed apps, blueprints, platform'], ['Visible in', 'Access control (IAM) → Deny assignments']],
        }),
      ],
      q: Q('A user has Reader on the subscription and Contributor on rg-web. What can they do in rg-web?', ['Only read', 'Read and contribute (create/update/delete resources) within rg-web, and only read elsewhere', 'Nothing — Reader overrides Contributor', 'Everything, including managing access'], 1, 'RBAC is additive: the union of all assignments applies. Contributor on rg-web grants write there; Reader elsewhere stays read-only.'),
    },
    {
      title: 'Custom RBAC roles',
      hook: 'Built-in roles are too broad? Build a role from Actions, NotActions and DataActions and watch the effective permissions and risk meter.',
      engine: 'calc',
      tags: ['rbac', 'custom role'],
      controls: [
        F('scope', 'Assign the custom role at', ['Resource group scope', 'Subscription scope']),
        TG('restart', 'Start/restart virtual machines', true),
        TG('read', 'Read resources and logs (*/read)', true),
        TG('create', 'Create or modify virtual machines (write)', true),
        TG('delete', 'Delete virtual machines', false),
        TG('rbac', 'Manage access (Microsoft.Authorization/*)', false),
      ],
      mission: {
        text: 'Design a “VM Operator” role: can restart VMs and read resources/logs, cannot create, modify or delete VMs, and cannot manage access.',
        check: (v) => v.restart && v.read && !v.create && !v.delete && !v.rbac,
      },
      compute(v) {
        const actions = [];
        if (v.read) actions.push('*/read');
        if (v.restart) actions.push('Microsoft.Compute/virtualMachines/restart/action', 'Microsoft.Compute/virtualMachines/start/action');
        if (v.create) actions.push('Microsoft.Compute/virtualMachines/write');
        if (v.delete) actions.push('Microsoft.Compute/virtualMachines/delete');
        if (v.rbac) actions.push('Microsoft.Authorization/*');
        const dangerous = v.delete || v.rbac || (v.create && v.scope === 'Subscription scope');
        const isOperator = v.restart && v.read && !v.create && !v.delete && !v.rbac;
        const risk = [v.read && 2, v.restart && 1, v.create && 3, v.delete && 3, v.rbac && 4, v.scope === 'Subscription scope' && 2].reduce((a, b) => a + (b || 0), 0);
        return {
          stats: [
            { label: 'Role actions', value: actions.length, sub: 'privileged operations granted' },
            { label: 'Assignment scope', value: v.scope.split(' ')[0], sub: v.scope === 'Subscription scope' ? 'applies to every RG in the subscription' : 'contained to one resource group', tone: v.scope === 'Subscription scope' ? 'warn' : 'ok' },
            { label: 'VM Operator ready', value: isOperator ? 'Yes' : 'No', sub: isOperator ? 'least-privilege restart role' : 'adjust the toggles', tone: isOperator ? 'ok' : '' },
            { label: 'Risk score', value: `${risk}/13`, sub: dangerous ? 'contains destructive or access-management power' : 'low-risk role', tone: risk > 7 ? 'bad' : risk > 4 ? 'warn' : 'ok' },
          ],
          verdict: { ok: !dangerous, title: dangerous ? 'Over-privileged' : 'Reasonable custom role', text: dangerous ? (v.rbac ? 'Microsoft.Authorization/* lets the assignee grant themselves more access — practically Owner by another name.' : v.delete ? 'Delete actions turn an operator role into a destructive one. Split restart from delete.' : 'Create at subscription scope lets new VMs appear anywhere in the subscription. Narrow the scope or drop write.') : 'The role does what an operator needs and nothing more. Assign it at the resource group or resource scope.' },
          vizHtml: bars([['Privilege / blast radius', risk, 13, risk > 7 ? 'bad' : risk > 4 ? 'warn' : 'ok', `${risk}/13`]]) + blocks('ROLE DEFINITION (actions)', actions.length ? actions.map((a) => [a.split('/').pop() || a, a, '']).slice(0, 5) : [['no actions', 'the role cannot do anything', 'warn']]),
          inspNote: 'A custom role JSON has Actions, NotActions, DataActions, NotDataActions and AssignableScopes. NotActions are subtracted from Actions, not a deny.',
        };
      },
      explain: 'When built-in roles are too coarse, define a custom role: a JSON definition listing <b>Actions</b> (control plane), <b>DataActions</b> (data plane, like Blob reads) and optional NotActions. Custom roles need a role definition and then a separate role assignment. Keep them small, document them in code (Bicep/Terraform), and remember that <code>Microsoft.Authorization/*</code> or wildcard actions turn any role into a path to privilege escalation.',
      code: { title: 'Custom VM Operator role', lang: 'Azure CLI', text: `az role definition create --role-definition '{\n  "Name": "VM Operator",\n  "Actions": [\n    "*/read",\n    "Microsoft.Compute/virtualMachines/start/action",\n    "Microsoft.Compute/virtualMachines/restart/action"\n  ],\n  "AssignableScopes": ["/subscriptions/<sub-id>/resourceGroups/rg-web"]\n}'`, hl: [3, 4, 5, 6] },
      q: Q('What is the difference between Actions and DataActions in an Azure role definition?', ['There is none', 'Actions govern the control plane (ARM management operations); DataActions govern data-plane access such as reading blobs or secrets', 'DataActions only apply to virtual machines', 'Actions only work at subscription scope'], 1, 'Control-plane vs data-plane are separate permission sets. For example, Storage Blob Data Reader is a DataActions role that grants reading blob content.'),
    },
    {
      title: 'Control plane vs data plane permissions',
      hook: 'Controlling a resource is not the same as using it. Three incidents where the role looked right — but acted on the wrong plane.',
      engine: 'quiz',
      tags: ['rbac', 'data plane', 'control plane'],
      scenarios: [
        SC('Contributor on the storage account, 403 reading blobs',
          'A developer has Contributor on the storage account and can see its settings in the portal, but reading blob contents returns “This request is not authorized”. Why?',
          ['Contributor is a control-plane role; reading blob data needs a data-plane role such as Storage Blob Data Reader', 'The storage account firewall blocks the portal', 'Contributor must be assigned at subscription scope', 'Blob Storage does not support RBAC'],
          0, 'Contributor can manage the account (keys, settings, networks) but not read blobs with Entra ID. Assign Storage Blob Data Reader/Contributor at the container or account scope. (Managing keys would technically allow data access — which is why key access should be restricted.)',
          { facts: [['Role', 'Contributor on storage account'], ['Portal', 'settings visible'], ['Blob read', '403'], ], tab: 'Storage Contributor 403' }),
        SC('Key Vault: Contributor cannot read secrets',
          'A team has Contributor on a Key Vault using the Azure RBAC permission model. Their app gets 403 on secret reads. What role do they need?',
          ['Owner', 'Key Vault Secrets User (data-plane role)', 'Contributor at subscription scope', 'Reader'], 1, 'Key Vault data-plane roles (Key Vault Secrets User, Key Vault Crypto User, Key Vault Administrator) grant access to secret, key and certificate contents. Contributor only manages the vault resource itself.',
          { facts: [['Vault', 'RBAC permission model'], ['Current role', 'Contributor'], ['Secret GET', '403']], tab: 'Key Vault secret 403' }),
        SC('Cosmos DB data vs account',
          'An engineer can see and scale a Cosmos DB account but document queries fail with “Request blocked by Auth”. What is missing?',
          ['Contributor on the resource group', 'A data-plane role assignment such as Cosmos DB Built-in Data Contributor using the data-plane role definition', 'A firewall rule allowing the portal', 'A second resource group'], 1, 'Cosmos DB data operations use data-plane role definitions (assigned through the SQL role assignment APIs / CLI), not the ARM Contributor role.',
          { facts: [['Account', 'manageable'], ['Document query', 'blocked'], ['Plane', 'data']], tab: 'Cosmos DB data 403' }),
      ],
    },
    {
      title: 'Privileged Identity Management (PIM)',
      hook: 'Admin rights on request, not forever. Watch an eligible Owner assignment get activated for two hours — with approval, MFA and a reason on the record.',
      engine: 'flow',
      tags: ['pim', 'jit', 'privileged access'],
      nodes: [
        N('admin', 'Engineer', 'user', 0, 1, 'no standing admin rights'),
        N('pim', 'PIM', 'shield', 1, 1, 'eligible: Owner · rg-prod'),
        N('req', 'Activation request', 'route', 1, 0, '2 h · MFA · justification'),
        N('appr', 'Approver', 'user', 2, 0, 'security lead approves'),
        N('role', 'Active Owner', 'key', 2, 2, 'expires automatically'),
      ],
      edges: [E('admin', 'pim'), E('pim', 'req'), E('req', 'appr'), E('appr', 'role'), E('pim', 'role')],
      steps: [
        S('Eligible, not active', 'CONCEPT', 'With PIM, the engineer is <b>eligible</b> for Owner on rg-prod — not a permanent Owner. The assignment exists on paper but grants no permissions until activated.', {
          at: 'pim', ok: ['admin', 'pim'], kv: [['Assignment type', 'Eligible'], ['Role', 'Owner · rg-prod'], ['Standing access', 'none'], ['Controls', 'MFA · justification · approval · ticket']],
        }),
        S('Activate for a time-boxed window', 'ACTIVATE', 'The engineer requests activation: 2 hours, MFA satisfied, a justification and ticket number, then waits for approval. The request is visible in audit and the approver’s queue.', {
          at: 'req', pkt: 'Activate Owner · 2 h', ok: ['admin', 'pim', 'req'], kv: [['Duration', '2 h (max configured)'], ['MFA', 'required'], ['Justification', 'INC-2041 database migration']],
        }),
        S('Approval, then the role is active', 'APPROVE', 'The security lead approves. For those two hours the engineer has Owner rights. Every action is logged and tied to the activation.', {
          at: 'role', pkt: 'Owner active · expires in 2 h', ok: ['admin', 'pim', 'req', 'appr', 'role'], badges: { role: 'active · 2 h' }, kv: [['Approver', 'security lead'], ['Active until', '16:40 UTC'], ['Audit', 'PIM audit history + activity log']],
          code: { title: 'PIM via Graph (eligible assignment)', lang: 'PowerShell', text: `# Role management policy in PIM controls:\n#   max activation duration, MFA, approval, justification, ticket\n# Audit: Entra ID → PIM → Audit history\n# Alerts: PIM alerts for too many global admins, stale assignments` },
        }),
        S('It expires by itself', 'RESULT', 'Two hours later the role expires and the engineer is back to no admin rights. No cleanup ticket, no forgotten permanent Owner. Alerts flag permanent Global Administrators for review.', {
          at: 'admin', ok: ['admin', 'pim'], kv: [['After expiry', 'eligible-only again'], ['Permanent admins', 'should be zero or break-glass only'], ['Review', 'access reviews on privileged roles']],
        }),
      ],
      q: Q('What is the difference between an eligible and an active PIM assignment?', ['There is none', 'Eligible grants no permissions until the user activates the role for a time-boxed period; active is standing access', 'Eligible is permanent; active expires', 'Active assignments skip MFA'], 1, 'Eligible assignments require activation (with configured controls) each time; active assignments grant permissions continuously.'),
    },
    {
      title: 'Conditional Access policies',
      hook: 'If this sign-in matches these conditions, apply these controls. Evaluate real sign-ins against a small policy set, first match wins.',
      engine: 'rules',
      tags: ['conditional access', 'zero trust'],
      ruleSet: 'Conditional Access policies',
      intro: 'A sign-in arrives. Conditional Access evaluates policies whose <b>assignments</b> (users, cloud apps) match the sign-in; then their <b>conditions</b> (device, location, risk, client app) decide whether the <b>grant controls</b> (MFA, compliant device, block) apply. Here, the first matching policy decides the outcome.',
      fields: [['user', 'User'], ['app', 'App'], ['device', 'Device'], ['location', 'Location']],
      rules: [
        R('BlockLegacyAuth', 100, 'deny', 'legacy auth clients · all users · all apps', (r) => r.client === 'Legacy'),
        R('AdminsRequirePhishingResistantMFA', 200, 'allow', 'admin roles · require MFA (phishing-resistant) on unmanaged devices...', (r) => r.admin === true && r.device !== 'Compliant'),
        R('RequireCompliantDeviceForM365', 300, 'allow', 'all users · Office 365 · compliant or hybrid-joined device', (r) => /Office|SharePoint|Exchange/i.test(r.app) && r.device !== 'Compliant' && r.location === 'Internet'),
        R('BlockHighRiskCountries', 400, 'deny', 'sign-ins from high-risk locations · all apps', (r) => r.location === 'High-risk region'),
        R('RequireMFAOffNetwork', 500, 'allow', 'all users · all apps · require MFA outside trusted locations', (r) => r.device !== 'Compliant' && r.location !== 'Trusted office'),
      ],
      requests: [
        RQ('Admin signing in from a personal laptop', { user: 'admin@contoso.com', admin: true, app: 'Azure Portal', device: 'Personal laptop', location: 'Home', client: 'Modern' }, { tab: 'Admin · personal laptop' }),
        RQ('Employee on compliant laptop in Office 365', { user: 'ana@contoso.com', admin: false, app: 'Office 365', device: 'Compliant', location: 'Trusted office', client: 'Modern' }, { tab: 'Compliant laptop · M365' }),
        RQ('Employee on personal phone, web mail', { user: 'ana@contoso.com', admin: false, app: 'Office 365', device: 'Personal phone', location: 'Home', client: 'Modern' }, { tab: 'Personal phone · M365' }),
        RQ('Old IMAP client trying to sign in', { user: 'ana@contoso.com', admin: false, app: 'Exchange Online', device: 'Compliant', location: 'Trusted office', client: 'Legacy' }, { tab: 'Legacy IMAP client' }),
      ],
      code: { title: 'Conditional Access as code (policy shape)', lang: 'JSON', text: `{\n  "displayName": "Require compliant device for Office 365",\n  "state": "enabled",\n  "conditions": {\n    "clientAppTypes": [ "browser", "mobileAppsAndDesktopClients" ],\n    "applications": { "includeApplications": [ "Office365" ] },\n    "platforms": { "includePlatforms": [ "all" ] }\n  },\n  "grantControls": {\n    "operator": "AND",\n    "builtInControls": [ "mfa", "compliantDevice" ]\n  }\n}` },
      q: Q('A user has a compliant device and signs in from the trusted office. A policy requires MFA for all users on all apps, and another requires a compliant device for Office 365. Both are enabled. What happens?', ['Nothing, sign-in proceeds with no controls', 'Both policies are evaluated and both controls apply — grant controls from all applicable policies are combined', 'Only the first policy in the list applies', 'The user is blocked'], 1, 'Conditional Access is additive: every applicable policy is enforced, so the user must satisfy all required grant controls.'),
    },
    {
      title: 'Identity Protection',
      hook: 'Microsoft scores every sign-in for risk. Watch a leaked-credential sign-in from an anonymous IP get stepped up or blocked by risk policies.',
      engine: 'rules',
      tags: ['identity protection', 'risk', 'sign-ins'],
      ruleSet: 'Identity Protection · risk-based policies',
      intro: 'Entra ID Identity Protection detects risk signals (leaked credentials, anonymous IP, unfamiliar sign-in properties, atypical travel) and computes <b>user risk</b> and <b>sign-in risk</b>. Risk-based policies then decide: allow, require MFA or password change, or block.',
      fields: [['who', 'Who'], ['risk', 'Sign-in risk'], ['userRisk', 'User risk'], ['signal', 'Detection']],
      rules: [
        R('BlockHighUserRisk', 100, 'deny', 'user risk = high → block (force secure password reset)', (r) => r.userRisk === 'High'),
        R('HighSignInRiskRequireMFA', 200, 'allow', 'sign-in risk = high → require MFA + password change', (r) => r.risk === 'High'),
        R('MediumSignInRiskRequireMFA', 300, 'allow', 'sign-in risk = medium → require MFA', (r) => r.risk === 'Medium'),
      ],
      requests: [
        RQ('Leaked credentials detected on this account', { who: 'ana@contoso.com', risk: 'High', userRisk: 'High', signal: 'Leaked credentials' }, { tab: 'Leaked credentials' }),
        RQ('Sign-in from an anonymous IP', { who: 'ben@contoso.com', risk: 'Medium', userRisk: 'Low', signal: 'Anonymous IP address' }, { tab: 'Anonymous IP' }),
        RQ('Normal sign-in from the office', { who: 'cleo@contoso.com', risk: 'None', userRisk: 'Low', signal: 'No detection' }, { tab: 'Normal sign-in' }),
      ],
      code: { title: 'Risk detections feeding policy', lang: 'JSON', text: `// Typical detections\n//  leakedCredentials        user risk: high\n//  anonymousIPAddress       sign-in risk: medium\n//  atypicalTravel           sign-in risk: medium\n//  unfamiliarSignInProps    sign-in risk: medium\n//  maliciousIPAddress       sign-in risk: high\n// Risk policies: require MFA / password change / block` },
      q: Q('What is the difference between sign-in risk and user risk?', ['They are identical', 'Sign-in risk is the probability that a specific authentication request is not from the identity’s owner; user risk is the likelihood that the identity itself has been compromised', 'Sign-in risk only applies to guests', 'User risk only applies to admins'], 1, 'Sign-in risk evaluates the individual authentication attempt; user risk evaluates whether the account as a whole is likely compromised (for example from leaked credentials).'),
    },
    {
      title: 'Administrative Units',
      hook: 'Give a regional helpdesk just enough rights: scope their admin role to one administrative unit instead of the whole tenant.',
      engine: 'flow',
      tags: ['administrative units', 'delegation'],
      nodes: [
        N('admin', 'EU helpdesk', 'user', 0, 1, 'User Administrator (scoped)'),
        N('au', 'Administrative Unit', 'layers', 1, 1, 'AU · Contoso Europe'),
        N('eu', 'EU users + groups', 'user', 1, 0, 'members of the AU'),
        N('rest', 'US / APAC users', 'user', 2, 1, 'outside the AU'),
      ],
      edges: [E('admin', 'au'), E('au', 'eu'), E('au', 'rest')],
      steps: [
        S('A container for scoping', 'CONCEPT', 'An administrative unit is a container for users, groups and devices (for example “Contoso Europe”). It exists purely to scope role assignments — it is not a security group.', {
          at: 'au', ok: ['au', 'eu', 'rest'], kv: [['AU', 'Contoso Europe'], ['Members', 'EU users + groups'], ['Purpose', 'delegate management with a boundary']],
        }),
        S('Assign a role inside the unit only', 'SCOPE', 'The EU helpdesk gets the User Administrator role with scope = the administrative unit (for example through PIM for Administrative Units). They can reset passwords and manage users in the AU — and nothing else.', {
          at: 'admin', pkt: 'scope: AU Contoso Europe', ok: ['admin', 'au', 'eu'], off: ['rest'], badges: { admin: 'User Administrator @ AU' }, kv: [['Role', 'User Administrator'], ['Scope', 'AU Contoso Europe'], ['Can manage', 'members of the AU only'], ['Cannot', 'see or change anyone outside']],
        }),
        S('Outside the boundary', 'DENY', 'If the helpdesk tries to reset a US user’s password, the request fails with insufficient privileges — the assignment simply does not reach outside the unit.', {
          at: 'rest', pkt: 'reset password · US user', pktTone: 'bad', bad: ['rest'], ok: ['au', 'admin'], callout: { at: 'rest', text: 'outside the AU → denied', tone: 'bad' }, kv: [['Result', 'authorization failure'], ['Why', 'role not assigned at tenant scope'], ['Audit', 'the attempt is logged']],
        }),
        S('Restricted management units for devices', 'WATCH OUT', 'The same idea exists for devices (restricted management administrative units): a scoped admin can manage devices in the AU, but cannot escalate beyond it. Members must be added and kept current — dynamic membership for AUs is limited, so automate it.', {
          at: 'au', ok: ['au', 'eu'], kv: [['Device scenario', 'regional IT manages its own devices'], ['Maintenance', 'keep AU membership synced from HR data']],
        }),
      ],
      q: Q('What can an administrative unit be used for?', ['Grouping resources for billing', 'Scoping role assignments so delegated admins only manage its members', 'Replacing Azure Policy', 'Hosting virtual networks'], 1, 'AUs scope role assignments over users, groups and devices — the unit itself grants no permissions until a role is assigned on it.'),
    },
    {
      title: 'Access Reviews',
      hook: 'Access that nobody reviews becomes permanent. Watch a quarterly access review collect decisions and auto-remove anyone who does not respond.',
      engine: 'flow',
      tags: ['access reviews', 'governance'],
      nodes: [
        N('rev', 'Reviewer', 'user', 0, 1, 'app owner / manager'),
        N('camp', 'Access review', 'shield', 1, 1, 'Q1 · group “Finance-App-Users”'),
        N('users', 'Assigned users', 'user', 1, 0, 'include guests · 30 users'),
        N('keep', 'Keep access', 'ok', 2, 0, 'still needs the app'),
        N('drop', 'Remove access', 'stop', 2, 2, 'no longer needed / no response'),
      ],
      edges: [E('rev', 'camp'), E('camp', 'users'), E('camp', 'keep'), E('camp', 'drop')],
      steps: [
        S('A recurring review campaign', 'CONCEPT', 'An access review asks reviewers (managers, group owners or the users themselves) whether each person still needs access to a group, app or role. Reviews recur on a schedule — quarterly, monthly, or on offboarding triggers.', {
          at: 'camp', ok: ['rev', 'camp', 'users'], kv: [['Scope', 'Finance-App-Users group'], ['Reviewers', 'group owner'], ['Recurrence', 'quarterly'], ['Decision helpers', 'sign-in activity, no response → remove']],
        }),
        S('Reviewers decide', 'REVIEW', 'For each user the reviewer chooses Approve or Deny. Recommendations can surface “user has not signed in for 90 days”. Guests and service principals can be included too — stale guest access is a favourite audit finding.', {
          at: 'users', pkt: '30 decisions due in 14 days', ok: ['rev', 'camp', 'users'], kv: [['Decision', 'Approve / Deny'], ['Auto-apply', 'on review end'], ['Reminders', 'to reviewers + escalation']],
        }),
        S('No response counts as removal', 'RESULT', 'When the review ends, approvals stay and denials — plus anyone who was not reviewed — lose access automatically. The audit trail shows who decided what and when; pass it straight to your auditors.', {
          at: 'drop', pkt: 'access removed · 4 users', ok: ['camp', 'keep', 'drop', 'rev'], badges: { drop: 'auto-removed', keep: 'access kept' }, kv: [['Result', '26 kept · 4 removed'], ['Audit', 'review history exported to CSV / Log Analytics']],
        }),
      ],
      q: Q('What happens to a user when the reviewer does not respond before an access review ends (default setting)?', ['Access stays unchanged', 'Access is removed automatically', 'The review is extended for a year', 'The user becomes a group owner'], 1, 'By default, no response means access is removed when the review completes — configure it to keep access only if you have a reason to.'),
    },
    {
      title: 'Deny Assignments',
      hook: 'A deny assignment is the one thing an Owner cannot override. See where they come from and how they block even the most privileged role.',
      engine: 'flow',
      tags: ['deny assignment', 'blueprints', 'governance'],
      nodes: [
        N('owner', 'Subscription Owner', 'user', 0, 0, 'full RBAC control'),
        N('bp', 'Managed application / Blueprint', 'policy', 1, 0, 'creates deny assignment'),
        N('rg', 'Managed resource group', 'layers', 1, 1, 'deny assignment attached'),
        N('res', 'Resources inside', 'vm', 2, 1, 'protected from modification'),
      ],
      edges: [E('bp', 'rg'), E('owner', 'rg'), E('rg', 'res')],
      steps: [
        S('Created by the platform, not by you', 'CONCEPT', 'Deny assignments are created automatically by managed applications, Blueprints (managed resource groups) and some platform safeguards. You cannot create them by hand, and they appear in IAM read-only.', {
          at: 'bp', ok: ['bp', 'rg'], kv: [['Created by', 'managed app / blueprint'], ['Target', 'managed resource group or resources'], ['Visible', 'IAM → Deny assignments']],
        }),
        S('The Owner is blocked too', 'DENY', 'Even a subscription Owner trying to delete or modify a protected resource is denied: “The client does not have authorization… denied by a deny assignment”. RBAC allows are evaluated, then deny assignments subtract.', {
          at: 'res', pkt: 'DELETE protected storage', pktTone: 'bad', bad: ['rg'], ok: ['owner', 'res'], callout: { at: 'res', text: 'denied by deny assignment', tone: 'bad' }, kv: [['Who', 'even Owner / Global Admin (elevated)'], ['Action', 'blocked at the deny assignment scope'], ['Fix', 'change it through the owning managed app / blueprint']],
        }),
        S('Read is allowed, writes to the protected set are not', 'RESULT', 'Deny assignments typically block write and delete actions on the managed resource group while still allowing read — enough for the Owner to operate, not enough to break the managed app’s invariants.', {
          at: 'rg', ok: ['bp', 'rg', 'res'], kv: [['Allowed', 'read diagnostics / view'], ['Blocked', 'write / delete on protected resources'], ['Audit', 'activity log shows the deny']],
        }),
      ],
      q: Q('Can a subscription Owner remove a deny assignment created by a managed application?', ['Yes, Owner can do anything', 'No — it must be changed through the owning managed application / blueprint', 'Only with PIM', 'Only at the resource level'], 1, 'Deny assignments sit outside RBAC allow-list control; they protect managed resources from any principal, including Owners.'),
    },
    {
      title: 'Just-in-time access',
      hook: 'Why keep RDP open all year? JIT opens the port only when someone needs it, from the IP they are on, for an hour — and closes it again.',
      engine: 'flow',
      tags: ['jit', 'jit vm access', 'pim'],
      nodes: [
        N('user', 'Engineer', 'user', 0, 0, '203.0.113.9'),
        N('req', 'JIT request', 'route', 1, 0, '1 h · source IP 203.0.113.9/32'),
        N('nsg', 'NSG rule', 'nsg', 1, 1, 'allow 3389 · temporary'),
        N('vm', 'prod-vm', 'vm', 2, 1, '10.0.1.4'),
        N('clock', 'Expiry', 'clock', 2, 2, 'auto-revokes the rule'),
      ],
      edges: [E('user', 'req'), E('req', 'nsg'), E('nsg', 'vm'), E('nsg', 'clock')],
      steps: [
        S('No standing RDP/SSH rule', 'CONCEPT', 'The NSG on the subnet has no inbound 3389 or 22 from the internet. Attackers scanning ports see nothing to connect to. To get in, an authorised user requests access through Microsoft Defender for Cloud’s just-in-time VM access (or PIM for roles).', {
          at: 'nsg', ok: ['nsg', 'vm'], off: ['user'], kv: [['Standing rule', 'none'], ['Risk', 'no exposed management ports'], ['Entry point', 'JIT request via Defender for Cloud']],
        }),
        S('Request → temporary allow rule', 'ALLOW', 'The request names the VM, the port and the source IP (203.0.113.9/32), with a justification. Defender for Cloud adds an allow rule to the NSG for that IP only, with a short expiry.', {
          at: 'req', pkt: 'allow 3389 from 203.0.113.9/32 · 1 h', ok: ['user', 'req', 'nsg'], badges: { nsg: 'temporary allow · 1 h' }, kv: [['Port', '3389'], ['Source', '203.0.113.9/32 — not any'], ['Duration', 'up to 1 h'], ['Approval', 'optional approver group']],
          code: { title: 'Requesting JIT access (REST concept)', lang: 'HTTP', text: `PUT /subscriptions/{sub}/resourceGroups/rg-web/providers/\\\nMicrosoft.Security/locations/{region}/jitNetworkAccessPolicies/default\n{\n  "properties": {\n    "virtualMachines": [{\n      "id": "/subscriptions/.../virtualMachines/prod-vm",\n      "ports": [{"number": 3389, "duration": "PT1H", "allowedSourceAddressPrefix": "203.0.113.9"}]\n    }]\n  }\n}` },
        }),
        S('The engineer connects', 'CONNECT', 'For the next hour the engineer can connect to 10.0.1.4:3389 from their own IP. The rule is scoped to /32, so nobody else can use the open port even during the window.', {
          at: 'vm', pkt: '203.0.113.9 → 10.0.1.4:3389', ok: ['user', 'req', 'nsg', 'vm'], kv: [['Allowed', 'one source IP, one port, one hour'], ['Logged', 'request, justification, connection']],
        }),
        S('The clock closes the door', 'RESULT', 'When the hour ends, the temporary rule is removed automatically. There is no standing admin port left to forget, and every request is recorded for audit.', {
          at: 'clock', ok: ['nsg', 'clock', 'vm'], badges: { clock: 'rule removed' }, kv: [['After expiry', 'NSG back to deny'], ['Audit', 'JIT request history in Defender for Cloud'], ['Compare', 'PIM = roles; JIT VM access = network ports']],
        }),
      ],
      q: Q('What does just-in-time VM access in Defender for Cloud actually change when a request is approved?', ['It starts the VM', 'It adds a temporary NSG allow rule limited to the requested source IP, port and time window', 'It resets the local admin password', 'It moves the VM to another subnet'], 1, 'JIT VM access temporarily allows the port in the NSG for a specific source IP and duration, then removes the rule automatically.'),
    },
    {
      title: 'Cross-tenant access',
      hook: 'Partners and acquired companies live in other Entra tenants. Control how guests get in (inbound) and which external tenants your users can reach (outbound).',
      engine: 'flow',
      tags: ['b2b', 'external identities'],
      nodes: [
        N('guest', 'Partner user', 'user', 0, 0, 'fabrikam.com · external tenant'),
        N('inb', 'Inbound access settings', 'shield', 1, 0, 'your tenant · B2B collaboration'),
        N('trust', 'Trust settings', 'key', 1, 1, 'MFA / compliant device from home tenant?'),
        N('ca', 'Conditional Access', 'shield', 2, 0, 'guest policies apply'),
        N('app', 'Your apps + teams', 'app', 2, 1, 'Teams · SharePoint · Azure'),
        N('out', 'Outbound access settings', 'shield', 1, 2, 'your users → their tenant'),
      ],
      edges: [E('guest', 'inb'), E('inb', 'trust'), E('trust', 'ca'), E('ca', 'app'), E('out', 'inb')],
      steps: [
        S('B2B: the partner signs in with their own identity', 'CONCEPT', 'A user from fabrikam.com is invited (or accesses a shared Teams/SharePoint resource). They authenticate in their own home tenant and a <b>guest</b> object is created in yours — no second password.', {
          at: 'guest', pkt: 'invite → guest object', ok: ['guest', 'inb'], kv: [['Home tenant', 'fabrikam.com'], ['Local object', 'guest user in Contoso'], ['Auth', 'home tenant credentials']],
        }),
        S('Inbound settings decide whether and how', 'INBOUND', 'Cross-tenant access settings for the external tenant control B2B collaboration: allow or block, and which users/groups from their tenant can be invited. A default policy applies to all tenants; per-partner policies override it.', {
          at: 'inb', ok: ['guest', 'inb', 'trust'], kv: [['Default inbound', 'allow B2B, require MFA'], ['Per-partner override', 'Fabrikam: allow, trusted MFA'], ['Blocked tenants', 'blocklist for known bad actors']],
        }),
        S('Trust settings and Conditional Access', 'POLICY', 'If you trust the partner’s MFA and compliant-device claims, their MFA satisfies your policy. If not, your Conditional Access still applies to guests — for example require MFA or block access to sensitive apps.', {
          at: 'ca', ok: ['inb', 'trust', 'ca', 'app'], kv: [['Trust MFA from home tenant', 'on/off per partner'], ['Trust compliant device', 'on/off'], ['Your CA', 'still evaluated for guests']],
        }),
        S('Outbound: where your users may go', 'OUTBOUND', 'Outbound settings control whether your users can be invited as guests to other tenants and whether they can use their Contoso credentials to satisfy the other tenant’s policies. Restrict by default for sensitive user groups.', {
          at: 'out', ok: ['out', 'inb'], kv: [['Default outbound', 'allow guests, don’t trust your MFA'], ['Sensitive group', 'block outbound B2B'], ['Use case', 'acquired company tenant consolidation']],
        }),
      ],
      q: Q('A partner already enforces MFA in their own tenant. What lets their MFA satisfy your Conditional Access policy for guests without prompting twice?', ['Nothing — guests always need your MFA', 'Trust settings for that partner tenant in inbound cross-tenant access settings', 'PIM', 'Administrative Units'], 1, 'With inbound trust settings you can accept MFA (and compliant-device) claims from the partner’s home tenant.'),
    },
  ],
};
