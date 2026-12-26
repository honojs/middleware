import { Hono } from 'hono'
import { SwaggerUI, swaggerUI } from '.'

describe('SwaggerUI Rendering', () => {
  const url = 'https://petstore3.swagger.io/api/v3/openapi.json'

  it('renders correctly with default UI version', () => {
    expect(SwaggerUI({ url }).toString()).toEqual(`
    <div>
      <div id="swagger-ui"></div>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist/swagger-ui.css" />
      <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist/swagger-ui-bundle.js" crossorigin="anonymous"></script>
      <script>
        window.onload = () => {
          window.ui = SwaggerUIBundle({
            dom_id: '#swagger-ui',url: "${url}",
          })
        }
      </script>
    </div>
  `)
  })

  it('renders correctly with specified UI version', () => {
    expect(SwaggerUI({ url, version: '5.0.0' }).toString()).toEqual(`
    <div>
      <div id="swagger-ui"></div>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.0.0/swagger-ui.css" />
      <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.0.0/swagger-ui-bundle.js" crossorigin="anonymous"></script>
      <script>
        window.onload = () => {
          window.ui = SwaggerUIBundle({
            dom_id: '#swagger-ui',url: "${url}",
          })
        }
      </script>
    </div>
  `)
  })

  it('use urls for configuration', () => {
    expect(
      SwaggerUI({
        urls: [
          {
            name: 'Petstore',
            url,
          },
        ],
      }).toString()
    ).toEqual(`
    <div>
      <div id="swagger-ui"></div>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist/swagger-ui.css" />
      <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist/swagger-ui-bundle.js" crossorigin="anonymous"></script><script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist/swagger-ui-standalone-preset.js" crossorigin="anonymous"></script>
      <script>
        window.onload = () => {
          window.ui = SwaggerUIBundle({
            dom_id: '#swagger-ui',urls: [{"name":"Petstore","url":"${url}"}],presets: [SwaggerUIBundle.presets.apis,SwaggerUIStandalonePreset],layout: "StandaloneLayout",
          })
        }
      </script>
    </div>
  `)
  })

  it('keeps user-provided presets and layout when using urls', () => {
    const html = SwaggerUI({
      urls: [{ name: 'Petstore', url }],
      presets: ['SwaggerUIStandalonePreset'],
      layout: 'BaseLayout',
    })
    expect(html).toContain('swagger-ui-standalone-preset.js')
    expect(html).toContain('presets: [SwaggerUIStandalonePreset]')
    expect(html).toContain('layout: "BaseLayout"')
    expect(html).not.toContain('StandaloneLayout')
  })

  it('does not load the standalone preset when only url is given', () => {
    const html = SwaggerUI({ url })
    expect(html).not.toContain('swagger-ui-standalone-preset.js')
    expect(html).not.toContain('presets:')
    expect(html).not.toContain('layout:')
  })

  it('renders correctly with custom UI', () => {
    expect(
      SwaggerUI({
        url,
        manuallySwaggerUIHtml: (asset) =>
          `
        <div>
          <div id="swagger-ui-manually"></div>
          ${asset.css.map((url) => `<link rel="stylesheet" href="${url}" />`)}
          ${asset.js.map((url) => `<script src="${url}" crossorigin="anonymous"></script>`)}
          <script>
            window.onload = () => {
              window.ui = SwaggerUIBundle({
                dom_id: '#swagger-ui-manually',
                url: "${url}",
              })
            }
          </script>
        </div>
      `.trim(),
      }).toString()
    ).toEqual(
      `
        <div>
          <div id="swagger-ui-manually"></div>
          <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist/swagger-ui.css" />
          <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist/swagger-ui-bundle.js" crossorigin="anonymous"></script>
          <script>
            window.onload = () => {
              window.ui = SwaggerUIBundle({
                dom_id: '#swagger-ui-manually',
                url: "${url}",
              })
            }
          </script>
        </div>
    `.trim()
    )
  })
})

describe('SwaggerUI Middleware', () => {
  let app: Hono

  beforeEach(() => {
    app = new Hono()
  })

  it('responds with status 200', async () => {
    app.get('/', swaggerUI({ url: 'https://petstore3.swagger.io/api/v3/openapi.json' }))

    const res = await app.request('/')
    expect(res.status).toBe(200)
  })

  it('collectly renders SwaggerUI with custom options', async () => {
    app.get(
      '/',
      swaggerUI({
        url: 'https://petstore3.swagger.io/api/v3/openapi.json',
        spec: {
          info: {
            title: 'Custom UI',
            version: '1.0.0',
          },
        },
        presets: ['SwaggerUIStandalonePreset', 'SwaggerUIBundle.presets.apis'],
        operationsSorter: '(a, b) => a.get("path").localeCompare(b.get("path"))',
      })
    )
    const res = await app.request('/')
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('https://petstore3.swagger.io/api/v3/openapi.json') // RENDER_TYPE.STRING
    expect(html).toContain('[SwaggerUIStandalonePreset,SwaggerUIBundle.presets.apis]') // RENDER_TYPE.STRING_ARRAY
    expect(html).toContain('(a, b) => a.get("path").localeCompare(b.get("path"))') // RENDER_TYPE.RAW
    expect(html).toContain('{"info":{"title":"Custom UI","version":"1.0.0"}}') // RENDER_TYPE.JSON_STRING
    expect(html).toContain('window.ui = SwaggerUIBundle({') // entry point of SwaggerUI
  })

  it('escapes the title', async () => {
    app.get(
      '/',
      swaggerUI({
        url: 'https://petstore3.swagger.io/api/v3/openapi.json',
        title: '</title><script>alert(1)</script>',
      })
    )

    const res = await app.request('/')
    const html = await res.text()
    expect(html).toContain('<title>&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title>')
    expect(html).not.toContain('<script>alert(1)</script>')
  })

  it('quotes and escapes string filter values in the inline script', async () => {
    app.get(
      '/',
      swaggerUI({
        url: 'https://petstore3.swagger.io/api/v3/openapi.json',
        filter: 'my tag </script><script>alert(1)</script>',
      })
    )

    const res = await app.request('/')
    const html = await res.text()
    expect(html).toContain(
      'filter: "my tag \\u003c/script\\u003e\\u003cscript\\u003ealert(1)\\u003c/script\\u003e"'
    )
    expect(html).not.toContain('<script>alert(1)</script>')
  })

  it('should handle baseUrl correctly', async () => {
    app.get(
      '/',
      swaggerUI({
        url: 'https://petstore3.swagger.io/api/v3/openapi.json',
        baseUrl: '/docs',
      })
    )

    const res = await app.request('/')
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('/docs/swagger-ui-dist/swagger-ui.css') // CSS URL should be correct
    expect(html).toContain('/docs/swagger-ui-dist/swagger-ui-bundle.js') // JS URL should be correct

    const res2 = await app.request('/')
    expect(res2.status).toBe(200)
    const html2 = await res2.text()
    expect(html2).toContain('/docs/swagger-ui-dist/swagger-ui.css') // CSS URL should be correct
    expect(html2).toContain('/docs/swagger-ui-dist/swagger-ui-bundle.js') // JS URL should be correct
  })
})
