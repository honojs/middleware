import { initTRPC } from '@trpc/server'
import { Hono } from 'hono'
import * as z from 'zod'
import { trpcServer } from '.'

describe('tRPC Adapter Middleware', () => {
  const t = initTRPC.create()

  const publicProcedure = t.procedure
  const router = t.router

  const appRouter = router({
    hello: publicProcedure.input(z.string().nullish()).query(({ input }) => {
      return `Hello ${input ?? 'World'}`
    }),
  })

  const app = new Hono()

  app.use(
    '/trpc/*',
    trpcServer({
      router: appRouter,
    })
  )

  it('Should return 200 response', async () => {
    const searchParams = new URLSearchParams({
      input: JSON.stringify({ '0': 'Hono' }),
      batch: '1',
    })
    const res = await app.request(`/trpc/hello?${searchParams.toString()}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([
      {
        result: {
          data: 'Hello Hono',
        },
      },
    ])
  })

  it('Should auto-detect endpoint from /v1/* route', async () => {
    const app = new Hono()
    app.use('/v1/*', trpcServer({ router: appRouter }))

    const searchParams = new URLSearchParams({
      input: JSON.stringify({ '0': 'World' }),
      batch: '1',
    })
    const res = await app.request(`/v1/hello?${searchParams.toString()}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ result: { data: 'Hello World' } }])
  })

  it('Should handle short path prefixes like /v/*', async () => {
    const app = new Hono()
    app.use('/v/*', trpcServer({ router: appRouter }))

    const searchParams = new URLSearchParams({
      input: JSON.stringify({ '0': 'Test' }),
      batch: '1',
    })
    const res = await app.request(`/v/hello?${searchParams.toString()}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ result: { data: 'Hello Test' } }])
  })

  it('Should auto-detect endpoint from a route with a path parameter', async () => {
    const app = new Hono()
    app.use('/:tenant/trpc/*', trpcServer({ router: appRouter }))

    const searchParams = new URLSearchParams({
      input: JSON.stringify({ '0': 'Tenant' }),
      batch: '1',
    })
    const res = await app.request(`/acme/trpc/hello?${searchParams.toString()}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ result: { data: 'Hello Tenant' } }])
  })

  it('Should auto-detect endpoint from a route with several path parameters', async () => {
    const app = new Hono()
    app.use('/:org/:tenant/trpc/*', trpcServer({ router: appRouter }))

    const searchParams = new URLSearchParams({
      input: JSON.stringify({ '0': 'Org' }),
      batch: '1',
    })
    const res = await app.request(`/hono/acme/trpc/hello?${searchParams.toString()}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ result: { data: 'Hello Org' } }])
  })

  it.each([
    ['a path parameter with a space', '/:tenant/trpc/*', '/acme%20inc/trpc/hello'],
    [
      'a path parameter with non-ASCII characters',
      '/:tenant/trpc/*',
      '/%E6%97%A5%E6%9C%AC/trpc/hello',
    ],
    ['a static path with non-ASCII characters', '/日本/trpc/*', '/%E6%97%A5%E6%9C%AC/trpc/hello'],
  ])('Should auto-detect endpoint from a route with %s', async (_, route, path) => {
    const app = new Hono()
    app.use(route, trpcServer({ router: appRouter }))

    const searchParams = new URLSearchParams({
      input: JSON.stringify({ '0': 'Encoded' }),
      batch: '1',
    })
    const res = await app.request(`${path}?${searchParams.toString()}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ result: { data: 'Hello Encoded' } }])
  })

  it('Should respect explicit endpoint parameter', async () => {
    const app = new Hono()
    app.use('/api/trpc/*', trpcServer({ router: appRouter, endpoint: '/api/trpc' }))

    const searchParams = new URLSearchParams({
      input: JSON.stringify({ '0': 'Explicit' }),
      batch: '1',
    })
    const res = await app.request(`/api/trpc/hello?${searchParams.toString()}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ result: { data: 'Hello Explicit' } }])
  })

  it('Should respect explicit empty-string endpoint parameter', async () => {
    const app = new Hono()
    app.use('/*', trpcServer({ router: appRouter, endpoint: '' }))

    const searchParams = new URLSearchParams({
      input: JSON.stringify({ '0': 'Root' }),
      batch: '1',
    })
    const res = await app.request(`/hello?${searchParams.toString()}`)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([{ result: { data: 'Hello Root' } }])
  })
})

describe('tRPC Subscription (SSE)', () => {
  const t = initTRPC.create()

  const appRouter = t.router({
    countdown: t.procedure.input(z.number()).subscription(async function* ({ input }) {
      for (let i = input; i >= 0; i--) {
        yield { count: i }
      }
    }),
  })

  const app = new Hono()
  app.use('/trpc/*', trpcServer({ router: appRouter }))

  it('Should stream SSE subscription data', async () => {
    const searchParams = new URLSearchParams({
      input: JSON.stringify(3),
    })
    const res = await app.request(`/trpc/countdown?${searchParams.toString()}`, {
      headers: {
        Accept: 'text/event-stream',
      },
    })

    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/event-stream')

    const text = await res.text()

    // Parse SSE events from text
    const events = text
      .split('\n\n')
      .filter((e) => e.trim())
      .map((block) => {
        const event: { id?: string; event?: string; data?: string } = {}
        for (const line of block.split('\n')) {
          if (line.startsWith('id:')) {
            event.id = line.slice(3).trim()
          } else if (line.startsWith('event:')) {
            event.event = line.slice(6).trim()
          } else if (line.startsWith('data:')) {
            event.data = line.slice(5).trim()
          }
        }
        return event
      })

    // tRPC SSE sends data without event type for subscription data
    // Filter events that have data with count property (actual subscription data)
    const dataEvents = events.filter(
      (e): e is { data: string } => typeof e.data === 'string' && e.data.includes('"count"')
    )
    expect(dataEvents.length).toBe(4)

    const counts = dataEvents.map((e) => (JSON.parse(e.data) as { count: number }).count)
    expect(counts).toEqual([3, 2, 1, 0])
  })
})
