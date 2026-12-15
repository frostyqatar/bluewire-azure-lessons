import { N, E, Z, S, Q, SC, RG, F, TG, bars, blocks, note } from './dsl.js';

export const m18 = {
  id: 'backup',
  title: 'Azure Backup & Disaster Recovery',
  tone: 'green',
  blurb: 'Azure Backup, Recovery Services and Backup vaults, Site Recovery, cross-region replication, recovery plans, consistency, RPO/RTO, failover and failback, immutability, cross-region restore and DR testing.',
  topics: [
    {
      title: 'Azure Backup',
      hook: 'A backup policy decides when and how long. The vault stores recovery points; restoring rebuilds a VM or files from any of them.',
      engine: 'flow',
      tags: ['azure backup', 'policy', 'restore'],
      nodes: [
        N('vm', 'VM · app-vm', 'vm', 0, 0, 'OS + data disks'),
        N('pol', 'Backup policy', 'clock', 1, 0, 'daily 02:00 · retention 30 d daily, 12 w weekly'),
        N('vault', 'Recovery Services vault', 'backup', 2, 0, 'RSV · GRS redundancy'),
        N('rp', 'Recovery points', 'layers', 3, 0, 'first full + daily incremental + weekly full'),
        N('rest', 'Restore options', 'refresh', 3, 1, 'new VM · replace disks · file-level (Linux/Windows)'),
      ],
      edges: [E('vm', 'pol'), E('pol', 'vault'), E('vault', 'rp'), E('rp', 'rest')],
      steps: [
        S('A policy defines schedule and retention', 'POLICY', 'The backup policy says how often to back up (enhanced policy: every 4/6/8/12/24 h or daily), the retention (daily, weekly, monthly, yearly rules) and whether to back up all disks or selected ones. Enrolling a VM applies the policy via the Backup extension.', {
          at: 'pol', ok: ['vm', 'pol'], kv: [['Frequency', 'enhanced policy: up to every 4 h'], ['Retention', 'daily 30 d · weekly 12 w · monthly 12 m (example)'], ['Scope', 'OS + data disks (exclude write-through cached disks)'], ['First backup', 'full snapshot, then incrementals forever (no periodic fulls needed)']],
        }),
        S('Recovery points land in the vault', 'BACKUP', 'Each backup creates a recovery point from a disk snapshot. Only changed blocks move to the vault (incremental), so backups are fast and cheap. The vault uses LRS, ZRS or GRS (geo-redundant) depending on configuration.', {
          at: 'rp', pkt: 'RP-2026-05-12 · 02:00', ok: ['pol', 'vault', 'rp'], kv: [['Vault', 'Recovery Services · GRS'], ['Snapshots', 'instant restore from local snapshot tier'], ['Vault tier', 'incremental copies · geo-replicated with GRS'], ['Soft delete', '14 days by default — deleted backups still recoverable']],
        }),
        S('Restore: whole VM, disks, or just files', 'RESTORE', 'Create a new VM from a recovery point, restore and attach disks, or do file-level recovery without restoring the whole machine. Restores can be original location or alternate location (to another resource group/region with cross-region restore).', {
          at: 'rest', pkt: 'restore → new VM app-vm-restored', ok: ['vault', 'rp', 'rest'], kv: [['New VM', 'from any RP, network settings chosen at restore'], ['File-level', 'ILR: mount snapshot, copy files (Windows/Linux)'], ['Cross-region', 'with GRS vaults (secondary region)'], ['RTO', 'snapshot tier is minutes; vault tier longer']],
          code: { title: 'Protect a VM with a policy', lang: 'Azure CLI', text: `az backup vault create -g rg-backup -n rsv-prod \\\n  --location westeurope\n\naz backup protection enable-for-vm -g rg-app \\\n  --vault-name rsv-prod -n DailyPolicy --vm app-vm\n\naz backup recoverypoint list -g rg-app \\\n  --vault-name rsv-prod -c app-vm -i VM` },
        }),
      ],
      q: Q('After the first full backup, Azure Backup’s enhanced policy for VMs typically transfers what on subsequent runs?', ['A full copy of every disk', 'Only changed blocks (incremental), stored as a new recovery point', 'Only the OS disk', 'Nothing unless you delete old recovery points'], 1, 'After the initial full, backups are incremental forever — each recovery point can rebuild the VM while only changed blocks are stored.'),
    },
    {
      title: 'Recovery Services Vault',
      hook: 'The classic vault for VM, File, SQL and SAP backups: it holds policies, backup items, recovery points, monitoring and security controls.',
      engine: 'flow',
      tags: ['vault', 'soft delete', 'redundancy'],
      nodes: [
        N('vault', 'Recovery Services vault', 'backup', 1, 1, 'rsv-prod · GRS'),
        N('pol', 'Backup policies', 'clock', 0, 0, 'retention rules'),
        N('items', 'Backup items', 'layers', 2, 0, 'VMs · SQL · Files · disks'),
        N('soft', 'Soft delete (14 d)', 'shield', 2, 1, 'deleted backups recoverable'),
        N('mon', 'Backup center / reports', 'monitor', 2, 2, 'jobs · alerts · compliance'),
      ],
      edges: [E('vault', 'pol'), E('vault', 'items'), E('vault', 'soft'), E('vault', 'mon')],
      steps: [
        S('One vault per trust boundary', 'CONCEPT', 'A Recovery Services vault lives in a resource group and region. Its redundancy (LRS, ZRS, GRS) is set at creation and drives cost and regional protection. Best practice: few vaults per region/team, not one per VM.', {
          at: 'vault', ok: ['vault', 'pol'], kv: [['Redundancy', 'LRS · ZRS · GRS (set at creation; GRS → LRS possible)'], ['Policies', 'daily/weekly/monthly/yearly retention'], ['RBAC', 'Backup Contributor / Operator / Reader (separation of duties)'], ['Vault-level', 'security PIN + soft delete + immutable vault options']],
        }),
        S('Soft delete and security controls', 'PROTECT', 'Deleting a backup item or vault puts it in a soft-deleted state for 14 days, recoverable. To stop an attacker with stolen credentials from wiping backups, enable immutable vault, multi-user authorization (resource guard) and a security PIN for critical operations.', {
          at: 'soft', pkt: 'delete attempt → soft-deleted, recoverable', pktTone: 'warn', ok: ['vault', 'soft'], warn: ['soft'], kv: [['Soft delete', '14 days (always on for items)'], ['Security PIN', 'required to disable soft delete / stop protection with delete data'], ['Resource guard', 'MUA: second subscription approves critical operations'], ['Immutable vault', 'locks recovery points until expiry']],
        }),
        S('Monitor backup health', 'MONITOR', 'Backup center and Backup reports show job success, failed backups, oldest recovery point and policy compliance per resource. Alert on failed jobs and on backups that have not run within the expected window.', {
          at: 'mon', pkt: 'jobs: 412 success · 1 failed (app-vm-sql)', ok: ['vault', 'items', 'mon'], kv: [['Alerts', 'built-in metrics + Log Analytics diagnostic settings'], ['Reports', 'Backup center → Backup reports (Log Analytics-backed)'], ['Check', 'oldest recovery point per item — catches silent failures'], ['Azure Policy', 'audit VMs without backup enabled']],
          code: { title: 'Check backup health with CLI', lang: 'Azure CLI', text: `az backup job list -g rg-backup --vault-name rsv-prod \\\n  --query "[?properties.status=='Failed'].[properties.entityFriendlyName, properties.operation, properties.startTime]" -o table` },
        }),
      ],
      q: Q('Why enable resource guard (multi-user authorization) on a Recovery Services vault?', ['To speed up backups', 'So critical vault operations (disabling soft delete, deleting backup data) need approval from a separate resource — protecting backups even if the vault admin account is compromised', 'To replicate backups to another region', 'To reduce backup storage cost'], 1, 'Resource guard puts a second lock on destructive operations, held in a different subscription/identity — a defense against malicious deletion or ransomware.'),
    },
    {
      title: 'Backup Vault',
      hook: 'A newer vault type for specific workloads: Blob, Disk and PostgreSQL backups use Backup Vault with vault-tier retention and different policy options.',
      engine: 'flow',
      tags: ['backup vault', 'blobs', 'disks'],
      nodes: [
        N('blob', 'Storage account · blobs', 'storage', 0, 0, 'containers + blobs + tags'),
        N('disk', 'Managed disks', 'disk', 0, 1, 'crash-consistent snapshots'),
        N('pg', 'PostgreSQL Flexible Server', 'db', 0, 2, 'long-term retention'),
        N('bv', 'Backup vault', 'backup', 1, 1, 'policy · instances · vault tier'),
        N('rest', 'Restore', 'refresh', 2, 1, 'restore to point in time / alternate account'),
      ],
      edges: [E('blob', 'bv'), E('disk', 'bv'), E('pg', 'bv'), E('bv', 'rest')],
      steps: [
        S('Backup Vault vs Recovery Services vault', 'CONCEPT', 'Recovery Services vaults back up VMs, file shares, SQL/SAP on VMs. <b>Backup Vault</b> is used for newer workloads and features: Azure Blobs (operational + vaulted backups), Azure Disks (standard + enhanced policies with vault tier), PostgreSQL Flexible Server long-term retention, AKS (via extension), and more to come.', {
          at: 'bv', ok: ['blob', 'disk', 'pg', 'bv'], kv: [['Blob backup', 'continuous operational + vaulted copies (separate account)'], ['Disk backup', 'crash-consistent snapshots, up to 500 disks per policy'], ['PostgreSQL', 'LTR beyond the server’s PITR window'], ['Current trend', 'new backup features ship on Backup Vault']],
        }),
        S('Vault tier gives isolation from the source', 'ISOLATE', 'Vaulted backups copy data to the Backup Vault’s storage (geo-redundant if configured), away from the source account or subscription. If the source storage account is deleted or compromised, vaulted recovery points remain and can be restored to an alternate account.', {
          at: 'rest', pkt: 'restore blobs → alternate storage account', ok: ['bv', 'rest', 'blob'], kv: [['Isolation', 'vault storage is separate from the source'], ['Restore target', 'original or another storage account'], ['Operational tier', 'local snapshots for fast restore points (blob)'], ['Vault tier', 'long-term retention']],
        }),
        S('Pick the right vault and policy', 'WATCH OUT', 'Using the wrong vault or policy leaves gaps: a disk-only snapshot does not survive a region loss unless vaulted with geo-redundancy; blob operational backups live in the source account and do not survive its deletion. Define retention (daily/weekly/monthly) to match RPO/RTO and compliance.', {
          at: 'bv', ok: ['bv', 'blob', 'disk'], warn: ['bv'], kv: [['Gap', 'operational blob backup only → source account loss deletes them'], ['Fix', 'monthly/yearly vaulted backups with GRS'], ['Test', 'restore an alternate-account copy'], ['Cost', 'vault tier storage billed separately']],
        }),
      ],
      q: Q('For which resource is the newer Backup Vault (rather than a Recovery Services vault) the required or natural choice?', ['An Azure VM with two data disks', 'Azure Blob Storage containers with vaulted backups', 'An on-premises Windows file share', 'An Azure Files SMB share'], 1, 'Blob backups (vaulted tier), disk backups, PostgreSQL long-term retention and newer workloads use Backup Vault.'),
    },
    {
      title: 'Azure Site Recovery (ASR)',
      hook: 'Backups restore to a point in time; Site Recovery keeps a warm replica of your VMs in a second region so you can fail over with minutes of data loss and minutes of downtime.',
      engine: 'flow',
      tags: ['asr', 'replication', 'dr'],
      nodes: [
        N('vm', 'Primary VM · West Europe', 'vm', 0, 0, 'ASR replication agent / extension'),
        N('cache', 'Cache storage account', 'storage', 1, 0, 'staging for replication log'),
        N('sec', 'Secondary region · East US', 'vm', 2, 0, 'replicated VM (deallocated)'),
        N('vnet', 'Target VNet + resources', 'vnet', 2, 1, 'pre-created mapping'),
        N('plan', 'Recovery plan', 'layers', 3, 1, 'ordered groups + scripts'),
      ],
      edges: [E('vm', 'cache'), E('cache', 'sec'), E('sec', 'vnet'), E('plan', 'sec')],
      steps: [
        S('Enable replication', 'REPLICATE', 'Choose source, target region, target VNet, cache storage and replication policy (RPO in minutes: recovery points every ~5 min, app-consistent snapshots every 1–12 h). The VM installs a replication extension that streams changed blocks to the cache storage.', {
          at: 'sec', pkt: 'changed blocks → cache → East US', ok: ['vm', 'cache', 'sec'], kv: [['Replication', 'near-continuous (~5 min RPO)'], ['App-consistent points', 'every 1–12 h (VSS / Linux scripts)'], ['Target', 'managed disks in the secondary region'], ['No impact', 'minimal agent CPU; staging disk on the VM']],
        }),
        S('The replica stays ready, not running', 'STANDBY', 'The replicated VM in the secondary region is not running by default (you pay for disks, not compute). A test failover can spin it up in an isolated VNet at any time to verify the DR plan without touching production.', {
          at: 'vnet', pkt: 'test failover → isolated VNet', ok: ['cache', 'sec', 'vnet'], kv: [['Standby', 'replica disks exist, VM off'], ['Test failover', 'boot a copy in an isolated network'], ['Target resources', 'VNet, NSG, public IPs, availability zones mapped in advance'], ['RPO', '5 min · RTO', 'minutes to tens of minutes']],
        }),
        S('Failover and reprotect', 'FAILOVER', 'On a disaster, run a planned, unplanned or test failover from the latest recovery point: ASR boots the replica in the target VNet and you switch DNS / Front Door. Later, reprotect reverses replication back to the original region and you can fail back.', {
          at: 'plan', pkt: 'failover → East US VM running', ok: ['sec', 'vnet', 'plan'], kv: [['Planned', 'no data loss, source shut down first'], ['Unplanned', 'latest available recovery point'], ['Reprotect', 'replicates back after failover'], ['Compare', 'ASR = VM-level DR; Azure Backup = point-in-time restore']],
          code: { title: 'ASR concepts via CLI / PowerShell', lang: 'PowerShell', text: `# Recovery Services vault in the target region\n# 1. Create a Site Recovery fabric + protection container (target region)\n# 2. Enable replication for the VM (policy: 5-min RPO, app-consistent 4h)\n# 3. Create recovery plan with groups (DB, app, web) + scripts\n# 4. Test failover into an isolated VNet, validate, clean up` },
        }),
      ],
      q: Q('What is the practical difference between RPO and RTO in a Site Recovery design?', ['They are the same', 'RPO is how much data you can lose (recovery point age); RTO is how long recovery takes (time to fail over and restore service)', 'RPO is the cost, RTO is the time', 'RPO only applies to backups'], 1, 'RPO bounds data loss (e.g. 5 minutes of replication lag); RTO bounds downtime (detection + failover + app verification).'),
    },
    {
      title: 'Cross-region replication',
      hook: 'Geo-redundant storage copies data to a paired region asynchronously. ASR does the same for VMs. Compare what each protects and what it costs.',
      engine: 'flow',
      tags: ['geo-replication', 'regions'],
      nodes: [
        N('p', 'Primary region · West Europe', 'region', 0, 0, 'LRS/ZRS copies + apps'),
        N('q', 'Replication', 'refresh', 1, 0, 'async · continuous'),
        N('s', 'Secondary region · North Europe', 'region', 2, 0, 'second copy set'),
        N('rto', 'Failover / redirect', 'frontdoor', 2, 1, 'promote, restore, or route traffic'),
      ],
      edges: [E('p', 'q'), E('q', 's'), E('s', 'rto')],
      steps: [
        S('Async replication continuously ships changes', 'REPLICATE', 'Geo-redundant storage (GRS/GZRS) copies blobs, tables, queues and files to the paired region asynchronously. Site Recovery does the same for VM disks. Replication lag is the RPO exposure.', {
          at: 'q', pkt: 'async copy · lag seconds–minutes', ok: ['p', 'q', 's'], kv: [['Storage', 'GRS/GZRS · 6 copies across regions'], ['VMs', 'ASR replication · ~5 min RPO'], ['Databases', 'geo-replication / failover groups / read replicas'], ['Measurement', 'alert on replication lag / last sync time']],
        }),
        S('Failover is a deliberate action', 'FAILOVER', 'Storage: initiate account failover (or restore from secondary endpoints). VMs: ASR failover plan boots replicas in the secondary region. Databases: failover group promotes the secondary, the listener updates. DNS / Front Door / Traffic Manager redirects traffic.', {
          at: 's', pkt: 'promote secondary → serve traffic', pktTone: 'warn', ok: ['p', 'q', 's', 'rto'], warn: ['s'], kv: [['Storage failover', 'account failover (can take time, last-sync data loss)'], ['VM', 'ASR recovery plan'], ['DB', 'automatic or manual failover group'], ['Traffic', 'Front Door / TM / DNS TTL']],
        }),
        S('Design DR around dependencies, not just data', 'WATCH OUT', 'Replicating VMs is useless if Key Vault, DNS zones, container images, or the firewall policy exist only in the primary region. Inventory every dependency, replicate or recreate it in the secondary, and document the runbook with owners and RTO/RPO targets.', {
          at: 'rto', ok: ['s', 'rto'], kv: [['Common gaps', 'Key Vault keys, private DNS zones, ACR images, firewall rules'], ['RTO reality', 'include validation + DNS + user access'], ['Drill', 'test failover regularly; measure real RTO'], ['Cost', 'secondary region is running or standby — decide per tier']],
        }),
      ],
      q: Q('Which RPO does asynchronous geo-replication typically give?', ['Zero data loss', 'Seconds to minutes — whatever replication lag exists at the moment of failure', '24 hours', 'One week'], 1, 'Async replication acknowledges locally first; data not yet replicated at failure time is lost — that lag is the RPO.'),
    },
    {
      title: 'Recovery Plans',
      hook: 'Disaster recovery is more than booting VMs in the right order. A recovery plan groups machines, sequences startup and runs scripts between groups.',
      engine: 'flow',
      tags: ['recovery plan', 'asr', 'runbooks'],
      nodes: [
        N('g1', 'Group 1: data tier', 'db', 0, 0, 'SQL VM · domain controller · file server'),
        N('g2', 'Group 2: app tier', 'app', 1, 0, 'API VMs · AKS · Service Bus'),
        N('g3', 'Group 3: web tier + traffic', 'frontdoor', 2, 0, 'web VMs · Front Door origin'),
        N('script', 'Automation runbook', 'terminal', 1, 1, 'pre/post actions between groups'),
        N('test', 'Test failover', 'shield', 2, 1, 'isolated VNet · no impact on prod'),
      ],
      edges: [E('g1', 'g2'), E('g2', 'g3'), E('script', 'g2'), E('test', 'g3')],
      steps: [
        S('Groups define order', 'GROUP', 'A recovery plan groups VMs that fail over together (Group 1 starts first, then Group 2…). Database and identity services go first; application and web tiers follow once their dependencies are up. VMs inside a group can fail over in parallel or sequence.', {
          at: 'g1', ok: ['g1', 'g2', 'g3'], kv: [['Group 1', 'data + identity'], ['Group 2', 'app services'], ['Group 3', 'web + traffic switch'], ['Actions', 'manual action, script, Azure Automation runbook per group']],
        }),
        S('Scripts automate the glue', 'AUTOMATE', 'Between groups, run Azure Automation runbooks (or scripts via extension): start SQL services, clear DNS caches, warm caches, update connection strings, smoke-test endpoints, raise Front Door priority for the DR region. Each step has an owner and an expected outcome.', {
          at: 'script', pkt: 'pre-group-2: start SQL, check DB online', ok: ['g1', 'g2', 'script'], kv: [['Pre/post actions', 'Automation runbooks linked to groups'], ['Example', 'restore DB, verify health endpoint, update DNS'], ['Parameters', 'target region, environment'], ['Testing', 'the plan is code — version it and test changes']],
        }),
        S('Test failover is the point', 'TEST', 'Run a test failover into an isolated VNet: clones boot, groups start, runbooks run, validation passes — production is untouched. Afterwards, clean up the test resources. A recovery plan that has never been tested is only a hope.', {
          at: 'test', pkt: 'test failover ✓ 42 min · no prod impact', ok: ['g1', 'g2', 'g3', 'script', 'test'], kv: [['Isolation', 'separate VNet + NSG so no overlap with prod'], ['Measure', 'actual RTO per group and total'], ['Schedule', 'quarterly full test, monthly partial'], ['Report', 'gaps found, fixes assigned, rerun tests']],
        }),
      ],
      q: Q('Why do recovery plans split VMs into ordered groups?', ['To reduce the bill during failover', 'So dependencies start in the right order — database and identity first, then application, then web and traffic', 'Because ASR cannot fail over more than 5 VMs at once', 'To assign each VM to a different region'], 1, 'Ordered groups plus pre/post runbooks bring up foundational tiers before dependent tiers and switches traffic only when the stack is healthy.'),
    },
    {
      title: 'Crash-consistent vs application-consistent backups',
      hook: 'Not all recovery points are equal. A crash-consistent snapshot is like pulling the power cord; application-consistent means the app flushed its state first.',
      engine: 'quiz',
      tags: ['consistency', 'backup', 'vss'],
      scenarios: [
        SC('Which backup type avoids transaction log replay?',
          'A database VM is backed up with an application-consistent snapshot (VSS writer / pre-post scripts). What does that give you compared with a crash-consistent snapshot?',
          ['Nothing — they are identical', 'The application flushes in-memory data to disk and quiesces before the snapshot, so the restore needs no crash recovery and is clean at the application layer', 'It is faster to take', 'It only copies the OS disk'],
          1, 'Application-consistent backups use VSS writers (Windows) or custom pre/post scripts (Linux) to quiesce the app, flush buffers and truncate logs, then unfreeze after the snapshot. Restores boot cleanly with no recovery replay.',
          { facts: [['Method', 'VSS / pre-post scripts'], ['App state', 'quiesced + flushed before snapshot'], ['Restore', 'ready to serve']], tab: 'Application-consistent' }),
        SC('SQL Server log chain breaks after crash-consistent VM restore',
          'A SQL Server VM is restored from a crash-consistent backup taken while transactions were in flight. After boot, the database is in recovery and a transaction log tail mismatch is reported. Why?',
          ['The disk is failing', 'A crash-consistent snapshot captures disks mid-write; SQL must run crash recovery from the transaction log, and if logs/data are on separate disks snapped at slightly different moments, recovery can be inconsistent', 'The VM was shut down', 'SQL Server does not need backups'],
          1, 'Crash-consistent snapshots are like a power cut: the database may need recovery and cannot guarantee application-level consistency across volumes. For databases, prefer native database backups (SQL backup to URL / Azure Backup workflow) or app-consistent snapshots with VSS.',
          { facts: [['Snapshot', 'crash-consistent only'], ['DB state', 'transactions in flight'], ['Symptom', 'recovery + log tail mismatch']], tab: 'SQL after crash-consistent restore' }),
        SC('Why Linux VMs often need custom pre/post scripts',
          'Azure Backup can take app-consistent snapshots of Windows VMs using VSS automatically. For a Linux VM running MySQL, what is needed for application consistency?',
          ['Nothing — Linux does not need consistency', 'Custom pre-snapshot and post-snapshot scripts (e.g. flush tables with read lock / fsync, then unlock) configured in the backup policy', 'Formatting the disk as NTFS', 'Turning off the firewall'],
          1, 'Linux has no universal VSS equivalent. Azure Backup lets you run pre/post scripts on the VM so databases can flush or lock during the snapshot. Many teams also simply rely on native database backups for data consistency.',
          { facts: [['OS', 'Linux'], ['App', 'MySQL'], ['Default', 'crash-consistent only']], tab: 'Linux app consistency' }),
      ],
    },
    {
      title: 'RPO and RTO',
      hook: 'Two numbers decide your DR design: how much data you can lose (RPO) and how long you can be down (RTO). Move the sliders and see whether the design meets the business requirement.',
      engine: 'calc',
      tags: ['rpo', 'rto', 'dr design'],
      controls: [
        RG('freq', 'Minutes between replicated copies (RPO)', 5, 1440, 5, 240, ' min'),
        RG('rto', 'Time to detect + fail over (minutes)', 5, 480, 5, 60, ' min'),
        RG('needRpo', 'Business RPO requirement (min)', 5, 240, 5, 15, ' min'),
        RG('needRto', 'Business RTO requirement (min)', 5, 240, 5, 60, ' min'),
      ],
      mission: {
        text: 'The business allows 15 minutes of data loss and 60 minutes of downtime. Tune the replication interval and failover time until the design meets BOTH targets with headroom.',
        check: (v) => v.freq <= v.needRpo && v.rto <= v.needRto,
      },
      compute(v) {
        const rpoOk = v.freq <= v.needRpo, rtoOk = v.rto <= v.needRto;
        const ok = rpoOk && rtoOk;
        const cost = Math.round(60 - Math.log2(1440 / v.freq) * 6 + (v.rto < 15 ? 25 : 0)); // illustrative cost index: tighter RPO/RTO costs more
        return {
          ok,
          stats: [
            { label: 'Achieved RPO', value: `${v.freq} min`, sub: rpoOk ? `within the ${v.needRpo} min requirement` : `exceeds the ${v.needRpo} min requirement`, tone: rpoOk ? 'ok' : 'bad' },
            { label: 'Achieved RTO', value: `${v.rto} min`, sub: rtoOk ? `within the ${v.needRto} min requirement` : `exceeds the ${v.needRto} min requirement`, tone: rtoOk ? 'ok' : 'bad' },
            { label: 'Gaps', value: `${Math.max(0, v.freq - v.needRpo)} / ${Math.max(0, v.rto - v.needRto)}`, unit: 'min', sub: 'excess RPO / excess RTO' },
            { label: 'Cost index', value: `${Math.max(10, cost)}/100`, sub: 'tighter targets cost more (infra + automation)', tone: cost > 60 ? 'warn' : '' },
          ],
          verdict: { ok, title: ok ? 'DR design meets the business targets' : 'Design falls short', text: ok ? 'Both RPO and RTO are inside the SLA. Validate with a test failover and monitor replication lag continuously — achieved RPO degrades when replication falls behind.' : `${!rpoOk ? `Data loss could reach ${v.freq} min against a ${v.needRpo} min limit: replicate more often or use sync replication. ` : ''}${!rtoOk ? `Recovery could take ${v.rto} min against a ${v.needRto} min limit: automate failover with recovery plans, pre-warm standby, and reduce detection time.` : ''}` },
          vizHtml: bars([['Achieved RPO', v.freq, Math.max(v.freq, v.needRpo), rpoOk ? 'ok' : 'bad', `${v.freq} / ≤${v.needRpo}`], ['Achieved RTO', v.rto, Math.max(v.rto, v.needRto), rtoOk ? 'ok' : 'bad', `${v.rto} / ≤${v.needRto}`]]),
          inspNote: 'RPO = maximum acceptable data loss (how old the newest copy may be). RTO = maximum acceptable downtime (detect + decide + fail over + verify).',
        };
      },
      explain: 'Disaster recovery is a business conversation before it is a technical one. <b>RPO</b> (Recovery Point Objective) answers “how much data can we afford to lose?” and sets the replication or backup frequency. <b>RTO</b> (Recovery Time Objective) answers “how long can the service be down?” and sets how automated and warm the standby must be: backup/restore (hours), warm standby with ASR (tens of minutes), or active-active multi-region (near zero). Pick the cheapest architecture that meets both numbers, and prove it with test failovers.',
      q: Q('An application has an RPO of 5 minutes and an RTO of 15 minutes. Which DR design is appropriate?', ['Nightly backups restored manually from a vault', 'Continuous asynchronous replication to a warm standby region with an automated recovery plan and health-based traffic failover', 'A weekly copy on a USB drive', 'No DR needed because the SLA is 99.9%'], 1, 'A 5-minute RPO rules out nightly backups; a 15-minute RTO requires automated, pre-staged failover (ASR/geo-replicas + Front Door/Traffic Manager).'),
    },
    {
      title: 'Failover and failback',
      hook: 'Failover gets you running in the DR region. Reprotect reverses replication, and a planned failback brings you home with no data loss.',
      engine: 'flow',
      tags: ['failover', 'failback', 'reprotect'],
      nodes: [
        N('a', 'Primary · West Europe', 'region', 0, 0, 'normal operations'),
        N('b', 'Secondary · North Europe', 'region', 2, 0, 'DR region'),
        N('fo', 'Failover', 'bolt', 1, 0, 'unplanned or planned'),
        N('rp', 'Reprotect', 'refresh', 1, 1, 'replicate back from B → A'),
        N('fb', 'Failback', 'frontdoor', 0, 1, 'planned cutover home'),
      ],
      edges: [E('a', 'fo'), E('fo', 'b'), E('b', 'rp'), E('rp', 'fb'), E('fb', 'a')],
      steps: [
        S('Failover to the DR region', 'FAILOVER', 'Declare the disaster. ASR boots replicated VMs in the secondary region from the latest recovery point; databases promote their secondary; Front Door / Traffic Manager / DNS sends traffic to the DR region. Document the decision, data loss window, and incident timeline.', {
          at: 'b', pkt: 'traffic → North Europe', pktTone: 'warn', ok: ['a', 'fo', 'b'], warn: ['b'], kv: [['Trigger', 'unplanned (outage) or planned (maintenance)'], ['Data loss', 'for unplanned: last replicated point'], ['Traffic', 'Front Door priority / TM weight / DNS'], ['Communication', 'status page + stakeholders']],
        }),
        S('Reprotect: replicate back', 'REPROTECT', 'Once the original region is healthy, reprotect reverses replication: VMs in the DR region now replicate back to the primary region. Run this while still operating from DR — it builds a current, ready failback target.', {
          at: 'rp', pkt: 'replication: B → A', ok: ['b', 'rp', 'a'], kv: [['State', 'A becomes the recovery site again'], ['Data', 'synced continuously from live B'], ['Planned only', 'wait until the primary is truly stable'], ['Databases', 'reverse geo-replication / re-seed secondary']],
        }),
        S('Planned failback during a quiet window', 'FAILBACK', 'Schedule failback in low traffic. Stop writes / quiesce, let final deltas replicate, fail over to the primary (planned failover = no data loss), run validation and scripts, shift traffic back, and keep the DR site in standby again.', {
          at: 'a', pkt: 'traffic → West Europe ✓', ok: ['b', 'rp', 'fb', 'a'], kv: [['Data loss', 'zero for planned failback'], ['Steps', 'quiesce → final sync → failover → validate → traffic'], ['After', 're-enable protection to DR (reprotect the other way)'], ['Postmortem', 'update runbooks with what was learned']],
        }),
      ],
      q: Q('When should you run reprotect in Site Recovery?', ['Only after failback is complete', 'Right after failover is stable, while still running in the DR region, so that replication back to the primary region starts and a failback target is ready', 'Never — reprotect is automatic', 'Before failover'], 1, 'Reprotect re-establishes replication in the reverse direction from the DR site back to the original region, which is the prerequisite for failback.'),
    },
    {
      title: 'Immutable backups',
      hook: 'Ransomware targets backups first. An immutable vault makes recovery points append-only and undeletable until they expire — even for admins.',
      engine: 'flow',
      tags: ['immutable', 'ransomware', 'w0rm'],
      nodes: [
        N('vm', 'Production workload', 'vm', 0, 0, 'backed up to vault'),
        N('vault', 'Immutable vault', 'backup', 1, 0, 'immutability: Locked'),
        N('rp', 'Recovery points', 'layers', 2, 0, 'cannot be modified or deleted before expiry'),
        N('atk', 'Compromised admin', 'user', 1, 1, 'tries to delete backups'),
        N('rest', 'Clean restore path', 'ok', 2, 1, 'backups survived the attack'),
      ],
      edges: [E('vm', 'vault'), E('vault', 'rp'), E('atk', 'vault'), E('rp', 'rest')],
      steps: [
        S('Immutability locks the vault', 'CONCEPT', 'Immutable vault settings can be enabled (unlocked) and then locked, which removes the ability to disable immutability, disable soft delete, or stop protection with delete data. Recovery points become WORM until their retention expiry.', {
          at: 'vault', ok: ['vm', 'vault'], kv: [['States', 'Disabled → Enabled (reversible) → Locked (irreversible)'], ['Effect', 'no early deletion of recovery points'], ['Applies to', 'Recovery Services and Backup vaults'], ['Rule', 'enable and lock before you need it']],
        }),
        S('An attacker with admin rights cannot wipe history', 'DEFEND', 'Even if an attacker obtains Backup Contributor/Owner credentials, they cannot delete recovery points before expiry or turn off soft delete. The blast radius is limited to recent data not yet backed up.', {
          at: 'atk', pkt: 'DELETE recovery point → denied', pktTone: 'bad', bad: ['atk'], ok: ['vault', 'rp'], callout: { at: 'vault', text: 'immutable retention blocks deletion', tone: 'ok' }, kv: [['Protected by', 'immutable vault + soft delete + resource guard'], ['Still possible', 'deleting the VM itself — restore from a clean RP'], ['Also', 'offline copy or second vault in another subscription/tenant']],
        }),
        S('Restore clean data', 'RESULT', 'The incident team restores the workload from a recovery point taken before the compromise into an isolated network, scans it, then cuts back. Immutable retention plus tested restores turns ransomware into a bad week instead of a company-ending event.', {
          at: 'rest', pkt: 'restore RP → isolated VNet → validate', ok: ['rp', 'rest', 'vm'], kv: [['Process', 'restore → isolate → scan → validate → production'], ['RPO', 'time since last clean RP'], ['Drills', 'restore tests prove the backups are readable'], ['Layers', 'immutability, resource guard, least-privilege Backup roles, MFA for critical actions']],
        }),
      ],
      q: Q('What does locking immutability on a Backup vault guarantee?', ['Backups are encrypted with customer keys', 'Recovery points cannot be modified or deleted before their expiry — and immutability cannot be turned off — even by admins', 'Backups are stored in a second region', 'Backups are faster'], 1, 'Locked immutability turns recovery points into WORM data until retention expiry and makes the setting irreversible, protecting against malicious deletion.'),
    },
    {
      title: 'Cross-region restore',
      hook: 'The whole region is down. With geo-redundant vaults, restore creates the VMs in the secondary region from replicated backup data.',
      engine: 'flow',
      tags: ['cross-region restore', 'geo-redundant'],
      nodes: [
        N('src', 'Primary region · West Europe', 'region', 0, 0, 'DOWN'),
        N('vault', 'GRS Recovery Services vault', 'backup', 1, 0, 'backup data geo-replicated'),
        N('sec', 'Secondary region · North Europe', 'region', 2, 0, 'restore staging + target VNet'),
        N('vm', 'Restored VM in North Europe', 'vm', 2, 1, 'apps work again'),
      ],
      edges: [E('src', 'vault'), E('vault', 'sec'), E('sec', 'vm')],
      steps: [
        S('Backup data exists in the paired region', 'CONCEPT', 'Vaults configured with GRS redundancy replicate backup data to the paired region asynchronously. Cross-region restore is enabled on the vault (it is opt-in on Recovery Services vaults). Nothing is restored in the primary region because it is unavailable.', {
          at: 'vault', ok: ['vault', 'sec'], off: ['src'], kv: [['Vault redundancy', 'GRS (required)'], ['Setting', 'Cross Region Restore = Enabled'], ['Secondary', 'paired region of the vault'], ['RPO', 'time since last backup + geo-replication lag']],
        }),
        S('Restore into the secondary region', 'RESTORE', 'From the vault’s Secondary Region view, pick a recovery point and restore VMs into a VNet in the secondary region (network, disks, resource group all chosen there). This is backup-based DR with a longer RTO than ASR but no standby infrastructure.', {
          at: 'sec', pkt: 'restore RP → North Europe VNet', ok: ['vault', 'sec'], kv: [['Method', 'backup restore (not ASR replication)'], ['RTO', 'restore + configure + validate — hours for large estates'], ['Target', 'pre-created VNet, NSG, resource group in the secondary region'], ['Frequency', 'works for all backup-protected workloads including files and SQL']],
        }),
        S('Switch traffic and document the gap', 'RESULT', 'Once restored VMs are validated, repoint DNS / Front Door to the secondary region. Compare with ASR/geo-replicas: cross-region restore is cheaper (no standby) but has a higher RTO; choose per workload tier.', {
          at: 'vm', pkt: 'traffic → North Europe', ok: ['vault', 'sec', 'vm'], kv: [['Strength', 'no standby cost, simple'], ['Weakness', 'higher RTO, RPO = last backup'], ['Good for', 'tier-2/3 apps, file data, compliance archives'], ['Test', 'practice restores in the secondary region']],
          code: { title: 'Enable cross-region restore', lang: 'Azure CLI', text: `az backup vault backup-properties set \\\n  -n rsv-prod -g rg-backup \\\n  --cross-region-restore-flag true\n\n# then restore from the secondary region:\naz backup restore restore-azurevm \\\n  -n rsv-prod -g rg-backup \\\n  --rp-name <recovery-point> --use-secondary-region true` },
        }),
      ],
      q: Q('Which vault requirement enables cross-region restore for Azure VMs?', ['LRS redundancy', 'A geo-redundant (GRS) vault with cross-region restore enabled', 'A second vault in the same region', 'Zone-redundant storage only'], 1, 'Cross-region restore needs backup data replicated to the paired region — GRS — and the Cross Region Restore setting turned on.'),
    },
    {
      title: 'Disaster recovery testing',
      hook: 'An untested DR plan is a hope, not a plan. Follow a disciplined test: isolate, fail over, validate, measure, clean up, and feed the findings back.',
      engine: 'flow',
      tags: ['dr test', 'game day', 'validation'],
      nodes: [
        N('prep', 'Prepare', 'flag', 0, 0, 'scope · goals · freeze changes · notify'),
        N('iso', 'Isolated test network', 'vnet', 1, 0, 'separate VNet · no prod traffic'),
        N('fo', 'Test failover', 'bolt', 2, 0, 'recovery plan runs'),
        N('val', 'Validate', 'check', 2, 1, 'app checks · data integrity · timing'),
        N('clean', 'Clean up + findings', 'refresh', 1, 1, 'remove test resources · fix gaps'),
      ],
      edges: [E('prep', 'iso'), E('iso', 'fo'), E('fo', 'val'), E('val', 'clean'), E('clean', 'prep')],
      steps: [
        S('Define what “success” means before starting', 'PREPARE', 'Pick workloads and scenarios (region outage, data corruption, ransomware). Write measurable success criteria: RTO per tier, RPO verified, critical user journeys working (login, checkout), and the runbooks the team will follow. Announce the window.', {
          at: 'prep', ok: ['prep', 'iso'], kv: [['Scope', 'tier-1 workloads first'], ['Criteria', 'RTO ≤ 60 min · RPO ≤ 15 min · checkout works'], ['Roles', 'incident commander, app validators, network, DBA'], ['Comms', 'status page + stakeholder updates drilled too']],
        }),
        S('Fail over into isolation', 'TEST', 'Run a Site Recovery test failover into an isolated VNet with cloned NSGs and no production routes; for data, restore into an isolated resource group. Test the recovery plans, runbooks and automation end to end, including the traffic switch (using DNS override or a test Front Door endpoint).', {
          at: 'fo', pkt: 'test failover started 09:00', ok: ['prep', 'iso', 'fo'], kv: [['Isolation', 'no route to prod, separate DNS / test endpoint'], ['Automation', 'runbooks run as designed — or fail visibly'], ['Timing', 'stopwatch each phase: detect, decide, fail over, validate'], ['Safety', 'prod unaffected — verify']],
        }),
        S('Validate, then clean up and fix', 'LEARN', 'Validate business transactions with real test accounts, compare record counts/checksums for data integrity, record actual RTO/RPO and every manual step that should be automated. Clean up test resources, then assign fixes with owners and dates — and schedule the next drill.', {
          at: 'val', pkt: 'checkout ok · DB rows match ✓ · RTO 38 min', ok: ['fo', 'val', 'clean'], kv: [['Measure', 'actual RTO/RPO vs targets'], ['Findings', 'missing runbook step, DNS TTL too long, key missing in secondary'], ['Cleanup', 'delete test VMs, VNets, resource groups'], ['Cadence', 'quarterly per tier-1 app; after major architecture changes']],
        }),
      ],
      q: Q('Why is a test failover run in an isolated network instead of the production DR VNet?', ['It is faster', 'So validation and traffic tests do not collide with real DR traffic or production dependencies, and the test can be cleaned up safely', 'Because ASR cannot fail over to production VNets', 'To avoid paying for disks'], 1, 'Isolation makes the test safe and repeatable: no interference with production or live DR assets, and cleanup is a matter of deleting the test resources.'),
    },
  ],
};
