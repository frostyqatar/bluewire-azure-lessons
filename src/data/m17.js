import { N, E, Z, S, Q, SC, F, RG, TG, blocks, note, bars } from './dsl.js';

const KQL = {
  slow: {
    label: 'Slow requests by operation', q: 'requests | where timestamp > ago(1h) | summarize p95=percentile(duration, 95), count=count() by name | order by p95 desc | take 5',
    head: ['name', 'p95 (ms)', 'count'], rows: [['POST /api/orders', 4820, 212], ['GET /api/orders/{id}', 2310, 1880], ['POST /api/checkout', 1980, 96], ['GET /api/products', 420, 9120], ['GET /health', 12, 3600]],
    note: 'Every pipe transforms the table: <b>where</b> filters rows, <b>summarize</b> groups and aggregates, <b>order by</b> sorts, <b>take</b> limits. Read a query top-to-bottom as a pipeline.',
  },
  errors: {
    label: 'Failed requests in the last hour', q: 'requests | where timestamp > ago(1h) and success == false | summarize failures=count() by resultCode, name | order by failures desc',
    head: ['resultCode', 'name', 'failures'], rows: [['500', 'POST /api/checkout', 312], ['503', 'POST /api/checkout', 88], ['401', 'POST /api/orders', 41], ['404', 'GET /api/legacy', 12]],
    note: 'Group failures by <b>resultCode</b> and <b>name</b> to separate a dependency outage (500/503) from client mistakes (401/404).',
  },
  deps: {
    label: 'Slow dependencies', q: 'dependencies | where timestamp > ago(1h) | summarize p95=percentile(duration, 95), failures=countif(success == false) by target, type | order by p95 desc',
    head: ['target', 'type', 'p95 (ms)', 'failures'], rows: [['sql-orders.database.windows.net', 'SQL', 3100, 4], ['api.payments.example', 'HTTP', 120, 0], ['kv-orders-prod.vault.azure.net', 'HTTP', 38, 1]],
    note: 'Dependencies show what your code calls: SQL, HTTP, Service Bus, Key Vault. Comparing dependency p95 with request p95 points at the culprit.',
  },
  heartbeat: {
    label: 'Agent heartbeat gap', q: 'Heartbeat | where TimeGenerated > ago(2h) | summarize LastSeen=max(TimeGenerated) by Computer, _ResourceId | extend MissingForMin = datetime_diff("minute", now(), LastSeen) | where MissingForMin > 10',
    head: ['Computer', 'MissingForMin'], rows: [['vm-batch-03', 47], ['vm-legacy-01', 132]],
    note: 'Workspace-based tables (Log Analytics) use names like <b>Heartbeat</b>, <b>Perf</b>, <b>Syslog</b>, <b>AzureDiagnostics</b>. Alerting on missing heartbeats catches dead agents silently.',
  },
};

export const m17 = {
  id: 'monitoring',
  title: 'Azure Monitoring & Observability',
  tone: 'teal',
  blurb: 'Azure Monitor, Log Analytics, KQL, Application Insights, distributed tracing, OpenTelemetry, data collection rules, Azure Monitor Agent, diagnostic settings, Prometheus and Grafana, custom metrics, alerts and root cause analysis.',
  topics: [
    {
      title: 'Azure Monitor',
      hook: 'One observability platform: metrics, logs, traces and alerts. Follow a request from the resource into Azure Monitor and out to an alert.',
      engine: 'flow',
      tags: ['azure monitor', 'signals'],
      nodes: [
        N('res', 'Azure resources + apps', 'app', 0, 0, 'VMs · App Service · AKS · SQL'),
        N('diag', 'Diagnostic settings / agents', 'refresh', 1, 0, 'ship logs + metrics'),
        N('metrics', 'Metrics store', 'db', 2, 0, 'numeric time series · 93 days'),
        N('logs', 'Log Analytics workspace', 'log', 2, 1, 'KQL · structured logs'),
        N('alert', 'Alert rules', 'bolt', 3, 0, 'evaluate metrics or log queries'),
        N('action', 'Action group → notify / automate', 'monitor', 3, 1, 'email · SMS · webhook · Logic App'),
      ],
      edges: [E('res', 'diag'), E('diag', 'metrics'), E('diag', 'logs'), E('metrics', 'alert'), E('logs', 'alert'), E('alert', 'action')],
      steps: [
        S('Resources emit telemetry', 'SIGNALS', 'Every Azure resource produces platform metrics (CPU, requests, latency) and activity logs; applications emit requests, exceptions and traces; VMs add guest logs via agents. Diagnostic settings and data collection rules route them to Azure Monitor stores.', {
          at: 'diag', ok: ['res', 'diag'], kv: [['Metrics', 'numeric time series every 1 min (platform)'], ['Logs', 'structured records via Log Analytics'], ['Activity log', 'control-plane changes per subscription'], ['Traces', 'distributed request flows (Application Insights)']],
        }),
        S('Two stores, two query styles', 'STORE', 'Metrics are cheap numeric series queried by metric name and dimension (fast, near real time, kept 93 days). Logs live in a Log Analytics workspace and are queried with KQL over days or years. Use metrics for dashboards and fast alerts; logs for investigation.', {
          at: 'logs', pkt: 'AppRequests · 5xx spike', ok: ['diag', 'metrics', 'logs'], kv: [['Metrics explorer', 'pick resource → metric → split by dimension'], ['Logs', 'KQL tables, joins, summarize'], ['Correlation', 'Application Insights links traces across both'], ['Cost', 'ingestion + retention drive Log Analytics cost']],
        }),
        S('Alerts turn signals into action', 'ALERT', 'An alert rule evaluates a metric threshold or a log query on a schedule. When it fires, it runs an action group: email, SMS, voice, webhook, Logic App, Automation runbook, ITSM connector. Alerts have severity, auto-resolve and state.', {
          at: 'action', pkt: 'Sev 2: checkout 5xx > 1% for 5 min', ok: ['alert', 'action', 'metrics', 'logs'], kv: [['Metric alert', 'threshold + window + frequency'], ['Log alert', 'KQL returns rows → fire'], ['Action group', 'notifications + automation'], ['Good alert', 'actionable, with a runbook link and owner']],
          code: { title: 'Metric alert (Azure CLI)', lang: 'Azure CLI', text: `az monitor metrics alert create -g rg-app -n alert-high-cpu \\\n  --scopes $APP_ID --condition "avg CpuPercentage > 80" \\\n  --window-size 5m --evaluation-frequency 1m \\\n  --severity 2 --action $ACTION_GROUP_ID \\\n  --description "App Service CPU above 80% for 5 minutes"` },
        }),
      ],
      q: Q('Which Azure Monitor store is best for a near-real-time dashboard of CPU percentage over the last hour?', ['Log Analytics workspace with KQL', 'The metrics store (platform metrics, 1-minute granularity)', 'Azure Storage tables', 'Application Insights traces'], 1, 'Metrics are numeric time series designed for fast dashboards and 1-minute metric alerts. Logs are richer but heavier to query.'),
    },
    {
      title: 'Log Analytics Workspace',
      hook: 'The central log database: agents, diagnostic settings and Application Insights all write to tables you query with KQL, under one retention and RBAC boundary.',
      engine: 'flow',
      tags: ['log analytics', 'workspace'],
      nodes: [
        N('src1', 'VMs · Azure Monitor Agent', 'server', 0, 0, 'Heartbeat · Perf · Syslog'),
        N('src2', 'Diagnostic settings', 'refresh', 0, 1, 'AzureDiagnostics · resource logs'),
        N('src3', 'Application Insights', 'app', 0, 2, 'AppRequests · AppTraces · AppExceptions'),
        N('ws', 'Log Analytics workspace', 'log', 1, 1, 'tables · retention · DCR'),
        N('use', 'KQL · workbooks · alerts', 'eye', 2, 0, 'query, visualize, alert'),
        N('sent', 'Microsoft Sentinel', 'shield', 2, 1, 'SIEM analytics · incidents'),
      ],
      edges: [E('src1', 'ws'), E('src2', 'ws'), E('src3', 'ws'), E('ws', 'use'), E('ws', 'sent')],
      steps: [
        S('Everything lands in one workspace', 'INGEST', 'A workspace is a logical container with a retention setting (default 30 days, interactive retention up to 730 days; archive tier for longer). All sources send to tables: agent data, resource diagnostics, application telemetry.', {
          at: 'ws', ok: ['src1', 'src2', 'src3', 'ws'], kv: [['Retention', '30 days default · 730 days max interactive'], ['Tables', 'Heartbeat, Perf, AzureDiagnostics, AppRequests…'], ['Cost', 'pay per GB ingested + retention beyond included'], ['DCR', 'rules decide what is collected and where it goes']],
        }),
        S('Design: few workspaces, shared or dedicated', 'DESIGN', 'Use a shared workspace for most workloads (or one per region/landing zone) and dedicated workspaces where data sovereignty, different retention or RBAC isolation requires it. Resource-centric access mode lets teams see only logs of resources they can access.', {
          at: 'use', pkt: 'KQL: AppRequests | where TimeGenerated > ago(1h)', ok: ['ws', 'use'], kv: [['Access mode', 'workspace-context (RBAC on workspace) vs resource-context'], ['RBAC', 'Log Analytics Reader / Contributor'], ['Private', 'private link scoped to the workspace'], ['Queries', 'saved queries, workbooks, alerts, Sentinel on top']],
        }),
        S('Cost control without losing signal', 'COST', 'Ingestion is the main driver: filter noisy logs at the DCR (transform KQL, sampling, drop debug categories), use Basic Logs or Auxiliary Logs tiers for verbose/rarely queried data, and set table-level retention and daily caps.', {
          at: 'ws', pkt: 'DCR transform: drop verbose debug', ok: ['ws', 'use', 'sent'], kv: [['Reduce ingestion', 'DCR transforms, category selection, sampling'], ['Basic / Auxiliary logs', 'cheap ingest, limited query, 30-day retention'], ['Commitment tiers', 'discount at predictable volume'], ['Daily cap', 'protect budget from runaway logs']],
        }),
      ],
      q: Q('Which role lets an engineer query logs in a workspace with KQL but not change its settings or delete data?', ['Owner', 'Log Analytics Reader', 'Contributor', 'Log Analytics Contributor'], 1, 'Log Analytics Reader grants read/query access. Contributor can change settings and manage data collection; Owner also manages access.'),
    },
    {
      title: 'Kusto Query Language (KQL)',
      hook: 'KQL reads like a pipeline: start from a table, filter, shape, aggregate, sort. Pick a query and read its output — then try changing the filters.',
      engine: 'calc',
      tags: ['kql', 'queries', 'log analytics'],
      controls: [F('q', 'Saved query', Object.entries(KQL).map(([k, v]) => [k, v.label]), 'slow')],
      compute(v) {
        const k = KQL[v.q] || KQL.slow;
        const table = `<div class="kql"><div class="kql-q">${k.q.split('|').map((p, i) => `<span class="pipe${i === 0 ? ' src' : ''}">${i === 0 ? '' : '<i>|</i>'}${p.trim()}</span>`).join('')}</div>
          <div class="kql-tbl"><div class="kql-tr kql-th">${k.head.map((h) => `<span>${h}</span>`).join('')}</div>
          ${k.rows.map((r) => `<div class="kql-tr">${r.map((c, i) => `<span${i === 1 && typeof c === 'number' && c > 1000 ? ' class="hot"' : ''}>${c}</span>`).join('')}</div>`).join('')}</div>
          <div class="fnote">${k.note}</div></div>`;
        return {
          stats: [
            { label: 'Source table', value: k.q.split('|')[0].trim(), sub: 'first token before the first pipe' },
            { label: 'Result rows', value: k.rows.length, sub: 'shown after summarize + order + take' },
            { label: 'Operators used', value: [...new Set(k.q.match(/\b(where|summarize|order by|take|extend|countif|percentile|datetime_diff)\b/g) || [])].length, sub: 'each pipe transforms the table' },
          ],
          vizHtml: table,
          inspNote: 'KQL tips: filter on time first (TimeGenerated > ago(1h)) to prune data, use summarize by dimensions to reduce rows, and never select * on huge tables.',
        };
      },
      explain: 'KQL (Kusto Query Language) is the query language of Log Analytics, Application Insights, Resource Graph and Defender. A query is a sequence of tabular operators separated by <code>|</code>. Common ones: <code>where</code> (filter), <code>project</code> (choose or compute columns), <code>extend</code> (add computed columns), <code>summarize</code> (group + aggregate), <code>join</code>, <code>order by</code>, <code>take</code>, <code>render</code> (chart). Start with a time filter to keep queries fast and cheap.',
      code: { title: 'Starter KQL patterns', lang: 'KQL', text: `// Errors in the last hour, grouped\nAppExceptions\n| where TimeGenerated > ago(1h)\n| summarize count() by ProblemId, outerMessage\n| top 10 by count_\n\n// Slowest operations (p95 latency)\nAppRequests\n| where TimeGenerated > ago(1h)\n| summarize p95 = percentile(DurationMs, 95) by Name\n| order by p95 desc` },
      q: Q('Why should a KQL query on a large table usually start with a time filter like TimeGenerated > ago(1h)?', ['KQL syntax requires it', 'It prunes partitions/data scanned, making the query faster and cheaper, and focuses results on the incident window', 'It sorts the results', 'It converts the table to metrics'], 1, 'Time filters let the engine skip most data, which speeds up queries and reduces scanned volume.'),
    },
    {
      title: 'Application Insights',
      hook: 'Application performance monitoring for your code: requests, dependencies, exceptions, page views and live metrics — wired up with an agent or SDK.',
      engine: 'flow',
      tags: ['application insights', 'apm'],
      nodes: [
        N('app', 'Your app (App Service / AKS)', 'app', 0, 0, 'auto-instrumentation or SDK'),
        N('ingest', 'Ingestion endpoint', 'link', 1, 0, '+ Application Insights connection string'),
        N('ai', 'Application Insights resource', 'monitor', 2, 0, 'workspace-based'),
        N('tables', 'Tables: requests · dependencies · exceptions', 'log', 2, 1, 'queried with KQL in the workspace'),
        N('views', 'App map · Live metrics · failures', 'eye', 3, 0, 'portal experiences'),
      ],
      edges: [E('app', 'ingest'), E('ingest', 'ai'), E('ai', 'tables'), E('ai', 'views')],
      steps: [
        S('Turn on instrumentation', 'INSTRUMENT', 'Enable Application Insights on App Service (auto-instrumentation, no code change), or add the SDK / OpenTelemetry distro for full control. The connection string (not an instrumentation key) tells the app where to send telemetry; keep it in config, not secrets.', {
          at: 'app', ok: ['app', 'ingest'], kv: [['Auto-instrumentation', 'App Service, Functions, AKS (auto-instrumentation CRD)'], ['Code', 'Application Insights SDK or Azure Monitor OpenTelemetry distro'], ['Config', 'APPLICATIONINSIGHTS_CONNECTION_STRING'], ['Sampling', 'adaptive sampling keeps volume/cost sane']],
        }),
        S('Telemetry lands in workspace tables', 'INGEST', 'In workspace-based Application Insights, data is stored in Log Analytics tables: AppRequests, AppDependencies, AppExceptions, AppTraces, AppMetrics. You query them with KQL alongside infrastructure logs and can alert on either.', {
          at: 'ai', pkt: 'request · GET /api/orders 200 42 ms', ok: ['app', 'ingest', 'ai', 'tables'], kv: [['Requests', 'name, duration, resultCode, success, operation_Id'], ['Dependencies', 'SQL/HTTP/queue calls with target and duration'], ['Exceptions', 'type, message, stack, problemId'], ['Traces', 'structured logs tied to operations']],
        }),
        S('Explore: App map, failures, live metrics', 'EXPLORE', 'The portal views are shortcuts over the data: Live Metrics streams requests and dependencies in real time; Failures groups exceptions and dependency failures; Performance shows slow operations and suggested fixes; App map draws the service topology.', {
          at: 'views', pkt: 'Live metrics: 120 req/s · p95 38 ms', ok: ['ai', 'tables', 'views'], kv: [['Live Metrics', '1-second stream while open'], ['Failures', 'top exceptions, dependency failures, drill into samples'], ['Transaction search', 'find a specific request and its whole trace'], ['Workbooks', 'custom dashboards on KQL']],
          code: { title: 'KQL: slowest operations', lang: 'KQL', text: `AppRequests\n| where TimeGenerated > ago(1h)\n| summarize requests = count(), p95 = percentile(DurationMs, 95),\n            failed = countif(Success == false) by Name\n| order by p95 desc` },
        }),
      ],
      q: Q('What does the Application Insights connection string do?', ['It encrypts telemetry end-to-end', 'It tells the SDK/agent where to send telemetry and which resource it belongs to; it is configuration, not an authentication secret', 'It is the API key for querying logs', 'It replaces the need for instrumentation'], 1, 'The connection string carries the ingestion endpoint and resource identifiers. It is not a secret, though it should still not be hard-coded.'),
    },
    {
      title: 'Distributed tracing',
      hook: 'One user click becomes many spans: frontend → API → SQL → queue. Follow the operation_Id across services and see the whole transaction on one timeline.',
      engine: 'flow',
      tags: ['tracing', 'correlation', 'spans'],
      nodes: [
        N('user', 'Browser / mobile', 'user', 0, 0, 'traceparent header · W3C Trace Context'),
        N('fe', 'Frontend · App Service', 'app', 1, 0, 'span: page load 1.2 s'),
        N('api', 'Orders API · AKS', 'app', 2, 0, 'span: POST /api/orders 840 ms'),
        N('sql', 'Azure SQL', 'db', 2, 1, 'span: INSERT orders 610 ms'),
        N('sb', 'Service Bus', 'sb', 3, 0, 'span: publish OrderPlaced 15 ms'),
      ],
      edges: [E('user', 'fe'), E('fe', 'api'), E('api', 'sql'), E('api', 'sb')],
      steps: [
        S('The trace context travels with the request', 'CONTEXT', 'The first service creates a trace ID (W3C traceparent: version-traceid-parentid-flags). Every outgoing call carries it — HTTP headers, Service Bus message properties, database calls are tracked as child spans. All spans share one operation_Id.', {
          at: 'user', pkt: 'traceparent: 00-4bf92f…-00f067…-01', ok: ['user', 'fe'], kv: [['Trace ID / operation_Id', '4bf92f3577b34da6…'], ['Propagation', 'W3C traceparent (HTTP), message properties (Service Bus)'], ['Auto', 'SDKs and OpenTelemetry handle propagation'], ['Gap', 'manual spans needed across non-instrumented hops']],
        }),
        S('Each service records its spans', 'SPANS', 'Frontend span covers the HTTP call (1.2 s). The Orders API span (840 ms) contains child spans for its dependencies: SQL INSERT (610 ms) and Service Bus publish (15 ms). Spans nest with parent IDs to form a tree.', {
          at: 'api', pkt: 'POST /api/orders · 840 ms', ok: ['fe', 'api'], kv: [['Span fields', 'span id, parent id, start, duration, status'], ['Operation', 'one trace = one end-to-end transaction'], ['Attributes', 'http.route, db.statement, messaging.destination, custom tags'], ['Sampling', 'keep full traces or sample consistently by trace ID']],
        }),
        S('The slow span is obvious', 'RESULT', 'In the transaction timeline, the SQL INSERT eats 73% of the request. Without tracing you would guess at the API or frontend. Tracing turns “the checkout is slow” into “this query on this span is slow”.', {
          at: 'sql', pkt: 'INSERT orders · 610 ms (73%)', ok: ['user', 'fe', 'api', 'sql', 'sb'], warn: ['sql'], callout: { at: 'sql', text: 'bottleneck: 73% of request time', tone: 'warn' }, kv: [['Tool', 'App Insights transaction search → end-to-end transaction'], ['Query', 'union AppRequests, AppDependencies | where operation_Id == "…"'], ['Fix', 'index, query rewrite, batching or async offload'], ['Benchmark', 'target p95 per span, not only per request']],
        }),
      ],
      q: Q('What correlates spans from different services into one distributed trace?', ['The timestamp rounded to the second', 'A shared trace ID (operation_Id) propagated through W3C trace context / message headers, with parent-span IDs forming the tree', 'The user’s IP address', 'The same log level'], 1, 'Trace context propagation carries trace and parent IDs across process and network boundaries, letting backends stitch spans into one transaction.'),
    },
    {
      title: 'OpenTelemetry',
      hook: 'Instrument once, export anywhere. OTel SDKs emit traces, metrics and logs via OTLP; the Azure Monitor exporter (or collector) ships them to Application Insights.',
      engine: 'flow',
      tags: ['opentelemetry', 'otlp', 'vendor neutral'],
      nodes: [
        N('app', 'App with OTel SDK', 'app', 0, 0, 'traces · metrics · logs'),
        N('collector', 'OTel Collector (optional)', 'refresh', 1, 0, 'receive · process · batch · export'),
        N('exp', 'Azure Monitor exporter', 'link', 2, 0, 'OTLP → Application Insights'),
        N('ai', 'Application Insights / Log Analytics', 'monitor', 3, 0, 'AppRequests · AppDependencies · AppMetrics'),
        N('other', 'Any other backend', 'db', 2, 1, 'Jaeger · Prometheus · Grafana · Datadog'),
      ],
      edges: [E('app', 'collector'), E('collector', 'exp'), E('exp', 'ai'), E('collector', 'other')],
      steps: [
        S('Instrument with open standards', 'INSTRUMENT', 'Use OpenTelemetry SDKs and auto-instrumentation agents to create spans, metrics and logs. Resource attributes (service.name, service.version, deployment.environment) identify the service. No vendor SDK calls in your code.', {
          at: 'app', ok: ['app'], kv: [['Signals', 'traces, metrics, logs'], ['Resource attributes', 'service.name, service.version, k8s.*, cloud.*'], ['Auto-instrumentation', 'Java agent, .NET distro, Python agent, eBPF for AKS'], ['Propagation', 'W3C trace context built in']],
          code: { title: '.NET with Azure Monitor OpenTelemetry distro', lang: 'C#', text: `builder.Services.AddOpenTelemetry()\n    .UseAzureMonitor(o =>\n    {\n        o.ConnectionString = cfg["APPLICATIONINSIGHTS_CONNECTION_STRING"];\n    })\n    .WithTracing(t => t.AddSource("Orders.Api"));\n\n// custom span\nusing var activity = source.StartActivity("ReserveStock");\nactivity?.SetTag("order.id", orderId);` },
        }),
        S('Collector (optional) centralises the pipeline', 'PROCESS', 'Apps send OTLP to a collector (sidecar, DaemonSet or gateway) which can batch, redact PII, sample, add resource attributes and fan out to several exporters. Or the app exports directly to Azure Monitor.', {
          at: 'collector', pkt: 'OTLP gRPC :4317 · batches of spans', ok: ['app', 'collector'], kv: [['Receivers', 'otlp (gRPC 4317, HTTP 4318)'], ['Processors', 'batch, memory_limiter, attributes/redaction, tail_sampling'], ['Exporters', 'azuremonitor, otlphttp, prometheus'], ['Why', 'central config, multi-destination, retry/buffering']],
        }),
        S('Azure Monitor exporter maps OTel to App Insights', 'EXPORT', 'The Azure Monitor exporter translates OTel spans to Application Insights tables: requests, dependencies, exceptions, traces, metrics. You keep vendor-neutral instrumentation and still get App map, transaction search and workbooks.', {
          at: 'ai', pkt: 'spans → AppRequests / AppDependencies', ok: ['collector', 'exp', 'ai'], kv: [['Traces →', 'AppRequests · AppDependencies · AppExceptions'], ['Metrics →', 'AppMetrics (or Prometheus if using managed Prometheus)'], ['Logs →', 'AppTraces'], ['Portability', 'same instrumentation can export to any OTLP backend']],
        }),
        S('Standardise on resource attributes', 'RESULT', 'Consistent service.name, deployment.environment and service.version attributes make every query, dashboard and alert comparable across services. Configure sampling and retention to manage cost, and keep semantic conventions for attribute names.', {
          at: 'other', pkt: 'service.name=orders-api env=prod', ok: ['app', 'collector', 'other'], kv: [['Semantic conventions', 'standard attribute names (http.*, db.*, messaging.*)'], ['Sampling', 'head or tail sampling at the collector'], ['Cost', 'tail sampling keeps errors, drops noisy successes'], ['Rule', 'no vendor-specific SDK in app code']],
        }),
      ],
      q: Q('What is the main benefit of instrumenting with OpenTelemetry instead of a vendor-specific SDK?', ['It is always free', 'Vendor-neutral instrumentation can be exported to Azure Monitor or other backends without rewriting the app; the collector centralises processing', 'It removes the need for correlation', 'It disables sampling'], 1, 'OTel decouples instrumentation from the backend: swap or add exporters and processors in configuration, not in application code.'),
    },
    {
      title: 'Data Collection Rules (DCR)',
      hook: 'A DCR is the instruction sheet for Azure Monitor Agent: what to collect, how to transform it, and which workspace it goes to.',
      engine: 'flow',
      tags: ['dcr', 'ama', 'collection'],
      nodes: [
        N('vm', 'VM(s)', 'vm', 0, 0, 'associated with a DCR'),
        N('ama', 'Azure Monitor Agent', 'agent', 1, 0, 'executes the DCR'),
        N('dcr', 'Data Collection Rule', 'policy', 2, 0, 'data sources · transformKql · destinations'),
        N('ws', 'Log Analytics workspace', 'log', 3, 0, 'destination table'),
        N('law2', 'Other workspace', 'log', 3, 1, 'multi-homing allowed'),
      ],
      edges: [E('vm', 'ama'), E('ama', 'dcr'), E('dcr', 'ws'), E('dcr', 'law2')],
      steps: [
        S('The DCR defines collection', 'DEFINE', 'A Data Collection Rule specifies <b>data sources</b> (Windows Event Logs, Syslog, performance counters, custom JSON, text logs), a <b>destination</b> (Log Analytics workspace table), and an optional <b>transformKql</b> that filters or reshapes each record before ingestion.', {
          at: 'dcr', ok: ['ama', 'dcr'], kv: [['Data sources', 'performance counters, Windows events, Syslog, custom table'], ['Destination', 'workspace + table (Syslog, Perf, custom _CL table)'], ['Transform', 'transformKql filters/renames before storage — saves cost'], ['Association', 'DCR ↔ VM/VMSS/Arc via data collection rule associations']],
          code: { title: 'Filter noisy syslog in a DCR transform', lang: 'KQL', text: `// transformKql applied at ingestion\nsource\n| where SyslogSeverity <= 4          // keep warnings and above\n| where Facility != "cron"\n| project TimeGenerated, Computer, Facility, SeverityLevel, SyslogMessage` },
        }),
        S('Associations attach rules to machines', 'ASSOCIATE', 'The DCR is associated with VMs, scale sets or Arc-enabled servers (portal, policy, CLI). One VM can have multiple DCRs (multi-homing) sending different data to different workspaces — for example security logs to a SOC workspace and performance to the platform workspace.', {
          at: 'vm', pkt: 'association: vm-web-01 → dcr-vm-perf', ok: ['vm', 'ama', 'dcr'], kv: [['Association', 'az monitor data-collection rule association create'], ['Multi-homing', 'several DCRs per VM, different destinations'], ['Scale', 'associate at scale with Azure Policy (DINE)'], ['No DCR applied', 'agent collects nothing for that source']],
        }),
        S('Transforms and destinations', 'RESULT', 'The agent collects, applies the transform locally, and ships to every destination listed in the DCR. DCR-based custom tables (ending _CL) and transformations are how teams keep ingestion costs predictable without losing the events they need.', {
          at: 'ws', pkt: 'filtered records → Perf / Syslog', ok: ['ama', 'dcr', 'ws', 'law2'], kv: [['Custom tables', 'name ends with _CL; columns + types defined in DCR'], ['Cost control', 'drop verbose rows with transformKql; keep errors'], ['Troubleshoot', 'DCR diagnostics + agent health in the portal']],
        }),
      ],
      q: Q('Where can you filter out noisy log records before they are ingested (and billed)?', ['In the Log Analytics workspace after ingestion', 'In the DCR transformKql, applied at ingestion time', 'In the alert rule', 'Only in the application code'], 1, 'transformKql in the DCR runs before data is stored, so filtered-out rows are never ingested or billed.'),
    },
    {
      title: 'Azure Monitor Agent',
      hook: 'One agent per machine for guest telemetry: the Azure Monitor Agent runs on VMs, scale sets and Arc servers and does exactly what its DCRs say.',
      engine: 'flow',
      tags: ['ama', 'agent', 'extension'],
      nodes: [
        N('vm', 'VM · VMSS · Arc server', 'vm', 0, 0, 'Windows or Linux'),
        N('ext', 'Azure Monitor Agent extension', 'agent', 1, 0, 'installed as VM extension'),
        N('dcr', 'DCR association', 'policy', 2, 0, 'what to collect'),
        N('pipe', 'Ingestion pipeline', 'refresh', 3, 0, 'transform + route'),
        N('ws', 'Log Analytics workspace', 'log', 3, 1, 'Perf · Syslog · Event · Heartbeat'),
      ],
      edges: [E('vm', 'ext'), E('ext', 'dcr'), E('dcr', 'pipe'), E('pipe', 'ws')],
      steps: [
        S('AMA replaces the old agents', 'CONCEPT', 'Azure Monitor Agent (AMA) is the single agent for guest logs and metrics, replacing the Log Analytics agent (MMA) and Diagnostic Extension. It is installed as a VM extension (or auto-installed by Azure Policy) and managed centrally.', {
          at: 'ext', ok: ['vm', 'ext'], kv: [['Runs on', 'Azure VMs, VMSS, Arc-enabled servers'], ['Install', 'VM extension · Azure Policy initiative'], ['Old agents', 'MMA retired — migrate DCR equivalents'], ['Identity', 'managed identity created per agent for ingestion']],
        }),
        S('DCRs decide what AMA does', 'COLLECT', 'Without a DCR association the agent has nothing to collect. DCRs define performance counters, Windows events, Syslog facilities, text/custom logs, plus the destination and transform. Changes to the DCR take effect without reinstalling agents.', {
          at: 'dcr', pkt: 'DCR: perf counters CPU/Mem/Disk every 60s', ok: ['ext', 'dcr', 'pipe'], kv: [['Collection frequency', 'e.g. 60 s counters'], ['Windows events', 'error/warning or XPath queries'], ['Syslog', 'facility + severity levels'], ['Custom logs', 'files matched by path pattern']],
        }),
        S('Verify the agent is healthy', 'VERIFY', 'Heartbeat table shows the last seen time per computer; missing heartbeats mean agent stopped, extension failed, identity lost permissions, or no DCR. Extension provisioning state in the portal tells you whether installation succeeded.', {
          at: 'ws', pkt: 'Heartbeat ✓ every 60 s', ok: ['dcr', 'pipe', 'ws'], kv: [['Check', 'Heartbeat | summarize max(TimeGenerated) by Computer'], ['Failures', 'extension provisioning errors, missing DCR association, network/private link'], ['Perf', 'Perf table shows collection working'], ['Cleanup', 'remove old MMA extension and agents']],
        }),
      ],
      q: Q('A newly migrated VM has AMA installed and is healthy, but no guest logs appear in the workspace. What is the most likely missing step?', ['A restart of the workspace', 'A DCR that defines the data sources and destination, associated with the VM', 'Installing the old MMA agent', 'Adding a public IP to the VM'], 1, 'AMA is driven entirely by DCR associations. Without an associated DCR it has no data sources to collect and nowhere to send them.'),
    },
    {
      title: 'Diagnostic Settings',
      hook: 'Turn on resource logs and route them somewhere useful: a workspace for KQL, a storage account for archive, or Event Hubs for your SIEM.',
      engine: 'flow',
      tags: ['diagnostic settings', 'resource logs'],
      nodes: [
        N('res', 'Azure resource', 'vnet', 0, 0, 'Key Vault · NSG · App GW · SQL'),
        N('ds', 'Diagnostic setting', 'refresh', 1, 0, 'select log categories + metrics'),
        N('la', 'Log Analytics', 'log', 2, 0, 'query + alerts'),
        N('sa', 'Storage account', 'storage', 2, 1, 'archive · immutable retention'),
        N('eh', 'Event Hubs', 'eh', 2, 2, 'SIEM / third-party streaming'),
      ],
      edges: [E('res', 'ds'), E('ds', 'la'), E('ds', 'sa'), E('ds', 'eh')],
      steps: [
        S('Pick categories and destinations', 'CONFIGURE', 'Each resource has a diagnostic setting: choose the log categories you need (for example NSG flow logs, Key Vault AuditEvent, App Gateway AccessLog) and metrics, plus up to three destinations — Log Analytics, Storage, Event Hubs. One resource can have several settings.', {
          at: 'ds', ok: ['res', 'ds'], kv: [['Categories', 'audit, access, firewall, flow, allLogs (varies per resource)'], ['Destinations', 'Log Analytics (query), Storage (archive), Event Hubs (stream/SIEM)'], ['Metrics', 'optionally send platform metrics to a destination'], ['Scope', 'one setting per resource (or subscription)']],
          code: { title: 'Send Key Vault audit logs to a workspace', lang: 'Azure CLI', text: `az monitor diagnostic-settings create \\\n  --name kv-audit-to-law \\\n  --resource $KEYVAULT_ID \\\n  --workspace $WORKSPACE_ID \\\n  --logs '[{"category":"AuditEvent","enabled":true}]' \\\n  --metrics '[{"category":"AllMetrics","enabled":true}]'` },
        }),
        S('Resource logs stream to the destinations', 'ROUTE', 'Records arrive continuously: Key Vault logs every secret access as AuditEvent, NSG logs flows, Application Gateway logs each request. The workspace gives you KQL and alerts; storage keeps cheap WORM archives; Event Hubs feeds Splunk/Sentinel/external SIEM.', {
          at: 'la', pkt: 'AuditEvent · GetSecret · identity app-orders', ok: ['ds', 'la', 'sa', 'eh'], kv: [['Latency', 'near real time (seconds–minutes)'], ['Archive', 'Storage + immutability policy for compliance'], ['SIEM', 'Event Hubs → Sentinel or 3rd-party connector'], ['Cost', 'Log Analytics ingestion is the main cost — select categories deliberately']],
        }),
        S('Resource-context vs workspace queries', 'QUERY', 'Workspace-based diagnostic logs for most resources land in resource-specific tables (e.g. AzureDiagnostics for some, or KVEvent tables). Use the resource’s Logs blade for pre-filtered resource-context queries, or query by ResourceId in the workspace.', {
          at: 'sa', pkt: 'archive 7 years · WORM', ok: ['ds', 'la', 'sa'], kv: [['Query', 'Table | where ResourceId == "…"'], ['Naming', 'newer resources use resource-specific tables; older use AzureDiagnostics'], ['Compliance', 'storage lifecycle to cool/archive tiers'], ['Audit', 'verify with a test action that the expected category logs it']],
        }),
      ],
      q: Q('Which destination should you add to diagnostic settings when you need low-cost archival logs held immutably for seven years?', ['Log Analytics workspace', 'Azure Storage account with an immutability policy', 'Event Hubs namespace', 'Application Insights'], 1, 'Storage is the cheapest long-term archive and supports immutability (WORM) for compliance. Log Analytics is for querying/alerting; Event Hubs for streaming to a SIEM.'),
    },
    {
      title: 'Prometheus and Grafana',
      hook: 'Kubernetes-native metrics: Azure Monitor managed Prometheus scrapes targets in AKS, and Azure Managed Grafana visualises them with PromQL.',
      engine: 'flow',
      tags: ['prometheus', 'grafana', 'aks'],
      nodes: [
        N('aks', 'AKS cluster', 'aks', 0, 0, 'kubelet · node-exporter · app /metrics'),
        N('addon', 'Managed Prometheus add-on', 'refresh', 1, 0, 'scrapes via ama-metrics pods'),
        N('prom', 'Azure Monitor managed Prometheus', 'db', 2, 0, 'time series · PromQL'),
        N('graf', 'Azure Managed Grafana', 'eye', 3, 0, 'dashboards · alerts'),
        N('ama', 'Azure Monitor workspace', 'monitor', 2, 1, 'stores Prometheus metrics'),
      ],
      edges: [E('aks', 'addon'), E('addon', 'prom'), E('prom', 'graf'), E('prom', 'ama')],
      steps: [
        S('Scrape metrics from the cluster', 'SCRAPE', 'Enable the managed Prometheus add-on on the AKS cluster (or use a self-managed Prometheus). The add-on runs scraping agents (ama-metrics) that collect kubelet/cAdvisor, node-exporter, kube-state-metrics and any pod annotations like prometheus.io/scrape: "true".', {
          at: 'addon', pkt: 'scrape /metrics every 30 s', ok: ['aks', 'addon'], kv: [['Add-on', 'managed Prometheus · no Prometheus servers to run'], ['Built-in targets', 'kubelet, cAdvisor, node exporter, kube-state-metrics'], ['Custom', 'PodMonitor / ServiceMonitor or scrape annotations'], ['Rules', 'recording + alerting rule groups']],
        }),
        S('Store PromQL time series', 'STORE', 'Metrics land in an Azure Monitor workspace, queryable with PromQL (Prometheus Query Language) from Grafana, the Azure portal or the API. Retention is configurable (default ~18 months for the managed service), and data can be correlated with Azure Monitor metrics.', {
          at: 'prom', pkt: 'container_cpu_usage_seconds_total', ok: ['addon', 'prom', 'ama'], kv: [['Query language', 'PromQL'], ['Example', 'sum(rate(container_cpu_usage_seconds_total{namespace="shop"}[5m])) by (pod)'], ['Workspace', 'Azure Monitor workspace (different from Log Analytics)'], ['Alerting', 'Prometheus alert rules → Azure Monitor action groups']],
        }),
        S('Visualise and alert in Grafana', 'VISUALISE', 'Azure Managed Grafana connects to the Azure Monitor workspace (and to Log Analytics / Azure Monitor metrics data sources). Prebuilt dashboards exist for AKS; teams add panels for latency, saturation and golden signals, with Grafana alerts or Prometheus rules.', {
          at: 'graf', pkt: 'dashboard: AKS golden signals', ok: ['prom', 'graf', 'aks'], kv: [['Grafana', 'managed instance with Entra SSO'], ['Data sources', 'Azure Monitor workspace (Prometheus), Log Analytics, Azure Monitor metrics'], ['Dashboards as code', 'Terraform/JSON provisioning in Git'], ['Alerts', 'Prometheus rule groups or Grafana alerting → action groups']],
          code: { title: 'Useful PromQL starters', lang: 'KQL', text: `# CPU by pod\nsum(rate(container_cpu_usage_seconds_total{namespace="shop"}[5m])) by (pod)\n\n# memory working set by container\nsum(container_memory_working_set_bytes{namespace="shop"}) by (pod)\n\n# restart rate\nsum(increase(kube_pod_container_status_restarts_total[15m])) by (pod)` },
        }),
      ],
      q: Q('What does the Azure Monitor managed Prometheus add-on on AKS actually do?', ['Replaces kubelet', 'Runs scraping agents in the cluster that collect Prometheus metrics and send them to an Azure Monitor workspace for PromQL queries', 'Stores logs in Log Analytics', 'Deploys Grafana into the cluster'], 1, 'The add-on deploys managed scraping agents (ama-metrics) for kubelet, node and workload metrics, forwarding them to an Azure Monitor workspace queried with PromQL.'),
    },
    {
      title: 'Custom metrics',
      hook: 'Built-in CPU metrics do not know your business. Emit your own metric — orders per minute, queue depth, checkout failures — and alert or autoscale on it.',
      engine: 'flow',
      tags: ['custom metrics', 'app insights', 'autoscale'],
      nodes: [
        N('app', 'App code / OTel', 'app', 0, 0, 'TrackMetric / GetMetric / OTel counter'),
        N('ai', 'Application Insights', 'monitor', 1, 0, 'customMetrics table'),
        N('store', 'Azure Monitor metrics store', 'db', 2, 0, 'namespace: azure.applicationinsights'),
        N('use', 'Alerts · autoscale · dashboards', 'bolt', 3, 0, 'queue depth > 50 → scale out'),
      ],
      edges: [E('app', 'ai'), E('ai', 'store'), E('store', 'use')],
      steps: [
        S('Emit the metric from code', 'EMIT', 'Use the Application Insights SDK (TrackMetric / GetMetric / TelemetryClient) or the OpenTelemetry API with an Azure Monitor exporter. Metrics can carry dimensions (e.g. region, plan) for splitting, and pre-aggregation controls the cost of many measurements.', {
          at: 'app', pkt: 'checkout_failed = 7 · dim: region=eu', ok: ['app', 'ai'], kv: [['SDK', 'TrackMetric / GetMetric (C#), telemetry.trackMetric (JS)'], ['OTel', 'CreateCounter("orders.placed") + Azure Monitor exporter'], ['Dimensions', 'low-cardinality attributes only (region, status)'], ['Aggregation', 'pre-aggregate in the app for high-frequency events']],
          code: { title: 'Custom metric in .NET', lang: 'C#', text: `var ordersPlaced = meter.CreateCounter<long>("orders.placed");\nordersPlaced.Add(1, new KeyValuePair<string, object?>("region", region));\n\n// Application Insights SDK style:\ntelemetryClient.GetMetric("QueueDepth", "Queue").TrackValue(depth, "orders");` },
        }),
        S('It becomes a queryable time series', 'STORE', 'Custom metrics are stored in Application Insights and exposed in the Azure Monitor metrics store under the Application Insights namespace. Query them in Metrics Explorer, split by dimension, pin to dashboards, or use KQL on customMetrics for detailed analysis.', {
          at: 'store', pkt: 'customMetrics · orders.placed · dim region', ok: ['ai', 'store'], kv: [['Metrics Explorer', 'namespace azure.applicationinsights → metric'], ['KQL', 'customMetrics | where name == "orders.placed"'], ['Retention', 'metrics 93 days'], ['Cardinality', 'keep dimensions bounded or metrics get split into too many series']],
        }),
        S('Act on custom metrics', 'USE', 'Alert when queue depth stays above threshold, show business KPIs on dashboards, or feed autoscale rules (App Service / VMSS / AKS KEDA) using the custom metric as the trigger. This closes the loop from business signal to capacity.', {
          at: 'use', pkt: 'queue depth > 50 → +1 instance', ok: ['store', 'use', 'ai'], kv: [['Alerts', 'metric alert on custom metric + dimension filter'], ['Autoscale', 'App Service / VMSS metric rules can target Application Insights metrics'], ['KEDA', 'scaledobject trigger type azure-monitor or prometheus'], ['Careful', 'metric must lead the load (queue depth) not lag it (CPU)']],
        }),
      ],
      q: Q('What makes a custom metric a good autoscale trigger?', ['It is emitted every second', 'It measures demand early and predictably (e.g. queue depth, pending jobs) so scaling reacts before latency degrades', 'It has many dimensions', 'It always increases'], 1, 'Leading indicators like queue depth or request rate per instance scale proactively; lagging indicators like CPU or latency react after users already feel it.'),
    },
    {
      title: 'Alert rules and Action Groups',
      hook: 'Signal → rule → action group → human or automation. Follow an alert from a 5xx spike in the logs and metrics to the on-call notification and the auto-resolve.',
      engine: 'flow',
      tags: ['alerts', 'action groups', 'on-call'],
      nodes: [
        N('sig', 'Signal', 'monitor', 0, 0, 'metric · log query · activity log'),
        N('rule', 'Alert rule', 'bolt', 1, 0, 'scope · condition · window · severity'),
        N('ag', 'Action group', 'refresh', 2, 0, 'email · SMS · webhook · Logic App · ITSM'),
        N('oncall', 'On-call / ticket', 'user', 3, 0, 'acknowledge · investigate'),
        N('auto', 'Automation runbook', 'agent', 3, 1, 'restart · scale · remediate'),
      ],
      edges: [E('sig', 'rule'), E('rule', 'ag'), E('ag', 'oncall'), E('ag', 'auto')],
      steps: [
        S('Define the condition', 'RULE', 'An alert rule picks a scope (resource / workspace), a signal (metric, log query, activity log, service health), a condition (threshold or row count) and timing (window, evaluation frequency). Severity 0–4 signals urgency.', {
          at: 'rule', ok: ['sig', 'rule'], kv: [['Metric alert', 'e.g. Http5xx > 10 over 5 min, every 1 min'], ['Log alert', 'KQL returns rows → fire (set threshold on rows)'], ['Activity log', 'resource delete, policy deny, service health'], ['Severity', '0 critical · 1 error · 2 warning · 3 info · 4 verbose']],
          code: { title: 'Log alert rule', lang: 'Azure CLI', text: `az monitor scheduled-query create -g rg-app -n alert-checkout-5xx \\\n  --scopes $WORKSPACE_ID \\\n  --condition "count 'fired' > 5" --condition-query fired=\\\n"AppRequests | where TimeGenerated > ago(5m) and Success == false" \\\n  --window-size 5m --evaluation-frequency 1m \\\n  --severity 1 --action-groups $AG_ID \\\n  --auto-resolve true` },
        }),
        S('Action groups do the notifying and running', 'ACTION', 'An action group is a reusable list of actions: email, SMS, voice, push to the Azure mobile app, webhook, Logic App, Function, Automation runbook, Event Hubs, ITSM connector. One rule can use several action groups; the same group serves many rules.', {
          at: 'ag', pkt: 'Sev 1 → email on-call · Teams webhook · runbook', ok: ['rule', 'ag'], kv: [['Notifications', 'email, SMS, voice, push (rate-limited)'], ['Automation', 'Logic App, Function, Automation runbook, webhook'], ['ITSM', 'ServiceNow / Jira connectors'], ['Common alert schema', 'consistent JSON for webhooks and Logic Apps']],
        }),
        S('Alerts are stateful', 'LIFECYCLE', 'A firing alert goes to Fired, then Resolved automatically when the condition clears (auto-resolve) or when a user closes it. Use action group suppression/action rules to mute non-prod or maintenance windows, and link runbooks in the alert description.', {
          at: 'oncall', pkt: 'alert fired → acknowledged → resolved', ok: ['rule', 'ag', 'oncall', 'auto'], kv: [['States', 'New → Acknowledged → Closed · Fired / Resolved'], ['Auto-resolve', 'metrics + log alerts (opt-in)'], ['Action rules', 'suppress or filter when maintenance window / resource tag'], ['Hygiene', 'every alert has owner, runbook, and a reason to exist']],
        }),
      ],
      q: Q('What is an action group in Azure Monitor?', ['A group of related alert rules', 'A reusable set of notification and automation actions (email, SMS, webhook, Logic App, runbook) executed when an alert fires', 'A Log Analytics workspace permission group', 'A resource group for monitoring resources'], 1, 'Action groups define what happens when an alert fires. Rules reference them, and one action group can be shared across many rules.'),
    },
    {
      title: 'Root cause analysis',
      hook: 'Alerts fire on symptoms. Three incidents — follow the evidence from the user symptom to the real root cause instead of treating the dashboard.',
      engine: 'quiz',
      tags: ['rca', 'incident', 'troubleshooting'],
      scenarios: [
        SC('p95 latency tripled after a deploy, SQL dependency is 80% of each request',
          'An alert fires: checkout p95 latency went from 400 ms to 2.8 s at 14:05. Distributed traces show each POST /api/checkout spends 2.2 s in a SQL dependency query. A deployment went out at 14:02. No CPU, memory or network anomaly. What is the most likely root cause?',
          ['Increase the App Service instance count', 'The new release changed a query or index usage pattern (regression in SQL) — check the plan/Query Store for the deployed change', 'Restart the SQL server', 'The TLS certificate is expiring'],
          1, 'The trace points to the SQL dependency and the timing correlates with the deployment. Start with the diff and Query Store in SQL, look at the execution plan change, and roll back or fix the query/index. Scaling would not remove the 2.2 s wait.',
          { facts: [['Symptom', 'checkout p95 400 ms → 2.8 s'], ['Trace', '2.2 s in SQL dependency'], ['Timeline', 'deploy at 14:02, alert 14:05']], tab: 'Slow checkout after deploy' }),
        SC('Disk full alerts on three VMs, then a service outage',
          'Three application VMs alert on low disk space overnight and one goes offline. Logs show a debug logging level was enabled by a config change yesterday afternoon, and no log rotation is configured. What is the root cause chain?',
          ['A hardware failure on all three VMs', 'The debug config change produced massive log volume, filling the disk; without log rotation the OS/services failed — fix the config, add rotation, alert early on disk trend', 'The VMs were resized', 'TLS handshake failures'],
          1, 'Follow the chain: config change → log level debug → high volume → no rotation → disk full → service failure. Corrective actions: roll back the config, clean logs, configure rotation/retention, and fix the alert to use a predictive disk-space trend rather than only a last-minute threshold.',
          { facts: [['Alert', 'low disk on 3 VMs'], ['Change', 'debug logging enabled'], ['Gap', 'no log rotation']], tab: 'Disk full on three VMs' }),
        SC('A noisy alert fires every night at 02:00',
          'An alert “CPU > 80% for 5 minutes” fires every night around 02:00 on the batch servers, wakes the on-call engineer, and nobody acts. CPU returns to normal by 02:20 when the nightly ETL finishes. What should you do?',
          ['Delete the alert and ignore the servers', 'The alert is measuring expected behavior: scope it to the batch servers with a different threshold/window, or suppress it during the ETL schedule and add a meaningful alert (e.g. ETL duration exceeded), plus an action rule for maintenance windows', 'Increase the VM size', 'Set the severity to 0'],
          1, 'Alerts must be actionable. This is alert fatigue, not an incident: tune thresholds/windows per workload, use action rules to suppress during scheduled jobs, and alert on the real failure mode (ETL overran or failed).',
          { facts: [['Pattern', 'daily 02:00 CPU spike'], ['Cause', 'nightly ETL (expected)'], ['Effect', 'on-call wakes, no action taken']], tab: 'Noisy 02:00 alert' }),
      ],
    },
  ],
};
