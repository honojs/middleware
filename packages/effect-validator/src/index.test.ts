import { Effect, Schema as S } from 'effect'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { ExtractSchema } from 'hono/types'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { Equal, Expect } from 'hono/utils/types'
import { effectValidator } from '.'

describe('Basic', () => {
  const app = new Hono()

  const jsonSchema = S.Struct({
    name: S.String,
    age: S.Number,
  })

  const querySchema = S.Union(
    S.Struct({
      name: S.optional(S.String),
    }),
    S.Undefined
  )

  const route = app.post(
    '/author',
    effectValidator('json', jsonSchema),
    effectValidator('query', querySchema),
    (c) => {
      const data = c.req.valid('json')
      const query = c.req.valid('query')

      return c.json({
        success: true,
        message: `${data.name} is ${data.age}`,
        queryName: query?.name,
      })
    }
  )

  type Actual = ExtractSchema<typeof route>

  type Expected = {
    '/author': {
      $post: {
        input: {
          json: {
            readonly name: string
            readonly age: number
          }
        } & {
          query?:
            | {
                readonly name?: string | string[]
              }
            | undefined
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
      headers: {
        'content-type': 'application/json',
      },
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)

    const data = await res.json()
    expect(data.success).toBe(false)
    expect(data.error[0].path).toEqual(['age'])
    expect(data.error[0].message).toBeDefined()
  })
})

describe('coerce', () => {
  const app = new Hono()

  const querySchema = S.Struct({
    page: S.NumberFromString,
  })

  const route = app.get('/page', effectValidator('query', querySchema), (c) => {
    const { page } = c.req.valid('query')
    return c.json({ page })
  })

  type Actual = ExtractSchema<typeof route>
  type Expected = {
    '/page': {
      $get: {
        input: {
          query: Readonly<{
            page: string | string[]
          }>
        }
        output: {
          page: number
        }
        outputFormat: 'json'
        status: ContentfulStatusCode
      }
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  type verify = Expect<Equal<Expected, Actual>>

  it('Should return 200 response', async () => {
    const res = await app.request('/page?page=123')
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      page: 123,
    })
  })
})

describe('Async schema', () => {
  const takenNames = ['admin']

  const schema = S.Struct({
    username: S.String.pipe(
      S.filterEffect((name) =>
        Effect.promise(async () => {
          if (name === 'unreachable') {
            throw new HTTPException(503, { message: 'Lookup failed' })
          }
          const taken = await Promise.resolve(takenNames.includes(name))
          return taken ? `${name} is taken` : true
        })
      )
    ),
    email: S.transformOrFail(S.String, S.String, {
      strict: true,
      decode: (email) => Effect.promise(() => Promise.resolve(email.toLowerCase())),
      encode: (email) => Effect.succeed(email),
    }),
  })

  const handler = vi.fn()
  const app = new Hono()

  app.post('/user', effectValidator('json', schema), (c) => {
    handler()
    return c.json(c.req.valid('json'))
  })

  const post = (body: object) =>
    app.request('/user', {
      body: JSON.stringify(body),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })

  beforeEach(() => {
    handler.mockClear()
  })

  it('Should return 200 response with the decoded data', async () => {
    const res = await post({ username: 'superman', email: 'Clark@Example.com' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ username: 'superman', email: 'clark@example.com' })
  })

  it('Should return 400 response with the filter message', async () => {
    const res = await post({ username: 'admin', email: 'admin@example.com' })
    expect(res.status).toBe(400)
    expect(handler).not.toHaveBeenCalled()

    const data = await res.json()
    expect(data.success).toBe(false)
    expect(data.error[0].path).toEqual(['username'])
    expect(data.error[0].message).toBe('admin is taken')
  })

  it('Should pass on the error when the async step rejects', async () => {
    const res = await post({ username: 'unreachable', email: 'clark@example.com' })
    expect(res.status).toBe(503)
    expect(await res.text()).toBe('Lookup failed')
    expect(handler).not.toHaveBeenCalled()
  })
})
