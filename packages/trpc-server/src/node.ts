import * as nodeServer from '@hono/node-server'
import { getTRPCErrorFromUnknown } from '@trpc/server'
import type { AnyRouter, inferRouterContext } from '@trpc/server'
import { getWSConnectionHandler } from '@trpc/server/adapters/ws'
import type { CreateWSSContextFnOptions, WSSHandlerOptions } from '@trpc/server/adapters/ws'
import type { Context, Env, MiddlewareHandler } from 'hono'
import { createMiddleware } from 'hono/factory'
import type { WebSocket, WebSocketServer } from 'ws'
import { IncomingMessage } from 'node:http'

type ConnectionHandler = (socket: WebSocket, request: IncomingMessage) => void
const servers = new WeakMap<WebSocketServer, WeakMap<IncomingMessage, ConnectionHandler>>()

export type TRPCWebSocketOptions<Router extends AnyRouter, E extends Env = Env> = Pick<
  WSSHandlerOptions<Router>,
  'router' | 'onError'
> & {
  wss: WebSocketServer
  createContext: (
    options: CreateWSSContextFnOptions,
    context: Context<E>
  ) => inferRouterContext<Router> | Promise<inferRouterContext<Router>>
}

export const trpcWebSocket = <Router extends AnyRouter, E extends Env = Env>({
  wss,
  router,
  onError,
  createContext,
}: TRPCWebSocketOptions<Router, E>): MiddlewareHandler<E> => {
  const { upgradeWebSocket } = nodeServer
  if (typeof upgradeWebSocket !== 'function') {
    throw new Error('trpcWebSocket requires @hono/node-server v2.1.6 or later in v2')
  }

  let pending = servers.get(wss)
  if (!pending) {
    const connections = new WeakMap<IncomingMessage, ConnectionHandler>()
    wss.on('connection', (socket, request) => {
      const connect = connections.get(request)
      connections.delete(request)
      connect?.(socket, request)
    })
    servers.set(wss, connections)
    pending = connections
  }

  return createMiddleware<E>(async (c, next) => {
    if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') {
      return next()
    }

    const env: unknown = c.env
    if (
      typeof env !== 'object' ||
      env === null ||
      !('incoming' in env) ||
      !(env.incoming instanceof IncomingMessage) ||
      !('wss' in env) ||
      env.wss !== wss
    ) {
      throw new Error('trpcWebSocket requires the same WebSocketServer as @hono/node-server')
    }

    const options = {
      wss,
      router,
      ...(onError && { onError }),
      createContext: (options: CreateWSSContextFnOptions) => createContext(options, c),
    }
    const connect = getWSConnectionHandler<Router>(options)
    const response = await upgradeWebSocket(c, {})
    if (!response.ok) {
      return response
    }

    // Node emits the connection after Hono's Fetch handler returns its upgrade response.
    pending.set(env.incoming, (socket, request) => {
      // The Node adapter can complete a scheduled upgrade even if outer middleware
      // subsequently rejects it. Do not delegate that socket to tRPC.
      if (c.error || c.res.status !== response.status) {
        socket.close(1008)
        return
      }

      try {
        connect(socket, request)
      } catch (cause) {
        socket.close(1011)
        onError?.({
          error: getTRPCErrorFromUnknown(cause),
          type: 'unknown',
          req: request,
          path: undefined,
          input: undefined,
          ctx: undefined,
        })
      }
    })
    return response
  })
}
