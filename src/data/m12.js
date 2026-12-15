import { N, E, Z, S, R, RQ, Q, SC, F, RG, bars, blocks, note } from './dsl.js';

export const m12 = {
  id: 'aks',
  title: 'Docker & Azure Kubernetes Service (AKS)',
  tone: 'violet',
  blurb: 'Images and containers, ACR, the Kubernetes control plane, pods and deployments, services and ingress, Azure CNI, node pools, persistent volumes, Helm, network policies, autoscaling, workload identity, private clusters and troubleshooting.',
  topics: [
    {
      title: 'Docker images and containers',
      hook: 'An image is a stack of read-only layers; a container is that image plus a thin writable layer. Build it, ship it, run it anywhere the same way.',
      engine: 'flow',
      tags: ['docker', 'images', 'containers'],
      nodes: [
        N('src', 'Dockerfile + source', 'terminal', 0, 1, 'app + base image'),
        N('img', 'Image', 'layers', 1, 1, 'read-only layers · tagged'),
        N('reg', 'Registry', 'storage', 2, 1, 'ACR · docker.io'),
        N('run', 'Container', 'app', 3, 1, 'image + writable layer'),
        N('vol', 'Volume', 'disk', 3, 2, 'data outlives the container'),
      ],
      edges: [E('src', 'img'), E('img', 'reg'), E('reg', 'run'), E('vol', 'run')],
      steps: [
        S('Build once: layers stack into an image', 'BUILD', 'Each Dockerfile instruction creates a layer. Layers are cached and shared between images: change only the app code and Docker rebuilds just the last layers.', {
          at: 'img', pkt: 'docker build -t orders:1.4 .', ok: ['src', 'img'], kv: [['Base layer', 'mcr.microsoft.com/dotnet/aspnet:8.0'], ['App layers', 'publish output · entrypoint'], ['Tag', 'orders:1.4 (immutable recommendation: use digests)'], ['Rule', 'order layers least → most frequently changed']],
        }),
        S('Push and pull the image', 'SHIP', 'The image is pushed to a registry (Azure Container Registry). Nodes pull it when the container starts. The same digest gives you the same bytes in dev, test and production.', {
          at: 'reg', pkt: 'docker push acrorders.azurecr.io/orders:1.4', ok: ['img', 'reg'], kv: [['Size', 'smaller = faster pulls'], ['Digest', 'sha256:… immutable identity'], ['Auth', 'docker login / acr pull with managed identity']],
        }),
        S('Run a container from the image', 'RUN', 'A container is the image layers with a thin writable layer on top. Write a file inside and it lives only in that container — delete the container and it is gone. Real data goes into volumes or external services.', {
          at: 'run', pkt: 'container orders-7f9c · running', ok: ['reg', 'run', 'vol'], kv: [['Writable layer', 'ephemeral — disappears with the container'], ['Ports', '-p 8080:80 publishes a port'], ['State', 'keep it in volumes / databases'], ['Day 2', 'prime the container with SIGTERM and graceful shutdown']],
          code: { title: 'Dockerfile (multi-stage)', lang: 'Dockerfile', text: `FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build\nWORKDIR /src\nCOPY . .\nRUN dotnet publish -c Release -o /app\n\nFROM mcr.microsoft.com/dotnet/aspnet:8.0\nWORKDIR /app\nCOPY --from=build /app .\nEXPOSE 8080\nENTRYPOINT ["dotnet", "orders.dll"]` },
        }),
      ],
      q: Q('Two containers run from the same image. One writes a file to /tmp inside the container. What does the other container see?', ['The same file, because they share the image', 'Nothing — each container has its own writable layer on top of the read-only image', 'The file appears after a restart', 'The image is updated'], 1, 'Image layers are read-only and shared; each container gets its own copy-on-write writable layer. Shared state belongs in volumes or external services.'),
    },
    {
      title: 'Azure Container Registry (ACR)',
      hook: 'Your private registry inside Azure. AKS pulls images using a managed identity — no passwords in Kubernetes secrets.',
      engine: 'flow',
      tags: ['acr', 'images', 'acrpull'],
      nodes: [
        N('ci', 'CI pipeline', 'pipeline', 0, 0, 'docker build · az acr build'),
        N('acr', 'Azure Container Registry', 'acr', 1, 1, 'acrorders.azurecr.io'),
        N('aks', 'AKS cluster', 'aks', 2, 1, 'kubelet pulls with AcrPull'),
        N('pod', 'Pod', 'pod', 3, 1, 'orders:1.4 running'),
        N('rep', 'Geo-replica', 'layers', 1, 2, 'East US replica'),
      ],
      edges: [E('ci', 'acr'), E('acr', 'aks'), E('aks', 'pod'), E('acr', 'rep')],
      steps: [
        S('Build and push to ACR', 'PUSH', 'ACR is a private registry on a managed Azure service. ACR Tasks can build images in Azure from source (no local Docker needed) — <code>az acr build</code> — or a CI pipeline pushes with <code>docker push</code>.', {
          at: 'acr', pkt: 'push acrorders.azurecr.io/orders:1.4', ok: ['ci', 'acr'], kv: [['Login server', 'acrorders.azurecr.io'], ['SKUs', 'Basic / Standard / Premium'], ['Extras', 'ACR Tasks, geo-replication, retention, scanning'], ['Auth', 'Entra ID, admin user off']],
          code: { title: 'Build in Azure, no local Docker', lang: 'Azure CLI', text: `az acr build --registry acrorders --image orders:1.4 .\n\naz aks update -n aks-prod -g rg-aks \\\n  --attach-acr acrorders`, hl: [1, 3] },
        }),
        S('AKS pulls with a managed identity', 'PULL', 'Attaching the ACR to AKS grants the cluster kubelet identity the <b>AcrPull</b> role. Nodes pull images with that identity; no imagePullSecret with a password is needed. Premium ACR adds geo-replicas so clusters in other regions pull locally.', {
          at: 'aks', pkt: 'pull orders:1.4 · AcrPull', ok: ['acr', 'aks', 'rep'], kv: [['Role', 'AcrPull on the registry'], ['Principal', 'AKS kubelet managed identity'], ['Geo-replica', 'pull from nearest region'], ['Alternative', 'imagePullSecret — avoid when possible']],
        }),
        S('The pod starts from the pulled image', 'RESULT', 'The kubelet pulls the exact digest and starts the container. For immutability, pin images by digest or enforce tags in admission policy; enable ACR retention to prune old untagged manifests.', {
          at: 'pod', pkt: 'orders:1.4 → running', ok: ['aks', 'pod', 'acr'], kv: [['Pull policy', 'IfNotPresent / Always (use digest for prod)'], ['Scanning', 'Defender for Containers on push'], ['Cleanup', 'acr purge / retention policy']],
        }),
      ],
      q: Q('An AKS cluster gets ImagePullBackOff for images in a private ACR that exist and are spelled correctly. What is the most likely missing piece?', ['A public IP on the ACR', 'The AKS kubelet identity lacks the AcrPull role on the registry', 'The pod needs a LoadBalancer service', 'The node pool is too small'], 1, 'The kubelet identity needs AcrPull (attach-acr) or an equivalent imagePullSecret. Without it the registry returns 401 and the kubelet reports ImagePullBackOff.'),
    },
    {
      title: 'Kubernetes control plane',
      hook: 'kubectl never talks to a node. It talks to the API server, and controllers reconcile the desired state you declared.',
      engine: 'flow',
      tags: ['kubernetes', 'control plane'],
      nodes: [
        N('kubectl', 'kubectl / CI', 'terminal', 0, 0, 'declares desired state'),
        N('api', 'API server', 'entra', 1, 1, 'authn · authz · admission'),
        N('etcd', 'etcd', 'db', 2, 0, 'cluster state · managed in AKS'),
        N('ctrl', 'Controller manager + scheduler', 'refresh', 2, 1, 'reconcile · place pods'),
        N('node', 'Node · kubelet', 'server', 2, 2, 'runs pods'),
      ],
      edges: [E('kubectl', 'api'), E('api', 'etcd'), E('ctrl', 'api'), E('api', 'node'), E('node', 'ctrl')],
      zones: [Z('AKS-MANAGED CONTROL PLANE (free)', 1, 0, 2, 1, 'violet')],
      steps: [
        S('Declare desired state at the API server', 'APPLY', 'kubectl authenticates to the API server (Entra ID in AKS), passes authorization and admission, and writes the object (Deployment: 3 replicas) into etcd. Nothing is scheduled yet.', {
          at: 'api', pkt: 'kubectl apply -f deploy.yaml', ok: ['kubectl', 'api', 'etcd'], kv: [['Auth', 'Entra ID token / client cert'], ['Admission', 'validating webhooks, policies'], ['Desired state', 'Deployment orders · replicas 3']],
        }),
        S('Controllers reconcile', 'RECONCILE', 'The Deployment controller notices the replica count differs from running pods and creates ReplicaSets/pods. The scheduler picks nodes with enough CPU/memory and writes the binding.', {
          at: 'ctrl', pkt: 'create 3 pods · bind to nodes', ok: ['api', 'etcd', 'ctrl'], kv: [['Pattern', 'control loop: observe → diff → act'], ['Scheduler', 'filters + scores nodes'], ['State', 'everything lives in etcd']],
        }),
        S('Kubelet makes it real', 'RUN', 'On each chosen node the kubelet pulls the image via containerd and starts the containers, then reports status back. In AKS the control plane (API server, etcd, scheduler) is run and scaled by Microsoft — you never SSH to it.', {
          at: 'node', pkt: 'pod orders-7f9c → Running', ok: ['node', 'api', 'ctrl'], kv: [['AKS-managed', 'API server, etcd, scheduler, controllers'], ['You manage', 'node pools, workloads, networking'], ['SLA', 'uptime SLA for API server (99.95% with standard tier)']],
          code: { title: 'Day-2 basics', lang: 'Bash', text: `az aks get-credentials -g rg-aks -n aks-prod\nkubectl get nodes\nkubectl get pods -A\nkubectl describe pod orders-7f9c-abcde\nkubectl logs deploy/orders --tail=100` },
        }),
      ],
      q: Q('Which control-plane component is the only one that talks to etcd?', ['kubelet', 'The API server', 'The scheduler directly', 'kubectl'], 1, 'All access to etcd goes through the API server; controllers and kubelets watch the API server rather than touching etcd.'),
    },
    {
      title: 'Pods, Deployments and StatefulSets',
      hook: 'A pod is the smallest deployable unit. A Deployment manages stateless replicas with rolling updates; a StatefulSet gives each replica a stable name and disk.',
      engine: 'flow',
      tags: ['pods', 'deployments', 'statefulsets'],
      nodes: [
        N('dep', 'Deployment orders', 'layers', 0, 0, 'template · replicas 3'),
        N('rs', 'ReplicaSet', 'layers', 1, 0, 'keeps 3 pods alive'),
        N('p1', 'Pod orders-a1', 'pod', 2, 0, 'Running'),
        N('p2', 'Pod orders-b2', 'pod', 2, 1, 'Running'),
        N('p3', 'Pod orders-c3', 'pod', 2, 2, 'CrashLoopBackOff → restarted'),
        N('sts', 'StatefulSet db', 'db', 0, 2, 'db-0, db-1 · own PVCs'),
      ],
      edges: [E('dep', 'rs'), E('rs', 'p1'), E('rs', 'p2'), E('rs', 'p3')],
      steps: [
        S('Deployments own ReplicaSets, ReplicaSets own Pods', 'CONCEPT', 'A Deployment describes desired state (image, replicas, strategy). It creates a ReplicaSet that keeps exactly N pods running. Delete a pod and the ReplicaSet immediately creates a replacement.', {
          at: 'rs', ok: ['dep', 'rs', 'p1', 'p2', 'p3'], kv: [['Deployment', 'orders · image orders:1.4'], ['Replicas', '3'], ['Strategy', 'RollingUpdate · maxSurge 25%, maxUnavailable 25%']],
        }),
        S('Rolling update creates a new ReplicaSet', 'ROLLOUT', 'Change the image to 1.5: Kubernetes creates a new ReplicaSet and slowly scales it up while scaling the old one down, keeping availability. If readiness probes fail, the rollout stalls; roll back with kubectl rollout undo.', {
          at: 'p1', pkt: 'orders:1.5 → rolling', ok: ['rs', 'p1', 'p2'], kv: [['New RS', 'orders:1.5 · scaled up gradually'], ['Old RS', 'orders:1.4 · kept for rollback'], ['Readiness probe', 'gates traffic until the pod is ready']],
          code: { title: 'Deployment + rollout', lang: 'YAML', text: `apiVersion: apps/v1\nkind: Deployment\nmetadata: { name: orders }\nspec:\n  replicas: 3\n  strategy: { type: RollingUpdate }\n  selector: { matchLabels: { app: orders } }\n  template:\n    metadata: { labels: { app: orders } }\n    spec:\n      containers:\n      - name: orders\n        image: acrorders.azurecr.io/orders:1.5\n        readinessProbe: { httpGet: { path: /healthz, port: 8080 } }\n        resources:\n          requests: { cpu: 100m, memory: 128Mi }\n          limits: { cpu: 500m, memory: 256Mi }` },
        }),
        S('Self-healing and stateful workloads', 'STATE', 'A crashed container (CrashLoopBackOff) is restarted with backoff on the same pod; a pod deleted by rolling update is replaced. For databases, StatefulSets give stable names (db-0, db-1), ordered startup and a PersistentVolumeClaim per replica.', {
          at: 'sts', pkt: 'db-0 · stable identity + PVC', ok: ['sts', 'dep', 'rs', 'p1', 'p3'], kv: [['Stateless', 'Deployment → any replica, any node, any time'], ['Stateful', 'StatefulSet → stable name, own storage, ordered'], ['Rule of thumb', 'databases via operators on StatefulSets, or managed Azure DBs']],
        }),
      ],
      q: Q('You delete a pod managed by a Deployment. What happens?', ['The Deployment is deleted too', 'The ReplicaSet notices the missing replica and creates a new pod', 'Traffic fails until you apply the YAML again', 'The pod is paused'], 1, 'Deployments continuously reconcile: the ReplicaSet replaces any missing pod so the desired replica count is maintained.'),
    },
    {
      title: 'Services and Ingress',
      hook: 'Pods are ephemeral and get new IPs. A Service gives a stable virtual IP in front of a pod set; Ingress routes external HTTP by host and path.',
      engine: 'bench',
      tags: ['services', 'ingress', 'networking'],
      nodes: [
        N('user', 'Internet client', 'user', 0, 0, 'https://shop.contoso.com/api'),
        N('ing', 'Ingress', 'appgw', 1, 0, 'AGIC / nginx / Gateway API'),
        N('svc', 'Service: ClusterIP', 'lb', 2, 0, 'orders-svc · 10.96.0.42:80'),
        N('p1', 'Pod orders-a1', 'pod', 3, 0, '10.244.1.5'),
        N('p2', 'Pod orders-b2', 'pod', 3, 2, '10.244.2.7'),
        N('lb', 'Service: LoadBalancer', 'lb', 1, 2, 'public IP for TCP/UDP'),
      ],
      edges: [E('user', 'ing'), E('ing', 'svc'), E('svc', 'p1'), E('svc', 'p2'), E('lb', 'p2')],
      steps: [
        S('A Service selects pods by label', 'CONCEPT', 'A ClusterIP Service gets a stable virtual IP and DNS name (orders-svc). It load-balances TCP/UDP to pods matching its label selector, tracking endpoints as pods come and go.', {
          at: 'svc', pkt: 'HTTPS /api/orders', ok: ['ing', 'svc', 'p1', 'p2'], kv: [['Type', 'ClusterIP (internal only)'], ['Selector', 'app=orders'], ['Port', '80 → targetPort 8080'], ['Endpoints', 'pod IPs updated automatically']],
        }),
        S('Ingress adds layer-7 routing', 'ROUTE', 'An Ingress controller (Application Gateway via AGIC, NGINX, or the Gateway API) watches Ingress resources and configures itself: host shop.contoso.com, path /api → orders-svc, TLS termination with the certificate from Key Vault.', {
          at: 'ing', pkt: 'shop.contoso.com/api → orders-svc', ok: ['user', 'ing', 'svc'], kv: [['Ingress class', 'azure/application-gateway (AGIC) or nginx'], ['Rules', 'host + path → service:port'], ['TLS', 'terminated at the ingress controller']],
          code: { title: 'Service + Ingress', lang: 'YAML', text: `apiVersion: v1\nkind: Service\nmetadata: { name: orders-svc }\nspec:\n  selector: { app: orders }\n  ports: [{ port: 80, targetPort: 8080 }]\n---\napiVersion: networking.k8s.io/v1\nkind: Ingress\nmetadata:\n  name: shop\n  annotations: { kubernetes.io/ingress.class: azure/application-gateway }\nspec:\n  tls: [{ hosts: [shop.contoso.com], secretName: shop-tls }]\n  rules:\n  - host: shop.contoso.com\n    http:\n      paths:\n      - path: /api\n        pathType: Prefix\n        backend: { service: { name: orders-svc, port: { number: 80 } } }` },
        }),
        S('External load balancers expose L4', 'EXPOSE', 'A Service of type LoadBalancer asks the cloud provider for a public IP (Azure Load Balancer, or an internal one with an annotation). That suits TCP/UDP protocols; for HTTP use Ingress so one IP fronts many hostnames.', {
          at: 'lb', pkt: 'TCP → pod', ok: ['lb', 'p2', 'svc'], kv: [['Type LoadBalancer', 'external or internal IP'], ['Annotation', 'service.beta.kubernetes.io/azure-load-balancer-internal'], ['Better for HTTP', 'Ingress / Gateway API']],
        }),
      ],
      q: Q('Why do pods in a Deployment not need to know each other’s IP addresses?', ['They share one IP', 'They talk through Services, which provide stable virtual IPs and DNS names and load-balance across the current pod endpoints', 'kube-proxy disables networking', 'Pods never change IPs'], 1, 'Services decouple clients from ephemeral pod IPs: a stable DNS name and virtual IP forward to whichever pods currently match the selector.'),
    },
    {
      title: 'Azure CNI networking',
      hook: 'Two ways to give pods IPs: flat VNet IPs from the Azure CNI, or an overlay managed inside the cluster. See where the pod IP comes from.',
      engine: 'bench',
      caseLabel: 'Azure CNI · pod IPs from the VNet',
      tags: ['cni', 'networking', 'pods'],
      nodes: [
        N('vnet', 'VNet 10.0.0.0/16', 'vnet', 0, 1, 'snet-aks 10.0.1.0/22'),
        N('node', 'Node · 10.0.1.4', 'server', 1, 1, 'VM in the subnet'),
        N('pod', 'Pod IP 10.0.1.17', 'pod', 2, 1, 'directly from snet-aks'),
        N('onprem', 'On-premises', 'onprem', 1, 2, 'routes 10.0.1.0/22'),
      ],
      edges: [E('vnet', 'node'), E('node', 'pod'), E('onprem', 'vnet')],
      steps: [
        S('Pods get first-class VNet IPs', 'CONCEPT', 'With Azure CNI, every pod receives an IP from the node’s subnet. Pods are addressable like VMs: VNet peers, on-premises routes and NSGs see the pod IP directly.', {
          at: 'pod', pkt: '10.0.1.17', ok: ['vnet', 'node', 'pod', 'onprem'], kv: [['Pod IP', 'from snet-aks (10.0.1.0/22)'], ['Node', 'IP forwarding enabled by the CNI'], ['Reachability', 'direct from VNet / on-premises'], ['Plan IP space', 'nodes × max pods per node']],
        }),
        S('Address-planning cost', 'WATCH OUT', 'The default dynamic allocation reserves a block per node from the subnet, which can exhaust a small subnet quickly. Azure CNI Overlay avoids this by giving pods IPs from a private CIDR that is not part of the VNet, while node IPs stay in the subnet.', {
          at: 'node', ok: ['vnet', 'node'], warn: ['vnet'], kv: [['Default', 'pod IPs consumed from the subnet'], ['Overlay', 'pod CIDR 10.244.0.0/16 inside cluster'], ['Choose', 'flat IPs for legacy/on-prem or NSG simplicity; overlay for IP efficiency']],
        }),
      ],
      cases: [
        {
          label: 'Azure CNI Overlay',
          hook: 'Pod IPs come from a cluster-private range; nodes stay in the VNet subnet.',
          steps: [
            S('Pods get overlay IPs', 'CONCEPT', 'Pods receive addresses from the overlay CIDR (for example 10.244.0.0/16), routed between nodes by the CNI. Node IPs come from the VNet subnet as before, so VNet IP consumption is small.', {
              at: 'pod', pkt: '10.244.1.9', ok: ['vnet', 'node', 'pod'], kv: [['Pod IP', '10.244.1.9 (overlay)'], ['Node IP', '10.0.1.4 (VNet subnet)'], ['VNet IPs', 'only nodes and services consume them'], ['Routing', 'pod-to-pod via node tunnels; pod-to-VM via SNAT']],
            }),
            S('Mixed connectivity, know the boundaries', 'WATCH OUT', 'Overlay pods can reach VNet and on-prem resources (SNATed for outside the cluster). The reverse — something in the VNet or on-prem connecting directly to a pod IP — needs a different design (ingress, LoadBalancer service, or flat CNI).', {
              at: 'onprem', pkt: 'on-prem → pod IP?', pktTone: 'warn', ok: ['vnet', 'node', 'pod'], warn: ['onprem'], kv: [['Egress from pods', 'works (SNAT)'], ['Inbound to pods', 'use Service/Ingress, not pod IP'], ['Choose overlay if', 'large clusters, tight VNet address space']],
            }),
          ],
        },
      ],
      q: Q('What is the main trade-off of Azure CNI Overlay compared with flat Azure CNI?', ['Overlay uses VNet IPs for pods', 'Overlay saves VNet address space because pods use a separate CIDR, at the cost of pod IPs not being directly routable from outside the cluster', 'Overlay disables network policies', 'Flat CNI needs no subnet'], 1, 'Overlay is IP-efficient and scalable; flat CNI makes pod IPs first-class VNet citizens for direct inbound routing.'),
    },
    {
      title: 'Node Pools',
      hook: 'One AKS cluster can mix node pools: a small system pool for Kubernetes components and separate user pools for workloads, spot VMs or GPUs.',
      engine: 'flow',
      tags: ['node pools', 'aks'],
      nodes: [
        N('cp', 'Control plane', 'vnet', 0, 0, 'managed by Azure · free'),
        N('sys', 'System pool', 'server', 1, 0, '2 × D2s_v5 · taint CriticalAddonsOnly'),
        N('web', 'User pool: web', 'server', 1, 1, 'autoscale 3–20 · Standard_D4s_v5'),
        N('batch', 'User pool: batch', 'server', 1, 2, 'Spot VMs · taint workload=batch'),
        N('gpu', 'User pool: gpu', 'server', 2, 2, 'NC-series · taint gpu=true'),
        N('pods', 'Workloads', 'pod', 2, 1, 'scheduled by request/limits + tolerations'),
      ],
      edges: [E('cp', 'sys'), E('cp', 'web'), E('cp', 'batch'), E('cp', 'gpu'), E('web', 'pods')],
      steps: [
        S('System pool runs the cluster add-ons', 'CONCEPT', 'Every AKS cluster needs at least one system node pool for CoreDNS, metrics-server, kube-proxy and other system pods. Taint it so application pods do not crowd it out; use at least 2–3 nodes for resilience.', {
          at: 'sys', ok: ['cp', 'sys'], kv: [['SKU', 'Standard_D2s_v5'], ['Taint', 'CriticalAddonsOnly=true:NoSchedule'], ['Minimum', '1 for dev, 3 across zones for prod']],
        }),
        S('User pools by workload shape', 'SCHEDULE', 'Add user node pools per workload: a web pool with autoscale (3–20 nodes), a Spot pool for interruptible batch jobs with a taint, a GPU pool for inference. Pods land on the pool whose taints they tolerate and whose resources fit.', {
          at: 'web', pkt: 'pod orders → web pool', ok: ['cp', 'sys', 'web', 'pods'], kv: [['Web', 'autoscale · zone-balanced'], ['Batch', 'Spot VMs · eviction tolerated'], ['GPU', 'taint gpu=true:NoSchedule + toleration'], ['Upgrade', 'surge or blue-green per pool']],
          code: { title: 'Add a user node pool', lang: 'Azure CLI', text: `az aks nodepool add -g rg-aks --cluster-name aks-prod \\\n  -n batch --mode User --priority Spot \\\n  --eviction-policy Delete --spot-max-price -1 \\\n  --node-count 2 --min-count 0 --max-count 20 \\\n  --enable-cluster-autoscaler \\\n  --node-taints workload=batch:NoSchedule \\\n  --labels workload=batch`, hl: [2, 3, 6, 7] },
        }),
        S('Isolation, upgrades and cost', 'RESULT', 'Node pools let you choose VM size, OS, zones and upgrade cadence per workload. Spot pools cut batch costs heavily; system pools stay small and stable. A node pool upgrade drains nodes one at a time (surge or max-unavailable).', {
          at: 'batch', ok: ['cp', 'sys', 'web', 'batch', 'gpu', 'pods'], kv: [['Spot', 'up to ~90% cheaper, can be evicted'], ['Zones', 'spread pool nodes across zones'], ['Upgrade control', 'per-pool settings'], ['Cordon/drain', 'kubectl drain during maintenance']],
        }),
      ],
      q: Q('A GPU workload keeps landing on regular web nodes or failing to schedule. What is the standard way to pin it to the GPU pool?', ['Give the pod more memory', 'Taint the GPU pool (e.g. gpu=true:NoSchedule) and add the matching toleration and nodeSelector/affinity to the GPU pods', 'Delete the web pool', 'Use a LoadBalancer service'], 1, 'Taints repel pods that do not tolerate them; a toleration plus node affinity (or nodeSelector on the pool label) lands GPU pods on the GPU pool.'),
    },
    {
      title: 'Persistent Volumes',
      hook: 'Containers are ephemeral; data is not. Follow a PersistentVolumeClaim from a pod to a StorageClass and the CSI driver that creates an Azure Disk or Files share.',
      engine: 'flow',
      tags: ['storage', 'pvc', 'csi'],
      nodes: [
        N('pod', 'Pod', 'pod', 0, 0, 'volumeMounts: /data'),
        N('pvc', 'PersistentVolumeClaim', 'layers', 1, 0, '10Gi · ReadWriteOnce'),
        N('sc', 'StorageClass', 'route', 1, 1, 'managed-csi · Premium SSD LRS'),
        N('pv', 'PersistentVolume', 'disk', 2, 0, 'Azure Disk · pvc-1a2b…'),
        N('csi', 'CSI driver', 'layers', 2, 1, 'azure-disk-csi / azurefile-csi'),
      ],
      edges: [E('pod', 'pvc'), E('pvc', 'sc'), E('sc', 'csi'), E('csi', 'pv'), E('pv', 'pod')],
      steps: [
        S('The pod asks for storage by claim', 'CLAIM', 'The pod references a PersistentVolumeClaim (not a disk). The PVC requests size, access mode and optionally a StorageClass. With a dynamic StorageClass, the cluster provisions a matching PersistentVolume automatically.', {
          at: 'pvc', ok: ['pod', 'pvc'], kv: [['Request', '10Gi · ReadWriteOnce'], ['StorageClass', 'managed-csi (default) or managed-csi-premium'], ['Access mode', 'RWO (one node) · RWX needs Azure Files'], ['Mount', '/data inside the container']],
        }),
        S('The CSI driver creates an Azure Disk', 'PROVISION', 'The Azure Disk CSI driver calls Azure to create a managed disk (Premium SSD by default in managed-csi-premium, zone-matched to the pod) and attaches it to the node. Azure Files CSI does the same with a file share for ReadWriteMany.', {
          at: 'pv', pkt: 'create + attach disk', ok: ['pvc', 'sc', 'csi', 'pv'], kv: [['Disk', 'Premium SSD LRS · zone-aligned'], ['Attach', 'to the node running the pod'], ['Reclaim policy', 'Delete (default) or Retain'], ['Snapshot', 'VolumeSnapshot CRDs for backups']],
          code: { title: 'PVC + mount', lang: 'YAML', text: `apiVersion: v1\nkind: PersistentVolumeClaim\nmetadata: { name: data }\nspec:\n  accessModes: [ ReadWriteOnce ]\n  storageClassName: managed-csi-premium\n  resources: { requests: { storage: 10Gi } }\n---\n# in the pod spec:\n#   volumes: [{ name: data, persistentVolumeClaim: { claimName: data } }]\n#   volumeMounts: [{ name: data, mountPath: /data }]` },
        }),
        S('State outlives the pod', 'RESULT', 'Delete the pod and the disk remains; a replacement pod reattaches the same PV. With a Deployment and RWO disks, scale carefully — every replica mounting the same RWO disk would fight for attachment. Use StatefulSets (one PVC per replica) or Azure Files for shared reads/writes.', {
          at: 'pod', pkt: '/data → persistent', ok: ['pod', 'pvc', 'pv'], kv: [['Delete pod', 'PV persists (reclaim policy applies on PVC delete)'], ['Replicas', 'StatefulSet volumeClaimTemplates for per-replica disks'], ['Shared', 'Azure Files RWX (SMB/NFS)'], ['Backup', 'Azure Backup for AKS / Velero']],
        }),
      ],
      q: Q('Which access mode and storage backend would you choose for three replicas that must read and write the same files?', ['ReadWriteOnce with Azure Disk', 'ReadWriteMany with Azure Files', 'ReadOnlyMany with local NVMe', 'No storage — use emptyDir'], 1, 'Azure Disk is ReadWriteOnce (one node). Shared files across pods need Azure Files, which supports ReadWriteMany via SMB or NFS.'),
    },
    {
      title: 'Helm charts',
      hook: 'Helm packages Kubernetes YAML into versioned, parameterised charts. Install, upgrade, and roll back releases like a package manager.',
      engine: 'flow',
      tags: ['helm', 'packaging'],
      nodes: [
        N('chart', 'Chart', 'layers', 0, 0, 'Chart.yaml · templates/ · values.yaml'),
        N('vals', 'values.yaml', 'terminal', 1, 0, 'replicaCount, image.tag, ingress'),
        N('render', 'helm template / install', 'refresh', 1, 1, 'renders manifests'),
        N('rel', 'Release revision 1', 'app', 2, 0, 'orders · rev 1 (1.4.0)'),
        N('rel2', 'Release revision 2', 'app', 2, 2, 'orders · rev 2 (1.5.0)'),
      ],
      edges: [E('chart', 'render'), E('vals', 'render'), E('render', 'rel'), E('render', 'rel2'), E('rel', 'rel2')],
      steps: [
        S('A chart is templates plus defaults', 'CONCEPT', 'A Helm chart is a directory: Chart.yaml (name, version, appVersion), templates/ with Go-templated Kubernetes manifests, and values.yaml with default parameters. Install it into a namespace as a named release (order in namespace prod).', {
          at: 'chart', ok: ['chart', 'vals'], kv: [['Chart.yaml', 'orders 1.2.0 · appVersion 1.5.0'], ['templates', 'deployment.yaml, service.yaml, ingress.yaml, _helpers.tpl'], ['values.yaml', 'replicaCount, image.repository/tag, resources']],
        }),
        S('Values render into manifests', 'RENDER', 'helm install merges values.yaml with your overrides (-f prod-values.yaml or --set) and renders the templates. This is the same mechanism helm template uses in CI to preview YAML before merging. When you use GitOps, the rendered or templated output is reconciled by the controller.', {
          at: 'render', pkt: 'helm upgrade --install orders ./chart -f prod.yaml', ok: ['chart', 'vals', 'render', 'rel'], kv: [['Override', 'image.tag=1.5.0, replicaCount=3'], ['Release', 'orders · namespace prod · revision 1'], ['Preview', 'helm template . -f prod.yaml | less']],
          code: { title: 'Helm workflow', lang: 'Bash', text: `helm template orders ./chart -f prod-values.yaml | less\nhelm upgrade --install orders ./chart \\\n  -n prod --create-namespace -f prod-values.yaml \\\n  --atomic --timeout 5m\nhelm history orders -n prod\nhelm rollback orders 1 -n prod` },
        }),
        S('Upgrades create revisions; rollback restores one', 'ROLLBACK', 'helm upgrade renders the chart with new values, applies the diff and records revision 2. If probes fail and --atomic is set, Helm rolls back automatically; later, helm rollback orders 1 restores the previous release.', {
          at: 'rel2', pkt: 'revision 2 · 1.5.0', ok: ['render', 'rel', 'rel2'], kv: [['Revisions', 'history with values, chart and manifest snapshots'], ['Atomic', 'auto-rollback on failed upgrade'], ['Values in Git', 'one file per environment, reviewed like code'], ['Secrets', 'never plain-text values — use Key Vault / secrets-store CSI']],
        }),
      ],
      q: Q('What does helm rollback do?', ['Deletes the namespace', 'Restores a previous release revision’s manifests and values as a new revision', 'Rebuilds all container images', 'Resets the cluster to factory defaults'], 1, 'Helm keeps release history; rollback re-applies a chosen prior revision (and records it as the newest revision).'),
    },
    {
      title: 'Kubernetes Network Policies',
      hook: 'By default every pod can talk to every pod. Network policies are an allow-list evaluated per pod — and the first policy that selects a pod isolates it.',
      engine: 'rules',
      tags: ['network policy', 'microsegmentation'],
      ruleSet: 'Egress policy · pod: api (default-deny egress + explicit allows)',
      intro: 'Pods are isolated by default once any NetworkPolicy selects them. Here pod <b>api</b> has a default-deny egress policy plus explicit allow rules. Egress traffic from api is checked against the rules in order; first match wins, otherwise the connection is <b>denied</b>. (AKS uses Calico or Azure NPM — same Kubernetes API.)',
      fields: [['to', 'Destination'], ['port', 'Port'], ['ns', 'Namespace']],
      rules: [
        R('AllowDb', 100, 'allow', 'egress: pod db:5432 in namespace data', (r) => r.to === 'db' && r.port === 5432 && r.ns === 'data'),
        R('AllowDns', 200, 'allow', 'egress: UDP/TCP 53 to kube-dns', (r) => r.to === 'kube-dns' && r.port === 53),
        R('AllowPayments', 300, 'allow', 'egress: pod payments:443 in namespace shop', (r) => r.to === 'payments' && r.port === 443 && r.ns === 'shop'),
      ],
      requests: [
        RQ('api → db (5432) for an order query', { to: 'db', port: 5432, ns: 'data' }, { tab: 'api → db :5432' }),
        RQ('api → kube-dns for name resolution', { to: 'kube-dns', port: 53, ns: 'kube-system' }, { tab: 'api → kube-dns :53' }),
        RQ('api → an external host on 443', { to: 'internet (203.0.113.50)', port: 443, ns: '—' }, { tab: 'api → internet :443' }),
        RQ('api → payments (443)', { to: 'payments', port: 443, ns: 'shop' }, { tab: 'api → payments :443' }),
      ],
      toggles: [
        { id: 'allow443', label: 'Add allow egress TCP 443 to 0.0.0.0/0', badge: 'you added this', rule: R('AllowHttpsInternet', 400, 'allow', 'egress: TCP 443 to any IP', (r) => r.port === 443) },
      ],
      code: { title: 'Default deny + allow DNS and DB', lang: 'YAML', text: `apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata: { name: api-egress, namespace: shop }\nspec:\n  podSelector: { matchLabels: { app: api } }\n  policyTypes: [ Egress ]\n  egress:\n  - to:\n    - podSelector: { matchLabels: { app: db } }\n      namespaceSelector: { matchLabels: { kubernetes.io/metadata.name: data } }\n    ports: [{ protocol: TCP, port: 5432 }]\n  - ports: [{ protocol: UDP, port: 53 }, { protocol: TCP, port: 53 }]` },
      q: Q('A NetworkPolicy selects pod api with policyTypes: [Egress] and one egress rule allowing traffic to pod db on 5432. What happens to other egress traffic from api?', ['It is allowed', 'It is denied — once a policy selects a pod for a direction, only listed traffic in that direction is allowed', 'Only DNS is allowed automatically', 'Nothing, because ingress is not filtered'], 1, 'Network policies are additive allow-lists. Selection flips the pod to default-deny for that direction; only allowed rules pass (so remember DNS!).'),
    },
    {
      title: 'Horizontal Pod Autoscaler',
      hook: 'HPA compares measured usage with your target and changes the replica count. Drag load and target to watch the desired-replica formula work.',
      engine: 'calc',
      tags: ['hpa', 'autoscaling'],
      controls: [
        RG('replicas', 'Current replicas', 1, 30, 1, 4),
        RG('cpu', 'Average CPU per pod at this load (%)', 10, 200, 5, 80, '%'),
        F('target', 'HPA target CPU utilisation', ['50', '60', '70', '80'], '60'),
        RG('max', 'maxReplicas', 1, 50, 1, 10),
      ],
      mission: {
        text: 'Bring CPU per pod down to about 60% (within ±10%) without exceeding maxReplicas = 12. Tune the load, target or max.',
        check: (v, out) => Math.abs(out.after - 60) <= 10 && v.max <= 12 && out.denied === false,
      },
      compute(v) {
        const target = Number(v.target);
        const desired = Math.ceil(v.replicas * (v.cpu / target));
        const clamped = Math.max(1, Math.min(v.max, desired));
        const after = Math.round(v.cpu * (v.replicas / clamped));
        const denied = desired > v.max;
        return {
          after, denied,
          stats: [
            { label: 'Desired replicas', value: desired, sub: `ceil(${v.replicas} × ${v.cpu}% ÷ ${target}%)` },
            { label: 'Actual replicas', value: clamped, sub: denied ? `capped at maxReplicas (${v.max})` : clamped < 1 ? 'floored at 1' : 'within [min, max]', tone: denied ? 'bad' : 'ok' },
            { label: 'CPU per pod after scale', value: `${after}%`, sub: Math.abs(after - target) <= 10 ? 'close to target' : after > target ? 'still above target' : 'comfortably below target', tone: Math.abs(after - target) <= 10 ? 'ok' : 'warn' },
            { label: 'HPA status', value: denied ? 'ScalingLimited' : desired === v.replicas ? 'Steady' : desired > v.replicas ? 'ScalingUp' : 'ScalingDown', sub: denied ? 'maxReplicas reached — load stays high' : 're-evaluated every 15 s (sync period)' },
          ],
          verdict: { ok: !denied && Math.abs(after - target) <= 15, title: denied ? 'Stuck at maxReplicas' : Math.abs(after - target) <= 10 ? 'Balanced' : 'Re-evaluate', text: denied ? 'Demand needs more pods than maxReplicas allows. Raise max (and make sure the cluster has capacity — that is the Cluster Autoscaler’s job) or reduce load.' : 'HPA formula: desiredReplicas = ceil(currentReplicas × currentMetric / targetMetric). It needs resource requests on pods to compute utilisation.' },
          vizHtml: bars([['CPU per pod now', v.cpu, 200, v.cpu > target ? 'bad' : 'ok', `${v.cpu}%`], ['CPU per pod after HPA', after, 200, Math.abs(after - target) <= 10 ? 'ok' : after > target ? 'warn' : 'info', `${after}%`], ['Replicas', clamped, Math.max(v.max, desired), denied ? 'bad' : 'info', `${clamped} / max ${v.max}`]]),
          inspNote: 'HPA scales pods. It cannot add nodes: if pods stay Pending, the Cluster Autoscaler (or node auto-provisioning) must add capacity.',
        };
      },
      explain: 'The Horizontal Pod Autoscaler watches metrics (CPU, memory, custom metrics, or external metrics like queue length) and periodically adjusts a Deployment/StatefulSet replica count: <code>desired = ceil(current × currentMetricValue / desiredMetricValue)</code>. For CPU utilisation to mean anything, every container needs <b>resource requests</b>. HPA has a tolerance (default 10%) to avoid thrashing and cool-down windows for scale-in. When pods cannot be scheduled because nodes are full, pair HPA with the Cluster Autoscaler.',
      code: { title: 'HPA on CPU', lang: 'YAML', text: `apiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nmetadata: { name: orders }\nspec:\n  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: orders }\n  minReplicas: 3\n  maxReplicas: 20\n  metrics:\n  - type: Resource\n    resource:\n      name: cpu\n      target: { type: Utilization, averageUtilization: 60 }\n  behavior:\n    scaleDown: { stabilizationWindowSeconds: 300 }` },
      q: Q('HPA reports "unknown" for CPU utilisation. What is the most common cause?', ['The cluster has no LoadBalancer', 'Containers lack CPU requests (or metrics-server is missing), so utilisation cannot be computed', 'maxReplicas is too low', 'The pods are stateless'], 1, 'CPU utilisation is measured relative to requests. Without requests the denominator is missing, and metrics-server (or the metrics adapter) must be installed.'),
    },
    {
      title: 'Cluster Autoscaler',
      hook: 'HPA creates pods; when nodes are full, the Cluster Autoscaler adds them. Simulate pending pods and watch node pools grow within limits.',
      engine: 'calc',
      tags: ['cluster autoscaler', 'nodes', 'scaling'],
      controls: [
        RG('pods', 'Pending pods (each needs 500m CPU)', 1, 120, 1, 14),
        F('node', 'Node size (allocatable CPU for pods)', [['Standard_D2s_v5', 2], ['Standard_D4s_v5', 4], ['Standard_D8s_v5', 8], ['Standard_D16s_v5', 16]], 'Standard_D4s_v5'),
        RG('current', 'Current nodes in pool', 1, 30, 1, 2),
        RG('max', 'Max nodes (autoscaler)', 1, 40, 1, 10),
      ],
      mission: {
        text: 'Make room for 24 pending pods (500m CPU each) without exceeding 8 nodes — and keep at least 1 node’s worth of spare CPU for bursts.',
        check: (v, out) => v.pods >= 24 && v.max <= 8 && out.ok && out.slackCpu >= Number(v.node === 'Standard_D2s_v5' ? 2 : v.node === 'Standard_D4s_v5' ? 4 : v.node === 'Standard_D8s_v5' ? 8 : 16),
      },
      compute(v) {
        const nodeCpu = Number(v.node === 'Standard_D2s_v5' ? 2 : v.node === 'Standard_D4s_v5' ? 4 : v.node === 'Standard_D8s_v5' ? 8 : 16);
        // ~ 90m CPU overhead per node for system daemons
        const usable = Math.max(0.5, nodeCpu - 0.9);
        const podsPerNode = Math.floor(usable / 0.5);
        const podsNeededNodes = Math.ceil(v.pods / podsPerNode);
        const targetNodes = Math.max(v.current, v.current + Math.max(0, podsNeededNodes - 0));
        // simplified: pending pods have no room today; autoscaler adds nodes to fit them
        const add = Math.ceil(v.pods / podsPerNode);
        const want = v.current + add;
        const nodes = Math.min(v.max, want);
        const capacityPods = Math.max(0, nodes - 0) * podsPerNode;
        // express capacity against pending pods only (conservative teaching model)
        const ok = nodes * podsPerNode >= v.pods;
        const slackCpu = nodes * usable - v.pods * 0.5;
        return {
          ok, slackCpu,
          stats: [
            { label: 'Allocatable per node', value: `${usable.toFixed(1)} vCPU`, sub: `${nodeCpu} vCPU − ~0.9 for daemons`, },
            { label: 'Pods per node', value: podsPerNode, sub: '500m CPU request each' },
            { label: 'Nodes needed', value: want, sub: `${v.current} existing + ${add} added`, tone: want > v.max ? 'bad' : 'ok' },
            { label: 'Nodes after scale', value: nodes, sub: want > v.max ? `capped at max (${v.max}) → pods stay Pending` : `slack ${slackCpu.toFixed(1)} vCPU`, tone: ok ? 'ok' : 'bad' },
          ],
          verdict: { ok, title: ok ? (slackCpu >= usable ? 'Room for a full node of burst' : 'Pending pods will schedule') : 'Autoscaler limited', text: ok ? 'The Cluster Autoscaler adds nodes (within max) when pods are unschedulable and removes under-used nodes after a cool-down (~10 min).' : 'Demand exceeds max nodes. Raise the max, use larger nodes, or reduce per-pod requests.' },
          vizHtml: bars([['Pods to place', v.pods, Math.max(v.pods, nodes * podsPerNode), ok ? 'ok' : 'bad', String(v.pods)], ['Pod slots after scale', nodes * podsPerNode, Math.max(v.pods, nodes * podsPerNode), 'info', String(nodes * podsPerNode)], ['Nodes', nodes, Math.max(v.max, want), want > v.max ? 'bad' : 'info', `${nodes} / max ${v.max}`]]),
          inspNote: 'Cluster Autoscaler reacts to unschedulable pods (scale up) and under-utilised nodes (scale down). It respects node pool min/max and your PodDisruptionBudgets.',
        };
      },
      explain: 'The Cluster Autoscaler watches for pods that cannot be scheduled because no node has enough allocatable CPU/memory. It adds nodes to the pool, within the pool’s min/max, and removes nodes that stay under-used for a cool-down period (pods are moved first, honouring PodDisruptionBudgets). It works per node pool and cooperates with HPA: HPA adds pods, the Cluster Autoscaler (or Karpenter-style node auto-provisioning) adds nodes. Keep requests realistic — the scheduler and autoscaler both rely on them.',
      q: Q('Pods stay Pending and the node pool is already at max node count. What does the Cluster Autoscaler do?', ['Deletes pods to free space', 'It cannot add more nodes: it reports the limit and pods remain Pending until max is raised, nodes are enlarged, or requests shrink', 'Adds nodes beyond max', 'Scales up the VM size automatically'], 1, 'Autoscaler honours max. Scale-up beyond it needs a config change (max nodes, larger SKU, more pools) or smaller pod requests.'),
    },
    {
      title: 'AKS Workload Identity',
      hook: 'Pods get their own Entra identity without storing secrets: a projected service-account token is exchanged for an Azure access token via federation.',
      engine: 'flow',
      tags: ['workload identity', 'entra', 'pods'],
      nodes: [
        N('pod', 'Pod', 'pod', 0, 0, 'serviceAccount: orders-sa'),
        N('sa', 'Kubernetes ServiceAccount', 'mi', 1, 0, 'annotated with client ID'),
        N('oidc', 'AKS OIDC issuer', 'entra', 1, 1, 'projected token → pod'),
        N('entra', 'Microsoft Entra ID', 'entra', 2, 1, 'federated credential exchange'),
        N('kv', 'Azure resource', 'kv', 2, 2, 'Key Vault / Storage / SQL'),
      ],
      edges: [E('pod', 'sa'), E('sa', 'oidc'), E('oidc', 'entra'), E('entra', 'kv'), E('pod', 'kv')],
      steps: [
        S('A service account is tied to an app registration', 'CONCEPT', 'Create a user-assigned managed identity (or app registration), give it the Azure role it needs (e.g. Key Vault Secrets User), and add a federated credential trusting the AKS OIDC issuer for a specific Kubernetes ServiceAccount (namespace + name).', {
          at: 'sa', ok: ['pod', 'sa', 'oidc'], kv: [['Identity', 'user-assigned MI · client ID'], ['Federated credential', 'issuer = AKS OIDC · subject = system:serviceaccount:shop:orders-sa'], ['Annotation', 'azure.workload.identity/client-id on the ServiceAccount'], ['Pod label', 'azure.workload.identity/use: "true"'], ],
        }),
        S('The pod gets a projected token', 'TOKEN', 'The webhook injects a projected service-account token into the pod (audience = the identity’s client ID) and sets environment variables. The pod never sees a client secret.', {
          at: 'oidc', pkt: 'projected SA token · aud=client-id', ok: ['pod', 'sa', 'oidc', 'entra'], kv: [['Token file', '/var/run/secrets/azure/tokens/azure-identity-token'], ['Audience', 'the user-assigned identity client ID'], ['Lifetime', 'short-lived, auto-rotated']],
        }),
        S('Exchange for an Entra access token', 'EXCHANGE', 'The Azure Identity SDK in the pod sends the projected token to Entra ID’s /token endpoint (client_assertion = the K8s token). Entra checks issuer, subject and audience against the federated credential and returns an access token.', {
          at: 'entra', pkt: 'K8s token → Entra token', ok: ['oidc', 'entra', 'sa'], kv: [['Exchange', 'client_credentials with federated assertion'], ['Checks', 'issuer · subject · audience'], ['Result', 'token for the Azure resource'], ],
        }),
        S('Call Azure as the workload identity', 'RESULT', 'The pod calls Key Vault with the token. Authorization is RBAC on the managed identity. No connection strings, no pod secrets — rotate permissions in Azure and the next token reflects it.', {
          at: 'kv', pkt: 'GET secret · Bearer token', ok: ['pod', 'entra', 'kv'], kv: [['AuthN', 'workload identity token'], ['AuthZ', 'RBAC role assignment on the identity'], ['Audit', 'Key Vault logs show the identity'], ['Alternative', 'secrets-store CSI driver mounts secrets as files']],
          code: { title: 'Wire workload identity', lang: 'Azure CLI', text: `az identity federated-credential create \\\n  --name k8s-orders-sa --identity-name id-orders \\\n  --resource-group rg-aks \\\n  --issuer "$OIDC_ISSUER" \\\n  --subject system:serviceaccount:shop:orders-sa \\\n  --audience api://AzureADTokenExchange` },
        }),
      ],
      q: Q('What does the federated credential on the managed identity trust?', ['Any pod in the cluster', 'Tokens from the AKS OIDC issuer whose subject is exactly the chosen namespace/service-account', 'The kubelet’s client certificate', 'A shared client secret'], 1, 'The federated credential pins issuer + subject + audience, so only that Kubernetes ServiceAccount’s projected tokens can exchange for Azure tokens.'),
    },
    {
      title: 'Private AKS clusters',
      hook: 'No public API server endpoint. The control plane is reachable only through a private endpoint inside your VNet — so you need a network path to manage it.',
      engine: 'bench',
      tags: ['private cluster', 'aks', 'security'],
      nodes: [
        N('admin', 'Admin workstation', 'user', 0, 0, 'in jumpbox subnet / VPN'),
        N('pe', 'Private endpoint', 'pe', 1, 0, '10.0.0.10 · API server'),
        N('api', 'AKS API server', 'vnet', 2, 0, 'private · no public FQDN'),
        N('dns', 'privatelink.azure.com zone', 'dns', 1, 1, 'private A record 10.0.0.10'),
        N('nodes', 'Node pool', 'server', 2, 2, 'outbound via NAT / firewall'),
      ],
      edges: [E('admin', 'pe'), E('pe', 'api'), E('admin', 'dns'), E('dns', 'pe'), E('api', 'nodes')],
      steps: [
        S('The API server has a private IP only', 'CONCEPT', 'A private cluster makes the API server accessible only through a private endpoint (10.0.0.10) in your VNet, optionally also via the AKS private FQDN and a private DNS zone. There is no public endpoint.', {
          at: 'api', ok: ['pe', 'api', 'dns'], kv: [['API server', 'private endpoint 10.0.0.10'], ['DNS', 'privatelink.<region>.azmk8s.io → 10.0.0.10'], ['Public endpoint', 'disabled']],
        }),
        S('Admins need a network path and DNS', 'ACCESS', 'kubectl on an admin workstation resolves the cluster FQDN to 10.0.0.10 through the linked private DNS zone, and needs IP connectivity via VPN/ER, VNet peering or a jumpbox. The same goes for your CI/CD agents — self-hosted runners inside the network or Azure DevOps managed DevOps pools.', {
          at: 'admin', pkt: 'kubectl → 10.0.0.10:443', ok: ['admin', 'pe', 'dns', 'api'], kv: [['Path', 'VPN / ExpressRoute / jumpbox'], ['DNS', 'zone linked to the admin VNet'], ['CI runners', 'must be inside the network'], ['Normal', 'API server can be public with authorized IP ranges as a middle ground']],
        }),
        S('Nodes still need outbound connectivity', 'WATCH OUT', 'Private API server does not mean no outbound needs. Nodes pull images, reach the metadata and monitoring endpoints, and update. Use a NAT Gateway / Azure Firewall (user-defined route) for controlled egress.', {
          at: 'nodes', pkt: 'egress: images · monitoring → firewall', ok: ['api', 'nodes'], kv: [['Outbound', 'NAT Gateway or firewall egress'], ['Image pull', 'ACR private endpoint or peering'], ['Troubleshoot', 'kubectl from a VM in the VNet / run command with private access']],
        }),
      ],
      q: Q('kubectl times out for an admin whose laptop is on the corporate network, while the private cluster works for pods. What is the most likely gap?', ['The cluster is unhealthy', 'No network path and/or DNS to the private endpoint from the admin network (VPN, peering, or private DNS zone link missing)', 'The node pool is too small', 'The ACR is in another region'], 1, 'Private clusters need a route to the private endpoint IP plus the private DNS record resolving the cluster FQDN. Check VPN/peering and the privatelink zone link first.'),
    },
    {
      title: 'Kubernetes troubleshooting',
      hook: 'Three pods in trouble: CrashLoopBackOff, ImagePullBackOff, Pending. Read the events and pick the root cause.',
      engine: 'quiz',
      tags: ['troubleshooting', 'aks', 'pods'],
      scenarios: [
        SC('CrashLoopBackOff after a config change',
          'A Deployment’s pods restart every 20 seconds and show CrashLoopBackOff. kubectl describe pod shows the container exited with code 1. Logs show “FATAL: required environment variable DB_HOST is missing”. What is the cause?',
          ['The node is out of memory', 'The container starts, the app fails on missing configuration and exits; Kubernetes restarts it with backoff — fix the ConfigMap/Secret or env reference', 'The image tag does not exist', 'The readiness probe is too strict'],
          1, 'Exit code 1 with an application error in logs is a configuration or code problem. Check kubectl logs --previous, envFrom/configMapKeyRef names, and Secret keys. If the pod cannot start at all, you see ContainerCreating or CreateContainerConfigError instead.',
          { facts: [['Status', 'CrashLoopBackOff'], ['Restarts', 'every 20 s'], ['Logs', 'missing DB_HOST']], tab: 'CrashLoopBackOff' }),
        SC('ImagePullBackOff on one node pool only',
          'After adding a new node pool in another region (availability zone) of the same cluster, new pods stay in ImagePullBackOff pulling from acrorders.azurecr.io. Older pods are fine. What do you check first?',
          ['Whether the ACR firewall/network or the kubelet identity permission prevents pulls from the new pool (AcrPull role assignment, private endpoint/peering, DNS)', 'Whether the pods have CPU limits', 'The readiness probe path', 'The Service type'], 0, 'ImagePullBackOff means the kubelet cannot pull. Check the exact error in kubectl describe pod: DNS failure, 401 unauthorized (AcrPull missing on the kubelet identity), or timeout (ACR firewall/private endpoint not reachable from the new subnet/region).',
          { facts: [['Status', 'ImagePullBackOff'], ['Only new pool', 'affected'], ['Registry', 'private ACR']], tab: 'ImagePullBackOff' }),
        SC('Pending: 0/6 nodes are available',
          'A new Deployment with pods requesting 8 CPU and 32Gi memory stays Pending. kubectl describe pod shows “0/6 nodes are available: insufficient cpu, insufficient memory”. What is the correct fix?',
          ['Increase the Deployment replicas', 'Either add a node pool sized for the request (and let Cluster Autoscaler add nodes) or lower the requests to what the app actually needs', 'Change the Service to LoadBalancer', 'Set imagePullPolicy: Always'], 1, 'Pending with insufficient resources means no node fits the pod request. Pools of smaller nodes cannot satisfy 8 CPU/32Gi in one pod. Match requests to real usage and provide a pool with enough capacity (autoscaler on).',
          { facts: [['Status', 'Pending'], ['Events', 'insufficient cpu/memory'], ['Request', '8 CPU · 32Gi per pod']], tab: 'Pending — unschedulable' }),
      ],
    },
  ],
};
