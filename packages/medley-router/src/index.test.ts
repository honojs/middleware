import { Hono } from 'hono'
import { MedleyRouter } from '.'

describe('Basic', () => {
  const app = new Hono({ router: new MedleyRouter() })

  app.get('/', (c) => c.text('Hello'))

  it('Should return a 200 response', async () => {
    const res = await app.request('/')
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
  })
})

describe('Method handling', () => {
  const app = new Hono({ router: new MedleyRouter() })

  app.get('/get', (c) => c.text('get'))
  app.post('/post', (c) => c.text('post'))
  app.all('/all', (c) => c.text('all'))

  it('Should return 404 when the path matches but the method is not registered', async () => {
    const res = await app.request('/post')
    expect(res.status).toBe(404)
  })

  it('Should still match a registered method', async () => {
    expect((await app.request('/get')).status).toBe(200)
    expect((await app.request('/post', { method: 'POST' })).status).toBe(200)
  })

  it('Should match app.all() for any method', async () => {
    const get = await app.request('/all')
    expect(get.status).toBe(200)
    expect(await get.text()).toBe('all')
    const post = await app.request('/all', { method: 'POST' })
    expect(post.status).toBe(200)
  })
})
