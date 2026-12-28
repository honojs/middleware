import { parseWithZod } from '@conform-to/zod/v4'
import { Hono } from 'hono'
import { hc } from 'hono/client'
import { vi } from 'vitest'
import * as z from 'zod'
import { conformValidator } from '.'

describe('Validate the hook option processing', () => {
  const app = new Hono()
  const schema = z.object({ name: z.string() })
  const hookMockFn = vi.fn((submission, c) => {
    if (submission.status !== 'success') {
      return c.json({ success: false, message: 'Bad Request' }, 400)
    }
  })
  const handlerMockFn = vi.fn((c) => {
    const submission = c.req.valid('form')
    const value = submission.value
    return c.json({ success: true, message: `name is ${value.name}` })
  })
  const route = app.post(
    '/author',
    conformValidator((formData) => parseWithZod(formData, { schema }), hookMockFn),
    handlerMockFn
  )
  const client = hc<typeof route>('http://localhost', {
    fetch: (req: RequestInfo | URL, init?: RequestInit) => {
      return app.request(req, init)
    },
  })

  afterEach(() => {
    hookMockFn.mockClear()
    handlerMockFn.mockClear()
  })

  it('Should called hook function', async () => {
    // @ts-expect-error client is not typed correctly
    await client.author.$post({ form: { name: 'Space Cat' } })
    expect(hookMockFn).toHaveBeenCalledTimes(1)
  })

  describe('When the hook return Response', () => {
    it('Should return response that the hook returned', async () => {
      const req = new Request('http://localhost/author', { body: new FormData(), method: 'POST' })
      const res = (await app.request(req)).clone()
      const hookRes = hookMockFn.mock.results[0].value.clone()
      expect(hookMockFn).toHaveReturnedWith(expect.any(Response))
      expect(res.status).toBe(hookRes.status)
      expect(await res.json()).toStrictEqual(await hookRes.json())
    })
  })

  describe('When the hook not return Response', () => {
    it('Should return response that the handler function returned', async () => {
      // @ts-expect-error client is not typed correctly
      const res = (await client.author.$post({ form: { name: 'Space Cat' } })).clone()
      const handlerRes = handlerMockFn.mock.results[0].value.clone()
      expect(hookMockFn).not.toHaveReturnedWith(expect.any(Response))
      expect(res.status).toBe(handlerRes.status)
      expect(await res.json()).toStrictEqual(await handlerRes.json())
    })
  })
})

describe('Validate the async hook option processing', () => {
  const app = new Hono()
  const schema = z.object({ name: z.string() })
  const audit = vi.fn(() => Promise.resolve())
  const handlerMockFn = vi.fn()

  app.post(
    '/author',
    conformValidator(
      (formData) => parseWithZod(formData, { schema }),
      async (submission, c) => {
        await audit()
        if (submission.status !== 'success') {
          return c.json({ success: false, message: 'Bad Request' }, 400)
        }
        return undefined
      }
    ),
    (c) => {
      handlerMockFn()
      const submission = c.req.valid('form')
      return c.json({ success: true, message: `name is ${submission.value.name}` })
    }
  )

  afterEach(() => {
    audit.mockClear()
    handlerMockFn.mockClear()
  })

  describe('When the hook resolves to Response', () => {
    it('Should return response that the hook resolved to', async () => {
      const req = new Request('http://localhost/author', { body: new FormData(), method: 'POST' })
      const res = await app.request(req)
      expect(audit).toHaveBeenCalledOnce()
      expect(handlerMockFn).not.toHaveBeenCalled()
      expect(res.status).toBe(400)
      expect(await res.json()).toStrictEqual({ success: false, message: 'Bad Request' })
    })
  })

  describe('When the hook resolves to nothing', () => {
    it('Should return response that the handler function returned', async () => {
      const body = new FormData()
      body.append('name', 'Space Cat')
      const req = new Request('http://localhost/author', { body, method: 'POST' })
      const res = await app.request(req)
      expect(audit).toHaveBeenCalledOnce()
      expect(handlerMockFn).toHaveBeenCalledOnce()
      expect(res.status).toBe(200)
      expect(await res.json()).toStrictEqual({ success: true, message: 'name is Space Cat' })
    })
  })
})
