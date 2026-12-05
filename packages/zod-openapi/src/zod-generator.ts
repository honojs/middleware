import { getOpenApiMetadata, getRefId } from '@asteasolutions/zod-to-openapi'
import type {
  OpenAPIRegistry,
  ResponseConfig,
  RouteConfig,
  ZodContentObject,
} from '@asteasolutions/zod-to-openapi'
import type { OpenAPIObject as OpenAPIObject30 } from 'openapi3-ts/oas30'
import type { OpenAPIObject as OpenAPIObject31 } from 'openapi3-ts/oas31'
import type { ZodType } from 'zod'
import { globalRegistry, toJSONSchema } from 'zod'
import { $ZodRegistry } from 'zod/v4/core'
import type { $ZodDiscriminatedUnionDef, $ZodType, $ZodTypes, $ZodUnionDef } from 'zod/v4/core'
import { isZod } from './zod-typeguard'

type JSONObject = { [key: string]: unknown }
type IO = 'input' | 'output'
type Definition = OpenAPIRegistry['definitions'][number]
type ObjectConfig = Omit<OpenAPIObject30, 'paths' | 'components' | 'webhooks'>

export type ZodGeneratorOptions = {
  unionPreferredType?: 'anyOf' | 'oneOf'
  sortComponents?: 'alphabetically'
}

const parameterLocations = {
  params: 'path',
  query: 'query',
  headers: 'header',
  cookies: 'cookie',
} as const

const isEqual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const schemaRef = (name: string) => `#/components/schemas/${name}`

const defOf = (schema: $ZodType) => (schema as $ZodTypes)._zod.def

const metadataOf = (schema: $ZodType): JSONObject => getOpenApiMetadata(schema as ZodType)

const refIdOf = (schema: $ZodType): string | undefined => getRefId(schema as ZodType)

function paramMetadataOf(schema: $ZodType): JSONObject {
  const { param } = metadataOf(schema)
  return typeof param === 'object' && param !== null ? (param as JSONObject) : {}
}

// The schema whose metadata `.openapi()` copies onto a modified schema, so that
// `Named.nullable()` or `Named.min(1)` does not claim the component name a second time.
function sourceOf(schema: $ZodType): $ZodType | undefined {
  if (schema._zod.parent) {
    return schema._zod.parent
  }
  const def = defOf(schema)
  switch (def.type) {
    case 'optional':
    case 'nullable':
    case 'default':
    case 'prefault':
    case 'nonoptional':
    case 'readonly':
    case 'catch':
    case 'promise':
      return def.innerType
    case 'pipe':
      return def.in
    default:
      return undefined
  }
}

// Exposes `.openapi()` metadata to `z.toJSONSchema()`. A component name becomes Zod's `id`,
// which makes Zod extract the schema into a definition instead of inlining it.
class OpenAPIMetadataRegistry extends $ZodRegistry<JSONObject> {
  readonly #unnamed = new WeakSet<$ZodType>()

  doNotName(schema: $ZodType): void {
    this.#unnamed.add(schema)
  }

  override get(schema: $ZodType): JSONObject | undefined {
    const source = sourceOf(schema)
    const { param: _param, ...openapi } = metadataOf(schema)
    const inherited = source ? metadataOf(source) : {}
    const meta: JSONObject = { ...globalRegistry.get(schema) }
    for (const [key, value] of Object.entries(openapi)) {
      if (key !== 'id' && !isEqual(inherited[key], value)) {
        meta[key] = value
      }
    }
    const refId = refIdOf(schema)
    if (refId && !this.#unnamed.has(schema) && (!source || refIdOf(source) !== refId)) {
      meta.id = refId
    }
    return Object.keys(meta).length > 0 ? meta : undefined
  }
}

function rewriteRefs<T>(value: T, rootName: string | undefined): T {
  if (Array.isArray(value)) {
    return value.map((item: unknown) => rewriteRefs(item, rootName)) as T
  }
  if (typeof value !== 'object' || value === null) {
    return value
  }
  const result: JSONObject = {}
  for (const [key, child] of Object.entries(value)) {
    if (key === '$ref' && typeof child === 'string') {
      result[key] = rewriteRef(child, rootName)
    } else {
      result[key] = rewriteRefs(child, rootName)
    }
  }
  return result as T
}

function rewriteRef(ref: string, rootName: string | undefined): string {
  if (ref === '#') {
    if (!rootName) {
      throw new Error(unnamedRecursionMessage)
    }
    return schemaRef(rootName)
  }
  const match = /^#\/(?:\$defs|definitions)\/(.+)$/.exec(ref)
  return match ? schemaRef(match[1]) : ref
}

const unnamedRecursionMessage =
  'A recursive schema needs a name. Name it with `.openapi(name)` or `.meta({ id: name })`.'

function collectRefs(value: unknown, refs: Set<string>): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectRefs(item, refs)
    }
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, child] of Object.entries(value)) {
      if (key === '$ref' && typeof child === 'string') {
        refs.add(child)
      } else {
        collectRefs(child, refs)
      }
    }
  }
  return refs
}

function renameRefsInPlace(value: unknown, renames: Map<string, string>): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      renameRefsInPlace(item, renames)
    }
  } else if (typeof value === 'object' && value !== null) {
    const object = value as JSONObject
    for (const [key, child] of Object.entries(object)) {
      if (key === '$ref' && typeof child === 'string') {
        object[key] = renames.get(child) ?? child
      } else if (key === 'mapping' && typeof child === 'object' && child !== null) {
        const mapping = child as Record<string, string>
        for (const [value, ref] of Object.entries(mapping)) {
          mapping[value] = renames.get(ref) ?? ref
        }
      } else {
        renameRefsInPlace(child, renames)
      }
    }
  }
}

class SchemaRenderer {
  readonly metadata: OpenAPIMetadataRegistry = new OpenAPIMetadataRegistry()
  readonly #target: 'openapi-3.0' | 'draft-2020-12'
  readonly #options: ZodGeneratorOptions
  readonly #named: Record<IO, Map<string, JSONObject>> = { input: new Map(), output: new Map() }
  readonly #inputSchemas: JSONObject[] = []

  constructor(version: '3.0' | '3.1', options: ZodGeneratorOptions) {
    this.#target = version === '3.0' ? 'openapi-3.0' : 'draft-2020-12'
    this.#options = options
  }

  has(name: string): boolean {
    return this.#named.input.has(name) || this.#named.output.has(name)
  }

  render(schema: ZodType, io: IO): JSONObject {
    const { unionPreferredType } = this.#options
    const generated = toJSONSchema(schema, {
      target: this.#target,
      io,
      metadata: this.metadata,
      unrepresentable: 'any',
      override: ({ zodSchema, jsonSchema }) => {
        const def = zodSchema._zod.def
        if (def.type === 'date') {
          jsonSchema.type = 'string'
          jsonSchema.format = 'date-time'
        } else if (def.type === 'bigint') {
          jsonSchema.type = 'string'
          jsonSchema.pattern = '^-?\\d+$'
        } else if (def.type === 'union') {
          const discriminator = this.#discriminator(def)
          if (discriminator) {
            jsonSchema.discriminator = discriminator
          }
          if (unionPreferredType === 'oneOf' && jsonSchema.anyOf) {
            jsonSchema.oneOf = jsonSchema.anyOf
            delete jsonSchema.anyOf
          }
        }
        // In OpenAPI 3.0 `nullable` does not widen an `enum`, so null has to be one of its values.
        if (jsonSchema.nullable === true && Array.isArray(jsonSchema.enum)) {
          if (!jsonSchema.enum.includes(null)) {
            jsonSchema.enum = [...jsonSchema.enum, null]
          }
        }
      },
    })
    const { $schema: _schema, $defs, definitions, ...root } = generated
    const rootName = this.metadata.get(schema)?.id
    const name = typeof rootName === 'string' ? rootName : undefined
    for (const [id, definition] of Object.entries({ ...$defs, ...(definitions as JSONObject) })) {
      if (id.startsWith('__schema')) {
        throw new Error(unnamedRecursionMessage)
      }
      this.#addNamed(io, id, rewriteRefs(definition as JSONObject, name))
    }
    let result: JSONObject
    if (name) {
      this.#addNamed(io, name, rewriteRefs(root, name))
      result = { $ref: schemaRef(name) }
    } else {
      result = rewriteRefs(root, undefined)
    }
    if (io === 'input') {
      this.#inputSchemas.push(result)
    }
    return result
  }

  // Like zod-to-openapi, a discriminated union of named objects maps each string
  // discriminator value to the object's component.
  #discriminator(
    def: $ZodUnionDef | $ZodDiscriminatedUnionDef
  ): { propertyName: string; mapping: Record<string, string> } | undefined {
    if (!('discriminator' in def)) {
      return undefined
    }
    const mapping: Record<string, string> = {}
    for (const option of def.options) {
      const name = this.metadata.get(option)?.id
      const values = option._zod.propValues?.[def.discriminator]
      if (typeof name !== 'string' || !values) {
        return undefined
      }
      for (const value of values) {
        if (typeof value === 'string') {
          mapping[value] = schemaRef(name)
        }
      }
    }
    return { propertyName: def.discriminator, mapping }
  }

  #addNamed(io: IO, name: string, schema: JSONObject): void {
    // Zod versions before 4.4 leave the `id` used for naming in the output.
    if (schema.id === name) {
      delete schema.id
    }
    const existing = this.#named[io].get(name)
    if (existing && !isEqual(existing, schema)) {
      throw new Error(`Different schemas are named "${name}".`)
    }
    this.#named[io].set(name, schema)
  }

  // A named schema used for both requests and responses keeps its name for the response form.
  // If the request form differs, it is published as `<name>Input` and requests refer to that.
  components(): Record<string, JSONObject> {
    const { input, output } = this.#named
    const split = new Set<string>()
    for (const [name, schema] of input) {
      const outputSchema = output.get(name)
      if (outputSchema && !isEqual(outputSchema, schema)) {
        split.add(name)
      }
    }
    let changed = split.size > 0
    while (changed) {
      changed = false
      for (const [name, schema] of input) {
        if (split.has(name) || !output.has(name)) {
          continue
        }
        const refs = collectRefs(schema, new Set())
        if ([...split].some((splitName) => refs.has(schemaRef(splitName)))) {
          split.add(name)
          changed = true
        }
      }
    }

    const renames = new Map([...split].map((name) => [schemaRef(name), schemaRef(`${name}Input`)]))
    for (const schema of this.#inputSchemas) {
      renameRefsInPlace(schema, renames)
    }

    const schemas: Record<string, JSONObject> = Object.fromEntries(output)
    for (const [name, schema] of input) {
      renameRefsInPlace(schema, renames)
      if (!split.has(name)) {
        schemas[name] ??= schema
        continue
      }
      const inputName = `${name}Input`
      if (input.has(inputName) || output.has(inputName)) {
        throw new Error(
          `The request form of "${name}" differs from its response form, and "${inputName}" is already taken.`
        )
      }
      schemas[inputName] = schema
    }
    return this.#options.sortComponents === 'alphabetically'
      ? Object.fromEntries(Object.entries(schemas).sort(([a], [b]) => a.localeCompare(b)))
      : schemas
  }
}

function objectShape(schema: $ZodType, location: string): Record<string, $ZodType> {
  const def = defOf(schema)
  if (def.type === 'object') {
    return def.shape
  }
  if (def.type === 'pipe') {
    return objectShape(def.in._zod.def.type === 'transform' ? def.out : def.in, location)
  }
  throw new Error(`The ${location} parameters must be described by a \`z.object()\`.`)
}

function assertParameter(
  name: string,
  location: string,
  declared: unknown,
  field: 'name' | 'location'
): void {
  const actual = field === 'name' ? name : location
  if (declared !== undefined && declared !== actual) {
    throw new Error(
      `Conflicting ${field} for the ${location} parameter "${name}": it is declared as ${JSON.stringify(declared)}.`
    )
  }
}

class DocumentBuilder {
  readonly #renderer: SchemaRenderer
  readonly #registeredParameters = new Map<string, { name: string; location: string }>()
  readonly #parameterComponents: Record<string, JSONObject> = {}

  constructor(renderer: SchemaRenderer) {
    this.#renderer = renderer
  }

  get parameterComponents(): Record<string, JSONObject> {
    return this.#parameterComponents
  }

  registerParameter(schema: ZodType): void {
    const refId = refIdOf(schema)
    const { name, in: location } = paramMetadataOf(schema)
    if (!refId || typeof location !== 'string') {
      throw new Error('A registered parameter needs `param.in`.')
    }
    const parameterName = typeof name === 'string' ? name : refId
    this.#renderer.metadata.doNotName(schema)
    this.#registeredParameters.set(refId, { name: parameterName, location })
    this.#parameterComponents[refId] = this.#parameter(parameterName, location, schema)
  }

  operation(route: RouteConfig): JSONObject {
    const { method: _method, path: _path, request, responses, ...operation } = route
    const result: JSONObject = { ...operation }
    const parameters: unknown[] = []
    for (const [key, location] of Object.entries(parameterLocations)) {
      const schemas = request?.[key as keyof typeof parameterLocations]
      for (const schema of Array.isArray(schemas) ? schemas : schemas ? [schemas] : []) {
        parameters.push(...this.#parameters(schema as ZodType, location))
      }
    }
    if (parameters.length > 0 || operation.parameters) {
      result.parameters = [...(operation.parameters ?? []), ...parameters]
    }
    if (request?.body) {
      result.requestBody = {
        ...request.body,
        content: this.#content(request.body.content, 'input'),
      }
    }
    result.responses = Object.fromEntries(
      Object.entries(responses).map(([status, response]) => [status, this.#response(response)])
    )
    return result
  }

  #parameters(schema: ZodType, location: string): unknown[] {
    const { type } = defOf(schema)
    if (type !== 'object' && type !== 'pipe') {
      const refId = refIdOf(schema)
      if (refId !== undefined && this.#registeredParameters.get(refId)?.location === location) {
        return [{ $ref: `#/components/parameters/${refId}` }]
      }
      const { name } = paramMetadataOf(schema)
      if (typeof name !== 'string') {
        throw new Error(
          `A ${location} parameter needs \`param.name\` when it is not in a \`z.object()\`.`
        )
      }
      return [this.#parameter(name, location, schema)]
    }
    return Object.entries(objectShape(schema, location)).map(([name, field]) => {
      const refId = refIdOf(field)
      const registered = refId === undefined ? undefined : this.#registeredParameters.get(refId)
      if (registered) {
        assertParameter(name, location, registered.name, 'name')
        assertParameter(name, location, registered.location, 'location')
        return { $ref: `#/components/parameters/${refId}` }
      }
      const { name: declaredName, in: declaredLocation } = paramMetadataOf(field)
      assertParameter(name, location, declaredName, 'name')
      assertParameter(name, location, declaredLocation, 'location')
      return this.#parameter(name, location, field as ZodType)
    })
  }

  #parameter(name: string, location: string, schema: ZodType): JSONObject {
    const { description } = metadataOf(schema)
    const { name: _name, in: _in, ...paramMetadata } = paramMetadataOf(schema)
    return {
      name,
      in: location,
      required: location === 'path' || schema._zod.optin === undefined,
      ...(description === undefined ? {} : { description }),
      ...paramMetadata,
      schema: this.#renderer.render(schema, 'input'),
    }
  }

  #content(content: ZodContentObject, io: IO): JSONObject {
    const result: JSONObject = {}
    for (const [mediaType, media] of Object.entries(content)) {
      if (!media || '$ref' in media) {
        result[mediaType] = media
        continue
      }
      const rendered: JSONObject = { ...media }
      for (const key of ['schema', 'itemSchema'] as const) {
        const schema = media[key]
        if (isZod(schema)) {
          rendered[key] = this.#renderer.render(schema as ZodType, io)
        }
      }
      result[mediaType] = rendered
    }
    return result
  }

  #response(response: ResponseConfig | { $ref: string }): unknown {
    if ('$ref' in response) {
      return response
    }
    const result: JSONObject = { ...response }
    if (response.content) {
      result.content = this.#content(response.content, 'output')
    }
    if (isZod(response.headers)) {
      const shape = objectShape(response.headers as ZodType, 'response header')
      result.headers = Object.fromEntries(
        Object.entries(shape).map(([name, field]) => {
          const { description } = metadataOf(field)
          const { name: _name, in: _in, ...paramMetadata } = paramMetadataOf(field)
          const header: JSONObject = {
            required: field._zod.optout === undefined,
            ...(description === undefined ? {} : { description }),
            ...paramMetadata,
            schema: this.#renderer.render(field as ZodType, 'output'),
          }
          return [name, header]
        })
      )
    }
    return result
  }
}

function generate(
  definitions: Definition[],
  config: ObjectConfig,
  version: '3.0' | '3.1',
  options: ZodGeneratorOptions
): JSONObject {
  const renderer = new SchemaRenderer(version, options)
  const builder = new DocumentBuilder(renderer)
  const components: Record<string, JSONObject> = {}
  const paths: Record<string, JSONObject> = {}
  const webhooks: Record<string, JSONObject> = {}
  const registeredSchemas: ZodType[] = []

  for (const definition of definitions) {
    if (definition.type === 'parameter') {
      builder.registerParameter(definition.schema)
    }
  }
  for (const definition of definitions) {
    switch (definition.type) {
      case 'component':
        components[definition.componentType] ??= {}
        components[definition.componentType][definition.name] = definition.component
        break
      case 'schema':
        registeredSchemas.push(definition.schema)
        break
      case 'route':
        paths[definition.route.path] ??= {}
        paths[definition.route.path][definition.route.method] = builder.operation(definition.route)
        break
      case 'webhook':
        webhooks[definition.webhook.path] ??= {}
        webhooks[definition.webhook.path][definition.webhook.method] = builder.operation(
          definition.webhook
        )
        break
      case 'parameter':
        break
    }
  }
  for (const schema of registeredSchemas) {
    const name = renderer.metadata.get(schema)?.id
    if (typeof name !== 'string' || !renderer.has(name)) {
      renderer.render(schema, 'output')
    }
  }

  const schemas = renderer.components()
  if (Object.keys(schemas).length > 0) {
    const rawSchemas = components.schemas ?? {}
    for (const name of Object.keys(schemas)) {
      if (name in rawSchemas) {
        throw new Error(`The schema component "${name}" is registered twice.`)
      }
    }
    components.schemas = { ...rawSchemas, ...schemas }
  }
  if (Object.keys(builder.parameterComponents).length > 0) {
    components.parameters = { ...components.parameters, ...builder.parameterComponents }
  }

  return {
    ...config,
    ...(Object.keys(components).length > 0 ? { components } : {}),
    paths,
    ...(version === '3.1' && Object.keys(webhooks).length > 0 ? { webhooks } : {}),
  }
}

// The document is assembled from the user's config and Zod's JSON Schema output for the
// target OpenAPI version, so its shape is the OpenAPI object of that version.
export function generateZodDocument30(
  definitions: Definition[],
  config: ObjectConfig,
  options: ZodGeneratorOptions = {}
): OpenAPIObject30 {
  return generate(definitions, config, '3.0', options) as unknown as OpenAPIObject30
}

export function generateZodDocument31(
  definitions: Definition[],
  config: ObjectConfig,
  options: ZodGeneratorOptions = {}
): OpenAPIObject31 {
  return generate(definitions, config, '3.1', options) as unknown as OpenAPIObject31
}
