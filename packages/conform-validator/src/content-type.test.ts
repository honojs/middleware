import { parseWithZod } from '@conform-to/zod/v4'
import { Hono } from 'hono'
import * as z from 'zod'
import { conformValidator } from '.'

describe('Content-Type with parameters', () => {
  const app = new Hono()
  app.post(
    '/required',
    conformValidator((formData) =>
      parseWithZod(formData, { schema: z.object({ name: z.string() }) })
    ),
    (c) => c.json({ name: c.req.valid('form').value.name })
  )

  it.each([
    'application/x-www-form-urlencoded; charset=UTF-8',
    'application/x-www-form-urlencoded;charset=UTF-8',
    'Application/X-WWW-Form-Urlencoded',
  ])('reads a urlencoded body sent with %s', async (contentType) => {
    const res = await app.request('/required', {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: 'name=Space+Cat',
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ name: 'Space Cat' })
  })

  it('reads a multipart body sent with a quoted boundary', async () => {
    const body =
      '--abc\r\nContent-Disposition: form-data; name="name"\r\n\r\nSpace Cat\r\n--abc--\r\n'
    const res = await app.request('/required', {
      method: 'POST',
      headers: { 'Content-Type': 'multipart/form-data; boundary="abc"' },
      body,
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ name: 'Space Cat' })
  })
})
