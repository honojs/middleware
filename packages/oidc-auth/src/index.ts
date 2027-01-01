/**
 * OpenID Connect authentication middleware for hono
 */

import type { Context, MiddlewareHandler, OidcAuthClaims, TypedResponse } from 'hono'
import { env } from 'hono/adapter'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import { sign, verify } from 'hono/jwt'
import type { SignatureAlgorithm } from 'hono/utils/jwt/jwa'
import * as oauth2 from 'oauth4webapi'

export type IDToken = oauth2.IDToken
export type OidcClaimsHook = (
  orig: OidcAuth | undefined,
  claims: IDToken | undefined,
  response: oauth2.TokenEndpointResponse
) => Promise<OidcAuthClaims>

/**
 * Optional hook invoked when a session refresh (refresh-token grant) is rejected
 * by the authorization server. `getAuth` otherwise swallows this error silently —
 * it deletes the session cookie and returns `null`, which drives a redirect to
 * re-authenticate. The hook lets callers observe *why* the refresh failed (for
 * logging, metrics, or to branch on the specific OAuth2 error, e.g. distinguish a
 * permanent `invalid_grant` from a transient `too_many_requests`).
 *
 * It runs before the cookie is deleted and receives the Hono context, so a hook
 * may set a response header/attribute that then rides the redirect. Errors thrown
 * by the hook propagate to the caller.
 */
export type OidcAuthRefreshErrorHook = (
  error: oauth2.ResponseBodyError | oauth2.WWWAuthenticateChallengeError,
  c: Context
) => void | Promise<void>

/**
 * Optional hook invoked to sign the session JWT payload (e.g. with an external KMS or HSM key)
 * when minting or refreshing a session. Must return a compact JWS string verifiable with
 * `OIDC_AUTH_SECRET` and `OIDC_JWT_ALG`.
 */
export type OidcAuthSignHook = (payload: OidcAuth, c: Context) => string | Promise<string>

declare module 'hono' {
  export interface OidcAuthClaims {
    email?: string
    sub?: string
    readonly [claim: string]: oauth2.JsonValue | undefined
  }
  interface ContextVariableMap {
    oidcAuthEnv: OidcAuthEnv
    oidcAuthorizationServer: oauth2.AuthorizationServer
    oidcClient: oauth2.Client
    oidcAuth: OidcAuth | null
    oidcAuthJwt: string
    oidcClaimsHook?: OidcClaimsHook
    oidcAuthRefreshErrorHook?: OidcAuthRefreshErrorHook
    oidcAuthSignHook?: OidcAuthSignHook
    oidcClientAuth?: oauth2.ClientAuth
  }
}

const defaultOidcRedirectUri = '/callback'
const defaultOidcAuthCookiePath = '/'
const defaultOidcAuthCookieName = 'oidc-auth'
const defaultRefreshInterval = 15 * 60 // 15 minutes
const defaultExpirationInterval = 60 * 60 * 24 // 1 day
const defaultDiscoveryCacheTtl = 60 * 60 // 1 hour

export type OidcAuth = {
  rtk: string // refresh token
  rtkexp: number // token expiration time ; refresh token if it's expired
  ssnexp: number // session expiration time; if it's expired, revoke session and redirect to IdP
} & OidcAuthClaims

export type OidcAuthEnv = {
  OIDC_AUTH_SECRET: string
  OIDC_AUTH_REFRESH_INTERVAL?: string
  OIDC_AUTH_EXPIRES?: string
  OIDC_ISSUER: string
  OIDC_CLIENT_ID: string
  OIDC_CLIENT_SECRET: string
  OIDC_REDIRECT_URI?: string
  OIDC_SCOPES?: string
  OIDC_COOKIE_PATH?: string
  OIDC_COOKIE_NAME?: string
  OIDC_COOKIE_DOMAIN?: string
  OIDC_COOKIE_SECURE?: 'true' | 'false'
  OIDC_AUDIENCE?: string
  OIDC_AUTH_EXTERNAL_URL?: string
  OIDC_JWT_ALG?: SignatureAlgorithm
  OIDC_DISCOVERY_CACHE_TTL?: string
}

/**
 * Configure the OIDC variables programmatically.
 * If used, should be called before any other OIDC middleware or functions for the Hono context.
 * Unconfigured values will fallback to environment variables.
 */
export const initOidcAuthMiddleware = (config: Partial<OidcAuthEnv>): MiddlewareHandler => {
  return createMiddleware(async (c, next) => {
    setOidcAuthEnv(c, config)
    await next()
  })
}

/**
 * Configure the OIDC variables.
 */
const setOidcAuthEnv = (c: Context, config?: Partial<OidcAuthEnv>) => {
  const currentOidcAuthEnv = c.get('oidcAuthEnv')
  if (currentOidcAuthEnv !== undefined) {
    throw new HTTPException(500, { message: 'OIDC Auth env is already configured' })
  }
  const ev = env<Readonly<OidcAuthEnv>>(c)
  const oidcAuthEnv = {
    OIDC_AUTH_SECRET: config?.OIDC_AUTH_SECRET ?? ev.OIDC_AUTH_SECRET,
    OIDC_AUTH_REFRESH_INTERVAL: config?.OIDC_AUTH_REFRESH_INTERVAL ?? ev.OIDC_AUTH_REFRESH_INTERVAL,
    OIDC_AUTH_EXPIRES: config?.OIDC_AUTH_EXPIRES ?? ev.OIDC_AUTH_EXPIRES,
    OIDC_ISSUER: config?.OIDC_ISSUER ?? ev.OIDC_ISSUER,
    OIDC_CLIENT_ID: config?.OIDC_CLIENT_ID ?? ev.OIDC_CLIENT_ID,
    OIDC_CLIENT_SECRET: config?.OIDC_CLIENT_SECRET ?? ev.OIDC_CLIENT_SECRET,
    OIDC_REDIRECT_URI: config?.OIDC_REDIRECT_URI ?? ev.OIDC_REDIRECT_URI,
    OIDC_SCOPES: config?.OIDC_SCOPES ?? ev.OIDC_SCOPES,
    OIDC_COOKIE_PATH: config?.OIDC_COOKIE_PATH ?? ev.OIDC_COOKIE_PATH,
    OIDC_COOKIE_NAME: config?.OIDC_COOKIE_NAME ?? ev.OIDC_COOKIE_NAME,
    OIDC_COOKIE_DOMAIN: config?.OIDC_COOKIE_DOMAIN ?? ev.OIDC_COOKIE_DOMAIN,
    OIDC_COOKIE_SECURE: config?.OIDC_COOKIE_SECURE ?? ev.OIDC_COOKIE_SECURE,
    OIDC_AUDIENCE: config?.OIDC_AUDIENCE ?? ev.OIDC_AUDIENCE,
    OIDC_AUTH_EXTERNAL_URL: config?.OIDC_AUTH_EXTERNAL_URL ?? ev.OIDC_AUTH_EXTERNAL_URL,
    OIDC_JWT_ALG: config?.OIDC_JWT_ALG ?? ev.OIDC_JWT_ALG,
    OIDC_DISCOVERY_CACHE_TTL: config?.OIDC_DISCOVERY_CACHE_TTL ?? ev.OIDC_DISCOVERY_CACHE_TTL,
  }
  if (oidcAuthEnv.OIDC_AUTH_SECRET === undefined) {
    throw new HTTPException(500, { message: 'Session secret is not provided' })
  }
  if (oidcAuthEnv.OIDC_AUTH_SECRET.length < 32) {
    throw new HTTPException(500, {
      message: 'Session secrets must be at least 32 characters long',
    })
  }
  if (oidcAuthEnv.OIDC_ISSUER === undefined) {
    throw new HTTPException(500, { message: 'OIDC issuer is not provided' })
  }
  if (oidcAuthEnv.OIDC_CLIENT_ID === undefined) {
    throw new HTTPException(500, { message: 'OIDC client ID is not provided' })
  }
  if (oidcAuthEnv.OIDC_CLIENT_SECRET === undefined) {
    throw new HTTPException(500, { message: 'OIDC client secret is not provided' })
  }
  oidcAuthEnv.OIDC_REDIRECT_URI = oidcAuthEnv.OIDC_REDIRECT_URI ?? defaultOidcRedirectUri
  if (!oidcAuthEnv.OIDC_REDIRECT_URI.startsWith('/')) {
    try {
      new URL(oidcAuthEnv.OIDC_REDIRECT_URI)
    } catch {
      throw new HTTPException(500, {
        message: 'The OIDC redirect URI is invalid. It must be a full URL or an absolute path',
      })
    }
  }
  if (oidcAuthEnv.OIDC_AUTH_EXTERNAL_URL) {
    try {
      new URL(oidcAuthEnv.OIDC_AUTH_EXTERNAL_URL)
    } catch {
      throw new HTTPException(500, {
        message: 'The OIDC external URL is invalid. It must be a full URL.',
      })
    }
  }
  oidcAuthEnv.OIDC_COOKIE_PATH = oidcAuthEnv.OIDC_COOKIE_PATH ?? defaultOidcAuthCookiePath
  oidcAuthEnv.OIDC_COOKIE_NAME = oidcAuthEnv.OIDC_COOKIE_NAME ?? defaultOidcAuthCookieName
  oidcAuthEnv.OIDC_COOKIE_SECURE = oidcAuthEnv.OIDC_COOKIE_SECURE ?? 'true'
  if (oidcAuthEnv.OIDC_COOKIE_SECURE !== 'true' && oidcAuthEnv.OIDC_COOKIE_SECURE !== 'false') {
    throw new HTTPException(500, { message: 'OIDC_COOKIE_SECURE must be "true" or "false"' })
  }
  oidcAuthEnv.OIDC_AUTH_REFRESH_INTERVAL =
    oidcAuthEnv.OIDC_AUTH_REFRESH_INTERVAL ?? `${defaultRefreshInterval}`
  oidcAuthEnv.OIDC_AUTH_EXPIRES = oidcAuthEnv.OIDC_AUTH_EXPIRES ?? `${defaultExpirationInterval}`
  oidcAuthEnv.OIDC_SCOPES = oidcAuthEnv.OIDC_SCOPES ?? ''
  oidcAuthEnv.OIDC_JWT_ALG = oidcAuthEnv.OIDC_JWT_ALG ?? 'HS256'
  oidcAuthEnv.OIDC_DISCOVERY_CACHE_TTL =
    oidcAuthEnv.OIDC_DISCOVERY_CACHE_TTL ?? `${defaultDiscoveryCacheTtl}`
  c.set('oidcAuthEnv', oidcAuthEnv)
}

/**
 * Returns the environment variables for OIDC-auth middleware.
 */
const getOidcAuthEnv = (c: Context) => {
  let oidcAuthEnv = c.get('oidcAuthEnv')
  if (oidcAuthEnv === undefined) {
    setOidcAuthEnv(c)
    oidcAuthEnv = c.get('oidcAuthEnv')
  }
  return oidcAuthEnv as Required<OidcAuthEnv>
}

/**
 * Discovery documents shared across requests, keyed by issuer so that apps serving
 * several issuers keep them apart. The in-flight promise is stored, so concurrent
 * requests share one fetch.
 */
const discoveryCache = new Map<
  string,
  { promise: Promise<oauth2.AuthorizationServer>; expires: number }
>()

const discover = async (issuer: URL): Promise<oauth2.AuthorizationServer> => {
  const response = await oauth2.discoveryRequest(issuer)
  return oauth2.processDiscoveryResponse(issuer, response)
}

/**
 * Deletes the session cookie. A cookie's identity is its (name, domain, path)
 * triple, so when OIDC_COOKIE_DOMAIN is configured the deletion must also cover
 * the domain-scoped cookie — deleting only the host-only cookie would leave the
 * domain cookie (and its still-valid session JWT) intact.
 */
const deleteSessionCookie = (c: Context, env: Required<OidcAuthEnv>): void => {
  // Always delete host-only cookie
  deleteCookie(c, env.OIDC_COOKIE_NAME, { path: env.OIDC_COOKIE_PATH })
  // If domain is set, also delete domain-scoped cookie
  if (env.OIDC_COOKIE_DOMAIN) {
    deleteCookie(c, env.OIDC_COOKIE_NAME, {
      path: env.OIDC_COOKIE_PATH,
      domain: env.OIDC_COOKIE_DOMAIN,
    })
  }
}

/**
 * Returns the OAuth2 authorization server metadata.
 * If the metadata is not cached, it will be retrieved from the discovery endpoint.
 * The result is reused across requests for OIDC_DISCOVERY_CACHE_TTL seconds.
 */
export const getAuthorizationServer = async (c: Context): Promise<oauth2.AuthorizationServer> => {
  const env = getOidcAuthEnv(c)
  let as = c.get('oidcAuthorizationServer')
  if (as === undefined) {
    const issuer = new URL(env.OIDC_ISSUER)
    const ttl = Number(env.OIDC_DISCOVERY_CACHE_TTL)
    if (ttl > 0) {
      const now = Date.now()
      let entry = discoveryCache.get(issuer.href)
      if (entry === undefined || entry.expires <= now) {
        const promise = discover(issuer)
        for (const [key, { expires }] of discoveryCache) {
          if (expires <= now) {
            discoveryCache.delete(key)
          }
        }
        entry = { promise, expires: now + ttl * 1000 }
        discoveryCache.set(issuer.href, entry)
        // A failed fetch is not cached, so the next request tries again.
        promise.catch(() => {
          if (discoveryCache.get(issuer.href)?.promise === promise) {
            discoveryCache.delete(issuer.href)
          }
        })
      }
      as = await entry.promise
    } else {
      as = await discover(issuer)
    }
    c.set('oidcAuthorizationServer', as)
  }
  return as
}

/**
 * Returns the OAuth2 client metadata.
 */
export const getClient = (c: Context): oauth2.Client => {
  const env = getOidcAuthEnv(c)
  let client = c.get('oidcClient')
  if (client === undefined) {
    client = {
      client_id: env.OIDC_CLIENT_ID,
      client_secret: env.OIDC_CLIENT_SECRET,
      token_endpoint_auth_method: 'client_secret_basic',
    }
    c.set('oidcClient', client)
  }
  return client
}

/**
 * Sets the OAuth2 client metadata.
 */
export const setClient = (c: Context, client: oauth2.Client): void => {
  c.set('oidcClient', client)
}

/**
 * Sets the client authentication method used for token endpoint requests.
 * If not set, falls back to `client_secret_basic`.
 */
export const setClientAuth = (c: Context, clientAuth: oauth2.ClientAuth): void => {
  c.set('oidcClientAuth', clientAuth)
}

// Errors thrown by user-supplied hooks, which the middleware must not replace
const hookErrors = new WeakMap<Context, unknown>()

/**
 * Validates and parses session JWT and returns the OIDC user metadata.
 * If the session is invalid or expired, revokes the session and returns null.
 */
export const getAuth = async (c: Context): Promise<OidcAuth | null> => {
  const env = getOidcAuthEnv(c)
  let auth = c.get('oidcAuth')
  if (auth === undefined) {
    const session_jwt = getCookie(c, env.OIDC_COOKIE_NAME)
    if (session_jwt === undefined) {
      return null
    }
    try {
      auth = (await verify(session_jwt, env.OIDC_AUTH_SECRET, env.OIDC_JWT_ALG)) as OidcAuth
    } catch {
      deleteSessionCookie(c, env)
      return null
    }
    if (auth === null || auth.rtkexp === undefined || auth.ssnexp === undefined) {
      throw new HTTPException(500, { message: 'Invalid session' })
    }
    const now = Math.floor(Date.now() / 1000)
    // Revoke the session if it has expired. Token revocation is best-effort —
    // swallow any rejection so a failing IdP can't crash the request with an
    // unhandled promise rejection.
    if (auth.ssnexp < now) {
      try {
        await revokeSession(c)
      } catch {
        // ignore — the session is already considered expired
      }
      return null
    }
    if (auth.rtkexp < now) {
      // Refresh the token if it has expired
      if (auth.rtk === undefined || auth.rtk === '') {
        deleteSessionCookie(c, env)
        return null
      }
      const as = await getAuthorizationServer(c)
      const client = getClient(c)
      const response = await oauth2.refreshTokenGrantRequest(
        as,
        client,
        c.get('oidcClientAuth') ?? oauth2.ClientSecretBasic(env.OIDC_CLIENT_SECRET),
        auth.rtk
      )
      let result: oauth2.TokenEndpointResponse
      try {
        result = await oauth2.processRefreshTokenResponse(as, client, response)
      } catch (error) {
        if (
          error instanceof oauth2.ResponseBodyError ||
          error instanceof oauth2.WWWAuthenticateChallengeError
        ) {
          // The refresh_token might be expired or revoked. Surface the error to an
          // optional hook (logging/metrics/signalling) before swallowing it and
          // redirecting to re-authenticate.
          const refreshErrorHook = c.get('oidcAuthRefreshErrorHook')
          if (refreshErrorHook !== undefined) {
            try {
              await refreshErrorHook(error, c)
            } catch (hookError) {
              hookErrors.set(c, hookError)
              throw hookError
            }
          }
          deleteSessionCookie(c, env)
          return null
        }
        throw error
      }
      auth = await updateAuth(c, auth, result)
    }
    c.set('oidcAuth', auth)
  }
  return auth
}

/**
 * Generates a new session JWT and sets the session cookie.
 */
const setAuth = async (c: Context, response: oauth2.TokenEndpointResponse): Promise<OidcAuth> => {
  return updateAuth(c, undefined, response)
}

/**
 * Updates the session JWT and sets the new session cookie.
 */
const updateAuth = async (
  c: Context,
  orig: OidcAuth | undefined,
  response: oauth2.TokenEndpointResponse
): Promise<OidcAuth> => {
  const env = getOidcAuthEnv(c)
  const claims = oauth2.getValidatedIdTokenClaims(response)
  const authRefreshInterval = Number(env.OIDC_AUTH_REFRESH_INTERVAL)
  const authExpires = Number(env.OIDC_AUTH_EXPIRES)
  const claimsHook: OidcClaimsHook =
    c.get('oidcClaimsHook') ??
    (async (orig, claims) => {
      return {
        sub: claims?.sub || orig?.sub || '',
        email: (claims?.email as string) || orig?.email || '',
      }
    })
  const updated = {
    ...(await claimsHook(orig, claims, response)),
    rtk: response.refresh_token || orig?.rtk || '',
    rtkexp: Math.floor(Date.now() / 1000) + authRefreshInterval,
    ssnexp: orig?.ssnexp || Math.floor(Date.now() / 1000) + authExpires,
  }
  const signHook = c.get('oidcAuthSignHook')
  let session_jwt: string
  if (signHook !== undefined) {
    try {
      session_jwt = await signHook(updated, c)
    } catch (hookError) {
      hookErrors.set(c, hookError)
      throw hookError
    }
  } else {
    session_jwt = await sign(updated, env.OIDC_AUTH_SECRET, env.OIDC_JWT_ALG)
  }
  const cookieOptions = {
    path: env.OIDC_COOKIE_PATH,
    httpOnly: true,
    secure: env.OIDC_COOKIE_SECURE !== 'false',
    ...(env.OIDC_COOKIE_DOMAIN == null ? {} : { domain: env.OIDC_COOKIE_DOMAIN }),
  }
  setCookie(c, env.OIDC_COOKIE_NAME, session_jwt, cookieOptions)
  c.set('oidcAuthJwt', session_jwt)
  return updated
}

/**
 * Revokes the refresh token of the current session and deletes the session cookie
 */
export const revokeSession = async (c: Context): Promise<void> => {
  const env = getOidcAuthEnv(c)
  // Prefer the session renewed during this request, as its refresh token may have been rotated
  const session_jwt = c.get('oidcAuthJwt') ?? getCookie(c, env.OIDC_COOKIE_NAME)
  c.set('oidcAuth', null)
  if (session_jwt !== undefined) {
    // Always delete host-only cookie
    deleteSessionCookie(c, env)
    let auth: OidcAuth
    try {
      auth = (await verify(session_jwt, env.OIDC_AUTH_SECRET, env.OIDC_JWT_ALG)) as OidcAuth
    } catch {
      // Not a session of this app, e.g. signed before the secret was rotated: nothing to revoke
      return
    }
    if (auth.rtk !== undefined && auth.rtk !== '') {
      // revoke refresh token
      const as = await getAuthorizationServer(c)
      const client = getClient(c)
      if (as.revocation_endpoint !== undefined) {
        const response = await oauth2.revocationRequest(
          as,
          client,
          c.get('oidcClientAuth') ?? oauth2.ClientSecretBasic(env.OIDC_CLIENT_SECRET),
          auth.rtk
        )
        try {
          await oauth2.processRevocationResponse(response)
        } catch (error) {
          if (error instanceof oauth2.ResponseBodyError) {
            throw new HTTPException(500, {
              message: `OAuth2Error: [${error.error}] ${error.error_description}`,
            })
          }
          throw error
        }
      }
    }
  }
}

/**
 * Generates the authorization request URL for the OpenID Connect flow.
 * @param c - The Hono context object.
 * @param state - The state parameter for CSRF protection.
 * @param nonce - The nonce parameter for replay attack protection.
 * @param code_challenge - The code challenge for PKCE (Proof Key for Code Exchange).
 * @returns The authorization request URL.
 * @throws Error if OpenID Connect or email scopes are not supported by the authorization server.
 */
const generateAuthorizationRequestUrl = async (
  c: Context,
  state: string,
  nonce: string,
  code_challenge: string
) => {
  const env = getOidcAuthEnv(c)
  const as = await getAuthorizationServer(c)
  const client = getClient(c)
  const authorizationRequestUrl = new URL(as.authorization_endpoint!)
  const redirectUri = new URL(env.OIDC_REDIRECT_URI, c.req.url).toString()
  authorizationRequestUrl.searchParams.set('client_id', client.client_id)
  authorizationRequestUrl.searchParams.set('redirect_uri', redirectUri)
  authorizationRequestUrl.searchParams.set('response_type', 'code')
  // scopes_supported is only recommended by OpenID Connect Discovery, so configured scopes do not require it
  if (env.OIDC_SCOPES !== '') {
    if (as.scopes_supported !== undefined && as.scopes_supported.length > 0) {
      for (const scope of env.OIDC_SCOPES.split(' ')) {
        if (as.scopes_supported.indexOf(scope) === -1) {
          throw new HTTPException(500, {
            message: `The '${scope}' scope is not supported by the IdP`,
          })
        }
      }
    }
    authorizationRequestUrl.searchParams.set('scope', env.OIDC_SCOPES)
  } else {
    if (as.scopes_supported === undefined || as.scopes_supported.length === 0) {
      throw new HTTPException(500, {
        message: 'The supported scopes information is not provided by the IdP',
      })
    }
    authorizationRequestUrl.searchParams.set('scope', as.scopes_supported.join(' '))
  }
  authorizationRequestUrl.searchParams.set('state', state)
  authorizationRequestUrl.searchParams.set('nonce', nonce)
  authorizationRequestUrl.searchParams.set('code_challenge', code_challenge)
  authorizationRequestUrl.searchParams.set('code_challenge_method', 'S256')
  if (as.issuer === 'https://accounts.google.com') {
    // Google requires 'access_type=offline' and 'prompt=consent' to obtain a refresh token
    authorizationRequestUrl.searchParams.set('access_type', 'offline')
    authorizationRequestUrl.searchParams.set('prompt', 'consent')
  }
  if (env.OIDC_AUDIENCE) {
    authorizationRequestUrl.searchParams.set('audience', env.OIDC_AUDIENCE)
  }
  return authorizationRequestUrl.toString()
}

/**
 * Processes the OAuth2 callback request.
 */
export const processOAuthCallback = async (
  c: Context
): Promise<Response & TypedResponse<undefined, 302, 'redirect'>> => {
  const env = getOidcAuthEnv(c)
  const as = await getAuthorizationServer(c)
  const client = getClient(c)

  // Parses the authorization response and validates the state parameter
  const state = getCookie(c, 'state')
  const path = new URL(env.OIDC_REDIRECT_URI, c.req.url).pathname
  // The state, nonce, code_verifier and continue cookies are set with the
  // configured domain (when any), so the deletion must carry it as well —
  // cookie identity is the (name, domain, path) triple.
  const flowCookieOptions =
    env.OIDC_COOKIE_DOMAIN == null ? { path } : { path, domain: env.OIDC_COOKIE_DOMAIN }
  deleteCookie(c, 'state', flowCookieOptions)
  const currentUrl: URL = new URL(c.req.url)
  let params: URLSearchParams
  try {
    params = oauth2.validateAuthResponse(as, client, currentUrl, state)
  } catch (error) {
    if (error instanceof oauth2.AuthorizationResponseError) {
      throw new HTTPException(500, {
        message: `OAuth2Error: [${error.error}] ${error.error_description}`,
      })
    }
    throw error
  }

  // Exchanges the authorization code for a refresh token
  const code = c.req.query('code')
  const nonce = getCookie(c, 'nonce')
  deleteCookie(c, 'nonce', flowCookieOptions)
  const code_verifier = getCookie(c, 'code_verifier')
  deleteCookie(c, 'code_verifier', flowCookieOptions)
  const continue_url = getCookie(c, 'continue')
  deleteCookie(c, 'continue', flowCookieOptions)
  if (code === undefined || nonce === undefined || code_verifier === undefined) {
    throw new HTTPException(500, { message: 'Missing required parameters / cookies' })
  }
  const redirectUri = new URL(env.OIDC_REDIRECT_URI, c.req.url).toString()
  const result = await exchangeAuthorizationCode(
    as,
    client,
    c.get('oidcClientAuth') ?? oauth2.ClientSecretBasic(env.OIDC_CLIENT_SECRET),
    params,
    redirectUri,
    nonce,
    code_verifier
  )
  await setAuth(c, result)
  return c.redirect(continue_url || '/')
}

/**
 * Exchanges the authorization code for a refresh token.
 */
const exchangeAuthorizationCode = async (
  as: oauth2.AuthorizationServer,
  client: oauth2.Client,
  clientAuth: oauth2.ClientAuth,
  params: URLSearchParams,
  redirect_uri: string,
  nonce: string,
  code_verifier: string
) => {
  const response = await oauth2.authorizationCodeGrantRequest(
    as,
    client,
    clientAuth,
    params,
    redirect_uri,
    code_verifier
  )
  try {
    return await oauth2.processAuthorizationCodeResponse(as, client, response, {
      expectedNonce: nonce,
      requireIdToken: true,
    })
  } catch (error) {
    if (error instanceof oauth2.WWWAuthenticateChallengeError) {
      throw new HTTPException(500, {
        message: `www-authenticate error: ${JSON.stringify(error.cause)}`,
      })
    }
    if (error instanceof oauth2.ResponseBodyError) {
      throw new HTTPException(500, {
        message: `OAuth2Error: [${error.error}] ${error.error_description}`,
      })
    }
    throw error
  }
}

/**
 * Returns a middleware that requires OIDC authentication.
 */
export const oidcAuthMiddleware = (): MiddlewareHandler => {
  return createMiddleware(async (c, next) => {
    const env = getOidcAuthEnv(c)
    const uri = new URL(c.req.url)
    const redirectUri = new URL(env.OIDC_REDIRECT_URI, c.req.url)
    if (uri.pathname === redirectUri.pathname && uri.origin === redirectUri.origin) {
      return processOAuthCallback(c)
    }
    try {
      const auth = await getAuth(c)
      if (auth === null) {
        const path = new URL(env.OIDC_REDIRECT_URI, c.req.url).pathname
        const cookieDomain = env.OIDC_COOKIE_DOMAIN
        // Redirect to IdP for login
        const state = oauth2.generateRandomState()
        const nonce = oauth2.generateRandomNonce()
        const code_verifier = oauth2.generateRandomCodeVerifier()
        const code_challenge = await oauth2.calculatePKCECodeChallenge(code_verifier)
        const url = await generateAuthorizationRequestUrl(c, state, nonce, code_challenge)
        const cookieOptions = {
          path,
          httpOnly: true,
          secure: env.OIDC_COOKIE_SECURE !== 'false',
          ...(cookieDomain == null ? {} : { domain: cookieDomain }),
        }
        setCookie(c, 'state', state, cookieOptions)
        setCookie(c, 'nonce', nonce, cookieOptions)
        setCookie(c, 'code_verifier', code_verifier, cookieOptions)
        const continueUrl = env.OIDC_AUTH_EXTERNAL_URL
          ? (() => {
              const externalUrl = new URL(env.OIDC_AUTH_EXTERNAL_URL)
              const originalUrl = new URL(c.req.url)
              externalUrl.pathname = `${externalUrl.pathname.replace(/\/$/, '')}${
                originalUrl.pathname
              }`
              externalUrl.search = originalUrl.search
              externalUrl.hash = originalUrl.hash
              return externalUrl.toString()
            })()
          : c.req.url
        setCookie(c, 'continue', continueUrl, cookieOptions)
        return c.redirect(url)
      }
    } catch (error) {
      if (hookErrors.get(c) === error) {
        throw error
      }
      deleteSessionCookie(c, env)
      throw new HTTPException(500, { message: 'Invalid session' })
    }
    await next()
    c.res.headers.set('Cache-Control', 'private, no-cache')
    // Workaround to set the session cookie when the response is returned by the origin server,
    // unless the handler has revoked the session
    const session_jwt = c.get('oidcAuthJwt')
    if (session_jwt !== undefined && c.get('oidcAuth') !== null) {
      setCookie(c, env.OIDC_COOKIE_NAME, session_jwt, {
        path: env.OIDC_COOKIE_PATH,
        httpOnly: true,
        secure: env.OIDC_COOKIE_SECURE !== 'false',
        ...(env.OIDC_COOKIE_DOMAIN == null ? {} : { domain: env.OIDC_COOKIE_DOMAIN }),
      })
    }
  })
}
