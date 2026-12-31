import type { MiddlewareHandler } from 'hono'
import { describe, it, expect, expectTypeOf } from 'vitest'
import { createRoute, z } from '.'

describe('createRoute', () => {
  it.each([
    { path: '/users', expected: '/users' },
    { path: '/users/{id}', expected: '/users/:id' },
    { path: '/users/{uid}/posts/{postId}', expected: '/users/:uid/posts/:postId' },
  ])('createRoute(%j)', ({ path, expected }) => {
    const ParamsSchema = z.object({
      id: z
        .string()
        .min(3)
        .openapi({
          param: {
            name: 'id',
            in: 'path',
          },
          example: '1212121',
        }),
    })

    const UserSchema = z.object({
      id: z.string().openapi({
        example: '123',
      }),
      name: z.string().openapi({
        example: 'John Doe',
      }),
      age: z.number().openapi({
        example: 42,
      }),
    })

    const config = {
      method: 'get',
      path,
      request: {
        params: ParamsSchema,
      },
      responses: {
        200: {
          content: {
            'application/json': {
              schema: UserSchema,
            },
          },
          description: 'Retrieve the user',
        },
      },
    } as const
    const route = createRoute(config)
    expect(route).toEqual(config)
    expect(route.getRoutingPath()).toBe(expected)
    expectTypeOf(route.getRoutingPath()).toEqualTypeOf<typeof expected>()
  })
})

describe('createRoute config keys', () => {
  const responses = {
    200: {
      description: 'OK',
    },
  }

  it('rejects unknown keys such as a misspelled `middleware`', () => {
    const middleware: MiddlewareHandler = async (_c, next) => {
      await next()
    }

    createRoute({
      method: 'get',
      path: '/users',
      // @ts-expect-error `middlewares` is not a RouteConfig key (did you mean `middleware`?)
      middlewares: [middleware],
      responses,
    })
  })

  it('accepts a config that spreads another route', () => {
    const route = createRoute({ method: 'get', path: '/v1/{id}', responses })
    const v2 = createRoute({ ...route, path: '/v2/{id}' })
    expect(v2.getRoutingPath()).toBe('/v2/:id')
  })

  it('accepts known keys and OpenAPI `x-` extensions', () => {
    const middleware: MiddlewareHandler = async (_c, next) => {
      await next()
    }

    const route = createRoute({
      method: 'get',
      path: '/users',
      middleware: [middleware],
      hide: false,
      'x-internal': true,
      responses,
    })
    expect(route['x-internal']).toBe(true)
    expectTypeOf(route.middleware).toEqualTypeOf<MiddlewareHandler[]>()
  })
})
