import type { Context, MiddlewareHandler, TypedResponse } from 'hono'
import { createMiddleware } from 'hono/factory'
import { routePath } from 'hono/route'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { DefaultMetricsCollectorConfiguration, RegistryContentType } from 'prom-client'
import { Registry, collectDefaultMetrics as promCollectDefaultMetrics } from 'prom-client'
import { createStandardMetrics } from './standardMetrics'
import type { MetricOptions, CustomMetricsOptions } from './standardMetrics'

interface PrometheusOptions {
  registry?: Registry
  collectDefaultMetrics?: boolean | DefaultMetricsCollectorConfiguration<RegistryContentType>
  prefix?: string
  metricOptions?: Omit<CustomMetricsOptions, 'prefix' | 'register'>
}

const evaluateCustomLabels = (customLabels: MetricOptions['customLabels'], context: Context) => {
  const labels: Record<string, string> = {}

  for (const [key, fn] of Object.entries(customLabels ?? {})) {
    labels[key] = fn(context)
  }

  return labels
}

/**
 * Hono v5 sets `c.req.routeIndex` back to the middleware's own route after `next()`.
 * This records the last route that was reached, so that the metrics can be labelled with it.
 */
const trackRouteIndex = ({ req }: Context) => {
  const original = Object.getOwnPropertyDescriptor(req, 'routeIndex')
  let current = req.routeIndex
  let deepest = current

  Object.defineProperty(req, 'routeIndex', {
    configurable: true,
    enumerable: true,
    get: () => current,
    set: (index: number) => {
      current = index
      deepest = Math.max(deepest, index)
    },
  })

  return {
    /** Runs `fn` as if it was called from the last route that was reached. */
    runInLastRoute: (fn: () => void) => {
      const own = current
      if (original) {
        Object.defineProperty(req, 'routeIndex', original)
      }
      req.routeIndex = deepest
      try {
        fn()
      } finally {
        req.routeIndex = own
      }
    },
  }
}

export const prometheus = (
  options?: PrometheusOptions
): {
  printMetrics: (
    c: Context
  ) => Promise<Response & TypedResponse<string, ContentfulStatusCode, 'text'>>
  registerMetrics: MiddlewareHandler
} => {
  const {
    registry = new Registry(),
    collectDefaultMetrics = false,
    prefix = '',
    metricOptions,
  } = options ?? {}

  if (collectDefaultMetrics) {
    promCollectDefaultMetrics({
      prefix,
      register: registry,
      ...(typeof collectDefaultMetrics === 'object' && collectDefaultMetrics),
    })
  }

  const metrics = createStandardMetrics({
    prefix,
    registry,
    customOptions: metricOptions,
  })

  return {
    printMetrics: async (c: Context) => c.text(await registry.metrics()),
    registerMetrics: createMiddleware(async (c, next) => {
      const timer = metrics.requestDuration?.startTimer()
      const { runInLastRoute } = trackRouteIndex(c)

      try {
        await next()
      } finally {
        runInLastRoute(() => {
          const commonLabels = {
            method: c.req.method,
            route: routePath(c),
            status: c.res.status.toString(),
            ok: String(c.res.ok),
          }

          timer?.({
            ...commonLabels,
            ...evaluateCustomLabels(metricOptions?.requestDuration?.customLabels, c),
          })

          metrics.requestsTotal?.inc({
            ...commonLabels,
            ...evaluateCustomLabels(metricOptions?.requestsTotal?.customLabels, c),
          })
        })
      }
    }),
  }
}
