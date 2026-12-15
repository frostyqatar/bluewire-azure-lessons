import { N, E, Z, S, Q, SC, ORD, F, TG, blocks, note } from './dsl.js';

const JWTS = {
  valid: { iss: 'https://login.microsoftonline.com/<tenant>/v2.0', aud: 'api://orders', exp: 'in 42 min', scp: 'Orders.Read', sig: 'valid (kid matches JWKS)', ok: true, why: 'Signature, issuer, audience and expiry all check out.' },
  expired: { iss: 'https://login.microsoftonline.com/<tenant>/v2.0', aud: 'api://orders', exp: 'expired 6 min ago', scp: 'Orders.Read', sig: 'valid (kid matches JWKS)', ok: false, why: 'exp (expiry) is in the past. APIs must reject it; the client should silently acquire a new token, never extend it.' },
  wrongAud: { iss: 'https://login.microsoftonline.com/<tenant>/v2.0', aud: 'api://billing', exp: 'in 42 min', scp: 'Billing.Read', sig: 'valid (kid matches JWKS)', ok: false, why: 'The token is genuine but was minted for a different API (aud = api://billing). This API must answer 401 invalid_audience.' },
  wrongIss: { iss: 'https://sts.windows.net/other-tenant/', aud: 'api://orders', exp: 'in 42 min', scp: 'Orders.Read', sig: 'valid for another tenant', ok: false, why: 'Issuer tenant does not match this API’s trusted issuer, even though the audience is right. Multi-tenant APIs must validate the issuer against allowed tenants.' },
};

export const m08 = {
  id: 'entra',
  title: 'Microsoft Entra ID & Authentication',
  tone: 'cyan',
  blurb: 'OAuth 2.0, OpenID Connect, SAML, JWTs, app registrations, enterprise apps, service principals, managed identities, workload identity federation, hybrid identity and token troubleshooting.',
  topics: [
    {
      title: 'OAuth 2.0',
      hook: 'The authorization code flow with PKCE: put the steps in the order the browser, the app and Entra ID actually execute them.',
      engine: 'quiz',
      tags: ['oauth', 'pkce'],
      scenarios: [
        ORD('Authorization Code flow with PKCE',
          'Order the steps of a user signing in to a web app that calls an API, using the authorization code flow with PKCE.',
          ['App redirects the browser to Entra ID /authorize with client_id, redirect_uri and a PKCE code_challenge',
           'User authenticates and consents in Entra ID',
           'Entra ID redirects back to the redirect URI with a one-time authorization code',
           'App exchanges the code and its PKCE code_verifier at /token for tokens',
           'App calls the API with the access token in the Authorization header'],
          'The browser only ever sees the short-lived authorization code. The app redeems it back-channel with the PKCE verifier, so a stolen code is useless to an attacker. Tokens never travel through the browser URL.',
          { facts: [['Flow', 'Authorization Code + PKCE'], ['Who redeems the code', 'the app, back-channel'], ['Browser sees', 'code only, not tokens']], tab: 'Authorization Code + PKCE' }),
        SC('Which flow for a daemon with no user?',
          'A nightly batch job runs with no signed-in user and must call Microsoft Graph as itself. Which OAuth grant is designed for this?',
          ['Authorization code with PKCE', 'Client credentials grant using the app registration and a certificate or federated credential', 'Implicit grant', 'Resource owner password grant'],
          1, 'Client credentials is the machine-to-machine flow. Prefer certificates or workload identity federation over client secrets, and grant only application permissions that are needed.',
          { facts: [['Caller', 'daemon / job'], ['No user', 'no'], ['Preferred credential', 'certificate or OIDC federation']], tab: 'Daemon (no user)' }),
      ],
    },
    {
      title: 'OpenID Connect',
      hook: 'OIDC is an identity layer on top of OAuth 2.0: the app gets an ID token that says who the user is — and an access token for the API.',
      engine: 'flow',
      tags: ['oidc', 'id token'],
      nodes: [
        N('user', 'User', 'user', 0, 1, 'browser'),
        N('app', 'Web app', 'app', 1, 0, 'Relying Party · client_id'),
        N('entra', 'Microsoft Entra ID', 'entra', 1, 1, '/authorize · /token · /keys'),
        N('api', 'Orders API', 'server', 2, 2, 'validates access token'),
      ],
      edges: [E('user', 'app'), E('app', 'entra'), E('user', 'entra'), E('app', 'api')],
      steps: [
        S('Authorize with scope openid', 'REDIRECT', 'The app sends the browser to Entra ID /authorize with <code>scope=openid profile email api://orders/Orders.Read</code>. <b>openid</b> asks for an ID token; the API scope asks for an access token.', {
          at: 'entra', pkt: '302 → /authorize?scope=openid…', ok: ['user', 'app', 'entra'], kv: [['Response type', 'code (confidential client)'], ['Scopes', 'openid · profile · api://orders/Orders.Read'], ['nonce', 'binds ID token to this request']],
        }),
        S('Entra ID returns code, app gets tokens', 'TOKENS', 'After the user signs in, the app redeems the code at /token. It receives an <b>ID token</b> (a signed JWT about the user) and an <b>access token</b> (for the API).', {
          at: 'app', pkt: 'ID token + access token', ok: ['app', 'entra'], kv: [['ID token', 'who the user is · for the app'], ['Access token', 'what the API can do · for the API'], ['Refresh token', 'used to get new tokens silently']],
        }),
        S('The app validates the ID token', 'VALIDATE', 'The app verifies the ID token: signature via Entra’s JWKS keys, issuer, audience = its client_id, expiry, and the nonce it sent. Only then does it create a session for the user.', {
          at: 'app', ok: ['app', 'entra'], kw: [], kv: [['Signature', 'JWKS: login.microsoftonline.com/.../keys'], ['Checks', 'iss · aud = client_id · exp · nonce'], ['Result', 'signed-in session / cookie']],
          code: { title: 'Scopes in a redirect', lang: 'HTTP', text: `GET https://login.microsoftonline.com/{tenant}/oauth2/v2.0/authorize\n  ?client_id=<app-id>\n  &response_type=code\n  &redirect_uri=https://app.contoso.com/signin-oidc\n  &response_mode=form_post\n  &scope=openid profile email api://orders/Orders.Read\n  &state=<opaque>\n  &nonce=<random>` },
        }),
        S('The API validates the access token, not the ID token', 'CALL', 'The app calls the Orders API with the access token. The API validates it itself (signature, issuer, audience = api://orders, scopes). It never trusts an ID token for authorization.', {
          at: 'api', pkt: 'Authorization: Bearer <access token>', ok: ['app', 'api', 'entra'], kv: [['Token type', 'JWT access token'], ['API checks', 'aud = api://orders · scp = Orders.Read'], ['Never send', 'ID token or refresh token to the API']],
        }),
      ],
      q: Q('Which token tells the client application who the user is?', ['Access token', 'ID token', 'Refresh token', 'PKCE verifier'], 1, 'The ID token carries user identity claims for the client. The access token is meant for the API.'),
    },
    {
      title: 'SAML authentication',
      hook: 'The enterprise SSO standard: the identity provider signs an XML assertion, the browser posts it to the app, and the app trusts the signature.',
      engine: 'flow',
      tags: ['saml', 'sso'],
      nodes: [
        N('user', 'User browser', 'user', 0, 1, 'tries app.contoso.com'),
        N('sp', 'App (Service Provider)', 'app', 1, 0, 'SAML SP · ACS URL'),
        N('idp', 'Entra ID (Identity Provider)', 'entra', 1, 2, 'signs SAMLResponse'),
        N('meta', 'Federation metadata', 'cert', 2, 0, 'signing certificate + entity ID'),
      ],
      edges: [E('user', 'sp'), E('sp', 'idp'), E('user', 'idp'), E('meta', 'sp'), E('idp', 'sp')],
      steps: [
        S('The app redirects to Entra ID', 'REDIRECT', 'The user hits a protected page. The Service Provider (the app) builds a SAML AuthnRequest and redirects the browser to Entra ID’s SSO endpoint, identified by the app’s entity ID and ACS URL configured in the Enterprise Application.', {
          at: 'idp', pkt: 'SAMLRequest → Entra ID', ok: ['user', 'sp', 'idp'], kv: [['SP entity ID', 'sp-orders'], ['ACS URL', 'https://app.contoso.com/saml/acs'], ['Binding', 'HTTP-Redirect / HTTP-POST']],
        }),
        S('Entra authenticates and signs an assertion', 'ASSERTION', 'The user signs in (and satisfies Conditional Access). Entra ID issues a SAMLResponse containing a signed assertion: NameID, attributes (email, groups, roles) and conditions (audience, expiry, recipient).', {
          at: 'idp', pkt: 'SAMLResponse · signed XML', ok: ['user', 'idp', 'meta'], kv: [['Signature', 'Entra signing certificate (X.509)'], ['Claims', 'NameID · email · groups'], ['Validity', 'NotBefore / NotOnOrAfter']],
        }),
        S('The browser posts the assertion to the app', 'POST', 'Entra returns an auto-submitting HTML form; the browser POSTs the base64 SAMLResponse to the app’s ACS URL. The app validates the XML signature against the federation metadata certificate, then checks audience, recipient and time window.', {
          at: 'sp', pkt: 'POST /saml/acs · SAMLResponse', ok: ['user', 'idp', 'sp', 'meta'], badges: { sp: 'signature ✓ claims ✓' }, kv: [['Validate', 'XML signature · audience · recipient · expiry'], ['Replay protection', 'assertion ID one-time use'], ['Result', 'app session cookie']],
          code: { title: 'SAML attributes in Entra', lang: 'XML', text: `<saml:Assertion ID="_a1b2" IssueInstant="2026-01-14T09:00:00Z">\n  <saml:Issuer>https://sts.windows.net/&lt;tenant&gt;/</saml:Issuer>\n  <saml:Conditions NotOnOrAfter="2026-01-14T10:00:00Z">\n    <saml:AudienceRestriction>\n      <saml:Audience>sp-orders</saml:Audience>\n    </saml:AudienceRestriction>\n  </saml:Conditions>\n  <ds:Signature>…signed by Entra ID…</ds:Signature>\n</saml:Assertion>` },
        }),
        S('Signed in without a password at the app', 'RESULT', 'The app trusts the signed assertion and creates its own session. The user never typed a password into the app. Rotate the signing certificate before it expires and keep the metadata URL monitored.', {
          at: 'user', pkt: 'session cookie → app', ok: ['user', 'sp', 'idp', 'meta'], kv: [['What the app trusts', 'Entra’s signing cert'], ['Watch out', 'certificate rollover, clock skew, mismatched NameID'], ['Compare', 'OIDC returns JWTs instead of XML']],
        }),
      ],
      q: Q('What makes a SAML assertion trustworthy to the application?', ['It arrives over the user’s browser', 'The XML is digitally signed by the identity provider’s certificate and passes audience, recipient and time checks', 'It is base64 encoded', 'It contains the user’s email'], 1, 'The app validates the signature against the IdP’s certificate and verifies audience, recipient, expiry and replay constraints.'),
    },
    {
      title: 'JWT and access tokens',
      hook: 'A JWT is three base64url parts: header, payload, signature. Pick a token and watch the API’s validation decide whether to accept it.',
      engine: 'calc',
      tags: ['jwt', 'access token', 'validation'],
      controls: [F('tok', 'Token to validate', [['valid', 'Valid access token'], ['expired', 'Expired 6 minutes ago'], ['wrongAud', 'Valid token for a different API'], ['wrongIss', 'Token from another tenant']], 'valid')],
      compute(v) {
        const t = JWTS[v.tok];
        return {
          stats: [
            { label: 'iss · issuer', value: t.iss.includes('other-tenant') ? 'other tenant' : 'this tenant', sub: t.iss.includes('other-tenant') ? 'untrusted issuer' : 'trusted issuer', tone: t.iss.includes('other-tenant') ? 'bad' : 'ok' },
            { label: 'aud · audience', value: t.aud, sub: t.aud === 'api://orders' ? 'matches this API' : 'minted for another API', tone: t.aud === 'api://orders' ? 'ok' : 'bad' },
            { label: 'exp · expiry', value: t.exp, sub: t.exp.startsWith('expired') ? 'outside validity window' : 'within validity window', tone: t.exp.startsWith('expired') ? 'bad' : 'ok' },
            { label: 'scp · scope', value: t.scp, sub: 'permission the API checks' },
          ],
          verdict: { ok: t.ok, title: t.ok ? '200 OK · token accepted' : '401 Unauthorized', text: t.why },
          vizHtml: blocks('DECODED TOKEN', [['header', '{"alg":"RS256","kid":"abc123","typ":"JWT"}', ''], ['payload', `{"iss":"…","aud":"${t.aud}","exp":…,"scp":"${t.scp}"}`, 'info'], ['signature', t.sig, t.ok ? 'ok' : 'bad']]) + note('<b>Validation order in the API:</b> verify signature with the tenant JWKS (matching kid) → check iss → check aud → check exp/nbf with small clock skew → check scope or app role → authorize the action.'),
          inspNote: 'Never trust a token just because it decodes. Every check above is mandatory; libraries like Microsoft.Identity.Web or passport-azure-ad do them for you.',
        };
      },
      explain: 'A JSON Web Token is a compact, signed statement. The header names the algorithm and key id; the payload carries claims (<code>iss</code>, <code>aud</code>, <code>exp</code>, <code>scp</code>, <code>oid</code>, <code>tid</code>, roles); the signature lets the API verify nothing was changed. Access tokens are opaque to the client — treat them as secrets for the API only, keep them in memory, and never put them in URLs or logs.',
      code: { title: 'Claims you will see most', lang: 'JSON', text: `{\n  "aud": "api://orders",\n  "iss": "https://login.microsoftonline.com/<tenant>/v2.0",\n  "iat": 1768380000,\n  "nbf": 1768380000,\n  "exp": 1768384500,\n  "oid": "user-object-id",\n  "tid": "tenant-id",\n  "scp": "Orders.Read Orders.Write",\n  "roles": [ "Orders.Admin" ]\n}` },
      q: Q('A valid, correctly signed token has aud = api://billing but is sent to api://orders. What should the Orders API answer?', ['200 — the signature is valid', '401 Unauthorized — the audience does not match this API', '302 redirect to the billing API', '500 Internal Server Error'], 1, 'Audience validation prevents token replay across APIs. A token minted for another API must be rejected with 401.'),
    },
    {
      title: 'App Registrations',
      hook: 'An app registration is the identity definition for your software in Entra ID: who it is, where it may redirect, and what it may call.',
      engine: 'flow',
      tags: ['app registration', 'entra id'],
      nodes: [
        N('reg', 'App registration', 'entra', 0, 1, 'client_id · multi-tenant?'),
        N('redir', 'Redirect URIs', 'link', 1, 0, 'https://app.contoso.com/signin-oidc'),
        N('cred', 'Credentials', 'key', 1, 2, 'certificate / federated credential'),
        N('perm', 'API permissions', 'shield', 2, 0, 'Microsoft Graph · api://orders'),
        N('sp', 'Service principal', 'layers', 2, 2, 'created in each tenant at consent'),
      ],
      edges: [E('reg', 'redir'), E('reg', 'cred'), E('reg', 'perm'), E('reg', 'sp')],
      steps: [
        S('The identity definition lives in your home tenant', 'CONCEPT', 'Registering an app creates an <b>application object</b>: a client ID, display name, supported account types (single tenant or multi-tenant) and the platform settings. This is the global definition of your software.', {
          at: 'reg', ok: ['reg'], kv: [['Client ID', 'GUID used in every OAuth request'], ['Account types', 'single vs multi-tenant'], ['Owned by', 'your tenant'], ['App ID URI', 'api://orders (if you expose an API)']],
        }),
        S('Lock down redirect URIs', 'SECURITY', 'Redirect URIs are where Entra ID will deliver codes and tokens after sign-in. Every URI must belong to your app and use HTTPS (localhost excepted). A stray redirect URI is a classic token-theft vector.', {
          at: 'redir', ok: ['reg', 'redir'], kv: [['Web', 'https://app.contoso.com/signin-oidc'], ['SPA', 'https://app.contoso.com (auth code + PKCE)'], ['Rule', 'exact match · no wildcards (except loopback ports)']],
        }),
        S('Replace secrets with certificates or federation', 'CREDENTIALS', 'Instead of a client secret (a shared string that leaks easily), prefer a certificate or a <b>federated credential</b> so CI/CD or workloads can get tokens without any stored secret. Secrets expire — plan rotation like passwords.', {
          at: 'cred', ok: ['reg', 'cred'], kv: [['Client secret', 'string · expires · easy to leak'], ['Certificate', 'private key stays with the app'], ['Federated credential', 'OIDC trust to GitHub/AKS photos — no secret at all']],
          code: { title: 'Register an app', lang: 'Azure CLI', text: `az ad app create --display-name orders-web \\\n  --sign-in-audience AzureADMyOrg \\\n  --web-redirect-uris https://app.contoso.com/signin-oidc\n\naz ad app credential reset --id $APP_ID \\\n  --append --display-name ci-cert --cert @ci-cert.pem`, hl: [1, 2, 5] },
        }),
        S('Permissions and consent', 'PERMISSIONS', 'API permissions declare what your app may call: delegated permissions (act as the signed-in user) or application permissions (act as itself, admin consent required). Clients call your own API using scopes defined under “Expose an API”.', {
          at: 'perm', ok: ['reg', 'perm'], kv: [['Delegated', 'acts as the user · scp claim'], ['Application', 'acts as the app · roles claim · admin consent'], ['Expose an API', 'scopes like api://orders/Orders.Read']],
        }),
        S('A service principal is born in each tenant', 'RESULT', 'In your home tenant (and in every tenant that consents, if multi-tenant) Entra creates a <b>service principal</b> — the local instance that role assignments, Conditional Access and Enterprise Applications actually target.', {
          at: 'sp', pkt: 'consent → service principal', ok: ['reg', 'sp'], kv: [['Application object', '1 global definition'], ['Service principal', 'instance in each tenant'], ['Where you assign roles', 'service principal']],
        }),
      ],
      q: Q('What is the difference between an app registration and its service principal?', ['They are the same object', 'The app registration is the global definition in the home tenant; the service principal is the app’s local instance in a tenant', 'A service principal is only for managed identities', 'An app registration is created by users at sign-in'], 1, 'One application object can have service principals in many tenants. Enterprise Applications, role assignments and policies act on the service principal.'),
    },
    {
      title: 'Enterprise Applications',
      hook: 'Your tenant’s view of an app: who can sign in, how SSO works, how users are provisioned, and which policies apply.',
      engine: 'flow',
      tags: ['enterprise application', 'sso', 'provisioning'],
      nodes: [
        N('user', 'Assigned user / group', 'user', 0, 1, 'Finance team'),
        N('ea', 'Enterprise Application', 'app', 1, 1, 'service principal in your tenant'),
        N('sso', 'Single sign-on', 'entra', 1, 0, 'SAML / OIDC / password'),
        N('prov', 'Provisioning (SCIM)', 'refresh', 1, 2, 'users + groups → app'),
        N('ca', 'Conditional Access', 'shield', 2, 1, 'MFA · compliant device'),
      ],
      edges: [E('user', 'ea'), E('ea', 'sso'), E('ea', 'prov'), E('ca', 'ea')],
      steps: [
        S('One tile per app in your tenant', 'CONCEPT', 'Enterprise Applications lists the service principals in your tenant — first-party apps like Office 365, gallery SaaS apps you add, and your own registered apps. It is the tenant-local view of each app.', {
          at: 'ea', ok: ['ea'], kv: [['Object', 'service principal'], ['Sources', 'gallery, your app registrations, managed identities'], ['Controls', 'users, SSO, provisioning, CA']],
        }),
        S('Control who gets in', 'ASSIGNMENT', 'Set “Assignment required?” to Yes and assign users or groups. Only assigned identities can sign in (for the applications that support it), which keeps the app out of reach of everyone else in the tenant.', {
          at: 'user', pkt: 'Finance team → app', ok: ['user', 'ea'], kv: [['Assignment required', 'Yes'], ['Assigned', 'Finance team group'], ['Result', 'unassigned users are refused']],
        }),
        S('Single sign-on mode', 'SSO', 'Pick how users authenticate: SAML, OIDC/OAuth, or password-based. For gallery apps, Entra can often pre-fill the IdP settings; your enterprise app gets a tile in My Apps and the Microsoft 365 launcher.', {
          at: 'sso', ok: ['user', 'ea', 'sso'], kv: [['Mode', 'SAML 2.0'], ['Certificate', 'auto-rotated notification'], ['Profile', 'user attributes + roles']],
        }),
        S('Provision users automatically with SCIM', 'PROVISION', 'Provisioning connects Entra ID to the app’s SCIM endpoint: assigned users and groups are created, updated and disabled automatically. De-assignment removes access — no manual offboarding list.', {
          at: 'prov', pkt: 'SCIM: create / update / disable', ok: ['ea', 'prov', 'user'], kv: [['Protocol', 'SCIM 2.0'], ['Scope', 'assigned users and groups'], ['Initial cycle', '20–40 min for large tenants']],
        }),
        S('Policies wrap the whole app', 'POLICY', 'Conditional Access policies target this enterprise app: require MFA, compliant devices or trusted locations. These policies are evaluated at sign-in, no matter how the app speaks SSO.', {
          at: 'ca', ok: ['ca', 'ea', 'user'], kv: [['Target', 'cloud apps → this app'], ['Grant', 'MFA · compliant device · terms of use'], ['Legacy auth', 'blocked']],
        }),
      ],
      q: Q('Where do you assign which users can access a SaaS app and configure SCIM provisioning?', ['App registration → Certificates & secrets', 'Enterprise Application → Users and groups / Provisioning', 'Microsoft Graph Explorer', 'The app’s own admin console only'], 1, 'The Enterprise Application blade in your tenant controls assignments, SSO and provisioning for the service principal.'),
    },
    {
      title: 'Service Principals',
      hook: 'A workload needs an identity of its own. Watch an app use its service principal and certificate to get a token and call Azure.',
      engine: 'flow',
      tags: ['service principal', 'client credentials'],
      nodes: [
        N('app', 'Automation app', 'app', 0, 0, 'client_id + certificate'),
        N('entra', 'Entra ID /token', 'entra', 1, 1, 'client credentials grant'),
        N('sp', 'Service principal', 'layers', 0, 2, 'object ID in your tenant'),
        N('rbac', 'Role assignment', 'rbac', 1, 2, 'Contributor · rg-automation'),
        N('arm', 'Azure Resource Manager', 'region', 2, 1, 'checks token + role'),
      ],
      edges: [E('app', 'entra'), E('sp', 'entra'), E('sp', 'rbac'), E('entra', 'arm'), E('rbac', 'arm')],
      steps: [
        S('Application object + service principal', 'CONCEPT', 'The app registration defines the app (client ID). Its service principal is the identity inside your tenant — the object ID that receives role assignments and shows up in sign-in logs.', {
          at: 'sp', ok: ['sp', 'app'], kv: [['Client ID', 'application (appId)'], ['Object ID', 'service principal in this tenant'], ['Used by', 'role assignments, Conditional Access, logs']],
        }),
        S('Authenticate without a user', 'TOKEN', 'The app posts its client ID and certificate assertion to /oauth2/v2.0/token with scope https://management.azure.com/.default and grant_type=client_credentials. Entra returns an app-only access token.', {
          at: 'entra', pkt: 'POST /token · client_credentials', ok: ['app', 'entra', 'sp'], kv: [['Grant', 'client_credentials'], ['Credential', 'certificate (preferred) or secret'], ['Audience', 'https://management.azure.com/']],
          code: { title: 'Create SP + assign role', lang: 'Azure CLI', text: `az ad sp create --id $APP_ID\n\naz role assignment create \\\n  --assignee-object-id $SP_OBJECT_ID \\\n  --assignee-principal-type ServicePrincipal \\\n  --role Contributor \\\n  --scope /subscriptions/$SUB/resourceGroups/rg-automation`, hl: [1, 3, 4, 5] },
        }),
        S('Azure checks the token and the role', 'AUTHORIZE', 'The app calls ARM with the bearer token. ARM validates the token (tenant, audience, expiry, appid/oid) and then checks Azure RBAC: does this service principal hold a role that allows the action at that scope?', {
          at: 'arm', pkt: 'GET /resourceGroups/rg-automation/…', ok: ['entra', 'arm', 'rbac', 'sp'], kv: [['Token validation', 'aud = management.azure.com'], ['Authorization', 'RBAC role assignment at scope'], ['Audit', 'sign-in logs (service principal) + activity log']],
        }),
        S('Least privilege and expiry', 'WATCH OUT', 'Give the service principal the smallest role at the narrowest scope, prefer certificates or federated credentials, and monitor credentials expiring. A Contributor SP at subscription scope is a skeleton key.', {
          at: 'rbac', ok: ['sp', 'rbac'], warn: ['rbac'], kv: [['Bad', 'Owner at / (root)'], ['Better', 'Custom role, resource group scope'], ['Best', 'Workload identity federation — no secret']],
        }),
      ],
      q: Q('What does a service principal need before it can create resources in a resource group?', ['Only a client secret', 'An RBAC role assignment at the resource group (or higher) scope', 'A managed identity', 'An Enterprise Application license'], 1, 'Authentication (client ID + credential) proves who it is; an RBAC role assignment decides what it may do, and at which scope.'),
    },
    {
      title: 'Managed Identities',
      hook: 'No secrets at all: Azure creates an identity for your resource, and the resource asks the local token endpoint for a short-lived token.',
      engine: 'flow',
      tags: ['managed identity', 'key vault'],
      nodes: [
        N('vm', 'app-vm', 'vm', 0, 0, 'system- or user-assigned identity'),
        N('imds', 'Instance Metadata Service', 'link', 1, 0, '169.254.169.254 · local only'),
        N('entra', 'Microsoft Entra ID', 'entra', 1, 1, 'issues access token'),
        N('kv', 'Key Vault', 'kv', 2, 1, 'RBAC: Key Vault Secrets User'),
        N('sql', 'Azure SQL', 'sql', 2, 2, 'Entra admin · contained user'),
      ],
      edges: [E('vm', 'imds'), E('imds', 'entra'), E('entra', 'kv'), E('entra', 'sql'), E('vm', 'kv')],
      steps: [
        S('Azure creates and manages the identity', 'CONCEPT', 'Enable a managed identity on the VM (or App Service, Function, AKS pod identity…). Azure creates a service principal for you and rotates its credentials. <b>System-assigned</b> dies with the resource; <b>user-assigned</b> is a standalone resource you can share across several.', {
          at: 'vm', ok: ['vm'], kv: [['System-assigned', '1:1 with the resource, deleted with it'], ['User-assigned', 'shared, independent lifecycle'], ['Secrets you manage', 'none']],
        }),
        S('Ask the local metadata endpoint for a token', 'TOKEN', 'The app calls http://169.254.169.254/metadata/identity/oauth2/token with the resource parameter (e.g. https://vault.azure.net). The endpoint is reachable only from inside the resource — nothing external can use it.', {
          at: 'imds', pkt: 'GET /metadata/identity/oauth2/token', ok: ['vm', 'imds', 'entra'], kv: [['Endpoint', '169.254.169.254 (IMDS)'], ['Required header', 'Metadata: true'], ['Typical token lifetime', '~1 hour, cached by the SDK']],
          code: { title: 'Token request (bash)', lang: 'Bash', text: `curl -s -H "Metadata: true" \\\n  "http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https://vault.azure.net" | jq .access_token` },
        }),
        S('Use the token — and authorize with RBAC', 'AUTHORIZE', 'The VM presents the token to Key Vault. Key Vault checks the token and RBAC: the identity needs <b>Key Vault Secrets User</b> on the vault. A valid token without a role gets 403.', {
          at: 'kv', pkt: 'GET secret · Bearer token', ok: ['vm', 'imds', 'entra', 'kv'], kv: [['Role needed', 'Key Vault Secrets User (RBAC)'], ['Identity object ID', 'used for the role assignment'], ['No secret', 'nothing stored on the VM']],
          code: { title: 'Grant the identity access', lang: 'Azure CLI', text: `az vm identity assign -g rg-app -n app-vm\n\nprincipalId=$(az vm show -g rg-app -n app-vm \\\n  --query identity.principalId -o tsv)\n\naz role assignment create --assignee-object-id $principalId \\\n  --assignee-principal-type ServicePrincipal \\\n  --role "Key Vault Secrets User" \\\n  --scope $KEYVAULT_ID`, hl: [1, 5, 6] },
        }),
        S('Same identity, any Azure data service', 'RESULT', 'The same pattern works for Storage (Storage Blob Data Reader), Azure SQL (create a contained database user for the identity), Service Bus, Cosmos DB and more. No connection strings, no keys to rotate — just role assignments.', {
          at: 'sql', pkt: 'SELECT · token auth', ok: ['entra', 'sql', 'vm'], kv: [['Storage', 'Storage Blob Data Contributor'], ['SQL', 'CREATE USER [app-vm] FROM EXTERNAL PROVIDER'], ['Audit', 'identity in every data-plane log']],
        }),
      ],
      q: Q('A VM with a system-assigned managed identity gets a valid token for Key Vault, but Key Vault returns 403. Why?', ['The token is expired', 'The identity has no RBAC role (for example Key Vault Secrets User) on the vault', 'Managed identities do not work with Key Vault', 'The VM needs a public IP'], 1, 'Authentication succeeded; authorization failed. Assign the right data-plane RBAC role to the identity’s principal ID at the vault scope.'),
    },
    {
      title: 'Workload Identity Federation',
      hook: 'GitHub Actions needs to deploy to Azure without a stored secret. It trades its own OIDC token for an Entra access token via a federated credential.',
      engine: 'flow',
      tags: ['oidc', 'github actions', 'federation'],
      nodes: [
        N('gh', 'GitHub Actions job', 'github', 0, 0, 'id-token: write permission'),
        N('ghoidc', 'GitHub OIDC issuer', 'entra', 1, 0, 'token.actions.githubusercontent.com'),
        N('app', 'App registration', 'layers', 1, 1, 'federated credential: repo + branch'),
        N('entra', 'Entra ID /token', 'entra', 2, 1, 'exchanges external token'),
        N('az', 'Azure Resource Manager', 'region', 2, 2, 'deploys as service principal'),
      ],
      edges: [E('gh', 'ghoidc'), E('ghoidc', 'entra'), E('app', 'entra'), E('entra', 'az')],
      steps: [
        S('The job asks GitHub for an OIDC token', 'CONCEPT', 'With <code>permissions: id-token: write</code>, the workflow requests a short-lived OIDC JWT from GitHub. It describes the repository, branch/environment and workflow — it is not an Azure credential yet.', {
          at: 'gh', pkt: 'OIDC JWT · sub=repo:org/app:ref:refs/heads/main', ok: ['gh', 'ghoidc'], kv: [['Issuer', 'token.actions.githubusercontent.com'], ['Subject', 'repo:contoso/orders:environment:prod'], ['Lifetime', 'minutes']],
        }),
        S('The federated credential matches issuer + subject', 'TRUST', 'On the app registration (or user-assigned managed identity) you add a federated credential: issuer = GitHub, subject = that repo and environment, audience = api://AzureADTokenExchange. Entra accepts only tokens that match exactly.', {
          at: 'app', ok: ['ghoidc', 'app', 'entra'], badges: { app: 'federated credential ✓' }, kv: [['Issuer', 'https://token.actions.githubusercontent.com'], ['Subject', 'repo:contoso/orders:environment:prod'], ['Audience', 'api://AzureADTokenExchange']],
          code: { title: 'Add federated credential', lang: 'Azure CLI', text: `az ad app federated-credential create --id $APP_ID \\\n  --parameters '{\n    "name": "github-prod",\n    "issuer": "https://token.actions.githubusercontent.com",\n    "subject": "repo:contoso/orders:environment:prod",\n    "audiences": ["api://AzureADTokenExchange"]\n  }'`, hl: [4, 5] },
        }),
        S('Exchange the external token for an Entra token', 'EXCHANGE', 'The job sends GitHub’s token to Entra’s /token endpoint with grant_type=client_credentials and client_assertion_type=urn:ietf:params:oauth:client-assertion-type:jwt-bearer. Entra validates the issuer, subject and audience and returns an Azure access token.', {
          at: 'entra', pkt: 'external JWT → Entra access token', ok: ['gh', 'ghoidc', 'app', 'entra'], kv: [['Grant', 'client_credentials + jwt-bearer assertion'], ['No client secret', 'nothing long-lived to leak'], ['Token audience', 'https://management.azure.com/']],
        }),
        S('Deploy with least privilege', 'RESULT', 'The workflow logs in with azure/login (OIDC) and deploys. If the repo is compromised on another branch, its subject does not match the federated credential — and the role assignment limits the blast radius.', {
          at: 'az', pkt: 'OIDC login → az deployment', ok: ['entra', 'az', 'gh'], kv: [['GitHub setup', 'permissions: id-token: write · azure/login@v2 with OIDC'], ['Entra side', 'federated credential + RBAC role'], ['Subject scope', 'environment:prod is narrower than branch main']],
        }),
      ],
      q: Q('What replaces the client secret when using workload identity federation?', ['A longer-lived secret', 'A federated credential that trusts tokens from an external OIDC issuer for a specific subject', 'A managed identity on the GitHub runner', 'A SAS token'], 1, 'Entra trusts the external issuer’s short-lived OIDC token when issuer, subject and audience match the federated credential — no secret is stored.'),
    },
    {
      title: 'Microsoft Entra Connect and Cloud Sync',
      hook: 'Your users live in on-premises Active Directory. Two sync engines can project them into Entra ID — pick the right one and the right sign-in method.',
      engine: 'flow',
      tags: ['hybrid identity', 'entra connect', 'cloud sync'],
      nodes: [
        N('ad', 'On-premises AD DS', 'onprem', 0, 1, 'contoso.local · users + groups'),
        N('sync', 'Entra Connect Sync', 'refresh', 1, 0, 'server · rich transformations'),
        N('cloud', 'Cloud Sync', 'refresh', 1, 2, 'lightweight agents · multi-forest'),
        N('entra', 'Microsoft Entra ID', 'entra', 2, 1, 'synced users · UPN suffix'),
      ],
      edges: [E('ad', 'sync'), E('ad', 'cloud'), E('sync', 'entra'), E('cloud', 'entra')],
      steps: [
        S('Choose the sync engine', 'CONCEPT', 'Entra Connect Sync is a full-featured Windows Server app for complex transformations, writeback and Exchange hybrid. Entra Cloud Sync uses lightweight agents managed from the cloud — simpler, HA by design, great for multi-forest and disconnected scenarios.', {
          at: 'sync', ok: ['ad', 'sync', 'cloud', 'entra'], kv: [['Connect Sync', 'rich rules · writeback · Exchange hybrid'], ['Cloud Sync', 'lightweight agents · HA · multi-forest'], ['Rule', 'one sync engine per tenant (mostly)']],
        }),
        S('Pick the sign-in method', 'AUTH', 'Password Hash Synchronization stores a hash of the on-premises hash in Entra ID (simple, resilient). Pass-through Authentication validates against on-prem AD in real time via agents. Federation (AD FS) hands authentication to your own STS. Seamless SSO can ride along with either.', {
          at: 'entra', pkt: 'user logon → Entra ID', ok: ['ad', 'sync', 'entra'], kv: [['PHS', 'simplest · works offline from AD'], ['PTA', 'no password hashes in cloud · needs agents online'], ['Federation', 'AD FS · most complex, least used now']],
        }),
        S('Sync scope, filtering and writeback', 'FILTER', 'Only selected OUs and attributes flow. Optional writeback: password reset back to AD, device objects, groups. Source of truth stays on-premises AD for synced attributes; Entra ID owns cloud-only attributes.', {
          at: 'sync', ok: ['ad', 'sync', 'entra'], kv: [['Source anchor', 'ms-DS-ConsistencyGuid (immutable ID)'], ['Filtering', 'OU / group-based'], ['Writeback', 'password · device · group · Exchange hybrid']],
        }),
        S('Verify with the sync service manager', 'RESULT', 'Check the connector space, synchronization service manager and Entra ID sign-in logs. A disabled on-premises account stays enabled in Entra ID unless the sync rule maps userAccountControl properly — a classic security gap.', {
          at: 'entra', ok: ['sync', 'entra', 'ad'], kv: [['Check', 'users with sync errors, UPN mismatches'], ['Gap', 'disabled AD user still enabled in Entra unless filtered'], ['Audit', 'Entra Connect Health alerts']],
          code: { title: 'Cloud Sync provisioning', lang: 'PowerShell', text: `Connect-MgGraph -Scopes "Directory.ReadWrite.All"\n# Manage Cloud Sync via Microsoft Graph provisioning API\n# provisioningLogs show each user's sync status and errors` },
        }),
      ],
      q: Q('Which sign-in method validates the user’s password directly against on-premises AD in real time without storing password hashes in the cloud?', ['Password Hash Synchronization', 'Pass-through Authentication with agents', 'Cloud Sync only', 'Seamless SSO alone'], 1, 'PTA forwards sign-in requests to lightweight agents that validate against AD. PHS stores hashes of hashes in Entra ID.'),
    },
    {
      title: 'Hybrid identity',
      hook: 'Three hybrid identity designs, three trade-offs. Choose the right sign-in method for each organisation.',
      engine: 'quiz',
      tags: ['hybrid identity', 'phs', 'pta', 'federation'],
      scenarios: [
        SC('Simple, resilient, few servers',
          'A mid-size company wants minimal on-premises infrastructure and wants users to keep signing in even if the office internet link drops. They are fine with Entra ID holding password hashes. Which sign-in method?',
          ['Federation with AD FS', 'Password Hash Synchronization', 'Pass-through Authentication', 'Cloud-only accounts with no sync'], 1, 'PHS needs no on-prem auth servers in the path: sign-ins work as long as Entra ID is reachable. It uses a hash of the on-premises hash (re-hashed, not reversible).',
          { facts: [['Infrastructure', 'minimum'], ['Office link down', 'sign-in should still work'], ['Password hashes in cloud', 'acceptable']], tab: 'Resilient + simple' }),
        SC('Security policy forbids password hashes in the cloud',
          'A bank’s policy forbids any form of password hash leaving on-premises AD, but they want modern Conditional Access and no AD FS farm. What do they choose?',
          ['Password Hash Synchronization', 'Pass-through Authentication with Entra Connect + Seamless SSO', 'AD FS federation', 'Cloud-only identities'], 1, 'PTA keeps hashes on-premises and validates each login through agents; combined with Seamless SSO users get single sign-on without AD FS.',
          { facts: [['Constraint', 'no hashes in cloud'], ['Constraint', 'no AD FS'], ['Wanted', 'Conditional Access']], tab: 'No hashes in cloud' }),
        SC('Contoso buys Fabrikam — two AD forests',
          'After an acquisition there are two on-premises AD forests with overlapping UPN suffixes, and the identity team wants a cloud-managed sync with no sync server to babysit. What fits best?',
          ['Entra Connect Sync on one server for both forests', 'Entra Cloud Sync with agents for both forests and cloud-managed configuration', 'Manual user creation in Entra ID', 'Federation for one forest only'], 1, 'Cloud Sync supports multi-forest scenarios with lightweight agents and is configured and monitored in the cloud, with HA built in.',
          { facts: [['Forests', '2'], ['Preference', 'cloud-managed, HA'], ['Ops', 'minimal servers']], tab: 'Two forests, cloud-managed' }),
      ],
    },
    {
      title: 'Authentication and token troubleshooting',
      hook: 'Four real token failures: wrong audience, expiry, redirect mismatch, missing scope. Match each symptom to the cause.',
      engine: 'quiz',
      tags: ['troubleshooting', 'tokens', 'oauth'],
      scenarios: [
        SC('401 invalid_audience from your API',
          'Your web app gets a token and calls the Orders API. The API answers 401 with “invalid audience”. The token decodes fine and its scp claim is Orders.Read. Which value is wrong?',
          ['The token’s aud claim does not match the API’s expected audience (api://orders)', 'The refresh token expired', 'The user has no licence', 'The app registration has no redirect URI'],
          0, 'The app requested a token for the wrong resource (for example Microsoft Graph) or the API validates against a different App ID URI. Request scope api://orders/Orders.Read and validate aud = api://orders.',
          { facts: [['Status', '401'], ['Error', 'invalid_audience'], ['scp', 'Orders.Read']], tab: '401 invalid_audience' }),
        SC('AADSTS50011 redirect URI mismatch',
          'Users see “AADSTS50011: The redirect URI specified in the request does not match the redirect URIs configured for the application”. What is the fix?',
          ['Add the exact redirect URI (scheme, host, path, case) used by the app to the app registration’s platform settings', 'Restart the app service', 'Give users the Global Reader role', 'Change the token lifetime'],
          0, 'Redirect URIs must match exactly, including trailing slash and case. Add the URI under the right platform (Web vs SPA) — SPA redirect URIs behave differently.',
          { facts: [['Error', 'AADSTS50011'], ['When', 'at sign-in redirect'], ['Cause', 'unregistered redirect URI']], tab: 'AADSTS50011' }),
        SC('401 invalid_token after the app sat idle for an hour',
          'A single-page app works, then after about an hour of inactivity API calls fail with 401 invalid_token. The user is still logged in to the app UI. What is happening?',
          ['The access token expired (typically ~1 hour); the app must acquire a new one silently (refresh token or MSAL acquireTokenSilent)', 'The user’s password changed', 'The API’s signing keys were deleted', 'The NSG blocked port 443'],
          0, 'Access tokens are short-lived. Clients should never extend them; they request a new token using the refresh token or hidden iframe/redirect via MSAL. Clock skew of a few minutes should be tolerated.',
          { facts: [['Timing', 'after ~60 minutes idle'], ['Error', 'invalid_token'], ['UI', 'still signed in']], tab: 'Token expired after 1 h' }),
        SC('403 insufficient_scope despite a valid token',
          'The API accepts the token (signature, issuer, audience, expiry all fine) but returns 403 insufficient_scope on POST /orders. GET /orders works. What is the most likely cause?',
          ['The token only has Orders.Read; POST needs Orders.Write — request that scope and grant consent', 'The API is down', 'The user is not a member of the tenant', 'The token signature is invalid'],
          0, 'Authorization is separate from authentication. The access token carries scp (delegated) or roles (app) claims; the API checks the required permission per operation.',
          { facts: [['Status', '403'], ['Error', 'insufficient_scope'], ['GET /orders', '200 OK']], tab: '403 insufficient_scope' }),
      ],
    },
  ],
};
