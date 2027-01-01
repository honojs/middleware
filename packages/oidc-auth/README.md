# OpenID Connect Authentication middleware for Hono

[![codecov](https://codecov.io/github/honojs/middleware/graph/badge.svg?flag=oidc-auth)](https://codecov.io/github/honojs/middleware)

This is an OpenID Connect (OIDC) authentication third-party middleware for [Hono](https://github.com/honojs/hono), which depends on [oauth4webapi](https://www.npmjs.com/package/oauth4webapi).

This middleware provides storage-less login sessions.

## How does it work?

1. The middleware checks if the session cookie exists.
2. If the session cookie does not exist, the middleware redirects the user to the IdP's authentication endpoint.
3. The user is authenticated by the IdP, then the IdP redirects the user back to the application.
4. The middleware exchanges the authorization code for a refresh token and generates a session cookie as a JWT token. The token is signed with a symmetric key and verified at the edge, making it tamper-proof.
5. The middleware sends a session cookie to the user's browser with a Set-Cookie header.
6. The browser sends the session cookie with each request and the middleware validates the session.
7. After the refresh interval (default set to 15 minutes), the middleware implicitly accesses the IdP's token endpoint using the refresh token to verify that the user is still authenticated and regenerates the session cookie.
8. If the session is expired (default set to 1 day), the middleware revokes the refresh token and redirects the user to the IdP's authentication endpoint. Continue to step 3.

## Supported Identity Providers (IdPs)

This middleware requires the following features for the IdP:

- Supports OpenID Connect
- Provides the discovery endpoint
- Provides the refresh token

Here is a list of the IdPs that I have tested:

| IdP Name    | OpenID issuer URL                                         |
| ----------- | --------------------------------------------------------- |
| Auth0       | `https://<tenant>.<region>.auth0.com`                     |
| AWS Cognito | `https://cognito-idp.<region>.amazonaws.com/<userPoolID>` |
| GitLab      | `https://gitlab.com`                                      |
| Google      | `https://accounts.google.com`                             |
| Slack       | `https://slack.com`                                       |

Note: by default the middleware authenticates to the token endpoint with `client_secret_basic`, which percent-encodes the client secret. Secrets containing `-`, `_` or `.` (this includes Google's `GOCSPX-` client secrets) get mangled by that encoding and the token exchange fails with `invalid_client`. Use `setClientAuth` to opt into `client_secret_post` for these secrets, see [Client authentication method](#client-authentication-method) below.

## Installation

```plain
npm i hono @hono/oidc-auth
```

## Configuration

The middleware requires the following variables to be set as either environment variables or by calling `initOidcAuthMiddleware`:

| Variable                   | Description                                                                                                                                                                                                                                                             | Default Value                                                                                                                                                                                                                             |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OIDC_AUTH_SECRET           | The secret key used for signing the session JWT. It is used to verify the JWT in the cookie and prevent tampering. (Must be at least 32 characters long)                                                                                                                | None, must be provided                                                                                                                                                                                                                    |
| OIDC_AUTH_REFRESH_INTERVAL | The interval (in seconds) at which the session should be implicitly refreshed.                                                                                                                                                                                          | 15 \* 60 (15 minutes)                                                                                                                                                                                                                     |
| OIDC_AUTH_EXPIRES          | The interval (in seconds) after which the session should be considered expired. Once expired, the user will be redirected to the IdP for re-authentication.                                                                                                             | 60 _ 60 _ 24 (1 day)                                                                                                                                                                                                                      |
| OIDC_ISSUER                | The issuer URL of the OpenID Connect (OIDC) discovery. This URL is used to retrieve the OIDC provider's configuration.                                                                                                                                                  | None, must be provided                                                                                                                                                                                                                    |
| OIDC_CLIENT_ID             | The OAuth 2.0 client ID assigned to your application. This ID is used to identify your application to the OIDC provider.                                                                                                                                                | None, must be provided                                                                                                                                                                                                                    |
| OIDC_CLIENT_SECRET         | The OAuth 2.0 client secret assigned to your application. This secret is used to authenticate your application to the OIDC provider.                                                                                                                                    | None, must be provided                                                                                                                                                                                                                    |
| OIDC_REDIRECT_URI          | The URL to which the OIDC provider should redirect the user after authentication. This URL must be registered as a redirect URI in the OIDC provider (e.g., `http://localhost:3000/callback` or `/callback`).                                                           | `/callback`                                                                                                                                                                                                                               |
| OIDC_SCOPES                | The scopes that should be used for the OIDC authentication                                                                                                                                                                                                              | The server provided `scopes_supported`                                                                                                                                                                                                    |
| OIDC_COOKIE_PATH           | The path to which the `oidc-auth` cookie is set. Restrict to not send it with every request to your domain                                                                                                                                                              | /                                                                                                                                                                                                                                         |
| OIDC_COOKIE_NAME           | The name of the cookie to be set                                                                                                                                                                                                                                        | `oidc-auth`                                                                                                                                                                                                                               |
| OIDC_COOKIE_DOMAIN         | The custom domain of the cookie. For example, set this like `example.com` to enable authentication across subdomains (e.g., `a.example.com` and `b.example.com`).                                                                                                       | Domain of the request                                                                                                                                                                                                                     |
| OIDC_COOKIE_SECURE         | Whether to set the `Secure` attribute on authorization and session cookies. Set to `'false'` only for local HTTP development.                                                                                                                                           | `'true'`                                                                                                                                                                                                                                  |
| OIDC_AUDIENCE              | The audience for the access token                                                                                                                                                                                                                                       | No default, optional. Primarily intended for use with Auth0. [`audience`](https://community.auth0.com/t/what-is-the-audience/71414) is required by Auth0 to receive a non-opaque access token, for other providers you may not need this. |
| OIDC_AUTH_EXTERNAL_URL     | The full, public-facing base URL of the application, including the protocol and any path prefixes (e.g., `https://app.example.com` or `https://example.com/myapp`). This is used to construct the correct redirect URL after login when running behind a reverse proxy. | None. The middleware will use the URL from the incoming request.                                                                                                                                                                          |
| OIDC_JWT_ALG               | The algorithm used for signing and verifying the session JWT.                                                                                                                                                                                                           | `HS256`                                                                                                                                                                                                                                   |
| OIDC_DISCOVERY_CACHE_TTL   | How long (in seconds) the discovery document fetched from `OIDC_ISSUER` is reused across requests. Set to `0` to fetch it on every request.                                                                                                                             | 3600 (1 hour)                                                                                                                                                                                                                             |

## How to Use

If your browser rejects `Secure` cookies over local HTTP, set `OIDC_COOKIE_SECURE=false`. Use an unprefixed cookie name such as `oidc-auth` because prefixes like `__Host-` and `__Secure-` require `Secure`.
If you are using HTTP instead of HTTPS during local development, make sure you specify `OIDC_AUTH_EXTERNAL_URL` and `OIDC_REDIRECT_URI` to include `http` in front of `localhost` to avoid hiccups.

```typescript
import { Hono } from 'hono'
import { oidcAuthMiddleware, getAuth, revokeSession, processOAuthCallback } from '@hono/oidc-auth'
const app = new Hono()

app.get('/logout', async (c) => {
  await revokeSession(c)
  return c.text('You have been successfully logged out!')
})
app.get('/callback', async (c) => {
  return processOAuthCallback(c)
})
app.use('*', oidcAuthMiddleware())
app.get('/', async (c) => {
  const auth = await getAuth(c)
  return c.text(`Hello <${auth?.email}>!`)
})

export default app
```

## Another example: Cloudflare Pages with OpenID connect login

```typescript
import { Hono } from 'hono'
import { oidcAuthMiddleware, getAuth } from '@hono/oidc-auth'

const app = new Hono()

app.use('*', oidcAuthMiddleware())
app.get('*', async (c) => {
  const auth = await getAuth(c)
  if (!auth?.email.endsWith('@example.com')) {
    return c.text('Unauthorized', 401)
  }
  const response = await c.env.ASSETS.fetch(c.req.raw)
  // clone the response to return a response with modifiable headers
  const newResponse = new Response(response.body, response)
  return newResponse
})

export default app
```

## Using original response or additional claims

```typescript
import type { IDToken, OidcAuth, TokenEndpointResponses } from '@hono/oidc-auth';
import { processOAuthCallback } from '@hono/oidc-auth';
import type { Context, OidcAuthClaims } from 'hono';

declare module 'hono' {
  interface OidcAuthClaims {
    name: string
    sub: string
  }
}

const oidcClaimsHook = async (orig: OidcAuth | undefined, claims: IDToken | undefined, _response: TokenEndpointResponses): Promise<OidcAuthClaims> => {
  /*
  const { someOtherInfo } = await fetch(c.get('oidcAuthorizationServer').userinfo_endpoint, {
    header: _response.access_token
  }).then((res) => res.json())
  */
  return {
    name: claims?.name as string ?? orig?.name ?? '',
    sub: claims?.sub ?? orig?.sub ?? ''
  };
}),
...
app.get('/callback', async (c) => {
  c.set('oidcClaimsHook', oidcClaimsHook); // also assure to set before any getAuth(), in case the token is refreshed
  return processOAuthCallback(c);
})
...
```

Note:
If explicit logout is not required, the logout handler can be omitted.
If the middleware is applied to the callback URL, the default callback handling in the middleware can be used, so the explicit callback handling is not required.

## Handling session refresh errors

When a token refresh is rejected (the refresh token was revoked/expired, or the IdP returned an error such as `too_many_requests`), `getAuth` deletes the session cookie and redirects to re-authenticate. Set an `oidcAuthRefreshErrorHook` to observe the error, or `throw` from it to replace that redirect with your own response.

```typescript
import type { OidcAuthRefreshErrorHook } from '@hono/oidc-auth'
import { HTTPException } from 'hono/http-exception'
import * as oauth2 from 'oauth4webapi'

const oidcAuthRefreshErrorHook: OidcAuthRefreshErrorHook = async (error, c) => {
  if (error instanceof oauth2.ResponseBodyError && error.error === 'too_many_requests') {
    throw new HTTPException(503, { message: 'Authentication temporarily unavailable' })
  }
}
...
app.use('*', async (c, next) => {
  c.set('oidcAuthRefreshErrorHook', oidcAuthRefreshErrorHook) // set before any getAuth()
  await next()
})
app.use('*', oidcAuthMiddleware())
```

## Signing session JWTs with an external key (KMS/HSM)

By default, session JWTs are signed locally with `OIDC_AUTH_SECRET` and `OIDC_JWT_ALG`. To sign with an external key (such as AWS KMS, Google Cloud KMS, or an HSM) without keeping the private key in memory, set `oidcAuthSignHook` on the context and configure `OIDC_AUTH_SECRET` with the public key and `OIDC_JWT_ALG` with the asymmetric algorithm (e.g. `'ES256'` or `'RS256'`).

`oidcAuthSignHook` is only called on login and token refresh; regular requests verify the session JWT locally using `OIDC_AUTH_SECRET`.

```typescript
import type { OidcAuthSignHook } from '@hono/oidc-auth'

const oidcAuthSignHook: OidcAuthSignHook = async (payload, c) => {
  return signWithKms(payload) // return compact JWS
}

app.use('*', async (c, next) => {
  c.set('oidcAuthSignHook', oidcAuthSignHook) // set before getAuth() or processOAuthCallback()
  await next()
})
app.use('*', oidcAuthMiddleware())
```

> [!NOTE]
>
> - Some services, such as AWS KMS, return ECDSA signatures in DER format. A JWS needs the raw `r || s` format, so convert the signature first.
> - When the hook throws while a session is refreshed, the new tokens are not saved. If your IdP rotates refresh tokens, the user may have to log in again.

## Programmatically configure auth variables

```typescript
// Before other oidc-auth APIs are used
app.use(initOidcAuthMiddleware(config))
```

Or to leverage context, use the [`Context access inside Middleware arguments`](https://hono.dev/docs/guides/middleware#context-access-inside-middleware-arguments) pattern.

```typescript
// Before other oidc-auth APIs are used
app.use(async (c, next) => {
  const config = {
    // Create config using context
  }
  const middleware = initOidcAuthMiddleware(config)
  return middleware(c, next)
})
```

## Client authentication method

By default, the middleware authenticates to the token endpoint with `client_secret_basic`. Use `setClientAuth` to switch to a different method, such as `client_secret_post`, for IdPs whose client secret is not compatible with `client_secret_basic`'s encoding (e.g. Google's `GOCSPX-` secrets):

```typescript
import { oidcAuthMiddleware, setClientAuth } from '@hono/oidc-auth'
import * as oauth2 from 'oauth4webapi'

app.use('*', async (c, next) => {
  setClientAuth(c, oauth2.ClientSecretPost(c.env.OIDC_CLIENT_SECRET))
  await next()
})
app.use('*', oidcAuthMiddleware())
```

`setClientAuth` sets the auth method for the current request context, so it must run on every request, before `getAuth`, `revokeSession` or `processOAuthCallback` are called (not just on the callback route), otherwise the token refresh and revocation requests fall back to `client_secret_basic`.

`setClient` works the same way to override the full OAuth2 client metadata instead of just the authentication method.

## Author

Yoshio HANAWA <https://github.com/hnw>

## License

MIT
