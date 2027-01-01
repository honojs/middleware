import { SpanKind, SpanStatusCode } from '@opentelemetry/api'
import { hrTime, millisToHrTime, timeInputToHrTime } from '@opentelemetry/core'
import type {
  DataPoint,
  Histogram,
  MeterProvider,
  InMemoryMetricExporter,
  PeriodicExportingMetricReader,
} from '@opentelemetry/sdk-metrics'
import { InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base'
import { NodeTracerProvider } from '@opentelemetry/sdk-trace-node'
import {
  ATTR_HTTP_REQUEST_METHOD,
  ATTR_HTTP_RESPONSE_STATUS_CODE,
  ATTR_HTTP_ROUTE,
  ATTR_URL_FULL,
  ATTR_HTTP_REQUEST_HEADER,
  ATTR_HTTP_RESPONSE_HEADER,
  ATTR_ERROR_TYPE,
  ATTR_EXCEPTION_MESSAGE,
  ATTR_EXCEPTION_TYPE,
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
} from '@opentelemetry/semantic-conventions'
import type { Context } from 'hono'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { routePath } from 'hono/route'
import packageJson from '../package.json' with { type: 'json' }
import { createMockMeterProvider, createTestMeter, createTestTracer } from './test-utils'
import { httpInstrumentationMiddleware } from './index'

describe('OpenTelemetry middleware - Spans (combined)', () => {
  let app: Hono
  let memoryExporter: InMemorySpanExporter
  let tracerProvider: NodeTracerProvider
  let subapp: Hono

  beforeEach(() => {
    const { exporter, tracerProvider: provider } = createTestTracer()
    memoryExporter = exporter
    tracerProvider = provider
    memoryExporter.reset()

    app = new Hono()
    app.use(httpInstrumentationMiddleware({ tracerProvider }))
    app.get('/foo', (c) => c.text('foo'))
    app.post('/error', () => {
      throw new Error('error message')
    })

    subapp = new Hono()
    subapp.get('/hello', (c) => c.text('Hello from subapp!'))
    subapp.get('*', (c) => c.text('Fallthrough'))
    app.route('/subapp', subapp)
  })

  it('Should make a span', async () => {
    const response = await app.request('http://localhost/foo')
    assert.strictEqual(response.status, 200)
    const spans = memoryExporter.getFinishedSpans()
    assert.strictEqual(spans.length, 1)
    const [span] = spans
    assert.strictEqual(span.name, 'GET /foo')
    assert.strictEqual(span.kind, SpanKind.SERVER)
    assert.strictEqual(span.status.code, SpanStatusCode.UNSET)
    assert.strictEqual(span.attributes[ATTR_HTTP_REQUEST_METHOD], 'GET')
    assert.strictEqual(span.attributes[ATTR_URL_FULL], 'http://localhost/foo')
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/foo')
    assert.strictEqual(span.attributes[ATTR_HTTP_RESPONSE_STATUS_CODE], 200)
    assert.strictEqual(span.attributes[ATTR_ERROR_TYPE], undefined)
  })

  it('Should include serviceName and serviceVersion in span attributes', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        serviceName: 'test-service',
        serviceVersion: '1.2.3',
      })
    )
    app2.get('/foo', (c) => c.text('ok'))

    await app2.request('http://localhost/foo')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_SERVICE_NAME], 'test-service')
    assert.strictEqual(span.attributes[ATTR_SERVICE_VERSION], '1.2.3')
  })

  it('Should make a span with error (thrown)', async () => {
    await app.request('http://localhost/error', { method: 'POST' })
    const spans = memoryExporter.getFinishedSpans()
    assert.strictEqual(spans.length, 1)
    const [span] = spans
    assert.strictEqual(span.name, 'POST /error')
    assert.strictEqual(span.kind, SpanKind.SERVER)
    assert.strictEqual(span.status.code, SpanStatusCode.ERROR)
    assert.strictEqual(span.attributes[ATTR_HTTP_REQUEST_METHOD], 'POST')
    assert.strictEqual(span.attributes[ATTR_URL_FULL], 'http://localhost/error')
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/error')
    assert.strictEqual(span.attributes[ATTR_HTTP_RESPONSE_STATUS_CODE], 500)
    assert.strictEqual(span.attributes[ATTR_ERROR_TYPE], 'Error')
    assert.strictEqual(span.status.message, 'error message')
    const event = span.events.find((e) => e.name === 'exception') ?? span.events[0]

    assert.ok(event.attributes)
    const attrs = event.attributes
    assert.strictEqual(attrs[ATTR_EXCEPTION_TYPE], 'Error')
    assert.strictEqual(attrs[ATTR_EXCEPTION_MESSAGE], 'error message')
  })

  it('Should update the active span (parent span honored)', async () => {
    await tracerProvider.getTracer('test').startActiveSpan('existing span', async (parentSpan) => {
      await app.request('http://localhost/foo')
      parentSpan.end()
    })
    const spans = memoryExporter.getFinishedSpans()
    // Two spans: the HTTP span + parent span
    assert.strictEqual(spans.length, 2)
    const httpSpan = spans.find((s) => s.name === 'GET /foo')!
    assert.strictEqual(httpSpan.attributes[ATTR_HTTP_ROUTE], '/foo')
  })

  it('Should set the correct span name for subapp route', async () => {
    await app.request('http://localhost/subapp/hello')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.name, 'GET /subapp/hello')
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/subapp/hello')
  })

  it('Should capture specified request headers', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        captureRequestHeaders: ['Content-Type', 'X-Custom-Header'],
      })
    )
    app2.get('/foo', (c) => c.text('foo'))

    await app2.request('http://localhost/foo', {
      headers: {
        'Content-Type': 'application/json',
        'X-Custom-Header': 'custom-value',
        Authorization: 'Bearer secret-token',
      },
    })

    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(
      span.attributes[ATTR_HTTP_REQUEST_HEADER('content-type')],
      'application/json'
    )
    assert.strictEqual(span.attributes[ATTR_HTTP_REQUEST_HEADER('x-custom-header')], 'custom-value')
    assert.strictEqual(span.attributes[ATTR_HTTP_REQUEST_HEADER('authorization')], undefined)
  })

  it('Should capture specified response headers', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        captureResponseHeaders: ['Content-Type', 'X-Response-Header'],
      })
    )
    app2.get('/foo', (c) => {
      c.header('X-Response-Header', 'response-value')
      c.header('Set-Cookie', 'session=secret')
      return c.json({ message: 'test' })
    })

    await app2.request('http://localhost/foo')

    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(
      span.attributes[ATTR_HTTP_RESPONSE_HEADER('content-type')],
      'application/json'
    )
    assert.strictEqual(
      span.attributes[ATTR_HTTP_RESPONSE_HEADER('x-response-header')],
      'response-value'
    )
    assert.strictEqual(span.attributes[ATTR_HTTP_RESPONSE_HEADER('set-cookie')], undefined)
  })

  it('Should handle specified headers whether lowercased or not', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        captureRequestHeaders: ['Accept-Language', 'x-custom-header'],
        captureResponseHeaders: ['Cache-Control', 'x-response-header'],
      })
    )
    app2.get('/foo', (c) => {
      c.header('Cache-Control', 'no-cache')
      c.header('X-Response-Header', 'response-value')
      return c.text('foo')
    })

    await app2.request('http://localhost/foo', {
      headers: {
        'Accept-Language': 'en-US',
        'X-Custom-Header': 'custom-value',
      },
    })

    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_HTTP_REQUEST_HEADER('accept-language')], 'en-US')
    assert.strictEqual(span.attributes[ATTR_HTTP_REQUEST_HEADER('x-custom-header')], 'custom-value')
    assert.strictEqual(span.attributes[ATTR_HTTP_RESPONSE_HEADER('cache-control')], 'no-cache')
    assert.strictEqual(
      span.attributes[ATTR_HTTP_RESPONSE_HEADER('x-response-header')],
      'response-value'
    )
  })

  it('Should support custom time input (date, unixMilli, hrTime, performanceNow)', async () => {
    const mockDate = new Date()
    const mockUnixMilli = Date.now()
    const mockHrTime = hrTime()
    const mockPerformanceNow = performance.now()

    const app2 = new Hono()
    app2.get(
      '/date',
      httpInstrumentationMiddleware({
        tracerProvider,
        getTime: () => mockDate,
      }),
      (c) => c.json({})
    )
    app2.get(
      '/unix',
      httpInstrumentationMiddleware({
        tracerProvider,
        getTime: () => mockUnixMilli,
      }),
      (c) => c.json({})
    )
    app2.get(
      '/hrt',
      httpInstrumentationMiddleware({
        tracerProvider,
        getTime: () => mockHrTime,
      }),
      (c) => c.json({})
    )
    app2.get(
      '/perf',
      httpInstrumentationMiddleware({
        tracerProvider,
        getTime: () => mockPerformanceNow,
      }),
      (c) => c.json({})
    )

    await app2.request('http://localhost/date')
    await app2.request('http://localhost/unix')
    await app2.request('http://localhost/hrt')
    await app2.request('http://localhost/perf')

    const spans = memoryExporter.getFinishedSpans()
    const dateSpan = spans.find((s) => s.name === 'GET /date')!
    const unixSpan = spans.find((s) => s.name === 'GET /unix')!
    const hrSpan = spans.find((s) => s.name === 'GET /hrt')!
    const perfSpan = spans.find((s) => s.name === 'GET /perf')!

    assert.deepEqual(dateSpan.startTime, timeInputToHrTime(mockDate))
    assert.deepEqual(dateSpan.endTime, timeInputToHrTime(mockDate))
    assert.deepEqual(dateSpan.duration, millisToHrTime(0))

    assert.deepEqual(unixSpan.startTime, timeInputToHrTime(mockUnixMilli))
    assert.deepEqual(unixSpan.endTime, timeInputToHrTime(mockUnixMilli))
    assert.deepEqual(unixSpan.duration, millisToHrTime(0))

    assert.deepEqual(hrSpan.startTime, mockHrTime)
    assert.deepEqual(hrSpan.endTime, mockHrTime)
    assert.deepEqual(hrSpan.duration, millisToHrTime(0))

    assert.deepEqual(perfSpan.duration, millisToHrTime(0))
    assert.deepEqual(perfSpan.startTime, perfSpan.endTime)
  })

  it('Should mark span error for 5xx response status (no thrown exception)', async () => {
    const app2 = new Hono()
    app2.use(httpInstrumentationMiddleware({ tracerProvider }))
    app2.get('/boom', () => new Response('fail', { status: 503 }))
    await app2.request('http://localhost/boom')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_HTTP_RESPONSE_STATUS_CODE], 503)
    assert.strictEqual(span.status.code, SpanStatusCode.ERROR)
    assert.strictEqual(span.attributes[ATTR_ERROR_TYPE], '503')
    assert.strictEqual(span.events.length, 0)
  })

  it('Should leave the status unset and record no exception for a 4xx HTTPException', async () => {
    const app2 = new Hono()
    app2.use(httpInstrumentationMiddleware({ tracerProvider }))
    app2.get('/private', () => {
      throw new HTTPException(401, { message: 'unauthorized' })
    })
    const response = await app2.request('http://localhost/private')
    assert.strictEqual(response.status, 401)
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_HTTP_RESPONSE_STATUS_CODE], 401)
    assert.strictEqual(span.status.code, SpanStatusCode.UNSET)
    assert.strictEqual(span.attributes[ATTR_ERROR_TYPE], undefined)
    assert.strictEqual(span.events.length, 0)
  })

  // Hono only hands `Error` instances to `onError`, so any other thrown value
  // escapes through the middleware instead of becoming a 500 response.
  it('Should mark the span as an error when a non-Error value escapes the middleware', async () => {
    const app2 = new Hono()
    app2.use(httpInstrumentationMiddleware({ tracerProvider }))
    app2.get('/escape', () => {
      const boom: unknown = 'boom'
      throw boom
    })
    await expect(app2.request('http://localhost/escape')).rejects.toBe('boom')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.status.code, SpanStatusCode.ERROR)
    assert.strictEqual(span.attributes[ATTR_ERROR_TYPE], '_OTHER')
    assert.strictEqual(span.status.message, 'boom')
    // No response was sent, so there is no status code to report.
    assert.strictEqual(span.attributes[ATTR_HTTP_RESPONSE_STATUS_CODE], undefined)
    const exceptions = span.events.filter((e) => e.name === 'exception')
    assert.strictEqual(exceptions.length, 1)
    assert.strictEqual(exceptions[0].attributes?.[ATTR_EXCEPTION_MESSAGE], 'boom')
  })

  it('Should set error.type to the exception class for a 5xx HTTPException', async () => {
    const app2 = new Hono()
    app2.use(httpInstrumentationMiddleware({ tracerProvider }))
    app2.get('/down', () => {
      throw new HTTPException(503, { message: 'down' })
    })
    await app2.request('http://localhost/down')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.status.code, SpanStatusCode.ERROR)
    assert.strictEqual(span.attributes[ATTR_ERROR_TYPE], 'HTTPException')
    assert.strictEqual(span.events.filter((e) => e.name === 'exception').length, 1)
  })

  it('Should respect spanNameFactory override', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        spanNameFactory: (c: Context) => `custom ${c.req.method}`,
      })
    )
    app2.get('/foo', (c) => c.text('x'))
    await app2.request('http://localhost/foo')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.name, 'custom GET')
  })

  it('Should not create spans when disableTracing is true', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        disableTracing: true,
      })
    )
    app2.get('/foo', (c) => c.text('ok'))
    await app2.request('http://localhost/foo')
    const spans = memoryExporter.getFinishedSpans()
    assert.strictEqual(spans.length, 0)
  })

  // Regression tests for https://github.com/honojs/middleware/issues/1914 - a downstream
  // adapter (such as an RPC layer) can now expose a resolved operation name via the
  // `getRoute` config callback, and the span's `http.route` attribute reflects that
  // value at finalize time instead of being overwritten with the Hono route pattern.
  it('Should use getRoute return value for the span http.route attribute', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        getRoute: (c: Context) => c.get('rpc.route' as never) as string | undefined,
      })
    )
    app2.get('/rpc/*', (c) => {
      c.set('rpc.route' as never, '/rpc/user/getProfile' as never)
      return c.text('ok')
    })
    await app2.request('http://localhost/rpc/user/getProfile')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/rpc/user/getProfile')
  })

  it('Should fall back to routePath(c) when getRoute returns undefined', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        getRoute: () => undefined,
      })
    )
    app2.get('/rpc/*', (c) => c.text('ok'))
    await app2.request('http://localhost/rpc/user/getProfile')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/rpc/*')
  })

  it('Should fall back to routePath(c) when getRoute returns an empty string', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        getRoute: () => '',
      })
    )
    app2.get('/rpc/*', (c) => c.text('ok'))
    await app2.request('http://localhost/rpc/user/getProfile')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/rpc/*')
  })

  it('Should fall back to routePath(c) when getRoute throws', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        getRoute: () => {
          throw new Error('boom')
        },
      })
    )
    app2.get('/rpc/*', (c) => c.text('ok'))
    await app2.request('http://localhost/rpc/user/getProfile')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/rpc/*')
  })

  // The `url.full` attribute is set when the span starts, so a `getUrlFull` config
  // callback lets callers drop query strings or path identifiers before they
  // reach the tracing backend.
  it('Should use getUrlFull return value for the span url.full attribute', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        getUrlFull: (c: Context) => {
          const url = new URL(c.req.url)
          return `${url.origin}${url.pathname}`
        },
      })
    )
    app2.get('/reset', (c) => c.text('ok'))
    await app2.request('http://localhost/reset?token=secret')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_URL_FULL], 'http://localhost/reset')
  })

  it('Should fall back to the request URL when getUrlFull returns undefined', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        getUrlFull: () => undefined,
      })
    )
    app2.get('/foo', (c) => c.text('ok'))
    await app2.request('http://localhost/foo?a=1')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_URL_FULL], 'http://localhost/foo?a=1')
  })

  it('Should fall back to the request URL when getUrlFull returns an empty string', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        getUrlFull: () => '',
      })
    )
    app2.get('/foo', (c) => c.text('ok'))
    await app2.request('http://localhost/foo?a=1')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_URL_FULL], 'http://localhost/foo?a=1')
  })

  it('Should fall back to the request URL when getUrlFull throws', async () => {
    const app2 = new Hono()
    app2.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        getUrlFull: () => {
          throw new Error('boom')
        },
      })
    )
    app2.get('/foo', (c) => c.text('ok'))
    await app2.request('http://localhost/foo?a=1')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.attributes[ATTR_URL_FULL], 'http://localhost/foo?a=1')
  })
})

describe('OpenTelemetry middleware - Metrics (combined)', () => {
  let memoryMetricExporter: InMemoryMetricExporter
  let meterProvider: MeterProvider
  let metricReader: PeriodicExportingMetricReader

  beforeEach(() => {
    const { meterProvider: provider, exporter, reader } = createTestMeter()
    memoryMetricExporter = exporter
    metricReader = reader
    meterProvider = provider
  })

  afterEach(async () => {
    await meterProvider.shutdown()
  })

  it('Should record request duration histogram for a basic request', async () => {
    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ meterProvider }))
    app.get('/metrics-test', (c) => c.text('success'))

    await app.request('http://localhost/metrics-test')
    await metricReader.forceFlush()

    const resourceMetrics = memoryMetricExporter.getMetrics()
    assert.ok(resourceMetrics.length > 0)
    const metrics = resourceMetrics[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    assert.strictEqual(durationMetric.descriptor.unit, 's')
    const dps = durationMetric.dataPoints as DataPoint<Histogram>[]
    assert.strictEqual(dps.length, 1)
    const dp = dps[0]
    assert.strictEqual(dp.attributes['http.request.method'], 'GET')
    assert.strictEqual(dp.attributes['http.route'], '/metrics-test')
    if (dp.attributes['http.response.status_code']) {
      assert.strictEqual(dp.attributes['http.response.status_code'], 200)
    }
    assert.deepStrictEqual(
      dp.value.buckets.boundaries,
      [0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1, 2.5, 5, 7.5, 10]
    )
  })

  it('Correctly records request duration metric as seconds (regression test for issue #1759)', async () => {
    // verifies that we do not create another duration conversion regression (https://github.com/honojs/middleware/issues/1759)
    const app = new Hono()
    vi.spyOn(performance, 'now').mockImplementationOnce(() => 1000)
    vi.spyOn(performance, 'now').mockImplementationOnce(() => 1015)
    app.use(httpInstrumentationMiddleware({ meterProvider }))
    app.get('/metrics-test', (c) => c.text('success'))

    await app.request('http://localhost/metrics-test')
    await metricReader.forceFlush()

    const resourceMetrics = memoryMetricExporter.getMetrics()
    const metrics = resourceMetrics[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    const dps = durationMetric.dataPoints
    const dp = dps[0] as DataPoint<Histogram>
    assert.strictEqual(dp.value.max, 0.015)
  })

  it('Should include serviceName and serviceVersion in metric attributes', async () => {
    const app = new Hono()
    app.use(
      httpInstrumentationMiddleware({
        meterProvider,
        serviceName: 'test-service',
        serviceVersion: '1.2.3',
      })
    )
    app.get('/metrics-with-service', (c) => c.text('success'))

    await app.request('http://localhost/metrics-with-service')
    await metricReader.forceFlush()

    const resourceMetrics = memoryMetricExporter.getMetrics()
    assert.ok(resourceMetrics.length > 0)
    const metrics = resourceMetrics[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    const dp = durationMetric.dataPoints.find(
      (dp) => dp.attributes['http.route'] === '/metrics-with-service'
    )
    assert.ok(dp)
    assert.strictEqual(dp.attributes['service.name'], 'test-service')
    assert.strictEqual(dp.attributes['service.version'], '1.2.3')
  })

  it('Should record metrics for different HTTP methods and status codes', async () => {
    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ meterProvider }))
    app.get('/success', (c) => c.text('success'))
    app.post('/created', (c) => c.text('created', 201))
    app.get('/not-found', (c) => c.text('not found', 404))

    await app.request('http://localhost/success')
    await app.request('http://localhost/success')
    await app.request('http://localhost/created', { method: 'POST' })
    await app.request('http://localhost/not-found')

    await metricReader.forceFlush()

    const resourceMetrics = memoryMetricExporter.getMetrics()
    const metrics = resourceMetrics[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    const combos = durationMetric.dataPoints.map(
      (dp) =>
        `${dp.attributes['http.request.method']}:${dp.attributes['http.route']}:${dp.attributes['http.response.status_code']}`
    )
    assert.ok(new Set(combos).size >= 3)
  })

  it('Should record metrics for error responses (500)', async () => {
    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ meterProvider }))
    app.post('/error', () => {
      throw new Error('test error')
    })

    try {
      await app.request('http://localhost/error', { method: 'POST' })
    } catch {
      // ignore
    }
    await metricReader.forceFlush()

    const resourceMetrics = memoryMetricExporter.getMetrics()
    const metrics = resourceMetrics[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    const dp = durationMetric.dataPoints.find((dp) => dp.attributes['http.route'] === '/error')!
    assert.strictEqual(dp.attributes['http.request.method'], 'POST')
    // Status code is not currently recorded in metric attributes by the instrumentation; allow absence compared to previous OTEL middleware
  })

  it('Should work with both tracer and meter providers', async () => {
    const memorySpanExporter = new InMemorySpanExporter()
    const spanProcessor = new SimpleSpanProcessor(memorySpanExporter)
    const tracerProvider = new NodeTracerProvider({
      spanProcessors: [spanProcessor],
    })

    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ tracerProvider, meterProvider }))
    app.get('/both', (c) => c.text('success'))

    memorySpanExporter.reset()
    await app.request('http://localhost/both')

    const spans = memorySpanExporter.getFinishedSpans()
    assert.strictEqual(spans.length, 1)
    assert.strictEqual(spans[0].name, 'GET /both')

    await metricReader.forceFlush()
    const resourceMetrics = memoryMetricExporter.getMetrics()
    const metrics = resourceMetrics[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    const histogramDp = durationMetric.dataPoints.find(
      (dp) => dp.attributes['http.route'] === '/both'
    ) as DataPoint<Histogram>
    assert.ok(histogramDp.value)
  })

  it('Should not crash without meter provider', async () => {
    const app = new Hono()
    app.use(httpInstrumentationMiddleware({}))
    app.get('/no-metrics', (c) => c.text('success'))
    const response = await app.request('http://localhost/no-metrics')
    assert.strictEqual(response.status, 200)
  })

  it('Should record metrics for subapp routes', async () => {
    const app = new Hono()
    const sub = new Hono()
    sub.get('/nested', (c) => c.text('nested'))
    app.use(httpInstrumentationMiddleware({ meterProvider }))
    app.route('/api', sub)

    await app.request('http://localhost/api/nested')
    await metricReader.forceFlush()

    const resourceMetrics = memoryMetricExporter.getMetrics()
    const metrics = resourceMetrics[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    const dp = durationMetric!.dataPoints.find(
      (dp) => dp.attributes['http.route'] === '/api/nested'
    )
    assert.ok(dp)
  })

  it('Active requests UpDownCounter increments and decrements with identical attributes', async () => {
    const adds: { value: number; attrs: Record<string, unknown> }[] = []
    const mockMeterProvider = createMockMeterProvider({
      createUpDownCounter: () => ({
        add(value: number, attrs?: Record<string, unknown>) {
          adds.push({ value, attrs: attrs ?? {} })
        },
      }),
    })

    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ meterProvider: mockMeterProvider }))
    app.get('/inflight', (c) => c.text('ok'))

    await app.request('http://localhost/inflight')

    assert.strictEqual(adds.length, 2)
    assert.deepEqual(
      adds.map((a) => a.value),
      [1, -1]
    )
    assert.deepEqual(adds[0].attrs, adds[1].attrs)
    assert.strictEqual(adds[0].attrs['http.request.method'], 'GET')
  })

  it('Should not track active requests when captureActiveRequests is false', async () => {
    const adds: { value: number; attrs: Record<string, unknown> }[] = []
    const mockMeterProvider = createMockMeterProvider({
      createUpDownCounter: () => ({
        add(value: number, attrs?: Record<string, unknown>) {
          adds.push({ value, attrs: attrs ?? {} })
        },
      }),
    })

    const app = new Hono()
    app.use(
      httpInstrumentationMiddleware({
        meterProvider: mockMeterProvider,
        captureActiveRequests: false,
      })
    )
    app.get('/no-active-tracking', (c) => c.text('ok'))

    await app.request('http://localhost/no-active-tracking')

    assert.strictEqual(adds.length, 0)
  })

  // Regression test for https://github.com/honojs/middleware/issues/1914 - the resolved
  // route from `getRoute` must also be applied to the `http.server.request.duration`
  // histogram, so per-operation latency is not collapsed into the Hono pattern bucket.
  it('Should use getRoute return value for the request duration metric http.route attribute', async () => {
    const app = new Hono()
    app.use(
      httpInstrumentationMiddleware({
        meterProvider: meterProvider as unknown as MeterProvider,
        getRoute: (c: Context) => c.get('rpc.route' as never) as string | undefined,
      })
    )
    app.get('/rpc/*', (c) => {
      c.set('rpc.route' as never, '/rpc/user/getProfile' as never)
      return c.text('ok')
    })
    await app.request('http://localhost/rpc/user/getProfile')
    await metricReader.forceFlush()

    const resourceMetrics = memoryMetricExporter.getMetrics()
    assert.ok(resourceMetrics.length > 0)
    const metrics = resourceMetrics[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    const dps = durationMetric.dataPoints as DataPoint<Histogram>[]
    const dp = dps.find((d) => d.attributes['http.route'] === '/rpc/user/getProfile')
    assert.ok(dp, 'expected a data point keyed by the resolved RPC route')
    assert.strictEqual(dp.attributes['http.route'], '/rpc/user/getProfile')
    assert.strictEqual(dp.attributes['http.request.method'], 'GET')
    assert.strictEqual(dp.attributes['http.response.status_code'], 200)
  })

  it('Should report the meter version and the active requests unit', async () => {
    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ meterProvider }))
    app.get('/foo', (c) => c.text('ok'))
    await app.request('http://localhost/foo')
    await metricReader.forceFlush()

    const [scopeMetrics] = memoryMetricExporter.getMetrics()[0].scopeMetrics
    assert.strictEqual(scopeMetrics.scope.name, packageJson.name)
    assert.strictEqual(scopeMetrics.scope.version, packageJson.version)
    const active = scopeMetrics.metrics.find(
      (m) => m.descriptor.name === 'http.server.active_requests'
    )
    assert.ok(active)
    assert.strictEqual(active.descriptor.unit, '{request}')
  })

  it('Should set error.type on the duration metric when a non-Error value escapes', async () => {
    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ meterProvider, disableTracing: true }))
    app.get('/escape', () => {
      const boom: unknown = 'boom'
      throw boom
    })
    await expect(app.request('http://localhost/escape')).rejects.toBe('boom')
    await metricReader.forceFlush()

    const metrics = memoryMetricExporter.getMetrics()[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    const dp = durationMetric.dataPoints.find((d) => d.attributes['http.route'] === '/escape')
    assert.strictEqual(dp?.attributes['error.type'], '_OTHER')
    assert.strictEqual(dp?.attributes['http.response.status_code'], undefined)
  })

  it('Should set error.type on the duration metric only for failed requests', async () => {
    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ meterProvider, disableTracing: true }))
    app.get('/error', () => {
      throw new TypeError('bad')
    })
    app.get('/unavailable', (c) => c.text('down', 503))
    app.get('/denied', () => {
      throw new HTTPException(403)
    })
    await app.request('http://localhost/error')
    await app.request('http://localhost/unavailable')
    await app.request('http://localhost/denied')
    await metricReader.forceFlush()

    const metrics = memoryMetricExporter.getMetrics()[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    const errorType = (route: string) =>
      durationMetric.dataPoints.find((dp) => dp.attributes['http.route'] === route)?.attributes[
        'error.type'
      ]
    assert.strictEqual(errorType('/error'), 'TypeError')
    assert.strictEqual(errorType('/unavailable'), '503')
    assert.strictEqual(errorType('/denied'), undefined)
  })
})

describe('OpenTelemetry middleware - Route tracking when routeIndex is restored (Hono v5)', () => {
  let memoryExporter: InMemorySpanExporter
  let tracerProvider: NodeTracerProvider
  let memoryMetricExporter: InMemoryMetricExporter
  let meterProvider: MeterProvider
  let metricReader: PeriodicExportingMetricReader

  // Hono v5 compose restores `c.req.routeIndex` to the middleware's own index
  // once `await next()` settles. Installing this middleware right after
  // `httpInstrumentationMiddleware` reproduces that behavior under Hono v4 as well.
  const restoreRouteIndexAfterNext = async (c: Context, next: () => Promise<void>) => {
    const saved = c.req.routeIndex
    try {
      await next()
    } finally {
      c.req.routeIndex = saved
    }
  }

  beforeEach(() => {
    const tracerSetup = createTestTracer()
    memoryExporter = tracerSetup.exporter
    tracerProvider = tracerSetup.tracerProvider

    const meterSetup = createTestMeter()
    memoryMetricExporter = meterSetup.exporter
    meterProvider = meterSetup.meterProvider
    metricReader = meterSetup.reader
  })

  afterEach(async () => {
    await meterProvider.shutdown()
  })

  it('Should report the matched route for spans and metrics when routeIndex is restored after next()', async () => {
    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ tracerProvider, meterProvider }))
    app.use(restoreRouteIndexAfterNext)
    app.get('/items/:id', (c) => c.text('ok'))

    const res = await app.request('http://localhost/items/42')
    assert.strictEqual(res.status, 200)

    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.name, 'GET /items/:id')
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/items/:id')

    await metricReader.forceFlush()
    const metrics = memoryMetricExporter.getMetrics()[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    const dp = durationMetric.dataPoints.find((d) => d.attributes['http.route'] === '/items/:id')
    assert.ok(dp)
  })

  it('Should report the matched route for metrics when disableTracing is true and routeIndex is restored', async () => {
    const routes: unknown[] = []
    const mockMeterProvider = createMockMeterProvider({
      createHistogram: () => ({
        record(_value: number, attrs?: Record<string, unknown>) {
          routes.push(attrs?.['http.route'])
        },
      }),
    })

    const app = new Hono()
    app.use(
      httpInstrumentationMiddleware({
        meterProvider: mockMeterProvider,
        disableTracing: true,
      })
    )
    app.use(restoreRouteIndexAfterNext)
    app.get('/items/:id', (c) => c.text('ok'))

    await app.request('http://localhost/items/1')
    assert.deepStrictEqual(routes, ['/items/:id'])
  })

  it('Should report the responding route rather than a trailing catch-all middleware', async () => {
    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ tracerProvider, meterProvider }))
    app.use(restoreRouteIndexAfterNext)
    app.get('/health', (c) => c.text('ok'))
    app.use('*', async (_c, next) => {
      await next()
    })
    app.get('/api/items/:id', (c) => c.text('item'))

    await app.request('http://localhost/health')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.name, 'GET /health')
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/health')

    await metricReader.forceFlush()
    const metrics = memoryMetricExporter.getMetrics()[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    assert.strictEqual(durationMetric.dataPoints[0].attributes['http.route'], '/health')
  })

  it('Should report the short-circuiting middleware route instead of an unreached downstream route', async () => {
    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ tracerProvider }))
    app.use(restoreRouteIndexAfterNext)
    app.use('/api/*', (c) => Promise.resolve(c.text('unauthorized', 401)))
    app.get('/api/items/:id', (c) => c.text('item'))

    const res = await app.request('http://localhost/api/items/1')
    assert.strictEqual(res.status, 401)
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.name, 'GET /api/*')
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/api/*')
  })

  it('Should expose the deepest route to spanNameFactory and getRoute during finalize', async () => {
    const app = new Hono()
    app.use(
      httpInstrumentationMiddleware({
        tracerProvider,
        spanNameFactory: (c) => `${c.req.method} ${routePath(c)} id=${c.req.param('id') ?? ''}`,
        getRoute: (c) => `${routePath(c)}#${c.req.param('id') ?? ''}`,
      })
    )
    app.use(restoreRouteIndexAfterNext)
    app.get('/items/:id', (c) => c.text('ok'))

    await app.request('http://localhost/items/99')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.name, 'GET /items/:id id=99')
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/items/:id#99')
  })

  it('Should still report the failing route when an error escapes and routeIndex is restored', async () => {
    const app = new Hono()
    app.use(httpInstrumentationMiddleware({ tracerProvider, meterProvider }))
    app.use(restoreRouteIndexAfterNext)
    app.get('/escape', () => {
      const boom: unknown = 'boom'
      throw boom
    })

    await expect(app.request('http://localhost/escape')).rejects.toBe('boom')
    const [span] = memoryExporter.getFinishedSpans()
    assert.strictEqual(span.name, 'GET /escape')
    assert.strictEqual(span.attributes[ATTR_HTTP_ROUTE], '/escape')

    await metricReader.forceFlush()
    const metrics = memoryMetricExporter.getMetrics()[0].scopeMetrics[0].metrics
    const durationMetric = metrics.find((m) => m.descriptor.name === 'http.server.request.duration')
    assert.ok(durationMetric)
    assert.strictEqual(durationMetric.dataPoints[0].attributes['http.route'], '/escape')
  })

  it('Should restore the original routeIndex property descriptor after the middleware finishes', async () => {
    const app = new Hono()
    let outerRouteAfterNext: string | undefined
    let ownDescriptorAfterNext: PropertyDescriptor | undefined

    app.use('*', async (c: Context, next) => {
      const saved = c.req.routeIndex
      try {
        await next()
      } finally {
        c.req.routeIndex = saved
      }
      outerRouteAfterNext = routePath(c)
      ownDescriptorAfterNext = Object.getOwnPropertyDescriptor(c.req, 'routeIndex')
    })
    app.use(httpInstrumentationMiddleware({ tracerProvider }))
    app.use(restoreRouteIndexAfterNext)
    app.get('/items/:id', (c) => c.text('ok'))

    await app.request('http://localhost/items/1')
    assert.strictEqual(outerRouteAfterNext, '/*')
    assert.strictEqual('get' in (ownDescriptorAfterNext ?? {}), false)
    assert.strictEqual(ownDescriptorAfterNext?.value, 0)
  })
})
