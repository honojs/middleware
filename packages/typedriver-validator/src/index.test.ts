import { type } from 'arktype'
import { Hono } from 'hono'
import type { ExtractSchema } from 'hono/types'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { Equal, Expect } from 'hono/utils/types'

import { Type } from 'typebox'
import * as v from 'valibot'
import * as z from 'zod'

import { tdValidator } from '.'

// ------------------------------------------------------------------
// Inference
// ------------------------------------------------------------------
type ExpectedJson<T> = {
  '/vector3': {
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
describe('Type Inference', () => {
  // ----------------------------------------------------------------
  // TypeScript
  // ----------------------------------------------------------------
  it('With TypeScript', () => {
    const app = new Hono()
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const route = app.post(
      '/vector3',
      tdValidator(
        'json',
        `{ 
      x: number,
      y: number,
      z: number
    }`
      ),
      (c) => {
        const data = c.req.valid('json')
        return c.json({
          success: true as boolean, // no-narrow
          message: `(${data.x}, ${data.y}, ${data.z})`,
        })
      }
    )
    type A = ExtractSchema<typeof route>
    type B = ExpectedJson<{
      x: number
      y: number
      z: number
    }>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    type C = Expect<Equal<A, B>>
  })
  // ----------------------------------------------------------------
  // Json Schema
  // ----------------------------------------------------------------
  it('With Json Schema', () => {
    const app = new Hono()
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const route = app.post(
      '/vector3',
      tdValidator('json', {
        type: 'object',
        required: ['x', 'y', 'z'],
        properties: {
          x: { type: 'number' },
          y: { type: 'number' },
          z: { type: 'number' },
        },
      }),
      (c) => {
        const data = c.req.valid('json')
        return c.json({
          success: true as boolean, // no-narrow
          message: `(${data.x}, ${data.y}, ${data.z})`,
        })
      }
    )
    type A = ExtractSchema<typeof route>
    type B = ExpectedJson<{
      x: number
      y: number
      z: number
    }>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    type C = Expect<Equal<A, B>>
  })
  // ----------------------------------------------------------------
  // TypeBox
  // ----------------------------------------------------------------
  it('With TypeBox', () => {
    const app = new Hono()
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const route = app.post(
      '/vector3',
      tdValidator(
        'json',
        Type.Object({
          x: Type.Number(),
          y: Type.Number(),
          z: Type.Number(),
        })
      ),
      (c) => {
        const data = c.req.valid('json')
        return c.json({
          success: true as boolean, // no-narrow
          message: `(${data.x}, ${data.y}, ${data.z})`,
        })
      }
    )
    type A = ExtractSchema<typeof route>
    type B = ExpectedJson<{
      x: number
      y: number
      z: number
    }>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    type C = Expect<Equal<A, B>>
  })
  // ----------------------------------------------------------------
  // Zod
  // ----------------------------------------------------------------
  it('With Zod', () => {
    const app = new Hono()
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const route = app.post(
      '/vector3',
      tdValidator(
        'json',
        z.object({
          x: z.number(),
          y: z.number(),
          z: z.number(),
        })
      ),
      (c) => {
        const data = c.req.valid('json')
        return c.json({
          success: true as boolean, // no-narrow
          message: `(${data.x}, ${data.y}, ${data.z})`,
        })
      }
    )
    type A = ExtractSchema<typeof route>
    type B = ExpectedJson<{
      x: number
      y: number
      z: number
    }>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    type C = Expect<Equal<A, B>>
  })
  // ----------------------------------------------------------------
  // Valibot
  // ----------------------------------------------------------------
  it('With Valibot', () => {
    const app = new Hono()
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const route = app.post(
      '/vector3',
      tdValidator(
        'json',
        v.object({
          x: v.number(),
          y: v.number(),
          z: v.number(),
        })
      ),
      (c) => {
        const data = c.req.valid('json')
        return c.json({
          success: true as boolean, // no-narrow
          message: `(${data.x}, ${data.y}, ${data.z})`,
        })
      }
    )
    type A = ExtractSchema<typeof route>
    type B = ExpectedJson<{
      x: number
      y: number
      z: number
    }>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    type C = Expect<Equal<A, B>>
  })
  // ----------------------------------------------------------------
  // ArkType
  // ----------------------------------------------------------------
  it('With ArkType', () => {
    const app = new Hono()
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const route = app.post(
      '/vector3',
      tdValidator(
        'json',
        type({
          x: 'number',
          y: 'number',
          z: 'number',
        })
      ),
      (c) => {
        const data = c.req.valid('json')
        return c.json({
          success: true as boolean, // no-narrow
          message: `(${data.x}, ${data.y}, ${data.z})`,
        })
      }
    )
    type A = ExtractSchema<typeof route>
    type B = ExpectedJson<{
      x: number
      y: number
      z: number
    }>
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    type C = Expect<Equal<A, B>>
  })
  // ----------------------------------------------------------------
  // Unknown
  // ----------------------------------------------------------------
  it('With Unknown', () => {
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
    const route = app.post('/vector3', tdValidator('json', schema), (c) => {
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
// Validate: TypeScript
// ------------------------------------------------------------------
describe('Validate With TypeScript', () => {
  const app = new Hono()
  app.post(
    '/vector3',
    tdValidator(
      'json',
      `{
    x: number
    y: number
    z: number  
  }`
    ),
    (c) => {
      const data = c.req.valid('json')
      return c.json({
        success: true,
        message: `(${data.x}, ${data.y}, ${data.z})`,
      })
    }
  )
  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 1, y: 2, z: 3 }),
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
      message: '(1, 2, 3)',
    })
  })
  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 'not-a-vector3' }),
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
// Validate: TypeBox
// ------------------------------------------------------------------
describe('Validate With TypeBox', () => {
  const app = new Hono()
  app.post(
    '/vector3',
    tdValidator(
      'json',
      Type.Object({
        x: Type.Number(),
        y: Type.Number(),
        z: Type.Number(),
      })
    ),
    (c) => {
      const data = c.req.valid('json')
      return c.json({
        success: true,
        message: `(${data.x}, ${data.y}, ${data.z})`,
      })
    }
  )
  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 1, y: 2, z: 3 }),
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
      message: '(1, 2, 3)',
    })
  })
  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 'not-a-vector3' }),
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
// Validate: JsonSchema
// ------------------------------------------------------------------
describe('Validate With JsonSchema', () => {
  const app = new Hono()
  app.post(
    '/vector3',
    tdValidator('json', {
      type: 'object',
      required: ['x', 'y', 'z'],
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        z: { type: 'number' },
      },
    }),
    (c) => {
      const data = c.req.valid('json')
      return c.json({
        success: true,
        message: `(${data.x}, ${data.y}, ${data.z})`,
      })
    }
  )
  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 1, y: 2, z: 3 }),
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
      message: '(1, 2, 3)',
    })
  })
  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 'not-a-vector3' }),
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
// Validate: Zod
// ------------------------------------------------------------------
describe('Validate With Zod', () => {
  const app = new Hono()
  app.post(
    '/vector3',
    tdValidator(
      'json',
      z.object({
        x: z.number(),
        y: z.number(),
        z: z.number(),
      })
    ),
    (c) => {
      const data = c.req.valid('json')
      return c.json({
        success: true,
        message: `(${data.x}, ${data.y}, ${data.z})`,
      })
    }
  )
  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 1, y: 2, z: 3 }),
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
      message: '(1, 2, 3)',
    })
  })
  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 'not-a-vector3' }),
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
// Validate: Valibot
// ------------------------------------------------------------------
describe('Validate With Valibot', () => {
  const app = new Hono()
  app.post(
    '/vector3',
    tdValidator(
      'json',
      v.object({
        x: v.number(),
        y: v.number(),
        z: v.number(),
      })
    ),
    (c) => {
      const data = c.req.valid('json')
      return c.json({
        success: true,
        message: `(${data.x}, ${data.y}, ${data.z})`,
      })
    }
  )
  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 1, y: 2, z: 3 }),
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
      message: '(1, 2, 3)',
    })
  })
  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 'not-a-vector3' }),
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
// Validate: ArkType
// ------------------------------------------------------------------
describe('Validate With ArkType', () => {
  const app = new Hono()
  app.post(
    '/vector3',
    tdValidator(
      'json',
      type({
        x: 'number',
        y: 'number',
        z: 'number',
      })
    ),
    (c) => {
      const data = c.req.valid('json')
      return c.json({
        success: true,
        message: `(${data.x}, ${data.y}, ${data.z})`,
      })
    }
  )
  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 1, y: 2, z: 3 }),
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
      message: '(1, 2, 3)',
    })
  })
  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/vector3', {
      body: JSON.stringify({ x: 'not-a-vector3' }),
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
  const schema = `{ id: number, title: string }`
  app
    .post(
      '/post',
      tdValidator('json', schema, (result, c) => {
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
      tdValidator('json', schema, (result, c) => {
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

  it('Should return 400 response and error array (Json Schema Format)', async () => {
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

describe('Async hook', () => {
  const schema = `{
    id: number,
    title: string
  }`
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
      tdValidator('json', schema, async () => {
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
      tdValidator('json', schema, async () => {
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
      tdValidator('json', schema, async (result, c) => {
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

// ------------------------------------------------------------------
// Options
// ------------------------------------------------------------------
describe('With Options', () => {
  const schema = `{
    x: number,
    y: number,
    z: number
  }`
  const request = (body: unknown) =>
    new Request('http://localhost/vector3', {
      body: JSON.stringify(body),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    })
  const valid = { x: 1, y: 2, z: 3 }
  const invalid = { x: 'not-a-number', y: 2, z: 3 }
  const localizedErrors = [
    {
      keyword: 'type',
      schemaPath: '#/properties/x',
      instancePath: '/x',
      params: { type: 'number' },
      message: 'number である必要があります',
    },
  ]

  describe('Options as the third argument', () => {
    const app = new Hono()
    app.post(
      '/vector3',
      tdValidator('json', schema, { format: 'json-schema', locale: 'ja_JP' }),
      (c) => {
        const data = c.req.valid('json')
        expectTypeOf(data).toEqualTypeOf<{ x: number; y: number; z: number }>()
        return c.json(data)
      }
    )

    it('Should return 200 response', async () => {
      const res = await app.request(request(valid))
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual(valid)
    })

    it('Should return 400 response with localized errors', async () => {
      const res = await app.request(request(invalid))
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ success: false, errors: localizedErrors })
    })

    it('Should use the standard-schema format', async () => {
      const app = new Hono()
      app.post(
        '/vector3',
        tdValidator('json', schema, { format: 'standard-schema', locale: 'en_US' }),
        (c) => c.json(c.req.valid('json'))
      )
      const res = await app.request(request(invalid))
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({
        success: false,
        errors: [{ path: ['x'], message: 'must be number' }],
      })
    })
  })

  describe('Options as the fourth argument', () => {
    it('Should pass localized errors to the hook', async () => {
      const app = new Hono()
      app.post(
        '/vector3',
        tdValidator(
          'json',
          schema,
          (result, c) => {
            if (!result.success) {
              return c.json({ hook: true, errors: result.errors }, 422)
            }
            expectTypeOf(result.data).toEqualTypeOf<{ x: number; y: number; z: number }>()
            return undefined
          },
          { format: 'json-schema', locale: 'ja_JP' }
        ),
        (c) => c.json(c.req.valid('json'))
      )
      const ok = await app.request(request(valid))
      expect(ok.status).toBe(200)
      expect(await ok.json()).toEqual(valid)

      const ng = await app.request(request(invalid))
      expect(ng.status).toBe(422)
      expect(await ng.json()).toEqual({ hook: true, errors: localizedErrors })
    })

    it('Should use the options when the hook is undefined', async () => {
      const app = new Hono()
      app.post(
        '/vector3',
        tdValidator('json', schema, undefined, { format: 'json-schema', locale: 'ja_JP' }),
        (c) => c.json(c.req.valid('json'))
      )
      const res = await app.request(request(invalid))
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ success: false, errors: localizedErrors })
    })
  })
})
