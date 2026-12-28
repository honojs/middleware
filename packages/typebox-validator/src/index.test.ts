import { Hono } from 'hono'
import type { ExtractSchema } from 'hono/types'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { Equal, Expect } from 'hono/utils/types'

import { Type } from 'typebox'
import { tbValidator } from '.'

// ------------------------------------------------------------------
// Inference
// ------------------------------------------------------------------
type ExpectedJson<T> = {
  '/author': {
    $post: {
      input: {
        json: T
      }
      output: {
        success: boolean
        message: string
      }
      outputFormat: 'json'
      status: ContentfulStatusCode
    }
  }
}
describe('Inference', () => {
  // ----------------------------------------------------------------
  // With Schema
  // ----------------------------------------------------------------
  it('With TypeBox', () => {
    const app = new Hono()
    const schema = Type.Object({
      name: Type.String(),
      age: Type.Number(),
    })
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const route = app.post('/author', tbValidator('json', schema), (c) => {
      const data = c.req.valid('json')
      return c.json({
        success: true as boolean, // no-narrow
        message: `${data.name} is ${data.age}`,
      })
    })
    type Actual = ExtractSchema<typeof route>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    type Result = Expect<
      Equal<
        Actual,
        ExpectedJson<{
          name: string
          age: number
        }>
      >
    >
  })
  // ----------------------------------------------------------------
  // Json Schema
  // ----------------------------------------------------------------
  it('With Json Schema', () => {
    const app = new Hono()
    const schema = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        age: { type: 'number' },
      },
      required: ['name', 'age'],
    } as const
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const route = app.post('/author', tbValidator('json', schema), (c) => {
      const data = c.req.valid('json')
      return c.json({
        success: true as boolean, // no-narrow
        message: `${data.name} is ${data.age}`,
      })
    })
    type Actual = ExtractSchema<typeof route>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    type Result = Expect<
      Equal<
        Actual,
        ExpectedJson<{
          name: string
          age: number
        }>
      >
    >
  })
  it('With Json Schema (Infer Const Generics)', () => {
    const app = new Hono()
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const route = app.post(
      '/author',
      tbValidator('json', {
        type: 'object',
        properties: {
          name: { type: 'string' },
          age: { type: 'number' },
        },
        required: ['name', 'age'],
      }),
      (c) => {
        const data = c.req.valid('json')
        return c.json({
          success: true as boolean, // no-narrow
          message: `${data.name} is ${data.age}`,
        })
      }
    )
    type Actual = ExtractSchema<typeof route>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    type Result = Expect<
      Equal<
        Actual,
        ExpectedJson<{
          name: string
          age: number
        }>
      >
    >
  })
  it('With Json Schema (Infer Unknown)', () => {
    const app = new Hono()
    const schema: object = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        age: { type: 'number' },
      },
      required: ['name', 'age'],
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const route = app.post('/author', tbValidator('json', schema), (c) => {
      return c.json({
        success: true as boolean, // no-narrow
        message: `non-schema should infer as unknown`,
      })
    })
    type Actual = ExtractSchema<typeof route>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    type Result = Expect<Equal<Actual, ExpectedJson<unknown>>>
  })
})
// ------------------------------------------------------------------
// Validate: TypeBox
// ------------------------------------------------------------------
describe('Validate With TypeBox', () => {
  const app = new Hono()
  const schema = Type.Object({
    name: Type.String(),
    age: Type.Number(),
  })
  app.post('/author', tbValidator('json', schema), (c) => {
    const data = c.req.valid('json')
    return c.json({
      success: true,
      message: `${data.name} is ${data.age}`,
    })
  })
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
    expect(data['success']).toBe(false)
  })
})
// ------------------------------------------------------------------
// Validation: Json Schema
// ------------------------------------------------------------------
describe('Validate With Json Schema', () => {
  const app = new Hono()
  const schema = {
    type: 'object',
    properties: {
      name: { type: 'string' },
      age: { type: 'number' },
    },
    required: ['name', 'age'],
  } as const

  app.post('/author', tbValidator('json', schema), (c) => {
    const data = c.req.valid('json')
    return c.json({
      success: true,
      message: `${data.name} is ${data.age}`,
    })
  })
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
    expect(data['success']).toBe(false)
  })
})
// ------------------------------------------------------------------
// Hooks
// ------------------------------------------------------------------
describe('With Hook', () => {
  const app = new Hono()

  const schema = Type.Object({
    id: Type.Number(),
    title: Type.String(),
  })

  app
    .post(
      '/post',
      tbValidator('json', schema, (result, c) => {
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
      tbValidator('json', schema, (result, c) => {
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

    const { errors, success } = (await res.json()) as { success: boolean; errors: unknown }
    expect(success).toBe(false)
    expect(Array.isArray(errors)).toBe(true)
    expect(errors).toEqual([
      {
        keyword: 'required',
        schemaPath: '#',
        instancePath: '',
        params: { requiredProperties: ['title'] },
        message: 'must have required properties title',
      },
    ])
  })
})
// ------------------------------------------------------------------
// Async Hooks
// ------------------------------------------------------------------
describe('With Async Hook', () => {
  const app = new Hono()
  const handler = vi.fn()

  const schema = Type.Object({
    id: Type.Number(),
    title: Type.String(),
  })

  app
    .post(
      '/void',
      tbValidator('json', schema, async () => {
        await Promise.resolve()
      }),
      (c) => {
        handler()
        return c.json(c.req.valid('json'))
      }
    )
    .post(
      '/response',
      tbValidator('json', schema, async (result, c) => {
        await Promise.resolve()
        if (!result.success) {
          return c.text('Invalid!', 422)
        }
        return undefined
      }),
      (c) => {
        handler()
        return c.json(c.req.valid('json'))
      }
    )

  const post = (path: string, body: unknown) =>
    app.request(path, {
      body: JSON.stringify(body),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })

  beforeEach(() => {
    handler.mockClear()
  })

  it('Should return 400 response when the hook resolves to nothing and the validation fails', async () => {
    const res = await post('/void', { id: '123', title: 'Hello' })
    expect(res.status).toBe(400)
    expect(handler).not.toHaveBeenCalled()
    const data = (await res.json()) as { success: boolean }
    expect(data.success).toBe(false)
  })

  it('Should pass the validated data when the hook resolves to nothing and the validation succeeds', async () => {
    const res = await post('/void', { id: 123, title: 'Hello' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: 123, title: 'Hello' })
  })

  it('Should return the response that the hook resolves to', async () => {
    const res = await post('/response', { id: '123', title: 'Hello' })
    expect(res.status).toBe(422)
    expect(await res.text()).toBe('Invalid!')
    expect(handler).not.toHaveBeenCalled()
  })

  it('Should pass the validated data when the hook only returns a response on failure', async () => {
    const res = await post('/response', { id: 123, title: 'Hello' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: 123, title: 'Hello' })
  })
})
// ------------------------------------------------------------------
// Clean
// ------------------------------------------------------------------
describe('With Clean', () => {
  const app = new Hono()
  const schema = Type.Object({
    id: Type.Number(),
    title: Type.String(),
  })

  const nestedSchema = Type.Object({
    id: Type.Number(),
    itemArray: Type.Array(schema),
    item: schema,
    itemObject: Type.Object({
      item1: schema,
      item2: schema,
    }),
  })

  app
    .post('/stripValuesNested', tbValidator('json', nestedSchema, undefined, true), (c) => {
      return c.json({
        success: true,
        message: c.req.valid('json'),
      })
    })
    .post('/stripValuesArray', tbValidator('json', Type.Array(schema), undefined, true), (c) => {
      return c.json({
        success: true,
        message: c.req.valid('json'),
      })
    })

  it('Should remove all the values in the nested object and return a 200 response', async () => {
    const req = new Request('http://localhost/stripValuesNested', {
      body: JSON.stringify({
        id: 123,
        nonExistentKey: 'error',
        itemArray: [
          {
            id: 123,
            title: 'Hello',
            nonExistentKey: 'error',
          },
          {
            id: 123,
            title: 'Hello',
            nonExistentKey: 'error',
            nonExistentKey2: 'error 2',
          },
        ],
        item: {
          id: 123,
          title: 'Hello',
          nonExistentKey: 'error',
        },
        itemObject: {
          item1: {
            id: 123,
            title: 'Hello',
            imaginaryKey: 'error',
          },
          item2: {
            id: 123,
            title: 'Hello',
            error: 'error',
          },
        },
      }),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(200)

    const { message, success } = (await res.json()) as { success: boolean; message: unknown }
    expect(success).toBe(true)
    expect(message).toEqual({
      id: 123,
      itemArray: [
        { id: 123, title: 'Hello' },
        {
          id: 123,
          title: 'Hello',
        },
      ],
      item: { id: 123, title: 'Hello' },
      itemObject: {
        item1: { id: 123, title: 'Hello' },
        item2: { id: 123, title: 'Hello' },
      },
    })
  })

  it('Should remove all the values in the array and return a 200 response', async () => {
    const req = new Request('http://localhost/stripValuesArray', {
      body: JSON.stringify([
        {
          id: 123,
          title: 'Hello',
          nonExistentKey: 'error',
        },
        {
          id: 123,
          title: 'Hello 2',
          nonExistentKey: 'error',
        },
      ]),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })

    const res = await app.request(req)
    const { message, success } = (await res.json()) as { success: boolean; message: unknown }
    expect(res.status).toBe(200)
    expect(success).toBe(true)
    expect(message).toEqual([
      { id: 123, title: 'Hello' },
      {
        id: 123,
        title: 'Hello 2',
      },
    ])
  })
})
