import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import jwt from 'jsonwebtoken'
import * as oauth2 from 'oauth4webapi'
import crypto from 'node:crypto'

const MOCK_ISSUER = 'https://accounts.google.com'
const MOCK_CLIENT_ID = 'CLIENT_ID_001'
const MOCK_CLIENT_SECRET = 'CLIENT_SECRET_001'
const MOCK_CUSTOM_CLIENT: oauth2.Client = {
  client_id: MOCK_CLIENT_ID,
  client_secret: 'CUSTOM_CLIENT_SECRET_001',
  token_endpoint_auth_method: 'client_secret_basic',
}
const MOCK_REDIRECT_URI = 'http://localhost/callback'
const MOCK_SUBJECT = 'USER_ID_001'
const MOCK_EMAIL = 'user001@example.com'
const MOCK_NAME = 'John Doe'
const MOCK_STATE = crypto.randomBytes(16).toString('hex') // 32 bytes
const MOCK_NONCE = crypto.randomBytes(16).toString('hex') // 32 bytes
const MOCK_AUTH_SECRET = crypto.randomBytes(16).toString('hex') // 32 bytes
const MOCK_AUTH_EXPIRES = '3600'
const MOCK_ID_TOKEN = jwt.sign(
  {
    iss: MOCK_ISSUER,
    aud: MOCK_CLIENT_ID,
    sub: MOCK_SUBJECT,
    email: MOCK_EMAIL,
    name: MOCK_NAME,
    exp: Math.floor(Date.now() / 1000) + 10 * 60, // 10 minutes
    nonce: MOCK_NONCE,
  },
  `-----BEGIN PRIVATE KEY-----
MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQDDp5RtVoTDMre1
HZrPhMr3ic1fQPqRWnKs6f27DoBxA8JOsaHE15ApnLBlDLWKnoLoCNrHCuYGoh/+
WQuxS5LtyZb7Goe1DXjdoEohLjZS1kW0+PgDRCpzon1XHdjo5LdPV+ImhxSxeIFd
vn4NDEhQa5uKKCSZblvz3PgKR36AEM1313qcewgt5YgkQAvaBZFDI5C+FId8w8hf
rYL0W9GPGu4D/gfXHi74habcSni/HkEtRaqsnDh6JAi6pGZNeUnzeNHTcfFqj0ce
SSYTQNJhLqFrRUCLa9kQSOMcxRFBiUAcRGgjXiB4r9vZpIa1H3RGUNf2wOOxVxLF
dIl7dEzrAgMBAAECggEASjF+I4gviCXvbArx7ceZgA0NiBWH7x6xZcjFou1432Jh
iJ3rjk2AKYd1jJwpK4u4cG0LKXeEivdn0nfJ602RRgKv8kC5PXsCXmiuM67mgrsm
a94Njo+G2ZrAlQyIeKhiqv/Ujm+i9TmRNQ9LlX8W3QgxT06xsk0bKXqdxKgf3EfY
MUAQkD2sH7i/Wn2fBj9b6wdTsWQC7SRC7UgTvadvNoinILVyZxwjYY/3BZQRbMUm
687oCLSBeNdixxF9Ip1uvtNPBap6lvkZp1U9y1iteSftcLYd82ZvTvc4qjB800XU
RQRSkF5VddtHgT2kManF3hGjJHKeHsCaY6VyLxn5IQKBgQD42QtVweayQCTgL2VO
V+/SpP68hLTO4sfUz2FCuaW4F+6wvs0D3NUw7ZheCtuxr3enoIr5mrYx3BdR79ge
wQYBppofzXPXPKPQFtmHT3cwLXpwB6knyEMyJ3WpBVAPgcoJbYUOIRcO2eBgMxGR
9XMOU9FKLAsZ5TgDlJqd5pubZwKBgQDJRydu5OYKDtSRLbSxhOdJFF2fBb+ZcIAM
7exmaFUjQHSTiYr5DYraDdvue7JcvxIQFWJFCYdRGacRX9Rvjnvr1gRBHVb5+/FP
OLowCzWz+7F86MkQYd9SgmhD7MIG8XPlxR13NyIMglS49O6euNrB6oKCEYWDE8nB
ZS6TUSWT3QKBgQCs/nYa0AmIsX7xOwG6TPe0AG/2rmrjyFQTZXe/4z+Jk1mkFYCA
xuyObx4VgoboJ4uPRNRYYW13jAHKPGqKNrXuP9u1cCav4sAe0UO4BU5ed78+UpUN
yvKr0zLApajanufNVg3BnM9iy6RoPBhi17d8plhAsA2nmuot0wkJ7F8Q0QKBgECo
f+1q0M84VmbQ1PQV6qqaRTz5fsRO1IPSxpdbOsZZRVnD3IYHKKzFuPoSeIi8xJOw
GuJsnjCaWgYFz9uKXRq0pKc6Qp+JpMo7Qex/HWBVIX4r1bNSjYgW5mGzo9zRIdcV
DFMoveJg19CWtjT80yFqMUSRVl92MuDSnTSr47NtAoGBAJGu7TU6+qRGN6Bp38+A
jc1vz90U86BT9PnNbCzmVP3xdRfLLGZm6JWCVYNt1mm3/KAyK8bkviw4bHilcIMj
HfRCXKFdIfHsYcxAhUkKDpNguFv06xjbrlP6vPkqkp/4Td4sGQ8dAVmrcwpdv56o
UlMwcdSLCKw3qpSJOA08k7pz
-----END PRIVATE KEY-----`,
  { algorithm: 'RS256' }
)
const MOCK_JWT_ACTIVE_SESSION = jwt.sign(
  {
    sub: MOCK_SUBJECT,
    email: MOCK_EMAIL,
    rtk: 'DUMMY_REFRESH_TOKEN',
    rtkexp: Math.floor(Date.now() / 1000) + 10 * 60, // 10 minutes
    ssnexp: Math.floor(Date.now() / 1000) + 10 * 60, // 10 minutes
  },
  MOCK_AUTH_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
)
const MOCK_JWT_TOKEN_EXPIRED_SESSION = jwt.sign(
  {
    sub: MOCK_SUBJECT,
    email: MOCK_EMAIL,
    rtk: 'DUMMY_REFRESH_TOKEN',
    rtkexp: Math.floor(Date.now() / 1000) - 1, // expired
    ssnexp: Math.floor(Date.now() / 1000) + 10 * 60, // 10 minutes
  },
  MOCK_AUTH_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
)
const MOCK_JWT_EXPIRED_SESSION = jwt.sign(
  {
    sub: MOCK_SUBJECT,
    email: MOCK_EMAIL,
    rtk: 'DUMMY_REFRESH_TOKEN',
    rtkexp: Math.floor(Date.now() / 1000) - 1, // expired
    ssnexp: Math.floor(Date.now() / 1000) - 1, // expired
  },
  MOCK_AUTH_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
)
const MOCK_JWT_INCORRECT_SECRET = jwt.sign(
  {
    sub: MOCK_SUBJECT,
    email: MOCK_EMAIL,
    rtk: 'DUMMY_REFRESH_TOKEN',
    rtkexp: Math.floor(Date.now() / 1000) + 10 * 60, // 10 minutes
    ssnexp: Math.floor(Date.now() / 1000) + 10 * 60, // 10 minutes
  },
  'incorrect-secret',
  { algorithm: 'HS256', expiresIn: '1h' }
)
const MOCK_JWT_INVALID_ALGORITHM = jwt.sign(
  {
    sub: MOCK_SUBJECT,
    email: MOCK_EMAIL,
    rtk: 'DUMMY_REFRESH_TOKEN',
    rtkexp: Math.floor(Date.now() / 1000) + 10 * 60, // 10 minutes
    ssnexp: Math.floor(Date.now() / 1000) + 10 * 60, // 10 minutes
  },
  null,
  { algorithm: 'none', expiresIn: '1h' }
)
const MOCK_JWT_HS384_SESSION = jwt.sign(
  {
    sub: MOCK_SUBJECT,
    email: MOCK_EMAIL,
    rtk: 'DUMMY_REFRESH_TOKEN',
    rtkexp: Math.floor(Date.now() / 1000) + 10 * 60, // 10 minutes
    ssnexp: Math.floor(Date.now() / 1000) + 10 * 60, // 10 minutes
  },
  MOCK_AUTH_SECRET,
  { algorithm: 'HS384', expiresIn: '1h' }
)
vi.mock(import('oauth4webapi'), async (importOriginal) => {
  const original = await importOriginal()

  return {
    ...original,
    discoveryRequest: vi.fn(async () => {
      return new Response(
        JSON.stringify({
          issuer: MOCK_ISSUER,
          authorization_endpoint: `${MOCK_ISSUER}/auth`,
          token_endpoint: `${MOCK_ISSUER}/token`,
          revocation_endpoint: `${MOCK_ISSUER}/revoke`,
          scopes_supported: ['openid', 'email', 'profile'],
        })
      )
    }),
    generateRandomState: vi.fn(() => MOCK_STATE),
    generateRandomNonce: vi.fn(() => MOCK_NONCE),
    authorizationCodeGrantRequest: vi.fn(async () => {
      return new Response(
        JSON.stringify({
          access_token: 'DUMMY_ACCESS_TOKEN',
          expires_in: 3599,
          refresh_token: 'DUUMMY_REFRESH_TOKEN',
          scope: 'https://www.googleapis.com/auth/userinfo.email openid',
          token_type: 'Bearer',
          id_token: MOCK_ID_TOKEN,
        })
      )
    }),
    refreshTokenGrantRequest: vi.fn(async () => {
      return new Response(
        JSON.stringify({
          access_token: 'DUMMY_ACCESS_TOKEN',
          expires_in: 3599,
          refresh_token: 'DUUMMY_REFRESH_TOKEN_RENEWED',
          scope: 'https://www.googleapis.com/auth/userinfo.email openid',
          token_type: 'Bearer',
          id_token: MOCK_ID_TOKEN,
        })
      )
    }),
    revocationRequest: vi.fn(async () => {
      return new Response(JSON.stringify({}))
    }),
  }
})

const {
  oidcAuthMiddleware,
  getAuth,
  processOAuthCallback,
  revokeSession,
  initOidcAuthMiddleware,
  getClient,
  setClient,
  setClientAuth,
} = await import('.')

const app = new Hono()
app.get('/logout', async (c) => {
  await revokeSession(c)
  return c.text('OK')
})
app.get('/callback-custom', async (c) => {
  c.set('oidcClaimsHook', async (orig, claims, response) => ({
    name: (claims?.name as string) ?? orig?.name ?? '',
    sub: claims?.sub ?? orig?.sub ?? '',
    token: response.access_token,
  }))
  return processOAuthCallback(c)
})
app.get('/callback-client-secret-post', async (c) => {
  setClientAuth(c, oauth2.ClientSecretPost(MOCK_CLIENT_SECRET))
  return processOAuthCallback(c)
})
app.get('/callback-custom-client', async (c) => {
  setClient(c, MOCK_CUSTOM_CLIENT)
  return processOAuthCallback(c)
})
app.use('/*', oidcAuthMiddleware())
app.all('/*', async (c) => {
  const auth = await getAuth(c)
  return c.text(`Hello ${auth?.email}! Refresh token: ${auth?.rtk}`)
})

beforeEach(() => {
  process.env.OIDC_ISSUER = MOCK_ISSUER
  process.env.OIDC_CLIENT_ID = MOCK_CLIENT_ID
  process.env.OIDC_CLIENT_SECRET = MOCK_CLIENT_SECRET
  process.env.OIDC_REDIRECT_URI = MOCK_REDIRECT_URI
  process.env.OIDC_AUTH_SECRET = MOCK_AUTH_SECRET
  process.env.OIDC_AUTH_EXPIRES = MOCK_AUTH_EXPIRES
  delete process.env.OIDC_SCOPES
  delete process.env.OIDC_COOKIE_PATH
  delete process.env.OIDC_COOKIE_NAME
  delete process.env.OIDC_COOKIE_DOMAIN
  delete process.env.OIDC_COOKIE_SECURE
  delete process.env.OIDC_AUDIENCE
  delete process.env.OIDC_AUTH_EXTERNAL_URL
  delete process.env.OIDC_JWT_ALG
})
describe('oidcAuthMiddleware()', () => {
  test('Should respond with 200 OK if session is active', async () => {
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(`Hello ${MOCK_EMAIL}! Refresh token: DUMMY_REFRESH_TOKEN`)
  })
  test('Should respond with 200 OK with renewed refresh token', async () => {
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_TOKEN_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(
      `Hello ${MOCK_EMAIL}! Refresh token: DUUMMY_REFRESH_TOKEN_RENEWED`
    )
  })
  test('Should redirect to authorization endpoint if session is expired', async () => {
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toMatch(/scope=openid(%20|\+)email(%20|\+)profile&/)
    expect(res.headers.get('location')).toMatch('access_type=offline&prompt=consent')
    expect(res.headers.get('set-cookie')).toMatch(`state=${MOCK_STATE}`)
    expect(res.headers.get('set-cookie')).toMatch(`nonce=${MOCK_NONCE}`)
    expect(res.headers.get('set-cookie')).toMatch('code_verifier=')
    expect(res.headers.get('set-cookie')).toMatch('continue=http%3A%2F%2Flocalhost%2F')
  })
  test('Should invoke oidcAuthRefreshErrorHook when the refresh-token grant is rejected', async () => {
    // A rejected refresh (e.g. the refresh token was revoked) makes
    // processRefreshTokenResponse throw a ResponseBodyError; getAuth otherwise
    // swallows it and redirects. The hook must fire with the OAuth2 error, and a
    // header it sets must ride the resulting redirect.
    const refreshTokenGrantRequest = vi.mocked(oauth2.refreshTokenGrantRequest)
    refreshTokenGrantRequest.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Bad Request' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      })
    )
    const seen: unknown[] = []
    const hookApp = new Hono()
    hookApp.use('/*', async (c, next) => {
      c.set('oidcAuthRefreshErrorHook', (error, ctx) => {
        seen.push(error)
        if (error instanceof oauth2.ResponseBodyError && error.error === 'invalid_grant') {
          ctx.header('x-refresh-dead', '1')
        }
      })
      await next()
    })
    hookApp.use('/*', oidcAuthMiddleware())
    hookApp.all('/*', (c) => c.text('OK'))

    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_TOKEN_EXPIRED_SESSION}` },
    })
    const res = await hookApp.request(req, {}, {})
    expect(res.status).toBe(302) // refresh failed → redirect to re-authenticate
    expect(res.headers.get('x-refresh-dead')).toBe('1') // header set in the hook rode the redirect
    expect(res.headers.get('set-cookie')).toMatch('oidc-auth=;') // session cookie cleared
    expect(seen).toHaveLength(1)
    expect(seen[0]).toBeInstanceOf(oauth2.ResponseBodyError)
    expect((seen[0] as oauth2.ResponseBodyError).error).toBe('invalid_grant')
  })
  test('Should respond with the error thrown by oidcAuthRefreshErrorHook', async () => {
    vi.mocked(oauth2.refreshTokenGrantRequest).mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'too_many_requests' }), {
        status: 429,
        headers: { 'content-type': 'application/json' },
      })
    )
    const hookApp = new Hono()
    hookApp.use('/*', async (c, next) => {
      c.set('oidcAuthRefreshErrorHook', () => {
        throw new HTTPException(503, { message: 'Authentication temporarily unavailable' })
      })
      await next()
    })
    hookApp.use('/*', oidcAuthMiddleware())
    hookApp.all('/*', (c) => c.text('OK'))

    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_TOKEN_EXPIRED_SESSION}` },
    })
    const res = await hookApp.request(req, {}, {})
    expect(res.status).toBe(503)
    expect(await res.text()).toBe('Authentication temporarily unavailable')
    expect(res.headers.get('set-cookie')).toBeNull() // the session is kept, so a retry can succeed
  })
  test('Should still redirect on a rejected refresh when no oidcAuthRefreshErrorHook is set', async () => {
    // The hook is optional — behaviour is unchanged when it is absent.
    const refreshTokenGrantRequest = vi.mocked(oauth2.refreshTokenGrantRequest)
    refreshTokenGrantRequest.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Bad Request' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      })
    )
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_TOKEN_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res.status).toBe(302)
  })
  test('Should swallow revocationRequest failure on expired session', async () => {
    // Regression for #1851: revokeSession() rejection used to escape getAuth().
    const revocationRequest = vi.mocked(oauth2.revocationRequest)
    revocationRequest.mockRejectedValueOnce(new Error('invalid_grant'))
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => unhandled.push(reason)
    process.on('unhandledRejection', onUnhandled)
    try {
      const req = new Request('http://localhost/', {
        method: 'GET',
        headers: { cookie: `oidc-auth=${MOCK_JWT_EXPIRED_SESSION}` },
      })
      const res = await app.request(req, {}, {})
      expect(res.status).toBe(302)
      await new Promise((resolve) => setImmediate(resolve))
      expect(revocationRequest).toHaveBeenCalled()
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })
  test('Should use custom scope, if defined', async () => {
    process.env.OIDC_SCOPES = 'openid email'
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toMatch(/scope=openid(%20|\+)email&/)
    expect(res.headers.get('location')).toMatch('access_type=offline&prompt=consent')
    expect(res.headers.get('set-cookie')).toMatch(`state=${MOCK_STATE}`)
    expect(res.headers.get('set-cookie')).toMatch(`nonce=${MOCK_NONCE}`)
    expect(res.headers.get('set-cookie')).toMatch('code_verifier=')
    expect(res.headers.get('set-cookie')).toMatch('continue=http%3A%2F%2Flocalhost%2F')
  })
  test('Custom scope is limited to supported scopes', async () => {
    process.env.OIDC_SCOPES = 'openid email salary'
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
  test('Should use custom scope if the IdP does not list its supported scopes', async () => {
    vi.mocked(oauth2.discoveryRequest).mockImplementationOnce(
      async () =>
        new Response(
          JSON.stringify({
            issuer: MOCK_ISSUER,
            authorization_endpoint: `${MOCK_ISSUER}/auth`,
            token_endpoint: `${MOCK_ISSUER}/token`,
          })
        )
    )
    process.env.OIDC_SCOPES = 'openid email'
    const res = await app.request('http://localhost/', {}, {})
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toMatch(/scope=openid(%20|\+)email&/)
  })
  test('Should respond with 500 if no scope is configured and the IdP does not list any', async () => {
    vi.mocked(oauth2.discoveryRequest).mockImplementationOnce(
      async () =>
        new Response(
          JSON.stringify({
            issuer: MOCK_ISSUER,
            authorization_endpoint: `${MOCK_ISSUER}/auth`,
            token_endpoint: `${MOCK_ISSUER}/token`,
            scopes_supported: [],
          })
        )
    )
    const res = await app.request('http://localhost/', {}, {})
    expect(res.status).toBe(500)
  })
  test('Should redirect to authorization endpoint if no session cookie is found', async () => {
    const req = new Request('http://localhost/', {
      method: 'GET',
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
  })
  test('Should delete session and redirect to authorization endpoint if the key of the session JWT is icorrect', async () => {
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_INCORRECT_SECRET}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('set-cookie')).toMatch(new RegExp('oidc-auth=; Max-Age=0; Path=/($|,)'))
  })
  test('Should delete session and redirect to authorization endpoint if the algorithm of the session JWT is invalid', async () => {
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_INVALID_ALGORITHM}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('set-cookie')).toMatch(new RegExp('oidc-auth=; Max-Age=0; Path=/($|,)'))
  })
  test('Should return an error when OIDC_ISSUER is undefined', async () => {
    delete process.env.OIDC_ISSUER
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
  test('Should return an error when OIDC_CLIENT_ID is undefined', async () => {
    delete process.env.OIDC_CLIENT_ID
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
  test('Should return an error when OIDC_CLIENT_SECRET is undefined', async () => {
    delete process.env.OIDC_CLIENT_SECRET
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
  test('Should return an error when OIDC_REDIRECT_URI is a relative path', async () => {
    process.env.OIDC_REDIRECT_URI = '../callback'
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
  test('Should return an error when OIDC_AUTH_SECRET is undefined', async () => {
    delete process.env.OIDC_AUTH_SECRET
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
  test('Should return an error when OIDC_AUTH_SECRET is too short', async () => {
    process.env.OIDC_AUTH_SECRET = '1234567890123456789012345678901'
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
  test('Should Domain attribute of the cookie not set if env value not defined', async () => {
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('set-cookie')).not.toMatch('Domain=')
  })
  test('Should Domain attribute of the cookie set if env value defined (with renewed refresh token)', async () => {
    const MOCK_COOKIE_DOMAIN = (process.env.OIDC_COOKIE_DOMAIN = 'example.com')
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_TOKEN_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toMatch(`Domain=${MOCK_COOKIE_DOMAIN}`)
  })
  test('Should Domain attribute of the cookie set if env value defined (if session is expired)', async () => {
    const MOCK_COOKIE_DOMAIN = (process.env.OIDC_COOKIE_DOMAIN = 'example.com')
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('set-cookie')).toMatch(`Domain=${MOCK_COOKIE_DOMAIN}`)
  })
  test('Should delete the domain-scoped session cookie when the session JWT is invalid', async () => {
    // With OIDC_COOKIE_DOMAIN set the session cookie is stored domain-scoped, so
    // invalidating the session must delete that cookie too - deleting only the
    // host-only cookie would keep the old (still valid) session JWT alive.
    const MOCK_COOKIE_DOMAIN = (process.env.OIDC_COOKIE_DOMAIN = 'example.com')
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_INCORRECT_SECRET}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    const deletions = res.headers.getSetCookie().filter((v) => v.startsWith('oidc-auth=;'))
    expect(deletions).toHaveLength(2)
    expect(deletions.some((v) => v.includes(`Domain=${MOCK_COOKIE_DOMAIN}`))).toBe(true)
  })
  test('Should delete the domain-scoped session cookie when the refresh-token grant is rejected', async () => {
    const MOCK_COOKIE_DOMAIN = (process.env.OIDC_COOKIE_DOMAIN = 'example.com')
    const refreshTokenGrantRequest = vi.mocked(oauth2.refreshTokenGrantRequest)
    refreshTokenGrantRequest.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Bad Request' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      })
    )
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_TOKEN_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    const deletions = res.headers.getSetCookie().filter((v) => v.startsWith('oidc-auth=;'))
    expect(deletions).toHaveLength(2)
    expect(deletions.some((v) => v.includes(`Domain=${MOCK_COOKIE_DOMAIN}`))).toBe(true)
  })
  test('Should renew the session cookie only with the configured domain (no host-only duplicate)', async () => {
    const MOCK_COOKIE_DOMAIN = (process.env.OIDC_COOKIE_DOMAIN = 'example.com')
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_TOKEN_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    const sessionCookies = res.headers.getSetCookie().filter((v) => v.startsWith('oidc-auth='))
    expect(sessionCookies.length).toBeGreaterThan(0)
    for (const value of sessionCookies) {
      expect(value).toContain(`Domain=${MOCK_COOKIE_DOMAIN}`)
    }
  })
  test('Should use custom audience if defined', async () => {
    process.env.OIDC_AUDIENCE = 'audience'
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toMatch(/audience=audience/)
  })
  test('Should not set audience if not defined', async () => {
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).not.toMatch(/audience=/)
  })
  test('Should use external URL for continue cookie when OIDC_AUTH_EXTERNAL_URL is set', async () => {
    process.env.OIDC_AUTH_EXTERNAL_URL = 'https://public.example.com/app'
    const req = new Request('http://internal.host/sub/path?q=1#hash', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    const expectedContinueUrl = 'https://public.example.com/app/sub/path?q=1#hash'
    expect(res.headers.get('set-cookie')).toMatch(
      `continue=${encodeURIComponent(expectedContinueUrl)}`
    )
  })
  test('Should return an error when OIDC_AUTH_EXTERNAL_URL is an invalid URL', async () => {
    process.env.OIDC_AUTH_EXTERNAL_URL = 'invalid-url'
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_EXPIRED_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
  test('Should use HS256 as default algorithm when OIDC_JWT_ALG is not set', async () => {
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(`Hello ${MOCK_EMAIL}! Refresh token: DUMMY_REFRESH_TOKEN`)
  })
  test('Should respond with 200 OK when OIDC_JWT_ALG is HS384 and session uses HS384', async () => {
    process.env.OIDC_JWT_ALG = 'HS384'
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_HS384_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(`Hello ${MOCK_EMAIL}! Refresh token: DUMMY_REFRESH_TOKEN`)
  })
})
describe('processOAuthCallback()', () => {
  test('Should successfully process the OAuth2.0 callback and redirect to the continue URL', async () => {
    const req = new Request(`${MOCK_REDIRECT_URI}?code=1234&state=${MOCK_STATE}`, {
      method: 'GET',
      headers: {
        cookie: `state=${MOCK_STATE}; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F1234`,
      },
    })
    const res = await app.request(req, {}, {})
    const { email, name, sub } = JSON.parse(
      atob(
        res.headers
          .get('set-cookie')
          ?.match(/oidc-auth=[^;]+/)?.[0]
          ?.split('.')[1] as string
      )
    )
    expect(sub).toBe(MOCK_SUBJECT)
    expect(email).toBe(MOCK_EMAIL)
    expect(name).toBeUndefined()
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('http://localhost/1234')
  })
  test('Should default to client_secret_basic for the token exchange', async () => {
    const req = new Request(`${MOCK_REDIRECT_URI}?code=1234&state=${MOCK_STATE}`, {
      method: 'GET',
      headers: {
        cookie: `state=${MOCK_STATE}; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F1234`,
      },
    })
    await app.request(req, {}, {})
    const authorizationCodeGrantRequest = vi.mocked(oauth2.authorizationCodeGrantRequest)
    expect(authorizationCodeGrantRequest).toHaveBeenCalled()
    const clientAuth = authorizationCodeGrantRequest.mock.calls.at(-1)?.[2]
    const headers = new Headers()
    const body = new URLSearchParams()
    await clientAuth?.({ issuer: MOCK_ISSUER }, { client_id: MOCK_CLIENT_ID }, body, headers)
    expect(headers.get('authorization')).toMatch(/^Basic /)
    expect(body.get('client_secret')).toBeNull()
  })
  test('setClientAuth() should authenticate the token exchange with client_secret_post so Google receives the client secret byte-for-byte', async () => {
    // Regression for #1992: oauth4webapi v3's ClientSecretBasic percent-encodes
    // '-', '_' and '.' per RFC 6749 Appendix B. Google rejects that encoding, so
    // consumers whose client secret contains those characters can opt in to
    // client_secret_post via setClientAuth(), sending the secret unencoded in the
    // token request body instead of a Basic auth header.
    const req = new Request(
      `${MOCK_REDIRECT_URI}-client-secret-post?code=1234&state=${MOCK_STATE}`,
      {
        method: 'GET',
        headers: {
          cookie: `state=${MOCK_STATE}; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F1234`,
        },
      }
    )
    await app.request(req, {}, {})
    const authorizationCodeGrantRequest = vi.mocked(oauth2.authorizationCodeGrantRequest)
    expect(authorizationCodeGrantRequest).toHaveBeenCalled()
    const clientAuth = authorizationCodeGrantRequest.mock.calls.at(-1)?.[2]
    const headers = new Headers()
    const body = new URLSearchParams()
    await clientAuth?.({ issuer: MOCK_ISSUER }, { client_id: MOCK_CLIENT_ID }, body, headers)
    expect(headers.get('authorization')).toBeNull()
    expect(body.get('client_secret')).toBe(MOCK_CLIENT_SECRET)
  })
  test('setClient() should override the client metadata used for the token exchange', async () => {
    const req = new Request(`${MOCK_REDIRECT_URI}-custom-client?code=1234&state=${MOCK_STATE}`, {
      method: 'GET',
      headers: {
        cookie: `state=${MOCK_STATE}; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F1234`,
      },
    })
    const res = await app.request(req, {}, {})
    expect(res.status).toBe(302)
    const authorizationCodeGrantRequest = vi.mocked(oauth2.authorizationCodeGrantRequest)
    expect(authorizationCodeGrantRequest).toHaveBeenCalled()
    const client = authorizationCodeGrantRequest.mock.calls.at(-1)?.[1]
    expect(client).toEqual(MOCK_CUSTOM_CLIENT)
    expect(client?.client_secret).not.toBe(MOCK_CLIENT_SECRET)
  })
  test('Verify default callback path when OIDC_REDIRECT_URI is undefined', async () => {
    delete process.env.OIDC_REDIRECT_URI
    const req = new Request(`${MOCK_REDIRECT_URI}?code=1234&state=${MOCK_STATE}`, {
      method: 'GET',
      headers: {
        cookie: `state=${MOCK_STATE}; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F1234`,
      },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
  })
  test('Should respond with customized claims', async () => {
    const req = new Request(`${MOCK_REDIRECT_URI}-custom?code=1234&state=${MOCK_STATE}`, {
      method: 'GET',
      headers: {
        cookie: `state=${MOCK_STATE}; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F1234`,
      },
    })
    const res = await app.request(req, {}, {})
    const { email, name, sub } = JSON.parse(
      atob(
        res.headers
          .get('set-cookie')
          ?.match(/oidc-auth=[^;]+/)?.[0]
          ?.split('.')[1] as string
      )
    )
    expect(sub).toBe(MOCK_SUBJECT)
    expect(email).toBeUndefined()
    expect(name).toBe(MOCK_NAME)
    const path = new URL(MOCK_REDIRECT_URI).pathname
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp(`state=; Max-Age=0; Path=${path}($|,)`)
    )
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp(`nonce=; Max-Age=0; Path=${path}($|,)`)
    )
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp(`code_verifier=; Max-Age=0; Path=${path}($|,)`)
    )
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp(`continue=; Max-Age=0; Path=${path}($|,)`)
    )
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp('oidc-auth=[^;]+; Path=/; HttpOnly; Secure')
    )
    expect(res.headers.get('location')).toBe('http://localhost/1234')
  })
  test('Should restrict the auth cookie to a given path', async () => {
    const MOCK_COOKIE_PATH = (process.env.OIDC_COOKIE_PATH = '/some/subpath/for/authentication')
    process.env.OIDC_REDIRECT_URI = `http://localhost${MOCK_COOKIE_PATH}/callback`
    const parentApp = new Hono().route(MOCK_COOKIE_PATH, app)
    const path = new URL(process.env.OIDC_REDIRECT_URI).pathname
    const req = new Request(`${process.env.OIDC_REDIRECT_URI}?code=1234&state=${MOCK_STATE}`, {
      method: 'GET',
      headers: {
        cookie: `state=${MOCK_STATE}; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F1234`,
      },
    })
    const res = await parentApp.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp(`state=; Max-Age=0; Path=${path}($|,)`)
    )
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp(`nonce=; Max-Age=0; Path=${path}($|,)`)
    )
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp(`code_verifier=; Max-Age=0; Path=${path}($|,)`)
    )
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp(`continue=; Max-Age=0; Path=${path}($|,)`)
    )
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp(`oidc-auth=[^;]+; Path=${process.env.OIDC_COOKIE_PATH}; HttpOnly; Secure`)
    )
    expect(res.headers.get('location')).toBe('http://localhost/1234')
  })
  test('Should respond with custom cookie name', async () => {
    const MOCK_COOKIE_NAME = (process.env.OIDC_COOKIE_NAME = 'custom-auth-cookie')
    const defaultOidcAuthCookiePath = '/'
    const req = new Request(`${MOCK_REDIRECT_URI}?code=1234&state=${MOCK_STATE}`, {
      method: 'GET',
      headers: {
        cookie: `state=${MOCK_STATE}; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F1234`,
      },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(302)
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp(`${MOCK_COOKIE_NAME}=[^;]+; Path=${defaultOidcAuthCookiePath}; HttpOnly; Secure`)
    )
  })
  test('Should return an error if the state parameter does not match', async () => {
    const req = new Request(`${MOCK_REDIRECT_URI}?code=1234&state=${MOCK_STATE}`, {
      method: 'GET',
      headers: {
        cookie: `state=abcd; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F1234`,
      },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
  test('Should return an error if the code parameter is missing', async () => {
    const req = new Request(`${MOCK_REDIRECT_URI}?state=${MOCK_STATE}`, {
      method: 'GET',
      headers: {
        cookie: `state=${MOCK_STATE}; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F1234`,
      },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
  test('Should return an error if received OAuth2.0 error', async () => {
    const req = new Request(
      `${MOCK_REDIRECT_URI}?error=invalid_grant&error_description=Bad+Request&state=1234`,
      {
        method: 'GET',
        headers: { cookie: 'state=1234; nonce=1234; code_verifier=1234' },
      }
    )
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
})
describe('RevokeSession()', () => {
  test('Should successfully revoke the session', async () => {
    const req = new Request('http://localhost/logout', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toMatch(new RegExp('oidc-auth=; Max-Age=0; Path=/($|,)'))
  })
  test('Should not throw if the key of the session JWT is incorrect', async () => {
    vi.mocked(oauth2.revocationRequest).mockClear()
    const res = await app.request('http://localhost/logout', {
      headers: { cookie: `oidc-auth=${MOCK_JWT_INCORRECT_SECRET}` },
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toMatch(new RegExp('oidc-auth=; Max-Age=0; Path=/($|,)'))
    expect(oauth2.revocationRequest).not.toHaveBeenCalled()
  })
  test('Should revoke the session of the given path', async () => {
    const MOCK_COOKIE_PATH = (process.env.OIDC_COOKIE_PATH = '/some/subpath/for/authentication')
    const parentApp = new Hono().route(MOCK_COOKIE_PATH, app)
    const req = new Request(`http://localhost${MOCK_COOKIE_PATH}/logout`, {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })
    const res = await parentApp.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toMatch(
      new RegExp(`oidc-auth=; Max-Age=0; Path=${MOCK_COOKIE_PATH}($|,)`)
    )
  })
  test('Should revoke domain-scoped session cookie with Domain attribute', async () => {
    const MOCK_COOKIE_DOMAIN = 'example.com'
    process.env.OIDC_COOKIE_DOMAIN = MOCK_COOKIE_DOMAIN

    const req = new Request('http://localhost/logout', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })

    const res = await app.request(req)
    expect(res.status).toBe(200)

    const setCookieHeader = res.headers.get('set-cookie')
    expect(setCookieHeader).toBeDefined()

    const cookieStrings = setCookieHeader?.split(', ')
    const domainCookie = cookieStrings?.find((c) => c.includes(`Domain=${MOCK_COOKIE_DOMAIN}`))

    expect(domainCookie).toBeDefined()
    expect(domainCookie).toContain('Max-Age=0')
    expect(domainCookie).toContain('Path=/')
  })
  describe('When the session is renewed in the same request', () => {
    const logoutApp = new Hono()
    logoutApp.use('/*', oidcAuthMiddleware())
    logoutApp.get('/logout', async (c) => {
      await revokeSession(c).catch(() => {})
      return c.text('OK')
    })
    const logout = () =>
      logoutApp.request('http://localhost/logout', {
        headers: { cookie: `oidc-auth=${MOCK_JWT_TOKEN_EXPIRED_SESSION}` },
      })

    test('Should delete the session cookie and revoke the renewed refresh token', async () => {
      const res = await logout()
      expect(res.status).toBe(200)
      expect(res.headers.getSetCookie().at(-1)).toMatch(/^oidc-auth=;.*Max-Age=0/)
      expect(vi.mocked(oauth2.revocationRequest).mock.lastCall?.[3]).toBe(
        'DUUMMY_REFRESH_TOKEN_RENEWED'
      )
    })
    test('Should delete the session cookie even if the revocation request fails', async () => {
      vi.mocked(oauth2.revocationRequest).mockRejectedValueOnce(new Error('unreachable'))
      const res = await logout()
      expect(res.headers.getSetCookie().at(-1)).toMatch(/^oidc-auth=;.*Max-Age=0/)
    })
  })
})
describe('initOidcAuthMiddleware()', () => {
  test('Should error if not called first in context', async () => {
    const app = new Hono()
    app.use('/*', oidcAuthMiddleware())
    app.use(initOidcAuthMiddleware({}))
    const req = new Request('http://localhost/', {
      method: 'GET',
      headers: { cookie: `oidc-auth=${MOCK_JWT_ACTIVE_SESSION}` },
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
  })
  test('Should prefer programmatically configured varaiables', async () => {
    let client: oauth2.Client | undefined
    const CUSTOM_OIDC_CLIENT_ID = 'custom-client-id'
    const CUSTOM_OIDC_CLIENT_SECRET = 'custom-client-secret'
    const app = new Hono()
    app.use(
      initOidcAuthMiddleware({
        OIDC_CLIENT_ID: CUSTOM_OIDC_CLIENT_ID,
        OIDC_CLIENT_SECRET: CUSTOM_OIDC_CLIENT_SECRET,
      })
    )
    app.use(async (c) => {
      client = getClient(c)
      return c.text('finished')
    })
    const req = new Request('http://localhost/', {
      method: 'GET',
    })
    const res = await app.request(req, {}, {})
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(client?.client_id).toBe(CUSTOM_OIDC_CLIENT_ID)
    expect(client?.client_secret).toBe(CUSTOM_OIDC_CLIENT_SECRET)
  })
})

describe('Discovery document cache', () => {
  // Each test uses its own issuer so the module-level cache cannot leak between tests.
  let issuerCount = 0
  const nextIssuer = () => `https://cache-test-${++issuerCount}.example.com/`
  const discoveryRequest = vi.mocked(oauth2.discoveryRequest)
  const echoIssuer = (issuer: URL) =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          issuer: issuer.href,
          authorization_endpoint: `${issuer.href}auth`,
          token_endpoint: `${issuer.href}token`,
          scopes_supported: ['openid'],
        })
      )
    )
  const appFor = (config: Partial<Parameters<typeof initOidcAuthMiddleware>[0]>) => {
    const app = new Hono()
    app.use(initOidcAuthMiddleware(config))
    app.use('/*', oidcAuthMiddleware())
    app.get('/*', (c) => c.text('OK'))
    return app
  }
  const discoveryCallsFor = (issuer: string) =>
    discoveryRequest.mock.calls.filter(([url]) => url.href === issuer).length

  beforeEach(() => {
    discoveryRequest.mockImplementation(echoIssuer)
  })

  test('Should fetch the discovery document once across separate requests', async () => {
    const OIDC_ISSUER = nextIssuer()
    const app = appFor({ OIDC_ISSUER })
    for (let i = 0; i < 3; i++) {
      const res = await app.request('http://localhost/')
      expect(res.status).toBe(302)
      expect(res.headers.get('location')).toMatch(new RegExp(`^${OIDC_ISSUER}auth`))
    }
    expect(discoveryCallsFor(OIDC_ISSUER)).toBe(1)
  })
  test('Should share one fetch between concurrent requests', async () => {
    const OIDC_ISSUER = nextIssuer()
    const app = appFor({ OIDC_ISSUER })
    const responses = await Promise.all(
      [1, 2, 3].map(async () => await app.request('http://localhost/'))
    )
    expect(responses.map((res) => res.status)).toEqual([302, 302, 302])
    expect(discoveryCallsFor(OIDC_ISSUER)).toBe(1)
  })
  test('Should cache each issuer separately', async () => {
    const issuerA = nextIssuer()
    const issuerB = nextIssuer()
    await appFor({ OIDC_ISSUER: issuerA }).request('http://localhost/')
    const res = await appFor({ OIDC_ISSUER: issuerB }).request('http://localhost/')
    expect(res.headers.get('location')).toMatch(new RegExp(`^${issuerB}auth`))
    expect(discoveryCallsFor(issuerA)).toBe(1)
    expect(discoveryCallsFor(issuerB)).toBe(1)
  })
  test('Should drop expired entries when a new issuer is cached', async () => {
    const deleteEntry = vi.spyOn(Map.prototype, 'delete')
    const issuerA = nextIssuer()
    const issuerB = nextIssuer()
    const now = Date.now()
    const dateNow = vi.spyOn(Date, 'now').mockReturnValue(now)
    await appFor({ OIDC_ISSUER: issuerA, OIDC_DISCOVERY_CACHE_TTL: '60' }).request(
      'http://localhost/'
    )
    await appFor({ OIDC_ISSUER: issuerB }).request('http://localhost/')
    expect(deleteEntry).not.toHaveBeenCalledWith(issuerA)
    dateNow.mockReturnValue(now + 61 * 1000)
    await appFor({ OIDC_ISSUER: nextIssuer() }).request('http://localhost/')
    expect(deleteEntry).toHaveBeenCalledWith(issuerA)
    expect(deleteEntry).not.toHaveBeenCalledWith(issuerB)
  })
  test('Should not cache a failed discovery request', async () => {
    const OIDC_ISSUER = nextIssuer()
    const app = appFor({ OIDC_ISSUER })
    discoveryRequest.mockRejectedValueOnce(new Error('IdP unavailable'))
    expect((await app.request('http://localhost/')).status).toBe(500)
    expect((await app.request('http://localhost/')).status).toBe(302)
    expect(discoveryCallsFor(OIDC_ISSUER)).toBe(2)
  })
  test('Should fetch again once OIDC_DISCOVERY_CACHE_TTL has passed', async () => {
    const OIDC_ISSUER = nextIssuer()
    const app = appFor({ OIDC_ISSUER, OIDC_DISCOVERY_CACHE_TTL: '60' })
    const now = Date.now()
    const dateNow = vi.spyOn(Date, 'now').mockReturnValue(now)
    await app.request('http://localhost/')
    dateNow.mockReturnValue(now + 59 * 1000)
    await app.request('http://localhost/')
    expect(discoveryCallsFor(OIDC_ISSUER)).toBe(1)
    dateNow.mockReturnValue(now + 61 * 1000)
    await app.request('http://localhost/')
    expect(discoveryCallsFor(OIDC_ISSUER)).toBe(2)
  })
  test('Should not cache when OIDC_DISCOVERY_CACHE_TTL is 0', async () => {
    const OIDC_ISSUER = nextIssuer()
    const app = appFor({ OIDC_ISSUER, OIDC_DISCOVERY_CACHE_TTL: '0' })
    await app.request('http://localhost/')
    await app.request('http://localhost/')
    expect(discoveryCallsFor(OIDC_ISSUER)).toBe(2)
  })
})

describe('OIDC_COOKIE_SECURE', () => {
  const secureAttribute = /;\s*secure\s*(?:[;=]|$)/i

  test('Should complete login over HTTP when insecure cookies are explicitly allowed', async () => {
    process.env.OIDC_COOKIE_SECURE = 'false'
    const redirect = await app.request('http://localhost/')
    expect(redirect.status).toBe(302)
    const cookies = redirect.headers
      .getSetCookie()
      .filter((cookie) => !secureAttribute.test(cookie))
      .map((cookie) => cookie.split(';')[0])
      .join('; ')
    const callback = await app.request(`${MOCK_REDIRECT_URI}?code=1234&state=${MOCK_STATE}`, {
      headers: { cookie: cookies },
    })
    expect(callback.status).toBe(302)
    expect(callback.headers.get('location')).toBe('http://localhost/')

    const sessionCookies = callback.headers
      .getSetCookie()
      .filter((cookie) => cookie.startsWith('oidc-auth=') && !secureAttribute.test(cookie))
      .map((cookie) => cookie.split(';')[0])
      .join('; ')
    const res = await app.request('http://localhost/', { headers: { cookie: sessionCookies } })
    expect(res.status).toBe(200)
    expect(await res.text()).toContain(`Hello ${MOCK_EMAIL}!`)
  })

  test.each(['', 'FALSE', '0'])('Should reject invalid values (%j)', async (value) => {
    process.env.OIDC_COOKIE_SECURE = value
    const res = await app.request('http://localhost/')
    expect(res.status).toBe(500)
    expect(await res.text()).toContain('OIDC_COOKIE_SECURE')
  })

  describe.each([
    { name: 'default', value: undefined, config: undefined, secure: true },
    { name: 'enabled', value: 'true', config: undefined, secure: true },
    { name: 'disabled', value: 'false', config: undefined, secure: false },
    {
      name: 'programmatic opt-out with a cookie domain',
      value: 'true',
      config: { OIDC_COOKIE_SECURE: 'false', OIDC_COOKIE_DOMAIN: 'localhost' },
      secure: false,
    },
    {
      name: 'programmatic opt-in',
      value: 'false',
      config: { OIDC_COOKIE_SECURE: 'true' },
      secure: true,
    },
    { name: 'environment fallback', value: 'false', config: {}, secure: false },
  ] as const)('$name', ({ value, config, secure }) => {
    let cookieApp: Hono

    beforeEach(() => {
      vi.stubEnv('OIDC_COOKIE_SECURE', value)
      cookieApp = config ? new Hono().use(initOidcAuthMiddleware(config)).route('/', app) : app
    })

    test('Should set the Secure attribute of all authorization cookies according to configuration', async () => {
      const res = await cookieApp.request('http://localhost/')
      expect(res.status).toBe(302)
      const cookies = res.headers.getSetCookie()
      expect(cookies.map((cookie) => cookie.split('=')[0]).sort()).toEqual([
        'code_verifier',
        'continue',
        'nonce',
        'state',
      ])
      for (const cookie of cookies) {
        expect(cookie).toContain('HttpOnly')
        expect(secureAttribute.test(cookie)).toBe(secure)
      }
    })

    test('Should set the Secure attribute of the callback session cookie according to configuration', async () => {
      const res = await cookieApp.request(`${MOCK_REDIRECT_URI}?code=1234&state=${MOCK_STATE}`, {
        headers: {
          cookie: `state=${MOCK_STATE}; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F1234`,
        },
      })
      expect(res.status).toBe(302)
      const cookies = res.headers.getSetCookie().filter((cookie) => cookie.startsWith('oidc-auth='))
      expect(cookies).toHaveLength(1)
      for (const cookie of cookies) {
        expect(cookie).toContain('HttpOnly')
        expect(secureAttribute.test(cookie)).toBe(secure)
      }
    })

    test('Should set the Secure attribute of refreshed session cookies according to configuration', async () => {
      const res = await cookieApp.request('http://localhost/', {
        headers: { cookie: `oidc-auth=${MOCK_JWT_TOKEN_EXPIRED_SESSION}` },
      })
      expect(res.status).toBe(200)
      const cookies = res.headers.getSetCookie().filter((cookie) => cookie.startsWith('oidc-auth='))
      expect(cookies.length).toBeGreaterThan(0)
      for (const cookie of cookies) {
        expect(cookie).toContain('HttpOnly')
        expect(secureAttribute.test(cookie)).toBe(secure)
      }
    })
  })
})

describe('oidcAuthSignHook', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  })
  const es256PublicKeyPem = publicKey.export({ type: 'spki', format: 'pem' })
  const es256PrivateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' })

  test('Should sign session JWT via oidcAuthSignHook on login and verify locally with public key on subsequent requests and logout', async () => {
    const signSpy = vi.fn(
      async (payload: Record<string, unknown>, c: { req: { path: string } }) => {
        expect(c.req.path).toBe('/callback')
        return await Promise.resolve(jwt.sign(payload, es256PrivateKeyPem, { algorithm: 'ES256' }))
      }
    )

    const kmsApp = new Hono()
    kmsApp.use(
      initOidcAuthMiddleware({
        OIDC_AUTH_SECRET: es256PublicKeyPem,
        OIDC_JWT_ALG: 'ES256',
      })
    )
    kmsApp.use('/*', async (c, next) => {
      c.set('oidcAuthSignHook', signSpy)
      await next()
    })
    kmsApp.get('/logout', async (c) => {
      await revokeSession(c)
      return c.text('Logged out')
    })
    kmsApp.use('/*', oidcAuthMiddleware())
    kmsApp.get('/', async (c) => {
      const auth = await getAuth(c)
      return c.text(`Hello ${auth?.email}! Refresh token: ${auth?.rtk}`)
    })

    const callbackRes = await kmsApp.request(`${MOCK_REDIRECT_URI}?code=1234&state=${MOCK_STATE}`, {
      headers: {
        cookie: `state=${MOCK_STATE}; nonce=${MOCK_NONCE}; code_verifier=1234; continue=http%3A%2F%2Flocalhost%2F`,
      },
    })
    expect(callbackRes.status).toBe(302)
    expect(signSpy).toHaveBeenCalledTimes(1)
    expect(signSpy.mock.calls[0]?.[0]).toMatchObject({
      sub: MOCK_SUBJECT,
      email: MOCK_EMAIL,
      rtk: 'DUUMMY_REFRESH_TOKEN',
    })

    const sessionCookie =
      callbackRes.headers
        .getSetCookie()
        .find((cookie) => cookie.startsWith('oidc-auth='))
        ?.split(';')[0] ?? ''
    expect(sessionCookie).toMatch(/^oidc-auth=/)
    const rawToken = sessionCookie.slice('oidc-auth='.length)
    const decoded = jwt.decode(rawToken, { complete: true })
    expect(decoded?.header.alg).toBe('ES256')

    // Subsequent request verifies locally using the public key without calling the external signer
    const activeRes = await kmsApp.request('http://localhost/', {
      headers: { cookie: sessionCookie },
    })
    expect(activeRes.status).toBe(200)
    expect(await activeRes.text()).toBe(`Hello ${MOCK_EMAIL}! Refresh token: DUUMMY_REFRESH_TOKEN`)
    expect(signSpy).toHaveBeenCalledTimes(1)

    // Logout verifies with the public key and revokes the refresh token
    vi.mocked(oauth2.revocationRequest).mockClear()
    const logoutRes = await kmsApp.request('http://localhost/logout', {
      headers: { cookie: sessionCookie },
    })
    expect(logoutRes.status).toBe(200)
    expect(vi.mocked(oauth2.revocationRequest).mock.lastCall?.[3]).toBe('DUUMMY_REFRESH_TOKEN')
  })

  test('Should sign renewed session JWT via oidcAuthSignHook on token refresh', async () => {
    const expiredRefreshSession = jwt.sign(
      {
        sub: MOCK_SUBJECT,
        email: MOCK_EMAIL,
        rtk: 'DUMMY_REFRESH_TOKEN',
        rtkexp: Math.floor(Date.now() / 1000) - 1,
        ssnexp: Math.floor(Date.now() / 1000) + 10 * 60,
      },
      es256PrivateKeyPem,
      { algorithm: 'ES256' }
    )
    const signSpy = vi.fn((payload: Record<string, unknown>) =>
      jwt.sign(payload, es256PrivateKeyPem, { algorithm: 'ES256' })
    )

    const kmsApp = new Hono()
    kmsApp.use(
      initOidcAuthMiddleware({
        OIDC_AUTH_SECRET: es256PublicKeyPem,
        OIDC_JWT_ALG: 'ES256',
      })
    )
    kmsApp.use('/*', async (c, next) => {
      c.set('oidcAuthSignHook', signSpy)
      await next()
    })
    kmsApp.use('/*', oidcAuthMiddleware())
    kmsApp.get('/', async (c) => {
      const auth = await getAuth(c)
      return c.text(`Hello ${auth?.email}! Refresh token: ${auth?.rtk}`)
    })

    const refreshRes = await kmsApp.request('http://localhost/', {
      headers: { cookie: `oidc-auth=${expiredRefreshSession}` },
    })
    expect(refreshRes.status).toBe(200)
    expect(await refreshRes.text()).toBe(
      `Hello ${MOCK_EMAIL}! Refresh token: DUUMMY_REFRESH_TOKEN_RENEWED`
    )
    expect(signSpy).toHaveBeenCalledTimes(1)
    expect(signSpy.mock.calls[0]?.[0]).toMatchObject({
      sub: MOCK_SUBJECT,
      email: MOCK_EMAIL,
      rtk: 'DUUMMY_REFRESH_TOKEN_RENEWED',
    })

    const renewedCookie =
      refreshRes.headers
        .getSetCookie()
        .filter((cookie) => cookie.startsWith('oidc-auth='))
        .at(-1)
        ?.split(';')[0] ?? ''
    expect(renewedCookie).toMatch(/^oidc-auth=/)

    const nextRes = await kmsApp.request('http://localhost/', {
      headers: { cookie: renewedCookie },
    })
    expect(nextRes.status).toBe(200)
    expect(signSpy).toHaveBeenCalledTimes(1)
  })

  test('Should let errors thrown by oidcAuthSignHook during refresh reach the app', async () => {
    const expiredRefreshSession = jwt.sign(
      {
        sub: MOCK_SUBJECT,
        email: MOCK_EMAIL,
        rtk: 'DUMMY_REFRESH_TOKEN',
        rtkexp: Math.floor(Date.now() / 1000) - 1,
        ssnexp: Math.floor(Date.now() / 1000) + 10 * 60,
      },
      es256PrivateKeyPem,
      { algorithm: 'ES256' }
    )

    const kmsApp = new Hono()
    kmsApp.use(
      initOidcAuthMiddleware({
        OIDC_AUTH_SECRET: es256PublicKeyPem,
        OIDC_JWT_ALG: 'ES256',
      })
    )
    kmsApp.use('/*', async (c, next) => {
      c.set('oidcAuthSignHook', () => {
        throw new HTTPException(503, { message: 'KMS signing unavailable' })
      })
      await next()
    })
    kmsApp.use('/*', oidcAuthMiddleware())
    kmsApp.get('/', (c) => c.text('OK'))

    const res = await kmsApp.request('http://localhost/', {
      headers: { cookie: `oidc-auth=${expiredRefreshSession}` },
    })
    expect(res.status).toBe(503)
    expect(await res.text()).toBe('KMS signing unavailable')
    expect(res.headers.get('set-cookie')).toBeNull()
  })
})
