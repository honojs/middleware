import { initTRPC } from '@trpc/server'
import { Hono } from 'hono'
import { expectTypeOf } from 'vitest'
import { trpcServer } from '.'

describe('tRPC Adapter Middleware passing synchronous Context', () => {
  type Env = {
    NAME: string
  }
  type HonoContext = {
    env: Env
    batch: string
  }

  const t = initTRPC.context<HonoContext>().create()

  const publicProcedure = t.procedure.use(
    t.middleware((opts) => {
      return opts.next({
        ctx: {
          // add .env into context, simulating a middleware as cloudflare pages
          env: {
            DB: {
              getName: () => 'World',
            },
          },
        },
      })
    })
  )
  const router = t.router

  const appRouter = router({
    hello: publicProcedure.query(({ ctx }) => {
      return `Hello ${ctx.env.DB.getName()}, batch is ${ctx.batch}`
    }),
  })

  const app = new Hono()

  app.use(
    '/trpc/*',
    trpcServer({
      router: appRouter,
      // optional createContext, additional `c` arg with the hono context
      createContext: (_opts, c) => ({
        batch: c.req.query('batch'),
      }),
    })
  )

  it('Should return 200 response', async () => {
    const searchParams = new URLSearchParams({
      input: JSON.stringify({ '0': 'Hono' }),
      batch: '1',
    })
    const req = new Request(`http://localhost/trpc/hello?${searchParams.toString()}`)
    const res = await app.request(req)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([
      {
        result: {
          data: 'Hello World, batch is 1',
        },
      },
    ])
  })
})

describe('tRPC Adapter Middleware with typed Env', () => {
  type Bindings = {
    DB: {
      getName: () => string
    }
  }
  type Variables = {
    user: {
      id: string
    }
  }
  type Env = {
    Bindings: Bindings
    Variables: Variables
  }

  const t = initTRPC.context<{ name: string; userId: string }>().create()

  const appRouter = t.router({
    hello: t.procedure.query(({ ctx }) => {
      return `Hello ${ctx.name}, user is ${ctx.userId}`
    }),
  })

  const app = new Hono<Env>()

  app.use(async (c, next) => {
    c.set('user', { id: '42' })
    await next()
  })
  app.use(
    '/trpc/*',
    trpcServer<Env>({
      router: appRouter,
      createContext: (_opts, c) => {
        expectTypeOf(c.env).toEqualTypeOf<Bindings>()
        expectTypeOf(c.env.DB).toEqualTypeOf<Bindings['DB']>()
        expectTypeOf(c.get('user')).toEqualTypeOf<Variables['user']>()
        return {
          name: c.env.DB.getName(),
          userId: c.get('user').id,
        }
      },
    })
  )

  it('Should return 200 response with values from typed bindings and variables', async () => {
    const res = await app.request(
      '/trpc/hello?batch=1',
      {},
      {
        DB: {
          getName: () => 'World',
        },
      }
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([
      {
        result: {
          data: 'Hello World, user is 42',
        },
      },
    ])
  })
})

describe('tRPC Adapter Middleware passing asynchronous Context', () => {
  type Env = {
    NAME: string
  }
  type HonoContext = {
    env: Env
    batch: string
  }

  const t = initTRPC.context<HonoContext>().create()

  const publicProcedure = t.procedure.use(
    t.middleware((opts) => {
      return opts.next({
        ctx: {
          // add .env into context, simulating a middleware as cloudflare pages
          env: {
            DB: {
              getName: () => 'World',
            },
          },
        },
      })
    })
  )
  const router = t.router

  const appRouter = router({
    hello: publicProcedure.query(({ ctx }) => {
      return `Hello ${ctx.env.DB.getName()}, batch is ${ctx.batch}`
    }),
  })

  const app = new Hono()

  app.use(
    '/trpc/*',
    trpcServer({
      router: appRouter,
      // optional createContext, additional `c` arg with the hono context
      createContext: async (_opts, c) => ({
        batch: c.req.query('batch'),
      }),
    })
  )

  it('Should return 200 response', async () => {
    const searchParams = new URLSearchParams({
      input: JSON.stringify({ '0': 'Hono' }),
      batch: '1',
    })
    const req = new Request(`http://localhost/trpc/hello?${searchParams.toString()}`)
    const res = await app.request(req)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([
      {
        result: {
          data: 'Hello World, batch is 1',
        },
      },
    ])
  })
})

describe('tRPC Adapter Middleware passing env', () => {
  const t = initTRPC.context<{ env: { NAME: string } }>().create()

  const appRouter = t.router({
    hello: t.procedure.query(({ ctx }) => `Hello ${ctx.env.NAME}`),
  })

  it.each([
    ['c.env by default', {}, 'Hello c.env'],
    ['c.env when createContext returns no value for env', { env: undefined }, 'Hello c.env'],
    ['the env returned by createContext', { env: { NAME: 'custom' } }, 'Hello custom'],
  ])('Should pass %s', async (_, context, expected) => {
    const app = new Hono()
    app.use('/trpc/*', trpcServer({ router: appRouter, createContext: () => context }))
    const res = await app.request('/trpc/hello', undefined, { NAME: 'c.env' })
    expect(await res.json()).toEqual({ result: { data: expected } })
  })
})
