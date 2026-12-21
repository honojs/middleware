import { serve, upgradeWebSocket } from '@hono/node-server'
import type { WebSocketServerLike } from '@hono/node-server'
import { initTRPC } from '@trpc/server'
import { Hono } from 'hono'
import type { Context } from 'hono'
import { createMiddleware } from 'hono/factory'
import { WebSocket, WebSocketServer } from 'ws'
import * as z from 'zod'
import { EventEmitter, once } from 'node:events'
import type { IncomingMessage } from 'node:http'
import { connect } from 'node:net'
import { setTimeout } from 'node:timers/promises'
import { trpcWebSocket } from './node'
import { trpcServer } from '.'

type Identity = 'alice' | 'bob'
type Env = { Bindings: { incoming: IncomingMessage }; Variables: { identity: Identity } }

const subscriptionData = z.object({
  result: z.object({ type: z.literal('data'), data: z.string() }),
})

const startServer = async () => {
  const active = new Set<Identity>()
  const t = initTRPC.context<{ identity: Identity }>().create()
  const router = t.router({
    hello: t.procedure.query(() => 'hello'),
    watch: t.procedure.subscription(async function* ({ ctx, signal }) {
      active.add(ctx.identity)
      try {
        yield ctx.identity
        await setTimeout(30_000, undefined, { signal, ref: false })
      } catch (error) {
        if (!signal?.aborted) {
          throw error
        }
      } finally {
        active.delete(ctx.identity)
      }
    }),
  })

  const wss = new WebSocketServer({ noServer: true })
  const app = new Hono<Env>()
  const createContext = vi.fn((c: Context<Env>) => {
    const identity = c.get('identity')
    expectTypeOf(identity).toEqualTypeOf<Identity>()
    return { identity }
  })
  const createSocket = () =>
    trpcWebSocket<typeof router, Env>({
      wss,
      router,
      createContext: (_options, c) => createContext(c),
    })
  const handshake = new EventEmitter()

  app.use(
    '/trpc/*',
    trpcServer({
      router,
      createContext: () => ({ identity: 'alice' }),
    })
  )
  const authorize = createMiddleware<Env>(async (c, next) => {
    if (c.req.header('origin') !== 'https://allowed.example') {
      return c.body(null, 403)
    }

    const identity = c.req.header('x-test-identity')
    if (identity !== 'alice' && identity !== 'bob') {
      return c.body(null, 401)
    }

    c.set('identity', identity)
    return next()
  })
  app.get('/socket', authorize, createSocket())
  app.get('/other-socket', authorize, createSocket())
  app.get(
    '/aborted',
    authorize,
    async (c, next) => {
      await next()
      const socket = c.env.incoming.socket
      // The HTTP parser leaves an upgrade socket paused. Read the peer's EOF
      // while this test holds the handshake open.
      const closed = new Promise<void>((resolve) => {
        socket.once('close', () => {
          resolve()
        })
      })
      socket.resume()
      handshake.emit('ready')
      await closed
      handshake.emit('closed')
    },
    createSocket()
  )
  app.get(
    '/late-rejection',
    authorize,
    async (c, next) => {
      await next()
      c.res = c.body(null, 403)
    },
    createSocket()
  )
  app.get(
    '/echo',
    upgradeWebSocket(() => ({
      onMessage(event, socket) {
        if (typeof event.data === 'string') {
          socket.send(event.data)
        }
      },
    }))
  )

  const server = serve({
    fetch: app.fetch,
    hostname: '127.0.0.1',
    port: 0,
    // The Node adapter and ws declare their socket interfaces differently.
    websocket: { server: wss as unknown as WebSocketServerLike },
  })
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Expected a TCP address')
  }

  return {
    active,
    createContext,
    handshake,
    wss,
    port: address.port,
    base: `127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        for (const client of wss.clients) {
          client.terminate()
        }
        server.close((error) => {
          if (error) {
            reject(error)
          } else {
            resolve()
          }
        })
      }),
  }
}

const openSocket = async (url: string, headers?: Record<string, string>) => {
  const socket = new WebSocket(url, { headers })
  socket.once('unexpected-response', (request, response) => {
    response.resume()
    request.destroy(new Error(`Unexpected HTTP status ${response.statusCode ?? 'unknown'}`))
  })
  let status: number | undefined
  socket.once('upgrade', (response) => {
    status = response.statusCode
  })
  await once(socket, 'open')
  expect(status).toBe(101)
  return socket
}

const rejectUpgrade = (url: string, headers: Record<string, string>) =>
  new Promise<number | undefined>((resolve, reject) => {
    const socket = new WebSocket(url, { headers })
    socket.once('error', reject)
    socket.once('open', () => {
      socket.close()
      reject(new Error('The handshake should have been rejected'))
    })
    socket.once('unexpected-response', (request, response) => {
      response.resume()
      resolve(response.statusCode)
      request.destroy()
    })
  })

const readMessage = (data: WebSocket.RawData) => {
  if (Array.isArray(data)) {
    return Buffer.concat(data).toString()
  }
  return data instanceof ArrayBuffer ? Buffer.from(data).toString() : data.toString()
}

const subscribe = (socket: WebSocket) =>
  new Promise<string>((resolve) => {
    const handleMessage = (raw: WebSocket.RawData) => {
      const result = subscriptionData.safeParse(JSON.parse(readMessage(raw)))
      if (result.success) {
        socket.off('message', handleMessage)
        resolve(result.data.result.data)
      }
    }
    socket.on('message', handleMessage)
    socket.send(JSON.stringify({ id: 1, method: 'subscription', params: { path: 'watch' } }))
  })

describe('trpcWebSocket on Node.js', () => {
  let fixture: Awaited<ReturnType<typeof startServer>>

  beforeEach(async () => {
    fixture = await startServer()
  })

  afterEach(async () => {
    await fixture.close()
  })

  it('runs Hono authorization and Origin checks before upgrading', async () => {
    const url = 'ws://' + fixture.base + '/socket'
    expect(await rejectUpgrade(url, { origin: 'https://allowed.example' })).toBe(401)
    expect(
      await rejectUpgrade(url, {
        origin: 'https://denied.example',
        'x-test-identity': 'alice',
      })
    ).toBe(403)
    expect(fixture.wss.clients.size).toBe(0)
    expect(fixture.active.size).toBe(0)
  })

  it('does not create tRPC context when the client aborts during the handshake', async () => {
    const headers = { origin: 'https://allowed.example', 'x-test-identity': 'alice' }
    const ready = once(fixture.handshake, 'ready')
    const serverClosed = once(fixture.handshake, 'closed')
    const transport = connect({ host: '127.0.0.1', port: fixture.port })
    const client = new WebSocket('ws://' + fixture.base + '/aborted', {
      headers,
      createConnection: () => transport,
    })
    client.on('error', () => {})
    const closed = new Promise<void>((resolve) => {
      client.once('close', () => {
        resolve()
      })
    })
    await ready
    transport.resetAndDestroy()
    await closed
    await serverClosed
    expect(fixture.createContext).not.toHaveBeenCalled()
    expect(fixture.wss.clients.size).toBe(0)

    const nextClient = await openSocket('ws://' + fixture.base + '/socket', headers)
    expect(await subscribe(nextClient)).toBe('alice')
    expect(fixture.createContext).toHaveBeenCalledTimes(1)
    nextClient.close()
  })

  it('does not hand a late Hono rejection to tRPC', async () => {
    const headers = { origin: 'https://allowed.example', 'x-test-identity': 'alice' }
    const socket = new WebSocket('ws://' + fixture.base + '/late-rejection', { headers })
    const code = await new Promise<number>((resolve, reject) => {
      socket.once('close', resolve)
      socket.once('error', reject)
    })
    expect(code).toBe(1008)
    expect(fixture.createContext).not.toHaveBeenCalled()
    await vi.waitFor(() => {
      expect(fixture.wss.clients.size).toBe(0)
    })
  })

  it('shares one dispatcher across routes without adding listeners per connection', async () => {
    // The Node adapter adds its own listener alongside the tRPC dispatcher.
    expect(fixture.wss.listenerCount('connection')).toBe(2)
    const headers = { origin: 'https://allowed.example', 'x-test-identity': 'bob' }
    const socket = await openSocket('ws://' + fixture.base + '/other-socket', headers)
    expect(await subscribe(socket)).toBe('bob')
    expect(fixture.wss.listenerCount('connection')).toBe(2)
    const closed = once(socket, 'close')
    socket.close()
    await closed
    expect(fixture.wss.listenerCount('connection')).toBe(2)
  })

  it('delivers isolated subscriptions and cleans up on cancellation and disconnect', async () => {
    const url = 'ws://' + fixture.base + '/socket'
    const [alice, bob] = await Promise.all([
      openSocket(url, { origin: 'https://allowed.example', 'x-test-identity': 'alice' }),
      openSocket(url, { origin: 'https://allowed.example', 'x-test-identity': 'bob' }),
    ])
    expect(await Promise.all([subscribe(alice), subscribe(bob)])).toEqual(['alice', 'bob'])
    expect(fixture.active).toEqual(new Set(['alice', 'bob']))

    alice.send(JSON.stringify({ id: 1, method: 'subscription.stop' }))
    await vi.waitFor(() => {
      expect(fixture.active).toEqual(new Set(['bob']))
    })
    expect(alice.readyState).toBe(WebSocket.OPEN)
    expect(fixture.wss.clients.size).toBe(2)

    bob.terminate()
    await vi.waitFor(() => {
      expect(fixture.active.size).toBe(0)
      expect(fixture.wss.clients.size).toBe(1)
    })

    alice.close()
    await vi.waitFor(() => {
      expect(fixture.wss.clients.size).toBe(0)
    })
  })

  it('serves HTTP and leaves unrelated WebSocket routes on the same server alone', async () => {
    const response = await fetch('http://' + fixture.base + '/trpc/hello')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ result: { data: 'hello' } })

    const echo = await openSocket('ws://' + fixture.base + '/echo')
    const result = new Promise<string>((resolve) => {
      echo.once('message', (data) => {
        resolve(readMessage(data))
      })
    })
    echo.send('echo')
    expect(await result).toBe('echo')
    echo.close()
  })
})
