import { N, E, Z, S, Q, SC } from './dsl.js';

export const m10 = {
  id: 'keyvault',
  title: 'Azure Key Vault & Cryptography',
  tone: 'green',
  blurb: 'Secrets, keys and certificates; CMK vs PMK; HSM; key rotation; certificate lifecycle; RBAC vs access policies; soft delete and purge protection; disk encryption sets and managed identity integration.',
  topics: [
    {
      title: 'Secrets, keys and certificates',
      hook: 'Three kinds of objects, one vault. See how an app fetches each one with its managed identity and why the vault is not a database.',
      engine: 'flow',
      tags: ['key vault', 'secrets', 'keys', 'certificates'],
      nodes: [
        N('app', 'App Service', 'app', 0, 1, 'managed identity'),
        N('kv', 'Key Vault', 'kv', 1, 1, 'kv-prod · RBAC'),
        N('sec', 'Secrets', 'secret', 2, 0, 'SQL password · API key'),
        N('key', 'Keys', 'key', 2, 1, 'RSA / EC · wrap & sign'),
        N('cert', 'Certificates', 'cert', 2, 2, 'TLS certs · lifecycle'),
      ],
      edges: [E('app', 'kv'), E('kv', 'sec'), E('kv', 'key'), E('kv', 'cert')],
      steps: [
        S('A secret is a blob you fetch', 'SECRET', 'Secrets hold short sensitive strings: connection strings, API keys, passwords. They are versioned, audited and access-controlled — the app fetches one at runtime instead of reading it from config or source code.', {
          at: 'sec', pkt: 'GET secret SqlPassword', ok: ['app', 'kv', 'sec'], kv: [['Example', 'SqlPassword · version 3'], ['Role needed', 'Key Vault Secrets User'], ['Returned as', 'value + version + content type']],
        }),
        S('A key is used by the vault, not read', 'KEY', 'Keys are cryptographic keys managed inside Key Vault (RSA, EC). The private key never leaves the vault: callers ask the vault to wrap, unwrap, sign or verify — ideal for encryption-at-rest and signing.', {
          at: 'key', pkt: 'wrap key · RSA-OAEP', ok: ['app', 'kv', 'key'], kv: [['Operations', 'encrypt, decrypt, wrapKey, unwrapKey, sign, verify'], ['Role needed', 'Key Vault Crypto User'], ['Private key', 'never exported (non-exportable)']],
        }),
        S('A certificate bundles key + identity', 'CERT', 'Certificates are X.509 objects composed of a public key, a private key and policy metadata. Key Vault can issue them from an integrated CA (DigiCert, GlobalSign), import PFX/PEM files, and renew them automatically.', {
          at: 'cert', pkt: 'GET certificate · PFX', ok: ['app', 'kv', 'cert'], kv: [['Issuer', 'DigiCert / GlobalSign / self-signed'], ['Renewal', 'auto at configured lifetime %'], ['Role needed', 'Key Vault Secrets User (to read PFX) or cert officer to manage']],
          code: { title: 'Store and read a secret', lang: 'Azure CLI', text: `az keyvault secret set --vault-name kv-prod \\\n  --name SqlPassword --value "$(openssl rand -base64 24)"\n\naz role assignment create --assignee-object-id $APP_MI_ID \\\n  --assignee-principal-type ServicePrincipal \\\n  --role "Key Vault Secrets User" \\\n  --scope $KV_ID`, hl: [1, 5] },
        }),
        S('The vault enforces who and from where', 'POLICY', 'Access needs both an authorized identity (RBAC or access policy) and network reachability. With the firewall set to “Allow public access from all networks: Disabled”, only private endpoints or listed networks can reach the vault.', {
          at: 'kv', ok: ['app', 'kv', 'sec', 'key', 'cert'], kv: [['Data-plane auth', 'Entra ID + RBAC'], ['Network', 'private endpoint recommended'], ['Audit', 'every secret/key operation logged in diagnostic logs']],
        }),
      ],
      q: Q('An app needs to encrypt data with a key that must never leave the vault. Which Key Vault object and operation fit?', ['A secret containing the key; GET it and encrypt locally', 'A key object; call wrapKey / encrypt on the vault so the private key never leaves', 'A certificate; export the private key', 'Any object — the vault does not store keys'], 1, 'Key objects perform cryptographic operations inside the vault. The private key is non-exportable, so the caller never sees it.'),
    },
    {
      title: 'Customer-Managed Keys (CMK)',
      hook: 'With CMK, you own the key that protects your data. Disable it and the data becomes unreadable — that is the point of the “kill switch”.',
      engine: 'flow',
      tags: ['cmk', 'envelope encryption'],
      nodes: [
        N('data', 'Storage / SQL / Disk', 'storage', 0, 1, 'data encrypted with a DEK'),
        N('dek', 'Data encryption key', 'key', 1, 1, 'AES-256 · wrapped by KEK'),
        N('kv', 'Key Vault / Managed HSM', 'kv', 2, 1, 'customer-managed key (KEK)'),
        N('ident', 'Managed identity', 'mi', 2, 0, 'wrap / unwrap permission'),
        N('ops', 'Key disabled', 'stop', 2, 2, 'kill switch'),
      ],
      edges: [E('data', 'dek'), E('dek', 'kv'), E('ident', 'kv'), E('kv', 'ops')],
      steps: [
        S('Envelope encryption: DEK + KEK', 'CONCEPT', 'The service encrypts your data with a data encryption key (DEK). That DEK is itself encrypted (wrapped) by your customer-managed key (KEK) in Key Vault or Managed HSM. Your key never touches the data directly.', {
          at: 'dek', ok: ['data', 'dek'], kv: [['DEK', 'generated by the service, per resource/volume'], ['KEK', 'yours · RSA 2048/3072/4096 or EC'], ['Store', 'Key Vault or Managed HSM']],
        }),
        S('The service unwraps the DEK to read data', 'UNWRAP', 'To access the data, the service authenticates with its managed identity and calls Key Vault to unwrap the DEK. If the key is enabled, the DEK is recovered and the operation proceeds.', {
          at: 'kv', pkt: 'unwrapKey · managed identity', ok: ['data', 'dek', 'kv', 'ident'], kv: [['Identity', 'system- or user-assigned MI on the resource'], ['Permission', 'wrapKey + unwrapKey (Key Vault Crypto Service Encryption User)'], ['Caching', 'DEK cached briefly for performance']],
          code: { title: 'CMK for a storage account', lang: 'Azure CLI', text: `az storage account update -g rg-app -n stappprod \\\n  --encryption-key-source Microsoft.KeyVault \\\n  --encryption-key-vault https://kv-prod.vault.azure.net \\\n  --encryption-key-name cmk-storage \\\n  --identity-type UserAssigned --user-identity-id $UAMI_ID\n\naz keyvault set-policy --name kv-prod \\\n  --object-id $UAMI_PRINCIPAL --key-permissions get wrapKey unwrapKey`, hl: [2, 3, 4] },
        }),
        S('Disable the key: the kill switch', 'KILL SWITCH', 'If the key is disabled (or the identity loses permission, or the key is deleted), the service can no longer unwrap the DEK. Every read and write fails until the key is restored or re-enabled. Compliance teams love this; operations teams must monitor key health.', {
          at: 'ops', pkt: 'data access → unavailable', pktTone: 'bad', bad: ['ops'], ok: ['data', 'dek', 'kv'], off: ['ident'], callout: { at: 'kv', text: 'key disabled → data sealed', tone: 'bad' }, kv: [['Symptom', '403 KeyVaultAccessForbidden / vault key disabled'], ['Recovery', 're-enable key or restore key version'], ['Guardrail', 'purge protection + soft delete + alerting']],
        }),
        S('Scope and rotation', 'RESULT', 'CMK can be set per storage account, per SQL server, per disk encryption set (which covers many disks) or per vault-scoped resource. Rotate by creating a new key version and updating the resource — or let automatic rotation update the versionless key reference.', {
          at: 'kv', ok: ['data', 'dek', 'kv', 'ident'], kv: [['Scopes', 'storage account · SQL server · disk encryption set · AKS disk'], ['Rotation', 'new key version + rewrap'], ['Use CMK when', 'regulation, BYOK, kill switch required']],
        }),
      ],
      q: Q('What happens to a storage account encrypted with CMK when the Key Vault key is disabled?', ['New writes fail but reads continue from cache forever', 'Both reads and writes fail until the key is re-enabled — the data is sealed', 'The account automatically switches to Microsoft-managed keys', 'Only metadata is affected'], 1, 'The key wraps the account’s data encryption key. Without unwrap access, the DEK cannot be recovered and data operations fail.'),
    },
    {
      title: 'Platform-Managed Keys (PMK)',
      hook: 'The default: Microsoft creates, rotates and protects the keys. When is that enough — and when does an auditor ask for CMK instead?',
      engine: 'quiz',
      tags: ['pmk', 'encryption', 'keys'],
      scenarios: [
        SC('A startup launching its first product',
          'A five-person startup runs a web app with Azure SQL and Blob Storage. No regulatory requirement mentions keys. Which encryption key option should they start with?',
          ['Platform-managed keys (default)', 'Customer-managed keys in a Managed HSM', 'Bring your own key from on-premises HSM', 'Disable encryption at rest'], 0, 'PMK is on by default with zero operational overhead: Microsoft manages creation, rotation and protection. Move to CMK when compliance, contractual or kill-switch requirements appear.',
          { facts: [['Workload', 'web + SQL + Blob'], ['Regulation', 'none specific'], ['Team size', '5']], tab: 'Early-stage startup' }),
        SC('A regulator asks for proof of key custody',
          'A bank’s auditor requires that the bank controls the lifecycle of the keys protecting customer data, including the ability to revoke access at will. What is required?',
          ['Platform-managed keys', 'Customer-managed keys in Key Vault or Managed HSM with purge protection', 'Double encryption with PMK only', 'HTTPS only'], 1, 'Key custody and a revocable kill switch require CMK (preferably in Managed HSM for FIPS 140-2 Level 3). PMK means Microsoft manages the keys.',
          { facts: [['Auditor', 'key lifecycle control'], ['Needs', 'revoke access at will'], ['Sector', 'banking']], tab: 'Regulated bank' }),
        SC('Infrastructure encryption checkbox',
          'A team already uses CMK and ticks “Enable infrastructure encryption (double encryption)” on the storage account. What does that add?',
          ['Nothing — it is a cosmetic option', 'A second independent layer of platform-managed encryption on top of the customer-managed layer', 'It replaces the need for Key Vault', 'It encrypts only the metadata'], 1, 'Infrastructure encryption applies two independent encryption algorithms and key hierarchies (CMK layer + platform layer). It must be enabled at account creation.',
          { facts: [['Current', 'CMK enabled'], ['New option', 'infrastructure encryption'], ['Effect', 'two layers, two key sets']], tab: 'Double encryption' }),
      ],
    },
    {
      title: 'Hardware Security Modules (HSM)',
      hook: 'A Managed HSM is a FIPS 140-2 Level 3 validated device pool for your keys. Compare it with standard Key Vault (software-protected keys) and watch a key stay inside the boundary.',
      engine: 'flow',
      tags: ['hsm', 'managed hsm', 'fips'],
      nodes: [
        N('app', 'Workload', 'app', 0, 1, 'managed identity'),
        N('hsm', 'Azure Managed HSM', 'hsm', 1, 1, 'FIPS 140-2 Level 3 · single-tenant'),
        N('key', 'Key inside HSM', 'key', 2, 1, 'never leaves in plaintext'),
        N('crypto', 'Crypto ops', 'bolt', 2, 0, 'sign · unwrap · encrypt'),
        N('byok', 'BYOK / key custody', 'shield', 2, 2, 'import or generate in HSM'),
      ],
      edges: [E('app', 'hsm'), E('hsm', 'key'), E('key', 'crypto'), E('key', 'byok')],
      steps: [
        S('Standard Key Vault: software-protected by default', 'CONCEPT', 'A standard Key Vault can hold keys protected in software (validated FIPS 140-2 Level 1) or, in the Premium tier, HSM-protected keys on shared, multi-tenant HSM hardware (Level 2). Single-tenant Level 3 needs Azure Managed HSM.', {
          at: 'hsm', ok: ['hsm', 'key'], kv: [['Standard', 'software keys · FIPS 140-2 L1'], ['Premium', 'HSM-backed keys · L2, shared hardware'], ['Managed HSM', 'single-tenant HSM pool · FIPS 140-2 L3']],
        }),
        S('Keys are generated and used inside the boundary', 'CRYPTO', 'When the workload signs or unwraps, the request is processed by the HSM; the key material never appears in plaintext outside it. Only the operation result (signature, unwrapped DEK) leaves.', {
          at: 'crypto', pkt: 'sign(digest) → signature', ok: ['app', 'hsm', 'key', 'crypto'], kv: [['Boundary', 'HSM security world'], ['Exported', 'operation results only'], ['Non-exportable', 'default']],
          code: { title: 'Create a Managed HSM key', lang: 'Azure CLI', text: `az keyvault create --hsm-name hsm-contoso \\\n  -l westeurope --administrators $ADMIN_OID\n\naz keyvault key create --hsm-name hsm-contoso \\\n  -n cmk-sql --kty RSA-HSM --size 3072\n\naz keyvault role assignment create --hsm-name hsm-contoso \\\n  --role "Managed HSM Crypto Service Encryption User" \\\n  --assignee $SQL_MI_PRINCIPAL \\\n  --scope /keys/cmk-sql`, hl: [1, 4, 7] },
        }),
        S('Bring your own key, keep custody', 'BYOK', 'With BYOK you generate the key in your own HSM and import it into Managed HSM — Key Vault never sees an unencrypted copy. The pool is single-tenant, and security domain recovery lets you restore the HSM only if you keep the recovery shares.', {
          at: 'byok', ok: ['hsm', 'key', 'byok'], kv: [['Custody', 'you generate, HSM stores'], ['Security domain', 'download and store recovery shares offline (≥3)'], ['Use when', 'sovereign / financial key custody mandates']],
        }),
        S('Cost and operational weight', 'WATCH OUT', 'Managed HSM is priced per hour of a dedicated pool (not per key), with throughput limits per pool. Most workloads are fine with standard Key Vault + Premium HSM-backed keys; choose Managed HSM when Level 3, single-tenancy or BYOK custody is mandatory.', {
          at: 'hsm', ok: ['hsm'], kv: [['Cost model', 'per pool-hour'], ['HA', 'pool spans zones automatically'], ['Right-sizing', 'one pool can host keys for many resources']],
        }),
      ],
      q: Q('Which Key Vault option provides single-tenant FIPS 140-2 Level 3 HSM protection?', ['Key Vault Standard', 'Key Vault Premium', 'Azure Managed HSM', 'Storage Service Encryption'], 2, 'Azure Managed HSM is a single-tenant, FIPS 140-2 Level 3 validated HSM pool. Key Vault Premium uses shared multi-tenant HSMs (Level 2).'),
    },
    {
      title: 'Key rotation',
      hook: 'Rotate keys on a schedule without breaking anything. Watch a rotation policy create version 2 while apps keep using a versionless key identifier.',
      engine: 'flow',
      tags: ['rotation', 'key versions'],
      nodes: [
        N('kv', 'Key Vault key', 'key', 0, 1, 'cmk-storage'),
        N('v1', 'Version 1', 'layers', 1, 0, 'created Jan · default'),
        N('v2', 'Version 2', 'layers', 1, 2, 'rotated Apr · new'),
        N('app', 'Consumers', 'app', 2, 1, 'use versionless key ID'),
        N('pol', 'Rotation policy', 'clock', 1, 1, 'every 90 days · auto'),
      ],
      edges: [E('kv', 'v1'), E('kv', 'v2'), E('kv', 'app'), E('pol', 'kv')],
      steps: [
        S('A versionless key ID always means the latest', 'CONCEPT', 'Keys have versions. Applications and services reference the key by name without a version (…/keys/cmk-storage), so when a new version is created they automatically use it. Pinning a version is possible but freezes you to that key.', {
          at: 'v1', ok: ['kv', 'v1', 'app'], kv: [['Versionless', '/keys/cmk-storage → latest enabled'], ['Pinned', '/keys/cmk-storage/abc123 → frozen version'], ['Best practice', 'versionless for encryption keys']],
        }),
        S('A rotation policy creates version 2', 'ROTATE', 'The rotation policy triggers automatically (for example every 90 days, 7 days before expiry for certificates backing a key). A new key version is generated from the same key type and size.', {
          at: 'v2', pkt: 'new version generated', ok: ['kv', 'v2', 'pol'], badges: { v2: 'now the latest version' }, kv: [['Policy', 'rotate every 90 days'], ['Events', '30 days before expiry notification'], ['Cost', 'no downtime']],
          code: { title: 'Rotation policy', lang: 'Azure CLI', text: `az keyvault key rotation-policy update \\\n  --vault-name kv-prod -n cmk-storage \\\n  --value '{\n    "lifetimeActions": [\n      { "trigger": { "timeBeforeExpiry": "P30D" }, "action": { "type": "Rotate" } }\n    ],\n    "attributes": { "expiryTime": "P90D" }\n  }'`, hl: [4, 5] },
        }),
        S('Consumers pick up the new version', 'RESULT', 'Services that reference the versionless key (Key Vault-backed storage, SQL TDE with auto-rotation, disks) encrypt new data with version 2 and unwrap older data with older versions that are still enabled. Old versions stay available until you disable them.', {
          at: 'app', pkt: 'unwrapKey → version 2', ok: ['kv', 'v2', 'app'], kv: [['Old data', 'still decrypts with v1'], ['New data', 'encrypted under v2'], ['Clean-up', 'disable v1 once rewrap is complete']],
        }),
        S('Rotation is not re-encryption', 'WATCH OUT', 'Rotating the key version does not instantly re-encrypt every blob. The service rewraps the DEK or re-encrypts lazily. For services with explicit re-encryption APIs (SQL TDE, storage account key rewrap), trigger it and monitor completions; for secrets and certificates, remember apps cache them.', {
          at: 'kv', ok: ['kv', 'v1', 'v2'], warn: ['v1'], kv: [['Secrets', 'apps may cache; use Key Vault references / refresh'], ['Certificates', 'rotate 30–60 days early'], ['Alert on', 'key near expiry with no rotation']],
        }),
      ],
      q: Q('Why should services reference a Key Vault key by name without a version?', ['Versioned IDs are not supported', 'Versionless references resolve to the latest enabled version, so rotation is picked up without redeploying', 'It makes the key exportable', 'It disables caching'], 1, 'Versionless key IDs follow rotation automatically. Pin a version only when you explicitly need to freeze behaviour.'),
    },
    {
      title: 'Certificate lifecycle management',
      hook: 'Certificates expire — usually at 2 a.m. Key Vault can issue, renew and rotate them for you. Follow a certificate from issue to auto-renewal.',
      engine: 'flow',
      tags: ['certificates', 'tls', 'renewal'],
      nodes: [
        N('ca', 'Integrated CA', 'cert', 0, 0, 'DigiCert · GlobalSign'),
        N('kv', 'Key Vault certificate', 'cert', 1, 1, 'policy · lifetime 80% renewal'),
        N('app', 'App Service / AGW', 'app', 2, 1, 'managed identity pulls cert'),
        N('user', 'HTTPS clients', 'user', 2, 2, 'valid TLS certificate'),
        N('alert', 'Expiry alerts', 'clock', 1, 2, 'Event Grid · 30 days before'),
      ],
      edges: [E('ca', 'kv'), E('kv', 'app'), E('app', 'user'), E('kv', 'alert')],
      steps: [
        S('A certificate object has a policy', 'CONCEPT', 'Every Key Vault certificate has an issuer (integrated CA, self-signed or imported) and a policy: subject, SAN names, key type, validity, key usage and the renewal trigger (for example 80% of lifetime or 30 days before expiry).', {
          at: 'kv', ok: ['kv', 'ca'], kv: [['Issuer', 'DigiCert (integrated)'], ['Subject / SAN', 'shop.contoso.com'], ['Validity', '12 months'], ['Renewal', 'at 80% lifetime'], ['Key type', 'RSA 2048 or EC P-256']],
        }),
        S('The certificate is issued and stored as versions', 'ISSUE', 'Key Vault requests the certificate from the CA. The result is a certificate version with a private key that stays in the vault. Apps read it via a managed identity with the right RBAC role.', {
          at: 'app', pkt: 'GET certificate · PFX', ok: ['ca', 'kv', 'app', 'user'], kv: [['Stored', 'cert + key as a version'], ['App access', 'Key Vault Secrets User to fetch PFX'], ['Direct integration', 'App Service can reference the vault certificate']],
        }),
        S('Renewal happens before anyone notices', 'RENEW', 'Approaching 80% of its lifetime, Key Vault requests a new certificate from the CA, creating a new version. Apps that pull the latest version or are wired to the certificate seamlessly present the renewed certificate.', {
          at: 'kv', pkt: 'renew → version 2', ok: ['ca', 'kv', 'app', 'user'], badges: { kv: 'renewed automatically' }, kv: [['New version', 'created ahead of expiry'], ['Old version', 'stays valid until its own expiry'], ['Deployment', 'App Service / AGW pick up latest or auto-bind']],
          code: { title: 'Create a certificate with a policy', lang: 'Azure CLI', text: `az keyvault certificate create --vault-name kv-prod \\\n  -n shop-contoso -p "$(az keyvault certificate get-default-policy)"\n\naz keyvault certificate set-attributes --vault-name kv-prod \\\n  -n shop-contoso --policy @policy.json`, hl: [1] },
        }),
        S('Alerts for everything else', 'MONITOR', 'Imported certificates (not issued by Key Vault) do not auto-renew. Subscribe to “Key Vault Certificate Near Expiry” events through Event Grid and alert owners; track expiry dates in your monitoring dashboard.', {
          at: 'alert', ok: ['kv', 'alert', 'app'], kv: [['Event', 'Microsoft.KeyVault.CertificateNearExpiry'], ['Action', 'email/Teams ticket 30 days ahead'], ['Imported certs', 'manual renewal or automate with ACME/script']],
        }),
      ],
      q: Q('Which certificate type renews automatically inside Key Vault?', ['A PFX imported from a file', 'A certificate issued by an integrated CA (DigiCert / GlobalSign) under a renewal policy', 'A self-signed certificate created outside Key Vault', 'None — certificates always renew manually'], 1, 'Certificates issued by integrated CAs follow the certificate policy’s renewal trigger. Imported certificates are not renewed for you.'),
    },
    {
      title: 'Key Vault RBAC and access policies',
      hook: 'Two permission models, one trap. Decide which vault model and role fits each incident.',
      engine: 'quiz',
      tags: ['rbac', 'access policies', 'key vault'],
      scenarios: [
        SC('Vault uses access policies; app gets 403',
          'A Key Vault was created with the <b>Vault access policy</b> permission model. The app’s managed identity has the Key Vault Secrets User RBAC role at the vault scope, but GET secret returns 403. What is missing?',
          ['An access policy on the vault granting the identity get permission on secrets (or switch the vault to Azure RBAC)', 'A new managed identity', 'Public network access', 'A second RBAC role'], 0, 'Access-policy vaults ignore RBAC data-plane roles. Either add an access policy for the identity (get/list secrets) or convert the vault to the Azure RBAC model and rely on roles.',
          { facts: [['Model', 'vault access policy'], ['Role', 'Key Vault Secrets User'], ['GET secret', '403']], tab: 'Access policy vault 403' }),
        SC('Reading secret values vs managing the vault',
          'An operator must rotate secret values and manage certificates, but must not be able to read the secret contents. Which built-in role fits an RBAC-model vault?',
          ['Key Vault Secrets User', 'Key Vault Secrets Officer', 'Key Vault Reader', 'Owner'], 1, 'Secrets Officer can manage (set, update, delete) secrets but cannot read their values in normal operation; Secrets User can read values. Reader only sees metadata.',
          { facts: [['Model', 'Azure RBAC'], ['Can', 'set / rotate secrets'], ['Cannot', 'read secret values']], tab: 'Rotate but not read' }),
        SC('Vault is private but CI agents fail',
          'A vault with a private endpoint and public access disabled works for apps in the VNet, but a GitHub-hosted deployment agent cannot fetch a secret. What is the cleanest fix?',
          ['Open the firewall to all networks', 'Use a self-hosted runner inside the VNet (or workload identity federation with a service that can reach the vault via the private endpoint / an allowed path)', 'Store the secret in the pipeline variables instead', 'Disable the private endpoint during deployments'], 1, 'Keep the vault private. Move the deployment agent into the network (self-hosted runner) or use a deployment mechanism that does not need direct secret reads from the internet — never open the vault to all networks.',
          { facts: [['Vault', 'private endpoint only'], ['Agent', 'GitHub-hosted, no VNet path'], ['Fetch secret', 'times out']], tab: 'Private vault vs CI' }),
      ],
    },
    {
      title: 'Soft Delete and Purge Protection',
      hook: 'Deleted does not mean gone. Soft delete keeps vaults and objects recoverable for 90 days; purge protection makes that window non-negotiable.',
      engine: 'flow',
      tags: ['soft delete', 'purge protection'],
      nodes: [
        N('vault', 'Key Vault kv-prod', 'kv', 0, 1, 'active'),
        N('del', 'Delete request', 'stop', 1, 0, 'accidental or malicious'),
        N('soft', 'Soft-deleted state', 'shield', 1, 1, 'retained 90 days · recoverable'),
        N('purge', 'Purge', 'stop', 1, 2, 'permanent removal'),
        N('block', 'Purge protection ON', 'lock', 2, 2, 'purge blocked until retention ends'),
      ],
      edges: [E('vault', 'del'), E('del', 'soft'), E('soft', 'purge'), E('block', 'purge')],
      steps: [
        S('Delete moves it to a recoverable state', 'CONCEPT', 'Deleting a secret, key, certificate or an entire vault does not destroy it immediately. It enters a <b>soft-deleted</b> state for a retention period (90 days by default; 7–90 configurable for objects). It is invisible to apps but recoverable.', {
          at: 'soft', pkt: 'recover or purge within 90 days', ok: ['vault', 'del', 'soft'], kv: [['Retention', '90 days (vault) · 7–90 (objects)'], ['While soft-deleted', 'name reserved, not usable'], ['Recover', 'restore to active']],
        }),
        S('Recover is one command', 'RECOVER', 'An accidental delete is fixed by recovering the object or vault. Because soft delete is on by default, the classic disaster — someone deleted the vault and every key with it — is no longer instant or permanent.', {
          at: 'vault', pkt: 'recover kv-prod', ok: ['vault', 'soft'], kv: [['Recover vault', 'az keyvault recover'], ['Recover object', 'az keyvault secret recover'], ['Access', 'returns as it was']],
          code: { title: 'Recover a vault', lang: 'Azure CLI', text: `az keyvault list-deleted -o table\naz keyvault recover --name kv-prod\naz keyvault secret recover --vault-name kv-prod -n SqlPassword`, hl: [2, 3] },
        }),
        S('Purge would be permanent — purge protection blocks it', 'PROTECT', 'Purging removes the object forever. With <b>purge protection</b> enabled, nobody — not even an Owner — can purge before the retention period ends. A compromised account cannot destroy your keys and make backups unusable.', {
          at: 'block', pkt: 'purge attempt → denied', pktTone: 'bad', bad: ['purge'], ok: ['soft', 'block'], badges: { block: 'purge blocked' }, kv: [['Purge protection', 'blocks early purge by anyone'], ['Enable at', 'vault creation (cannot be turned off once on)'], ['Cost', 'none']],
        }),
        S('Turn it on from day one', 'BEST PRACTICE', 'Purge protection can only be enabled, never disabled once on, and it must be set at vault creation. It is the difference between “we recovered in 10 minutes” and “the encrypted data and backups are gone forever”.', {
          at: 'vault', ok: ['vault', 'block', 'soft'], kv: [['Enable', '--enable-purge-protection true at creation'], ['Monitoring', 'alert on vault delete events'], ['Note', 'cannot convert existing vault without support? recreate or enable via template']],
        }),
      ],
      q: Q('What does purge protection add on top of soft delete?', ['Nothing — they are the same', 'It prevents permanent purge during the retention period, even by privileged users', 'It extends retention to one year', 'It encrypts the soft-deleted items again'], 1, 'Soft delete makes deletion recoverable; purge protection forbids anyone from purging before the retention period ends.'),
    },
    {
      title: 'Disk Encryption Sets',
      hook: 'A Disk Encryption Set is the bridge that lets Managed Disks use your Key Vault key. See how one DES encrypts many disks with customer-managed keys.',
      engine: 'flow',
      tags: ['disks', 'cmk', 'encryption at host'],
      nodes: [
        N('disk', 'Managed disks', 'disk', 0, 1, 'OS + data disks'),
        N('des', 'Disk Encryption Set', 'layers', 1, 1, 'identity · wraps disk keys'),
        N('kv', 'Key Vault / Managed HSM', 'kv', 2, 1, 'CMK'),
        N('mi', 'DES managed identity', 'mi', 1, 0, 'Key Vault Crypto Service Encryption User'),
        N('vm', 'VMs using the DES', 'vm', 0, 2, 'encryption at rest with CMK'),
      ],
      edges: [E('disk', 'des'), E('des', 'kv'), E('mi', 'kv'), E('vm', 'disk')],
      steps: [
        S('Why a DES exists', 'CONCEPT', 'Managed Disks are encrypted at rest with platform-managed keys by default. To use your own key you need a <b>Disk Encryption Set</b>: a resource that holds the Key Vault key reference and a managed identity the vault trusts. Disks then reference the DES.', {
          at: 'des', ok: ['disk', 'des', 'mi'], kv: [['DES', 'des-prod · westeurope'], ['Key', 'Key Vault key (or Managed HSM)'], ['Identity', 'managed identity with crypto permissions'], ['Used by', 'OS disks, data disks, snapshots, images']],
        }),
        S('The DES unwraps keys for each disk', 'ENCRYPT', 'Every blob of disk data is encrypted with its own key; the DES wraps those keys with your CMK via the DES identity. One key rotation at the vault can cover thousands of disks.', {
          at: 'kv', pkt: 'wrapKey / unwrapKey', ok: ['des', 'kv', 'mi', 'disk'], kv: [['Key access', 'Key Vault Crypto Service Encryption User on the vault'], ['Auto key rotation', 'DES uses latest key version'], ['Multiple DES', 'one per region / key if needed']],
          code: { title: 'Create a Disk Encryption Set', lang: 'Azure CLI', text: `az disk-encryption-set create -g rg-app -n des-prod \\\n  --location westeurope --key-url $KEY_ID \\\n  --source-vault $KV_ID \\\n  --encryption-type EncryptionAtRestWithCustomerKey\n\naz vm create -g rg-app -n app-vm --attach-os-disk app-vm-os \\\n  --os-type linux`, hl: [1, 2, 3] },
        }),
        S('Encryption at host vs CMK on disks', 'LAYER', 'Disk Encryption Sets encrypt data at rest on the storage backend. <b>Encryption at host</b> encrypts data in transit between the VM and the storage service (on the host CPU). Use DES with CMK for key custody, and encryption at host for end-to-end encryption.', {
          at: 'vm', pkt: 'encrypted in transit + at rest', ok: ['vm', 'disk', 'des', 'kv'], kv: [['DES', 'at rest, CMK'], ['Encryption at host', 'temporary disk + cache + in transit'], ['Combine', 'both — different layers']],
        }),
        S('Des must share the key’s region rules', 'WATCH OUT', 'A DES references a key in the same region or a vault the DES can reach; and changing or rotating the key requires the DES identity to keep permissions. Removing access breaks disk attach/start operations — alerts on key permissions matter.', {
          at: 'des', ok: ['des', 'kv'], warn: ['des'], kv: [['Region', 'DES and disks in the same region as the key (or supported cross-region)'], ['Revoke', 'disks cannot start/unlock'], ['Rotate', 'update key version or enable auto-rotation']],
        }),
      ],
      q: Q('What two things make up a Disk Encryption Set?', ['A snapshot and an image', 'A Key Vault key (or Managed HSM key) reference and a managed identity the vault authorizes', 'A storage account and a SAS token', 'A virtual network and a private endpoint'], 1, 'A DES points at the key and carries a managed identity that Key Vault trusts for wrap/unwrap operations.'),
    },
    {
      title: 'Managed Identity integration',
      hook: 'The full happy path: an app reads a secret at runtime with zero secrets in its configuration. But why did it still fail after adding the role? The vault firewall.',
      engine: 'flow',
      tags: ['managed identity', 'key vault', 'app service'],
      nodes: [
        N('app', 'App Service', 'app', 0, 1, 'system-assigned MI'),
        N('kv', 'Key Vault', 'kv', 1, 1, 'RBAC + firewall'),
        N('sec', 'Secret', 'secret', 2, 1, 'SqlConnectionString'),
        N('ne', 'Private endpoint', 'pe', 1, 2, '10.0.1.7'),
        N('db', 'Azure SQL', 'sql', 2, 2, 'uses the connection string'),
      ],
      edges: [E('app', 'kv'), E('kv', 'sec'), E('app', 'ne'), E('ne', 'kv'), E('app', 'db')],
      steps: [
        S('Enable the identity and grant the data role', 'SETUP', 'Turn on the App Service’s system-assigned managed identity, note its principal ID, and assign <b>Key Vault Secrets User</b> on the vault (RBAC model). No secret is stored anywhere.', {
          at: 'app', ok: ['app'], kv: [['Identity', 'system-assigned · principalId'], ['Role', 'Key Vault Secrets User on the vault'], ['App code', 'credential = new DefaultAzureCredential()']],
          code: { title: 'Wire identity → vault', lang: 'Azure CLI', text: `az webapp identity assign -g rg-app -n app-orders\n\nprincipalId=$(az webapp show -g rg-app -n app-orders \\\n  --query identity.principalId -o tsv)\n\naz role assignment create --assignee-object-id $principalId \\\n  --assignee-principal-type ServicePrincipal \\\n  --role "Key Vault Secrets User" --scope $KV_ID`, hl: [1, 5, 7] },
        }),
        S('The Key Vault reference resolves at runtime', 'REFERENCE', 'In App Service configuration, instead of a raw value you use a Key Vault reference: <code>@Microsoft.KeyVault(SecretUri=https://kv-prod.vault.azure.net/secrets/SqlConnectionString/)</code>. The platform fetches the secret using the app’s identity and injects it as the app setting.', {
          at: 'kv', pkt: 'GET secret · MI token', ok: ['app', 'kv', 'sec'], badges: { sec: 'versionless → latest' }, kv: [['Reference', '@Microsoft.KeyVault(SecretUri=…)'], ['Resolved by', 'App Service runtime, refreshed ~24 h or on change'], ['Status', 'shows “Key vault reference resolved” or the error']],
        }),
        S('Remember the vault firewall', 'WATCH OUT', 'A resource firewall on Key Vault with public access disabled blocks the platform fetch unless traffic arrives through a private endpoint or an allowed network. That is why “the role is right, the secret is right, still 403”.', {
          at: 'ne', pkt: '10.x → 10.0.1.7:443', ok: ['app', 'ne', 'kv', 'sec'], off: [], kv: [['Fix', 'private endpoint to Key Vault in the app’s VNet (or VNet-integrated app)'], ['DNS', 'privatelink.vaultcore.azure.net zone linked'], ['Check', 'App Service “Key vault reference” diagnostics']],
        }),
        S('The app connects with the retrieved secret', 'RESULT', 'The connection string arrives as an environment variable at runtime. Rotating the secret in Key Vault creates a new version; versionless references pick it up without code changes or redeploys.', {
          at: 'db', pkt: 'connect · SqlConnectionString', ok: ['app', 'kv', 'sec', 'db', 'ne'], kv: [['Rotation', 'new secret version → refreshed automatically'], ['Audit', 'Key Vault logs show the identity and time'], ['Best next step', 'passwordless SQL with managed identity']],
        }),
      ],
      q: Q('An App Service has the managed identity role assigned, but Key Vault references still fail to resolve. The vault is “Allow public access from all networks: Disabled”. What is missing?', ['A second role assignment', 'Network reachability from the app to the vault — a private endpoint (and matching DNS) or an allowed network path', 'A SAS token', 'A larger App Service plan'], 1, 'Both authorization (role) and network access must succeed. A private-only vault needs a private endpoint reachable from the app (and DNS pointing at it).'),
    },
  ],
};
