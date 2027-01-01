import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import crypto from 'crypto'
import { promisify } from 'util'
import { cloudflareAccess } from '.'
import type { CloudflareAccessAlgorithm } from '.'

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
        keys: [
          {
            kid: 'ec-key',
            kty: 'EC',
            use: 'sig',
            crv: 'P-256',
            x: 'abc',
            y: 'def',
          },
          jwk1,
        ],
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
    const encryptOnlyKey = {
      ...publicKeyToJWK(keyPair2.publicKey),
      key_ops: ['encrypt'],
    }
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
        {
          sub: '1234567890',
          iss: 'https://my-cool-team-name.cloudflareaccess.com',
        }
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

  describe('ML-DSA-44', () => {
    const issuer = 'https://my-cool-team-name.cloudflareaccess.com'

    // Node.js has ML-DSA from version 24
    const generateMlDsaKeyPair = () => {
      try {
        return crypto.generateKeyPairSync('ml-dsa-44')
      } catch {
        return null
      }
    }
    const pqKeyPair = generateMlDsaKeyPair()
    const pqKeyPair2 = generateMlDsaKeyPair()

    // The runtime tests below do not use the value of this key
    const fakeJWK = {
      kid: 'pq',
      kty: 'AKP',
      alg: 'ML-DSA-44',
      use: 'sig',
      pub: 'AAAA',
    }
    const pqJWK = (kid = 'pq', pair = pqKeyPair) =>
      pair ? { ...pair.publicKey.export({ format: 'jwk' }), kid, use: 'sig' } : fakeJWK

    const createToken = (
      sign: (data: Buffer) => Uint8Array,
      header: Record<string, unknown> = {},
      payload: Record<string, unknown> = {}
    ) => {
      const now = Math.floor(Date.now() / 1000)
      const data = [
        { alg: 'ML-DSA-44', typ: 'JWT', kid: 'pq', ...header },
        {
          sub: '1234567890',
          iss: issuer,
          iat: now,
          exp: now + 3600,
          ...payload,
        },
      ]
        .map((part) => base64URLEncode(JSON.stringify(part)))
        .join('.')
      return `${data}.${Buffer.from(sign(Buffer.from(data))).toString('base64url')}`
    }
    const signWith = (pair: typeof pqKeyPair) => (data: Buffer) =>
      crypto.sign(null, data, pair!.privateKey)

    const setup = (keys: object[], algorithms?: CloudflareAccessAlgorithm[]) => {
      const fetchSpy = vi.fn((_url: string) => Promise.resolve(Response.json({ keys })))
      vi.stubGlobal('fetch', fetchSpy)
      const pqApp = new Hono()
      pqApp.use('/*', cloudflareAccess('my-cool-team-name', undefined, { algorithms }))
      pqApp.get('/', (c) => c.text('foo'))
      const request = async (token: string) => {
        const res = await pqApp.request('/', {
          headers: { 'cf-access-jwt-assertion': token },
        })
        return [res.status, await res.text()]
      }
      return { request, fetchSpy }
    }

    const rsaJWK = publicKeyToJWK(keyPair1.publicKey)
    const rsaToken = () =>
      generateJWTWithHeader(
        keyPair1.privateKey,
        { alg: 'RS256', typ: 'JWT', kid: rsaJWK.kid },
        { sub: '1234567890', iss: issuer }
      )
    const ok = [200, 'foo']
    const invalidToken = [401, 'Authentication error: Invalid Token']
    const invalidAlgorithm = [401, 'Authentication error: Invalid token algorithm']

    it('Should only accept RS256 and use the certs endpoint by default', async () => {
      const { request, fetchSpy } = setup([rsaJWK])
      expect(await request(createToken(() => new Uint8Array(2420)))).toEqual(invalidAlgorithm)
      expect(await request(rsaToken())).toEqual(ok)
      expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual([`${issuer}/cdn-cgi/access/certs`])
    })

    it('Should reject RS256 tokens when only ML-DSA-44 is accepted', async () => {
      const { request } = setup([rsaJWK], ['ML-DSA-44'])
      expect(await request(rsaToken())).toEqual(invalidAlgorithm)
    })

    it('Should throw when algorithms is empty or has an unknown algorithm', () => {
      for (const algorithms of [[], ['none'], ['toString']]) {
        expect(() =>
          cloudflareAccess('my-cool-team-name', undefined, {
            algorithms: algorithms as CloudflareAccessAlgorithm[],
          })
        ).toThrow('Invalid algorithms')
      }
    })

    it('Should not use an RSA key for an ML-DSA-44 token', async () => {
      const { request } = setup([rsaJWK], ['RS256', 'ML-DSA-44'])
      const sign = (data: Buffer) => crypto.sign('RSA-SHA256', data, keyPair1.privateKey)
      expect(await request(createToken(sign, { kid: rsaJWK.kid }))).toEqual(invalidToken)
      expect(await request(createToken(sign, { kid: undefined }))).toEqual(invalidToken)
    })

    it('Should keep RS256 working in a runtime without ML-DSA-44', async () => {
      const importKey = crypto.webcrypto.subtle.importKey.bind(crypto.webcrypto.subtle)
      vi.spyOn(globalThis.crypto.subtle, 'importKey').mockImplementation((async (
        ...args: Parameters<typeof importKey>
      ) => {
        if ((args[2] as { name: string }).name === 'ML-DSA-44') {
          throw new DOMException('Unrecognized algorithm name', 'NotSupportedError')
        }
        return importKey(...args)
      }) as typeof globalThis.crypto.subtle.importKey)

      const { request, fetchSpy } = setup([rsaJWK, fakeJWK], ['RS256', 'ML-DSA-44'])
      expect(await request(rsaToken())).toEqual(ok)
      expect(await request(createToken(() => new Uint8Array(2420)))).toEqual([
        500,
        'Authentication error: This runtime does not support ML-DSA-44',
      ])
      expect(fetchSpy).toHaveBeenCalledTimes(1)
    })

    describe.skipIf(!pqKeyPair)('with runtime support', () => {
      it('Should accept a valid token and use the keys endpoint', async () => {
        const { request, fetchSpy } = setup([rsaJWK, pqJWK()], ['ML-DSA-44'])
        expect(await request(createToken(signWith(pqKeyPair)))).toEqual(ok)
        expect(await request(createToken(signWith(pqKeyPair), { kid: undefined }))).toEqual(ok)
        expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual([`${issuer}/cdn-cgi/access/keys`])
      })

      it('Should accept both algorithms when both are configured', async () => {
        const { request } = setup([rsaJWK, pqJWK()], ['RS256', 'ML-DSA-44'])
        expect(await request(rsaToken())).toEqual(ok)
        expect(await request(createToken(signWith(pqKeyPair)))).toEqual(ok)
      })

      it('Should reject a token signed with another key', async () => {
        const { request } = setup([pqJWK(), pqJWK('pq2', pqKeyPair2)], ['ML-DSA-44'])
        expect(await request(createToken(signWith(pqKeyPair2)))).toEqual(invalidToken)
        expect(await request(createToken(signWith(pqKeyPair2), { kid: 'pq2' }))).toEqual(ok)
      })

      it('Should reject a changed payload and a shortened signature', async () => {
        const { request } = setup([pqJWK()], ['ML-DSA-44'])
        const token = createToken(signWith(pqKeyPair))
        const [header, , signature] = token.split('.')
        const other = createToken(signWith(pqKeyPair), {}, { sub: 'someone-else' }).split('.')[1]
        expect(await request(`${header}.${other}.${signature}`)).toEqual(invalidToken)
        expect(await request(token.slice(0, -4))).toEqual(invalidToken)
      })

      it('Should not use an ML-DSA-44 key for an RS256 token', async () => {
        const { request } = setup([rsaJWK, pqJWK()], ['RS256', 'ML-DSA-44'])
        const token = createToken(signWith(pqKeyPair), { alg: 'RS256' })
        expect(await request(token)).toEqual(invalidToken)
      })

      it('Should skip AKP keys of another algorithm', async () => {
        const { request } = setup([{ ...pqJWK(), alg: 'ML-DSA-65' }], ['ML-DSA-44'])
        expect(await request(createToken(signWith(pqKeyPair)))).toEqual(invalidToken)
      })
    })
  })
})
