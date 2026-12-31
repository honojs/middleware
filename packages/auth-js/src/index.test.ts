import type * as AuthCore from '@auth/core'
import { Auth, skipCSRFCheck } from '@auth/core'
import type { Adapter } from '@auth/core/adapters'
import Credentials from '@auth/core/providers/credentials'
import { Hono } from 'hono'
import { validator } from 'hono/validator'
import { describe, expect, it, vi } from 'vitest'
import type { AuthConfig } from '.'
import { authHandler, verifyAuth, initAuthConfig, reqWithEnvUrl } from '.'

vi.mock('@auth/core', async (importOriginal) => {
  const actual = await importOriginal<typeof AuthCore>()
  return {
    ...actual,
    Auth: vi.fn((...args: Parameters<typeof actual.Auth>) => actual.Auth(...args)),
  }
})

describe('Config', () => {
  it('Should return 500 if AUTH_SECRET is missing', async () => {
    globalThis.process.env = { AUTH_SECRET: '' }
    const app = new Hono()

    app.use(
      '/*',
      initAuthConfig(() => {
        return {
          providers: [],
        }
      })
    )
    app.use('/api/auth/*', authHandler())
    const req = new Request('http://localhost/api/auth/signin')
    const res = await app.request(req)
    expect(res.status).toBe(500)
    expect(await res.text()).toBe('Missing AUTH_SECRET')
  })

  it('Should return 200 auth initial config is correct', async () => {
    globalThis.process.env = { AUTH_SECRET: 'secret' }
    const app = new Hono()

    app.use(
      '/*',
      initAuthConfig(() => {
        return {
          basePath: '/api/auth',
          providers: [],
        }
      })
    )

    app.use('/api/auth/*', authHandler())
    const req = new Request('http://localhost/api/auth/signin')
    const res = await app.request(req)
    expect(res.status).toBe(200)
  })

  it('Should allow async ConfigHandler', async () => {
    globalThis.process.env = { AUTH_SECRET: 'secret' }
    const app = new Hono()

    app.use(
      '/*',
      initAuthConfig(async () => {
        await new Promise((resolve) => setTimeout(resolve, 1))
        return {
          basePath: '/api/auth',
          providers: [],
        }
      })
    )

    app.use('/api/auth/*', authHandler())
    const req = new Request('http://localhost/api/auth/signin')
    const res = await app.request(req)
    expect(res.status).toBe(200)
  })

  it('Should return 401 is if auth cookie is invalid or missing', async () => {
    const app = new Hono()

    app.use('/*', (c, next) => {
      c.env = { AUTH_SECRET: 'secret' }
      return next()
    })

    app.use(
      '/*',
      initAuthConfig(() => {
        return {
          providers: [],
        }
      })
    )

    app.use('/api/*', verifyAuth())

    app.use('/api/auth/*', authHandler())

    app.get('/api/protected', (c) => c.text('protected'))
    const req = new Request('http://localhost/api/protected')
    const res = await app.request(req)
    expect(res.status).toBe(401)
  })
})

describe('reqWithEnvUrl()', async () => {
  const req = new Request('http://request-base/request-path')
  const newReq = await reqWithEnvUrl(req, 'https://auth-url-base/auth-url-path')
  it('Should rewrite the base path', () => {
    expect(newReq.url.toString()).toBe('https://auth-url-base/request-path')
  })

  it.each([
    ['https://example.com', 'https://example.com/request-path'],
    ['https://example.com:8443', 'https://example.com:8443/request-path'],
  ])('Should use the port of %s instead of the one of the request', (authUrl, expected) => {
    const req = new Request('http://localhost:3000/request-path')
    expect(reqWithEnvUrl(req, authUrl).url).toBe(expected)
  })

  it('Should use the first value of comma-separated forwarded headers', () => {
    const req = new Request('http://localhost:3000/request-path', {
      headers: {
        'x-forwarded-proto': 'https, http',
        'x-forwarded-host': 'app.example.com, internal:8080',
      },
    })
    expect(reqWithEnvUrl(req).url).toBe('https://app.example.com/request-path')
  })

  const mockAdapter: Adapter = {
    createVerificationToken: vi.fn(),
    useVerificationToken: vi.fn(),
    getUserByEmail: vi.fn(),
    createUser: vi.fn(),
    getUser: vi.fn(),
    getUserByAccount: vi.fn(),
    updateUser: vi.fn(),
    linkAccount: vi.fn(),
    createSession: vi.fn(),
    getSessionAndUser: vi.fn(),
    updateSession: vi.fn(),
    deleteSession: vi.fn(),
  }

  globalThis.process.env = {
    AUTH_SECRET: 'secret',
  }

  const user = { email: 'hono@hono.hono', name: 'Hono' }

  const credentials = Credentials({
    credentials: {
      password: {},
    },
    authorize: (credentials) => {
      if (credentials.password === 'password') {
        return user
      }
      return null
    },
  })

  function getAuthConfig(): AuthConfig {
    return {
      secret: 'secret',
      providers: [credentials],
      adapter: mockAdapter,
      basePath: '/api/auth',
      callbacks: {
        jwt: ({ token, user }) => {
          if (user) {
            token.id = user.id
          }
          return token
        },
      },
      session: {
        strategy: 'jwt',
      },
    }
  }

  let cookie = ['']

  it('Should be able to instantiate new Request after passing through validator', async () => {
    const app = new Hono()

    app.use('*', initAuthConfig(getAuthConfig))
    app.use(
      '/api/auth/*',
      validator('form', (value, _) => {
        const csrfToken = value['csrfToken']
        return {
          csrfToken,
        }
      }),
      authHandler()
    )

    let csrfRes = await app.request('http://localhost/api/auth/csrf', {
      method: 'GET',
    })
    let { csrfToken } = await csrfRes.json()

    cookie = csrfRes.headers.getSetCookie()

    let headers = new Headers()
    headers.append('cookie', cookie[0])

    const signInRes = await app.request('http://localhost/api/auth/callback/credentials', {
      method: 'POST',
      headers,
      body: new URLSearchParams({
        csrfToken,
        password: 'password',
      }),
    })
    expect(signInRes.status).toBe(302)
    expect(signInRes.headers.get('location')).toBe('http://localhost')

    cookie = signInRes.headers.getSetCookie()

    const sessionCookie = cookie[1]

    headers = new Headers()
    headers.append('cookie', cookie[1])
    headers.append('Content-Type', 'application/json')

    csrfRes = await app.request('http://localhost/api/auth/csrf', {
      method: 'GET',
    })
    ;({ csrfToken } = await csrfRes.json())

    cookie = csrfRes.headers.getSetCookie()

    headers = new Headers()
    headers.append('cookie', cookie[0])
    headers.append('cookie', sessionCookie)

    const req = new Request('http://localhost/api/auth/signout', {
      method: 'POST',
      body: new URLSearchParams({
        csrfToken,
        password: 'password',
      }),
      headers,
    })
    const res = await app.request(req)
    expect(res.status).toBe(302)
  })
})

describe('authHandler() response header preservation', () => {
  const credentials = Credentials({
    credentials: {
      password: {},
    },
    authorize: (credentials) => {
      if (credentials.password === 'password') {
        return { email: 'hono@hono.hono', name: 'Hono' }
      }
      return null
    },
  })

  function getAuthConfig(): AuthConfig {
    return {
      secret: 'secret',
      providers: [credentials],
      basePath: '/api/auth',
      skipCSRFCheck,
      session: {
        strategy: 'jwt',
      },
    }
  }

  it('Should preserve custom headers set by preceding middleware before next()', async () => {
    const app = new Hono()
    app.use('*', initAuthConfig(getAuthConfig))
    app.use('/api/auth/*', async (c, next) => {
      c.header('X-Custom', 'from-mw')
      await next()
    })
    app.use('/api/auth/*', authHandler())

    const res = await app.request('http://localhost/api/auth/signin')
    expect(res.status).toBe(200)
    expect(res.headers.get('X-Custom')).toBe('from-mw')
  })

  it('Should preserve Set-Cookie from preceding middleware alongside multiple Auth.js Set-Cookie headers on 302 redirect', async () => {
    const app = new Hono()
    app.use('*', initAuthConfig(getAuthConfig))
    app.use('/api/auth/*', async (c, next) => {
      c.header('X-Custom', 'from-mw')
      c.header('Set-Cookie', 'mw=1; Path=/', { append: true })
      await next()
    })
    app.use('/api/auth/*', authHandler())

    const res = await app.request('http://localhost/api/auth/callback/credentials', {
      method: 'POST',
      body: new URLSearchParams({
        password: 'password',
      }),
    })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('http://localhost')
    expect(res.headers.get('X-Custom')).toBe('from-mw')

    const cookies = res.headers.getSetCookie()
    expect(cookies).toContain('mw=1; Path=/')
    expect(cookies.some((c) => c.startsWith('authjs.callback-url='))).toBe(true)
    expect(cookies.some((c) => c.startsWith('authjs.session-token='))).toBe(true)
    expect(cookies.length).toBeGreaterThanOrEqual(3)
  })

  it('Should let Auth.js response headers override conflicting headers from preceding middleware without combining', async () => {
    vi.mocked(Auth).mockResolvedValueOnce(
      new Response('ok', {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
        },
      })
    )

    const app = new Hono()
    app.use('*', initAuthConfig(getAuthConfig))
    app.use('/api/auth/*', async (c, next) => {
      c.header('Cache-Control', 'public')
      c.header('X-Custom', 'from-mw')
      await next()
    })
    app.use('/api/auth/*', authHandler())

    const res = await app.request('http://localhost/api/auth/session')
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(res.headers.get('X-Custom')).toBe('from-mw')
  })

  it('Should preserve custom headers set by middleware after next()', async () => {
    const app = new Hono()
    app.use('*', initAuthConfig(getAuthConfig))
    app.use('/api/auth/*', async (c, next) => {
      await next()
      c.header('X-After', 'after')
    })
    app.use('/api/auth/*', authHandler())

    const res = await app.request('http://localhost/api/auth/signin')
    expect(res.status).toBe(200)
    expect(res.headers.get('X-After')).toBe('after')
  })

  it('Should preserve preceding middleware headers on 204 (body: null) response from Auth.js', async () => {
    vi.mocked(Auth).mockResolvedValueOnce(
      new Response(null, {
        status: 204,
        headers: {
          'X-Auth': 'yes',
        },
      })
    )

    const app = new Hono()
    app.use('*', initAuthConfig(getAuthConfig))
    app.use('/api/auth/*', async (c, next) => {
      c.header('X-Custom', 'from-mw')
      await next()
    })
    app.use('/api/auth/*', authHandler())

    const res = await app.request('http://localhost/api/auth/noop')
    expect(res.status).toBe(204)
    expect(res.body).toBeNull()
    expect(res.headers.get('X-Custom')).toBe('from-mw')
    expect(res.headers.get('X-Auth')).toBe('yes')
  })

  it('Should preserve preceding middleware headers and body on ReadableStream response from Auth.js', async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('stream-chunk-1:'))
        controller.enqueue(new TextEncoder().encode('stream-chunk-2'))
        controller.close()
      },
    })
    vi.mocked(Auth).mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain',
          'X-Auth': 'stream',
        },
      })
    )

    const app = new Hono()
    app.use('*', initAuthConfig(getAuthConfig))
    app.use('/api/auth/*', async (c, next) => {
      c.header('X-Custom', 'from-mw')
      await next()
    })
    app.use('/api/auth/*', authHandler())

    const res = await app.request('http://localhost/api/auth/stream')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('stream-chunk-1:stream-chunk-2')
    expect(res.headers.get('X-Custom')).toBe('from-mw')
    expect(res.headers.get('X-Auth')).toBe('stream')
  })
})

describe('Credentials Provider', () => {
  const mockAdapter: Adapter = {
    createVerificationToken: vi.fn(),
    useVerificationToken: vi.fn(),
    getUserByEmail: vi.fn(),
    createUser: vi.fn(),
    getUser: vi.fn(),
    getUserByAccount: vi.fn(),
    updateUser: vi.fn(),
    linkAccount: vi.fn(),
    createSession: vi.fn(),
    getSessionAndUser: vi.fn(),
    updateSession: vi.fn(),
    deleteSession: vi.fn(),
  }

  globalThis.process.env = {
    AUTH_SECRET: 'secret',
  }

  const user = { email: 'hono@hono.hono', name: 'Hono' }

  const app = new Hono()

  app.use('*', initAuthConfig(getAuthConfig))

  app.use('/api/auth/*', authHandler())

  app.use('/api/*', verifyAuth())

  app.get('/api/protected', (c) => {
    const auth = c.get('authUser')
    return c.json(auth)
  })

  app.post('/api/create', async (c) => {
    const data = await c.req.json()
    return c.json({ data })
  })

  app.post(
    '/validated',
    validator('json', (value: { name: string }) => value),
    verifyAuth(),
    (c) => {
      const auth = c.get('authUser')
      return c.json({ data: c.req.valid('json'), email: auth.token?.email })
    }
  )

  const credentials = Credentials({
    credentials: {
      password: {},
    },
    authorize: (credentials) => {
      if (credentials.password === 'password') {
        return user
      }
      return null
    },
  })

  function getAuthConfig(): AuthConfig {
    return {
      secret: 'secret',
      providers: [credentials],
      adapter: mockAdapter,
      basePath: '/api/auth',
      skipCSRFCheck,
      callbacks: {
        jwt: ({ token, user }) => {
          if (user) {
            token.id = user.id
          }
          return token
        },
      },
      session: {
        strategy: 'jwt',
      },
    }
  }

  let cookie = ['']

  it('Should not authorize and return 302 - /api/auth/callback/credentials', async () => {
    const res = await app.request('/api/auth/callback/credentials', {
      method: 'POST',
    })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(
      'http://localhost/api/auth/signin?error=CredentialsSignin&code=credentials'
    )
  })

  it('Should authorize and return 302 - /api/auth/callback/credentials', async () => {
    const res = await app.request('http://localhost/api/auth/callback/credentials', {
      method: 'POST',
      body: new URLSearchParams({
        password: 'password',
      }),
    })
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('http://localhost')
    cookie = res.headers.getSetCookie()
  })

  it('Should authorize and return 200 - /api/protected', async () => {
    const headers = new Headers()
    headers.append('cookie', cookie[1])
    const res = await app.request('http://localhost/api/protected', {
      headers,
    })
    expect(res.status).toBe(200)
    const obj = (await res.json()) as {
      token: {
        name: string
        email: string
      }
    }
    expect(obj.token.name).toBe(user.name)
    expect(obj.token.email).toBe(user.email)
  })

  it('Should authorize and return 200 - /api/create', async () => {
    const data = { name: 'Hono' }

    const headers = new Headers()
    headers.append('cookie', cookie[1])
    headers.append('Content-Type', 'application/json')
    const res = await app.request('http://localhost/api/create', {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
    })
    expect(res.status).toBe(200)
    const obj = (await res.json()) as {
      data: {
        name: string
      }
    }
    expect(obj.data.name).toBe(data.name)
  })

  it('Should authorize and return 200 after a validator has read the body - /validated', async () => {
    const headers = new Headers()
    headers.append('cookie', cookie[1])
    headers.append('Content-Type', 'application/json')
    const res = await app.request('http://localhost/validated', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Hono' }),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ data: { name: 'Hono' }, email: 'hono@hono.hono' })
  })

  it('Should respect x-forwarded-proto and x-forwarded-host', async () => {
    const headers = new Headers()
    headers.append('x-forwarded-proto', 'https')
    headers.append('x-forwarded-host', 'example.com')
    const res = await app.request('http://localhost/api/auth/signin', {
      headers,
    })
    const html = await res.text()
    expect(html).toContain('action="https://example.com/api/auth/callback/credentials"')
  })
})

describe('Session cookie refresh', () => {
  globalThis.process.env = {
    AUTH_SECRET: 'secret',
  }

  const credentials = Credentials({
    credentials: {
      password: {},
    },
    authorize: () => ({ email: 'hono@hono.hono', name: 'Hono' }),
  })

  const app = new Hono()

  app.use(
    '*',
    initAuthConfig(() => ({
      secret: 'secret',
      providers: [credentials],
      basePath: '/api/auth',
      skipCSRFCheck,
      callbacks: {
        jwt: ({ token, user }) => {
          if (user) {
            token.rotation = 0
          } else {
            token.rotation = Number(token.rotation) + 1
          }
          return token
        },
      },
      session: {
        strategy: 'jwt',
      },
    }))
  )
  app.use('/api/auth/*', authHandler())
  app.use('/api/*', verifyAuth())
  app.get('/api/protected', (c) => c.json({ rotation: c.get('authUser').token?.rotation }))

  const getSessionCookie = (res: Response) =>
    res.headers
      .getSetCookie()
      .find((c) => c.startsWith('authjs.session-token='))
      ?.split(';')[0]

  it('Should forward the session cookie updated in the jwt callback', async () => {
    const signInRes = await app.request('http://localhost/api/auth/callback/credentials', {
      method: 'POST',
      body: new URLSearchParams({ password: 'password' }),
    })
    const signInCookie = getSessionCookie(signInRes)
    expect(signInCookie).toBeDefined()

    const firstRes = await app.request('http://localhost/api/protected', {
      headers: { cookie: signInCookie ?? '' },
    })
    expect(firstRes.status).toBe(200)
    expect(await firstRes.json()).toEqual({ rotation: 1 })
    const refreshedCookie = getSessionCookie(firstRes)
    expect(refreshedCookie).toBeDefined()
    expect(refreshedCookie).not.toBe(signInCookie)

    const secondRes = await app.request('http://localhost/api/protected', {
      headers: { cookie: refreshedCookie ?? '' },
    })
    expect(secondRes.status).toBe(200)
    expect(await secondRes.json()).toEqual({ rotation: 2 })
  })
})

describe('Session callback', () => {
  globalThis.process.env = {
    AUTH_SECRET: 'secret',
  }

  it('Should put the session returned by the callback in authUser', async () => {
    const credentials = Credentials({
      credentials: {
        password: {},
      },
      authorize: () => ({ email: 'hono@hono.hono', name: 'Hono' }),
    })

    const app = new Hono()
    app.use(
      '*',
      initAuthConfig(() => ({
        secret: 'secret',
        providers: [credentials],
        basePath: '/api/auth',
        skipCSRFCheck,
        callbacks: {
          session: ({ session, token }) => ({
            ...session,
            user: { ...session.user, id: token.sub },
            role: 'admin',
          }),
        },
        session: {
          strategy: 'jwt',
        },
      }))
    )
    app.use('/api/auth/*', authHandler())
    app.use('/api/*', verifyAuth())
    app.get('/api/protected', (c) => c.json(c.get('authUser')))

    const signInRes = await app.request('http://localhost/api/auth/callback/credentials', {
      method: 'POST',
      body: new URLSearchParams({ password: 'password' }),
    })
    const cookie = signInRes.headers
      .getSetCookie()
      .find((c) => c.startsWith('authjs.session-token='))
      ?.split(';')[0]

    const res = await app.request('http://localhost/api/protected', {
      headers: { cookie: cookie ?? '' },
    })
    expect(res.status).toBe(200)
    const authUser = (await res.json()) as { session: object; token: { sub: string } }
    expect(authUser.token.sub).toBeDefined()
    expect(authUser.session).toMatchObject({ user: { id: authUser.token.sub }, role: 'admin' })
  })
})

describe('Default base path', () => {
  const credentials = Credentials({
    credentials: {
      password: {},
    },
    authorize: () => ({ email: 'hono@hono.hono', name: 'Hono' }),
  })

  function getAuthConfig(): AuthConfig {
    return {
      secret: 'secret',
      providers: [credentials],
      skipCSRFCheck,
      session: {
        strategy: 'jwt',
      },
    }
  }

  it.each([undefined, 'http://localhost', 'http://localhost/'])(
    'Should use /api/auth when AUTH_URL is %s',
    async (authUrl) => {
      globalThis.process.env = { AUTH_SECRET: 'secret', AUTH_URL: authUrl }

      const app = new Hono()
      app.use('*', initAuthConfig(getAuthConfig))
      app.use('/api/auth/*', authHandler())
      app.use('/api/*', verifyAuth())
      app.get('/api/protected', (c) => c.text('protected'))

      const signInRes = await app.request('http://localhost/api/auth/callback/credentials', {
        method: 'POST',
        body: new URLSearchParams({ password: 'password' }),
      })
      expect(signInRes.status).toBe(302)
      const cookie = signInRes.headers
        .getSetCookie()
        .find((c) => c.startsWith('authjs.session-token='))
        ?.split(';')[0]

      const res = await app.request('http://localhost/api/protected', {
        headers: { cookie: cookie ?? '' },
      })
      expect(res.status).toBe(200)

      const providersRes = await app.request('http://localhost/api/auth/providers')
      expect(providersRes.status).toBe(200)
      expect(await providersRes.json()).toMatchObject({
        credentials: { callbackUrl: 'http://localhost/api/auth/callback/credentials' },
      })
    }
  )

  it('Should keep /auth working when AUTH_URL is not set', async () => {
    globalThis.process.env = { AUTH_SECRET: 'secret' }

    const app = new Hono()
    app.use('*', initAuthConfig(getAuthConfig))
    app.use('/auth/*', authHandler())

    const res = await app.request('http://localhost/auth/providers')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      credentials: { callbackUrl: 'http://localhost/auth/callback/credentials' },
    })
  })

  it('Should keep an explicit basePath below /api/auth/', async () => {
    globalThis.process.env = { AUTH_SECRET: 'secret' }

    const app = new Hono()
    app.use(
      '*',
      initAuthConfig(() => ({ ...getAuthConfig(), basePath: '/api/auth/v2' }))
    )
    app.use('/api/auth/v2/*', authHandler())

    const res = await app.request('http://localhost/api/auth/v2/providers')
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      credentials: { callbackUrl: 'http://localhost/api/auth/v2/callback/credentials' },
    })
  })
})
