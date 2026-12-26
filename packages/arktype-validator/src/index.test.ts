import { type } from 'arktype'
import { Hono } from 'hono'
import type { ExtractSchema } from 'hono/types'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { Equal, Expect } from 'hono/utils/types'
import { arktypeValidator } from '.'

describe('Basic', () => {
  const app = new Hono()

  const jsonSchema = type({
    name: 'string',
    age: 'number',
  })

  const querySchema = type({
    'name?': 'string',
  })

  const route = app.post(
    '/author',
    arktypeValidator('json', jsonSchema),
    arktypeValidator('query', querySchema),
    (c) => {
      const data = c.req.valid('json')
      const query = c.req.valid('query')

      return c.json({
        success: true,
        message: `${data.name} is ${data.age}`,
        queryName: query.name,
      })
    }
  )

  app.get(
    '/headers',
    arktypeValidator(
      'header',
      type({
        'User-Agent': 'string',
      })
    ),
    (c) => c.json({ success: true, userAgent: c.req.header('User-Agent') })
  )

  type Actual = ExtractSchema<typeof route>
  type Expected = {
    '/author': {
      $post: {
        input: {
          json: {
            name: string
            age: number
          }
        } & {
          query: {
            name?: string
          }
        }
        output: {
          success: true
          message: string
          queryName: string | undefined
        }
        outputFormat: 'json'
        status: ContentfulStatusCode
      }
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  type verify = Expect<Equal<Expected, Actual>>

  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/author?name=Metallo', {
      body: JSON.stringify({
        name: 'Superman',
        age: 20,
      }),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      success: true,
      message: 'Superman is 20',
      queryName: 'Metallo',
    })
  })

  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/author', {
      body: JSON.stringify({
        name: 'Superman',
        age: '20',
      }),
      method: 'POST',
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)
    const data = (await res.json()) as { success: boolean }
    expect(data['success']).toBe(false)
  })

  it("doesn't return cookies after headers validation", async () => {
    const req = new Request('http://localhost/headers', {
      headers: {
        'User-Agent': 'invalid',
        Cookie: 'SECRET=123',
      },
    })

    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)
    const data = (await res.json()) as { succcess: false; errors: { data?: object }[] }
    expect(data.errors).toHaveLength(1)
    expect(data.errors[0].data ?? {}).not.toHaveProperty('cookie')
    expect(JSON.stringify(data)).not.toContain('SECRET')
  })

  it("doesn't return cookies in nested errors after headers validation", async () => {
    const app = new Hono()
    app.get(
      '/headers',
      arktypeValidator('header', type({ 'x-api-key': 'string' }).or({ 'x-token': 'string' })),
      (c) => c.text('ok')
    )

    const res = await app.request('/headers', { headers: { Cookie: 'SECRET=123' } })
    expect(res.status).toBe(400)
    expect(await res.text()).not.toContain('SECRET')
  })
})

describe('With Hook', () => {
  const app = new Hono()

  const schema = type({
    id: 'number',
    title: 'string',
  })

  app.post(
    '/post',
    arktypeValidator('json', schema, (result, c) => {
      if (!result.success) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return c.text(`${(result.data as any).id} is invalid!`, 400)
      }
      const data = result.data
      return c.text(`${data.id} is valid!`)
    }),
    (c) => {
      const data = c.req.valid('json')
      return c.json({
        success: true,
        message: `${data.id} is ${data.title}`,
      })
    }
  )

  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/post', {
      body: JSON.stringify({
        id: 123,
        title: 'Hello',
      }),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('123 is valid!')
  })

  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/post', {
      body: JSON.stringify({
        id: '123',
        title: 'Hello',
      }),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)
    expect(await res.text()).toBe('123 is invalid!')
  })
})

describe('With Async Hook', () => {
  const schema = type({
    id: 'number',
    title: 'string',
  })

  const buildApp = (hook: Parameters<typeof arktypeValidator>[2]) => {
    const app = new Hono()
    app.post('/post', arktypeValidator('json', schema, hook), (c) => {
      const data = c.req.valid('json')
      return c.json({
        success: true,
        message: `${data.id} is ${data.title}`,
      })
    })
    return app
  }

  const post = (app: Hono, body: unknown) =>
    app.request('/post', {
      body: JSON.stringify(body),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })

  it('Should return 400 response when an async hook returns void on failure', async () => {
    const app = buildApp(async () => {
      await Promise.resolve()
    })
    const res = await post(app, { id: '123', title: 'Hello' })
    expect(res.status).toBe(400)
    const data = (await res.json()) as { success: boolean }
    expect(data['success']).toBe(false)
  })

  it('Should return 200 response with validated data when an async hook returns void on success', async () => {
    const app = buildApp(async () => {
      await Promise.resolve()
    })
    const res = await post(app, { id: 123, title: 'Hello' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      success: true,
      message: '123 is Hello',
    })
  })

  it('Should return the hook response when an async hook returns a Response on failure', async () => {
    const app = buildApp(async (result, c) => {
      await Promise.resolve()
      if (!result.success) {
        return c.text('custom error', 422)
      }
      return undefined
    })
    const res = await post(app, { id: '123', title: 'Hello' })
    expect(res.status).toBe(422)
    expect(await res.text()).toBe('custom error')
  })
})
