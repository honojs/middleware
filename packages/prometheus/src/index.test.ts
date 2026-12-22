import { Hono } from 'hono'
import type { Context, Next } from 'hono'
import { routePath } from 'hono/route'
import type { Histogram } from 'prom-client'
import { Registry } from 'prom-client'
import { prometheus } from './index'

describe('Prometheus middleware', () => {
  const app = new Hono()
  const registry = new Registry()

  app.use(
    '*',
    prometheus({
      registry,
    }).registerMetrics
  )

  app.get('/', (c) => c.text('hello'))
  app.get('/user/:id', (c) => c.text(c.req.param('id')))

  beforeEach(() => {
    registry.resetMetrics()
  })

  describe('configuration', () => {
    it('prefix - adds the provided prefix to the metric names', async () => {
      const app = new Hono()
      const registry = new Registry()

      app.use(
        '*',
        prometheus({
          registry,
          prefix: 'myprefix_',
        }).registerMetrics
      )

      expect(await registry.metrics()).toMatchInlineSnapshot(`
        "# HELP myprefix_http_request_duration_seconds Duration of HTTP requests in seconds
        # TYPE myprefix_http_request_duration_seconds histogram

        # HELP myprefix_http_requests_total Total number of HTTP requests
        # TYPE myprefix_http_requests_total counter
        "
      `)
    })

    it('customLabels - adds custom labels to metrics', async () => {
      const app = new Hono()
      const registry = new Registry()

      app.use(
        '*',
        prometheus({
          registry,
          metricOptions: {
            requestsTotal: {
              customLabels: {
                id: (c) => c.req.query('id') ?? 'unknown',
                contentType: (c) => c.res.headers.get('content-type') ?? 'unknown',
              },
            },
          },
        }).registerMetrics
      )

      app.get('/', (c) => c.text('hello'))

      await app.request('http://localhost/?id=123')

      expect(await registry.getSingleMetricAsString('http_requests_total')).toMatchInlineSnapshot(`
        "# HELP http_requests_total Total number of HTTP requests
        # TYPE http_requests_total counter
        http_requests_total{method="GET",route="/",status="200",ok="true",id="123",contentType="text/plain;charset=UTF-8"} 1"
      `)
    })
  })

  describe('metrics', () => {
    describe('http_requests_total', () => {
      it('increments the http_requests_total metric with the correct labels on successful responses', async () => {
        await app.request('http://localhost/')

        const { values } = await registry.getSingleMetric('http_requests_total')!.get()!

        expect(values).toEqual([
          {
            labels: {
              method: 'GET',
              route: '/',
              status: '200',
              ok: 'true',
            },
            value: 1,
          },
        ])
      })

      it('increments the http_requests_total metric with the correct labels on errors', async () => {
        await app.request('http://localhost/notfound')

        const { values } = await registry.getSingleMetric('http_requests_total')!.get()!

        expect(values).toEqual([
          {
            labels: {
              method: 'GET',
              route: '/*',
              status: '404',
              ok: 'false',
            },
            value: 1,
          },
        ])
      })
    })

    describe('http_requests_duration', () => {
      it('updates the http_requests_duration metric with the correct labels on successful responses', async () => {
        await app.request('http://localhost/')

        const { values } = await (registry.getSingleMetric(
          'http_request_duration_seconds'
        ) as Histogram)!.get()!

        const countMetric = values.find(
          (v) =>
            v.metricName === 'http_request_duration_seconds_count' &&
            v.labels.method === 'GET' &&
            v.labels.route === '/' &&
            v.labels.status === '200'
        )

        expect(countMetric?.value).toBe(1)
      })

      it('updates the http_requests_duration metric with the correct labels on errors', async () => {
        await app.request('http://localhost/notfound')

        const { values } = await (registry.getSingleMetric(
          'http_request_duration_seconds'
        ) as Histogram)!.get()!

        const countMetric = values.find(
          (v) =>
            v.metricName === 'http_request_duration_seconds_count' &&
            v.labels.method === 'GET' &&
            v.labels.route === '/*' &&
            v.labels.status === '404'
        )

        expect(countMetric?.value).toBe(1)
      })
    })
  })

  describe('route label on Hono v5', () => {
    // Hono v5 sets `c.req.routeIndex` back after `next()`. This does the same on v4.
    const restoreRouteIndex = async (c: Context, next: Next) => {
      const { routeIndex } = c.req
      try {
        await next()
      } finally {
        c.req.routeIndex = routeIndex
      }
    }

    const createApp = (customLabels?: Record<string, (c: Context) => string>) => {
      const app = new Hono()
      const registry = new Registry()
      const { registerMetrics } = prometheus({
        registry,
        metricOptions: { requestsTotal: { customLabels } },
      })
      app.use(registerMetrics)
      app.use(restoreRouteIndex)

      const getLabels = async () => {
        const metric = await registry.getSingleMetric('http_requests_total')?.get()
        return metric?.values.map(({ labels }) => labels)
      }
      return { app, getLabels }
    }

    it('uses the route of the handler', async () => {
      const { app, getLabels } = createApp()
      app.get('/user/:id', (c) => c.text('user'))

      await app.request('/user/1')

      expect(await getLabels()).toEqual([expect.objectContaining({ route: '/user/:id' })])
    })

    it('uses the route that responded, not a later one that also matches', async () => {
      const { app, getLabels } = createApp()
      app.get('/health', (c) => c.text('ok'))
      app.get('*', (c) => c.text('fallback'))

      await app.request('/health')

      expect(await getLabels()).toEqual([expect.objectContaining({ route: '/health' })])
    })

    it('uses the route of the handler that threw', async () => {
      const { app, getLabels } = createApp()
      app.onError((_, c) => c.text('error', 500))
      app.get('/error/:id', () => {
        throw new Error('error')
      })

      await app.request('/error/1')

      expect(await getLabels()).toEqual([
        expect.objectContaining({ route: '/error/:id', status: '500' }),
      ])
    })

    it('gives custom labels the params of the handler', async () => {
      const { app, getLabels } = createApp({ id: (c) => c.req.param('id') ?? 'unknown' })
      app.get('/user/:id', (c) => c.text('user'))

      await app.request('/user/1')

      expect(await getLabels()).toEqual([expect.objectContaining({ id: '1' })])
    })

    it('works when it is registered twice and leaves the route index as it was', async () => {
      const outer = new Registry()
      const inner = new Registry()
      const app = new Hono()
      let routeAfterNext: string | undefined
      app.use('/user/*', async (c: Context, next) => {
        await restoreRouteIndex(c, next)
        routeAfterNext = routePath(c)
      })
      app.use(prometheus({ registry: outer }).registerMetrics)
      app.use(restoreRouteIndex)
      app.use(prometheus({ registry: inner }).registerMetrics)
      app.use(restoreRouteIndex)
      app.get('/user/:id', (c) => c.text('user'))

      await app.request('/user/1')

      for (const registry of [outer, inner]) {
        expect(await registry.getSingleMetricAsString('http_requests_total')).toContain(
          'route="/user/:id"'
        )
      }
      expect(routeAfterNext).toBe('/user/*')
    })
  })

  describe('metrics endpoint', () => {
    it('returns the metrics in the prometheus string format on the /metrics endpoint', async () => {
      const app = new Hono()
      const registry = new Registry()

      const { printMetrics, registerMetrics } = prometheus({
        registry,
        metricOptions: {
          requestDuration: {
            disabled: true, // Disable duration metrics to make the test result more predictable
          },
        },
      })

      app.use('*', registerMetrics)
      app.get('/', (c) => c.text('hello'))
      app.get('/metrics', printMetrics)

      await app.request('http://localhost/')

      const response = await app.request('http://localhost/metrics')

      expect(await response.text()).toMatchInlineSnapshot(`
        "# HELP http_requests_total Total number of HTTP requests
        # TYPE http_requests_total counter
        http_requests_total{method="GET",route="/",status="200",ok="true"} 1
        "
      `)
    })
  })
})
