# @hono/oidc-auth

## 1.12.1

### Patch Changes

- [#2490](https://github.com/honojs/middleware/pull/2490) [`b8c3c7e`](https://github.com/honojs/middleware/commit/b8c3c7e87c8ec7dcf6aaf9df1dc14dba440a25ea) Thanks [@taheerahmed](https://github.com/taheerahmed)! - fix(oidc-auth): do not respond with 500 when a handler returns a response with immutable headers, such as one from `fetch()`

## 1.12.0

### Minor Changes

- [#2477](https://github.com/honojs/middleware/pull/2477) [`8a089a8`](https://github.com/honojs/middleware/commit/8a089a89804ceacb3c3df4970fb001dd961118e3) Thanks [@monirhossain09544](https://github.com/monirhossain09544)! - feat(oidc-auth): add optional `oidcAuthSignHook` for signing session JWTs with an external key

### Patch Changes

- [#2453](https://github.com/honojs/middleware/pull/2453) [`90ae3bb`](https://github.com/honojs/middleware/commit/90ae3bb0f22dc48df7af45a9a3814aaf9a155675) Thanks [@Saurabh-1785](https://github.com/Saurabh-1785)! - Allow `OIDC_SCOPES` to be used when the IdP does not publish `scopes_supported`, instead of responding with 500

## 1.11.0

### Minor Changes

- [#2368](https://github.com/honojs/middleware/pull/2368) [`7f59d2e`](https://github.com/honojs/middleware/commit/7f59d2e1f1c904562efd9e9a81bbcf20c84504ff) Thanks [@PedroHenrique0713](https://github.com/PedroHenrique0713)! - Add `OIDC_COOKIE_SECURE` to allow disabling the `Secure` attribute on authorization and session cookies for local HTTP development. Cookies use `Secure` by default.

### Patch Changes

- [#2416](https://github.com/honojs/middleware/pull/2416) [`da5017d`](https://github.com/honojs/middleware/commit/da5017db8d4476365701aa29d792809d40dbcab8) Thanks [@Harshil-Mittal](https://github.com/Harshil-Mittal)! - fix: do not throw in `revokeSession` when the session JWT is not valid

- [#2420](https://github.com/honojs/middleware/pull/2420) [`385414e`](https://github.com/honojs/middleware/commit/385414ec9d1982db22d5b9ffd163618fae8f18ac) Thanks [@loocnguyn](https://github.com/loocnguyn)! - fix(oidc-auth): let errors thrown by `oidcAuthRefreshErrorHook` reach the app instead of replacing them with a 500 "Invalid session"

## 1.10.2

### Patch Changes

- [#2380](https://github.com/honojs/middleware/pull/2380) [`c897d0a`](https://github.com/honojs/middleware/commit/c897d0a709148727d629a5c08bbee53c1962199e) Thanks [@baggelisp](https://github.com/baggelisp)! - fix(oidc-auth): keep the session revoked when `revokeSession()` is called in a request that renewed it

## 1.10.1

### Patch Changes

- [#2175](https://github.com/honojs/middleware/pull/2175) [`4857448`](https://github.com/honojs/middleware/commit/48574485001abfdd1e8e8b0876ac8f9650f6870d) Thanks [@ChethankumarGS](https://github.com/ChethankumarGS)! - Delete the domain-scoped session cookie on every invalidation path, not only in `revokeSession()`. When `OIDC_COOKIE_DOMAIN` is configured the session cookie is stored domain-scoped, but `getAuth()` (invalid JWT, empty refresh token, rejected refresh grant), the `oidcAuthMiddleware()` catch block, the OAuth flow-cookie cleanup in `processOAuthCallback()`, and the session-cookie re-set after `next()` all dropped the `Domain` attribute. A cookie's identity is its (name, domain, path) triple, so the domain-scoped cookie survived invalidation and the session stayed alive; the re-set also created a divergent host-only cookie. All invalidation paths now share the delete-both behaviour `revokeSession()` already had ([#1490](https://github.com/honojs/middleware/issues/1490)).

## 1.10.0

### Minor Changes

- [#2056](https://github.com/honojs/middleware/pull/2056) [`0d67bceaeba92f72506d0ee37043d98f599ca23f`](https://github.com/honojs/middleware/commit/0d67bceaeba92f72506d0ee37043d98f599ca23f) Thanks [@pdebie-amazon](https://github.com/pdebie-amazon)! - Add an optional `oidcAuthRefreshErrorHook`. `getAuth()` otherwise swallows a rejected refresh-token grant (it catches the `oauth4webapi` `ResponseBodyError` / `WWWAuthenticateChallengeError`, deletes the session cookie, and returns `null`), so callers cannot observe _why_ a refresh failed. The hook is invoked with the OAuth2 error and the context before the cookie is deleted, letting applications log/meter refresh failures or branch on the specific error (e.g. distinguish a permanent `invalid_grant` from a transient `too_many_requests`), and — since it runs before the redirect and receives the context — optionally set a response header that rides the redirect. The hook is optional and defaults to the current behaviour, so this is fully backward compatible.

## 1.9.0

### Minor Changes

- [#2014](https://github.com/honojs/middleware/pull/2014) [`8a9c08556e93fa43d89fef7f364dccbba0ce0bd9`](https://github.com/honojs/middleware/commit/8a9c08556e93fa43d89fef7f364dccbba0ce0bd9) Thanks [@momomuchu](https://github.com/momomuchu)! - Fix Google login failing with `OAuth2Error: [invalid_client] The OAuth client was not found`. `oauth4webapi` v3 percent-encodes the client id/secret for `client_secret_basic` per RFC 6749 Appendix B, but Google does not decode that encoding and rejects the resulting credentials when they contain `-`, `_` or `.`.

  Add `setClientAuth()` to let consumers opt in to `client_secret_post` for the token endpoint requests (authorization code exchange, refresh, revocation), which sends the client secret unencoded in the request body. Also add `setClient()` to set the OAuth2 client metadata directly. The default `token_endpoint_auth_method` remains `client_secret_basic`, so existing consumers are unaffected; only clients whose secret contains `-`, `_` or `.` need to call `setClientAuth(c, oauth2.ClientSecretPost(env.OIDC_CLIENT_SECRET))`.

## 1.8.3

### Patch Changes

- [#1916](https://github.com/honojs/middleware/pull/1916) [`d939c2d419b671cee283b589ebfff14eb01b1722`](https://github.com/honojs/middleware/commit/d939c2d419b671cee283b589ebfff14eb01b1722) Thanks [@thegu5](https://github.com/thegu5)! - bump oauth4webapi dependency from 2.6.0 to 3.8.6

## 1.8.2

### Patch Changes

- [#1855](https://github.com/honojs/middleware/pull/1855) [`eb443a2fbda674bbe12d3f30e96854bb0cad6232`](https://github.com/honojs/middleware/commit/eb443a2fbda674bbe12d3f30e96854bb0cad6232) Thanks [@SAY-5](https://github.com/SAY-5)! - Fix `getAuth()` swallowing `revokeSession()` failures: the call was invoked without `await` inside the refresh branch, so a rejecting `revokeSession` turned into an unhandled rejection and `getAuth()` returned `null` without surfacing the error. Await the call inside a try/catch so errors are observable and the session is cleaned up consistently.

## 1.8.1

### Patch Changes

- [#1745](https://github.com/honojs/middleware/pull/1745) [`6f512be7881070cae6a70436096f3e5c1c69a194`](https://github.com/honojs/middleware/commit/6f512be7881070cae6a70436096f3e5c1c69a194) Thanks [@andrewhong04](https://github.com/andrewhong04)! - Add sub and email values back to OidcAuth

## 1.8.0

### Minor Changes

- [#1705](https://github.com/honojs/middleware/pull/1705) [`8831ae19c190a588286ff941cf37f45fd2c89388`](https://github.com/honojs/middleware/commit/8831ae19c190a588286ff941cf37f45fd2c89388) Thanks [@maemaemae3](https://github.com/maemaemae3)! - - Optionally specify a custom algorithm for signing and verifying the session JWT using the `OIDC_JWT_ALG` environment variable.
  - Fixes issues related to https://github.com/honojs/hono/issues/4625 .

## 1.7.1

### Patch Changes

- [#1491](https://github.com/honojs/middleware/pull/1491) [`9350971ad5900e7134239a1c4ae1b0582de74a49`](https://github.com/honojs/middleware/commit/9350971ad5900e7134239a1c4ae1b0582de74a49) Thanks [@SergKam](https://github.com/SergKam)! - fix(oidc-auth): ensure revokeSession clears domain-scoped cookies with Domain attribute

## 1.7.0

### Minor Changes

- [#1248](https://github.com/honojs/middleware/pull/1248) [`6e4ee78e956d72a0f11bd70c56feb5e979fa46ad`](https://github.com/honojs/middleware/commit/6e4ee78e956d72a0f11bd70c56feb5e979fa46ad) Thanks [@hnw](https://github.com/hnw)! - Add OIDC_AUTH_EXTERNAL_URL to support reverse proxies

## 1.6.1

### Patch Changes

- [#1202](https://github.com/honojs/middleware/pull/1202) [`aaf90c39e673b64547922f6fc2aefa5716fbf5f8`](https://github.com/honojs/middleware/commit/aaf90c39e673b64547922f6fc2aefa5716fbf5f8) Thanks [@BarryThePenguin](https://github.com/BarryThePenguin)! - Add explicit `MiddlewareHandler` return type

## 1.6.0

### Minor Changes

- [#1010](https://github.com/honojs/middleware/pull/1010) [`e6160a2f94d65b1a72df06b667b8c8d0c21d00e5`](https://github.com/honojs/middleware/commit/e6160a2f94d65b1a72df06b667b8c8d0c21d00e5) Thanks [@wayofthepie](https://github.com/wayofthepie)! - Add support for setting audience in the OIDC_AUDIENCE environment variable

## 1.5.0

### Minor Changes

- [#980](https://github.com/honojs/middleware/pull/980) [`87be44000987c41209fbb79c1a0c95dcf31fadfa`](https://github.com/honojs/middleware/commit/87be44000987c41209fbb79c1a0c95dcf31fadfa) Thanks [@rajsite](https://github.com/rajsite)! - Add initOidcAuthMiddleware() and avoid mutating environment variables

## 1.4.1

### Patch Changes

- [#936](https://github.com/honojs/middleware/pull/936) [`be34f6908f1ecc22171d302edb10036b3bba9fe9`](https://github.com/honojs/middleware/commit/be34f6908f1ecc22171d302edb10036b3bba9fe9) Thanks [@hnw](https://github.com/hnw)! - Fix type error

## 1.4.0

### Minor Changes

- [#926](https://github.com/honojs/middleware/pull/926) [`2f716d619d9e61df3f12427ef6cdebaf0888569e`](https://github.com/honojs/middleware/commit/2f716d619d9e61df3f12427ef6cdebaf0888569e) Thanks [@hnw](https://github.com/hnw)! - Add support for absolute path in OIDC_REDIRECT_URI and set its default value to '/callback'

## 1.3.0

### Minor Changes

- [#919](https://github.com/honojs/middleware/pull/919) [`4a0606f774022097bf7de69077fe366280bf4f49`](https://github.com/honojs/middleware/commit/4a0606f774022097bf7de69077fe366280bf4f49) Thanks [@maemaemae3](https://github.com/maemaemae3)! - Optionally specify a custom cookie domain using the OIDC_COOKIE_DOMAIN environment variable (default is domain of the request)

## 1.2.0

### Minor Changes

- [#789](https://github.com/honojs/middleware/pull/789) [`68eec9e2bc9aedbf3d631a2c6a4c7f55417d661c`](https://github.com/honojs/middleware/commit/68eec9e2bc9aedbf3d631a2c6a4c7f55417d661c) Thanks [@maemaemae3](https://github.com/maemaemae3)! - Optionally specify a custom cookie name using the OIDC_COOKIE_NAME environment variable (default is 'oidc-auth')

## 1.1.0

### Minor Changes

- [#711](https://github.com/honojs/middleware/pull/711) [`5675a5fc323a007447f077b97273938baddba59c`](https://github.com/honojs/middleware/commit/5675a5fc323a007447f077b97273938baddba59c) Thanks [@ameinhardt](https://github.com/ameinhardt)! - define custom scope, access oauth response and set custom session claims

- [#709](https://github.com/honojs/middleware/pull/709) [`cd99b40177cc3eef706ab37d21f4351e86934cc6`](https://github.com/honojs/middleware/commit/cd99b40177cc3eef706ab37d21f4351e86934cc6) Thanks [@ameinhardt](https://github.com/ameinhardt)! - Optionally restrict cookie path with new envvar OIDC_COOKIE_PATH

- [#709](https://github.com/honojs/middleware/pull/709) [`cd99b40177cc3eef706ab37d21f4351e86934cc6`](https://github.com/honojs/middleware/commit/cd99b40177cc3eef706ab37d21f4351e86934cc6) Thanks [@ameinhardt](https://github.com/ameinhardt)! - Restrict path of callback cookies to pathname of OIDC_REDIRECT_URI

## 1.0.1

### Patch Changes

- [#386](https://github.com/honojs/middleware/pull/386) [`fda62dea375e736b9d5c6ad902a7b24f6de47560`](https://github.com/honojs/middleware/commit/fda62dea375e736b9d5c6ad902a7b24f6de47560) Thanks [@hnw](https://github.com/hnw)! - Fix "yarn release" and fix npm package

## 1.0.0

### Major Changes

- [#372](https://github.com/honojs/middleware/pull/372) [`7777562f64d517d0764bc4732fde7edbff4ff537`](https://github.com/honojs/middleware/commit/7777562f64d517d0764bc4732fde7edbff4ff537) Thanks [@hnw](https://github.com/hnw)! - Releasing first version
