import { N, E, Z, S, Q, SC, F, RG, TG, bars, blocks, note } from './dsl.js';

export const m13 = {
  id: 'databases',
  title: 'Azure Database Engineering',
  tone: 'green',
  blurb: 'Azure SQL Database and Managed Instance, PostgreSQL Flexible Server, Cosmos DB, indexing, execution plans, replication, read replicas, failover groups, PITR, TDE, connection pooling and performance troubleshooting.',
  topics: [
    {
      title: 'Azure SQL Database',
      hook: 'A fully managed SQL Server engine as a service: you get a database endpoint, Microsoft patches, backs up and scales it.',
      engine: 'flow',
      tags: ['azure sql', 'paas'],
      nodes: [
        N('app', 'App Service', 'app', 0, 1, 'managed identity'),
        N('gw', 'TDS gateway', 'link', 1, 1, 'port 1433 · redirect'),
        N('srv', 'Logical server', 'database', 2, 1, 'sql-orders.database.windows.net'),
        N('db', 'Database orders', 'sql', 3, 1, 'General Purpose · 4 vCores'),
        N('entra', 'Entra ID', 'entra', 2, 0, 'contained user / MI login'),
        N('bak', 'Automatic backups', 'backup', 3, 2, 'PITR 7–35 days · LTR'),
      ],
      edges: [E('app', 'gw'), E('gw', 'srv'), E('srv', 'db'), E('entra', 'srv'), E('db', 'bak')],
      steps: [
        S('A logical server is the management boundary', 'CONCEPT', 'Azure SQL Database lives on a <b>logical server</b> (sql-orders.database.windows.net), which is a management endpoint — firewall rules, Entra admin, server-level settings — not a VM you can reach. The database is the unit of scale and backup.', {
          at: 'srv', ok: ['app', 'gw', 'srv', 'db'], kv: [['Server', 'sql-orders.database.windows.net'], ['Database', 'orders · General Purpose 4 vCores'], ['Purchasing', 'vCore or DTU'], ['Backups', 'automatic, PITR + long-term retention']],
        }),
        S('Connections enter through the gateway', 'CONNECT', 'Every connection goes to the TDS gateway on port 1433, which authenticates and routes it to the database. After login, the connection is redirected to the engine node directly for performance.', {
          at: 'gw', pkt: 'TDS login · 1433', ok: ['gw', 'srv'], kv: [['Port', 'TCP 1433'], ['Auth', 'Entra ID (preferred) or SQL login'], ['Firewall', 'server firewall / private endpoint'], ['Redirect', 'gateway → engine node']],
        }),
        S('Entra ID instead of connection strings', 'AUTH', 'Create a contained database user for the app’s managed identity. The app requests an access token for https://database.windows.net and uses it as the password — no secret to rotate or leak.', {
          at: 'entra', pkt: 'token aud=https://database.windows.net', ok: ['app', 'entra', 'srv', 'db'], kv: [['Login', 'CREATE USER [app-orders] FROM EXTERNAL PROVIDER'], ['Role', 'db_datareader · db_datawriter'], ['Connection', 'AccessToken in SqlConnection (C#), Go/Java SDK']],
          code: { title: 'Contained user + role', lang: 'T-SQL', text: `CREATE USER [app-orders] FROM EXTERNAL PROVIDER;\nALTER ROLE db_datareader ADD MEMBER [app-orders];\nALTER ROLE db_datawriter ADD MEMBER [app-orders];\nGO\n-- connection string has no password:\n-- Server=sql-orders.database.windows.net;Database=orders;\n-- Authentication=Active Directory Managed Identity;` },
        }),
        S('Microsoft handles the rest', 'RESULT', 'Patching, high availability (built in for each tier), automatic backups with point-in-time restore, threat detection and scaling (vCores or DTU) are managed. You focus on schema, queries and indexes.', {
          at: 'bak', ok: ['srv', 'db', 'bak'], kv: [['Patching', 'Microsoft'], ['HA', 'built-in · zone-redundant option'], ['Backups', 'full weekly + diff 12 h + log 5–10 min'], ['Scale', 'vCores / DTU, serverless auto-pause option']],
        }),
      ],
      q: Q('Which Azure SQL Database permission model lets an app authenticate without storing a password in the connection string?', ['SQL login with a strong password', 'Microsoft Entra ID with a contained database user for the app’s managed identity', 'Server admin login in Key Vault', 'Windows authentication over SMB'], 1, 'Contained database users mapped to Entra identities (managed identity, group, user) let apps request short-lived tokens from Entra ID instead of storing passwords.'),
    },
    {
      title: 'Azure SQL Managed Instance',
      hook: 'Nearly 100% SQL Server compatibility, but deployed into your VNet. It is the lift-and-shift target for instances that need SQL Agent, cross-database queries or CLR.',
      engine: 'flow',
      tags: ['sql managed instance', 'vnet'],
      nodes: [
        N('app', 'App VM in VNet', 'vm', 0, 0, '10.1.0.4'),
        N('sub', 'Managed instance subnet', 'subnet', 1, 0, '10.0.1.0/27 · delegated'),
        N('mi', 'SQL Managed Instance', 'sql', 2, 0, 'orders-mi · 8 vCores'),
        N('onprem', 'On-premises', 'onprem', 1, 1, '192.168.0.0/16 via VPN/ER'),
        N('nsg', 'NSG + UDR', 'nsg', 1, 1, 'required: management ports + routes'),
        N('dbs', 'Instance databases', 'db', 3, 0, 'app-db · report-db · msdb'),
      ],
      edges: [E('app', 'sub'), E('sub', 'mi'), E('onprem', 'sub'), E('mi', 'dbs')],
      zones: [Z('YOUR VNET', 1, 0, 3, 0, 'green')],
      steps: [
        S('It lives in your VNet', 'CONCEPT', 'A Managed Instance is injected into a dedicated subnet delegated to Microsoft.Sql/managedInstances. Private IP only by default (public endpoint optional). Apps and on-premises clients connect over the VNet, VPN or ExpressRoute.', {
          at: 'mi', ok: ['app', 'sub', 'mi'], kv: [['Subnet', 'dedicated /27 or larger, delegated'], ['Addressing', 'private IP in your VNet'], ['Connectivity', 'VNet, peering, VPN/ExpressRoute'], ['NSG/UDR', 'required management rules + routes'], ],
        }),
        S('Instance-level compatibility', 'FEATURE', 'Unlike single databases, you get an instance scope: SQL Agent jobs, cross-database queries, linked servers, CLR, Service Broker, database mail. Multiple databases live on the same instance (app-db, report-db, system DBs).', {
          at: 'dbs', pkt: 'T-SQL · cross-db query', ok: ['mi', 'dbs'], kv: [['Compatibility', 'near 100% with SQL Server'], ['Features', 'SQL Agent · CLR · cross-db · linked servers'], ['Not available', 'OS-level access, FILESTREAM (limited)'], ['Migration', 'Azure Data Migration Service / native backup restore']],
        }),
        S('Network rules are part of the product', 'WATCH OUT', 'The subnet NSG and route table must allow Microsoft’s management traffic on specific ports/prefixes and must not break the required routes. Changing NSGs without the documented rules makes the instance unhealthy.', {
          at: 'nsg', pkt: 'management traffic', pktTone: 'warn', ok: ['sub', 'mi', 'nsg'], warn: ['nsg'], callout: { at: 'nsg', text: 'do not hand-edit NSG rules blindly', tone: 'warn' }, kv: [['NSG', 'required inbound/outbound rules from docs'], ['UDR', 'do not force management traffic through an NVA'], ['Health', 'check via Instance health / NSG effective rules']],
          code: { title: 'Create a Managed Instance', lang: 'Azure CLI', text: `az network vnet subnet create -g rg-data -n snet-mi \\\n  --vnet-name vnet-data --address-prefixes 10.0.1.0/27 \\\n  --delegations Microsoft.Sql/managedInstances\n\naz sql mi create -g rg-data -n orders-mi -l westeurope \\\n  --subnet /subscriptions/.../subnets/snet-mi \\\n  --capacity 8 --admin-user sqladmin --admin-password $PW`, hl: [3, 5] },
        }),
      ],
      q: Q('Which workload justifies Azure SQL Managed Instance over Azure SQL Database?', ['A brand-new cloud-native app with simple CRUD', 'An on-premises SQL Server app needing SQL Agent, cross-database queries and near-complete compatibility, lifted into a VNet', 'A key-value store', 'Static website hosting'], 1, 'Managed Instance targets lift-and-shift of instance-scoped SQL Server features inside your VNet; SQL Database is for cloud-native single databases.'),
    },
    {
      title: 'Azure Database for PostgreSQL',
      hook: 'Flexible Server runs PostgreSQL in your delegated subnet with zone-redundant HA, read replicas and private-only access.',
      engine: 'flow',
      tags: ['postgresql', 'flexible server'],
      nodes: [
        N('app', 'AKS pods', 'pod', 0, 0, 'orders-api'),
        N('dns', 'Private DNS zone', 'dns', 0, 1, 'orders.postgres.database.azure.com → 10.0.2.4'),
        N('pg', 'PostgreSQL Flexible Server', 'db', 1, 1, 'zone 1 · primary · 10.0.2.4'),
        N('sb', 'Standby (zone 2)', 'db', 2, 1, 'synchronous · HA'),
        N('rr', 'Read replica', 'db', 1, 2, 'async · read-only'),
        N('bouncer', 'PgBouncer', 'link', 1, 0, 'built-in connection pooler'),
      ],
      edges: [E('app', 'bouncer'), E('bouncer', 'pg'), E('pg', 'sb'), E('pg', 'rr'), E('dns', 'pg')],
      zones: [Z('DELEGATED SUBNET 10.0.2.0/24', 1, 1, 2, 2, 'green')],
      steps: [
        S('Private by default', 'CONCEPT', 'A Flexible Server with VNet integration lives in a subnet delegated to Microsoft.DBforPostgreSQL/flexibleServers and gets a private IP (10.0.2.4). Put private DNS in front so clients resolve the standard hostname to the private address.', {
          at: 'pg', ok: ['app', 'dns', 'pg'], kv: [['Subnet', 'delegated · 10.0.2.0/24'], ['Private IP', '10.0.2.4'], ['DNS', 'private zone linked to client VNets'], ['Public access', 'disabled (or firewall rules if enabled)']],
        }),
        S('Zone-redundant HA is synchronous', 'HA', 'With zone-redundant high availability, a standby in another zone receives every change synchronously. If zone 1 fails, Azure fails over to the standby automatically with no data loss (RPO 0).', {
          at: 'sb', pkt: 'WAL → standby (sync)', ok: ['pg', 'sb'], badges: { sb: 'hot standby ✓' }, kv: [['Mode', 'Zone-redundant (or Same-zone)'], ['Replication', 'synchronous'], ['Failover', 'automatic · typically under ~2 min'], ['RPO', '0 for zone failure']],
        }),
        S('Read replicas scale reads, not writes', 'REPLICA', 'Read replicas receive changes asynchronously and serve read-only queries (reporting, analytics). They can be in other regions; replication lag grows under write-heavy load, so read-your-writes logic must account for it.', {
          at: 'rr', pkt: 'replica lag ~ seconds', ok: ['pg', 'rr'], kv: [['Replication', 'asynchronous'], ['Use', 'reporting, read scale-out'], ['Watch', 'lag metrics; replica is read-only'], ['Writes', 'always to primary']],
        }),
        S('Pool connections and watch server parameters', 'TIP', 'Use the built-in PgBouncer endpoint for many short-lived app connections. Tune server parameters (max_connections, work_mem, shared_buffers…) per compute size; most can be changed in the portal and some need a restart.', {
          at: 'bouncer', pkt: ':6432 PgBouncer → :5432', ok: ['app', 'bouncer', 'pg'], kv: [['Pooler', 'PgBouncer on port 6432'], ['Compute', 'Burstable / General Purpose / Memory Optimized'], ['Storage', 'auto-grow with IOPS tier']],
          code: { title: 'Create + point DNS', lang: 'Azure CLI', text: `az postgres flexible-server create -g rg-data -n pg-orders \\\n  --vnet vnet-data --subnet snet-pg \\\n  --tier GeneralPurpose --sku-name Standard_D4ds_v5 \\\n  --high-availability ZoneRedundant --version 16\n\naz network private-dns record-set a add-record -g rg-data \\\n  -z orders.private.postgres.database.azure.com -n pg-orders \\\n  -a 10.0.2.4`, hl: [1, 2, 4] },
        }),
      ],
      q: Q('What is the difference between zone-redundant HA and a read replica in Flexible Server?', ['They are the same thing', 'HA standby is synchronous and automatic for failover; a read replica is asynchronous and serves read-only queries', 'HA serves reads; replicas handle failover', 'Replicas have zero lag'], 1, 'HA protects availability with a synchronous standby and automatic failover. Read replicas scale read traffic asynchronously and are not automatic failover targets.'),
    },
    {
      title: 'Azure Cosmos DB',
      hook: 'A globally distributed NoSQL database: pick a partition key, pick a consistency level, writes land in multiple regions with a single-digit-millisecond promise.',
      engine: 'flow',
      tags: ['cosmos db', 'partitioning', 'consistency'],
      nodes: [
        N('app', 'App · West Europe', 'app', 0, 1, 'writes + reads'),
        N('we', 'West Europe replica', 'cosmos', 1, 1, 'read + write · partition set'),
        N('eus', 'East US replica', 'cosmos', 2, 0, 'read + write'),
        N('sea', 'SE Asia replica', 'cosmos', 2, 2, 'read + write'),
        N('pk', 'Partition key: /customerId', 'key', 1, 2, 'logical partitions spread across physical partitions'),
      ],
      edges: [E('app', 'we'), E('we', 'eus'), E('we', 'sea'), E('pk', 'we')],
      steps: [
        S('Choose the partition key carefully', 'CONCEPT', 'Data is split into logical partitions by the partition key (e.g. /customerId). A good key has high cardinality, spreads load evenly and appears in most queries. All items in one logical partition live in one physical partition and scale together.', {
          at: 'pk', ok: ['pk', 'we'], kv: [['Partition key', '/customerId'], ['Good', 'high cardinality, even distribution'], ['Avoid', 'hot keys (/status, /date), cross-partition queries'], ['Limit', '20 GB per logical partition'], ],
        }),
        S('Multi-region writes go local', 'REPLICA', 'With multi-region writes enabled, the app writes to its nearest region (West Europe). Cosmos DB replicates changes to the other regions using its consistency/latency modes. Reads also hit the nearest replica.', {
          at: 'we', pkt: 'upsert item · customer 42', ok: ['app', 'we', 'eus', 'sea'], kv: [['Write region', 'nearest: West Europe'], ['Replication', 'asynchronous, typically <1 s'], ['Latency', 'single-digit ms at 99th percentile (same region)'], ['Conflict', 'last-write-wins or custom merge procedure']],
        }),
        S('Consistency is a dial', 'CONSISTENCY', 'From strongest to weakest: Strong, Bounded Staleness, Session (default — read your own writes), Consistent Prefix, Eventual. Weaker consistency = lower latency and higher availability during partitions.', {
          at: 'eus', pkt: 'read · session token', ok: ['we', 'eus', 'sea'], kv: [['Default', 'Session'], ['Strong', 'linearisable, higher RTT for writes'], ['Eventual', 'fastest, reads may be stale'], ['Bounded staleness', 'lag bounded by K versions or T seconds'], ],
        }),
        S('Request units pay for everything', 'RESULT', 'Throughput is provisioned in Request Units per second (RU/s) — manual or autoscale (serverless for spiky dev). Every read/write costs RUs depending on item size and consistency. Monitor normalised RU consumption and partition hotness.', {
          at: 'we', ok: ['app', 'we', 'eus', 'sea', 'pk'], kv: [['Throughput', 'autoscale 400–4000 RU/s'], ['Hot partition', 'key skew → throttling 429'], ['SDK', 'retry on 429 respecting RetryAfter'], ['APIs', 'NoSQL, MongoDB, PostgreSQL, Cassandra, Gremlin, Table (RU/s)']],
          code: { title: 'Create a multi-region account', lang: 'Azure CLI', text: `az cosmosdb create -g rg-data -n cos-orders \\\n  --locations regionName=westeurope failoverPriority=0 isZoneRedundant=true \\\n  --locations regionName=eastus failoverPriority=1 \\\n  --enable-multiple-write-locations true \\\n  --default-consistency-level Session \\\n  --capacity-mode Autoscale` },
        }),
      ],
      q: Q('Which consistency level guarantees that a client always reads its own writes and is the Cosmos DB default?', ['Strong', 'Bounded staleness', 'Session', 'Eventual'], 2, 'Session consistency scopes a read-your-writes guarantee to a client session using a session token, and is the default level.'),
    },
    {
      title: 'Database indexing',
      hook: 'Without an index the engine reads every row. Add one and it seeks straight to the matching rows — but every index also costs writes.',
      engine: 'flow',
      caseLabel: 'No index: full table scan',
      tags: ['index', 'performance'],
      nodes: [
        N('q', 'Query', 'terminal', 0, 0, 'WHERE customer_id = 42'),
        N('opt', 'Query optimizer', 'scale', 1, 0, 'chooses an access path'),
        N('tbl', 'Table Orders', 'db', 2, 0, '5,000,000 rows'),
        N('idx', 'Index on customer_id', 'key', 2, 2, 'B-tree → row locators'),
        N('res', 'Result', 'ok', 3, 1, '12 rows'),
      ],
      edges: [E('q', 'opt'), E('opt', 'tbl'), E('opt', 'idx'), E('idx', 'tbl'), E('tbl', 'res')],
      steps: [
        S('The optimizer reads the whole table', 'SCAN', 'There is no index on customer_id. The only way to find customer 42 is to read every row and test the predicate — a table scan of 5,000,000 rows. Reads grow with table size.', {
          at: 'tbl', pkt: 'scan 5,000,000 rows', ok: ['q', 'opt', 'tbl'], kv: [['Plan operator', 'Clustered Index Scan / Seq Scan'], ['Rows read', '5,000,000'], ['Logical reads', 'tens of thousands of pages'], ['Time', 'seconds — grows linearly']],
        }),
        S('Create the index', 'CREATE', 'An index on customer_id keeps a sorted B-tree of keys with pointers to the rows. The optimizer now chooses an Index Seek: a few page reads to locate 42, plus a lookup for the remaining columns.', {
          at: 'idx', pkt: 'CREATE INDEX … ON Orders(customer_id)', ok: ['idx'], kv: [['Index', 'IX_Orders_customer'], ['Structure', 'B-tree: O(log n) seek'], ['Cost', 'one more structure on every INSERT/UPDATE/DELETE'], ['Write cost', 'keep indexes narrow; drop unused ones']],
        }),
      ],
      cases: [
        {
          label: 'With the index: index seek',
          hook: 'The same query now reads only the rows it needs.',
          steps: [
            S('Seek, then look up', 'SEEK', 'With the index in place, the optimizer seeks to customer_id = 42 in the B-tree and reads only the 12 matching rows (plus a key lookup for other columns unless the index covers them). Any plan change can be inspected with EXPLAIN / execution plans.', {
              at: 'idx', pkt: 'seek customer_id = 42 → 12 rows', ok: ['q', 'opt', 'idx', 'tbl', 'res'], kv: [['Plan operators', 'Index Seek → Key Lookup (or Index Seek only if covering)'], ['Rows read', '12 (plus a few index pages)'], ['Logical reads', '~10–30 pages instead of thousands'], ['Covering index', 'INCLUDE (columns) removes the key lookup']],
            }),
            S('Why an index can still be ignored', 'WATCH OUT', 'Low selectivity (e.g. Status = \'Open\' matching 80% of rows), functions on the column (WHERE YEAR(created_at) = 2026), or implicit type conversions make the optimizer prefer a scan. Write SARGable predicates and check the actual plan.', {
              at: 'opt', pkt: 'forcing the predicate', pktTone: 'warn', ok: ['q', 'opt'], warn: ['opt'], callout: { at: 'opt', text: 'non-SARGable predicate → scan again', tone: 'warn' }, kv: [['Bad', "WHERE YEAR(created_at) = 2026"], ['Good', "WHERE created_at >= '2026-01-01' AND created_at < '2027-01-01'"], ['Selectivity', 'index helps when few rows match']],
            }),
          ],
        },
      ],
      q: Q('A query filters on Status, where 85% of rows have status “Open”. The optimizer ignores the index on Status and scans instead. Why?', ['The index is corrupt', 'Low selectivity: reading most of the table through an index is more expensive than a sequential scan', 'Indexes do not work with strings', 'The table has no primary key'], 1, 'When a predicate matches a large fraction of rows, random lookups through an index cost more than a sequential scan, so the optimizer chooses a scan.'),
    },
    {
      title: 'Query execution plans',
      hook: 'The plan is the engine’s recipe for your query. Read it from right to left: seeks, lookups, joins and sorts — and spot warnings before users do.',
      engine: 'flow',
      tags: ['execution plan', 'performance'],
      nodes: [
        N('q', 'SQL query', 'terminal', 0, 0, 'SELECT … JOIN … ORDER BY'),
        N('opt', 'Optimizer', 'scale', 1, 0, 'estimates cost from statistics'),
        N('seek', 'Index Seek', 'key', 2, 0, 'Orders · customer_id = 42 · 12 rows'),
        N('lookup', 'Key Lookup', 'key', 3, 0, 'fetch remaining columns · 12 executions'),
        N('sort', 'Sort + Nested Loops', 'scale', 3, 1, 'join Customers · ORDER BY created_at'),
        N('warn', 'Plan warning', 'stop', 2, 2, 'missing index · implicit conversion'),
      ],
      edges: [E('q', 'opt'), E('opt', 'seek'), E('seek', 'lookup'), E('lookup', 'sort'), E('warn', 'seek')],
      steps: [
        S('The optimizer costs alternatives', 'CONCEPT', 'Given a query, statistics about data distribution and available indexes, the optimizer estimates the cost of several plans and chooses the cheapest estimated one. Statistics stale → bad estimates → bad plan.', {
          at: 'opt', pkt: 'estimate cost of plans', ok: ['q', 'opt'], kv: [['Input', 'query + indexes + statistics'], ['Output', 'estimated plan (operators + costs)'], ['Stale stats', 'bad cardinality estimates → bad join or scan choice'], ],
        }),
        S('Read the plan from the data outward', 'PLAN', 'An Index Seek finds the 12 Orders rows. A Key Lookup fetches the remaining columns for each row. Nested Loops joins Customers, then the Sort orders the result. Estimated rows versus actual rows tells you where estimates went wrong.', {
          at: 'lookup', pkt: '12 rows · key lookups', ok: ['q', 'opt', 'seek', 'lookup', 'sort'], kv: [['Index Seek', '12 rows · low cost'], ['Key Lookup', '12 executions — or make the index covering with INCLUDE'], ['Actual vs estimated rows', 'watch for big mismatches'], ['Actual plan', 'SET STATISTICS IO, TIME ON / actual execution plan']],
          code: { title: 'Read what really happened', lang: 'T-SQL', text: `SET STATISTICS IO, TIME ON;\n\nSELECT o.id, o.total, c.name\nFROM Orders o JOIN Customers c ON c.id = o.customer_id\nWHERE o.customer_id = 42\nORDER BY o.created_at DESC;\n\n-- then: SET STATISTICS XML ON; for the actual plan` },
        }),
        S('Warnings are clues, not verdicts', 'DIAGNOSE', 'Plan warnings such as Missing Index, Implicit Conversion (type mismatch), Spill to TempDB (Sort/Hash warning) or Scan on a large table point to fixes. Fix the most expensive operator first; re-measure with the actual plan.', {
          at: 'warn', pkt: 'Key Lookup: 12 rows · Sort: spill warning', pktTone: 'warn', ok: ['opt', 'seek', 'lookup', 'sort', 'warn'], warn: ['warn'], callout: { at: 'warn', text: 'warning: implicit conversion on customer_id', tone: 'warn' }, kv: [['Most expensive operator', 'start here (relative cost %)'], ['Implicit conversion', 'nvarchar parameter vs int column → scan'], ['Parameter sniffing', 'plan compiled for atypical first value'], ['Fix → measure', 'one change at a time']],
        }),
      ],
      q: Q('A stored procedure is fast for most customers but slow for one big customer, and the plan shows a scan. What is the likely cause?', ['The disk is full', 'Parameter sniffing / skewed statistics: the cached plan was compiled for an atypical parameter value', 'The query has no ORDER BY', 'The table has too many columns'], 1, 'The plan is cached from the first execution’s parameter. For skewed data, one plan may not fit all values — consider recompiling, OPTION (RECOMPILE), or Query Store plan forcing.'),
    },
    {
      title: 'Database replication',
      hook: 'How does data get to another server or region? Follow the transaction from commit on the primary to replay on the secondary — and the RPO this implies.',
      engine: 'flow',
      tags: ['replication', 'geo-replication', 'rpo'],
      nodes: [
        N('app', 'App writes', 'app', 0, 0, 'committed transaction'),
        N('prim', 'Primary · West Europe', 'db', 1, 0, 'commit log (LDF / WAL)'),
        N('log', 'Transaction log stream', 'layers', 2, 0, 'asynchronous copy'),
        N('sec', 'Secondary · East US', 'db', 2, 1, 'redo / replay · read-only'),
        N('rpo', 'RPO window', 'clock', 3, 1, 'seconds–minutes of committed data at risk'),
      ],
      edges: [E('app', 'prim'), E('prim', 'log'), E('log', 'sec'), E('sec', 'rpo')],
      steps: [
        S('Commit happens locally first', 'COMMIT', 'The application commits on the primary. The commit is durable locally (write-ahead log flushed) and acknowledged to the app. Replication of that log record to the secondary is a separate, later step.', {
          at: 'prim', pkt: 'COMMIT order 1042', ok: ['app', 'prim'], kv: [['Durability', 'local log flush before ACK'], ['Async replication', 'does not wait for secondary'], ['Primary', 'accepts reads and writes']],
        }),
        S('The log ships and replays', 'REPLICATE', 'Log records stream to the secondary (geo-replication, log shipping, or availability group seeding). The secondary redoes them — it is a physical copy, same schema and data — normally read-only for reporting.', {
          at: 'sec', pkt: 'log block → redo', ok: ['prim', 'log', 'sec'], kv: [['Transport', 'async log blocks'], ['Lag', 'seconds under normal load'], ['Read-only', 'secondary serves read workloads'], ['RPO', '≈ lag at the moment of failure']],
        }),
        S('The RPO is the lag you did not ship', 'RESULT', 'If the primary region is lost right now, every committed transaction that has not reached the secondary is lost. Async replication gives low write latency; it cannot give RPO 0 across regions. Synchronous options (zone-redundant HA within a region) have zero data loss but add latency.', {
          at: 'rpo', pkt: 'unshipped commits = data loss', pktTone: 'warn', ok: ['sec', 'rpo', 'log'], warn: ['rpo'], callout: { at: 'rpo', text: 'RPO ≈ replication lag', tone: 'warn' }, kv: [['RPO', 'measure replication lag; alert if it grows'], ['RTO', 'time to promote the secondary + repoint the app'], ['Sync vs async', 'sync = RPO 0, higher write latency, same region']],
        }),
      ],
      q: Q('A database uses asynchronous geo-replication to a second region. A region outage hits with 30 seconds of replication lag. What is lost?', ['Nothing — async replication guarantees zero data loss', 'The last ~30 seconds of committed transactions that had not reached the secondary', 'All data since the last full backup', 'Only uncommitted transactions'], 1, 'Async replication acknowledges commits locally before shipping them. The replication lag at failure is the RPO exposure.'),
    },
    {
      title: 'Read replicas',
      hook: 'Send reporting and read-heavy traffic to a replica so the primary stays free for writes — and learn to live with replication lag.',
      engine: 'flow',
      tags: ['read replica', 'scaling'],
      nodes: [
        N('app', 'App (reads + writes)', 'app', 0, 0, 'reads → replica endpoint'),
        N('prim', 'Primary', 'db', 1, 0, 'all writes · critical reads'),
        N('rr1', 'Read replica 1', 'db', 2, 0, 'reporting · analytics'),
        N('rr2', 'Read replica 2', 'db', 2, 1, 'product listings · read-only'),
        N('lag', 'Replication lag', 'clock', 2, 2, 'seconds — monitor it'),
      ],
      edges: [E('app', 'prim'), E('prim', 'rr1'), E('prim', 'rr2'), E('rr1', 'lag')],
      steps: [
        S('Writes go to the primary, reads fan out', 'ROUTE', 'The app sends writes (and read-after-write reads) to the primary. Read-only traffic — dashboards, search, reports — goes to replica endpoints, which are separate connection strings.', {
          at: 'rr1', pkt: 'SELECT report …', ok: ['app', 'prim', 'rr1', 'rr2'], kv: [['Writes', 'primary only'], ['Reads', 'replica endpoints'], ['Read-after-write', 'send to primary or wait for lag'], ['Setup', 'Azure SQL geo-replica / PostgreSQL read replica / Cosmos replica region']],
        }),
        S('Replicas lag — design for it', 'WATCH OUT', 'Replicas apply the primary’s log asynchronously. A user who just saved a record may not see it on the replica for a second or minutes under heavy write load. Monitor replication lag and route “my own data” reads to the primary.', {
          at: 'lag', pkt: 'lag: 2.4 s', pktTone: 'warn', ok: ['prim', 'rr1', 'lag'], warn: ['lag'], callout: { at: 'lag', text: 'user just saved → not on replica yet', tone: 'warn' }, kv: [['Symptom', 'stale reads / “where is my data?”'], ['Fix', 'route critical reads to primary'], ['Monitor', 'replication lag metric + alerts'], ['Failover', 'replica can be promoted in a regional failover']],
        }),
        S('Replicas are not backups', 'RESULT', 'A replica mirrors a mistake in seconds: DROP TABLE or a bad migration replicates too. Backups and point-in-time restore protect you from logical errors; replicas protect availability and read scale.', {
          at: 'prim', pkt: 'read traffic offloaded ✓', ok: ['app', 'prim', 'rr1', 'rr2'], kv: [['Read scale', 'add replicas as reporting grows'], ['Cost', 'each replica is billable compute'], ['Not a backup', 'use PITR / immutable backups for recovery']],
        }),
      ],
      q: Q('Users complain that records they just saved sometimes do not appear for a few seconds. Reads were recently moved to a read replica. What is the best fix?', ['Add another replica', 'Route read-after-write requests to the primary (or use session consistency), and keep replicas for independent read workloads', 'Disable backups', 'Increase the primary’s storage'], 1, 'Replication is asynchronous. Read-your-writes needs the primary (or a token/consistency mechanism); replicas suit reporting and read-mostly pages.'),
    },
    {
      title: 'Auto-failover groups',
      hook: 'A failover group gives your databases stable listener endpoints, so a regional failover never changes a single connection string.',
      engine: 'flow',
      tags: ['failover group', 'ha', 'dr'],
      nodes: [
        N('app', 'App', 'app', 0, 0, 'connects to fg-orders.database.windows.net'),
        N('prim', 'Primary server · West Europe', 'sql', 1, 0, 'orders-db · read-write listener'),
        N('sec', 'Secondary server · East US', 'sql', 2, 0, 'orders-db · read-only listener'),
        N('ro', 'Read-only listener', 'link', 2, 1, 'fg-orders.secondary.database.windows.net'),
        N('auto', 'Automatic failover', 'refresh', 1, 1, 'on regional outage · grace period'),
      ],
      edges: [E('app', 'prim'), E('prim', 'sec'), E('sec', 'ro'), E('prim', 'auto')],
      steps: [
        S('Group databases across two servers', 'CONCEPT', 'A failover group links a primary server (and its databases) with a secondary server in another region, with automatic asynchronous replication. The app connects to a group listener FQDN, not to a server.', {
          at: 'prim', pkt: 'app → fg-orders.database.windows.net', ok: ['app', 'prim', 'ro'], kv: [['Listener (RW)', 'fg-orders.database.windows.net'], ['Listener (RO)', 'fg-orders.secondary.database.windows.net'], ['Databases in group', 'orders-db'], ['Replication', 'asynchronous · geo-secondary']],
        }),
        S('The region fails: automatic failover promotes the secondary', 'FAILOVER', 'With automatic failover enabled and a grace period (e.g. 1 hour), Azure promotes the secondary databases to read-write when the primary region is unavailable. The listener FQDN now points at East US — the app just reconnects.', {
          at: 'sec', pkt: 'reconnect: listener → East US', pktTone: 'warn', ok: ['app', 'sec'], off: ['prim'], badges: { sec: 'primary now', prim: 'offline' }, kv: [['Trigger', 'regional outage beyond grace period'], ['RTO', 'listener DNS update, typically under 30 s after promotion'], ['RPO', 'async lag: seconds–minutes may be lost'], ['No app change', 'same connection string']],
        }),
        S('Failback is deliberate', 'FAILBACK', 'When West Europe returns, data now lives in East US. Fail back during a planned window with an explicit planned failover (no data loss), then monitor synchronization. Read-only listeners let reporting stay in the secondary.', {
          at: 'prim', pkt: 'planned failover → West Europe', ok: ['prim', 'sec', 'app'], kv: [['Planned failover', 'syncs first, then switches'], ['Grace period', 'balance false alarms vs RTO'], ['Read-scale', 'use the read-only listener'], ['Test', 'run failover drills and measure RPO/RTO']],
          code: { title: 'Failover group', lang: 'Azure CLI', text: `az sql failover-group create -g rg-data -n fg-orders \\\n  --server sql-orders-we --partner-server sql-orders-eus \\\n  --add-db orders-db --failover-policy Automatic --grace-period 1\n\naz sql failover-group show -g rg-data -n fg-orders \\\n  --query "replicationState"\n\naz sql failover-group set-primary -g rg-data -n fg-orders \\\n  --server sql-orders-eus   # manual/planned failover` },
        }),
      ],
      q: Q('Why use a failover group listener instead of connecting the app directly to the primary server name?', ['The listener makes queries faster', 'The listener FQDN stays constant across failovers, so apps do not need connection-string changes when the primary moves regions', 'The listener encrypts traffic', 'It replaces backups'], 1, 'Failover group listeners abstract the current primary. After promotion the listener points at the new primary, so applications just reconnect to the same name.'),
    },
    {
      title: 'Point-in-time recovery',
      hook: 'Someone ran UPDATE without WHERE. With PITR you restore the database to the moment before the mistake — as a new database you then swap in.',
      engine: 'flow',
      tags: ['pitr', 'backup', 'restore'],
      nodes: [
        N('full', 'Full backup', 'backup', 0, 0, 'weekly'),
        N('diff', 'Differential', 'backup', 1, 0, 'every 12 h'),
        N('log', 'Log backups', 'layers', 2, 0, 'every 5–10 min'),
        N('bad', 'INC-2041 · bad UPDATE', 'stop', 3, 0, '14:32 UTC'),
        N('rest', 'Restore to 14:31 UTC', 'db', 2, 1, 'NEW database · any server'),
        N('swap', 'Swap in via rename', 'refresh', 3, 1, 'app points to restored db'),
      ],
      edges: [E('full', 'diff'), E('diff', 'log'), E('log', 'rest'), E('bad', 'rest'), E('rest', 'swap')],
      steps: [
        S('Continuous backup chain', 'CONCEPT', 'The service keeps a backup chain automatically: full backups, differential backups every ~12 hours, and transaction log backups every 5–10 minutes (5 min for SQL Database, configurable for Managed Instance). Retention is 7–35 days (plus long-term retention if configured).', {
          at: 'log', ok: ['full', 'diff', 'log'], kv: [['Full', 'weekly'], ['Differential', 'every ~12 h'], ['Log', 'every 5–10 min'], ['Retention', '7–35 days (default 7)'], ['Restore point', 'any timestamp within retention']],
        }),
        S('Someone deletes data at 14:32 UTC', 'INCIDENT', 'A bad UPDATE or DELETE runs at 14:32. Restoring to 14:31 UTC means replaying the latest full + differential + the log records up to that second. The restore always creates a NEW database.', {
          at: 'bad', pkt: 'bad query committed', pktTone: 'bad', bad: ['bad'], ok: ['full', 'diff', 'log'], callout: { at: 'bad', text: 'data damage at 14:32 UTC', tone: 'bad' }, kv: [['Recovery point', '2026-05-12T14:31:00Z'], ['Restore target', 'new database on any existing server (or new server)'], ['In-place restore', 'not available for Azure SQL Database']],
        }),
        S('Restore, verify, then swap', 'RECOVER', 'Restore to the new database, validate data with the app team, then rename/swap (or repoint the app) and keep the damaged database for forensics. For a Managed Instance, PITR restores databases on the same instance; a geo-restore covers regional loss.', {
          at: 'swap', pkt: 'app → orders-restored', ok: ['log', 'rest', 'swap'], kv: [['Verify', 'row counts, checksums, spot checks'], ['Cutover', 'rename or connection-string/alias change'], ['Geo-restore', 'when the original region is unavailable'], ['Drill it', 'measure actual RTO regularly']],
          code: { title: 'Restore to a point in time', lang: 'Azure CLI', text: `az sql db show -g rg-data -s sql-orders-we -n orders \\\n  --query "earliestRestoreDate"\n\naz sql db restore -g rg-data -s sql-orders-we -n orders \\\n  --dest-name orders-restored \\\n  --time "2026-05-12T14:31:00Z"`, hl: [4, 5] },
        }),
      ],
      q: Q('What does point-in-time restore in Azure SQL Database produce?', ['It overwrites the original database in place', 'A new database restored to the chosen recovery point within the retention period', 'A CSV export of changes', 'A VM snapshot'], 1, 'PITR always restores to a new database; you then verify and redirect the application to it.'),
    },
    {
      title: 'Transparent Data Encryption',
      hook: 'TDE encrypts the database files, backups and logs at rest. Follow the key chain: database key → protector in Key Vault → data on disk.',
      engine: 'flow',
      tags: ['tde', 'encryption', 'key vault'],
      nodes: [
        N('disk', 'Database files + backups + logs', 'disk', 0, 1, 'encrypted at rest'),
        N('dek', 'Database encryption key (DEK)', 'key', 1, 1, 'AES-256 · transparent to the app'),
        N('prot', 'Key protector', 'shield', 2, 1, 'service-managed or CMK in Key Vault'),
        N('kv', 'Key Vault', 'kv', 3, 1, 'customer-managed key'),
        N('app', 'Application', 'app', 1, 2, 'no code changes'),
      ],
      edges: [E('disk', 'dek'), E('dek', 'prot'), E('prot', 'kv'), E('app', 'dek')],
      steps: [
        S('The page is encrypted before it hits disk', 'CONCEPT', 'TDE encrypts data and log pages at rest, and the backups taken from the database. The engine decrypts when a page is read into memory. Applications feel nothing — no code or query changes.', {
          at: 'dek', ok: ['disk', 'dek', 'app'], kv: [['Encrypts', 'data, log, backups, snapshots'], ['Algorithm', 'AES-256'], ['App changes', 'none'], ['Default', 'enabled on new Azure SQL databases']],
        }),
        S('The database key is wrapped by a protector', 'KEY CHAIN', 'The database encryption key (DEK) is protected by a key protector. By default that is a service-managed certificate; for control, use a customer-managed key (CMK) in Key Vault. Losing the protector makes the database unreadable.', {
          at: 'prot', pkt: 'DEK wrapped by protector', ok: ['dek', 'prot', 'kv'], kv: [['Service-managed', 'Microsoft rotates the protector'], ['Customer-managed', 'key in Key Vault / Managed HSM'], ['Identity', 'server managed identity needs wrap/unwrap'], ['Backups', 'keep key + vault with the backups']],
        }),
        S('Rotate and monitor the key', 'OPERATE', 'With CMK, rotating the key in Key Vault or adding a new version keeps the database available. Auto-rotation policies on the server (or manual rewrap) pick up new versions; alerts should fire if the server loses access to the key.', {
          at: 'kv', pkt: 'new key version → rewrap', ok: ['prot', 'kv', 'dek'], kv: [['Rotation', 'automatic (server-level policy) or manual'], ['Alert', 'Key Vault key inaccessible → database goes offline'], ['Soft delete', 'keep vault/key recoverable'], ['BYOK', 'import key into Key Vault/HSM for full custody']],
          code: { title: 'TDE with a customer-managed key', lang: 'Azure CLI', text: `az sql server key create -g rg-data -s sql-orders-we \\\n  -k https://kv-prod.vault.azure.net/keys/cmk-sql\n\naz sql server tde-key set -g rg-data -s sql-orders-we \\\n  --server-key-type AzureKeyVault \\\n  --kid https://kv-prod.vault.azure.net/keys/cmk-sql`, hl: [1, 4] },
        }),
      ],
      q: Q('With TDE using customer-managed keys, what happens if the server permanently loses access to the Key Vault key?', ['Only new writes fail; reads keep working', 'The database goes offline and cannot be read or restored until the key is accessible again', 'TDE silently falls back to a service-managed key', 'Nothing — the data encryption key is cached forever'], 1, 'The DEK is wrapped by the protector. Without access to the key, the database cannot be decrypted, including backups.'),
    },
    {
      title: 'Connection pooling',
      hook: 'Opening a database connection is expensive. Pools reuse a few connections across many requests — unless every app instance opens its own huge pool.',
      engine: 'calc',
      tags: ['connection pooling', 'capacity'],
      controls: [
        RG('insts', 'App instances (pods / servers)', 1, 100, 1, 12),
        RG('pool', 'Max pool size per instance', 5, 200, 5, 100),
        RG('dbmax', 'Database max connections', 100, 2000, 50, 800),
        TG('pooler', 'Put PgBouncer / proxy pooler in front', false),
      ],
      mission: {
        text: 'Serve 20 app instances against a database that allows 800 connections, keeping worst-case demand at or below 70% of the limit — without relying on the pooler.',
        check: (v, out) => !v.pooler && v.insts >= 20 && out.maxConns <= 0.7 * v.dbmax,
      },
      compute(v) {
        const perInst = v.pooler ? Math.min(v.pool, 10) : v.pool; // pooler multiplexes down to few server connections per instance
        const maxConns = v.insts * perInst;
        const limit = v.dbmax;
        const util = maxConns / limit;
        const ok = maxConns <= limit * 0.7;
        return {
          ok,
          stats: [
            { label: 'Server connections per instance', value: perInst, sub: v.pooler ? 'pooler multiplexes clients onto few DB connections' : 'pool holds up to max pool size' },
            { label: 'Worst-case connections', value: maxConns.toLocaleString(), sub: `${v.insts} × ${perInst}` },
            { label: 'Database limit', value: limit.toLocaleString(), sub: `${Math.round(util * 100)}% of max_connections used`, tone: util > 1 ? 'bad' : util > 0.7 ? 'warn' : 'ok' },
            { label: 'Headroom', value: `${Math.max(0, limit - maxConns)}`, unit: 'conns', sub: util > 1 ? 'new connections will be refused' : 'left for admin & background jobs', tone: util > 1 ? 'bad' : ok ? 'ok' : 'warn' },
          ],
          verdict: { ok: ok && util <= 1, title: util > 1 ? 'Connection exhaustion' : ok ? 'Healthy headroom' : 'Tight — reduce pool or add pooler', text: util > 1 ? `Peak demand (${maxConns.toLocaleString()}) exceeds the limit (${limit.toLocaleString()}). Connections queue or fail with “too many connections”. Lower pool size per instance, add a pooler, or raise the database limit (bigger compute tier).` : ok ? 'Every request gets a pooled connection, and even a full scale-out stays under 70% of the database limit.' : 'It works until peak. Keep worst-case demand at or below ~70% so admin tasks and bursts still fit.' },
          vizHtml: bars([['Worst-case app connections', maxConns, Math.max(limit, maxConns), util > 1 ? 'bad' : util > 0.7 ? 'warn' : 'ok', maxConns.toLocaleString()], ['Database max connections', limit, Math.max(limit, maxConns), 'info', limit.toLocaleString()]]),
          inspNote: 'Pooling reuses a small set of open connections. Size the pool per instance so instances × pool ≤ ~70% of the database limit; external poolers (PgBouncer, ProxySQL) multiplex many client connections.',
        };
      },
      explain: 'Establishing a database connection costs a network round trip, TLS, authentication and backend memory. A <b>connection pool</b> keeps connections open and hands them to requests, then returns them. The trap is scale-out: 30 pods × a 100-connection pool = 3,000 potential server connections against a database that allows 800. Fixes: right-size pool per instance, use a pooler (PgBouncer, Azure SQL’s built-in pooling is automatic), raise the database connection limit, or use proxy-based data APIs. Always set pool timeouts and avoid leaked connections in code.',
      q: Q('An app on 20 pods sets max pool size 100; the database allows 800 connections. What happens under peak load?', ['Nothing, pooling prevents exceeding the limit', 'Up to 2,000 connections are attempted, the database refuses new ones and requests fail with connection errors', 'The pool automatically shards across databases', 'The database automatically raises its limit'], 1, 'Pools are per instance. 20 × 100 = 2,000 > 800, so beyond the limit new connection attempts fail or wait until timeout.'),
    },
    {
      title: 'Database performance troubleshooting',
      hook: 'The database is slow — but why? Three incidents: CPU pinned by a query, a blocking chain, and log growth. Pick the right first move.',
      engine: 'quiz',
      tags: ['troubleshooting', 'performance', 'blocking'],
      scenarios: [
        SC('CPU at 100% since the morning deploy',
          'Azure SQL Database CPU is pinned at 100% since a new release. Query Store shows the top consumer is a query that did not exist yesterday, with a “missing index” warning and 3 million rows scanned per execution. What is the best first step?',
          ['Scale up to more vCores', 'Fix the query/index (add the missing index or rewrite the predicate), then verify with Query Store / actual plan', 'Restart the database', 'Disable TDE'], 1, 'Scaling buys headroom but the bad plan will consume it too. Query Store identifies the regression; create the missing index (check impact and duplicates) or rewrite the query, then confirm read counts drop.',
          { facts: [['CPU', '100% since deploy'], ['Top query', 'new, scans 3 M rows'], ['Warning', 'missing index']], tab: 'CPU pinned by one query' }),
        SC('App timeouts during month-end reports',
          'Writes to a table time out during month-end reporting. sys.dm_exec_requests shows many sessions with wait type LCK_M_X and a blocking_session_id pointing to one long-running SELECT. What is happening?',
          ['Network latency', 'A blocking chain: the long-running report holds locks that block writers', 'TDE encryption overhead', 'Too many indexes'], 1, 'Find the head blocker (blocking_session_id chain), then address it: use snapshot isolation / read committed snapshot or offload reports to a read replica, keep transactions short, and add an index so the report does not scan for minutes.',
          { facts: [['Symptom', 'writes time out at month-end'], ['Waits', 'LCK_M_X'], ['Blocker', 'one long SELECT']], tab: 'LCK_M_X blocking chain' }),
        SC('Transaction log fills the disk',
          'A database on Managed Instance runs out of log space after a bulk delete of 40 million rows in one transaction. What caused the log growth?',
          ['A single large transaction wrote log records for every deleted row and could not truncate the log until it committed or rolled back', 'Select queries fill the transaction log', 'Backups were disabled', 'The database uses too many indexes'], 0, 'Every modification is logged. A giant single transaction keeps the log active and cannot be truncated until commit/rollback. Batch deletes in chunks (with commits), ensure log backups run in FULL recovery, and watch log reuse waits.',
          { facts: [['Operation', 'delete 40 M rows, one txn'], ['Symptom', 'log disk full'], ['Instance', 'SQL Managed Instance']], tab: 'Log growth after bulk delete' }),
      ],
    },
  ],
};
