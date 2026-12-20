import { Type } from 'class-transformer'
import type { ValidationError } from 'class-validator'
import { IsInt, IsString, ValidateNested } from 'class-validator'
import { Hono } from 'hono'
import type { ExtractSchema } from 'hono/types'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { Equal, Expect } from 'hono/utils/types'
import { classValidator } from '.'

describe('Basic', () => {
  const app = new Hono()

  class UserDto {
    @IsString()
    name!: string

    @IsInt()
    age!: number
  }

  const route = app.post('/author', classValidator('json', UserDto), (c) => {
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

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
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
    const data = (await res.json()) as { errors: ValidationError[] }
    expect(data.errors.length).toBe(1)
  })
})

describe('With Hook', () => {
  const app = new Hono()

  class PostDto {
    @IsInt()
    id!: number

    @IsString()
    title!: string
  }

  app
    .post(
      '/post',
      classValidator('json', PostDto, (result, c) => {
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
      classValidator('json', PostDto, (result, c) => {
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
      errors: ValidationError[]
    }
    expect(success).toBe(false)
    expect(Array.isArray(errors)).toBe(true)
  })
})

describe('With Async Hook', () => {
  class PostDto {
    @IsInt()
    id!: number

    @IsString()
    title!: string
  }

  const handler = vi.fn()
  const audit = vi.fn(() => Promise.resolve())

  const app = new Hono()

  app
    .post(
      '/void',
      classValidator('json', PostDto, async () => {
        await audit()
      }),
      (c) => {
        handler()
        const data = c.req.valid('json')
        return c.json({ message: `${data.id} is ${data.title}`, isDto: data instanceof PostDto })
      }
    )
    .post(
      '/response',
      classValidator('json', PostDto, async (result, c) => {
        await audit()
        if (!result.success) {
          return c.text('Invalid!', 422)
        }
        return undefined
      }),
      (c) => {
        const data = c.req.valid('json')
        return c.json({ message: `${data.id} is ${data.title}` })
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
    audit.mockClear()
  })

  it('Should return 400 response when the hook resolves to nothing and the validation fails', async () => {
    const res = await post('/void', { id: '123', title: 'Hello' })
    expect(audit).toHaveBeenCalledOnce()
    expect(handler).not.toHaveBeenCalled()
    expect(res.status).toBe(400)
    const data = (await res.json()) as { errors: ValidationError[] }
    expect(data.errors.length).toBe(1)
  })

  it('Should pass the validated data when the hook resolves to nothing and the validation succeeds', async () => {
    const res = await post('/void', { id: 123, title: 'Hello' })
    expect(audit).toHaveBeenCalledOnce()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ message: '123 is Hello', isDto: true })
  })

  it('Should return the response that the hook resolves to', async () => {
    const res = await post('/response', { id: '123', title: 'Hello' })
    expect(res.status).toBe(422)
    expect(await res.text()).toBe('Invalid!')
  })
})

describe('Nested DTO', () => {
  const app = new Hono()

  class AuthorDto {
    @IsString()
    name!: string

    @ValidateNested({ each: true })
    @Type(() => PostDto)
    posts!: PostDto[]
  }

  class PostDto {
    @IsInt()
    id!: number

    @IsString()
    title!: string
  }

  app.post('/author', classValidator('json', AuthorDto), (c) => {
    const data = c.req.valid('json')

    return c.json({
      success: true,
      message: `Posts sent: ${data.posts.length}`,
    })
  })

  it('Should return 200 response', async () => {
    const req = new Request('http://localhost/author', {
      body: JSON.stringify({
        name: 'Superman',
        posts: [
          {
            id: 1,
            title: 'Volume 1',
          },
        ],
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
      message: 'Posts sent: 1',
    })
  })

  it('Should return 400 response', async () => {
    const req = new Request('http://localhost/author', {
      body: JSON.stringify({
        name: 'Superman',
        posts: [
          {
            id: '1223',
            name: 'Error id',
          },
        ],
      }),
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
    })
    const res = await app.request(req)
    expect(res).not.toBeNull()
    expect(res.status).toBe(400)
    const data = (await res.json()) as { errors: ValidationError[] }
    expect(data.errors.length).toBe(1)
  })
})

describe('Header validation', () => {
  class HeaderDto {
    @IsString()
    'x-api-key'!: string
  }

  const hook = vi.fn()
  const app = new Hono()
  app.get('/headers', classValidator('header', HeaderDto), (c) => c.text('ok'))
  app.get('/headers-with-hook', classValidator('header', HeaderDto, hook), (c) => c.text('ok'))

  it("doesn't return cookies after headers validation", async () => {
    const res = await app.request('/headers', { headers: { Cookie: 'SECRET=123' } })
    expect(res.status).toBe(400)
    const body = await res.text()
    expect(body).not.toContain('SECRET=123')
    const data = JSON.parse(body) as { errors: ValidationError[] }
    expect(data.errors).toHaveLength(1)
    expect(data.errors[0]?.property).toBe('x-api-key')
    expect(data.errors[0]?.constraints).toEqual({ isString: 'x-api-key must be a string' })
  })

  it('passes the unchanged errors to the hook', async () => {
    await app.request('/headers-with-hook', { headers: { Cookie: 'SECRET=123' } })
    expect(hook).toHaveBeenCalledOnce()
    const [result] = hook.mock.calls[0] as [{ success: boolean; errors: ValidationError[] }]
    expect(result.success).toBe(false)
    expect(result.errors[0]?.target).toHaveProperty('cookie', 'SECRET=123')
  })
})
