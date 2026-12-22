import { Hono } from 'hono'
import { swaggerEditor } from '.'

describe('Swagger Editor Middleware', () => {
  let app: Hono

  beforeEach(() => {
    app = new Hono()
  })

  it('responds with status 200', async () => {
    app.get('/swagger-editor', swaggerEditor())

    const res = await app.request('/swagger-editor')
    expect(res.status).toBe(200)
  })

  it('should contents shown', async () => {
    app.get(
      '/swagger-editor',
      swaggerEditor({
        url: 'https://petstore3.swagger.io/api/v3/openapi.json',
      })
    )

    const res = await app.request('/swagger-editor')
    const html = await res.text()

    expect(html).toContain('https://petstore3.swagger.io/api/v3/openapi.json')
    expect(html).toContain('https://cdn.jsdelivr.net/npm/swagger-editor-dist')
  })

  it('loads the requested version of swagger-editor-dist', async () => {
    app.get('/swagger-editor', swaggerEditor({ version: '4.10.0' }))

    const res = await app.request('/swagger-editor')
    const html = await res.text()

    expect(html).toContain(
      'https://cdn.jsdelivr.net/npm/swagger-editor-dist@4.10.0/swagger-editor-bundle.js'
    )
    expect(html).not.toContain('swagger-editor-dist@4.13.1')
    expect(html).not.toContain('version:')
  })

  it('accepts a version range or tag', async () => {
    app.get('/swagger-editor', swaggerEditor({ version: '^4.10.0' }))

    const res = await app.request('/swagger-editor')
    const html = await res.text()

    expect(html).toContain(
      'https://cdn.jsdelivr.net/npm/swagger-editor-dist@^4.10.0/swagger-editor-bundle.js'
    )
  })

  it('rejects a version that is not a version, range or tag', () => {
    expect(() => swaggerEditor({ version: '"><script>alert(1)</script>' })).toThrow(
      'Invalid version'
    )
    expect(() => swaggerEditor({ version: '1/../other-package@1.0.0' })).toThrow('Invalid version')
  })

  it('does not modify the options object passed in', async () => {
    const options = { version: '4.10.0', url: '/doc' }
    app.get('/swagger-editor', swaggerEditor(options))

    const res = await app.request('/swagger-editor')
    const html = await res.text()

    expect(html).toContain('layout:"StandaloneLayout"')
    expect(options).toEqual({ version: '4.10.0', url: '/doc' })
  })
})
