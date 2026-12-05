import { OpenApiGeneratorV3, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi'
import { removeUriSchemePlugin } from '@hyperjump/browser'
import '@hyperjump/json-schema/draft-04'
import '@hyperjump/json-schema/openapi-3-1'
import type { SchemaObject, Validator } from '@hyperjump/json-schema/openapi-3-2'
import { registerSchema, validate } from '@hyperjump/json-schema/openapi-3-2'
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import type { RouteConfig } from './index'
import { OpenAPIHono, createRoute, z } from './index'

const info = { title: 'API', version: '1.0.0' }

// The official OpenAPI schemas, vendored unmodified from spec.openapis.org in test/openapi-schemas.
// Retrieval over the network is turned off, so every reference resolves to a vendored file.
removeUriSchemePlugin('http')
removeUriSchemePlugin('https')
const schemaDirectory = new URL('../test/openapi-schemas/', import.meta.url)
for (const file of readdirSync(schemaDirectory)) {
  if (file.endsWith('.json')) {
    registerSchema(JSON.parse(readFileSync(new URL(file, schemaDirectory), 'utf8')) as SchemaObject)
  }
}

const openAPISchemas = {
  '3.0': await validate('https://spec.openapis.org/oas/3.0/schema/2024-10-18'),
  '3.1': await validate('https://spec.openapis.org/oas/3.1/schema-base/2026-11-05'),
  '3.2': await validate('https://spec.openapis.org/oas/3.2/schema-base/2026-11-12'),
}

type OpenAPIVersion = keyof typeof openAPISchemas
type Json = Parameters<Validator>[0]

// The instance locations the official schema reports, or undefined when the document is valid.
function invalidLocations(document: unknown, version: OpenAPIVersion): string[] | undefined {
  const output = openAPISchemas[version](document as Json, 'BASIC')
  return output.valid ? undefined : (output.errors ?? []).map((error) => error.instanceLocation)
}

// Every document a test reads is also generated in each format the app can emit, and by the
// default generator for the same definitions, and each one must pass the official schema.
function expectValidDocuments(app: OpenAPIHono) {
  const { definitions } = app.openAPIRegistry
  const documents = [
    ['3.0', app.getOpenAPIDocument({ openapi: '3.0.4', info })],
    ['3.1', app.getOpenAPI31Document({ openapi: '3.1.2', info })],
    ['3.2', app.getOpenAPI31Document({ openapi: '3.2.1', info })],
    ['3.0', new OpenApiGeneratorV3(definitions).generateDocument({ openapi: '3.0.4', info })],
    ['3.1', new OpenApiGeneratorV31(definitions).generateDocument({ openapi: '3.1.2', info })],
  ] as const
  documents.forEach(([version, document], index) => {
    expect(invalidLocations(document, version), `document ${index} (${version})`).toBeUndefined()
  })
}

function zodApp() {
  return new OpenAPIHono({ openAPIGenerator: 'zod' })
}

function register(app: OpenAPIHono, route: RouteConfig) {
  app.openAPIRegistry.registerPath(route)
  return app
}

function document31(app: OpenAPIHono): unknown {
  expectValidDocuments(app)
  return app.getOpenAPI31Document({ openapi: '3.1.0', info })
}

function document30(app: OpenAPIHono): unknown {
  expectValidDocuments(app)
  return app.getOpenAPIDocument({ openapi: '3.0.0', info })
}

function pick(value: unknown, ...keys: string[]): unknown {
  return keys.reduce<unknown>(
    (current, key) =>
      typeof current === 'object' && current !== null
        ? (current as Record<string, unknown>)[key]
        : undefined,
    value
  )
}

function responseSchema(doc: unknown, path: string, method: string, status = '200'): unknown {
  return pick(
    doc,
    'paths',
    path,
    method,
    'responses',
    status,
    'content',
    'application/json',
    'schema'
  )
}

function jsonResponse(schema: z.ZodType, description = 'OK') {
  return { description, content: { 'application/json': { schema } } }
}

describe('openAPIGenerator option', () => {
  const route: RouteConfig = {
    method: 'get',
    path: '/kind',
    responses: { 200: jsonResponse(z.object({ kind: z.literal('user') })) },
  }

  it('keeps zod-to-openapi as the default generator', () => {
    const doc = document31(register(new OpenAPIHono(), route))
    expect(responseSchema(doc, '/kind', 'get')).toEqual({
      type: 'object',
      properties: { kind: { type: 'string', enum: ['user'] } },
      required: ['kind'],
    })
  })

  it('generates with z.toJSONSchema() when set to zod', () => {
    const doc = document31(register(zodApp(), route))
    expect(responseSchema(doc, '/kind', 'get')).toEqual({
      type: 'object',
      properties: { kind: { type: 'string', const: 'user' } },
      required: ['kind'],
      additionalProperties: false,
    })
  })

  it('serves the generated document from doc31()', async () => {
    const app = zodApp()
    register(app, route)
    app.doc31('/doc', { openapi: '3.1.0', info })
    const res = await app.request('/doc')
    expect(res.status).toBe(200)
    const doc: unknown = await res.json()
    expect(invalidLocations(doc, '3.1')).toBeUndefined()
    expect(responseSchema(doc, '/kind', 'get')).toEqual({
      type: 'object',
      properties: { kind: { type: 'string', const: 'user' } },
      required: ['kind'],
      additionalProperties: false,
    })
  })
})

describe('Request parameters', () => {
  const app = zodApp().openapi(
    createRoute({
      method: 'get',
      path: '/users/{id}',
      request: {
        params: z.object({
          id: z.string().openapi({ param: { name: 'id', in: 'path' }, example: '123' }),
        }),
        query: z.object({
          page: z.coerce.number().optional().openapi({ description: 'Page number' }),
          sort: z.enum(['asc', 'desc']).default('asc'),
          ids: z.string().transform((value) => value.split(',')),
        }),
        headers: z.object({
          'x-request-id': z
            .string()
            .min(8)
            .openapi({ param: { description: 'Trace id' } }),
        }),
        cookies: z.object({ session: z.string().optional() }),
      },
      responses: { 204: { description: 'No content' } },
    }),
    (c) => c.body(null, 204)
  )

  it('describes each field of the params, query, headers and cookies objects', () => {
    expect(pick(document31(app), 'paths', '/users/{id}', 'get', 'parameters')).toEqual([
      { name: 'id', in: 'path', required: true, schema: { type: 'string', example: '123' } },
      {
        name: 'page',
        in: 'query',
        required: false,
        description: 'Page number',
        schema: { type: 'number', description: 'Page number' },
      },
      {
        name: 'sort',
        in: 'query',
        required: false,
        schema: { type: 'string', enum: ['asc', 'desc'], default: 'asc' },
      },
      { name: 'ids', in: 'query', required: true, schema: { type: 'string' } },
      {
        name: 'x-request-id',
        in: 'header',
        required: true,
        description: 'Trace id',
        schema: { type: 'string', minLength: 8 },
      },
      { name: 'session', in: 'cookie', required: false, schema: { type: 'string' } },
    ])
  })
})

describe('Parameter metadata conflicts', () => {
  const conflicts: { param: { name?: string; in?: 'header' }; error: string }[] = [
    { param: { name: 'other' }, error: 'Conflicting name for the query parameter "page"' },
    { param: { in: 'header' }, error: 'Conflicting location for the query parameter "page"' },
  ]

  it.each(conflicts)(
    'rejects param metadata that contradicts the field ($error)',
    ({ param, error }) => {
      const app = zodApp()
      register(app, {
        method: 'get',
        path: '/items',
        request: { query: z.object({ page: z.string().openapi({ param }) }) },
        responses: { 204: { description: 'No content' } },
      })
      expect(() => app.getOpenAPI31Document({ openapi: '3.1.0', info })).toThrow(error)
    }
  )

  it('rejects a registered parameter used under another location', () => {
    const app = zodApp()
    const Token = app.openAPIRegistry.registerParameter(
      'Token',
      z.string().openapi({ param: { name: 'token', in: 'header' } })
    )
    register(app, {
      method: 'get',
      path: '/items',
      request: { query: z.object({ token: Token }) },
      responses: { 204: { description: 'No content' } },
    })
    expect(() => app.getOpenAPI31Document({ openapi: '3.1.0', info })).toThrow(
      'Conflicting location for the query parameter "token"'
    )
  })
})

describe('Header parameters given as a list', () => {
  it('names each schema from its param metadata', () => {
    const app = zodApp()
    register(app, {
      method: 'get',
      path: '/me',
      request: {
        headers: [z.string().openapi({ param: { name: 'x-api-key', in: 'header' } })],
      },
      responses: { 204: { description: 'No content' } },
    })
    expect(pick(document31(app), 'paths', '/me', 'get', 'parameters')).toEqual([
      { name: 'x-api-key', in: 'header', required: true, schema: { type: 'string' } },
    ])
  })

  it('refers to a registered header parameter', () => {
    const app = zodApp()
    const ApiKey = app.openAPIRegistry.registerParameter(
      'ApiKey',
      z.string().openapi({ param: { name: 'x-api-key', in: 'header' } })
    )
    register(app, {
      method: 'get',
      path: '/me',
      request: { headers: [ApiKey] },
      responses: { 204: { description: 'No content' } },
    })
    expect(pick(document31(app), 'paths', '/me', 'get', 'parameters')).toEqual([
      { $ref: '#/components/parameters/ApiKey' },
    ])
  })
})

describe('Request bodies and responses', () => {
  const Book = z
    .object({
      id: z.string().openapi({ example: 'b1' }),
      title: z.string().describe('Title of the book'),
      genre: z.enum(['fiction', 'poetry']).default('fiction'),
    })
    .openapi('Book', { description: 'A book' })
  const ErrorSchema = z.object({ message: z.string() }).openapi('Error')

  const app = zodApp().openapi(
    createRoute({
      method: 'post',
      path: '/books',
      summary: 'Create a book',
      tags: ['books'],
      request: {
        body: { content: { 'application/json': { schema: Book } }, required: true },
      },
      responses: {
        201: {
          ...jsonResponse(Book, 'Created'),
          headers: z.object({ location: z.string().describe('URL of the book') }),
        },
        400: jsonResponse(ErrorSchema, 'Invalid book'),
        409: { description: 'Conflict' },
      },
    }),
    (c) => c.json({ id: 'b1', title: 'Dune', genre: 'fiction' as const }, 201)
  )
  const doc = document31(app)

  it('keeps the operation fields and refers to named schemas', () => {
    expect(pick(doc, 'paths', '/books', 'post')).toEqual({
      summary: 'Create a book',
      tags: ['books'],
      requestBody: {
        required: true,
        content: { 'application/json': { schema: { $ref: '#/components/schemas/BookInput' } } },
      },
      responses: {
        201: {
          description: 'Created',
          headers: {
            location: {
              required: true,
              description: 'URL of the book',
              schema: { type: 'string', description: 'URL of the book' },
            },
          },
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Book' } } },
        },
        400: {
          description: 'Invalid book',
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
        },
        409: { description: 'Conflict' },
      },
    })
  })

  it('publishes the request form of a shared schema as <name>Input when it differs', () => {
    const properties = {
      id: { type: 'string', example: 'b1' },
      title: { type: 'string', description: 'Title of the book' },
      genre: { type: 'string', enum: ['fiction', 'poetry'], default: 'fiction' },
    }
    expect(pick(doc, 'components', 'schemas')).toEqual({
      Book: {
        type: 'object',
        description: 'A book',
        properties,
        required: ['id', 'title', 'genre'],
        additionalProperties: false,
      },
      BookInput: {
        type: 'object',
        description: 'A book',
        properties,
        required: ['id', 'title'],
      },
      Error: {
        type: 'object',
        properties: { message: { type: 'string' } },
        required: ['message'],
        additionalProperties: false,
      },
    })
  })

  it('publishes one component when the request and response forms match', () => {
    const Genre = z.enum(['fiction', 'poetry']).openapi('Genre')
    const app = zodApp()
    register(app, {
      method: 'get',
      path: '/genres',
      request: { query: z.object({ genre: Genre }) },
      responses: { 200: jsonResponse(z.array(Genre)) },
    })
    const doc = document31(app)
    expect(pick(doc, 'components', 'schemas')).toEqual({
      Genre: { type: 'string', enum: ['fiction', 'poetry'] },
    })
    expect(pick(doc, 'paths', '/genres', 'get', 'parameters')).toEqual([
      {
        name: 'genre',
        in: 'query',
        required: true,
        schema: { $ref: '#/components/schemas/Genre' },
      },
    ])
  })

  it('renames references to a request form inside other named request schemas', () => {
    const Author = z.object({ name: z.string() }).openapi('Author')
    const Shelf = z.strictObject({ author: Author }).openapi('Shelf')
    const app = zodApp()
    register(app, {
      method: 'put',
      path: '/shelf',
      request: { body: { content: { 'application/json': { schema: Shelf } } } },
      responses: { 200: jsonResponse(Shelf) },
    })
    const schemas = pick(document31(app), 'components', 'schemas')
    expect(pick(schemas, 'ShelfInput')).toEqual({
      type: 'object',
      properties: { author: { $ref: '#/components/schemas/AuthorInput' } },
      required: ['author'],
      additionalProperties: false,
    })
    expect(pick(schemas, 'Shelf')).toEqual({
      type: 'object',
      properties: { author: { $ref: '#/components/schemas/Author' } },
      required: ['author'],
      additionalProperties: false,
    })
  })

  it('converts multipart file fields described with .openapi()', () => {
    const app = zodApp()
    register(app, {
      method: 'post',
      path: '/upload',
      request: {
        body: {
          content: {
            'multipart/form-data': {
              schema: z.object({
                file: z.instanceof(File).openapi({ type: 'string', format: 'binary' }),
              }),
            },
          },
        },
      },
      responses: { 204: { description: 'Uploaded' } },
    })
    expect(
      pick(
        document31(app),
        'paths',
        '/upload',
        'post',
        'requestBody',
        'content',
        'multipart/form-data',
        'schema'
      )
    ).toEqual({
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    })
  })

  it('documents bigints as integer strings and response headers like parameters', () => {
    const app = zodApp()
    register(app, {
      method: 'get',
      path: '/count',
      responses: {
        200: {
          ...jsonResponse(z.object({ count: z.bigint() })),
          headers: z.object({
            etag: z.string().openapi({ description: 'Hash', param: { description: 'Entity tag' } }),
          }),
        },
      },
    })
    const response = pick(document31(app), 'paths', '/count', 'get', 'responses', '200')
    expect(pick(response, 'content', 'application/json', 'schema', 'properties', 'count')).toEqual({
      type: 'string',
      pattern: '^-?\\d+$',
    })
    expect(pick(response, 'headers', 'etag')).toEqual({
      required: true,
      description: 'Entity tag',
      schema: { type: 'string', description: 'Hash' },
    })
  })

  it('documents dates as date-time strings', () => {
    const app = zodApp()
    register(app, {
      method: 'get',
      path: '/now',
      responses: { 200: jsonResponse(z.object({ now: z.date() })) },
    })
    expect(responseSchema(document31(app), '/now', 'get')).toEqual({
      type: 'object',
      properties: { now: { type: 'string', format: 'date-time' } },
      required: ['now'],
      additionalProperties: false,
    })
  })
})

describe('Discriminated unions', () => {
  const Cat = z.object({ kind: z.literal('cat'), lives: z.number() }).openapi('Cat')
  const Dog = z.object({ kind: z.enum(['dog', 'puppy']), good: z.boolean() }).openapi('Dog')
  const Pet = z.discriminatedUnion('kind', [Cat, Dog]).openapi('Pet')

  it('maps discriminator values to named options', () => {
    const app = zodApp()
    register(app, { method: 'get', path: '/pet', responses: { 200: jsonResponse(Pet) } })
    expect(pick(document31(app), 'components', 'schemas', 'Pet')).toEqual({
      oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }],
      discriminator: {
        propertyName: 'kind',
        mapping: {
          cat: '#/components/schemas/Cat',
          dog: '#/components/schemas/Dog',
          puppy: '#/components/schemas/Dog',
        },
      },
    })
  })

  it('maps request forms to the request components', () => {
    const app = zodApp()
    register(app, {
      method: 'put',
      path: '/pet',
      request: { body: { content: { 'application/json': { schema: Pet } } } },
      responses: { 200: jsonResponse(Pet) },
    })
    expect(pick(document31(app), 'components', 'schemas', 'PetInput', 'discriminator')).toEqual({
      propertyName: 'kind',
      mapping: {
        cat: '#/components/schemas/CatInput',
        dog: '#/components/schemas/DogInput',
        puppy: '#/components/schemas/DogInput',
      },
    })
  })
})

describe('Defects of the default generator', () => {
  it('keeps every value of a multi-value literal', () => {
    const app = zodApp()
    register(app, {
      method: 'get',
      path: '/items',
      request: { query: z.object({ status: z.literal(['active', 'archived']) }) },
      responses: { 204: { description: 'No content' } },
    })
    for (const doc of [document31(app), document30(app)]) {
      expect(pick(doc, 'paths', '/items', 'get', 'parameters')).toEqual([
        {
          name: 'status',
          in: 'query',
          required: true,
          schema: { type: 'string', enum: ['active', 'archived'] },
        },
      ])
    }
  })

  describe.each([
    {
      order: 'nullable property first',
      shape: (Brand: z.ZodType) => ({ a: Brand.nullable(), b: Brand }),
    },
    {
      order: 'plain property first',
      shape: (Brand: z.ZodType) => ({ b: Brand, a: Brand.nullable() }),
    },
  ])('a named enum used with and without .nullable(), $order', ({ shape }) => {
    const Brand = z.enum(['ford', 'toyota']).openapi('Brand')
    const app = zodApp()
    register(app, {
      method: 'get',
      path: '/car',
      responses: { 200: jsonResponse(z.object(shape(Brand))) },
    })

    it('keeps the component non-nullable and makes only the nullable use nullable in 3.1', () => {
      const doc = document31(app)
      expect(pick(doc, 'components', 'schemas')).toEqual({
        Brand: { type: 'string', enum: ['ford', 'toyota'] },
      })
      expect(pick(responseSchema(doc, '/car', 'get'), 'properties')).toEqual({
        a: { anyOf: [{ $ref: '#/components/schemas/Brand' }, { type: 'null' }] },
        b: { $ref: '#/components/schemas/Brand' },
      })
    })

    it('keeps the component non-nullable and makes only the nullable use nullable in 3.0', () => {
      const doc = document30(app)
      expect(pick(doc, 'components', 'schemas')).toEqual({
        Brand: { type: 'string', enum: ['ford', 'toyota'] },
      })
      expect(pick(responseSchema(doc, '/car', 'get'), 'properties')).toEqual({
        a: { allOf: [{ $ref: '#/components/schemas/Brand' }], nullable: true },
        b: { $ref: '#/components/schemas/Brand' },
      })
    })
  })
})

describe('OpenAPI 3.0', () => {
  it('adds null to the values of a nullable enum', () => {
    const app = zodApp()
    register(app, {
      method: 'get',
      path: '/size',
      responses: { 200: jsonResponse(z.object({ size: z.enum(['s', 'm']).nullable() })) },
    })
    expect(pick(responseSchema(document30(app), '/size', 'get'), 'properties', 'size')).toEqual({
      type: 'string',
      enum: ['s', 'm', null],
      nullable: true,
    })
  })

  it('uses the OpenAPI 3.0 forms of null and single literals', () => {
    const app = zodApp()
    register(app, {
      method: 'get',
      path: '/pet',
      responses: {
        200: jsonResponse(z.object({ kind: z.literal('dog'), name: z.string().nullable() })),
      },
    })
    expect(responseSchema(document30(app), '/pet', 'get')).toEqual({
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['dog'] },
        name: { type: 'string', nullable: true },
      },
      required: ['kind', 'name'],
      additionalProperties: false,
    })
  })
})

describe('Registry', () => {
  it('includes registered schemas, parameters, components and webhooks', () => {
    const app = zodApp()
    app.openAPIRegistry.register('Id', z.number().int().min(1))
    const Limit = app.openAPIRegistry.registerParameter(
      'Limit',
      z.coerce
        .number()
        .optional()
        .openapi({ param: { name: 'limit', in: 'query' } })
    )
    app.openAPIRegistry.registerComponent('securitySchemes', 'Bearer', {
      type: 'http',
      scheme: 'bearer',
    })
    register(app, {
      method: 'get',
      path: '/items',
      security: [{ Bearer: [] }],
      request: { query: z.object({ limit: Limit }) },
      responses: { 204: { description: 'No content' } },
    })
    app.openAPIRegistry.registerWebhook({
      method: 'post',
      path: '/item-created',
      request: {
        body: { content: { 'application/json': { schema: z.object({ id: z.string() }) } } },
      },
      responses: { 200: { description: 'Received' } },
    })

    const doc = document31(app)
    expect(pick(doc, 'components')).toEqual({
      securitySchemes: { Bearer: { type: 'http', scheme: 'bearer' } },
      schemas: {
        Id: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
      },
      parameters: {
        Limit: { name: 'limit', in: 'query', required: false, schema: { type: 'number' } },
      },
    })
    expect(pick(doc, 'paths', '/items', 'get')).toEqual({
      security: [{ Bearer: [] }],
      parameters: [{ $ref: '#/components/parameters/Limit' }],
      responses: { 204: { description: 'No content' } },
    })
    expect(pick(doc, 'webhooks', '/item-created', 'post', 'requestBody')).toEqual({
      content: {
        'application/json': {
          schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        },
      },
    })
  })

  it('publishes a registered schema in its request form when only requests use it', () => {
    const app = zodApp()
    const Draft = app.openAPIRegistry.register('Draft', z.object({ text: z.string() }))
    register(app, {
      method: 'post',
      path: '/drafts',
      request: { body: { content: { 'application/json': { schema: Draft } } } },
      responses: { 204: { description: 'Saved' } },
    })
    const doc = document31(app)
    expect(pick(doc, 'components', 'schemas')).toEqual({
      Draft: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
    })
    expect(
      pick(doc, 'paths', '/drafts', 'post', 'requestBody', 'content', 'application/json', 'schema')
    ).toEqual({ $ref: '#/components/schemas/Draft' })
  })

  it('merges sub-app definitions and keeps the option through basePath()', () => {
    const books = zodApp()
    register(books, {
      method: 'get',
      path: '/{id}',
      request: { params: z.object({ id: z.string() }) },
      responses: { 200: jsonResponse(z.object({ title: z.string() }).openapi('BookTitle')) },
    })
    const app = zodApp().basePath('/api').route('/books', books)
    const doc = document31(app)
    expect(Object.keys(pick(doc, 'paths') as object)).toEqual(['/api/books/{id}'])
    expect(pick(doc, 'components', 'schemas', 'BookTitle')).toEqual({
      type: 'object',
      properties: { title: { type: 'string' } },
      required: ['title'],
      additionalProperties: false,
    })
  })
})

describe('Named schemas', () => {
  it('supports recursive schemas named with .openapi()', () => {
    const Category = z
      .object({
        name: z.string(),
        get children() {
          return z.array(Category)
        },
      })
      .openapi('Category')
    const app = zodApp()
    register(app, {
      method: 'get',
      path: '/categories',
      responses: { 200: jsonResponse(Category) },
    })
    expect(pick(document31(app), 'components', 'schemas')).toEqual({
      Category: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          children: { type: 'array', items: { $ref: '#/components/schemas/Category' } },
        },
        required: ['name', 'children'],
        additionalProperties: false,
      },
    })
  })

  it('asks for a name when a recursive schema has none', () => {
    const Category = z.object({
      name: z.string(),
      get children() {
        return z.array(Category)
      },
    })
    const app = zodApp()
    register(app, {
      method: 'get',
      path: '/categories',
      responses: { 200: jsonResponse(Category) },
    })
    expect(() => document31(app)).toThrow('A recursive schema needs a name')
  })

  it('rejects two different schemas with the same name', () => {
    const app = zodApp()
    register(app, {
      method: 'get',
      path: '/a',
      responses: { 200: jsonResponse(z.object({ a: z.string() }).openapi('Thing')) },
    })
    register(app, {
      method: 'get',
      path: '/b',
      responses: { 200: jsonResponse(z.object({ b: z.string() }).openapi('Thing')) },
    })
    expect(() => document31(app)).toThrow('Different schemas are named "Thing".')
  })
})

describe('Generator options', () => {
  const app = zodApp()
  register(app, {
    method: 'get',
    path: '/pets',
    responses: {
      200: jsonResponse(
        z.object({
          zebra: z.string().openapi('Zebra'),
          pet: z.union([z.string(), z.number()]),
          ant: z.string().openapi('Ant'),
        })
      ),
    },
  })

  it('applies unionPreferredType and sortComponents', () => {
    const doc = app.getOpenAPI31Document(
      { openapi: '3.1.0', info },
      { unionPreferredType: 'oneOf', sortComponents: 'alphabetically' }
    )
    expect(invalidLocations(doc, '3.1')).toBeUndefined()
    expect(Object.keys(pick(doc, 'components', 'schemas') as object)).toEqual(['Ant', 'Zebra'])
    expect(pick(responseSchema(doc, '/pets', 'get'), 'properties', 'pet')).toEqual({
      oneOf: [{ type: 'string' }, { type: 'number' }],
    })
  })
})

describe('Official OpenAPI schemas', () => {
  const app = zodApp()
  register(app, {
    method: 'get',
    path: '/pets',
    responses: { 200: jsonResponse(z.object({ name: z.string() }).openapi('Pet')) },
  })
  const documents: Record<OpenAPIVersion, unknown> = {
    '3.0': app.getOpenAPIDocument({ openapi: '3.0.4', info }),
    '3.1': app.getOpenAPI31Document({ openapi: '3.1.2', info }),
    '3.2': app.getOpenAPI31Document({ openapi: '3.2.1', info }),
  }

  function withPetSchema(document: unknown, schema: unknown): unknown {
    const copy = JSON.parse(JSON.stringify(document)) as {
      components: { schemas: Record<string, unknown> }
    }
    copy.components.schemas['Pet'] = schema
    return copy
  }

  it.each(['3.0', '3.1', '3.2'] as const)('rejects a %s document without info', (version) => {
    expect(invalidLocations(documents[version], version)).toBeUndefined()
    const { info: _info, ...withoutInfo } = documents[version] as { info: unknown }
    expect(invalidLocations(withoutInfo, version)).toContain('#')
  })

  it.each(['3.1', '3.2'] as const)('checks Schema Objects in a %s document', (version) => {
    expect(
      invalidLocations(withPetSchema(documents[version], { type: 'strin' }), version)
    ).toContain('#/components/schemas/Pet/type')
  })

  it('rejects OpenAPI 3.1 forms in a 3.0 document', () => {
    expect(
      invalidLocations(withPetSchema(documents['3.0'], { type: ['string', 'null'] }), '3.0')
    ).toContain('#/components/schemas/Pet/type')
    expect(invalidLocations(withPetSchema(documents['3.0'], { const: 'cat' }), '3.0')).toContain(
      '#/components/schemas/Pet/const'
    )
  })

  it('validates a QUERY route in a document labeled OpenAPI 3.2', () => {
    const app = zodApp()
    register(app, {
      method: 'query',
      path: '/search',
      request: {
        body: { content: { 'application/json': { schema: z.object({ text: z.string() }) } } },
      },
      responses: { 200: jsonResponse(z.array(z.string())) },
    })
    expect(
      invalidLocations(app.getOpenAPI31Document({ openapi: '3.2.1', info }), '3.2')
    ).toBeUndefined()
  })
})
