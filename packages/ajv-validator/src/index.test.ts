import type { JSONSchemaType, ErrorObject } from 'ajv'
import { Hono } from 'hono'
import type { ExtractSchema } from 'hono/types'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { Equal, Expect } from 'hono/utils/types'
import { ajvValidator } from '.'

describe('Basic', () => {
  const app = new Hono()

  const schema: JSONSchemaType<{ name: string; age: number }> = {
    type: 'object',
    properties: {
      name: { type: 'string' },
      age: { type: 'number' },
    },
    required: ['name', 'age'],
    additionalProperties: false,
  }

  const route = app.post('/author', ajvValidator('json', schema), (c) => {
    const data = c.req.valid('json')
    return c.json({
      success: true,
      message: `${data.name} is ${data.age}`,
    })
  })

  type Actual = ExtractSchema<typeof route>
  type Expected = {
    '/author': {
      $post: {
        input: {
          json: {
            name: string
            age: number
          }
        }
        output: {
          success: true
          message: string
        }
        outputFormat: 'json'
        status: ContentfulStatusCode
      }
    }
  }

  type verify = Expect<Equal<Expected, Actual>>

  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/author', {
      body: JSON.stringify({
        name: 'Superman',
        age: 20,
      }),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      success: true,
      message: 'Superman is 20',
    })
  })

  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/author', {
      body: JSON.stringify({
        name: 'Superman',
        age: '20',
      }),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)
    const data = (await res.json()) as { success: boolean }
    expect(data.success).toBe(false)
  })
})

describe('With Hook', () => {
  const app = new Hono()

  const schema: JSONSchemaType<{ id: number; title: string }> = {
    type: 'object',
    properties: {
      id: { type: 'number' },
      title: { type: 'string' },
    },
    required: ['id', 'title'],
    additionalProperties: false,
  }

  app
    .post(
      '/post',
      ajvValidator('json', schema, (result, c) => {
        if (!result.success) {
          return c.text('Invalid!', 400)
        }
        const data = result.data
        return c.text(`${data.id} is valid!`)
      }),
      (c) => {
        const data = c.req.valid('json')
        return c.json({
          success: true,
          message: `${data.id} is ${data.title}`,
        })
      }
    )
    .post(
      '/errorTest',
      ajvValidator('json', schema, (result, c) => {
        return c.json(result, 400)
      }),
      (c) => {
        const data = c.req.valid('json')
        return c.json({
          success: true,
          message: `${data.id} is ${data.title}`,
        })
      }
    )

  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/post', {
      body: JSON.stringify({
        id: 123,
        title: 'Hello',
      }),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('123 is valid!')
  })

  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/post', {
      body: JSON.stringify({
        id: '123',
        title: 'Hello',
      }),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)
  })

  it('Should return 400 response and error array', async () => {
    const req = new Request('http://localhost/errorTest', {
      body: JSON.stringify({
        id: 123,
      }),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)

    const { errors, success } = (await res.json()) as {
      success: boolean
      errors: ErrorObject[]
    }
    expect(success).toBe(false)
    expect(Array.isArray(errors)).toBe(true)
    expect(
      errors.map((e: ErrorObject) => ({
        keyword: e.keyword,
        instancePath: e.instancePath,
        message: e.message,
      }))
    ).toEqual([
      {
        keyword: 'required',
        instancePath: '',
        message: "must have required property 'title'",
      },
    ])
  })
})

describe('Async hook', () => {
  const schema: JSONSchemaType<{ id: number; title: string }> = {
    type: 'object',
    properties: {
      id: { type: 'number' },
      title: { type: 'string' },
    },
    required: ['id', 'title'],
    additionalProperties: false,
  }
  const request = (body: unknown) =>
    new Request('http://localhost/post', {
      body: JSON.stringify(body),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    })

  it('Should reject invalid input when an async hook returns nothing', async () => {
    const app = new Hono()
    app.post(
      '/post',
      ajvValidator('json', schema, async () => {
        await Promise.resolve() // audit only, relies on the default 400 response
      }),
      (c) => c.json({ data: c.req.valid('json') })
    )
    const res = await app.request(request({ id: '123', title: 'Hello' }))
    expect(res.status).toBe(400)
  })

  it('Should pass validated data when an async hook returns nothing', async () => {
    const app = new Hono()
    app.post(
      '/post',
      ajvValidator('json', schema, async () => {
        await Promise.resolve() // audit only
      }),
      (c) => c.json({ data: c.req.valid('json') })
    )
    const res = await app.request(request({ id: 123, title: 'Hello' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ data: { id: 123, title: 'Hello' } })
  })

  it('Should return the response from an async hook', async () => {
    const app = new Hono()
    app.post(
      '/post',
      ajvValidator('json', schema, async (result, c) => {
        await Promise.resolve()
        if (!result.success) {
          return c.text('Invalid!', 400)
        }
        return undefined
      }),
      (c) => c.json({ data: c.req.valid('json') })
    )
    const res = await app.request(request({ id: '123', title: 'Hello' }))
    expect(res.status).toBe(400)
    expect(await res.text()).toBe('Invalid!')
  })
})
