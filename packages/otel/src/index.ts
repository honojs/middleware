import type { Span, Tracer, Attributes, Exception } from '@opentelemetry/api'
import {
  context as otelContext,
  propagation,
  trace,
  SpanKind,
  SpanStatusCode,
} from '@opentelemetry/api'
import {
  ATTR_ERROR_TYPE,
  ATTR_HTTP_REQUEST_METHOD,
  ATTR_URL_FULL,
  ATTR_HTTP_ROUTE,
  ATTR_HTTP_RESPONSE_STATUS_CODE,
  ATTR_HTTP_REQUEST_HEADER,
  ATTR_HTTP_RESPONSE_HEADER,
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
  ERROR_TYPE_VALUE_OTHER,
} from '@opentelemetry/semantic-conventions'
import type { MiddlewareHandler, Context } from 'hono'
import { createMiddleware } from 'hono/factory'
import { routePath } from 'hono/route'
import { INSTRUMENTATION_SCOPE } from './consts'
import { createActiveRequestsTracker, createRequestDurationTracker } from './trackers'
import type { HttpInstrumentationConfig, NormalizedHttpInstrumentationConfig } from './types'

const normalizeConfig = (
  config?: HttpInstrumentationConfig
): NormalizedHttpInstrumentationConfig => {
  const reqHeadersSrc = [...(config?.captureRequestHeaders ?? [])]
  const resHeadersSrc = [...(config?.captureResponseHeaders ?? [])]
  const requestHeaderSet = new Set(reqHeadersSrc.map((h) => h.toLowerCase()))
  const responseHeaderSet = new Set(resHeadersSrc.map((h) => h.toLowerCase()))
  const norm: NormalizedHttpInstrumentationConfig = {
    ...config,
    requestHeaderSet,
    responseHeaderSet,
    captureActiveRequests: config?.captureActiveRequests ?? true,
    captureRequestHeaders: reqHeadersSrc,
    captureResponseHeaders: resHeadersSrc,
  }
  return norm
}

// Prefer the constructor name so subclasses such as `HTTPException` are told
// apart from a plain `Error`.
const errorTypeOf = (error: unknown): string =>
  error instanceof Error
    ? error.constructor?.name || error.name || ERROR_TYPE_VALUE_OTHER
    : ERROR_TYPE_VALUE_OTHER

// `recordException` reads `name`, `message` and `stack` from objects, and takes
// strings as the message. Other thrown values are stringified.
const toException = (error: unknown): Exception => {
  if (error instanceof Error || typeof error === 'string') {
    return error
  }
  if (typeof error === 'object' && error !== null) {
    return error as Exception
  }
  return String(error)
}

// The span status description, taken from the same value `recordException` gets.
const errorMessage = (error: unknown): string | undefined => {
  if (error === undefined) {
    return undefined
  }
  const exception = toException(error)
  if (typeof exception === 'string') {
    return exception
  }
  return typeof exception.message === 'string' ? exception.message : undefined
}

const resolveTracer = (config: NormalizedHttpInstrumentationConfig): Tracer | undefined => {
  if (config.tracer) {
    return config.tracer
  }
  const provider = config.tracerProvider ?? trace.getTracerProvider()
  return provider.getTracer(INSTRUMENTATION_SCOPE.name, INSTRUMENTATION_SCOPE.version)
}

/**
 * Tracks the deepest `c.req.routeIndex` assigned during downstream `next()`
 * dispatch. Hono v5 restores `c.req.routeIndex` back to the caller's index
 * once `next()` settles, which otherwise causes post-`next()` route lookups
 * (`routePath(c)`, `getRoute(c)`, `spanNameFactory(c)`) to see the
 * middleware's own pattern (such as `/*`) instead of the matched route.
 */
const runWithDeepestRouteIndex = async (
  c: Context,
  next: () => Promise<void>,
  onSettled: (error: unknown, escaped: boolean) => void
): Promise<void> => {
  const req = c.req
  const prevDescriptor = Object.getOwnPropertyDescriptor(req, 'routeIndex')
  let currentIndex = req.routeIndex
  let deepestIndex = currentIndex
  let patched = false

  const canWrap =
    !prevDescriptor ||
    (prevDescriptor.configurable === true &&
      (prevDescriptor.writable === true ||
        (prevDescriptor.get !== undefined && prevDescriptor.set !== undefined)))

  if (canWrap) {
    try {
      Object.defineProperty(req, 'routeIndex', {
        configurable: true,
        enumerable: prevDescriptor?.enumerable ?? true,
        get() {
          return prevDescriptor?.get ? (prevDescriptor.get.call(req) as number) : currentIndex
        },
        set(value: number) {
          if (value > deepestIndex) {
            deepestIndex = value
          }
          if (prevDescriptor?.set) {
            prevDescriptor.set.call(req, value)
          } else {
            currentIndex = value
          }
        },
      })
      patched = true
    } catch {
      patched = false
    }
  }

  let thrown: unknown
  let escaped = false
  try {
    await next()
  } catch (e) {
    thrown = e
    escaped = true
  }

  const indexBeforeFinalize = req.routeIndex
  try {
    if (patched && deepestIndex !== indexBeforeFinalize) {
      req.routeIndex = deepestIndex
    }
    onSettled(escaped ? thrown : c.error, escaped)
  } finally {
    if (patched) {
      if (prevDescriptor?.set) {
        req.routeIndex = indexBeforeFinalize
      }
      if (prevDescriptor) {
        Object.defineProperty(
          req,
          'routeIndex',
          'value' in prevDescriptor
            ? { ...prevDescriptor, value: indexBeforeFinalize }
            : prevDescriptor
        )
      } else {
        Reflect.deleteProperty(req, 'routeIndex')
      }
    }
  }

  if (escaped) {
    throw thrown
  }
}

export const httpInstrumentationMiddleware = (
  userConfig: HttpInstrumentationConfig = {
    captureRequestHeaders: [],
    captureResponseHeaders: [],
    disableTracing: false,
  }
): MiddlewareHandler => {
  const config = normalizeConfig(userConfig)
  const tracer = config.disableTracing ? undefined : resolveTracer(config)

  const spanName = (c: Context) => config.spanNameFactory?.(c) ?? `${c.req.method} ${routePath(c)}`
  // Let the user reduce `url.full` before the span starts, since the attribute is
  // set at span creation and the raw URL may carry query strings or identifiers
  // that must not reach the tracing backend.
  const urlFull = (c: Context) => {
    if (config.getUrlFull) {
      try {
        const resolved = config.getUrlFull(c)
        if (typeof resolved === 'string' && resolved.length > 0) {
          return resolved
        }
      } catch {
        // Ignore errors from the user-supplied resolver and fall back to the raw URL.
      }
    }
    return c.req.url
  }

  const activeReqs = config.captureActiveRequests ? createActiveRequestsTracker(config) : undefined
  const requestDuration = createRequestDurationTracker(config)

  return createMiddleware(async (c, next) => {
    const parent = propagation.extract(otelContext.active(), c.req.header())

    const method = c.req.method

    const stableAttrs: Attributes = {
      [ATTR_HTTP_REQUEST_METHOD]: method,
      [ATTR_SERVICE_NAME]: config.serviceName,
      [ATTR_SERVICE_VERSION]: config.serviceVersion,
    }

    activeReqs?.increment(stableAttrs)
    const monotonicStartTime = performance.now()

    const deferredRequestHeaderAttributes: Record<string, string> = {}
    const reqHeaders = c.req.header()
    for (const [rawName, value] of Object.entries(reqHeaders)) {
      const name = rawName.toLowerCase()
      if (config.requestHeaderSet.has(name)) {
        deferredRequestHeaderAttributes[ATTR_HTTP_REQUEST_HEADER(name)] = value
      }
    }

    const finalize = (span: Span | undefined, error: unknown, escaped: boolean) => {
      // When an error escaped the middleware, no response was built, so `c.res`
      // is still Hono's default and says nothing about what the client got.
      const status = escaped ? undefined : c.res.status
      // Server spans only fail on 5xx; a 4xx is the client's error, even when a
      // handler threw an `HTTPException` to produce it.
      const failed = status === undefined || status >= 500
      let errorType: string | undefined
      if (failed) {
        errorType =
          status === undefined || error !== undefined ? errorTypeOf(error) : String(status)
      }

      try {
        if (span) {
          if (status !== undefined) {
            const captureResp = config.responseHeaderSet
            for (const [name, value] of c.res.headers.entries()) {
              const lower = name.toLowerCase()
              if (captureResp.has(lower)) {
                span.setAttribute(ATTR_HTTP_RESPONSE_HEADER(lower), value)
              }
            }

            span.setAttribute(ATTR_HTTP_RESPONSE_STATUS_CODE, status)
          }
          if (errorType !== undefined) {
            span.setAttribute(ATTR_ERROR_TYPE, errorType)
          }

          if (failed) {
            // Record the exception only when it is what failed the request.
            if (status === undefined || error !== undefined) {
              try {
                span.recordException(toException(error))
              } catch {
                // Ignore errors when recording exception
              }
            }
            span.setStatus({
              code: SpanStatusCode.ERROR,
              message: errorMessage(error),
            })
          }
        }
      } finally {
        activeReqs?.decrement(stableAttrs)
        // Update route and name since they may have changed after routing finished.
        // Prefer a value resolved by the user via `getRoute` (e.g. an RPC operation
        // name that a downstream adapter has set on the context) over the matched
        // Hono pattern, so adapters can surface the real operation in both the
        // span attribute and the request duration metric.
        let finalRoute = routePath(c)
        if (config.getRoute) {
          try {
            const resolved = config.getRoute(c)
            if (typeof resolved === 'string' && resolved.length > 0) {
              finalRoute = resolved
            }
          } catch {
            // Ignore errors from the user-supplied route resolver and fall back to
            // the default pattern so the request still produces a clean span.
          }
        }
        span?.setAttribute(ATTR_HTTP_ROUTE, finalRoute)

        span?.updateName(spanName(c))
        // Convert duration to seconds as the time unit from performance.now() is in milliseconds
        const duration = (performance.now() - monotonicStartTime) / 1000

        requestDuration.record(duration, {
          ...stableAttrs,
          [ATTR_HTTP_ROUTE]: finalRoute,
          ...(status !== undefined && { [ATTR_HTTP_RESPONSE_STATUS_CODE]: status }),
          ...(errorType !== undefined && { [ATTR_ERROR_TYPE]: errorType }),
        })
      }
    }

    if (!tracer) {
      await runWithDeepestRouteIndex(c, next, (error, escaped) => {
        finalize(undefined, error, escaped)
      })
      return
    }

    return tracer.startActiveSpan(
      spanName(c),
      {
        kind: SpanKind.SERVER,
        startTime: config.getTime?.(),
        attributes: {
          ...stableAttrs,
          [ATTR_URL_FULL]: urlFull(c),
          [ATTR_HTTP_ROUTE]: routePath(c),
        },
      },
      parent,
      async (span) => {
        try {
          for (const [k, v] of Object.entries(deferredRequestHeaderAttributes)) {
            span.setAttribute(k, v)
          }
          await runWithDeepestRouteIndex(c, next, (error, escaped) => {
            finalize(span, error, escaped)
          })
        } finally {
          span.end(config.getTime?.())
        }
      }
    )
  })
}
