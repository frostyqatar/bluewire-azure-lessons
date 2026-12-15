import { N, E, Z, S, R, RQ, Q, SC, F, RG, TG, bars, blocks, note } from './dsl.js';

const TIERS = {
  P4: { gb: 32, iops: 120, mbps: 25 }, P10: { gb: 128, iops: 500, mbps: 100 }, P20: { gb: 512, iops: 2300, mbps: 150 },
  P30: { gb: 1024, iops: 5000, mbps: 200 }, P40: { gb: 2048, iops: 7500, mbps: 250 }, P50: { gb: 4096, iops: 7500, mbps: 250 },
  P60: { gb: 8192, iops: 16000, mbps: 500 },
};
const REPL = {
  LRS: { copies: '3 copies · 1 datacenter', zone: false, region: false, read: false, dur: '11 nines' },
  ZRS: { copies: '3 copies · 3 zones', zone: true, region: false, read: false, dur: '12 nines' },
  GRS: { copies: '6 copies · primary + secondary region', zone: false, region: true, read: false, dur: '16 nines' },
  GZRS: { copies: '6 copies · 3 zones + secondary region', zone: true, region: true, read: false, dur: '16 nines' },
  'RA-GRS': { copies: '6 copies · primary + secondary region', zone: false, region: true, read: true, dur: '16 nines' },
  'RA-GZRS': { copies: '6 copies · 3 zones + secondary region', zone: true, region: true, read: true, dur: '16 nines' },
};

export const m07 = {
  id: 'storage',
  title: 'Azure Storage Engineering',
  tone: 'green',
  blurb: 'Blob, File, Queue and Table, replication options, SAS, storage firewalls, SMB/NFS, File Sync, lifecycle, immutability, disks and IOPS, caching, encryption.',
  topics: [
    {
      title: 'Blob, File, Queue and Table Storage',
      hook: 'Four storage services on one account, four shapes of data. Pick the right one for each workload.',
      engine: 'quiz',
      tags: ['blob', 'azure files', 'queue', 'table'],
      scenarios: [
        SC('Lift-and-shift app that writes to a shared drive',
          'A legacy app on two Windows VMs writes reports to a shared folder using UNC paths (\\\\server\\share). Both VMs must see the same files. Which Azure Storage service fits?',
          ['Azure Blob Storage', 'Azure Files (SMB share)', 'Azure Queue Storage', 'Azure Table Storage'], 1, 'Azure Files exposes SMB (and NFS) shares with UNC paths, so apps can mount a cloud share like a file server — no code change.',
          { facts: [['Access', 'UNC path, SMB'], ['Clients', 'Windows VMs'], ['Data', 'shared files + folders']], tab: 'Shared SMB folder' }),
        SC('Millions of images and log files served to a web app',
          'A media site stores user uploads and raw logs: large unstructured objects, served over HTTP, accessed by key, tiered to cool storage after 30 days. Which service?',
          ['Azure Blob Storage', 'Azure Files', 'Azure Table Storage', 'Azure Queue Storage'], 0, 'Blob Storage is object storage for massive unstructured data with hot/cool/cold/archive tiers, HTTP access and lifecycle policies.',
          { facts: [['Data', 'images, logs'], ['Access', 'HTTP(S), keys/SAS/Entra'], ['Needs', 'tiering, scale']], tab: 'Unstructured blobs' }),
        SC('Decouple a web front-end from a slow worker',
          'A web app accepts upload jobs that a background worker processes later. The front-end must drop a small message per job and return instantly; messages may be processed out of order. Which service?',
          ['Azure Blob Storage', 'Azure Table Storage', 'Azure Queue Storage', 'Azure Files'], 2, 'Queue Storage holds millions of small messages for asynchronous decoupling. The worker polls the queue, processes, and deletes. (For pub/sub or ordering, look at Service Bus.)',
          { facts: [['Payload', 'small message per job'], ['Pattern', 'async worker pool'], ['Ordering', 'not required']], tab: 'Work queue' }),
        SC('Device telemetry with flexible, schema-less properties',
          'An IoT gateway writes millions of small records keyed by device ID and timestamp, each with a different set of properties. Cheap, fast point lookups by partition key are needed, no joins. Which service?',
          ['Azure Table Storage', 'Azure Blob Storage', 'Azure Files', 'Azure Queue Storage'], 0, 'Table Storage is a NoSQL key-value store with a partition key / row key design, cheap and schema-flexible for high-volume device state or telemetry.',
          { facts: [['Shape', 'key → flexible columns'], ['Volume', 'millions of small rows'], ['Queries', 'point lookups by key']], tab: 'Key-value telemetry' }),
      ],
    },
    {
      title: 'LRS, ZRS, GRS and GZRS replication',
      hook: 'How many copies, in how many places? Pick a replication option and watch durability, region-failure survival and read access change.',
      engine: 'calc',
      tags: ['replication', 'redundancy'],
      controls: [F('repl', 'Replication option', Object.keys(REPL), 'LRS')],
      mission: {
        text: 'Pick the cheapest option that survives the loss of an entire region AND lets you read data while that region is down.',
        check: (v) => v.repl === 'RA-GRS' || v.repl === 'RA-GZRS',
      },
      compute(v) {
        const r = REPL[v.repl];
        const ok = r.region && r.read;
        return {
          stats: [
            { label: 'Copies', value: r.copies.split(' · ')[0], sub: r.copies.split(' · ')[1] },
            { label: 'Zone failure', value: r.zone ? 'Survives' : 'At risk', sub: r.zone ? 'synchronous across 3 zones' : 'single-zone copies', tone: r.zone ? 'ok' : 'warn' },
            { label: 'Region failure', value: r.region ? 'Survives' : 'Lost', sub: r.region ? 'asynchronous copy to paired region' : 'no copy outside region', tone: r.region ? (r.read ? 'ok' : 'warn') : 'bad' },
            { label: 'Read during outage', value: r.read ? 'Yes' : 'No', sub: r.read ? 'read from secondary endpoint' : 'secondary not readable', tone: r.read ? 'ok' : '' },
          ],
          verdict: { ok, title: ok ? 'Region outage covered — with reads' : 'Not enough for the mission', text: ok ? 'The secondary region copy exists and its endpoint is readable during an outage. Remember: RPO is minutes (async replication); RTO is up to minutes/hours for failover.' : !r.region ? 'No copy exists outside the primary region: a regional outage loses access (and for LRS, data).' : 'GRS/GZRS keeps a secondary copy, but it is not readable until a failover. Add the RA- prefix for read access.' },
          vizHtml: blocks('WHAT EACH OPTION GIVES YOU', Object.entries(REPL).map(([k, x]) => [k, `${x.zone ? 'zones ✓' : 'zones ✗'} · ${x.region ? 'region ✓' : 'region ✗'} · ${x.read ? 'readable secondary ✓' : 'secondary locked'}`, k === v.repl ? 'info' : ''])),
          inspNote: 'Durability: LRS 11 nines, ZRS 12 nines, GRS/GZRS 16 nines. Async geo-replication has an RPO of minutes.',
        };
      },
      explain: 'Every storage account starts with three synchronous copies. <b>LRS</b> keeps them in one datacenter. <b>ZRS</b> spreads them across three availability zones in the region. <b>GRS</b> adds three asynchronous copies in a paired region hundreds of miles away; <b>GZRS</b> combines both. The <b>RA-</b> variants make the secondary endpoint readable while the primary is down. Geo-replication is asynchronous, so a regional failover can lose the last few minutes of writes.',
      q: Q('Which replication option gives you a readable copy in a second region while the primary region is unavailable?', ['LRS', 'ZRS', 'GRS', 'RA-GRS'], 3, 'RA-GRS (and RA-GZRS) expose the secondary region’s endpoint for reads before any failover.'),
    },
    {
      title: 'Shared Access Signature (SAS)',
      hook: 'Hand out limited, time-boxed access to storage without sharing account keys. Configure the link and watch the risk meter move.',
      engine: 'calc',
      tags: ['sas', 'security'],
      controls: [
        F('type', 'SAS type', ['Account SAS', 'Service SAS', 'User delegation SAS']),
        F('perms', 'Permissions', ['w (write only)', 'r,w', 'r,w,d', 'r,w,d,l']),
        RG('hours', 'Validity (hours)', 1, 168, 1, 24),
        TG('policy', 'Back it with a stored access policy', false),
      ],
      mission: {
        text: 'Give a partner a link to upload files for at most 2 hours — no account keys, no delete, no read of other blobs.',
        check: (v) => v.type === 'User delegation SAS' && v.perms === 'w (write only)' && v.hours <= 2,
      },
      compute(v) {
        const long = v.hours > 24;
        const broad = v.perms.includes('d');
        const risky = (v.type === 'Account SAS') || long || broad;
        const revocable = v.type === 'User delegation SAS' || v.policy;
        const score = clamp01(3 + (v.type === 'Account SAS' ? 3 : 0) + (long ? 2 : 0) + (broad ? 2 : 0) - (v.type === 'User delegation SAS' ? 1 : 0) - (v.policy ? 1 : 0) - (v.hours <= 2 ? 1 : 0));
        return {
          risky, score,
          stats: [
            { label: 'Signed with', value: v.type.replace(' SAS', ''), sub: v.type === 'User delegation SAS' ? 'Entra ID credentials — no account key' : 'a storage account key', tone: v.type === 'User delegation SAS' ? 'ok' : v.type === 'Account SAS' ? 'bad' : '' },
            { label: 'Permissions', value: v.perms.split(' ')[0], sub: broad ? 'includes delete — dangerous' : 'least privilege', tone: broad ? 'bad' : 'ok' },
            { label: 'Valid for', value: `${v.hours} h`, sub: long ? 'matches long after incident' : 'short window', tone: long ? 'warn' : 'ok' },
            { label: 'Revocable', value: revocable ? 'Yes' : 'Only by rotating key', sub: revocable ? 'user delegation / stored policy' : 'no server-side revocation', tone: revocable ? 'ok' : 'warn' },
          ],
          verdict: { ok: !risky, title: !risky ? 'Reasonable blast radius' : 'Too much access', text: !risky ? 'Permissions are narrow, validity is short and the token can be revoked or expires quickly.' : 'Account SAS is signed with the account key and can span every service; long validity or delete permissions make a leaked URL catastrophic. Prefer user delegation SAS with write-only, short expiry.' },
          vizHtml: bars([['Exposure if the URL leaks', score, 10, score > 6 ? 'bad' : score > 4 ? 'warn' : 'ok', `${score}/10`]]),
          inspNote: 'A SAS is a signed URL: whoever holds it gets the permissions until it expires — unless it is tied to a stored access policy or user delegation you can revoke.',
        };
      },
      explain: 'A Shared Access Signature is a time-limited, permission-scoped URL signed with a key (account or service SAS) or with Microsoft Entra credentials (user delegation SAS). Anyone with the URL can do exactly what it allows until it expires, so least privilege is essential: only the needed permissions, the shortest practical expiry, and a stored access policy or user delegation so you can revoke it. Never embed account keys in apps or URLs — rotate a leaked account key and every SAS signed with it dies at once.',
      q: Q('Why is a user delegation SAS often preferred over an account SAS?', ['It never expires', 'It is signed with Entra ID credentials and can be revoked without rotating account keys', 'It allows more permissions', 'It works without HTTPS'], 1, 'User delegation SAS is signed by an Entra service principal, not a shared key, and its backing delegation can be revoked.'),
    },
    {
      title: 'Storage firewalls',
      hook: 'A storage firewall is an allow-list evaluated per request. Switch the caller and add rules to see which requests get through.',
      engine: 'rules',
      tags: ['storage firewall', 'network rules'],
      ruleSet: 'Storage firewall · stappprod',
      intro: 'A request to <b>stappprod</b> arrives. The storage firewall checks its allow rules in order: network rules (selected networks, trusted Azure services, private endpoint bypass) decide if the caller is in. No match → <b>403 AuthorizationFailure</b> (unless key/token auth is valid and public access is enabled).',
      fields: [['caller', 'Caller'], ['via', 'Path'], ['auth', 'Auth']],
      rules: [
        R('AllowPrivateEndpoint', 100, 'allow', 'private endpoint connection approved', (r) => r.via === 'Private endpoint'),
        R('AllowTrustedAzureServices', 110, 'allow', 'exceptions: Azure Backup, Defender, Logging', (r) => r.caller === 'Azure Backup' && r.via !== 'Internet'),
        R('AllowSelectedVNetSubnet', 200, 'allow', 'vnet-app / snet-app (service endpoint)', (r) => r.via === 'VNet service endpoint' && r.vnet === 'vnet-app'),
        R('AllowCorpOfficeIP', 210, 'allow', '203.0.113.0/24 (office egress)', (r) => r.via === 'Internet' && r.caller === 'Office workstation'),
      ],
      requests: [
        RQ('app-vm in vnet-app via service endpoint', { caller: 'app-vm (10.0.1.4)', via: 'VNet service endpoint', vnet: 'vnet-app', auth: 'Managed identity' }, { tab: 'VNet service endpoint' }),
        RQ('Home laptop over the internet', { caller: 'Home laptop', via: 'Internet', vnet: '—', auth: 'SAS' }, { tab: 'Home office laptop' }),
        RQ('Azure Backup snapshot job', { caller: 'Azure Backup', via: 'Azure backbone', vnet: '—', auth: 'Trusted service' }, { tab: 'Azure Backup' }),
        RQ('VM in vnet-other via private endpoint', { caller: 'report-vm (10.9.1.4)', via: 'Private endpoint', vnet: 'vnet-other', auth: 'Managed identity' }, { tab: 'Private endpoint' }),
      ],
      toggles: [
        { id: 'pub', label: 'Allow public access from all networks', badge: 'public access on', rule: R('PublicNetworkAccess', 900, 'allow', 'any network — breaks the firewall', () => true) },
      ],
      code: { title: 'Lock the storage firewall', lang: 'Azure CLI', text: `az storage account update -g rg-app -n stappprod \\\n  --default-action Deny \\\n  --public-network-access Disabled\n\naz storage account network-rule add -g rg-app -n stappprod \\\n  --vnet-name vnet-app --subnet snet-app\n\naz storage account network-rule add -g rg-app -n stappprod \\\n  --ip-address 203.0.113.0/24`, hl: [2, 3, 6, 9] },
      q: Q('The storage firewall denies a VM in a peered spoke VNet that tries the public endpoint with a valid managed identity. Why?', ['Managed identities do not work with storage', 'The spoke subnet is not added to the storage firewall — add its VNet/subnet or use a private endpoint', 'Storage firewall blocks only reads', 'The identity needs an owner role'], 1, 'Network rules are evaluated before authentication. The firewall only allows listed VNets/subnets (or private endpoints); a valid token from a non-listed subnet is still refused.'),
    },
    {
      title: 'SMB and NFS protocols',
      hook: 'SMB for Windows-style shares, NFS for Linux — each with its own ports, identity model and network requirements. Diagnose three cases.',
      engine: 'quiz',
      tags: ['smb', 'nfs', 'azure files'],
      scenarios: [
        SC('Windows app needs a file share over SMB',
          'A Windows Server app needs an Azure Files share mounted as Z: with Active Directory identities and NTFS permissions. Which configuration fits?',
          ['NFSv4.1 share', 'SMB 3.x share with Entra Domain Services or on-prem AD DS identity', 'Blob container mounted via HTTPS', 'SMB without encryption'], 1, 'Windows clients use SMB 3.x. For AD-based NTFS permissions, Azure Files uses Entra Domain Services or an on-prem AD DS you synced. SMB encryption in transit is on by default.',
          { facts: [['OS', 'Windows Server'], ['Identity', 'AD users, NTFS ACLs'], ['Protocol', 'SMB 3.x on port 445']], tab: 'Windows SMB + AD' }),
        SC('Linux workload needs a POSIX share',
          'A Linux rendering farm needs a shared POSIX filesystem that supports symbolic links and case-sensitive names, mounted over NFSv4.1. Which storage configuration supports this?',
          ['Azure Files NFSv4.1 on a premium file share', 'Azure Blob Storage with NFS', 'Azure Files on a standard share with SMB only', 'Azure Table Storage'], 0, 'Azure Files supports NFSv4.1 on premium (provisioned v2) file shares. NFS shares use a private endpoint or service endpoint and host-based or Kerberos auth — not SMB identity.',
          { facts: [['OS', 'Linux'], ['Protocol', 'NFSv4.1'], ['Needs', 'POSIX semantics']], tab: 'Linux NFS share' }),
        SC('SMB works in the office, fails from a hotel',
          'An analyst can mount the Azure Files share from the corporate network but not from a hotel Wi-Fi: port 445 is blocked. What is the cleanest fix?',
          ['Use NFS instead on Windows', 'Mount the share over Point-to-Site VPN or use SMB over QUIC / a private endpoint with VPN', 'Disable SMB encryption', 'Change the share’s port to 443'], 1, 'Port 445 is commonly blocked by ISPs and hotels. Use VPN/ExpressRoute to a private endpoint, or SMB over QUIC (port 443) on supported clients and premium shares.',
          { facts: [['Works', 'corporate network'], ['Fails', 'hotel Wi-Fi'], ['Cause', 'TCP 445 blocked']], tab: 'SMB blocked at hotel' }),
      ],
    },
    {
      title: 'Azure File Sync',
      hook: 'Keep your on-premises Windows file server, and extend it to Azure: one shared cloud folder, cached on your servers, tiered to the cloud.',
      engine: 'flow',
      tags: ['azure file sync', 'cloud tiering'],
      nodes: [
        N('users', 'Office users', 'user', 0, 1, 'SMB to file server'),
        N('srv', 'Windows Server 2022', 'server', 1, 1, 'File Server + Sync agent'),
        N('ep', 'Server endpoint', 'layers', 1, 0, 'C:\\Shares\\Projects'),
        N('share', 'Cloud endpoint', 'storage', 2, 1, 'Azure file share · projects'),
        N('tier', 'Cloud tiering', 'layers', 2, 2, 'cold files become reparse points'),
      ],
      edges: [E('users', 'srv'), E('srv', 'ep'), E('ep', 'share'), E('share', 'tier')],
      steps: [
        S('Register the server and create a sync group', 'SETUP', 'Install the Azure File Sync agent on Windows Server, register it with a Storage Sync Service, and create a sync group. A <b>cloud endpoint</b> is the Azure file share; a <b>server endpoint</b> is a local folder.', {
          at: 'ep', ok: ['srv', 'ep'], kv: [['Storage Sync Service', 'sss-contoso'], ['Sync group', 'projects'], ['Server endpoint', 'C:\\Shares\\Projects'], ['Cloud endpoint', 'Azure file share']],
        }),
        S('Files sync both ways', 'SYNC', 'Users keep working against the local file server over SMB. The agent syncs every change to the Azure file share and pulls changes made in Azure back down — multi-site servers stay in step.', {
          at: 'share', pkt: 'changes ⇄ Azure file share', ok: ['users', 'srv', 'ep', 'share'], kv: [['Direction', 'bidirectional'], ['Multi-site', 'several servers, one share'], ['Conflict handling', 'last writer + conflict files']],
        }),
        S('Cloud tiering keeps disks small', 'INSPECT', 'With cloud tiering enabled, files not accessed for N days are replaced by a reparse point: metadata stays local, content lives in Azure. Opening the file recalls it transparently; free space stays healthy.', {
          at: 'tier', pkt: 'cold file → recalled on open', ok: ['share', 'tier', 'srv'], kv: [['Policy', 'tier files older than N days / % free space'], ['User impact', 'none — transparent recall'], ['DR', 'files also live in Azure']],
          code: { title: 'Server endpoint with cloud tiering', lang: 'PowerShell', text: `$ep = New-AzStorageSyncServerEndpoint ` + '`' + `\n  -ResourceGroupName rg-files -StorageSyncServiceName sss-contoso ` + '`' + `\n  -SyncGroupName projects -Name srv1-projects ` + '`' + `\n  -ServerResourceId $serverId -ServerLocalPath 'C:\\Shares\\Projects' ` + '`' + `\n  -CloudTiering -VolumeFreeSpacePercent 20`, hl: [5] },
        }),
        S('Fast local access with cloud scale', 'RESULT', 'Users get LAN-speed SMB access; new servers join in minutes and download only hot files on demand. Azure Backup can protect the cloud endpoint without touching the on-premises servers.', {
          at: 'srv', ok: ['users', 'srv', 'ep', 'share'], kv: [['Latency', 'local'], ['Capacity', 'cloud share unlimited by local disk'], ['Backup', 'Azure Backup on the cloud endpoint']],
        }),
      ],
      q: Q('What does cloud tiering do on a server endpoint?', ['Deletes old files from Azure', 'Moves cold file content to Azure while leaving a reparse point so users still see and open the file transparently', 'Compresses files on the local disk only', 'Encrypts the sync traffic'], 1, 'Cloud tiering keeps metadata locally and recalls file content from Azure on first access — users see the folder as if every file were local.'),
    },
    {
      title: 'Storage lifecycle management',
      hook: 'Lifecycle rules move blobs between tiers and delete them on a schedule. Three blobs, three decisions — predict what the policy does.',
      engine: 'quiz',
      tags: ['lifecycle', 'tiering'],
      scenarios: [
        SC('A log blob last modified 45 days ago, still Hot',
          'A lifecycle rule says: if last modified > 30 days, move to Cool; if > 120 days, move to Archive; if > 2555 days, delete. The blob is 45 days old in the Hot tier. What happens at the next daily run?',
          ['Deleted', 'Moved to Cool', 'Moved to Archive', 'Nothing'], 1, 'The 30-day condition matches: the blob moves from Hot to Cool. Archive waits for 120 days and delete for 2555 days. Rules run once per day.',
          { facts: [['Age', '45 days'], ['Tier', 'Hot'], ['Rule', '30d→Cool, 120d→Archive, 2555d→delete']], tab: '45 days old' }),
        SC('A blob in Cool for 200 days',
          'The same policy applies to a blob last modified 200 days ago, currently in Cool. What does the policy do?',
          ['Moves it to Archive', 'Moves it back to Hot', 'Deletes it', 'Does nothing because it was already tiered'], 0, 'At 200 days, the > 120 days rule matches and the blob moves to Archive. Lifecycle rules are evaluated top-down by order, so put delete rules before tier-down rules when both could match.',
          { facts: [['Age', '200 days'], ['Tier', 'Cool'], ['Rule', '> 120d → Archive']], tab: '200 days old' }),
        SC('Designing a policy with baseBlob and snapshots',
          'A team wants current blobs tiered after 30 days, but snapshots of those blobs kept in Cool for only 90 days before deletion. Where are those conditions defined?',
          ['In two separate lifecycle policies only', 'In one policy: baseBlob rules for current versions and snapshot rules for snapshots, each with their own daysAfterModificationGreaterThan filters', 'In the storage firewall', 'In a SAS policy'], 1, 'A lifecycle management policy has baseBlob, snapshot and version rule sets. Current blobs and snapshots/versions can be tiered or deleted independently.',
          { facts: [['Scope', 'base blobs + snapshots'], ['Current blobs', 'tier at 30d'], ['Snapshots', 'delete at 90d']], tab: 'Snapshots policy' }),
      ],
    },
    {
      title: 'Immutable storage',
      hook: 'WORM: write once, read many. A time-based retention policy or legal hold makes blobs undeletable — and tamper-evident — until it expires.',
      engine: 'flow',
      tags: ['immutable', 'worm', 'compliance'],
      nodes: [
        N('app', 'Writer app', 'app', 0, 0, 'audit records · invoices'),
        N('cont', 'Container', 'storage', 1, 1, 'immutability policy attached'),
        N('pol', 'Time-based retention', 'shield', 1, 0, 'locked · 7 years'),
        N('hold', 'Legal hold', 'shield', 0, 2, 'case 2026-114 · no expiry'),
        N('del', 'Delete / modify attempt', 'user', 2, 2, 'someone tries to purge'),
      ],
      edges: [E('app', 'cont'), E('pol', 'cont'), E('hold', 'cont'), E('del', 'cont')],
      steps: [
        S('Write once', 'CONCEPT', 'Blobs are written to a container with an immutability policy. A <b>time-based retention</b> policy says blobs cannot be modified or deleted until N days after creation (or after a tag). A <b>legal hold</b> blocks deletion with no expiry until it is cleared.', {
          at: 'cont', pkt: 'PUT invoice-2026-01.pdf', ok: ['app', 'cont', 'pol'], kv: [['Policy', 'time-based retention · 2555 days (7 years)'], ['Scope', 'container (or blob version)'], ['States', 'unlocked → locked (immutable)']],
        }),
        S('Updates create new versions', 'VERSIONS', 'With versioning enabled, overwriting a blob creates a new version. Old versions stay intact for the retention period — the audit trail cannot be rewritten in place.', {
          at: 'cont', pkt: 'PUT invoice-2026-01.pdf (v2)', ok: ['app', 'cont', 'pol'], kv: [['Versioning', 'required for blob-level immutability'], ['Old version', 'preserved until policy expiry']],
          code: { title: 'Locked retention policy', lang: 'Azure CLI', text: `az storage container immutability-policy create \\\n  --account-name stappprod --container-name audit \\\n  --period 2555 --allow-protected-append-writes true\n\naz storage container immutability-policy lock \\\n  --account-name stappprod --container-name audit \\\n  --if-match $ETAG`, hl: [1, 2, 5] },
        }),
        S('Delete attempts are refused', 'DENY', 'A user or script tries to delete the blob before the retention period ends. Storage returns 412 Precondition Failed. Even account owners cannot delete a locked policy until it expires — that is the point.', {
          at: 'del', pkt: 'DELETE invoice-2026-01.pdf', pktTone: 'bad', bad: ['del'], ok: ['cont', 'pol'], callout: { at: 'cont', text: '412 — immutability policy', tone: 'bad' }, kv: [['Result', '412 Precondition Failed'], ['Locked policy', 'cannot be removed early'], ['Audit', 'diagnostic logs record attempts']],
        }),
        S('Append-only alternative', 'TIP', 'For logs, <b>append blobs</b> with protected append writes let writers add blocks without being able to modify or delete existing content — a tamper-evident ledger.', {
          at: 'app', pkt: 'appendBlock → audit.log', ok: ['app', 'cont', 'pol'], kv: [['Blob type', 'append blob'], ['Writes', 'append only'], ['Use for', 'audit trails, SIEM exports']],
        }),
      ],
      q: Q('Which statement about a locked time-based retention policy is true?', ['An account owner can delete the policy at any time', 'Even account owners cannot delete or shorten the locked policy before it expires', 'It blocks only deletes, not overwrites', 'It applies only to Blob Storage in Archive tier'], 1, 'Once locked, a time-based retention policy is immutable — blobs are protected from modification and deletion for the retention period.'),
    },
    {
      title: 'Managed disks, IOPS and throughput',
      hook: 'Disk performance is a shopping problem: each tier has a size, an IOPS cap and a throughput cap. Stripe disks or pick a tier to hit the target.',
      engine: 'calc',
      tags: ['managed disks', 'iops', 'throughput'],
      controls: [
        F('tier', 'Disk tier', Object.keys(TIERS), 'P30'),
        RG('disks', 'Disks in the stripe (LVM / Storage Spaces)', 1, 8, 1, 1),
      ],
      mission: {
        text: 'Reach at least 8,000 IOPS and 400 MB/s for a 2 TB database — with the fewest disks you can.',
        check: (v, out) => out.iops >= 8000 && out.mbps >= 400 && out.gb >= 2000,
      },
      compute(v) {
        const t = TIERS[v.tier];
        const iops = t.iops * v.disks, mbps = t.mbps * v.disks, gb = t.gb * v.disks;
        const ok = iops >= 8000 && mbps >= 400 && gb >= 2000;
        return {
          ok,
          stats: [
            { label: 'Total size', value: `${gb.toLocaleString()}`, unit: 'GiB', sub: `${v.disks} × ${t.gb} GiB` },
            { label: 'Max IOPS', value: iops.toLocaleString(), sub: `${t.iops} per disk × ${v.disks}`, tone: iops >= 8000 ? 'ok' : 'warn' },
            { label: 'Max throughput', value: mbps.toLocaleString(), unit: 'MB/s', sub: `${t.mbps} MB/s per disk`, tone: mbps >= 400 ? 'ok' : 'warn' },
            { label: 'Per-disk ceiling', value: `${t.iops.toLocaleString()} IOPS`, sub: `${v.tier} tier · ${t.gb} GiB` },
          ],
          verdict: { ok, title: ok ? 'Meets the database target' : 'Short of the target', text: ok ? 'A striped volume across these disks gives the summed IOPS and throughput — up to the VM size’s own disk and cached IOPS limits.' : 'Add disks to the stripe, move to a larger tier, or use Premium SSD v2 / Ultra Disk for independent IOPS and throughput scaling.' },
          vizHtml: bars([
            ['IOPS', iops, 12000, iops >= 8000 ? 'ok' : 'warn', `${iops.toLocaleString()} / 8,000`],
            ['Throughput MB/s', mbps, 600, mbps >= 400 ? 'ok' : 'warn', `${mbps} / 400`],
            ['Capacity GiB', gb, 4096, gb >= 2000 ? 'ok' : 'warn', `${gb.toLocaleString()} / 2,000`],
          ]) + note('Striping adds IOPS and MB/s across disks. Leave 10–20% capacity free and check the VM size’s max data disks and IOPS before you celebrate.'),
          inspNote: 'Premium SSD tiers trade size for speed: a P30 is 1 TiB with 5,000 IOPS and 200 MB/s. Premium SSD v2 and Ultra let you set IOPS/throughput independently.',
        };
      },
      explain: 'Each managed disk tier (Standard HDD/SSD, Premium SSD P1–P80, Premium SSD v2, Ultra) comes with size-based caps on IOPS and throughput. Need more than one disk gives? Stripe several disks in the guest (Storage Spaces on Windows, LVM/mdadm on Linux) and the limits add up — bounded by the VM size’s max disks and IOPS. For databases, separate the data disk, log disk and temp DB disk, and remember that a bigger VM usually unlocks more disk throughput than a bigger disk does.',
      code: { title: 'Create a striped-ready set + check VM limits', lang: 'Azure CLI', text: `for i in 1 2 3; do\n  az vm disk attach -g rg-app --vm-name sql-vm \\\n    --name data-$i --new --sku Premium_LRS --size-gb 1024\ndone\naz vm show -g rg-app -n sql-vm --query "hardwareProfile.vmSize"`, hl: [2, 3] },
      q: Q('Three P30 disks (1 TiB, 5,000 IOPS, 200 MB/s each) are striped. What is the theoretical stripe ceiling?', ['5,000 IOPS / 200 MB/s', '10,000 IOPS / 400 MB/s', '15,000 IOPS / 600 MB/s', 'Unlimited'], 2, 'Striping adds the per-disk limits: 3 × 5,000 = 15,000 IOPS and 3 × 200 = 600 MB/s (capped by the VM size).'),
    },
    {
      title: 'Disk caching and performance troubleshooting',
      hook: 'The disk cache is free performance when it matches your workload — and a bottleneck when it does not. Diagnose three cases.',
      engine: 'quiz',
      tags: ['disk cache', 'performance', 'troubleshooting'],
      scenarios: [
        SC('Read-heavy web content is slow',
          'A web server reads the same static files from its data disk thousands of times per minute. CPU is low, disk read latency is high, and the OS disk is Premium SSD. The data disk cache is currently set to None. What should you change?',
          ['Set the data disk host caching to ReadOnly', 'Set it to ReadWrite', 'Stripe more disks', 'Move to Standard HDD'], 0, 'ReadOnly caching serves reads from the host’s local cache. It is also write-through for writes, so data safety is preserved — ideal for read-heavy content. ReadWrite is only safe for data you can afford to lose on host failure.',
          { facts: [['Workload', 'repeated reads'], ['Data disk cache', 'None'], ['Symptom', 'high read latency, low CPU']], tab: 'Read-heavy, cache None' }),
        SC('SQL log file latency spikes',
          'A SQL Server data disk is slow on writes. A teammate suggests enabling ReadWrite caching on all disks, including the transaction log disk. Why is caching the log disk a bad idea?',
          ['Write-back cache can lose committed writes if the host fails, and the log is the durability guarantee', 'Caching slows log writes', 'SQL Server does not support cached disks', 'Logs must live on the OS disk'], 0, 'The transaction log must survive a crash. The host’s ReadWrite cache is not persistent, so cached writes acknowledged to SQL can vanish on host failure. Keep the log disk uncached (None) or use Azure Write Accelerator for supported series.',
          { facts: [['Component', 'transaction log'], ['Proposal', 'ReadWrite cache'], ['Risk', 'lost committed transactions']], tab: 'SQL log + ReadWrite' }),
        SC('Database VM is disk-bound despite many IOPS',
          'A D2s_v5 VM with Premium SSD P30 disks reports high disk latency and is capped at hundreds of IOPS per disk despite the P30 rating of 5,000. What is the likely limit?',
          ['The VM size’s uncached/cached IOPS and throughput cap', 'The storage account redundancy', 'The NSG', 'The disk’s size'], 0, 'Each VM size caps total disk IOPS and throughput (and per-disk cached vs uncached limits). A small VM cannot use the full performance of large Premium disks — resize the VM or add disks that fit within its caps.',
          { facts: [['VM', 'D2s_v5 · small'], ['Disk', 'P30 · 5,000 IOPS'], ['Symptom', 'capped well below disk limit']], tab: 'Small VM, big disks' }),
      ],
    },
    {
      title: 'Azure Storage encryption',
      hook: 'Data is encrypted at rest by default. Follow the keys: platform-managed keys by default, customer-managed keys in Key Vault when you need control, plus infrastructure double encryption.',
      engine: 'flow',
      tags: ['encryption', 'cmk', 'key vault'],
      nodes: [
        N('client', 'Client', 'user', 0, 0, 'HTTPS / SMB 3.x'),
        N('st', 'Storage account', 'storage', 1, 1, 'SSE at rest · AES-256'),
        N('pmk', 'Platform-managed key (default)', 'key', 0, 2, 'rotated by Microsoft'),
        N('kv', 'Key Vault', 'kv', 2, 0, 'customer-managed key (CMK)'),
        N('mi', 'User-assigned identity', 'mi', 2, 2, 'wrap/unwrap access'),
      ],
      edges: [E('client', 'st'), E('pmk', 'st'), E('kv', 'st'), E('mi', 'kv'), E('st', 'mi')],
      steps: [
        S('In transit and at rest by default', 'CONCEPT', 'Data in transit is protected by HTTPS/TLS (and SMB 3.x encryption). Every write to Blob, Files, Queue, Table or Disk is encrypted at rest with AES-256 using Storage Service Encryption — nothing to turn on.', {
          at: 'st', pkt: 'PUT blob · TLS 1.2', ok: ['client', 'st', 'pmk'], kv: [['At rest', 'SSE · AES-256'], ['Key management', 'platform-managed by default'], ['Scopes', 'account-level key for blobs/queues/tables; per-file-share option for Files']],
        }),
        S('Platform-managed keys need no setup', 'DEFAULT', 'With platform-managed keys (PMK), Microsoft creates, rotates and protects the keys. You get encryption without managing a key lifecycle — the right default for most workloads.', {
          at: 'pmk', ok: ['pmk', 'st'], kv: [['Key rotation', 'automatic'], ['Who can decrypt', 'no one at Microsoft without your authorisation, per policy'], ['Cost', 'included']],
        }),
        S('Customer-managed keys give you the kill switch', 'CMK', 'You generate a key in Key Vault (or Managed HSM) and authorize a user-assigned managed identity to wrap/unwrap the account’s encryption key. Disabling or revoking the key makes the data unreadable — the “kill switch” for compliance.', {
          at: 'kv', pkt: 'wrap / unwrap account key', ok: ['st', 'kv', 'mi'], badges: { kv: 'CMK · version A' }, kv: [['Key store', 'Key Vault / Managed HSM'], ['Identity', 'user-assigned managed identity'], ['Rotation', 'update key version; rewrap'], ['Revoke', 'disable key → data inaccessible']],
          code: { title: 'Customer-managed key', lang: 'Azure CLI', text: `az storage account update -g rg-app -n stappprod \\\n  --encryption-key-source Microsoft.KeyVault \\\n  --encryption-key-vault https://kv-prod.vault.azure.net \\\n  --encryption-key-name cmk-storage \\\n  --encryption-key-version $KEY_VERSION \\\n  --identity-type UserAssigned \\\n  --user-identity-id $UAMI_ID`, hl: [2, 3, 4, 6] },
        }),
        S('Double encryption for the paranoid', 'OPTION', 'Choosing <b>infrastructure encryption</b> (double encryption at rest) applies a second layer of platform encryption on top of your CMK layer — for scenarios that demand two independent algorithms and keys.', {
          at: 'st', ok: ['st', 'kv', 'mi', 'pmk'], kv: [['Layer 1', 'your CMK or PMK'], ['Layer 2', 'platform infrastructure key'], ['Enable at', 'account creation (or via support)']],
        }),
      ],
      q: Q('With customer-managed keys, what happens to storage access if the key in Key Vault is disabled or deleted (with purge protection, unavailable)?', ['Nothing — cached data stays readable', 'The storage account’s data becomes inaccessible until the key is restored', 'Only new writes fail', 'The account switches back to platform keys automatically'], 1, 'The CMK wraps the account’s data encryption key. Without access to it, reads and writes fail — that is the compliance “kill switch”.'),
    },
  ],
};

function clamp01(n) { return Math.max(1, Math.min(10, n)); }
