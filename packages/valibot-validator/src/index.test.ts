import type { TypedResponse } from 'hono'
import { Hono } from 'hono'
import type { ExtractSchema } from 'hono/types'
import type { Equal, Expect, UnionToIntersection } from 'hono/utils/types'
import type { InferIssue, NumberIssue, ObjectIssue, StringIssue } from 'valibot'
import * as v from 'valibot'
import type { FailedResponse } from '.'
import { vValidator } from '.'

type MergeDiscriminatedUnion<U> =
  UnionToIntersection<U> extends infer O ? { [K in keyof O]: O[K] } : never

describe('Basic', () => {
  const app = new Hono()

  const schema = v.object({
    name: v.string(),
    age: v.number(),
  })

  const querySchema = v.optional(
    v.object({
      search: v.optional(v.string()),
      page: v.optional(v.number()),
    })
  )

  const route = app
    .post('/author', vValidator('json', schema), vValidator('query', querySchema), (c) => {
      const data = c.req.valid('json')
      const query = c.req.valid('query')

      return c.json(
        {
          success: true,
          message: `${data.name} is ${data.age}, search is ${query?.search}`,
        },
        200
      )
    })
    .post(
      '/with-hook',
      vValidator('query', querySchema, (result, c) => {
        if (!result.success) {
          return c.text('Invalid query', 400)
        }
      }),
      vValidator('json', schema, (result, c) => {
        if (!result.success) {
          if (!result.typed) {
            return c.text('Invalid data', 400)
          } else {
            return undefined as unknown as FailedResponse<typeof schema> &
              TypedResponse<{ typed: true }, 400, 'json'>
          }
        }
      }),
      (c) => {
        const data = c.req.valid('json')
        return c.json(data, 200)
      }
    )

  type Actual = ExtractSchema<typeof route>
  type withoutHook_verifyInput = Expect<
    Equal<
      {
        json: {
          name: string
          age: number
        }
        query?:
          | {
              search?: string | string[]
              page?: string | string[]
            }
          | undefined
      },
      MergeDiscriminatedUnion<(Actual['/author']['$post'] & { status: 200 })['input']>
    >
  >
  type withoutHook_verifySuccessOutput = Expect<
    Equal<
      {
        success: true
        message: string
      },
      MergeDiscriminatedUnion<(Actual['/author']['$post'] & { status: 200 })['output']>
    >
  >
  type withoutHook_verifyErrorOutput = Expect<
    Equal<
      | {
          readonly typed: true
          readonly success: false
          readonly output: {
            name: string
            age: number
          }
          readonly issues: [
            StringIssue | NumberIssue | ObjectIssue,
            ...(StringIssue | NumberIssue | ObjectIssue)[],
          ]
        }
      | {
          readonly typed: false
          readonly success: false
          readonly output: unknown
          readonly issues: [
            StringIssue | NumberIssue | ObjectIssue,
            ...(StringIssue | NumberIssue | ObjectIssue)[],
          ]
        }
      | {
          readonly typed: true
          readonly success: false
          readonly output:
            | {
                search?: string | undefined
                page?: number | undefined
              }
            | undefined
          readonly issues: [
            StringIssue | NumberIssue | ObjectIssue,
            ...(StringIssue | NumberIssue | ObjectIssue)[],
          ]
        },
      (Actual['/author']['$post'] & { status: 400 })['output']
    >
  >

  type withHook_verifyInput = Expect<
    Equal<
      {
        json: {
          name: string
          age: number
        }
        query?:
          | {
              search?: string | string[]
              page?: string | string[]
            }
          | undefined
      },
      MergeDiscriminatedUnion<(Actual['/with-hook']['$post'] & { status: 200 })['input']>
    >
  >
  type withHook_verifySuccessOutput = Expect<
    Equal<
      {
        name: string
        age: number
      },
      MergeDiscriminatedUnion<(Actual['/with-hook']['$post'] & { status: 200 })['output']>
    >
  >
  type withHook_verifyErrorOutput = Expect<
    Equal<
      | ({
          readonly typed: true
          readonly success: false
          readonly output: {
            name: string
            age: number
          }
          readonly issues: [
            StringIssue | NumberIssue | ObjectIssue,
            ...(StringIssue | NumberIssue | ObjectIssue)[],
          ]
        } & { typed: true })
      | 'Invalid query'
      | 'Invalid data',
      (Actual['/with-hook']['$post'] & { status: 400 })['output']
    >
  >

  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/author?search=hello', {
      body: JSON.stringify({
        name: 'Superman',
        age: 20,
      }),
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      success: true,
      message: 'Superman is 20, search is hello',
    })
  })

  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/author', {
      body: JSON.stringify({
        name: 'Superman',
        age: '20',
      }),
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)
    const data = (await res.json()) as { success: boolean }
    expect(data['success']).toBe(false)
  })
})

describe('Sensitive Data Removal', () => {
  it("doesn't return cookies after headers validation", async () => {
    const app = new Hono()
    const schema = v.object({
      'user-agent': v.string(),
    })

    app.get('/headers', vValidator('header', schema), (c) =>
      c.json({ success: true, userAgent: c.req.header('User-Agent') })
    )

    const req = new Request('http://localhost/headers', {
      headers: {
        // Not passing the User-Agent header to trigger the validation error
        Cookie: 'SECRET=123',
      },
    })

    const res = await app.request(req)
    expect(res.status).toBe(400)
    const body = await res.text()
    expect(body).not.toContain('SECRET=123')
    const data = JSON.parse(body) as { success: boolean; issues: unknown[] }
    expect(data.success).toBe(false)
    expect(data.issues.length).toBeGreaterThan(0)
  })

  it.each([
    ['looseObject', v.looseObject({ 'user-agent': v.string() })],
    [
      'union',
      v.union([v.object({ 'user-agent': v.string() }), v.object({ 'x-api-key': v.string() })]),
    ],
  ])("doesn't return cookies with %s after headers validation", async (_, schema) => {
    const app = new Hono()
    app.get('/headers', vValidator('header', schema), (c) => c.text('ok'))

    const res = await app.request('/headers', { headers: { Cookie: 'SECRET=123' } })
    expect(res.status).toBe(400)
    expect(await res.text()).not.toContain('SECRET=123')
  })
})

describe('Case-Insensitive Headers', () => {
  it('Should match header names spelled in any case in the schema', async () => {
    const app = new Hono()
    const schema = v.object({
      'Content-Type': v.string(),
      'X-Api-Key': v.string(),
      onlylowercase: v.string(),
      ONLYUPPERCASE: v.string(),
    })
    app.get('/', vValidator('header', schema), (c) => c.json(c.req.valid('header')))

    const res = await app.request('/', {
      headers: {
        'content-type': 'application/json',
        'x-api-key': 'secret-key',
        onlylowercase: 'a',
        onlyuppercase: 'b',
      },
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      'Content-Type': 'application/json',
      'X-Api-Key': 'secret-key',
      onlylowercase: 'a',
      ONLYUPPERCASE: 'b',
    })
  })

  it('Should keep a lowercase name when the schema also spells it in another case', async () => {
    const app = new Hono()
    const schema = v.object({
      'x-api-key': v.string(),
      'X-Api-Key': v.optional(v.string()),
    })
    app.get('/', vValidator('header', schema), (c) => c.json(c.req.valid('header')))

    const res = await app.request('/', { headers: { 'X-Api-Key': 'secret-key' } })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ 'x-api-key': 'secret-key' })
  })

  it.each([
    ['optional', v.optional(v.object({ 'X-Api-Key': v.string() }))],
    [
      'union',
      v.union([v.object({ 'X-Api-Key': v.string() }), v.object({ Authorization: v.string() })]),
    ],
    [
      'intersect',
      v.intersect([
        v.object({ 'X-Api-Key': v.string() }),
        v.looseObject({ Accept: v.optional(v.string()) }),
      ]),
    ],
    [
      'pipe',
      v.pipe(
        v.object({ 'X-Api-Key': v.string() }),
        v.check((headers) => headers['X-Api-Key'].length > 0)
      ),
    ],
    ['objectAsync', v.objectAsync({ 'X-Api-Key': v.string() })],
  ])('Should match header names case-insensitively in a %s schema', async (_, schema) => {
    const app = new Hono()
    app.get('/', vValidator('header', schema), (c) => c.json(c.req.valid('header')))

    const res = await app.request('/', { headers: { 'X-Api-Key': 'secret-key' } })
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ 'X-Api-Key': 'secret-key' })
  })

  it('Should still return 400 when a header is missing', async () => {
    const app = new Hono()
    const schema = v.object({ 'X-Api-Key': v.string() })
    app.get('/', vValidator('header', schema), (c) => c.text('ok'))

    const res = await app.request('/')
    expect(res.status).toBe(400)
  })

  it("doesn't return cookies when the schema spells Cookie with a capital letter", async () => {
    const app = new Hono()
    const schema = v.looseObject({ Cookie: v.string(), 'X-Api-Key': v.string() })
    app.get('/', vValidator('header', schema), (c) => c.text('ok'))

    const res = await app.request('/', { headers: { Cookie: 'SECRET=123' } })
    expect(res.status).toBe(400)
    expect(await res.text()).not.toContain('SECRET=123')
  })

  it('Should not rename headers for other targets', async () => {
    const app = new Hono()
    const schema = v.object({ 'X-Api-Key': v.string() })
    app.post('/', vValidator('json', schema), (c) => c.json(c.req.valid('json')))

    const res = await app.request('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 'x-api-key': 'secret-key' }),
    })
    expect(res.status).toBe(400)
  })
})

describe('With Hook', () => {
  const app = new Hono()

  const schema = v.object({
    id: v.number(),
    title: v.string(),
  })

  app.post(
    '/post',
    vValidator('json', schema, (result, c) => {
      if (!result.success) {
        return c.text('Invalid!', 400)
      }
      const data = result.output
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
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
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
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)
  })
})

describe('Async', () => {
  const app = new Hono()

  const schemaAsync = v.objectAsync({
    name: v.string(),
    age: v.number(),
  })

  const querySchemaAsync = v.optionalAsync(
    v.objectAsync({
      search: v.optionalAsync(v.string()),
      page: v.optionalAsync(v.number()),
    })
  )

  const route = app.post(
    '/author',
    vValidator('json', schemaAsync),
    vValidator('query', querySchemaAsync),
    (c) => {
      const data = c.req.valid('json')
      const query = c.req.valid('query')

      return c.json(
        {
          success: true,
          message: `${data.name} is ${data.age}, search is ${query?.search}`,
        },
        200
      )
    }
  )

  type Actual = ExtractSchema<typeof route>
  type Expected = {
    '/author': {
      $post:
        | {
            input: {
              json: {
                name: string
                age: number
              }
            } & {
              query?:
                | {
                    search?: string | string[] | undefined
                    page?: string | string[] | undefined
                  }
                | undefined
            }
            output: {
              success: true
              message: string
            }
            outputFormat: 'json'
            status: 200
          }
        | {
            input: {
              json: {
                name: string
                age: number
              }
            } & {
              query?:
                | {
                    search?: string | string[] | undefined
                    page?: string | string[] | undefined
                  }
                | undefined
            }
            output:
              | {
                  readonly typed: true
                  readonly success: false
                  readonly output: {
                    name: string
                    age: number
                  }
                  readonly issues: [
                    InferIssue<typeof schemaAsync>,
                    ...InferIssue<typeof schemaAsync>[],
                  ]
                }
              | {
                  readonly typed: false
                  readonly success: false
                  readonly output: unknown
                  readonly issues: [
                    InferIssue<typeof schemaAsync>,
                    ...InferIssue<typeof schemaAsync>[],
                  ]
                }
            outputFormat: 'json'
            status: 400
          }
        | {
            input: {
              json: {
                name: string
                age: number
              }
            } & {
              query?:
                | {
                    search?: string | string[] | undefined
                    page?: string | string[] | undefined
                  }
                | undefined
            }
            output:
              | {
                  readonly typed: true
                  readonly success: false
                  readonly output:
                    | {
                        search?: string | undefined
                        page?: number | undefined
                      }
                    | undefined
                  readonly issues: [
                    InferIssue<typeof querySchemaAsync>,
                    ...InferIssue<typeof querySchemaAsync>[],
                  ]
                }
              | {
                  readonly typed: false
                  readonly success: false
                  readonly output: unknown
                  readonly issues: [
                    InferIssue<typeof querySchemaAsync>,
                    ...InferIssue<typeof querySchemaAsync>[],
                  ]
                }
            outputFormat: 'json'
            status: 400
          }
    }
  }

  // eslint-disable-next-line @typescript-eslint/ban-ts-comment
  // @ts-ignore this is a very complex type test
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  type verify = Expect<Equal<Expected, Actual>>

  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/author?search=hello', {
      body: JSON.stringify({
        name: 'Superman',
        age: 20,
      }),
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      success: true,
      message: 'Superman is 20, search is hello',
    })
  })

  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/author', {
      body: JSON.stringify({
        name: 'Superman',
        age: '20',
      }),
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)
    const data = (await res.json()) as { success: boolean }
    expect(data['success']).toBe(false)
  })
})

describe('With Hook Async', () => {
  const app = new Hono()

  const schemaAsync = v.objectAsync({
    id: v.number(),
    title: v.string(),
  })

  app.post(
    '/post',
    vValidator('json', schemaAsync, (result, c) => {
      if (!result.success) {
        return c.text('Invalid!', 400)
      }
      const data = result.output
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
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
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
      headers: {
        'Content-Type': 'application/json',
      },
      method: 'POST',
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)
  })
})

describe('Test types', () => {
  it('Should return correct types when validating a query', () => {
    const app = new Hono()

    const routes = app.post(
      '/',
      vValidator(
        'query',
        v.object({
          foo: v.string(),
        })
      ),
      (c) => {
        return c.json(c.req.valid('query'))
      }
    )

    type T = ExtractSchema<typeof routes>

    type Actual = T['/']['$post']['input']['query']
    type Expected = { foo: string }
    type verify = Expect<Equal<Expected, Actual>>
  })
})
