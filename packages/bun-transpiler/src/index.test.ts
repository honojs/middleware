import { Hono } from 'hono'
import { serveStatic } from 'hono/bun'
import { bunTranspiler } from '.'

const HOST = 'http://localhost'

const TS = 'const add = (a: number, b: number): number => a + b'
const TS_TRANSPILED = 'const add=(a,b)=>a+b;'
const TSX = 'const element = <h1>hello world</h1>'
const TSX_TRANSPILED =
  'const element=jsxDEV("h1",{children:"hello world"},undefined,false,undefined,this);'
const BAD = 'function { !!! !@#$ add(a: INT) return a + b + c; }'

describe('Bun Transpiler middleware', () => {
  const app = new Hono()

  app.use('*', bunTranspiler())

  app.get('/script.js', (c) => c.text(TS)) // Serve TS to test if it gets transpiled
  app.get('/script.ts', (c) => c.text(TS))
  app.get('/script.tsx', (c) => c.text(TSX))
  app.get('/bad.ts', (c) => c.text(BAD))
  app.get('/forbidden.ts', (c) => c.text('Forbidden', 403))
  app.get('/not-modified.ts', (c) => c.body(null, 304))

  // serve middleware script to test compliance with serveStatic
  app.get('/index.ts', serveStatic({ root: import.meta.dirname }))

  it('Should ignore non typescript content paths', async () => {
    const res = await app.request(`${HOST}/script.js`)
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(TS)
  })

  it('Should transpile typescript', async () => {
    const res = await app.request(`${HOST}/script.ts`)
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(TS_TRANSPILED)
    expect(res.headers.get('content-type')).toBe('application/javascript')
  })

  it('Should transpile TSX', async () => {
    const res = await app.request(`${HOST}/script.tsx`)
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe(TSX_TRANSPILED)
    expect(res.headers.get('content-type')).toBe('application/javascript')
  })

  it('Should return error on badly formed typescript', async () => {
    const res = await app.request(`${HOST}/bad.ts`)
    expect(res).not.toBeNull()
    expect(res.status).toBe(500)
    expect(await res.text()).toBe('Parse error')
    expect(res.headers.get('content-type')).toBe('text/plain')
  })

  it('Should apply headers when serveStatic is used', async () => {
    const res = await app.request(`${HOST}/index.ts`)
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/javascript')
  })

  it.each([
    ['/missing.ts', 404, '404 Not Found'],
    ['/forbidden.ts', 403, 'Forbidden'],
    ['/not-modified.ts', 304, ''],
  ])('Should leave the unsuccessful response of %s as it is', async (path, status, body) => {
    const res = await app.request(`${HOST}${path}`)
    expect(res.status).toBe(status)
    expect(await res.text()).toBe(body)
  })
})
