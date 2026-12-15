import { N, E, Z, S, Q, SC, F, RG, TG, bars, blocks, note } from './dsl.js';

export const m14 = {
  id: 'messaging',
  title: 'Azure Messaging & Event-Driven Architecture',
  tone: 'violet',
  blurb: 'Service Bus queues, topics and subscriptions, Event Grid, Event Hubs, dead-letter queues, sessions, duplicate detection, partitioning, retries, idempotency, Kafka and asynchronous microservices.',
  topics: [
    {
      title: 'Azure Service Bus',
      hook: 'A brokered message queue for enterprise messaging: senders drop messages, receivers lock, process and complete them — with retries and dead-lettering built in.',
      engine: 'flow',
      tags: ['service bus', 'queue'],
      nodes: [
        N('send', 'Order service', 'app', 0, 0, 'sender'),
        N('q', 'Queue orders', 'sb', 1, 0, 'FIFO · max delivery 10'),
        N('recv', 'Payment worker', 'func', 2, 0, 'PeekLock receiver'),
        N('lock', 'Lock + complete', 'lock', 2, 1, 'settle or abandon'),
        N('dlq', 'Dead-letter queue', 'stop', 3, 0, 'poison messages'),
      ],
      edges: [E('send', 'q'), E('q', 'recv'), E('recv', 'lock'), E('lock', 'dlq')],
      steps: [
        S('Send a brokered message', 'SEND', 'The order service sends a message (body + properties like MessageId, SessionId, ContentType) to the queue. Service Bus stores it durably — the sender and receiver never need to be online at the same time.', {
          at: 'q', pkt: 'message · order 1042', ok: ['send', 'q'], kv: [['Entity', 'queue orders'], ['Broker', 'store-and-forward, durable'], ['Properties', 'MessageId · CorrelationId · SessionId · TTL'], ['Decoupling', 'sender does not wait for the worker']],
        }),
        S('PeekLock: receive, then settle', 'RECEIVE', 'The worker receives with PeekLock: the message becomes invisible to others and a lock token is issued. On success it calls Complete (message deleted). On failure Abandon releases the lock for redelivery; lock expiry (default 60 s) also releases it.', {
          at: 'recv', pkt: 'receive · lock token', ok: ['q', 'recv', 'lock'], kv: [['Receive mode', 'PeekLock (default) vs ReceiveAndDelete'], ['Complete', 'removes the message'], ['Abandon', 'release for retry, delivery count +1'], ['Lock duration', 'max 5 min · renew with RenewMessageLock']],
          code: { title: 'Send + receive with lock', lang: 'C#', text: `await using var client = new ServiceBusClient(ns);\nvar sender = client.CreateSender("orders");\nawait sender.SendMessageAsync(new ServiceBusMessage(orderJson)\n  { MessageId = order.Id.ToString() });\n\nvar receiver = client.CreateReceiver("orders");\nvar msg = await receiver.ReceiveMessageAsync(TimeSpan.FromSeconds(30));\ntry {\n    await ProcessAsync(msg);\n    await receiver.CompleteMessageAsync(msg);\n} catch {\n    await receiver.AbandonMessageAsync(msg);\n}` },
        }),
        S('Poison messages go to the dead-letter queue', 'DEAD-LETTER', 'If the worker keeps failing (or the message expires/TTL), after MaxDeliveryCount (default 10) Service Bus moves it to the queue’s dead-letter queue with a reason. Alert on DLQ depth and inspect/resubmit with Service Bus Explorer or code.', {
          at: 'dlq', pkt: 'dead-letter · reason: MaxDeliveryCountExceeded', pktTone: 'bad', bad: ['dlq'], ok: ['q', 'recv', 'lock'], kv: [['Trigger', 'MaxDeliveryCount exceeded / TTL expired / filter'], ['Reason fields', 'DeadLetterReason, DeadLetterErrorDescription'], ['Ops', 'alert on DLQ count, inspect, fix, resubmit']],
        }),
      ],
      q: Q('A receiver gets a message with PeekLock, then crashes before completing it. What happens to the message?', ['It is lost forever', 'When the lock expires (or session closes), the message becomes visible again and is redelivered with an increased delivery count', 'It is automatically completed', 'It stays locked until an admin unlocks it'], 1, 'PeekLock makes delivery at-least-once: an unsettled message is released when the lock expires, and the delivery count increments.'),
    },
    {
      title: 'Queues, Topics and Subscriptions',
      hook: 'Queue or topic? Point-to-point or publish/subscribe? Three designs — pick the right Service Bus shape.',
      engine: 'quiz',
      tags: ['service bus', 'topics', 'subscriptions'],
      scenarios: [
        SC('One worker pool must process each job exactly once',
          'Orders must be processed once by any one of five identical workers. No other service needs the message. What do you use?',
          ['A Service Bus queue with competing consumers', 'A topic with five subscriptions', 'Event Grid', 'One queue per worker'], 0, 'A queue gives point-to-point semantics: each message is consumed by one receiver. Multiple workers on the same queue are competing consumers — they share the load.',
          { facts: [['Consumers', 'identical workers'], ['Delivery', 'once, by one worker'], ['Fan-out', 'not needed']], tab: 'Competing workers' }),
        SC('Three services each need a copy of every event',
          'When an order is placed, Billing, Inventory and Notifications must each receive a copy. Inventory only cares about orders over $100. What fits?',
          ['A single queue consumed by all three', 'A Service Bus topic with three subscriptions (Inventory with a SQL filter on total > 100)', 'Three separate queues filled by one send', 'Event Hubs with one consumer group'], 1, 'Topics fan out: each subscription gets its own copy, and filters (SQL filters or correlation filters on properties) route only matching messages. Queues would split messages among consumers instead of copying.',
          { facts: [['Consumers', '3 independent services'], ['Copy per consumer', 'yes'], ['Filter', 'Inventory: total > 100']], tab: 'Fan-out with filters' }),
        SC('Messages must expire after 5 seconds if nobody reads them',
          'A real-time price tick is useless after 5 seconds. Messages must expire automatically. What do you configure?',
          ['Message TTL on the queue/topic (and per-message TimeToLive)', 'Duplicate detection window', 'Session state', 'A dead-letter queue'], 0, 'TimeToLive on the entity (or per message) expires stale messages automatically. Expired messages are removed (optionally dead-lettered with a reason) — ideal for time-sensitive events.',
          { facts: [['Freshness', '5 seconds'], ['Expiry', 'automatic'], ['Use case', 'price ticks']], tab: 'TTL 5 seconds' }),
      ],
    },
    {
      title: 'Azure Event Grid',
      hook: 'Something happened in Azure — a blob was created, a VM changed state. Event Grid pushes that event to your handler in near real time.',
      engine: 'flow',
      tags: ['event grid', 'events', 'push'],
      nodes: [
        N('src', 'Blob Storage', 'storage', 0, 0, 'event: BlobCreated'),
        N('topic', 'Event Grid topic', 'eg', 1, 0, 'system topic · filters'),
        N('sub1', 'Subscription: thumbnails', 'func', 2, 0, 'filter: .jpg · Function endpoint'),
        N('sub2', 'Subscription: audit', 'sb', 2, 1, 'all events · Service Bus queue'),
        N('dlq', 'Dead-letter / retry', 'stop', 2, 2, '24 h exponential retry'),
      ],
      edges: [E('src', 'topic'), E('topic', 'sub1'), E('topic', 'sub2'), E('sub1', 'dlq')],
      steps: [
        S('An event is published', 'EVENT', 'A file lands in Blob Storage. Event Grid receives a small JSON event: eventType (BlobCreated), subject (the blob path), data (url, size), id, eventTime. Events describe what happened; they do not carry the payload.', {
          at: 'topic', pkt: 'BlobCreated · images/beach.jpg', ok: ['src', 'topic'], kv: [['Event type', 'Microsoft.Storage.BlobCreated'], ['Subject', '/blobServices/default/containers/images/blobs/beach.jpg'], ['Tiny payload', 'metadata, not the file'], ['Model', 'push — Event Grid calls you']],
        }),
        S('Subscriptions filter and push to handlers', 'PUSH', 'Each subscription can filter by event type, subject prefix/suffix or advanced values. Event Grid POSTs the event to the endpoint — a Function, Logic App, webhook, Service Bus queue, Event Hub. Delivery is at-least-once with fast retries.', {
          at: 'sub1', pkt: 'POST event → thumbnails fn', ok: ['topic', 'sub1', 'sub2'], kv: [['Filter', 'subject ends with .jpg'], ['Handler', 'Azure Function (thumbnails)'], ['Other subscription', 'all events → Service Bus audit queue'], ['Retry', 'exponential backoff up to 24 h (configurable)']],
          code: { title: 'Subscribe a Function to blob events', lang: 'Azure CLI', text: `az eventgrid event-subscription create \\\n  --name thumbnails \\\n  --source-resource-id $STORAGE_ID \\\n  --endpoint $FUNCTION_THUMB_URL \\\n  --endpoint-type azurefunction \\\n  --included-event-types Microsoft.Storage.BlobCreated \\\n  --subject-ends-with .jpg` },
        }),
        S('Dead-letter and replay', 'RESULT', 'If a handler keeps failing, the event is dead-lettered to a Storage container (if configured) after retries. Events can also be replayed from the topic (up to 24 h retention) — useful after a handler fix. Event Grid is for reactive, discrete events; use Event Hubs for high-volume telemetry streams.', {
          at: 'dlq', pkt: 'dead-letter after retries', pktTone: 'warn', ok: ['topic', 'sub1', 'sub2'], warn: ['dlq'], kv: [['Dead-letter', 'blob container, inspect and replay'], ['Ordering', 'not guaranteed — use Event Hubs partitions or Service Bus sessions'], ['Volume', 'millions/sec per region on Event Grid? — Event Hubs for streaming'], ['Compare', 'Event Grid = reactive events; Event Hubs = telemetry stream; Service Bus = brokered workflow messages']],
        }),
      ],
      q: Q('What is the main difference between an Event Grid event and a Service Bus message?', ['They are identical', 'Event Grid events are lightweight notifications pushed to subscribers (reactive, at-least-once); Service Bus messages are brokered payloads consumed by receivers with locks, sessions and DLQ', 'Event Grid stores messages for 24 days', 'Service Bus only works inside Azure'], 1, 'Event Grid tells you something happened and pushes it. Service Bus carries work payloads with enterprise messaging semantics (lock/complete, sessions, DLQ).'),
    },
    {
      title: 'Azure Event Hubs',
      hook: 'A big-data event streaming pipeline: producers append events to partitions, consumer groups read them independently and checkpoint their progress.',
      engine: 'flow',
      tags: ['event hubs', 'streaming', 'partitions'],
      nodes: [
        N('prod', 'Producers', 'app', 0, 0, 'apps · IoT · agents'),
        N('p0', 'Partition 0', 'layers', 1, 0, 'ordered append log'),
        N('p1', 'Partition 1', 'layers', 1, 1, 'ordered append log'),
        N('p2', 'Partition 2', 'layers', 1, 2, 'ordered append log'),
        N('cg', 'Consumer groups', 'eye', 2, 1, 'analytics · archive · alerts'),
        N('ckpt', 'Checkpoints', 'backup', 2, 2, 'offset stored in Blob/ADLS'),
      ],
      edges: [E('prod', 'p0'), E('prod', 'p1'), E('prod', 'p2'), E('p1', 'cg'), E('cg', 'ckpt')],
      steps: [
        S('Producers partition events by key', 'INGEST', 'Producers send events with a partition key (e.g. device ID). Events with the same key go to the same partition, preserving order within that partition only. Throughput scales with throughput units (TUs) and partitions.', {
          at: 'p1', pkt: 'event · key=device-17 → partition 1', ok: ['prod', 'p0', 'p1', 'p2'], kv: [['Throughput', 'Standard: 1 MB/s ingress per TU (up to 40)'], ['Partitions', 'set at creation (e.g. 4–32)'], ['Ordering', 'per partition only'], ['Retention', '1–7 days (Standard), longer on Premium/Dedicated']],
        }),
        S('Each consumer group reads independently', 'CONSUME', 'A consumer group is an independent view of the same stream. Analytics, archival and alerting each have their own consumer group and read the same events without interfering with each other. More consumers than partitions in one group leaves consumers idle.', {
          at: 'cg', pkt: 'offset 1042 → read next', ok: ['p1', 'cg'], kv: [['Consumer groups', 'up to 20 on Standard (more on Premium)'], ['Rule', 'one active reader per partition per group'], ['Read', 'AMQP (or Kafka protocol)'], ['Fan-out', 'one consumer group per consumer app']],
        }),
        S('Checkpoints survive restarts', 'CHECKPOINT', 'Consumers commit their offset to a checkpoint store (Storage blob or ADLS). After a crash they resume from the last checkpoint — events may be reprocessed (at-least-once), so make processing idempotent.', {
          at: 'ckpt', pkt: 'checkpoint · offset 1042', ok: ['cg', 'ckpt', 'p1'], kv: [['Checkpoint store', 'Storage account container'], ['Delivery', 'at-least-once'], ['Event Processor client', 'balances partitions across instances'], ['Capture', 'optional automatic archive to Blob/ADLS']],
          code: { title: 'Send and receive events', lang: 'Azure CLI', text: `az eventhubs namespace create -g rg-data -n ehns-telemetry \\\n  --sku Standard --capacity 4\n\naz eventhubs eventhub create -g rg-data \\\n  --namespace-name ehns-telemetry -n telemetry \\\n  --partition-count 8 --message-retention 3\n\naz eventhubs eventhub consumer-group create -g rg-data \\\n  --namespace-name ehns-telemetry --eventhub-name telemetry \\\n  -n analytics` },
        }),
      ],
      q: Q('Two events share the same partition key. Which guarantee does Event Hubs give you?', ['They are delivered to all consumer groups in the exact send order', 'They land in the same partition and are read in order by a consumer of that partition', 'They are deduplicated automatically', 'They are broadcast to every partition'], 1, 'The partition key hashes to one partition, giving ordering within that partition. There is no global ordering across partitions.'),
    },
    {
      title: 'Dead-letter queues',
      hook: 'A message fails ten times. It must not disappear, and it must not block the queue forever. The dead-letter queue is where poison messages wait for a human.',
      engine: 'flow',
      tags: ['dlq', 'poison message'],
      nodes: [
        N('q', 'Queue orders', 'sb', 0, 1, 'messages flowing'),
        N('r', 'Worker', 'func', 1, 1, 'delivery attempt 1..3…'),
        N('fail', 'MaxDeliveryCount reached', 'stop', 1, 0, 'e.g. 10 attempts'),
        N('dlq', 'Dead-letter queue', 'backup', 2, 1, 'reason + error description'),
        N('ops', 'Alert + inspector + resubmit', 'monitor', 3, 1, 'fix, then replay'),
      ],
      edges: [E('q', 'r'), E('r', 'fail'), E('fail', 'dlq'), E('dlq', 'ops')],
      steps: [
        S('A poison message fails every time', 'FAIL', 'The worker receives the message, hits a bug (bad payload, missing data) and abandons it. The message returns to the queue and is retried up to MaxDeliveryCount (Service Bus default 10; queue storage default 5).', {
          at: 'r', pkt: 'attempt 3 · error: null line item', pktTone: 'warn', ok: ['q', 'r'], warn: ['r'], kv: [['Delivery count', 'increments on each abandon/lock expiry'], ['MaxDeliveryCount', '10 (Service Bus default)'], ['Bad pattern', 'infinite retry blocking a partition or starving workers']],
        }),
        S('The broker moves it to the DLQ', 'DEAD-LETTER', 'On the next delivery attempt the broker moves the message to the entity’s dead-letter queue automatically, recording DeadLetterReason and DeadLetterErrorDescription. The main queue stays clear for healthy messages.', {
          at: 'dlq', pkt: 'dead-lettered · MaxDeliveryCountExceeded', pktTone: 'bad', bad: ['fail'], ok: ['q', 'r', 'dlq'], off: ['ops'], kv: [['Path', 'orders/$deadletterqueue'], ['Why', 'DeadLetterReason + ErrorDescription'], ['Others', 'TTL expired · filter evaluation exception · size exceeded']],
        }),
        S('Alert, inspect, fix, resubmit', 'RECOVER', 'Dashboard and alert on DLQ depth > 0. Engineers inspect messages (Service Bus Explorer, Storage Explorer or tooling), fix the payload or the bug, then resubmit or replay the dead-lettered messages back to the main queue.', {
          at: 'ops', pkt: 'diagnose → resubmit', ok: ['dlq', 'ops'], kv: [['Alert', 'DLQ count metric > 0'], ['Tooling', 'Service Bus Explorer / code receiver on /$deadletterqueue'], ['Resubmit', 're-send after fix, then complete the DLQ message'], ['Automation', 'auto-forward DLQ to a dedicated queue or Logic App']],
          code: { title: 'Read the dead-letter queue', lang: 'Azure CLI', text: `az servicebus queue show -g rg-msg --namespace-name sb-orders \\\n  -n orders --query "countDetails"\n\n# receive from the DLQ sub-queue\n# client.CreateReceiver("orders", new ServiceBusReceiverOptions {\n#   SubQueue = SubQueue.DeadLetter });` },
        }),
      ],
      q: Q('What is the main operational risk of never monitoring dead-letter queues?', ['Queues run slower', 'Poison messages pile up silently and the business processes they represent are never completed', 'Messages become encrypted', 'The queue is deleted automatically'], 1, 'A DLQ is a silent failure inbox: messages there are not being processed. Alerting on DLQ depth and reviewing messages is essential.'),
    },
    {
      title: 'Message sessions',
      hook: 'Need strict ordering and grouping per customer across multiple workers? Sessions pin all messages with the same SessionId to one receiver, in FIFO order.',
      engine: 'flow',
      tags: ['sessions', 'fifo', 'service bus'],
      nodes: [
        N('send', 'Sender', 'app', 0, 1, 'SessionId = customer-42'),
        N('q', 'Session-enabled queue', 'sb', 0, 0, 'm1 m2 m3 · per session ordered'),
        N('s42', 'Session customer-42', 'lock', 1, 1, 'locked by one receiver'),
        N('s99', 'Session customer-99', 'lock', 1, 2, 'another receiver'),
        N('w1', 'Worker A', 'func', 2, 1, 'processes in FIFO order'),
        N('w2', 'Worker B', 'func', 2, 2, 'processes in FIFO order'),
      ],
      edges: [E('send', 'q'), E('q', 's42'), E('q', 's99'), E('s42', 'w1'), E('s99', 'w2')],
      steps: [
        S('Messages are tagged with a session', 'CONCEPT', 'Every message carries a SessionId (e.g. the customer or order ID). Service Bus stores each session as its own ordered sub-queue and guarantees FIFO delivery within that session — not across the whole queue.', {
          at: 'q', ok: ['send', 'q', 's42', 's99'], kv: [['SessionId', 'customer-42'], ['Ordering', 'FIFO within a session'], ['Requirement', 'queue/topic created with requiresSession = true']],
        }),
        S('One receiver locks a whole session', 'ACCEPT', 'A session receiver accepts a session, gets an exclusive lock on it and reads its messages in order. No other receiver can process that session at the same time, while other sessions are processed in parallel by other workers.', {
          at: 's42', pkt: 'customer-42 · m1 → m2 → m3', ok: ['q', 's42', 'w1', 's99', 'w2'], kv: [['Exclusive', 'one active receiver per session'], ['Parallelism', 'across sessions, not within'], ['More workers', 'add workers to handle more concurrent sessions'], ['Lock', 'session lock renewed as you process']],
        }),
        S('State can travel with the session', 'RESULT', 'The receiver can store small session state (SetSessionState) between messages — useful for accumulating an order across events. If the worker dies, the session lock releases and another worker resumes in order.', {
          at: 'w1', pkt: 'm3 · state: total 3 items', ok: ['s42', 'w1', 'q'], kv: [['Session state', 'small blob per session'], ['Failover', 'lock expires → another receiver resumes'], ['When to use', 'ordered workflows per entity, stateful aggregation'], ['When not to', 'stateless independent messages — sessions reduce parallelism']],
          code: { title: 'Send into a session', lang: 'C#', text: `var sender = client.CreateSender("orders-sessions");\nawait sender.SendMessageAsync(new ServiceBusMessage(json)\n{\n    SessionId = customerId,\n    MessageId = orderId.ToString()\n});\n\nvar sessionReceiver = await client.AcceptNextSessionAsync("orders-sessions");\n// messages for this session arrive in FIFO order` },
        }),
      ],
      q: Q('Which ordering guarantee do Service Bus sessions provide?', ['Global FIFO order for every message in the queue', 'FIFO order among messages that share the same SessionId, processed serially by one receiver', 'Ordering only for messages without a SessionId', 'No ordering — sessions only enable batching'], 1, 'Sessions give ordered, exclusive processing per SessionId. Different sessions are processed in parallel and are not ordered relative to each other.'),
    },
    {
      title: 'Duplicate detection',
      hook: 'The sender retried after a timeout — was the message already queued? Duplicate detection drops repeated MessageIds inside a time window.',
      engine: 'flow',
      tags: ['duplicate detection', 'idempotency'],
      nodes: [
        N('app', 'Order service', 'app', 0, 0, 'sends MessageId = order-1042'),
        N('first', 'First send', 'sb', 1, 0, 'accepted ✓'),
        N('dup', 'Retry after timeout', 'refresh', 1, 1, 'same MessageId again'),
        N('hist', 'Duplicate detection history', 'clock', 2, 1, 'MessageId kept for 10 min'),
        N('q', 'Queue orders', 'sb', 2, 0, 'one message only'),
      ],
      edges: [E('app', 'first'), E('first', 'q'), E('app', 'dup'), E('dup', 'hist'), E('hist', 'q')],
      steps: [
        S('The first send lands in the queue', 'ACCEPT', 'The app sends the message with a stable MessageId (order-1042). With duplicate detection enabled on the entity, Service Bus records the MessageId in its detection history for the configured window.', {
          at: 'first', pkt: 'send · MessageId order-1042', ok: ['app', 'first', 'q'], kv: [['MessageId', 'order-1042'], ['Entity setting', 'requiresDuplicateDetection = true'], ['Window', '10 minutes (max 7 days)']],
        }),
        S('The retry is recognised and dropped', 'DUPLICATE', 'The app did not get the ACK (network blip) and retries the same MessageId. Service Bus finds it in the detection history and silently discards the duplicate — the sender still gets a success response.', {
          at: 'hist', pkt: 'duplicate order-1042 → discarded', pktTone: 'warn', ok: ['app', 'dup', 'hist'], warn: ['hist'], callout: { at: 'hist', text: 'already seen within 10 min', tone: 'warn' }, kv: [['Result', 'duplicate discarded, no error'], ['Queue', 'still one message'], ['Scope', 'per entity (queue or topic)'], ['Note', 'cannot be enabled after creation on Service Bus']],
        }),
        S('Detection is not a replacement for idempotent consumers', 'WATCH OUT', 'Duplicate detection only covers the broker window and only when MessageId is set consistently by the sender. Consumers must still be idempotent (dedupe by order ID in storage) because delivery is at-least-once and windows expire.', {
          at: 'q', pkt: 'one order-1042 → processed once', ok: ['first', 'q', 'hist'], kv: [['Broker dedupe', 'short window, same MessageId'], ['Consumer dedupe', 'persistent idempotency key check'], ['Design', 'both together for end-to-end exactly-once effects']],
        }),
      ],
      q: Q('What must be true for Service Bus duplicate detection to catch a retried send?', ['The message body must be identical', 'The sender must reuse the same MessageId within the duplicate detection window', 'The queue must be session-enabled', 'The consumer must delete the message'], 1, 'Duplicate detection compares MessageId values within the history window. Without a stable MessageId (or with a new ID per retry) duplicates get through.'),
    },
    {
      title: 'Event partitioning',
      hook: 'Throughput in Event Hubs is a math problem: events per second, megabytes per second, partitions and throughput units. Size a streaming namespace for peak load.',
      engine: 'calc',
      tags: ['event hubs', 'throughput units', 'partitions'],
      controls: [
        RG('mbps', 'Peak ingress (MB/s)', 1, 60, 1, 6),
        RG('eps', 'Peak events per second', 100, 40000, 100, 4000, ' ev/s'),
        F('tier', 'Tier', ['Standard', 'Premium (Processing Units)'], 'Standard'),
        RG('consumers', 'Parallel consumers per consumer group', 1, 32, 1, 4),
      ],
      mission: {
        text: 'Size a Standard namespace for 6 MB/s and 4,000 events/s of ingress so that one consumer group can keep up with 4 parallel readers (1 partition each).',
        check: (v, out) => v.tier === 'Standard' && out.ok && out.partitions >= 4 && out.tus >= 6,
      },
      compute(v) {
        const std = v.tier === 'Standard';
        const tuByMb = Math.ceil(v.mbps / 1);          // 1 MB/s ingress per TU
        const tuByEvents = v.eps / 1000;                // 1,000 events/s ingress per TU
        const tus = std ? Math.min(40, Math.max(1, Math.ceil(Math.max(tuByMb, tuByEvents)))) : null;
        const tuLimit = std ? Math.min(40, Math.ceil(v.eps / 1000), Math.ceil(v.mbps / 1)) : 0;
        const partitions = std ? Math.max(4, Math.min(32, 2 * Math.max(tuByMb, Math.ceil(tuByEvents)), 32)) : 16;
        const capacityMb = std ? Math.min(40, Math.max(1, Math.floor(v.mbps))) : 8; // Premium PU ≈ 5 MB/s ingress? keep simple: PU capacity
        const ingressCap = std ? Math.max(1, Math.floor(v.mbps)) : 8;
        const eventsOk = std ? v.eps <= ingressCap * 1000 : v.eps <= 8 * 1000;
        const mbOk = std ? v.mbps <= ingressCap : v.mbps <= 8;
        const ok = eventsOk && mbOk;
        const pLimit = std ? Math.min(32, tuByMb * 2) : v.consumers * 4;
        return {
          ok, tus, partitions,
          stats: [
            { label: 'Throughput units (ingress)', value: std ? tus : `${Math.ceil(v.mbps / 5)} PU`, sub: std ? 'max(ceil(MB/s), ceil(events/1000)) per TU' : 'Premium uses Processing Units + memory/CPU', tone: ok ? 'ok' : 'bad' },
            { label: 'Partitions', value: partitions, sub: std ? 'set at creation · scale consumers up to partition count' : 'more partitions for parallelism', tone: partitions >= v.consumers ? 'ok' : 'warn' },
            { label: 'Ingress capacity', value: `${ingressCap} MB/s`, sub: std ? `${ingressCap * 1000} events/s` : '8 MB/s per PU (approx.)', tone: ok ? 'ok' : 'bad' },
            { label: 'Consumer parallelism', value: v.consumers, sub: v.consumers <= partitions ? 'each consumer gets partitions' : `${v.consumers - partitions} consumer(s) idle`, tone: v.consumers <= partitions ? 'ok' : 'warn' },
          ],
          verdict: { ok, title: ok ? 'Ingress sized for peak' : 'Under-provisioned', text: ok ? 'The namespace can absorb the peak. Remember egress is 2 MB/s per TU (Standard) and more TUs can be added (auto-inflate) without recreating the namespace.' : 'Ingress exceeds capacity: raise TUs (auto-inflate) or move to Premium/Dedicated. Premium also gives isolated resources and larger message sizes.' },
          vizHtml: bars([['Ingress MB/s', v.mbps, Math.max(v.mbps, ingressCap), mbOk ? 'ok' : 'bad', `${v.mbps} / ${ingressCap}`], ['Events/s (thousands)', v.eps / 1000, Math.max(v.eps / 1000, ingressCap), eventsOk ? 'ok' : 'bad', `${(v.eps / 1000).toFixed(1)}k / ${ingressCap}k`], ['Partitions vs consumers', Math.min(v.consumers, partitions), Math.max(v.consumers, partitions), v.consumers <= partitions ? 'ok' : 'warn', `${Math.min(v.consumers, partitions)} active / ${v.consumers}`]]),
          inspNote: 'Standard: 1 MB/s or 1,000 events/s ingress per TU (max 40 TUs, auto-inflate), 2 MB/s egress per TU, 1–7 day retention. Partitions are fixed at creation.',
        };
      },
      explain: 'Event Hubs throughput is bought in <b>throughput units</b> (Standard) or Processing/ Capacity Units (Premium/Dedicated). One Standard TU gives roughly 1 MB/s ingress (or 1,000 events/s, whichever is lower) and 2 MB/s egress, up to 40 TUs with auto-inflate. <b>Partitions</b> are chosen at creation and cap consumer parallelism per consumer group: extra readers beyond the partition count sit idle. Size for peak ingress, pick partitions for parallel processing, and add consumer groups for independent readers.',
      code: { title: 'Namespace with auto-inflate', lang: 'Azure CLI', text: `az eventhubs namespace create -g rg-data -n ehns-telemetry \\\n  --sku Standard --capacity 6 --enable-auto-inflate true \\\n  --maximum-throughput-units 20\n\naz eventhubs eventhub create -g rg-data \\\n  --namespace-name ehns-telemetry -n telemetry \\\n  --partition-count 12 --message-retention 3` },
      q: Q('A Standard Event Hubs namespace has 4 partitions and a consumer group runs 8 consumers. What happens?', ['All 8 consumers share every partition equally', 'At most 4 consumers hold partitions; the other 4 sit idle', 'The namespace rejects 4 consumers', 'Event Hubs adds partitions automatically'], 1, 'Within a consumer group a partition is read by one consumer. With 4 partitions, only 4 consumers can be active at once.'),
    },
    {
      title: 'Retry mechanisms',
      hook: 'Transient faults are normal in the cloud. Tune the retry policy: attempts, delay, backoff and jitter — and see whether retries outlast your caller’s timeout.',
      engine: 'calc',
      tags: ['retry', 'backoff', 'resilience'],
      controls: [
        RG('retries', 'Max retries', 0, 10, 1, 4),
        RG('delay', 'Initial delay (ms)', 100, 5000, 100, 500, ' ms'),
        F('mode', 'Backoff', ['Exponential ×2', 'Linear (+delay)', 'Fixed delay'], 'Exponential ×2'),
        TG('jitter', 'Add random jitter', true),
        RG('client', "Caller's timeout (s)", 1, 60, 1, 10, ' s'),
      ],
      mission: {
        text: 'Configure a policy that makes at least 4 attempts (1 initial + 3 retries), finishes within 8 seconds, and spaces attempts out (exponential backoff, not hammering).',
        check: (v, out) => out.attempts >= 4 && out.total <= 8 && v.mode !== 'Fixed delay',
      },
      compute(v) {
        const waits = [];
        for (let i = 1; i <= v.retries; i++) {
          waits.push(v.mode === 'Exponential ×2' ? v.delay * 2 ** (i - 1) : v.mode === 'Linear (+delay)' ? v.delay * i : v.delay);
        }
        const totalMs = waits.reduce((a, b) => a + b, 0);
        const attempts = v.retries + 1;
        const fits = totalMs / 1000 < v.client;
        const fixed = v.mode === 'Fixed delay';
        const ok = fits && !fixed && v.retries >= 1;
        return {
          ok, attempts, total: +(totalMs / 1000).toFixed(1),
          stats: [
            { label: 'Total attempts', value: attempts, sub: `1 initial + ${v.retries} retries` },
            { label: 'Wait before retries', value: waits.length ? waits.map((w) => (w >= 1000 ? `${w / 1000}s` : `${w}ms`)).join(' · ') : 'none', sub: v.jitter ? '+ up to 25% random jitter' : 'deterministic schedule' },
            { label: 'Time spent retrying', value: `${(totalMs / 1000).toFixed(1)} s`, sub: `caller timeout ${v.client} s`, tone: fits ? 'ok' : 'bad' },
            { label: 'Fit within timeout', value: fits ? 'Yes' : 'No', sub: fits ? 'retries complete before the caller gives up' : 'caller times out while retries are still waiting', tone: fits ? 'ok' : 'bad' },
          ],
          verdict: { ok, title: !fits ? 'Retries outlast the caller' : fixed && v.retries > 1 ? 'Fixed delay hammers the dependency' : 'Healthy retry policy', text: !fits ? 'The sum of delays exceeds the caller’s timeout. Reduce retries/delay or raise the caller timeout — otherwise retries are wasted work.' : fixed ? 'Fixed delays synchronise all clients into thundering herds. Use exponential backoff with jitter so retries spread out.' : 'Exponential backoff with jitter gives the dependency time to recover and avoids synchronised retry storms. Retry only transient errors (429, 5xx, timeouts), not validation failures.' },
          vizHtml: bars(waits.map((w, i) => [`Retry ${i + 1}`, w, Math.max(...waits, 1), w / 1000 > v.client ? 'bad' : 'info', w >= 1000 ? `${w / 1000}s` : `${w}ms`]).concat([['Caller timeout', v.client * 1000, Math.max(...waits, v.client * 1000), fits ? 'ok' : 'warn', `${v.client}s`]])),
          inspNote: 'Exponential backoff doubles the wait each attempt. Jitter adds randomness so thousands of clients do not retry at the same instant.',
        };
      },
      explain: 'Transient faults (throttling 429, brief 5xx, connection drops) usually succeed on retry — but naive retries make outages worse. Use <b>exponential backoff</b> (delay doubles each attempt), add <b>jitter</b> to avoid synchronised retry storms, cap the number of attempts, and make sure the total wait fits inside the caller’s timeout. Respect <code>Retry-After</code> headers. Retry only idempotent or idempotency-keyed operations, and never retry permanent errors like 400 validation failures or 401 unauthorized.',
      q: Q('A service retries failed requests immediately in a tight loop up to 10 times. What problem does this create during an outage?', ['Nothing, faster recovery', 'It multiplies load on the struggling dependency (retry storm) and burns its own capacity without giving it time to recover', 'It reduces the timeout', 'It disables idempotency'], 1, 'Immediate retries pile more load onto an already failing service. Exponential backoff with jitter and a retry budget let it recover.'),
    },
    {
      title: 'Idempotency',
      hook: 'At-least-once delivery means duplicates happen. An idempotent consumer processes each message effect exactly once, even if it sees it twice.',
      engine: 'flow',
      tags: ['idempotency', 'dedupe', 'consumer'],
      nodes: [
        N('m1', 'Message order-1042 (1st)', 'sb', 0, 0, 'delivery 1'),
        N('m2', 'Message order-1042 (retry)', 'sb', 0, 2, 'delivery 2 after lock expiry'),
        N('c', 'Consumer', 'func', 1, 1, 'checks idempotency store first'),
        N('store', 'Idempotency table', 'db', 2, 0, 'processed keys + result'),
        N('side', 'Side effect', 'ok', 2, 2, 'charge card · send email · write order'),
      ],
      edges: [E('m1', 'c'), E('m2', 'c'), E('c', 'store'), E('store', 'side')],
      steps: [
        S('First delivery: claim the key and do the work', 'PROCESS', 'The consumer receives order-1042. It inserts the idempotency key into a table with a unique constraint as part of the same transaction as the side effect. The insert succeeds → this is the first time → process the order and acknowledge the message.', {
          at: 'c', pkt: 'order-1042 · key new', ok: ['m1', 'c', 'store', 'side'], kv: [['Key', 'order-1042 (MessageId / business key)'], ['Atomic', 'INSERT key + side effect in one transaction'], ['Result', 'charged once, row written']],
          code: { title: 'Idempotent handler (pseudocode)', lang: 'SQL', text: `BEGIN TRANSACTION;\nINSERT INTO dbo.ProcessedMessages (MessageId, ProcessedAt)\nVALUES (@orderId, SYSUTCDATETIME());   -- PK / unique constraint\n-- if duplicate key error -> already processed: skip side effects\nUPDATE Orders SET Status = 'Paid' WHERE Id = @orderId;\nCOMMIT;\n-- then complete the message` },
        }),
        S('Second delivery: already processed', 'DUPLICATE', 'The worker crashed after doing the work but before completing the message. Service Bus redelivers order-1042. The consumer tries to claim the key — it already exists, so it skips the side effect and simply acknowledges the message.', {
          at: 'store', pkt: 'order-1042 · key exists → ack only', ok: ['m2', 'c', 'store'], off: ['side'], warn: ['store'], badges: { store: 'duplicate key → skip' }, callout: { at: 'store', text: 'no second charge', tone: 'ok' }, kv: [['Action', 'detect duplicate → no side effect'], ['Acknowledge', 'complete the message anyway'], ['Outcome', 'effect happened exactly once']],
        }),
        S('Make side effects idempotent too', 'RESULT', 'Where possible, push idempotency into the downstream system: payment APIs accept an Idempotency-Key header, inserts use upsert on a natural key, emails are recorded before sending. Together with the dedupe table, retries become safe.', {
          at: 'side', pkt: 'exactly-once effect ✓', ok: ['c', 'store', 'side'], kv: [['Payments', 'Idempotency-Key → provider dedupes'], ['Database', 'MERGE / upsert on natural key'], ['Emails', 'log sent message before dispatch'], ['Retention', 'keep keys at least as long as redelivery is possible']],
        }),
      ],
      q: Q('A consumer must be idempotent because…', ['messages are delivered exactly once', 'delivery is at-least-once, so the same message can be processed more than once (crashes, lock expiry, retries)', 'queues are ordered', 'the broker deduplicates everything'], 1, 'At-least-once delivery means duplicates are possible. Idempotent processing guarantees the business effect happens only once.'),
    },
    {
      title: 'Apache Kafka integration',
      hook: 'Already using Kafka? Event Hubs speaks the Kafka protocol — point your producers and consumers at the Event Hubs namespace and drop the broker cluster.',
      engine: 'flow',
      tags: ['kafka', 'event hubs'],
      nodes: [
        N('kp', 'Kafka producer', 'app', 0, 0, 'bootstrap: ehns.servicebus.windows.net:9093'),
        N('eh', 'Event Hubs namespace', 'eh', 1, 0, 'Kafka protocol head · SASL/SSL'),
        N('tp', 'Topic ↔ Event Hub', 'layers', 2, 0, 'partitions = partitions'),
        N('kc', 'Kafka consumer group', 'eye', 2, 1, 'offsets tracked in Event Hubs'),
        N('ehk', 'Consumer app', 'func', 3, 1, 'unchanged Kafka client code'),
      ],
      edges: [E('kp', 'eh'), E('eh', 'tp'), E('tp', 'kc'), E('kc', 'ehk')],
      steps: [
        S('Same protocol, different endpoint', 'CONNECT', 'Kafka clients connect to the Event Hubs namespace FQDN on port 9093 with TLS and SASL (Entra ID or SAS key). The bootstrap servers setting simply points at the namespace; topics map to Event Hubs.', {
          at: 'eh', pkt: 'Kafka produce · topic telemetry', ok: ['kp', 'eh'], kv: [['Bootstrap', 'ehns-telemetry.servicebus.windows.net:9093'], ['Security', 'SASL_SSL · PLAIN (SAS) or OAUTHBEARER (Entra)'], ['Topic', 'telemetry → Event Hub telemetry']],
        }),
        S('Partitions and consumer groups carry over', 'STREAM', 'Kafka partitions map to Event Hub partitions; consumer groups track offsets inside Event Hubs, so no ZooKeeper or Kafka Connect is needed. Existing Kafka clients (Java, librdkafka, Kafka Streams, ksqlDB) work with configuration changes — check the unsupported features list (e.g. some admin APIs, compacted topics, transactions vary).', {
          at: 'tp', pkt: 'partition 3 · offset 8821', ok: ['eh', 'tp', 'kc'], kv: [['Partitions', 'fixed at creation'], ['Offsets', 'Event Hubs manages consumer group offsets'], ['Kafka Streams', 'supported; check version compatibility'], ['Limits', 'message size 1 MB (Standard) / larger Premium, transactions & compacted topics: verify support']],
        }),
        S('What you stop managing', 'RESULT', 'No broker VMs, no ZooKeeper, no patching; you pay for throughput units and retention. For Kafka-native needs (exactly-once transactions, log compaction, full ecosystem), managed Kafka offerings or self-managed clusters may still be required — verify feature parity for your workload.', {
          at: 'ehk', pkt: 'consume offset 8822', ok: ['tp', 'kc', 'ehk'], kv: [['You manage', 'clients and schema'], ['Microsoft manages', 'brokers, storage, upgrades, scaling (TUs/PUs)'], ['Choose Event Hubs Kafka when', 'you want PaaS with Kafka protocol and Azure integration']],
          code: { title: 'Kafka producer config', lang: 'Java', text: `bootstrap.servers=ehns-telemetry.servicebus.windows.net:9093\nsecurity.protocol=SASL_SSL\nsasl.mechanism=OAUTHBEARER\nsasl.jaas.config=org.apache.kafka.common.security.oauthbearer.OAuthBearerLoginModule required;\n# or PLAIN with a SAS connection string\n# producer.send(new ProducerRecord<>("telemetry", key, value));` },
        }),
      ],
      q: Q('What is the main reason to use Event Hubs’ Kafka endpoint?', ['It converts Kafka topics into Service Bus queues', 'Existing Kafka producers and consumers can use Event Hubs as a managed Kafka-compatible broker without operating Kafka clusters', 'It only works with Azure SDKs', 'It removes the need for partitions'], 1, 'Event Hubs exposes a Kafka protocol head, so Kafka clients keep working against a managed, serverless broker.'),
    },
    {
      title: 'Asynchronous microservices',
      hook: 'Choreography with events: order service commits, publishes an event, and payment, inventory and notification react independently — no synchronous call chains.',
      engine: 'flow',
      tags: ['microservices', 'events', 'outbox'],
      nodes: [
        N('api', 'Orders API', 'app', 0, 0, 'writes DB + outbox'),
        N('db', 'Orders DB', 'db', 0, 1, 'order row + outbox row (same txn)'),
        N('relay', 'Outbox relay', 'refresh', 1, 1, 'publishes to Service Bus topic'),
        N('topic', 'Topic: order-placed', 'sb', 2, 1, 'pub/sub'),
        N('pay', 'Payment', 'func', 3, 0, 'subscription A'),
        N('inv', 'Inventory', 'func', 3, 1, 'subscription B'),
        N('notif', 'Notifications', 'func', 3, 2, 'subscription C'),
      ],
      edges: [E('api', 'db'), E('db', 'relay'), E('relay', 'topic'), E('topic', 'pay'), E('topic', 'inv'), E('topic', 'notif')],
      steps: [
        S('Commit locally with an outbox', 'COMMIT', 'The Orders API writes the order and an outbox row (the event to publish) in the same database transaction. No dual-write problem: either both are saved or neither.', {
          at: 'db', pkt: 'INSERT order + outbox event', ok: ['api', 'db'], kv: [['Transaction', 'order + outbox row atomic'], ['Avoids', 'DB committed but message lost (or vice versa)'], ['Schema', 'outbox(id, type, payload, publishedAt)']],
        }),
        S('A relay publishes at least once', 'PUBLISH', 'A relay (background worker, CDC/Debezium, or Service Bus) reads unpublished outbox rows and publishes them to the topic as OrderPlaced. Published rows are marked done. If publishing is retried, consumers dedupe by event ID.', {
          at: 'topic', pkt: 'OrderPlaced · order 1042', ok: ['db', 'relay', 'topic'], kv: [['Delivery', 'at-least-once'], ['Order', 'per entity via session/partition key'], ['Event', 'thin event: IDs + key facts'], ['Versioning', 'schema version in envelope']],
        }),
        S('Subscribers react independently', 'FAN-OUT', 'Payment charges the card, Inventory reserves stock, Notifications sends the email. Each can fail, retry or deploy on its own schedule. The Orders API returned long ago — user latency does not include these steps.', {
          at: 'pay', pkt: 'charge · reserve · notify', ok: ['topic', 'pay', 'inv', 'notif'], kv: [['Coupling', 'temporal — subscribers can be offline'], ['Failure', 'each subscription retries + DLQ'], ['Saga', 'for multi-step consistency use a saga / process manager'], ['Observability', 'correlation ID across all events']],
          code: { title: 'Outbox publish (concept)', lang: 'SQL', text: `BEGIN TRAN;\nINSERT INTO Orders (Id, CustomerId, Total, Status)\nVALUES (1042, 42, 129.00, 'Placed');\nINSERT INTO Outbox (Id, Type, Payload, CreatedAt)\nVALUES (NEWID(), 'OrderPlaced', @payload, SYSUTCDATETIME());\nCOMMIT;\n-- relay: SELECT TOP (100) ... WHERE PublishedAt IS NULL` },
        }),
        S('Watch the trade-offs', 'RESULT', 'Eventual consistency means the UI must handle “payment pending”, and debugging needs distributed tracing (correlation IDs carried in messages). Keep events thin (IDs, not entire state) unless consumers truly need the data, and version schemas from day one.', {
          at: 'inv', pkt: 'reserve stock ✓', ok: ['relay', 'topic', 'pay', 'inv', 'notif'], kv: [['Pros', 'independent scaling, fault isolation, no call chains'], ['Cons', 'eventual consistency, harder debugging, duplicate handling'], ['Rule', 'one event = one business fact in the past tense']],
        }),
      ],
      q: Q('Why write the outbox row in the same transaction as the order instead of publishing to Service Bus directly after commit?', ['Publishing is slower in a transaction', 'If the publish fails after the commit, the event is lost forever; the outbox lets a relay retry until it is published', 'Service Bus cannot be called from APIs', 'Outbox is required for queues'], 1, 'The dual-write problem: two systems cannot be updated atomically. Writing the event to the DB in the same transaction and publishing from a relay gives reliable at-least-once delivery.'),
    },
  ],
};
