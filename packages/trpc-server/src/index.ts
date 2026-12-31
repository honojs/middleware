import type { AnyRouter } from '@trpc/server'
import type {
  FetchCreateContextFnOptions,
  FetchHandlerRequestOptions,
} from '@trpc/server/adapters/fetch'
import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import type { Context, Env, MiddlewareHandler } from 'hono'
import { routePath } from 'hono/route'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type tRPCOptions<E extends Env = any, P extends string = any> = Omit<
  FetchHandlerRequestOptions<AnyRouter>,
  'req' | 'endpoint' | 'createContext'
> &
  Partial<Pick<FetchHandlerRequestOptions<AnyRouter>, 'endpoint'>> & {
    createContext?(
      opts: FetchCreateContextFnOptions,
      c: Context<E, P>
    ): Record<string, unknown> | Promise<Record<string, unknown>>
  }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const trpcServer = <E extends Env = any, P extends string = any>({
  endpoint,
  createContext,
  ...rest
}: tRPCOptions<E, P>): MiddlewareHandler<E, P> => {
  const bodyProps = new Set(['arrayBuffer', 'blob', 'formData', 'json', 'text'] as const)
  type BodyProp = typeof bodyProps extends Set<infer T> ? T : never
  return async (c) => {
    const canWithBody = c.req.method === 'GET' || c.req.method === 'HEAD'

    // Auto-detect endpoint from route path if not explicitly provided
    let resolvedEndpoint = endpoint
    if (endpoint === undefined) {
      const path = routePath(c)
      if (path) {
        // Remove wildcard suffix (e.g., "/v1/*" -> "/v1")
        const pattern = path.replace(/\/\*+$/, '')
        // Take the endpoint from the request URL (e.g., "/:tenant/trpc" -> "/acme/trpc").
        // Unlike `c.req.path`, its pathname is not decoded, and tRPC cuts the endpoint off that pathname.
        resolvedEndpoint = pattern
          ? new URL(c.req.url).pathname.split('/').slice(0, pattern.split('/').length).join('/')
          : '/trpc'
      } else {
        resolvedEndpoint = '/trpc'
      }
    }

    const res = await fetchRequestHandler({
      ...rest,
      createContext: async (opts) => {
        const ctx = await createContext?.(opts, c)
        // propagate env by default
        return { ...ctx, env: ctx?.['env'] ?? c.env }
      },
      endpoint: resolvedEndpoint!,
      req: canWithBody
        ? c.req.raw
        : new Proxy(c.req.raw, {
            get(t, p, _r) {
              if (bodyProps.has(p as BodyProp)) {
                return () => c.req[p as BodyProp]()
              }
              return Reflect.get(t, p, t)
            },
          }),
    })
    return res
  }
}
