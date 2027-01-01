import { Hono } from 'hono'
import { testClient } from 'hono/testing'
import { createTestSession } from './helper/testing'
import type { Refresh } from './session'
import type { SessionData, SessionEnv, Storage } from '.'
import { useSession, useSessionStorage } from '.'

interface TestData extends SessionData {
  sub: string
}

const {
  decrypt,
  encrypt,
  getSetCookie,
  getEncryptionKey,
  offset,
  recent,
  secret,
  session,
  sid,
  sub,
} = createTestSession()

const encryptionKey = await getEncryptionKey()

const storage = new Map<string, TestData>()

const testSessionStorage = useSessionStorage({
  delete(sid) {
    storage.delete(sid)
  },
  get(sid) {
    return storage.get(sid) ?? null
  },
  set(sid, value) {
    storage.set(sid, value)
  },
})

beforeEach(() => {
  storage.clear()
})

describe('session.data', () => {
  const onError = vi.fn()
  const app = new Hono()
    .get('/session', useSession<TestData>({ secret }), (c) => {
      return c.json(c.var.session.data)
    })
    .delete('/session', useSession<TestData>({ secret }), (c) => {
      c.var.session.delete()
      return c.json(c.var.session.data)
    })
    .onError((err, c) => {
      onError(err)
      return c.body('Internal Server Error', 500)
    })

  it('throws an error when session has not been initialised', async () => {
    const res = await app.request('/session')
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)

    expect(res.status).toBe(500)
    expect(sessionCookie).toBeUndefined()
    expect(onError).toHaveBeenCalledWith(
      new Error('Session not initialised. Call get() or update() first.')
    )
  })

  it('throws an error when session has been destroyed', async () => {
    const res = await app.request('/session', { method: 'DELETE' })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)

    expect(res.status).toBe(500)
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': '0',
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.value).toBeNull()
    expect(onError).toHaveBeenCalledWith(new Error('Session has been destroyed.'))
  })
})

describe('session.get()', () => {
  const app = new Hono().get('/session', useSession<TestData>({ secret }), async (c) => {
    const session = await c.var.session.get()
    return c.json(session)
  })

  it('creates a new session', async () => {
    const res = await app.request('/session')
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toBeNull()
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
  })

  it('gets the current session', async () => {
    const cookie = await encrypt({ ...session.payload, sub })
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub })
    expect(sessionCookie).toBeUndefined()
  })

  it('replaces an invalid session cookie', async () => {
    const invalidSession = {}
    const cookie = await encrypt(invalidSession)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toBeNull()
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
  })
})

describe('session.get(refresh)', () => {
  const refresh = vi.fn<Refresh<TestData>>()

  const app = new Hono().get(
    '/session',
    useSession<TestData>({ secret, duration: { absolute: offset * 3 } }),
    async (c) => {
      const data = await c.var.session.get(refresh)
      return c.json(data)
    }
  )

  it('refreshes an expired session', async () => {
    const newSub = 'new-subject'
    refresh.mockResolvedValue({ sub: newSub })
    const expiredSession = { ...session.payload, exp: recent, iat: recent, sub }
    const cookie = await encrypt(expiredSession)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(refresh).toHaveBeenCalledWith({ sub })
    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub: newSub })
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': expect.toBeOneOf(['7200', '7199', '7198']) as unknown,
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.exp).toBeGreaterThan(expiredSession.exp)
    expect(sessionCookie?.payload.iat).toStrictEqual(expiredSession.iat)
    expect(sessionCookie?.payload.sid).toStrictEqual(expiredSession.sid)
    expect(sessionCookie?.payload.sub).toStrictEqual(newSub)
  })

  it('removes data omitted by refresh from the session cookie', async () => {
    refresh.mockResolvedValue({ sub })
    const expiredSession = { ...session.payload, exp: recent, iat: recent, sub, role: 'admin' }
    const cookie = await encrypt(expiredSession)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub })
    expect(sessionCookie?.payload.sid).toStrictEqual(expiredSession.sid)
    expect(sessionCookie?.payload.sub).toStrictEqual(sub)
    expect(sessionCookie?.payload).not.toHaveProperty('role')
  })

  it('replaces the session when refresh returns null', async () => {
    refresh.mockResolvedValue(null)
    const expiredSession = { ...session.payload, exp: recent, iat: recent, sub }
    const cookie = await encrypt(expiredSession)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(refresh).toHaveBeenCalledWith({ sub })
    expect(res.status).toBe(200)
    expect(data).toBeNull()
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': expect.toBeOneOf(['10800', '10799', '10798']) as unknown,
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.exp).toBeGreaterThan(expiredSession.exp)
    expect(sessionCookie?.payload.iat).toBeGreaterThan(expiredSession.iat)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(expiredSession.sid)
  })

  it('deletes the session when refresh fails', async () => {
    refresh.mockRejectedValue(new Error('Refresh failed'))
    const expiredSession = { ...session.payload, exp: recent, sub }
    const cookie = await encrypt(expiredSession)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)

    expect(refresh).toHaveBeenCalledWith({ sub })
    expect(res.status).toBe(500)
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': '0',
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.value).toBeNull()
  })
})

describe('session.update()', () => {
  const app = new Hono().put('/session/:sub', useSession<TestData>({ secret }), async (c) => {
    await c.var.session.update({ sub: c.req.param('sub') })
    return c.json(c.var.session.data)
  })

  it('creates a new session with data', async () => {
    const res = await app.request(`/session/${sub}`, { method: 'PUT' })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub })
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
    expect(sessionCookie?.payload.sub).toStrictEqual(sub)
  })

  it('updates the current session', async () => {
    const newSub = 'new-subject'
    const res = await app.request(`/session/${newSub}`, { method: 'PUT' })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub: newSub })
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload).toStrictEqual({
      ...sessionCookie?.payload,
      sub: newSub,
    })
  })

  it('removes data omitted by the update from the session cookie', async () => {
    const newSub = 'new-subject'
    const cookie = await encrypt({ ...session.payload, iat: recent, sub, role: 'admin' })
    const res = await app.request(`/session/${newSub}`, {
      method: 'PUT',
      headers: { cookie: `sid=${cookie}` },
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub: newSub })
    expect(sessionCookie?.payload).toStrictEqual({ ...session.payload, iat: recent, sub: newSub })
    expect(sessionCookie?.payload).not.toHaveProperty('role')
  })

  it('replaces an expired session', async () => {
    const newSub = 'new-subject'
    const expiredSession = { ...session.payload, exp: recent, iat: recent }
    const cookie = await encrypt(expiredSession)
    const res = await app.request(`/session/${newSub}`, {
      method: 'PUT',
      headers: { cookie: `sid=${cookie}` },
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub: newSub })
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(expiredSession.iat)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(expiredSession.sid)
    expect(sessionCookie?.payload.sub).toStrictEqual(newSub)
  })
})

describe('session.update(fn)', () => {
  const app = new Hono().put('/session/:sub', useSession<TestData>({ secret }), async (c) => {
    await c.var.session.update((data) => ({ ...data, sub: c.req.param('sub') }))
    return c.json(c.var.session.data)
  })

  it('creates a new session with data', async () => {
    const res = await app.request(`/session/${sub}`, { method: 'PUT' })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub })
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
    expect(sessionCookie?.payload.sub).toStrictEqual(sub)
  })

  it('updates the current session', async () => {
    const newSub = 'new-subject'
    const cookie = await encrypt({ ...session.payload, aud: 'audience', iat: recent })
    const res = await app.request(`/session/${newSub}`, {
      method: 'PUT',
      headers: { cookie: `sid=${cookie}` },
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ aud: 'audience', sub: newSub })
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload).toStrictEqual({
      ...session.payload,
      aud: 'audience',
      iat: recent,
      sub: newSub,
    })
  })
})

describe('session.update(fn) removing data', () => {
  const app = new Hono().put('/session', useSession<TestData>({ secret }), async (c) => {
    await c.var.session.update((data) => {
      const { role: _role, ...rest } = data ?? { sub }
      return rest as TestData
    })
    return c.json(c.var.session.data)
  })

  it('removes data omitted by the update from the session cookie', async () => {
    const cookie = await encrypt({ ...session.payload, iat: recent, sub, role: 'admin' })
    const res = await app.request('/session', {
      method: 'PUT',
      headers: { cookie: `sid=${cookie}` },
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub })
    expect(sessionCookie?.payload).toStrictEqual({ ...session.payload, iat: recent, sub })

    const nextApp = new Hono().get('/session', useSession<TestData>({ secret }), async (c) => {
      return c.json(await c.var.session.get())
    })
    const nextRes = await nextApp.request('/session', {
      headers: { cookie: `sid=${sessionCookie?.value}` },
    })

    expect(await nextRes.json()).toStrictEqual({ sub })
  })
})

describe('session.delete()', () => {
  const app = new Hono().delete('/session', useSession<TestData>({ secret }), async (c) => {
    c.var.session.delete()
    return c.body(null, 204)
  })

  it('deletes the current session', async () => {
    const cookie = await encrypt(session.payload)
    const res = await app.request('/session', {
      method: 'DELETE',
      headers: { cookie: `sid=${cookie}` },
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)

    expect(res.status).toBe(204)
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': '0',
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.value).toBeNull()
  })
})

describe('session.get() with storage', () => {
  const app = new Hono().get('/session', testSessionStorage, useSession({ secret }), async (c) => {
    const session = await c.var.session.get()
    return c.json(session)
  })

  it('creates a new session', async () => {
    const res = await app.request('/session')
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toBeNull()
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
    expect(storage.size).toBe(0)
  })

  it('creates a new session when the current session is not found', async () => {
    const getSpy = vi.spyOn(storage, 'get')
    const setSpy = vi.spyOn(storage, 'set')
    const cookie = await encrypt(session.payload)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toBeNull()
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
    expect(getSpy).toHaveBeenCalledWith(sid)
    expect(setSpy).not.toHaveBeenCalled()
    expect(storage.size).toBe(0)
  })

  it('gets the current session', async () => {
    storage.set(sid, { sub })
    const cookie = await encrypt(session.payload)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub })
    expect(sessionCookie).toBeUndefined()
  })

  it('replaces an invalid session cookie', async () => {
    const res = await app.request('/session', { headers: { cookie: 'session;' } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toBeNull()
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
  })

  it('replaces an expired session', async () => {
    storage.set(sid, { sub })
    const expiredSession = { ...session.payload, exp: recent }
    const cookie = await encrypt(expiredSession)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toBeNull()
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
    // Does not remove the expired session from the store
    expect(storage.size).toBe(1)
  })
})

describe('session.get(refresh) with storage', () => {
  const refresh = vi.fn<Refresh<TestData>>()

  const app = new Hono().get(
    '/session',
    testSessionStorage,
    useSession<TestData>({
      secret,
      duration: { absolute: offset * 3 },
    }),
    async (c) => {
      await c.var.session.get(refresh)
      return c.json(c.var.session.data)
    }
  )

  it('refreshes an expired session', async () => {
    refresh.mockImplementation((data) => Promise.resolve(data))
    storage.set(sid, { sub })
    const expiredSession = { ...session.payload, exp: recent, iat: recent }
    const cookie = await encrypt(expiredSession)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub })
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': expect.toBeOneOf(['7200', '7199', '7198']) as unknown,
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.exp).toBeGreaterThan(expiredSession.exp)
    expect(sessionCookie?.payload.iat).toStrictEqual(expiredSession.iat)
    expect(sessionCookie?.payload.sid).toStrictEqual(expiredSession.sid)
    expect(storage.size).toBe(1)
  })

  it('replaces the session when refresh returns null', async () => {
    refresh.mockResolvedValue(null)
    storage.set(sid, { sub })
    const expiredSession = { ...session.payload, exp: recent, iat: recent }
    const cookie = await encrypt(expiredSession)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(refresh).toHaveBeenCalledWith({ sub })
    expect(res.status).toBe(200)
    expect(data).toBeNull()
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': expect.toBeOneOf(['10800', '10799', '10798']) as unknown,
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.exp).toBeGreaterThan(expiredSession.exp)
    expect(sessionCookie?.payload.iat).toBeGreaterThan(expiredSession.iat)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(expiredSession.sid)
    expect(storage.size).toBe(0)
  })

  it('deletes the session when refresh fails', async () => {
    refresh.mockRejectedValue(new Error('Refresh failed'))
    storage.set(sid, { sub })
    const expiredSession = { ...session.payload, exp: recent }
    const cookie = await encrypt(expiredSession)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)

    expect(refresh).toHaveBeenCalledWith({ sub })
    expect(res.status).toBe(500)
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': '0',
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.value).toBeNull()
  })
})

describe('session.update() with storage', () => {
  const app = new Hono().put(
    '/session/:sub',
    testSessionStorage,
    useSession({ secret }),
    async (c) => {
      await c.var.session.update({ sub: c.req.param('sub') })
      return c.json(c.var.session.data)
    }
  )

  it('creates a new session with data', async () => {
    const setSpy = vi.spyOn(storage, 'set')
    const res = await app.request(`/session/${sub}`, { method: 'PUT' })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub })
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
    expect(setSpy).toHaveBeenCalledWith(expect.any(String), { sub })
    expect(storage.size).toBe(1)
    expect(storage.get(String(sessionCookie?.payload.sid))).toStrictEqual({ sub })
  })

  it('updates the current session', async () => {
    const newSub = 'new-subject'
    storage.set(sid, { sub })
    const cookie = await encrypt(session.payload)
    const res = await app.request(`/session/${newSub}`, {
      method: 'PUT',
      headers: { cookie: `sid=${cookie}` },
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub: newSub })
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(storage.size).toBe(1)
    expect(storage.get(String(sessionCookie?.payload.sid))).toStrictEqual({ sub: newSub })
  })

  it('replaces an expired session', async () => {
    const newSub = 'new-subject'
    storage.set(sid, { sub })
    const expiredSession = { ...session.payload, exp: recent, iat: recent }
    const cookie = await encrypt(expiredSession)
    const res = await app.request(`/session/${newSub}`, {
      method: 'PUT',
      headers: { cookie: `sid=${cookie}` },
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub: newSub })
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(expiredSession.iat)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(expiredSession.sid)
    expect(storage.size).toBe(1)
    expect(storage.get(String(sessionCookie?.payload.sid))).toStrictEqual({ sub: newSub })
  })
})

describe('session.update(fn) with storage', () => {
  const app = new Hono().put(
    '/session/:sub',
    testSessionStorage,
    useSession({ secret }),
    async (c) => {
      await c.var.session.update((data) => ({ ...data, sub: c.req.param('sub') }))
      return c.json(c.var.session.data)
    }
  )

  it('creates a new session with data', async () => {
    const setSpy = vi.spyOn(storage, 'set')
    const res = await app.request(`/session/${sub}`, { method: 'PUT' })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub })
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
    expect(setSpy).toHaveBeenCalledWith(expect.any(String), { sub })
    expect(storage.size).toBe(1)
    expect(storage.get(String(sessionCookie?.payload.sid))).toStrictEqual({ sub })
  })

  it('updates the current session', async () => {
    const newSub = 'new-subject'
    storage.set(sid, { aud: 'audience', sub })
    const cookie = await encrypt(session.payload)
    const res = await app.request(`/session/${newSub}`, {
      method: 'PUT',
      headers: { cookie: `sid=${cookie}` },
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ aud: 'audience', sub: newSub })
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(storage.size).toBe(1)
    expect(storage.get(String(sessionCookie?.payload.sid))).toStrictEqual({
      aud: 'audience',
      sub: newSub,
    })
  })

  it('replaces an expired session', async () => {
    const newSub = 'new-subject'
    storage.set(sid, { sub })
    const expiredSession = { ...session.payload, exp: recent, iat: recent }
    const cookie = await encrypt(expiredSession)
    const res = await app.request(`/session/${newSub}`, {
      method: 'PUT',
      headers: { cookie: `sid=${cookie}` },
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub: newSub })
    expect(sessionCookie?.attributes).toStrictEqual({
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.iat).toBeGreaterThan(expiredSession.iat)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(expiredSession.sid)
    expect(storage.size).toBe(1)
    expect(storage.get(String(sessionCookie?.payload.sid))).toStrictEqual({ sub: newSub })
  })
})

describe('session.delete() with storage', () => {
  const app = new Hono().delete(
    '/session',
    testSessionStorage,
    useSession({ secret }),
    async (c) => {
      c.var.session.delete()
      return c.body(null, 204)
    }
  )

  it('deletes the current session', async () => {
    storage.set(sid, { sub })
    const cookie = await encrypt(session.payload)
    const res = await app.request('/session', {
      method: 'DELETE',
      headers: { cookie: `sid=${cookie}` },
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)

    expect(res.status).toBe(204)
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': '0',
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.value).toBeNull()
    // Does not remove the expired session from the store
    expect(storage.size).toBe(1)
  })

  it('deletes an inavlid session cookie', async () => {
    const cookie = await encrypt({})
    const res = await app.request('/session', {
      method: 'DELETE',
      headers: { cookie: `sid=${cookie}` },
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)

    expect(res.status).toBe(204)
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': '0',
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.value).toBeNull()
  })
})

describe('options.duration.absolute', () => {
  const refresh = vi.fn<Refresh<TestData>>()

  const app = new Hono().get(
    '/session',
    testSessionStorage,
    useSession<TestData>({
      secret,
      duration: { absolute: offset * 10 },
    }),
    async (c) => {
      const data = await c.var.session.get(refresh)
      return c.json(data)
    }
  )

  it('sets session expiry time and cookie Max-Age attribute', async () => {
    const res = await app.request('/session')
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toBeNull()
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': expect.toBeOneOf(['36000', '35999', '35998']) as unknown,
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.exp).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
  })

  it('updates the cookie Max-Age attribute when refreshing an expired session', async () => {
    const newSub = 'new-subject'
    refresh.mockResolvedValue({ sub: newSub })
    const expiredSession = { ...session.payload, exp: recent, iat: recent }
    storage.set(sid, { sub })
    const cookie = await encrypt(expiredSession)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub: newSub })
    expect(sessionCookie?.attributes).toMatchObject({
      'Max-Age': expect.toBeOneOf(['32400', '32399', '32398']) as unknown,
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.exp).toBeGreaterThan(expiredSession.exp)
    expect(sessionCookie?.payload.iat).toStrictEqual(expiredSession.iat)
    expect(sessionCookie?.payload.sid).toStrictEqual(expiredSession.sid)
  })
})

describe('options.duration.inactivity', () => {
  const refresh = vi.fn<Refresh<TestData>>()

  const app = new Hono().get(
    '/session',
    testSessionStorage,
    useSession<TestData>({
      secret,
      duration: { absolute: offset * 10, inactivity: offset * 3 },
    }),
    async (c) => {
      const data = await c.var.session.get(refresh)
      return c.json(data)
    }
  )

  it('sets session expiry time and cookie Max-Age attribute', async () => {
    const res = await app.request('/session')
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toBeNull()
    expect(sessionCookie?.attributes).toStrictEqual({
      'Max-Age': expect.toBeOneOf(['10800', '10799', '10798']) as unknown,
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.exp).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.iat).toBeGreaterThan(recent)
    expect(sessionCookie?.payload.sid).not.toStrictEqual(sid)
  })

  it('refreshes an expired session', async () => {
    const newSub = 'new-subject'
    refresh.mockResolvedValue({ sub: newSub })
    const expiredSession = { ...session.payload, exp: recent, iat: recent }
    storage.set(sid, { sub })
    const cookie = await encrypt(expiredSession)
    const res = await app.request('/session', { headers: { cookie: `sid=${cookie}` } })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub: newSub })
    expect(sessionCookie?.attributes).toMatchObject({
      'Max-Age': expect.toBeOneOf(['10800', '10799', '10798']) as unknown,
      Path: '/',
      SameSite: 'Lax',
    })
    expect(sessionCookie?.payload.exp).toBeGreaterThan(expiredSession.exp)
    expect(sessionCookie?.payload.iat).toStrictEqual(expiredSession.iat)
    expect(sessionCookie?.payload.sid).toStrictEqual(expiredSession.sid)
  })
})

describe('options.duration.inactivity with session.update()', () => {
  const app = new Hono()
    .use(
      testSessionStorage,
      useSession<TestData>({
        secret,
        duration: { absolute: 100, inactivity: 60 },
      })
    )
    .get('/session', async (c) => {
      const data = await c.var.session.get()
      return c.json({ data, id: c.var.session.id })
    })
    .put('/session/:sub', async (c) => {
      await c.var.session.update({ sub: c.req.param('sub') })
      return c.json({ data: c.var.session.data, id: c.var.session.id })
    })

  let start: number
  let cookie: string | undefined

  beforeEach(() => {
    cookie = undefined
    vi.useFakeTimers({ toFake: ['Date'] })
    start = Math.floor(Date.now() / 1000)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /** Send a request at the given time in seconds, keeping the session cookie like a browser */
  async function requestAt(seconds: number, path: string, method = 'GET') {
    vi.setSystemTime((start + seconds) * 1000)
    const res = await app.request(path, {
      method,
      headers: cookie ? { cookie: `sid=${cookie}` } : {},
    })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    cookie = sessionCookie?.value ?? cookie
    return { body: await res.json(), sessionCookie }
  }

  it('extends the session when it is updated', async () => {
    const created = await requestAt(0, '/session/first', 'PUT')
    const id = created.sessionCookie?.payload.sid
    await requestAt(40, '/session/second', 'PUT')
    const { body } = await requestAt(80, '/session')

    expect(body).toStrictEqual({ data: { sub: 'second' }, id })
  })

  it('does not extend the session past the absolute duration', async () => {
    await requestAt(0, '/session/first', 'PUT')
    await requestAt(40, '/session/second', 'PUT')
    const { sessionCookie } = await requestAt(80, '/session/third', 'PUT')

    expect(sessionCookie?.attributes).toMatchObject({ 'Max-Age': '20' })
    expect(sessionCookie?.payload.iat).toBe(start)
    expect(sessionCookie?.payload.exp).toBe(start + 100)

    const { body } = await requestAt(101, '/session')
    expect(body).toMatchObject({ data: null })
  })
})

describe('options.secret', () => {
  const app = new Hono()
    .get(
      '/encryption-key',
      useSession<TestData>({
        secret: encryptionKey,
      }),
      async (c) => {
        const data = await c.var.session.get()
        return c.json(data)
      }
    )
    .get('/missing-secret', useSession<TestData>({}), async (c) => {
      const data = await c.var.session.get()
      return c.json(data)
    })

  it('accepts an encryption key', async () => {
    const cookie = await encrypt({ ...session.payload, sub })

    const res = await app.request('/encryption-key', { headers: { cookie: `sid=${cookie}` } })
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data).toStrictEqual({ sub })
  })

  it('throws an error when undefined', async () => {
    const res = await app.request('/missing-secret', {}, { AUTH_SECRET: undefined })
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)

    expect(res.status).toBe(500)
    expect(sessionCookie).toBeUndefined()
  })
})

describe('session events', () => {
  const onCreate = vi.fn()
  const onDelete = vi.fn()
  const onRefresh = vi.fn()
  const onUpdate = vi.fn()

  const refresh = vi.fn<Refresh<TestData>>()

  const sessionEvents = useSession<TestData>({
    secret,
    onCreate,
    onDelete,
    onRefresh,
    onUpdate,
  })

  const app = new Hono()
    .get('/session', sessionEvents, async (c) => {
      const session = await c.var.session.get(refresh)
      return c.json(session)
    })
    .put('/session/:sub', sessionEvents, async (c) => {
      await c.var.session.update({ sub: c.req.param('sub') })
      return c.json(c.var.session.data)
    })
    .delete('/session', sessionEvents, async (c) => {
      await c.var.session.get()
      c.var.session.delete()
      return c.body(null, 204)
    })

  it('emits create events', async () => {
    await app.request(`/session/${sub}`, { method: 'PUT' })

    expect(refresh).not.toHaveBeenCalled()
    expect(onCreate).toHaveBeenCalledWith({ sub })
    expect(onDelete).not.toHaveBeenCalled()
    expect(onRefresh).not.toHaveBeenCalled()
    expect(onUpdate).not.toHaveBeenCalled()
  })

  it('emits delete events', async () => {
    const cookie = await encrypt({ ...session.payload, sub })
    await app.request('/session', { method: 'DELETE', headers: { cookie: `sid=${cookie}` } })

    expect(refresh).not.toHaveBeenCalled()
    expect(onCreate).not.toHaveBeenCalled()
    expect(onUpdate).not.toHaveBeenCalled()
    expect(onRefresh).not.toHaveBeenCalled()
    expect(onDelete).toHaveBeenCalledWith({ sub })
  })

  it('emits refresh events', async () => {
    const newSub = 'new-subject'
    refresh.mockResolvedValue({ sub: newSub })

    const cookie = await encrypt({ ...session.payload, exp: recent, sub })
    await app.request('/session', { headers: { cookie: `sid=${cookie}` } })

    expect(refresh).toHaveBeenCalledWith({ sub })
    expect(onCreate).not.toHaveBeenCalled()
    expect(onUpdate).not.toHaveBeenCalled()
    expect(onRefresh).toHaveBeenCalledWith({ sub: newSub })
    expect(onDelete).not.toHaveBeenCalled()
  })

  it('emits update events', async () => {
    const cookie = await encrypt(session.payload)
    await app.request(`/session/${sub}`, { method: 'PUT', headers: { cookie: `sid=${cookie}` } })

    expect(refresh).not.toHaveBeenCalled()
    expect(onCreate).not.toHaveBeenCalled()
    expect(onDelete).not.toHaveBeenCalled()
    expect(onRefresh).not.toHaveBeenCalled()
    expect(onUpdate).toHaveBeenCalledWith({ sub })
  })
})

describe('session.id', () => {
  const app = new Hono()
    .get('/session-id', useSession<TestData>({ secret }), async (c) => {
      await c.var.session.get()
      return c.json({ id: c.var.session.id })
    })
    .put('/session-id/:sub', useSession<TestData>({ secret }), async (c) => {
      const sub = c.req.param('sub')
      await c.var.session.update({ sub })
      return c.json({ id: c.var.session.id })
    })

  const client = testClient(app)

  it('throws an error when session is not initialised', async () => {
    const app = new Hono().get('/session-id', useSession<TestData>({ secret }), (c) => {
      return c.json({ id: c.var.session.id })
    })

    const res = await app.request('/session-id')
    expect(res.status).toBe(500)
  })

  it('returns session id after get()', async () => {
    const res = await client['session-id'].$get()
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data.id).toBeTypeOf('string')
    expect(data.id?.length).toBeGreaterThan(0)
  })

  it('returns session id after update()', async () => {
    const res = await client['session-id'][':sub'].$put({ param: { sub: 'test-user' } })
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data.id).toBeTypeOf('string')
    expect(data.id?.length).toBeGreaterThan(0)
  })

  it('returns same session id for existing session', async () => {
    const cookie = await encrypt(session.payload)
    const res = await client['session-id'].$get(
      {},
      {
        headers: { cookie: `sid=${cookie}` },
      }
    )
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data.id).toBe(sid) // 'some-session-id'
  })

  it('generates different session ids for new sessions', async () => {
    const res1 = await client['session-id'].$get()
    const res2 = await client['session-id'].$get()
    const data1 = await res1.json()
    const data2 = await res2.json()

    expect(res1.status).toBe(200)
    expect(res2.status).toBe(200)
    expect(data1.id).not.toBe(data2.id)
    expect(data1.id).toBeTypeOf('string')
    expect(data2.id).toBeTypeOf('string')
  })

  it('preserves session id across requests with same cookie', async () => {
    // First request - create session
    const firstRes = await client['session-id'][':sub'].$put({ param: { sub: 'user1' } })
    // @ts-expect-error - `Response` class from @cloudflare/workers-types is leaking which is causing this issue, needs to be fixed later
    const sessionCookie = await getSetCookie(firstRes, 'sid', decrypt)
    const firstData = await firstRes.json()

    // Second request - use same cookie
    const secondRes = await client['session-id'].$get(
      {},
      {
        headers: { cookie: `sid=${sessionCookie?.value}` },
      }
    )
    const secondData = await secondRes.json()

    expect(firstRes.status).toBe(200)
    expect(secondRes.status).toBe(200)
    expect(firstData.id).toBe(secondData.id)
    expect(firstData.id).toBe(sessionCookie?.payload.sid)
  })
})

it.each([
  { missing: null, duration: undefined },
  { missing: null, duration: { absolute: 100, inactivity: 60 } },
  { missing: undefined, duration: undefined },
])(
  'skips an update removed from storage before persistence (missing: $missing, duration: $duration)',
  async ({ missing, duration }) => {
    storage.set(sid, { sub })
    // A plain Map returns undefined for missing keys, unlike the typed storage contract.
    const store =
      missing === null ? testSessionStorage : useSessionStorage(storage as Storage<TestData>)
    const app = new Hono().use(store, useSession<TestData>({ secret, duration }))
    app.put('/', async (c) => {
      await c.var.session.update({ sub: 'updated' })
      storage.delete(sid)
      return c.body(null)
    })

    const cookie = await encrypt(session.payload)
    const res = await app.request('/', { method: 'PUT', headers: { cookie: `sid=${cookie}` } })

    expect(res.status).toBe(200)
    expect(storage.has(sid)).toBe(false)
    expect(res.headers.has('Set-Cookie')).toBe(false)
  }
)

describe('session.update() after session.delete()', () => {
  const app = new Hono()
    .put('/session/:sub', useSession<TestData>({ secret }), async (c) => {
      c.var.session.delete()
      await c.var.session.update({ sub: c.req.param('sub') })
      return c.json({ id: c.var.session.id })
    })
    .put('/storage/:sub', testSessionStorage, useSession<TestData>({ secret }), async (c) => {
      c.var.session.delete()
      await c.var.session.update({ sub: c.req.param('sub') })
      return c.json({ id: c.var.session.id })
    })
    .put('/storage-get/:sub', testSessionStorage, useSession<TestData>({ secret }), async (c) => {
      await c.var.session.get()
      c.var.session.delete()
      await c.var.session.update({ sub: c.req.param('sub') })
      return c.json({ id: c.var.session.id })
    })
    .get('/storage', testSessionStorage, useSession<TestData>({ secret }), async (c) => {
      return c.json(await c.var.session.get())
    })

  it('creates a session with a new id', async () => {
    const cookie = await encrypt(session.payload)
    const res = await app.request('/session/new-user', {
      method: 'PUT',
      headers: { cookie: `sid=${cookie}` },
    })
    const data = (await res.json()) as { id: string }
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)

    expect(res.status).toBe(200)
    expect(data.id).toBeTypeOf('string')
    expect(data.id).not.toBe(sid)
    expect(sessionCookie?.payload.sid).toBe(data.id)
    expect(sessionCookie?.payload.sub).toBe('new-user')
  })

  it.each(['/storage/new-user', '/storage-get/new-user'])(
    'creates a session with a new id and removes the old one from storage: %s',
    async (path) => {
      storage.set(sid, { sub })
      const cookie = await encrypt(session.payload)
      const res = await app.request(path, {
        method: 'PUT',
        headers: { cookie: `sid=${cookie}` },
      })
      const data = (await res.json()) as { id: string }

      expect(res.status).toBe(200)
      expect(data.id).not.toBe(sid)
      expect(storage.has(sid)).toBe(false)
      expect(storage.get(data.id)).toStrictEqual({ sub: 'new-user' })

      const oldRes = await app.request('/storage', {
        headers: { cookie: `sid=${cookie}` },
      })

      expect(await oldRes.json()).toBeNull()
    }
  )
})

describe.each(['cookie', 'storage'])('multiple session calls in one request with %s', (mode) => {
  const onCreate = vi.fn()
  const onDelete = vi.fn()
  const onUpdate = vi.fn()
  const refresh = vi.fn<Refresh<TestData>>()

  const app = new Hono<SessionEnv<TestData>>()

  if (mode === 'storage') {
    app.use(testSessionStorage)
  }

  app.use(useSession<TestData>({ secret, onCreate, onDelete, onUpdate }))
  app.get('/get', async (c) => c.json(await c.var.session.get()))
  app.get('/update-update', async (c) => {
    await c.var.session.update((data) => ({ ...data, sub: 'new-subject' }))
    const { id } = c.var.session
    await c.var.session.update((data) => ({ ...data, role: 'admin' }) as unknown as TestData)
    return c.json({ sameId: c.var.session.id === id, data: c.var.session.data })
  })
  app.get('/update-get', async (c) => {
    await c.var.session.update({ sub: 'new-subject' })
    return c.json(await c.var.session.get())
  })
  app.get('/get-refresh', async (c) => {
    await c.var.session.get()
    return c.json(await c.var.session.get(refresh))
  })
  app.get('/refresh-update', async (c) => {
    await c.var.session.get(refresh)
    await c.var.session.update((data) => ({ ...data, role: 'admin' }) as unknown as TestData)
    return c.json({ id: c.var.session.id, data: c.var.session.data })
  })
  app.get('/get-delete-get', async (c) => {
    await c.var.session.get()
    c.var.session.delete()
    return c.json(await c.var.session.get())
  })
  app.get('/delete-get', async (c) => {
    c.var.session.delete()
    return c.json(await c.var.session.get())
  })

  const request = (path: string, cookie?: string | null) =>
    app.request(path, cookie ? { headers: { cookie: `sid=${cookie}` } } : {})

  // Read the session in a new request, with the cookie that the client has after `res`
  const getNext = async (res: Response, cookie?: string) => {
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)
    const next = await request('/get', sessionCookie ? sessionCookie.value : cookie)
    return next.json()
  }

  beforeEach(() => {
    storage.set(sid, { sub })
  })

  it('keeps every update of the current session', async () => {
    const cookie = await encrypt({ ...session.payload, sub })
    const res = await request('/update-update', cookie)
    const data = { sub: 'new-subject', role: 'admin' }

    expect(await res.json()).toStrictEqual({ sameId: true, data })
    expect(await getNext(res, cookie)).toStrictEqual(data)
    expect(onCreate).not.toHaveBeenCalled()
    expect(onUpdate).toHaveBeenCalledTimes(2)
  })

  it('keeps every update of a new session', async () => {
    const res = await request('/update-update')
    const data = { sub: 'new-subject', role: 'admin' }

    expect(await res.json()).toStrictEqual({ sameId: true, data })
    expect(await getNext(res)).toStrictEqual(data)
    expect(onCreate).toHaveBeenCalledTimes(1)
    expect(onUpdate).toHaveBeenCalledTimes(1)
  })

  it('gets the updated data after an update', async () => {
    const cookie = await encrypt({ ...session.payload, sub })
    const res = await request('/update-get', cookie)

    expect(await res.json()).toStrictEqual({ sub: 'new-subject' })
    expect(await getNext(res, cookie)).toStrictEqual({ sub: 'new-subject' })
  })

  it('refreshes an expired session after a get without refresh', async () => {
    refresh.mockResolvedValue({ sub: 'new-subject' })
    const cookie = await encrypt({ ...session.payload, exp: recent, sub })
    const res = await request('/get-refresh', cookie)

    expect(await res.json()).toStrictEqual({ sub: 'new-subject' })
    expect(await getNext(res, cookie)).toStrictEqual({ sub: 'new-subject' })
  })

  it('updates the refreshed data after a refresh', async () => {
    refresh.mockResolvedValue({ sub: 'new-subject' })
    const cookie = await encrypt({ ...session.payload, exp: recent, sub })
    const res = await request('/refresh-update', cookie)
    const data = { sub: 'new-subject', role: 'admin' }

    expect(await res.json()).toStrictEqual({ id: sid, data })
    expect(await getNext(res, cookie)).toStrictEqual(data)
  })

  it.each(['/delete-get', '/get-delete-get'])('stays deleted: %s', async (path) => {
    const cookie = await encrypt({ ...session.payload, sub })
    const res = await request(path, cookie)
    const sessionCookie = await getSetCookie(res, 'sid', decrypt)

    expect(await res.json()).toBeNull()
    expect(sessionCookie?.value).toBeNull()
    expect(sessionCookie?.attributes['Max-Age']).toBe('0')
  })
})
