# tRPC Server Middleware for Hono

[![codecov](https://codecov.io/github/honojs/middleware/graph/badge.svg?flag=trpc-server)](https://codecov.io/github/honojs/middleware)

tRPC Server Middleware adapts a [tRPC](https://trpc.io) server as middleware for Hono.
Hono works on almost any JavaScript runtime, including Cloudflare Workers, Deno, and Bun. So, with this middleware, the same code will run as tRPC server.

## Install

```
npm install @hono/trpc-server
```

## Usage

Router:

```ts
import { initTRPC } from '@trpc/server'
import * as z from 'zod'

const t = initTRPC.create()

const publicProcedure = t.procedure
const router = t.router

export const appRouter = router({
  hello: publicProcedure.input(z.string().nullish()).query(({ input }) => {
    return `Hello ${input ?? 'World'}!`
  }),
})

export type AppRouter = typeof appRouter
```

Hono app using tRPC Server Middleware:

```ts
import { Hono } from 'hono'
import { trpcServer } from '@hono/trpc-server' // Deno 'npm:@hono/trpc-server'
import { appRouter } from './router'

const app = new Hono()

app.use(
  '/trpc/*',
  trpcServer({
    router: appRouter,
  })
)

export default app
```

Client:

```ts
import { createTRPCProxyClient, httpBatchLink } from '@trpc/client'
import type { AppRouter } from './router'

const client = createTRPCProxyClient<AppRouter>({
  links: [
    httpBatchLink({
      url: 'http://localhost:8787/trpc',
    }),
  ],
})

console.log(await client.hello.query('Hono'))
```

## Context

You can also access `c.env` from hono context from the trpc `ctx`. eg. here's an example using cloudflare D1 binding available as `env.DB`

```ts
import { initTRPC } from '@trpc/server'
import * as z from 'zod'

type Env = {
  DB: D1Database
}
type HonoContext = {
  env: Env
}

const t = initTRPC.context<HonoContext>().create()

const publicProcedure = t.procedure
const router = t.router

export const appRouter = router({
  usersCount: publicProcedure.query(({ input, ctx }) => {
    const result = await ctx.env.DB.prepare('SELECT count(*) from user;').all()
    return result.results[0].count
  }),
})

export type AppRouter = typeof appRouter
```

For further control, you can optionally specify a `createContext` that in this case will receive the hono context as 2nd argument:

```ts
app.use(
  '/trpc/*',
  trpcServer({
    router: appRouter,
    createContext: (_opts, c) => ({
      // c is the hono context
      var1: c.env.MY_VAR1,
      var2: c.req.header('X-VAR2'),
    }),
  })
)
```

## Custom Endpoints

To set up custom endpoints ensure the endpoint parameter matches the middleware's path. This alignment allows `@trpc/server` to accurately extract your procedure paths.

```ts
import { Hono } from 'hono'
import { trpcServer } from '@hono/trpc-server'
import { appRouter } from './router'

const app = new Hono()

// Custom endpoint configuration
app.use(
  '/api/trpc/*',
  trpcServer({
    endpoint: '/api/trpc',
    router: appRouter,
  })
)

export default app
```

## WebSocket subscriptions on Node.js

Use the npm export `@hono/trpc-server/node` to run a tRPC WebSocket endpoint through the Hono router.
Hono middleware on that route runs during the handshake. tRPC handles subscription messages and
cancellation after the upgrade. Use `trpcServer()` for HTTP queries, mutations, and SSE.

The Node entry point requires Node.js 20 or later and uses HTTP/1.1 WebSocket upgrades with `@hono/node-server` 2.1.6 or later in v2,
tRPC v11.19 or later in v11, and `ws`. TypeScript apps using `ws` also need `@types/ws`.

```ts
import { serve } from '@hono/node-server'
import type { WebSocketServerLike } from '@hono/node-server'
import { trpcServer } from '@hono/trpc-server'
import { trpcWebSocket } from '@hono/trpc-server/node'
import { initTRPC } from '@trpc/server'
import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { WebSocketServer } from 'ws'

type Env = { Variables: { name: string } }

const t = initTRPC.context<{ name: string }>().create()
const router = t.router({
  hello: t.procedure.query(({ ctx }) => 'Hello, ' + ctx.name),
  greet: t.procedure.subscription(async function* ({ ctx }) {
    yield 'Hello, ' + ctx.name
  }),
})

const app = new Hono<Env>()
const wss = new WebSocketServer({ noServer: true })
const readName = createMiddleware<Env>(async (c, next) => {
  c.set('name', c.req.query('name') || 'guest')
  await next()
})

app.use(
  '/trpc/*',
  trpcServer({
    router,
    createContext: (_options, c) => ({ name: c.req.query('name') || 'guest' }),
  })
)
app.get(
  '/subscriptions',
  readName,
  trpcWebSocket<typeof router, Env>({
    wss,
    router,
    createContext: (_options, c) => ({ name: c.get('name') }),
  })
)

const server = serve({
  fetch: app.fetch,
  hostname: '127.0.0.1',
  port: 3000,
  // The Node adapter and ws declare their socket interfaces differently.
  websocket: { server: wss as unknown as WebSocketServerLike },
})

process.once('SIGINT', () => {
  for (const client of wss.clients) {
    client.close(1001, 'Server shutting down')
  }
  server.close()
})
```

Point a tRPC HTTP link at `http://127.0.0.1:3000/trpc` and a WebSocket link at
`ws://127.0.0.1:3000/subscriptions`. Both can use the same router type. Add `?name=Hono` to the WebSocket
URL to see the name from the handshake in the subscription payload. The query-string value in this
example is a display name. For credentials, validate the session in Hono middleware before the upgrade,
check the Origin for browser cookie authentication, and enforce authorization in the tRPC procedures.
Reject unauthorized handshakes before calling `next()` in the guard. If middleware changes an
already scheduled upgrade to a rejection, the Node adapter can still complete the handshake. The
tRPC helper closes that connection without creating a tRPC context.
The WebSocket context is created once per connection, so long-lived connections may need additional
credential validation.

Pass the same `noServer` `WebSocketServer` to `trpcWebSocket()` and `serve()`. Let the Node server handle
upgrades and use the WebSocket server to configure connection policy and close sockets during shutdown.
For deployment setups that use HTTP alone, use tRPC's SSE transport.

## Author

Yusuke Wada <https://github.com/yusukebe>

## License

MIT
