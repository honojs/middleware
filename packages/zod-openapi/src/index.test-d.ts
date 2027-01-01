import type { Hono } from 'hono'
import { hc } from 'hono/client'
import type { InferRequestType, InferResponseType } from 'hono/client'
import { createMiddleware } from 'hono/factory'
import type { ExtractSchema } from 'hono/types'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { Equal, Expect } from 'hono/utils/types'
import { OpenAPIHono, createRoute, defineOpenAPIRoute, z, $ } from './index'
import type {
  HonoToOpenAPIHono,
  MiddlewareToHandlerType,
  OfHandlerType,
  RouteHandler,
  RouteHook,
} from './index'

describe('Types', () => {
  const RequestSchema = z.object({
    id: z.number().openapi({}),
    title: z.string().openapi({}),
  })

  const PostSchema = z
    .object({
      id: z.number().openapi({}),
      message: z.string().openapi({}),
    })
    .openapi('Post')

  const QuerySchema = z.object({ order: z.enum(['asc', 'desc']) })

  const route = createRoute({
    method: 'post',
    path: '/posts',
    request: {
      query: QuerySchema,
      body: {
        content: {
          'application/json': {
            schema: RequestSchema,
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          'application/json': {
            schema: PostSchema,
          },
        },
        description: 'Post a post',
      },
    },
  })

  const app = new OpenAPIHono()

  const appRoutes = app.openapi(route, (c) => {
    const data = c.req.valid('json')
    assertType<number>(data.id)
    const order = c.req.valid('query')
    assertType<{ order: 'asc' | 'desc' }>(order)
    return c.json({
      id: data.id,
      message: 'Success',
      order,
    })
  })

  it('Should return correct types', () => {
    type Expected = {
      '/posts': {
        $post: {
          input: {
            query: {
              order: 'asc' | 'desc'
            }
          } & {
            json: {
              title: string
              id: number
            }
          }
          output: {
            id: number
            message: string
          }
          outputFormat: 'json'
          status: 200
        }
      }
    }

    type Actual = ExtractSchema<typeof appRoutes>
    type verify = Expect<Equal<Expected, Actual>>
  })
})

describe('Input types', () => {
  const ParamsSchema = z.object({
    id: z
      .string()
      .transform(Number)
      .openapi({
        param: {
          name: 'id',
          in: 'path',
        },
        example: '123',
      }),
  })

  const QuerySchema = z.object({
    age: z
      .string()
      .transform(Number)
      .openapi({
        param: {
          name: 'age',
          in: 'query',
        },
        example: '42',
      }),
  })

  const BodySchema = z
    .object({
      sex: z.enum(['male', 'female']).openapi({}),
    })
    .openapi('User')

  const UserSchema = z
    .object({
      id: z.number().openapi({
        example: 123,
      }),
      name: z.string().openapi({
        example: 'John Doe',
      }),
      age: z.number().openapi({
        example: 42,
      }),
      sex: z.enum(['male', 'female']).openapi({
        example: 'male',
      }),
    })
    .openapi('User')

  const route = createRoute({
    method: 'patch',
    path: '/users/{id}',
    request: {
      params: ParamsSchema,
      query: QuerySchema,
      body: {
        content: {
          'application/json': {
            schema: BodySchema,
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          'application/json': {
            schema: UserSchema,
          },
        },
        description: 'Update a user',
      },
    },
  })

  it('Should return correct types', () => {
    const app = new OpenAPIHono()

    app.openapi(route, (c) => {
      const { id } = c.req.valid('param')
      assertType<number>(id)

      const { age } = c.req.valid('query')
      assertType<number>(age)

      const { sex } = c.req.valid('json')
      assertType<'male' | 'female'>(sex)

      return c.json({
        id,
        age,
        sex,
        name: 'Ultra-man',
      })
    })
  })
})

describe('Media types that only start with json', () => {
  it('Should not infer JSON for application/jsonl', () => {
    const route = createRoute({
      method: 'post',
      path: '/lines',
      request: {
        body: { content: { 'application/jsonl': { schema: z.string() } }, required: true },
      },
      responses: {
        200: {
          content: { 'application/jsonl': { schema: z.string() } },
          description: 'The same lines',
        },
      },
    })

    const routes = new OpenAPIHono().openapi(route, async (c) => c.body(await c.req.text()))

    type Endpoint = ExtractSchema<typeof routes>['/lines']['$post']
    expectTypeOf<Endpoint['input']>().not.toHaveProperty('json')
  })

  it('Should accept any response for application/x-ndjson', () => {
    const route = createRoute({
      method: 'get',
      path: '/lines',
      responses: {
        200: {
          content: { 'application/x-ndjson': { schema: z.string() } },
          description: 'Lines',
        },
      },
    })

    expectTypeOf<Response>().toExtend<Awaited<ReturnType<RouteHandler<typeof route>>>>()
  })

  it('Should infer JSON for application/json with parameters', () => {
    const route = createRoute({
      method: 'post',
      path: '/json',
      request: {
        body: {
          content: { 'application/json; charset=utf-8': { schema: z.object({ id: z.number() }) } },
          required: true,
        },
      },
      responses: { 200: { description: 'ok' } },
    })

    const routes = new OpenAPIHono().openapi(route, (c) => c.text(`${c.req.valid('json').id}`))

    type Endpoint = ExtractSchema<typeof routes>['/json']['$post']
    expectTypeOf<Endpoint['input']>().toEqualTypeOf<{ json: { id: number } }>()
  })
})

describe('Form, header and cookie input types', () => {
  it('Should infer form body input', () => {
    const route = createRoute({
      method: 'post',
      path: '/form',
      request: {
        body: {
          content: {
            'application/x-www-form-urlencoded': {
              schema: z.object({
                name: z.string(),
                tag: z.string(),
              }),
            },
          },
        },
      },
      responses: {
        200: {
          description: 'ok',
        },
      },
    })

    const app = new OpenAPIHono()
    const routes = app.openapi(route, (c) => {
      const form = c.req.valid('form')
      assertType<{ name: string; tag: string }>(form)
      return c.body(null, 200)
    })

    type Input = ExtractSchema<typeof routes>['/form']['$post']['input']
    type verify = Expect<Equal<Input, { form: { name: string; tag: string } }>>
  })

  it('Should infer header and cookie input', () => {
    const route = createRoute({
      method: 'get',
      path: '/secure',
      request: {
        headers: z.object({
          authorization: z.string(),
        }),
        cookies: z.object({
          session: z.string(),
        }),
      },
      responses: {
        200: {
          description: 'ok',
        },
      },
    })

    const app = new OpenAPIHono()
    const routes = app.openapi(route, (c) => {
      const header = c.req.valid('header')
      assertType<{ authorization: string }>(header)

      const cookie = c.req.valid('cookie')
      assertType<{ session: string }>(cookie)

      return c.body(null, 200)
    })

    type Input = ExtractSchema<typeof routes>['/secure']['$get']['input']
    type verify = Expect<
      Equal<Input, { header: { authorization: string } } & { cookie: { session: string } }>
    >
  })
})

describe('Response schema includes a Date type', () => {
  it('Should not throw a type error', () => {
    new OpenAPIHono().openapi(
      createRoute({
        method: 'get',
        path: '/example',
        responses: {
          200: {
            content: {
              'application/json': {
                schema: z.object({
                  updatedAt: z.date(),
                }),
              },
            },
            description: '',
          },
        },
      }),
      async (ctx) => {
        // Don't throw an error:
        return ctx.json({ updatedAt: new Date() }, 200)
      }
    )
  })
})

describe('coerce', () => {
  it('Should not throw type errors', () => {
    const routes = new OpenAPIHono().openapi(
      createRoute({
        method: 'get',
        path: '/api/users/{id}',
        request: {
          params: z.object({
            id: z.coerce.number().openapi({ description: 'userId', example: 1 }),
          }),
        },
        responses: {
          200: {
            description: 'Get a user',
          },
        },
      }),
      (c) => {
        const { id } = c.req.valid('param')
        assertType<number>(id)
        return c.json({ id })
      }
    )

    type Actual = ExtractSchema<typeof routes>['/api/users/:id']['$get']['input']
    type Expected = {
      param: {
        id: string
      }
    }
    type verify = Expect<Equal<Expected, Actual>>
  })
})

describe('Non-string schemas for string-only targets', () => {
  const route = createRoute({
    method: 'get',
    path: '/users/{id}',
    request: {
      params: z.object({ id: z.number().int() }),
      query: z.object({
        page: z.coerce.number(),
        order: z.enum(['asc', 'desc']),
        tag: z.string().optional(),
      }),
      headers: z.object({ 'x-version': z.coerce.number() }),
      cookies: z.object({ session: z.coerce.number() }),
    },
    responses: {
      200: {
        content: { 'application/json': { schema: z.object({ id: z.number() }) } },
        description: 'Get a user',
      },
    },
  })

  const app = new OpenAPIHono().openapi(route, (c) => {
    // Validated output keeps the schema output types
    expectTypeOf(c.req.valid('param')).toEqualTypeOf<{ id: number }>()
    expectTypeOf(c.req.valid('query')).toEqualTypeOf<{
      page: number
      order: 'asc' | 'desc'
      tag?: string | undefined
    }>()
    expectTypeOf(c.req.valid('header')).toEqualTypeOf<{ 'x-version': number }>()
    expectTypeOf(c.req.valid('cookie')).toEqualTypeOf<{ session: number }>()
    return c.json({ id: c.req.valid('param').id }, 200)
  })

  it('Should map the input to the types the client actually sends', () => {
    type Input = ExtractSchema<typeof app>['/users/:id']['$get']['input']
    expectTypeOf<Input['param']>().toEqualTypeOf<{ id: string }>()
    expectTypeOf<Input['query']>().toEqualTypeOf<{
      page: string | string[]
      order: 'asc' | 'desc'
      tag?: string | undefined
    }>()
    expectTypeOf<Input['header']>().toEqualTypeOf<{ 'x-version': string }>()
    expectTypeOf<Input['cookie']>().toEqualTypeOf<{ session: string }>()
  })

  it('Should type the RPC client request and response', () => {
    const client = hc<typeof app>('http://localhost')
    const $get = client.users[':id'].$get

    expectTypeOf<InferRequestType<typeof $get>['param']>().toEqualTypeOf<{ id: string }>()
    expectTypeOf<InferResponseType<typeof $get>>().toEqualTypeOf<{ id: number }>()

    const query = { page: '1', order: 'asc' } as const
    const header = { 'x-version': '1' }
    const cookie = { session: '1' }
    expectTypeOf($get).toBeCallableWith({ param: { id: '1' }, query, header, cookie })
    // @ts-expect-error path params are sent as strings
    void $get({ param: { id: 1 }, query, header, cookie })
  })

  it('Should keep string schemas unchanged', () => {
    const app = new OpenAPIHono().openapi(
      createRoute({
        method: 'get',
        path: '/posts/{slug}',
        request: { params: z.object({ slug: z.string() }) },
        responses: { 200: { description: 'Get a post' } },
      }),
      (c) => c.body(null, 200)
    )
    type Input = ExtractSchema<typeof app>['/posts/:slug']['$get']['input']
    expectTypeOf<Input>().toEqualTypeOf<{ param: { slug: string } }>()
  })
})

describe('Middleware', () => {
  it('Should merge Env', async () => {
    const middlewareA = createMiddleware<{
      Variables: { foo: string }
    }>(async (c, next) => {
      c.set('foo', 'abc')
      next()
    })

    const middlewareB = createMiddleware<{
      Variables: { bar: number }
    }>(async (c, next) => {
      c.set('bar', 321)
      next()
    })

    type Example = MiddlewareToHandlerType<[typeof middlewareA, typeof middlewareB]>

    type verify = Expect<
      Equal<
        OfHandlerType<Example>['env'],
        {
          Variables: { foo: string; bar: number }
        }
      >
    >
  })

  it('Should infer Env from router middleware', async () => {
    const app = new OpenAPIHono<{ Variables: { too: symbol } }>()
    app.openapi(
      createRoute({
        method: 'get',
        path: '/books',
        middleware: [
          createMiddleware<{
            Variables: { foo: string }
          }>((c, next) => {
            c.set('foo', 'abc')
            return next()
          }),
          createMiddleware<{
            Variables: { bar: number }
          }>((c, next) => {
            c.set('bar', 321)
            return next()
          }),
        ] as const,
        responses: {
          200: {
            description: 'response',
          },
        },
      }),
      (c) => {
        c.var.foo
        c.var.bar
        c.var.too

        type verifyFoo = Expect<Equal<typeof c.var.foo, string>>
        type verifyBar = Expect<Equal<typeof c.var.bar, number>>
        type verifyToo = Expect<Equal<typeof c.var.too, symbol>>

        return c.json({})
      }
    )
  })

  it('Should infer Env from router middleware in defineOpenAPIRoute', () => {
    defineOpenAPIRoute({
      route: createRoute({
        method: 'get',
        path: '/books',
        middleware: [
          createMiddleware<{
            Variables: { foo: string }
          }>((c, next) => {
            c.set('foo', 'abc')
            return next()
          }),
          createMiddleware<{
            Variables: { bar: number }
          }>((c, next) => {
            c.set('bar', 321)
            return next()
          }),
        ] as const,
        responses: {
          200: {
            description: 'response',
          },
        },
      }),
      handler: (c) => {
        c.var.foo
        c.var.bar

        type verifyFoo = Expect<Equal<typeof c.var.foo, string>>
        type verifyBar = Expect<Equal<typeof c.var.bar, number>>

        return c.json({})
      },
    })
  })

  it('Should infer Env root when no middleware provided', async () => {
    const app = new OpenAPIHono<{ Variables: { too: symbol } }>()
    app.openapi(
      createRoute({
        method: 'get',
        path: '/books',
        middleware: undefined,
        responses: {
          200: {
            description: 'response',
          },
        },
      }),
      (c) => {
        c.var.too

        type verify = Expect<Equal<typeof c.var.too, symbol>>

        return c.json({})
      }
    )
  })

  it('Should infer Env correctly when the middleware is empty', async () => {
    const app = new OpenAPIHono<{ Variables: { foo: string } }>()
    app.openapi(
      createRoute({
        method: 'get',
        path: '/books',
        middleware: [] as const, // empty
        responses: {
          200: {
            description: 'response',
          },
        },
      }),
      (c) => {
        const foo = c.get('foo')
        type verify = Expect<Equal<typeof foo, string>>
        return c.json({})
      }
    )
  })
})

describe('HonoToOpenAPIHono', () => {
  it('Should convert Hono type to OpenAPIHono type', () => {
    type MyHono = Hono<{ Variables: { foo: string } }>
    type MyOpenAPIHono = HonoToOpenAPIHono<MyHono>
    type MyEnv = MyOpenAPIHono extends OpenAPIHono<infer E, infer _S, infer _B> ? E : never
    type verify = Expect<Equal<MyEnv, { Variables: { foo: string } }>>
  })

  it('Should convert return type of get method', () => {
    const app = new OpenAPIHono()
    const result = app.get('/hello', (c) => c.json({ message: 'Hello' }))

    type Expected = {
      '/hello': {
        $get: {
          input: {}
          output: { message: string }
          outputFormat: 'json'
          status: ContentfulStatusCode
        }
      }
    }

    type Actual = ExtractSchema<typeof result>
    type verify = Expect<Equal<Actual, Expected>>
  })
})

describe('$', () => {
  it('Should convert Hono instance to OpenAPIHono type', () => {
    const app = $(
      new OpenAPIHono().use(async (_c, next) => {
        await next()
      })
    )
    // Verify app has OpenAPIHono methods (openapi, doc, etc.)
    expectTypeOf(app.openapi).toBeFunction()
    expectTypeOf(app.doc).toBeFunction()
    expectTypeOf(app.getOpenAPIDocument).toBeFunction()
  })
})

describe('Hook return types', () => {
  const BookSchema = z.object({ title: z.string() })
  const ErrorSchema = z.object({ ok: z.boolean() })

  const route = createRoute({
    method: 'post',
    path: '/books',
    request: {
      body: { content: { 'application/json': { schema: BookSchema } } },
    },
    responses: {
      200: { content: { 'application/json': { schema: BookSchema } }, description: 'A book' },
      400: { content: { 'application/json': { schema: ErrorSchema } }, description: 'Error' },
    },
  })

  const handler: RouteHandler<typeof route> = (c) => c.json(c.req.valid('json'), 200)
  const audit = (_result: unknown) => Promise.resolve()

  it('Should accept a sync hook that returns a response only on failure', () => {
    new OpenAPIHono().openapi(route, handler, (result, c) => {
      if (!result.success) {
        return c.json({ ok: false }, 400)
      }
    })
  })

  it('Should accept an async hook that returns a response only on failure', () => {
    new OpenAPIHono().openapi(route, handler, async (result, c) => {
      await audit(result)
      if (!result.success) {
        return c.json({ ok: false }, 400)
      }
    })
  })

  it('Should accept a hook that never returns', () => {
    new OpenAPIHono().openapi(route, handler, (result) => {
      void audit(result)
    })
    new OpenAPIHono().openapi(route, handler, async (result) => {
      await audit(result)
    })
  })

  it('Should accept an async hook in defineOpenAPIRoute', () => {
    defineOpenAPIRoute({
      route,
      handler,
      hook: async (result, c) => {
        await audit(result)
        if (!result.success) {
          return c.json({ ok: false }, 400)
        }
      },
    })
  })

  it('Should accept an async RouteHook that returns a response only on failure', () => {
    const _hook: RouteHook<typeof route> = async (result, c) => {
      await audit(result)
      if (!result.success) {
        return c.json({ ok: false }, 400)
      }
    }
  })

  it('Should reject a hook that returns a response not defined in the route', () => {
    new OpenAPIHono().openapi(
      route,
      handler,
      // @ts-expect-error 422 is not a response of the route
      async (result, c) => {
        await audit(result)
        if (!result.success) {
          return c.json({ message: 'invalid' }, 422)
        }
      }
    )
  })

  it('Should accept an async hook that returns a Response for a route without content', () => {
    const noContentRoute = createRoute({
      method: 'post',
      path: '/books',
      request: {
        body: { content: { 'application/json': { schema: BookSchema } } },
      },
      responses: {
        204: { description: 'Created' },
      },
    })
    new OpenAPIHono().openapi(
      noContentRoute,
      (c) => c.body(null, 204),
      async (result) => {
        await audit(result)
        if (!result.success) {
          return new Response('Bad Request', { status: 400 })
        }
      }
    )
  })
})

describe('Numeric enum response status keys', () => {
  enum StatusCodes {
    OK = 200,
    BAD_REQUEST = 400,
    INTERNAL_SERVER_ERROR = 500,
  }

  const HealthSchema = z.object({ server: z.string(), db: z.string() })
  const ErrorSchema = z.object({ error: z.string() })

  it('Should infer route schema when responses use numeric enum members as keys', () => {
    const route = createRoute({
      method: 'get',
      path: '/health',
      responses: {
        [StatusCodes.OK]: {
          description: 'Success',
          content: { 'application/json': { schema: HealthSchema } },
        },
        [StatusCodes.INTERNAL_SERVER_ERROR]: {
          description: 'Server failure',
        },
      },
    })

    const app = new OpenAPIHono().openapi(route, (c) =>
      c.json({ server: 'healthy', db: 'healthy' }, StatusCodes.OK)
    )

    type Actual = ExtractSchema<typeof app>
    type Expected = {
      '/health': {
        $get:
          | {
              input: {}
              output: { server: string; db: string }
              outputFormat: 'json'
              status: 200
            }
          | {
              input: {}
              output: {}
              outputFormat: string
              status: 500
            }
      }
    }
    type verify = Expect<Equal<Actual, Expected>>
  })

  it('Should exclude numeric enum status codes from default response status union', () => {
    const route = createRoute({
      method: 'get',
      path: '/health-default',
      responses: {
        [StatusCodes.OK]: {
          description: 'Success',
          content: { 'application/json': { schema: HealthSchema } },
        },
        default: {
          description: 'Fallback',
          content: { 'application/json': { schema: ErrorSchema } },
        },
      },
    })

    const app = new OpenAPIHono().openapi(route, (c) =>
      c.json({ server: 'healthy', db: 'healthy' }, 200)
    )

    type Actual = ExtractSchema<typeof app>['/health-default']['$get']
    type DefaultStatus = Extract<Actual, { output: { error: string } }>['status']
    type OkStatus = Extract<Actual, { output: { server: string; db: string } }>['status']
    type verifyOk = Expect<Equal<OkStatus, 200>>
    type verifyExcluded = Expect<Equal<Extract<DefaultStatus, 200>, never>>
  })

  it('Should infer mixed numeric enum, literal, and range status code keys', () => {
    const route = createRoute({
      method: 'get',
      path: '/mixed',
      responses: {
        [StatusCodes.OK]: {
          description: 'Success',
          content: { 'application/json': { schema: HealthSchema } },
        },
        404: {
          description: 'Not found',
        },
        '5XX': {
          description: 'Server error',
          content: { 'application/json': { schema: ErrorSchema } },
        },
      },
    })

    const app = new OpenAPIHono().openapi(route, (c) =>
      c.json({ server: 'healthy', db: 'healthy' }, 200)
    )

    type Actual = ExtractSchema<typeof app>['/mixed']['$get']
    type Statuses = Actual['status']
    type verify200 = Expect<Equal<Extract<Statuses, 200>, 200>>
    type verify404 = Expect<Equal<Extract<Statuses, 404>, 404>>
    type verify500 = Expect<Equal<Extract<Statuses, 500>, 500>>
  })

  it('Should reject invalid numeric enum keys outside StatusCode', () => {
    enum CustomCodes {
      CUSTOM = 999,
    }
    const route = createRoute({
      method: 'get',
      path: '/custom',
      responses: {
        [CustomCodes.CUSTOM]: {
          description: 'Custom',
          content: { 'application/json': { schema: HealthSchema } },
        },
      },
    })

    const app = new OpenAPIHono().openapi(route, (c) =>
      // @ts-expect-error 999 is not a valid StatusCode so no typed response is inferred
      c.json({ server: 'healthy', db: 'healthy' }, 200)
    )
    type Actual = ExtractSchema<typeof app>
    type verify = Expect<Equal<Actual, {}>>
  })

  it('Should accept returning literal or enum status when all responses define content', () => {
    const route = createRoute({
      method: 'get',
      path: '/strict',
      responses: {
        [StatusCodes.OK]: {
          description: 'Success',
          content: { 'application/json': { schema: HealthSchema } },
        },
        [StatusCodes.BAD_REQUEST]: {
          description: 'Bad request',
          content: { 'application/json': { schema: ErrorSchema } },
        },
      },
    })

    const app = new OpenAPIHono().openapi(route, (c) =>
      c.json({ server: 'healthy', db: 'healthy' }, 200)
    )
    const appWithEnum = new OpenAPIHono().openapi(route, (c) =>
      c.json({ server: 'healthy', db: 'healthy' }, StatusCodes.OK)
    )
    type Actual = ExtractSchema<typeof app>['/strict']['$get']['status']
    type ActualEnum = ExtractSchema<typeof appWithEnum>['/strict']['$get']['status']
    type verify = Expect<Equal<Actual, 200 | 400>>
    type verifyEnum = Expect<Equal<ActualEnum, 200 | 400>>

    new OpenAPIHono().openapi(route, (c) =>
      // @ts-expect-error 404 is not declared in responses
      c.json({ error: 'not found' }, 404)
    )
  })
})
