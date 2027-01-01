import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import crypto from 'crypto'
import { promisify } from 'util'
import { cloudflareAccess } from '.'

const generateKeyPair = promisify(crypto.generateKeyPair)

interface KeyPairResult {
  publicKey: string
  privateKey: string
}

interface JWK {
  kid: string
  kty: string
  alg: string
  use: string
  e: string
  n: string
}

async function generateJWTKeyPair(): Promise<KeyPairResult> {
  try {
    const { publicKey, privateKey } = await generateKeyPair('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: {
        type: 'spki',
        format: 'pem',
      },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem',
      },
    })

    return {
      publicKey,
      privateKey,
    }
  } catch (error) {
    throw new Error(`Failed to generate key pair: ${(error as Error).message}`)
  }
}

function generateKeyThumbprint(modulusBase64: string): string {
  const hash = crypto.createHash('sha256')
  hash.update(Buffer.from(modulusBase64, 'base64'))
  return hash.digest('hex')
}

function publicKeyToJWK(publicKey: string): JWK {
  // Convert PEM to key object
  const keyObject = crypto.createPublicKey(publicKey)

  // Export the key in JWK format
  const jwk = keyObject.export({ format: 'jwk' })

  // Generate key ID using the modulus
  const kid = generateKeyThumbprint(jwk.n as string)

  return {
    kid,
    kty: 'RSA',
    alg: 'RS256',
    use: 'sig',
    e: jwk.e as string,
    n: jwk.n as string,
  }
}

function base64URLEncode(str: string): string {
  return Buffer.from(str)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '')
}

function generateJWTWithHeader(
  privateKey: string,
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  expiresIn: number = 3600
): string {
  // Add expiration to payload
  const now = Math.floor(Date.now() / 1000)
  const fullPayload = {
    ...payload,
    iat: now,
    exp: now + expiresIn,
  }

  // Encode header and payload
  const encodedHeader = base64URLEncode(JSON.stringify(header))
  const encodedPayload = base64URLEncode(JSON.stringify(fullPayload))

  // Create signature
  const signatureInput = `${encodedHeader}.${encodedPayload}`
  const signer = crypto.createSign('RSA-SHA256')
  signer.update(signatureInput)
  const signature = signer.sign(privateKey)
  // @ts-expect-error signature is not typed correctly
  const encodedSignature = base64URLEncode(signature)

  // Combine all parts
  return `${encodedHeader}.${encodedPayload}.${encodedSignature}`
}

function generateJWT(
  privateKey: string,
  payload: Record<string, unknown>,
  expiresIn: number = 3600
): string {
  return generateJWTWithHeader(privateKey, { alg: 'RS256', typ: 'JWT' }, payload, expiresIn)
}

describe('Cloudflare Access middleware', async () => {
  const keyPair1 = await generateJWTKeyPair()
  const keyPair2 = await generateJWTKeyPair()
  const keyPair3 = await generateJWTKeyPair()

  beforeEach(() => {
    vi.restoreAllMocks()
    vi.stubGlobal('fetch', () => {
      return Response.json({
        keys: [publicKeyToJWK(keyPair1.publicKey), publicKeyToJWK(keyPair2.publicKey)],
      })
    })
  })

  const app = new Hono()

  app.use('/*', cloudflareAccess('my-cool-team-name'))
  app.get('/hello-behind-access', (c) => c.text('foo'))
  app.get('/access-payload', (c) => c.json(c.get('accessPayload')))

  app.onError((err, c) => {
    return c.json(
      {
        err: err.toString(),
      },
      500
    )
  })

  it('Should be throw Missing bearer token when nothing is sent', async () => {
    const res = await app.request('http://localhost/hello-behind-access')
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Missing bearer token')
  })

  it('Should be throw Unable to decode Bearer token when sending garbage', async () => {
    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': 'asdasdasda',
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Unable to decode Bearer token')
  })

  it('Should be throw Token is expired when sending expired token', async () => {
    const token = generateJWT(
      keyPair1.privateKey,
      {
        sub: '1234567890',
        iss: 'https://my-cool-team-name.cloudflareaccess.com',
      },
      -3600
    )

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Token is expired')
  })

  it('Should be throw Invalid team name when sending invalid iss', async () => {
    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://different-team.cloudflareaccess.com',
    })

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Invalid team name')
  })

  it('Should be throw Invalid token when sending token signed with private key not in the allowed list', async () => {
    const token = generateJWT(keyPair3.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Invalid Token')
  })

  it('Should work when sending everything correctly', async () => {
    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should work when sending jwt as a Cookie', async () => {
    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        Cookie: `CF_Authorization=${token}`,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should work with tokens signed by the 2º key in the public keys list', async () => {
    const token = generateJWT(keyPair2.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should reject token with wrong audience when aud is configured', async () => {
    const appWithAud = new Hono()
    appWithAud.use('/*', cloudflareAccess('my-cool-team-name', 'expected-aud-tag'))
    appWithAud.get('/hello-behind-access', (c) => c.text('foo'))

    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
      aud: ['wrong-aud-tag'],
    })

    const res = await appWithAud.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Invalid token audience')
  })

  it('Should accept token with correct audience when aud is configured', async () => {
    const appWithAud = new Hono()
    appWithAud.use('/*', cloudflareAccess('my-cool-team-name', 'expected-aud-tag'))
    appWithAud.get('/hello-behind-access', (c) => c.text('foo'))

    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
      aud: ['expected-aud-tag'],
    })

    const res = await appWithAud.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should accept token with correct audience when aud is a string (RFC 7519 §4.1.3)', async () => {
    const appWithAud = new Hono()
    appWithAud.use('/*', cloudflareAccess('my-cool-team-name', 'expected-aud-tag'))
    appWithAud.get('/hello-behind-access', (c) => c.text('foo'))

    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
      aud: 'expected-aud-tag',
    })

    const res = await appWithAud.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should reject token when aud is a string substring of the expected aud', async () => {
    const appWithAud = new Hono()
    appWithAud.use('/*', cloudflareAccess('my-cool-team-name', 'expected-aud-tag'))
    appWithAud.get('/hello-behind-access', (c) => c.text('foo'))

    // "expected-aud" is a substring of "expected-aud-tag" — must NOT match
    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
      aud: 'expected-aud',
    })

    const res = await appWithAud.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Invalid token audience')
  })

  it('Should accept token matching one of multiple configured audiences', async () => {
    const appWithAuds = new Hono()
    appWithAuds.use('/*', cloudflareAccess('my-cool-team-name', ['aud-one', 'aud-two']))
    appWithAuds.get('/hello-behind-access', (c) => c.text('foo'))

    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
      aud: ['aud-two'],
    })

    const res = await appWithAuds.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should reject token matching none of multiple configured audiences', async () => {
    const appWithAuds = new Hono()
    appWithAuds.use('/*', cloudflareAccess('my-cool-team-name', ['aud-one', 'aud-two']))
    appWithAuds.get('/hello-behind-access', (c) => c.text('foo'))

    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
      aud: ['aud-three'],
    })

    const res = await appWithAuds.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Invalid token audience')
  })

  it('Should skip audience check when aud is not configured', async () => {
    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
      aud: ['any-aud-tag'],
    })

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should be able to retrieve the JWT payload from Hono context', async () => {
    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const res = await app.request('http://localhost/access-payload', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
      iat: expect.any(Number) as number,
      exp: expect.any(Number) as number,
    })
  })

  it('Should throw an error, if the access organization does not exist', async () => {
    vi.stubGlobal('fetch', () => {
      return Response.json({ success: false }, { status: 404 })
    })

    // Use a fresh app so the middleware has no cached keys
    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))
    freshApp.onError((err, c) => c.json({ err: err.toString() }, 500))

    const res = await freshApp.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': 'asdads',
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({
      err: "Error: Authentication error: The Access Organization 'my-cool-team-name' does not exist",
    })
  })

  it('Should throw an error, if the access certs url is unavailable', async () => {
    vi.stubGlobal('fetch', () => {
      return Response.json({ success: false }, { status: 500 })
    })

    // Use a fresh app so the middleware has no cached keys
    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))
    freshApp.onError((err, c) => c.json({ err: err.toString() }, 500))

    const res = await freshApp.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': 'asdads',
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({
      err: 'Error: Authentication error: Received unexpected HTTP code 500 from Cloudflare Access',
    })
  })

  it('Should reject token with future nbf', async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
      nbf: now + 3600, // 1 hour in the future
    })

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Token is not yet valid')
  })

  it('Should accept token expired within clock skew leeway (30s)', async () => {
    // Token that expired 10 seconds ago — within 30s leeway
    const token = generateJWT(
      keyPair1.privateKey,
      {
        sub: '1234567890',
        iss: 'https://my-cool-team-name.cloudflareaccess.com',
      },
      -10
    ) // exp = now - 10

    // Manually override exp to be 10 seconds ago (generateJWT sets exp = now + expiresIn)
    // With expiresIn = -10, exp = now + (-10) = now - 10, which is within 30s leeway

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should reject token expired beyond clock skew leeway (30s)', async () => {
    // Token that expired 31 seconds ago — outside 30s leeway
    const token = generateJWT(
      keyPair1.privateKey,
      {
        sub: '1234567890',
        iss: 'https://my-cool-team-name.cloudflareaccess.com',
      },
      -31
    )

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Token is expired')
  })

  it('Should reject token with nbf beyond clock skew leeway (30s)', async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
      nbf: now + 31, // 31 seconds in the future, outside 30s leeway
    })

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Token is not yet valid')
  })

  it('Should accept token with nbf slightly in the future within clock skew leeway', async () => {
    const now = Math.floor(Date.now() / 1000)
    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
      nbf: now + 20, // 20 seconds in the future, within 30s leeway
    })

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should reject token with non-RS256 algorithm', async () => {
    const token = generateJWTWithHeader(
      keyPair1.privateKey,
      { alg: 'HS256', typ: 'JWT' },
      {
        sub: '1234567890',
        iss: 'https://my-cool-team-name.cloudflareaccess.com',
      }
    )

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Invalid token algorithm')
  })

  it('Should reject token with missing exp', async () => {
    // Manually construct a token without exp
    const header = base64URLEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
    const payload = base64URLEncode(
      JSON.stringify({
        sub: '1234567890',
        iss: 'https://my-cool-team-name.cloudflareaccess.com',
        iat: Math.floor(Date.now() / 1000),
      })
    )
    const signatureInput = `${header}.${payload}`
    const signer = crypto.createSign('RSA-SHA256')
    signer.update(signatureInput)
    const signature = signer.sign(keyPair1.privateKey)
    // @ts-expect-error signature is not typed correctly
    const encodedSignature = base64URLEncode(signature)
    const token = `${header}.${payload}.${encodedSignature}`

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Malformed token payload')
  })

  it('Should use cached keys within TTL', async () => {
    const fetchSpy = vi.fn(() =>
      Promise.resolve(
        Response.json({
          keys: [publicKeyToJWK(keyPair1.publicKey), publicKeyToJWK(keyPair2.publicKey)],
        })
      )
    )
    vi.stubGlobal('fetch', fetchSpy)

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    // First request fetches keys
    await freshApp.request('http://localhost/hello-behind-access', {
      headers: { 'cf-access-jwt-assertion': token },
    })
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // Second request uses cache
    await freshApp.request('http://localhost/hello-behind-access', {
      headers: { 'cf-access-jwt-assertion': token },
    })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('Should re-fetch keys after cache expiration', async () => {
    vi.useFakeTimers()

    const fetchSpy = vi.fn(() =>
      Promise.resolve(
        Response.json({
          keys: [publicKeyToJWK(keyPair1.publicKey), publicKeyToJWK(keyPair2.publicKey)],
        })
      )
    )
    vi.stubGlobal('fetch', fetchSpy)

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    // First request fetches keys
    await freshApp.request('http://localhost/hello-behind-access', {
      headers: { 'cf-access-jwt-assertion': token },
    })
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // Advance time past the 1-hour cache TTL
    vi.advanceTimersByTime(3601 * 1000)

    // Third request should re-fetch keys since cache expired
    const newToken = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })
    await freshApp.request('http://localhost/hello-behind-access', {
      headers: { 'cf-access-jwt-assertion': newToken },
    })
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    vi.useRealTimers()
  })

  it('Should re-fetch JWKS when token has unknown kid (key rotation)', async () => {
    const jwk1 = publicKeyToJWK(keyPair1.publicKey)
    const jwk3 = publicKeyToJWK(keyPair3.publicKey)

    // Initially only serve keyPair1; after first fetch, also serve keyPair3 (simulating key rotation)
    let fetchCount = 0
    const fetchSpy = vi.fn(() => {
      fetchCount++
      const keys = fetchCount === 1 ? [jwk1] : [jwk1, jwk3]
      return Promise.resolve(Response.json({ keys }))
    })
    vi.stubGlobal('fetch', fetchSpy)

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    // First request with keyPair1 — fetches keys
    const token1 = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })
    const res1 = await freshApp.request('http://localhost/hello-behind-access', {
      headers: { 'cf-access-jwt-assertion': token1 },
    })
    expect(res1.status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // Request with keyPair3 and its kid — should trigger re-fetch since kid is unknown
    const token3 = generateJWTWithHeader(
      keyPair3.privateKey,
      { alg: 'RS256', typ: 'JWT', kid: jwk3.kid },
      {
        sub: '1234567890',
        iss: 'https://my-cool-team-name.cloudflareaccess.com',
      }
    )
    const res3 = await freshApp.request('http://localhost/hello-behind-access', {
      headers: { 'cf-access-jwt-assertion': token3 },
    })
    expect(res3.status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('Should re-fetch JWKS for unknown kids at most once every 30 seconds', async () => {
    vi.useFakeTimers()

    const fetchSpy = vi.fn(() =>
      Promise.resolve(Response.json({ keys: [publicKeyToJWK(keyPair1.publicKey)] }))
    )
    vi.stubGlobal('fetch', fetchSpy)

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    const requestWithKid = (kid: string) =>
      freshApp.request('http://localhost/hello-behind-access', {
        headers: {
          'cf-access-jwt-assertion': generateJWTWithHeader(
            keyPair3.privateKey,
            { alg: 'RS256', typ: 'JWT', kid },
            { sub: '1234567890', iss: 'https://my-cool-team-name.cloudflareaccess.com' }
          ),
        },
      })

    // Initial key load, then one re-fetch for the first unknown kid
    for (let i = 0; i < 5; i++) {
      const res = await requestWithKid(`random-kid-${i}`)
      expect(res.status).toBe(401)
    }
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    vi.advanceTimersByTime(30 * 1000)

    const res = await requestWithKid('random-kid-after-interval')
    expect(res.status).toBe(401)
    expect(fetchSpy).toHaveBeenCalledTimes(3)

    vi.useRealTimers()
  })

  it('Should share one JWKS fetch between concurrent requests', async () => {
    const fetchSpy = vi.fn(() =>
      Promise.resolve(Response.json({ keys: [publicKeyToJWK(keyPair1.publicKey)] }))
    )
    vi.stubGlobal('fetch', fetchSpy)

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const responses = await Promise.all(
      Array.from({ length: 5 }, async () =>
        freshApp.request('http://localhost/hello-behind-access', {
          headers: { 'cf-access-jwt-assertion': token },
        })
      )
    )
    expect(responses.map((res) => res.status)).toEqual([200, 200, 200, 200, 200])
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('Should keep using cached keys when refreshing them fails', async () => {
    vi.useFakeTimers()

    let certsAvailable = true
    const fetchSpy = vi.fn(() =>
      Promise.resolve(
        certsAvailable
          ? Response.json({ keys: [publicKeyToJWK(keyPair1.publicKey)] })
          : Response.json({ success: false }, { status: 503 })
      )
    )
    vi.stubGlobal('fetch', fetchSpy)

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    const request = () =>
      freshApp.request('http://localhost/hello-behind-access', {
        headers: {
          'cf-access-jwt-assertion': generateJWT(keyPair1.privateKey, {
            sub: '1234567890',
            iss: 'https://my-cool-team-name.cloudflareaccess.com',
          }),
        },
      })

    expect((await request()).status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    // The cache expires while the certs endpoint is down
    certsAvailable = false
    vi.advanceTimersByTime(3601 * 1000)

    expect((await request()).status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    // The failed refresh is not retried on every request
    expect((await request()).status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    vi.useRealTimers()
  })

  it('Should return Invalid Token when the re-fetch for an unknown kid fails', async () => {
    let certsAvailable = true
    const fetchSpy = vi.fn(() =>
      Promise.resolve(
        certsAvailable
          ? Response.json({ keys: [publicKeyToJWK(keyPair1.publicKey)] })
          : Response.json({ success: false }, { status: 503 })
      )
    )
    vi.stubGlobal('fetch', fetchSpy)

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    const token1 = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })
    const res1 = await freshApp.request('http://localhost/hello-behind-access', {
      headers: { 'cf-access-jwt-assertion': token1 },
    })
    expect(res1.status).toBe(200)

    certsAvailable = false
    const token3 = generateJWTWithHeader(
      keyPair3.privateKey,
      { alg: 'RS256', typ: 'JWT', kid: 'unknown-kid' },
      { sub: '1234567890', iss: 'https://my-cool-team-name.cloudflareaccess.com' }
    )
    const res3 = await freshApp.request('http://localhost/hello-behind-access', {
      headers: { 'cf-access-jwt-assertion': token3 },
    })
    expect(res3.status).toBe(401)
    expect(await res3.text()).toBe('Authentication error: Invalid Token')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('Should throw when accessTeamName contains invalid characters', () => {
    expect(() => cloudflareAccess('my team/name')).toThrow(
      'Invalid accessTeamName: must contain only alphanumeric characters and hyphens'
    )
    expect(() => cloudflareAccess('team.name')).toThrow()
    expect(() => cloudflareAccess('')).toThrow()
  })

  it('Should warn when aud is omitted', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    cloudflareAccess('my-cool-team-name')
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('No aud parameter provided'))
    warnSpy.mockRestore()
  })

  it('Should not warn when aud is provided', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    cloudflareAccess('my-cool-team-name', 'my-aud-tag')
    expect(warnSpy).not.toHaveBeenCalled()
    warnSpy.mockRestore()
  })

  it('Should return generic error for issuer mismatch without leaking details', async () => {
    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://attacker-team.cloudflareaccess.com',
    })

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    const text = await res.text()
    expect(text).toBe('Authentication error: Invalid team name')
    expect(text).not.toContain('attacker-team')
    expect(text).not.toContain('my-cool-team-name')
  })

  it('Should reject tokens with more than 3 dot-separated parts (JWE format)', async () => {
    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })
    // Append extra parts to simulate a JWE-like token
    const jweToken = `${token}.extrapart.anotherpart`

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': jweToken,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Unable to decode Bearer token')
  })

  it('Should reject tokens with fewer than 3 dot-separated parts', async () => {
    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': 'part1.part2',
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Unable to decode Bearer token')
  })

  it('Should reject tokens with crit header parameter', async () => {
    const token = generateJWTWithHeader(
      keyPair1.privateKey,
      { alg: 'RS256', typ: 'JWT', crit: ['exp'] },
      {
        sub: '1234567890',
        iss: 'https://my-cool-team-name.cloudflareaccess.com',
      }
    )

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Unsupported critical extension')
  })

  it('Should use kid header to select the correct key for verification', async () => {
    const jwk1 = publicKeyToJWK(keyPair1.publicKey)
    const jwk2 = publicKeyToJWK(keyPair2.publicKey)

    const fetchSpy = vi.fn(() => Promise.resolve(Response.json({ keys: [jwk1, jwk2] })))
    vi.stubGlobal('fetch', fetchSpy)

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    // Generate token with kid matching keyPair2
    const token = generateJWTWithHeader(
      keyPair2.privateKey,
      { alg: 'RS256', typ: 'JWT', kid: jwk2.kid },
      {
        sub: '1234567890',
        iss: 'https://my-cool-team-name.cloudflareaccess.com',
      }
    )

    const res = await freshApp.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should reject token when kid does not match any known key and signature is invalid', async () => {
    const token = generateJWTWithHeader(
      keyPair3.privateKey,
      { alg: 'RS256', typ: 'JWT', kid: 'nonexistent-kid' },
      {
        sub: '1234567890',
        iss: 'https://my-cool-team-name.cloudflareaccess.com',
      }
    )

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Invalid Token')
  })

  it('Should skip non-RSA keys from JWKS response', async () => {
    const jwk1 = publicKeyToJWK(keyPair1.publicKey)
    vi.stubGlobal('fetch', () =>
      Response.json({
        keys: [{ kid: 'ec-key', kty: 'EC', use: 'sig', crv: 'P-256', x: 'abc', y: 'def' }, jwk1],
      })
    )

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const res = await freshApp.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should skip keys with use != sig from JWKS response', async () => {
    const jwk1 = publicKeyToJWK(keyPair1.publicKey)
    const encKey = { ...publicKeyToJWK(keyPair2.publicKey), use: 'enc' }
    vi.stubGlobal('fetch', () =>
      Response.json({
        keys: [encKey, jwk1],
      })
    )

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    // Token signed with keyPair2 (whose public key has use='enc') should fail
    const token = generateJWT(keyPair2.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const res = await freshApp.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Invalid Token')
  })

  it('Should skip keys with key_ops that does not include verify', async () => {
    const jwk1 = publicKeyToJWK(keyPair1.publicKey)
    // Key with key_ops that doesn't include 'verify' — should be skipped
    const encryptOnlyKey = { ...publicKeyToJWK(keyPair2.publicKey), key_ops: ['encrypt'] }
    vi.stubGlobal('fetch', () =>
      Response.json({
        keys: [encryptOnlyKey, jwk1],
      })
    )

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    // Token signed with keyPair2 (whose public key has key_ops=['encrypt']) should fail
    const token = generateJWT(keyPair2.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const res = await freshApp.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Invalid Token')
  })

  it('Should accept keys with key_ops that includes verify', async () => {
    const jwk1 = { ...publicKeyToJWK(keyPair1.publicKey), key_ops: ['verify'] }
    vi.stubGlobal('fetch', () =>
      Response.json({
        keys: [jwk1],
      })
    )

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    const token = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const res = await freshApp.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('foo')
  })

  it('Should skip keys without a kid field', async () => {
    const jwk1 = publicKeyToJWK(keyPair1.publicKey)
    // Key without kid — should be skipped
    const { kid: _kid, ...noKidKey } = publicKeyToJWK(keyPair2.publicKey)
    vi.stubGlobal('fetch', () =>
      Response.json({
        keys: [noKidKey, jwk1],
      })
    )

    const freshApp = new Hono()
    freshApp.use('/*', cloudflareAccess('my-cool-team-name'))
    freshApp.get('/hello-behind-access', (c) => c.text('foo'))

    // Token signed with keyPair2 (whose public key has no kid) should fail
    const token = generateJWT(keyPair2.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const res = await freshApp.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Invalid Token')
  })

  it('Should reject tokens with whitespace or invalid characters in base64url segments', async () => {
    // Construct a token where the header contains whitespace (invalid per RFC 7515 §5.2)
    const validToken = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })
    const parts = validToken.split('.')
    // Insert whitespace into the header segment
    const corruptedToken = `${parts[0]} ${parts[0]}.${parts[1]}.${parts[2]}`

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': corruptedToken,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Unable to decode Bearer token')
  })

  it('Should reject tokens with invalid base64url characters in the signature segment', async () => {
    const validToken = generateJWT(keyPair1.privateKey, {
      sub: '1234567890',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })
    const parts = validToken.split('.')
    // Replace signature with characters invalid in base64url (e.g. '!@#')
    const corruptedToken = `${parts[0]}.${parts[1]}.!@#$`

    const res = await app.request('http://localhost/hello-behind-access', {
      headers: {
        'cf-access-jwt-assertion': corruptedToken,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Unable to decode Bearer token')
  })

  it('Should correctly decode tokens with base64url characters in payload', async () => {
    const token = generateJWT(keyPair1.privateKey, {
      sub: 'user+test/special_chars',
      iss: 'https://my-cool-team-name.cloudflareaccess.com',
    })

    const res = await app.request('http://localhost/access-payload', {
      headers: {
        'cf-access-jwt-assertion': token,
      },
    })
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    const payload = (await res.json()) as { sub: string }
    expect(payload.sub).toBe('user+test/special_chars')
  })

  it.each(['constructor', '__proto__', 'toString'])(
    'Should reject token whose kid is the Object.prototype property "%s"',
    async (kid) => {
      const token = generateJWTWithHeader(
        keyPair3.privateKey,
        { alg: 'RS256', typ: 'JWT', kid },
        { sub: '1234567890', iss: 'https://my-cool-team-name.cloudflareaccess.com' }
      )
      const res = await app.request('http://localhost/hello-behind-access', {
        headers: { 'cf-access-jwt-assertion': token },
      })
      expect(res.status).toBe(401)
      expect(await res.text()).toBe('Authentication error: Invalid Token')
    }
  )

  it.each([
    ['header', 'null', '{"iss":"https://my-cool-team-name.cloudflareaccess.com"}'],
    ['payload', '{"alg":"RS256","typ":"JWT"}', 'null'],
    ['header', '["RS256"]', '{"iss":"https://my-cool-team-name.cloudflareaccess.com"}'],
    ['payload', '{"alg":"RS256","typ":"JWT"}', '[1]'],
  ])('Should reject token whose %s is not a JSON object (%s.%s)', async (_, header, payload) => {
    const token = `${base64URLEncode(header)}.${base64URLEncode(payload)}.c2ln`
    const res = await app.request('http://localhost/hello-behind-access', {
      headers: { 'cf-access-jwt-assertion': token },
    })
    expect(res.status).toBe(401)
    expect(await res.text()).toBe('Authentication error: Unable to decode Bearer token')
  })
})
