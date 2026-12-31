import type { StandardSchemaV1 } from '@standard-schema/spec'
import { Hono } from 'hono'
import type { ExtractSchema } from 'hono/types'
import type { SuccessStatusCode } from 'hono/utils/http-status'
import type { Equal, Expect, UnionToIntersection } from 'hono/utils/types'
import { vi } from 'vitest'
import { z } from 'zod'

import * as arktypeSchemas from '../__schemas__/arktype'
import * as valibotSchemas from '../__schemas__/valibot'
import * as zodSchemas from '../__schemas__/zod'
import { sValidator, flattenErrors } from '.'

type MergeDiscriminatedUnion<U> =
  UnionToIntersection<U> extends infer O ? { [K in keyof O]: O[K] } : never

const libs = ['valibot', 'zod', 'arktype'] as const
const schemasByLibrary = {
  valibot: valibotSchemas,
  zod: zodSchemas,
  arktype: arktypeSchemas,
}

describe('Standard Schema Validation', () => {
  libs.forEach((lib) => {
    const schemas = schemasByLibrary[lib]
    describe(`Using ${lib} schemas for validation`, () => {
      describe('Basic', () => {
        const app = new Hono()
        const route = app.post(
          '/author',
          sValidator('json', schemas.personJSONSchema),
          sValidator('query', schemas.queryNameSchema),
          (c) => {
            const data = c.req.valid('json')
            const query = c.req.valid('query')

            return c.json(
              {
                success: true,
                message: `${data.name} is ${data.age}`,
                queryName: query?.name,
              },
              200
            )
          }
        )

        type Actual = ExtractSchema<typeof route>
        type verifyOutput = Expect<
          Equal<
            {
              success: true
              message: string
              queryName: string | undefined
            },
            MergeDiscriminatedUnion<
              (Actual['/author']['$post'] & { status: SuccessStatusCode })['output']
            >
          >
        >
        type verifyErrorOutput = Expect<
          Equal<
            {
              readonly success: false
              readonly error: readonly StandardSchemaV1.Issue[]
              readonly data: any
            },
            MergeDiscriminatedUnion<(Actual['/author']['$post'] & { status: 400 })['output']>
          >
        >
        type verifyJSONInput = Expect<
          Equal<
            {
              name: string
              age: number
            },
            MergeDiscriminatedUnion<Actual['/author']['$post']['input']['json']>
          >
        >
        type verifyQueryInput = Expect<
          Equal<
            | {
                name?: string | undefined
              }
            | {
                name?: string | undefined
              }
            | {
                name?: string | undefined
              }
            | undefined,
            Actual['/author']['$post']['input']['query']
          >
        >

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
          const data = (await res.json()) as { success: boolean }
          expect(data['success']).toBe(false)
        })
      })

      describe('coerce', () => {
        const app = new Hono()
        const schema = schemas.queryPaginationSchema

        const route = app.get('/page', sValidator('query', schema), (c) => {
          const { page } = c.req.valid('query')
          return c.json({ page }, 200)
        })

        type Actual = ExtractSchema<typeof route>
        type Expected = {
          '/page': {
            $get: {
              input: {
                query:
                  | {
                      page: string | string[]
                    }
                  | {
                      page: string | string[]
                    }
                  | {
                      page: string | string[]
                    }
              }
              output: {
                page: number
              }
            }
          }
        }

        type verifyInput = Expect<
          Equal<
            { page: string | string[] },
            MergeDiscriminatedUnion<Actual['/page']['$get']['input']['query']>
          >
        >
        type verifyOutput = Expect<
          Equal<
            {
              page: number
            },
            MergeDiscriminatedUnion<
              (Actual['/page']['$get'] & { status: SuccessStatusCode })['output']
            >
          >
        >
        type verifyErrorOutput = Expect<
          Equal<
            {
              readonly success: false
              readonly error: readonly StandardSchemaV1.Issue[]
              readonly data: Record<string, string | string[]>
            },
            MergeDiscriminatedUnion<(Actual['/page']['$get'] & { status: 400 })['output']>
          >
        >

        it('Should return 200 response', async () => {
          const res = await app.request('/page?page=123')
          expect(res).not.toBeNull()
          expect(res.status).toBe(200)
          expect(await res.json()).toEqual({
            page: 123,
          })
        })

        it('Should pass coerced output to hook on success', async () => {
          const hookApp = new Hono()
          hookApp.get(
            '/page',
            sValidator('query', schema, (result, c) => {
              if (result.success) {
                type verify = Expect<Equal<number, typeof result.data.page>>
                return c.json(result.data, 200)
              }
            }),
            (c) => {
              const { page } = c.req.valid('query')
              return c.json({ page }, 200)
            }
          )

          const res = await hookApp.request('/page?page=123')
          expect(res.status).toBe(200)
          expect(await res.json()).toEqual({ page: 123 })
        })
      })

      describe('With Hook', () => {
        const app = new Hono()

        const schema = schemas.postJSONSchema

        app.post(
          '/post',
          sValidator('json', schema, (result, c) => {
            if (!result.success) {
              type verify = Expect<Equal<readonly StandardSchemaV1.Issue[], typeof result.error>>
              return c.text(`${result.data.id} is invalid!`, 400)
            }
          }),
          (c) => {
            const data = c.req.valid('json')
            return c.text(`${data.id} is valid!`)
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
        const app = new Hono()

        const schema = schemas.postJSONSchema

        app.post(
          '/post',
          sValidator('json', schema, async (result, c) => {
            if (!result.success) {
              return c.text(`${result.data.id} is invalid!`, 400)
            }
          }),
          (c) => {
            const data = c.req.valid('json')
            return c.text(`${data.id} is valid!`)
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

      describe('With target', () => {
        it('should call hook for correctly validated target', async () => {
          const app = new Hono()

          const schema = schemas.idJSONSchema

          const jsonHook = vi.fn()
          const paramHook = vi.fn()
          const queryHook = vi.fn()
          app.post(
            '/:id/post',
            sValidator('json', schema, jsonHook),
            sValidator('param', schema, paramHook),
            sValidator('query', schema, queryHook),
            (c) => {
              return c.text('ok')
            }
          )

          const req = new Request('http://localhost/1/post?id=2', {
            body: JSON.stringify({
              id: '3',
            }),
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
          })

          const res = await app.request(req)
          expect(res).not.toBeNull()
          expect(res.status).toBe(200)
          expect(await res.text()).toBe('ok')
          expect(paramHook).toHaveBeenCalledWith(
            { data: { id: '1' }, success: true, target: 'param' },
            expect.anything()
          )
          expect(queryHook).toHaveBeenCalledWith(
            { data: { id: '2' }, success: true, target: 'query' },
            expect.anything()
          )
          expect(jsonHook).toHaveBeenCalledWith(
            { data: { id: '3' }, success: true, target: 'json' },
            expect.anything()
          )
        })
      })

      describe('Only Types', () => {
        it('Should return correct enum types for query', () => {
          const app = new Hono()

          const schema = schemas.querySortSchema

          const route = app.get('/', sValidator('query', schema), (c) => {
            const data = c.req.valid('query')
            return c.json(data, 200)
          })

          type Actual = ExtractSchema<typeof route>
          type verifyInput = Expect<
            Equal<
              { order: 'asc' | 'desc' },
              MergeDiscriminatedUnion<Actual['/']['$get']['input']['query']>
            >
          >
          type verifyOutput = Expect<
            Equal<
              { order: 'asc' | 'desc' },
              MergeDiscriminatedUnion<
                (Actual['/']['$get'] & { status: SuccessStatusCode })['output']
              >
            >
          >
          type verifyErrorOutput = Expect<
            Equal<
              {
                readonly success: false
                readonly error: readonly StandardSchemaV1.Issue[]
                readonly data: Record<string, string | string[]>
              },
              MergeDiscriminatedUnion<(Actual['/']['$get'] & { status: 400 })['output']>
            >
          >
        })

        it('Should return hook result types with Env', () => {
          const app = new Hono<{
            Bindings: {
              DATABASE_URL: string
            }
            Variables: {
              userId: string
            }
          }>()

          const schema = schemas.postJSONSchema
          const route = app.post(
            '/post',
            sValidator('json', schema, (result, c) => {
              if (!result.success) {
                return c.text(`Invalid Post ID: ${result.data.id}` as const, 400)
              }
            }),
            (c) => {
              const data = c.req.valid('json')
              return c.json(data, 200)
            }
          )

          type Actual = ExtractSchema<typeof route>
          type verifyInput = Expect<
            Equal<
              { id: number; title: string },
              MergeDiscriminatedUnion<Actual['/post']['$post']['input']['json']>
            >
          >
          type verifyOutput = Expect<
            Equal<
              {
                id: number
                title: string
              },
              MergeDiscriminatedUnion<
                (Actual['/post']['$post'] & { status: SuccessStatusCode })['output']
              >
            >
          >
          type verifyErrorOutput = Expect<
            Equal<
              `Invalid Post ID: ${number}`,
              MergeDiscriminatedUnion<(Actual['/post']['$post'] & { status: 400 })['output']>
            >
          >
        })
      })

      describe('Sensitive Data Removal', () => {
        it("doesn't return cookies after headers validation", async () => {
          const app = new Hono()

          const schema = schemas.headerSchema

          app.get('/headers', sValidator('header', schema), (c) =>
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
          const data = JSON.parse(body) as { success: false; error: unknown[]; data: unknown }
          expect(data.success).toBe(false)
          expect(data.error).toBeDefined()
          expect(data.data).not.toHaveProperty('cookie')

          if (lib === 'arktype') {
            expect(
              (data.error as { data: Record<string, unknown> }[]).some(
                (error) => error.data && error.data.cookie
              )
            ).toBe(false)
          }

          if (lib === 'valibot') {
            expect(
              (data.error as { path: { input: Record<string, unknown> }[] }[]).some((error) =>
                error.path.some((path) => path.input.cookie)
              )
            ).toBe(false)
          }
        })

        it("doesn't return cookies in nested issues after headers validation", async () => {
          const app = new Hono()

          app.get('/headers', sValidator('header', schemas.headerUnionSchema), (c) => c.text('ok'))

          const res = await app.request('/headers', { headers: { Cookie: 'SECRET=123' } })
          expect(res.status).toBe(400)
          expect(await res.text()).not.toContain('SECRET=123')
        })
      })
    })
  })

  it('Should pass transformed output to hook on success', async () => {
    const app = new Hono()
    const schema = z.object({
      name: z.string().trim(),
      role: z.string().default('member'),
    })

    app.post(
      '/author',
      sValidator('json', schema, (result, c) => {
        if (result.success) {
          type verifyOutput = Expect<Equal<{ name: string; role: string }, typeof result.data>>
          return c.json(result.data)
        }
        type verifyInputRole = Expect<Equal<string | undefined, typeof result.data.role>>
      }),
      (c) => c.json(c.req.valid('json'))
    )

    const res = await app.request('/author', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '  Alice  ', extra: 'ignored' }),
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ name: 'Alice', role: 'member' })
  })
})

describe('sortErrors', () => {
  const testData = {
    username: 'Super John Doe',
    password: '123',
    role: 'admin',
  }

  it('handles field names that match Object.prototype properties', () => {
    const result = flattenErrors([
      { path: ['constructor'], message: 'constructor error' },
      { path: ['constructor'], message: 'another constructor error' },
      { path: ['toString'], message: 'toString error' },
      { path: ['__proto__'], message: '__proto__ error' },
      { path: ['name'], message: 'name error' },
    ] satisfies StandardSchemaV1.Issue[])

    const keys = Object.keys(result.fieldErrors)
    expect(keys).toHaveLength(4)
    expect(keys).toEqual(expect.arrayContaining(['constructor', 'toString', '__proto__', 'name']))
    expect(result.fieldErrors['constructor']).toEqual([
      'constructor error',
      'another constructor error',
    ])
    expect(result.fieldErrors['toString']).toEqual(['toString error'])
    expect(result.fieldErrors['__proto__']).toEqual(['__proto__ error'])
    expect(result.fieldErrors['name']).toEqual(['name error'])
    expect(Object.getPrototypeOf(result.fieldErrors)).toBe(Object.prototype)
  })

  it('handles a Zod constructor field through sValidator', async () => {
    const app = new Hono()
    const schema = z.object({ constructor: z.string() })

    app.post(
      '/constructor',
      sValidator('json', schema, (result, c) => {
        if (!result.success) {
          return c.json(flattenErrors(result.error), 400)
        }
      }),
      (c) => c.json(c.req.valid('json'))
    )

    const res = await app.request('/constructor', {
      body: JSON.stringify({ constructor: null }),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    })

    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({
      formErrors: [],
      fieldErrors: {
        constructor: [expect.any(String)],
      },
    })
  })

  it('sorts Zod validation errors by path', async () => {
    // Arrange
    const { issues = [] } = await zodSchemas.userSchema['~standard'].validate(testData)

    // Act
    const sortedErrors = flattenErrors(issues)

    // Assert
    expect(sortedErrors).toStrictEqual({
      formErrors: ['Unrecognized key: "role"'],
      fieldErrors: {
        username: [
          'Username cannot be longer than 10 characters',
          'Username must contain only alphanumeric characters',
        ],
        password: ['Password must be at least 4 characters long'],
      },
    })
  })

  it('sorts Valibot validation errors by path', async () => {
    // Arrange
    const { issues = [] } = await valibotSchemas.userSchema['~standard'].validate(testData)

    // Act
    const sortedErrors = flattenErrors(issues)

    // Assert
    expect(sortedErrors).toStrictEqual({
      formErrors: [],
      fieldErrors: {
        username: [
          'Username cannot be longer than 10 characters',
          'Username must contain only alphanumeric characters',
        ],
        password: ['Password must be at least 4 characters long'],
        role: ['Invalid key: Expected never but received "role"'],
      },
    })
  })

  it('sorts ArkType validation errors by path', async () => {
    // Arrange
    const { issues = [] } = await arktypeSchemas.userSchema['~standard'].validate(testData)

    // Act
    const sortedErrors = flattenErrors(issues)

    // Assert
    expect(sortedErrors).toStrictEqual({
      formErrors: [],
      fieldErrors: {
        username: [
          expect.stringMatching(/username.*must be.*only letters and digits.*at most length 10/s),
        ],
        password: ['password must be at least length 4 (was 3)'],
        role: ['role must be removed'],
      },
    })
  })
})
