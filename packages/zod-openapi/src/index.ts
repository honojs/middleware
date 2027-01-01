/* eslint-disable @typescript-eslint/no-explicit-any */
import type {
  RouteConfig as RouteConfigBase,
  ZodContentObject,
  ZodMediaTypeObject,
  ZodRequestBody,
} from '@asteasolutions/zod-to-openapi'
import {
  OpenAPIRegistry,
  OpenApiGeneratorV3,
  OpenApiGeneratorV31,
  extendZodWithOpenApi,
  getOpenApiMetadata,
} from '@asteasolutions/zod-to-openapi'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import type {
  Context,
  Env,
  ErrorHandler,
  Handler,
  Input,
  MiddlewareHandler,
  NotFoundHandler,
  Schema,
  ToSchema,
  TypedResponse,
  ValidationTargets,
} from 'hono'
import type { HonoBase } from 'hono/hono-base'
import { HTTPException } from 'hono/http-exception'
import type { H, MergePath, MergeSchemaPath } from 'hono/types'
import type {
  ClientErrorStatusCode,
  InfoStatusCode,
  RedirectStatusCode,
  ServerErrorStatusCode,
  StatusCode,
  SuccessStatusCode,
} from 'hono/utils/http-status'
import type { JSONParsed, RemoveBlankRecord } from 'hono/utils/types'
import { mergePath } from 'hono/utils/url'
import type { InferInput } from 'hono/validator'
import type { OpenAPIObject } from 'openapi3-ts/oas30'
import type { OpenAPIObject as OpenAPIV31bject } from 'openapi3-ts/oas31'
import type { ZodError } from 'zod'
import { z, ZodType } from 'zod'
import { isZod } from './zod-typeguard'

type MaybePromise<T> = Promise<T> | T

// Allowed hook return type for a handler response type `T`. A hook returns nothing
// to let the handler run, so an async hook may resolve to `undefined` as well.
type HookResponse<T> = MaybePromise<Awaited<T> | void>

export type RouteConfig = RouteConfigBase & {
  middleware?: H | H[]
  hide?: boolean
}

type RequestTypes = {
  body?: ZodRequestBody
  params?: ZodType
  query?: ZodType
  cookies?: ZodType
  headers?: ZodType | ZodType[]
}

// What may follow `json` in a JSON media type. `application/jsonl` is not JSON.
type JsonEnd = '' | `;${string}` | ` ${string}`

type IsJson<T> = T extends string
  ? T extends `application/${infer Start}json${infer End}`
    ? [Start, End] extends ['' | `${string}+` | `vnd.${string}+`, JsonEnd]
      ? 'json'
      : never
    : never
  : never

type IsForm<T> = T extends string
  ? T extends
      | `multipart/form-data${infer _Rest}`
      | `application/x-www-form-urlencoded${infer _Rest}`
    ? 'form'
    : never
  : never

// `Code` is the already-resolved status code (see RouteConfigToTypedResponse,
// which binds ExtractStatusCode<Status> once and passes the result in).
type ReturnJsonOrTextOrResponse<
  ContentType,
  Content,
  Code extends StatusCode,
> = ContentType extends string
  ? ContentType extends `application/${infer Start}json${infer End}`
    ? [Start, End] extends ['' | `${string}+` | `vnd.${string}+`, JsonEnd]
      ? TypedResponse<JSONParsed<Content>, Code, 'json'>
      : Response
    : ContentType extends `text/plain${infer _Rest}`
      ? TypedResponse<Content, Code, 'text'>
      : Response
  : never

type RequestPart<R extends RouteConfig, Part extends string> = Part extends keyof R['request']
  ? R['request'][Part]
  : {}

type InputTypeBase<
  R extends RouteConfig,
  Part extends string,
  Type extends keyof ValidationTargets,
> = R['request'] extends RequestTypes
  ? // Bind the resolved part schema once instead of re-indexing RequestPart
    // (and re-deriving z.input) at every use site below.
    RequestPart<R, Part> extends infer Schema extends ZodType
    ? {
        // Params, query, headers and cookies always arrive as strings, so a
        // non-string schema input (e.g. `z.number()` or `z.coerce.number()`)
        // is mapped to the type the client actually sends. Mirrors
        // `@hono/zod-validator`.
        in: {
          [K in Type]: [z.input<Schema>] extends [ValidationTargets[K]]
            ? z.input<Schema>
            : InferInput<z.input<Schema>, K>
        }
        out: { [K in Type]: z.output<Schema> }
      }
    : {}
  : {}

type InputTypeJson<R extends RouteConfig> = R['request'] extends RequestTypes
  ? R['request']['body'] extends ZodRequestBody
    ? R['request']['body']['content'] extends infer Content extends ZodContentObject
      ? IsJson<keyof Content> extends never
        ? {}
        : Content[keyof Content] extends Record<'schema', infer Schema extends ZodType<any>>
          ? { in: { json: z.input<Schema> }; out: { json: z.output<Schema> } }
          : {}
      : {}
    : {}
  : {}

type InputTypeForm<R extends RouteConfig> = R['request'] extends RequestTypes
  ? R['request']['body'] extends ZodRequestBody
    ? R['request']['body']['content'] extends infer Content extends ZodContentObject
      ? IsForm<keyof Content> extends never
        ? {}
        : Content[keyof Content] extends Record<'schema', infer Schema extends ZodType<any>>
          ? { in: { form: z.input<Schema> }; out: { form: z.output<Schema> } }
          : {}
      : {}
    : {}
  : {}

type InputTypeParam<R extends RouteConfig> = InputTypeBase<R, 'params', 'param'>
type InputTypeQuery<R extends RouteConfig> = InputTypeBase<R, 'query', 'query'>
type InputTypeHeader<R extends RouteConfig> = InputTypeBase<R, 'headers', 'header'>
type InputTypeCookie<R extends RouteConfig> = InputTypeBase<R, 'cookies', 'cookie'>

type ExtractContent<T> = T extends {
  [K in keyof T]: infer A
}
  ? A extends Record<'schema', infer Schema extends ZodType>
    ? z.infer<Schema>
    : never
  : never

type StatusCodeRangeDefinitions = {
  '1XX': InfoStatusCode
  '2XX': SuccessStatusCode
  '3XX': RedirectStatusCode
  '4XX': ClientErrorStatusCode
  '5XX': ServerErrorStatusCode
}
type RouteConfigStatusCode = keyof StatusCodeRangeDefinitions | StatusCode
type ExtractStatusCode<T extends RouteConfigStatusCode> = T extends keyof StatusCodeRangeDefinitions
  ? StatusCodeRangeDefinitions[T]
  : `${T}` extends `${infer Code extends number}`
    ? Code extends StatusCode
      ? Code
      : T
    : T
// Numeric enum keys intersect to `never` against literal unions in TypeScript,
// so keep distributive matches via Extract alongside the intersection for index signatures.
type DefinedStatusCodes<R extends RouteConfig> =
  | (keyof R['responses'] & RouteConfigStatusCode)
  | Extract<keyof R['responses'], RouteConfigStatusCode>
export type RouteConfigToTypedResponse<R extends RouteConfig> =
  | {
      // Resolve the status code once and reuse it across both branches.
      [Status in DefinedStatusCodes<R>]: ExtractStatusCode<Status> extends infer Code extends
        StatusCode
        ? R['responses'][Status] extends { content: infer Content }
          ? undefined extends Content
            ? never
            : ReturnJsonOrTextOrResponse<keyof Content, ExtractContent<Content>, Code>
          : TypedResponse<{}, Code, string>
        : never
    }[DefinedStatusCodes<R>]
  | ('default' extends keyof R['responses']
      ? Exclude<StatusCode, ExtractStatusCode<DefinedStatusCodes<R>>> extends infer Code extends
          StatusCode
        ? R['responses']['default'] extends { content: infer Content }
          ? undefined extends Content
            ? never
            : ReturnJsonOrTextOrResponse<keyof Content, ExtractContent<Content>, Code>
          : TypedResponse<{}, Code, string>
        : never
      : never)

// Allowed handler return type for a route config. The bare `R` keeps the
// conditional distributive, so unions of routes keep each member's response type.
type RouteHandlerResponse<R extends RouteConfig> = R extends {
  responses: { [statusCode: number]: { content: { [mediaType: string]: ZodMediaTypeObject } } }
}
  ? MaybePromise<RouteConfigToTypedResponse<R>>
  : MaybePromise<RouteConfigToTypedResponse<R>> | MaybePromise<Response>

// The openapi() signature needs the projected response for both contextual
// handler checking and the returned Hono schema. Bind it inside one internal alias
// without introducing an inference-blocking public generic.
type BoundRouteResponseTypes<R extends RouteConfig> = R extends RouteConfig
  ? [RouteConfigToTypedResponse<R>] extends [infer Output]
    ? {
        output: Output
        handler: R extends {
          responses: {
            [statusCode: number]: { content: { [mediaType: string]: ZodMediaTypeObject } }
          }
        }
          ? MaybePromise<Output>
          : MaybePromise<Output> | MaybePromise<Response>
      }
    : never
  : never

export type Hook<T, E extends Env, P extends string, R> = (
  result: { target: keyof ValidationTargets } & (
    | {
        success: true
        data: T
      }
    | {
        success: false
        error: ZodError
      }
  ),
  c: Context<E, P>
) => R

type ConvertPathType<T extends string> = T extends `${infer Start}/{${infer Param}}${infer Rest}`
  ? `${Start}/:${Param}${ConvertPathType<Rest>}`
  : T

export type OpenAPIHonoOptions<E extends Env> = {
  defaultHook?: Hook<any, E, any, any>
}
type HonoInit<E extends Env> = ConstructorParameters<typeof Hono>[0] & OpenAPIHonoOptions<E>

/**
 * Turns `T | T[] | undefined` into `T[]`
 */
type AsArray<T> = T extends undefined // TODO move to utils?
  ? []
  : T extends any[]
    ? T
    : [T]

/**
 * Like simplify but recursive
 */
export type DeepSimplify<T> = {
  // TODO move to utils?
  [KeyType in keyof T]: T[KeyType] extends Record<string, unknown>
    ? DeepSimplify<T[KeyType]>
    : T[KeyType]
} & {}

/**
 * Helper to infer generics from {@link MiddlewareHandler}
 */
export type OfHandlerType<T extends MiddlewareHandler> =
  T extends MiddlewareHandler<infer E, infer P, infer I>
    ? {
        env: E
        path: P
        input: I
      }
    : never

/**
 * Reduce a tuple of middleware handlers into a single
 * handler representing the composition of all
 * handlers.
 */
export type MiddlewareToHandlerType<M extends MiddlewareHandler<any, any, any>[]> = M extends [
  infer First,
  infer Second,
  ...infer Rest,
]
  ? First extends MiddlewareHandler<any, any, any>
    ? Second extends MiddlewareHandler<any, any, any>
      ? Rest extends MiddlewareHandler<any, any, any>[] // Ensure Rest is an array of MiddlewareHandler
        ? MiddlewareToHandlerType<
            [
              MiddlewareHandler<
                DeepSimplify<OfHandlerType<First>['env'] & OfHandlerType<Second>['env']>, // Combine envs
                OfHandlerType<First>['path'], // Keep path from First
                OfHandlerType<First>['input'] // Keep input from First
              >,
              ...Rest,
            ]
          >
        : never
      : never
    : never
  : M extends [infer Last]
    ? Last // Return the last remaining handler in the array
    : MiddlewareHandler<Env>

type RouteMiddlewareParams<R extends RouteConfig> = OfHandlerType<
  MiddlewareToHandlerType<AsArray<R['middleware']>>
>

export type RouteConfigToEnv<R extends RouteConfig> =
  RouteMiddlewareParams<R> extends never ? Env : RouteMiddlewareParams<R>['env']

export type RouteHandler<
  R extends RouteConfig,
  E extends Env = RouteConfigToEnv<R>,
  I extends Input = ComputeInput<R>,
  P extends string = ConvertPathType<R['path']>,
  // If a response type is defined, only the typed response is allowed.
> = Handler<E, P, I, RouteHandlerResponse<R>>

export type RouteHook<
  R extends RouteConfig,
  E extends Env = RouteConfigToEnv<R>,
  I extends Input = ComputeInput<R>,
  P extends string = ConvertPathType<R['path']>,
> = Hook<I, E, P, HookResponse<RouteConfigToTypedResponse<R> | Response>>

type OpenAPIObjectConfig = Parameters<
  InstanceType<typeof OpenApiGeneratorV3>['generateDocument']
>[0]

export type OpenAPIObjectConfigure<E extends Env, P extends string> =
  | OpenAPIObjectConfig
  | ((context: Context<E, P>) => OpenAPIObjectConfig)

export type OpenAPIGeneratorOptions = ConstructorParameters<typeof OpenApiGeneratorV3>[1]

export type OpenAPIGeneratorConfigure<E extends Env, P extends string> =
  | OpenAPIGeneratorOptions
  | ((context: Context<E, P>) => OpenAPIGeneratorOptions)

/**
 * Utility type to convert Hono types to OpenAPIHono types.
 * Replaces Hono return types with OpenAPIHono in function signatures.
 *
 * @example
 * ```ts
 * type MyOpenAPIHono = HonoToOpenAPIHono<Hono<Env>>
 * ```
 */
export type HonoToOpenAPIHono<T> =
  T extends Hono<infer E, infer S, infer B> ? OpenAPIHono<E, S, B> : T

/**
 * Converts a Hono instance to OpenAPIHono type.
 * Use this function to restore the OpenAPIHono type after chaining methods like `get`, `post`, `use`, etc.
 * @example
 * ```ts
 * import { OpenAPIHono, $ } from '@hono/zod-openapi'
 *
 * const app = $(
 *   new OpenAPIHono().use(middleware)
 * )
 * app.openapi(route, handler)
 * ```
 */
export const $ = <T extends Hono<any, any, any>>(app: T): HonoToOpenAPIHono<T> => {
  return app as HonoToOpenAPIHono<T>
}

// Helper: Consolidate all Input types (Query, Param, Json, etc.)
type ComputeInput<R extends RouteConfig> = InputTypeParam<R> &
  InputTypeQuery<R> &
  InputTypeHeader<R> &
  InputTypeCookie<R> &
  InputTypeForm<R> &
  InputTypeJson<R>

// Helper: Calculate the expected Handler type for a specific RouteConfig
type HandlerFromRoute<R extends RouteConfig, E extends Env> = Handler<
  // use the env from the middleware if it's defined
  R['middleware'] extends MiddlewareHandler[] | MiddlewareHandler
    ? RouteMiddlewareParams<R>['env'] & E
    : E,
  ConvertPathType<R['path']>,
  ComputeInput<R>,
  RouteHandlerResponse<R>
>

type HookFromRoute<R extends RouteConfig, E extends Env> =
  | Hook<ComputeInput<R>, E, ConvertPathType<R['path']>, HookResponse<RouteHandlerResponse<R>>>
  | undefined

// Merge each batch entry's schema into one normalized route map.
type SchemaFromRoute<Entry, BasePath extends string> = Entry extends {
  route: infer R extends RouteConfig
  addRoute?: infer AddRoute
}
  ? [AddRoute] extends [false]
    ? {}
    : ToSchema<
        R['method'],
        MergePath<BasePath, ConvertPathType<R['path']>>,
        ComputeInput<R>,
        RouteConfigToTypedResponse<R>
      >
  : {}

type UnionToIntersection<T> = (T extends unknown ? (value: T) => void : never) extends (
  value: infer Intersection
) => void
  ? Intersection
  : never

type NormalizeSchema<S> = { [Path in keyof S]: S[Path] }

type SchemaFromRoutes<
  Routes extends readonly { route: RouteConfig; addRoute?: boolean }[],
  BasePath extends string,
> = number extends Routes['length']
  ? {}
  : Routes extends readonly []
    ? {}
    : NormalizeSchema<UnionToIntersection<SchemaFromRoute<Routes[number], BasePath>>>

export type OpenAPIRoute<
  R extends RouteConfig = RouteConfig,
  E extends Env = Env,
  AddRoute extends boolean | undefined = boolean | undefined,
> = {
  route: R
  handler: HandlerFromRoute<R, E>
  hook?: HookFromRoute<R, E>
  addRoute?: AddRoute
}

export const defineOpenAPIRoute = <
  R extends RouteConfig,
  E extends Env = Env,
  const AddRoute extends boolean | undefined = undefined,
>(
  def: OpenAPIRoute<R, E, AddRoute>
): OpenAPIRoute<R, E, AddRoute> => {
  return def
}

export class OpenAPIHono<
  E extends Env = Env,
  S extends Schema = {},
  BasePath extends string = '/',
> extends Hono<E, S, BasePath> {
  openAPIRegistry: OpenAPIRegistry
  defaultHook?: OpenAPIHonoOptions<E>['defaultHook']
  #parentApp?: OpenAPIHono<any, any, any>
  #notFoundHandler?: NotFoundHandler<E>

  constructor(init?: HonoInit<E>) {
    super(init)
    this.openAPIRegistry = new OpenAPIRegistry()
    this.defaultHook = init?.defaultHook

    // Hono keeps the notFound() handler private, so remember it here for basePath()
    const notFound = this.notFound
    this.notFound = (handler) => {
      this.#notFoundHandler = handler
      return notFound(handler)
    }
  }

  #resolveDefaultHook(): OpenAPIHonoOptions<any>['defaultHook'] {
    if (this.defaultHook) {
      return this.defaultHook
    }
    const seen = new Set<OpenAPIHono<any, any, any>>([this])
    let parent = this.#parentApp
    while (parent && !seen.has(parent)) {
      if (parent.defaultHook) {
        return parent.defaultHook
      }
      seen.add(parent)
      parent = parent.#parentApp
    }
    return undefined
  }

  /**
   *
   * @param {RouteConfig} route - The route definition which you create with `createRoute()`.
   * @param {Handler} handler - The handler. If you want to return a JSON object, you should specify the status code with `c.json()`.
   * @param {Hook} hook - Optional. The hook method defines what it should do after validation.
   * @example
   * app.openapi(
   *   route,
   *   (c) => {
   *     // ...
   *     return c.json(
   *       {
   *         age: 20,
   *         name: 'Young man',
   *       },
   *       200 // You should specify the status code even if it's 200.
   *     )
   *   },
   *  (result, c) => {
   *    if (!result.success) {
   *      return c.json(
   *        {
   *          code: 400,
   *          message: 'Custom Message',
   *        },
   *        400
   *      )
   *    }
   *  }
   *)
   */
  openapi = <
    R extends RouteConfig,
    I extends Input = ComputeInput<R>,
    P extends string = ConvertPathType<R['path']>,
  >(
    { middleware: routeMiddleware, hide, ...route }: R,
    handler: Handler<
      // use the env from the middleware if it's defined
      R['middleware'] extends MiddlewareHandler[] | MiddlewareHandler
        ? RouteMiddlewareParams<R>['env'] & E
        : E,
      P,
      I,
      // If a response type is defined, only the typed response is allowed.
      BoundRouteResponseTypes<R>['handler']
    >,
    hook: Hook<I, E, P, HookResponse<BoundRouteResponseTypes<R>['handler']>> | undefined = undefined // eslint-disable-line @typescript-eslint/no-useless-default-assignment
  ): OpenAPIHono<
    E,
    S & ToSchema<R['method'], MergePath<BasePath, P>, I, BoundRouteResponseTypes<R>['output']>,
    BasePath
  > => {
    if (!hide) {
      this.openAPIRegistry.registerPath(route)
    }

    const effectiveHook =
      hook ??
      ((result: any, c: any) => {
        const resolved = this.#resolveDefaultHook()
        return resolved ? resolved(result, c) : undefined
      })

    const validators: MiddlewareHandler[] = []

    if (route.request?.query) {
      const validator = zValidator('query', route.request.query as any, effectiveHook as any)
      validators.push(validator as any)
    }

    if (route.request?.params) {
      const validator = zValidator('param', route.request.params as any, effectiveHook as any)
      validators.push(validator as any)
    }

    if (route.request?.headers) {
      const validator = zValidator('header', route.request.headers as any, effectiveHook as any)
      validators.push(validator as any)
    }

    if (route.request?.cookies) {
      const validator = zValidator('cookie', route.request.cookies as any, effectiveHook as any)
      validators.push(validator as any)
    }

    const bodyContent = route.request?.body?.content

    if (bodyContent) {
      const declaredMediaTypes = Object.keys(bodyContent)
      const bodyTargets = new Set(
        declaredMediaTypes.flatMap((mediaType) => {
          const schema = (bodyContent[mediaType] as ZodMediaTypeObject | undefined)?.schema
          const target = getBodyTarget(mediaType)
          return target && isZod(schema) ? [target] : []
        })
      )
      if (bodyTargets.size > 0) {
        const mediaTypeGate: MiddlewareHandler = async (c, next) => {
          // The validators below replace these when they run
          for (const target of bodyTargets) {
            c.req.addValidatedData(target, {})
          }
          const contentType = c.req.header('content-type')
          if (contentType) {
            if (selectMediaTypes(contentType, declaredMediaTypes).length === 0) {
              throw new HTTPException(415, { message: 'Unsupported Media Type' })
            }
          } else if (await hasRequestBody(c)) {
            throw new HTTPException(415, { message: 'Unsupported Media Type' })
          }
          await next()
        }
        validators.push(mediaTypeGate)
      }
      for (const mediaType of declaredMediaTypes) {
        if (!bodyContent[mediaType]) {
          continue
        }
        const schema = (bodyContent[mediaType] as ZodMediaTypeObject)['schema']
        if (!isZod(schema)) {
          continue
        }
        const target = getBodyTarget(mediaType)
        if (!target) {
          continue
        }
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore we can ignore the type error since Zod Validator's types are not used
        const validator = zValidator(target, schema, effectiveHook as any) as MiddlewareHandler
        const mw: MiddlewareHandler = async (c, next) => {
          const contentType = c.req.header('content-type')
          if (
            contentType
              ? selectMediaTypes(contentType, declaredMediaTypes).includes(mediaType)
              : route.request?.body?.required
          ) {
            return await validator(c, next)
          }
          await next()
        }
        validators.push(mw)
      }
    }

    const middleware = routeMiddleware
      ? Array.isArray(routeMiddleware)
        ? routeMiddleware
        : [routeMiddleware]
      : []

    this.on(
      [route.method],
      [route.path.replaceAll(/\/{(.+?)}/g, '/:$1')],
      ...middleware,
      ...validators,
      handler
    )
    return this
  }

  /**
   * Register a list of routes with full Type Safety and RPC support.
   * * @param inputs - An array of objects containing { route, handler, hook }.
   * Must be defined `as const` or inline to preserve tuple types.
   */
  openapiRoutes = <
    const Inputs extends readonly {
      route: RouteConfig
      handler: any
      hook?: any
      addRoute?: boolean
    }[],
  >(
    inputs: Inputs
  ): OpenAPIHono<E, S & SchemaFromRoutes<Inputs, BasePath>, BasePath> => {
    type Result = {
      [K in keyof Inputs]: Inputs[K] extends {
        route: infer R extends RouteConfig
        addRoute?: infer AR extends boolean | undefined
      }
        ? OpenAPIRoute<R, E, AR>
        : never
    }

    const typedInputs = inputs as unknown as Result

    typedInputs
      .filter(({ addRoute }) => addRoute !== false)
      .forEach(({ route, handler, hook }) => {
        this.openapi(route, handler, hook)
      })
    return this
  }

  getOpenAPIDocument = (
    objectConfig: OpenAPIObjectConfig,
    generatorConfig?: OpenAPIGeneratorOptions
  ): OpenAPIObject => {
    const generator = new OpenApiGeneratorV3(this.openAPIRegistry.definitions, generatorConfig)
    const document = generator.generateDocument(objectConfig)
    // @ts-expect-error the _basePath is a private property
    return this._basePath ? addBasePathToDocument(document, this._basePath) : document
  }

  getOpenAPI31Document = (
    objectConfig: OpenAPIObjectConfig,
    generatorConfig?: OpenAPIGeneratorOptions
  ): OpenAPIV31bject => {
    const generator = new OpenApiGeneratorV31(this.openAPIRegistry.definitions, generatorConfig)
    const document = generator.generateDocument(objectConfig)
    // @ts-expect-error the _basePath is a private property
    return this._basePath ? addBasePathToDocument(document, this._basePath) : document
  }

  doc = <P extends string>(
    path: P,
    configureObject: OpenAPIObjectConfigure<E, P>,
    configureGenerator?: OpenAPIGeneratorConfigure<E, P>
  ): OpenAPIHono<E, S & ToSchema<'get', MergePath<BasePath, P>, {}, {}>, BasePath> => {
    return this.get(path, (c) => {
      const objectConfig =
        typeof configureObject === 'function' ? configureObject(c) : configureObject
      const generatorConfig =
        typeof configureGenerator === 'function' ? configureGenerator(c) : configureGenerator
      try {
        const document = this.getOpenAPIDocument(objectConfig, generatorConfig)
        return c.json(document)
      } catch (e: any) {
        return c.json(e, 500)
      }
    }) as any
  }

  doc31 = <P extends string>(
    path: P,
    configureObject: OpenAPIObjectConfigure<E, P>,
    configureGenerator?: OpenAPIGeneratorConfigure<E, P>
  ): OpenAPIHono<E, S & ToSchema<'get', MergePath<BasePath, P>, {}, {}>, BasePath> => {
    return this.get(path, (c) => {
      const objectConfig =
        typeof configureObject === 'function' ? configureObject(c) : configureObject
      const generatorConfig =
        typeof configureGenerator === 'function' ? configureGenerator(c) : configureGenerator
      try {
        const document = this.getOpenAPI31Document(objectConfig, generatorConfig)
        return c.json(document)
      } catch (e: any) {
        return c.json(e, 500)
      }
    }) as any
  }

  override route<
    SubPath extends string,
    SubEnv extends Env,
    SubSchema extends Schema,
    SubBasePath extends string,
  >(
    path: SubPath,
    app: HonoBase<SubEnv, SubSchema, SubBasePath>
  ): OpenAPIHono<E, MergeSchemaPath<SubSchema, MergePath<BasePath, SubPath>> & S, BasePath>
  override route<SubPath extends string>(path: SubPath): Hono<E, RemoveBlankRecord<S>, BasePath>
  override route<
    SubPath extends string,
    SubEnv extends Env,
    SubSchema extends Schema,
    SubBasePath extends string,
  >(
    path: SubPath,
    app?: HonoBase<SubEnv, SubSchema, SubBasePath>
  ): OpenAPIHono<E, MergeSchemaPath<SubSchema, MergePath<BasePath, SubPath>> & S, BasePath> {
    const pathForOpenAPI = toOpenAPIPath(path)
    super.route(path, app as any)

    if (!(app instanceof OpenAPIHono)) {
      return this as any
    }

    app.#parentApp ??= this

    app.openAPIRegistry.definitions.forEach((def) => {
      switch (def.type) {
        case 'component':
          return this.openAPIRegistry.registerComponent(def.componentType, def.name, def.component)

        case 'route': {
          this.openAPIRegistry.registerPath({
            ...def.route,
            path: mergePath(
              pathForOpenAPI,
              // @ts-expect-error _basePath is private
              toOpenAPIPath(app._basePath),
              def.route.path
            ),
          })
          return
        }

        case 'webhook': {
          this.openAPIRegistry.registerWebhook({
            ...def.webhook,
            path: mergePath(
              pathForOpenAPI,
              // @ts-expect-error _basePath is private
              toOpenAPIPath(app._basePath),
              def.webhook.path
            ),
          })
          return
        }

        case 'schema':
          return this.openAPIRegistry.register(
            getOpenApiMetadata(def.schema)._internal?.refId,
            def.schema
          )

        case 'parameter':
          return this.openAPIRegistry.registerParameter(
            getOpenApiMetadata(def.schema)._internal?.refId,
            def.schema
          )

        default: {
          const errorIfNotExhaustive: never = def
          throw new Error(`Unknown registry type: ${errorIfNotExhaustive}`)
        }
      }
    })

    return this as any
  }

  override basePath<SubPath extends string>(
    path: SubPath
  ): OpenAPIHono<E, S, MergePath<BasePath, SubPath>> {
    const cloned = super.basePath(path)
    const newApp = new OpenAPIHono<E, S, MergePath<BasePath, SubPath>>({
      defaultHook: this.defaultHook,
    })
    newApp.router = cloned.router
    newApp.routes = cloned.routes
    const { getPath } = cloned

    const clonedInternal = cloned as unknown as { errorHandler: ErrorHandler<E>; _basePath: string }
    Object.assign(newApp, {
      getPath,
      errorHandler: clonedInternal.errorHandler,
      _basePath: clonedInternal._basePath,
    })
    if (this.#notFoundHandler) {
      newApp.notFound(this.#notFoundHandler)
    }
    return newApp
  }

  // Type overrides to return OpenAPIHono instead of Hono
  declare onError: (handler: ErrorHandler<E>) => OpenAPIHono<E, S, BasePath>
  declare notFound: (handler: NotFoundHandler<E>) => OpenAPIHono<E, S, BasePath>
}

/**
 * Maps every key of `R` that is not a `RouteConfig` key to `never`.
 *
 * `createRoute` infers `R` from its argument, and TypeScript does not run
 * excess property checks against an inferred type parameter. Without this, a
 * typo such as `middlewares: [auth]` compiles, and the middleware never runs.
 * OpenAPI `x-` extensions stay allowed: they are part of `keyof RouteConfig`.
 * `getRoutingPath` is there when the config spreads another route.
 */
type NoUnknownRouteConfigKeys<R> = {
  [K in Exclude<keyof R, keyof RouteConfig | 'getRoutingPath'>]: never
}

export const createRoute = <P extends string, R extends Omit<RouteConfig, 'path'> & { path: P }>(
  routeConfig: R & NoUnknownRouteConfigKeys<R>
): R & {
  getRoutingPath(): ConvertPathType<R['path']>
} => {
  const route = {
    ...routeConfig,
    getRoutingPath(): ConvertPathType<R['path']> {
      return routeConfig.path.replaceAll(/\/{(.+?)}/g, '/:$1') as ConvertPathType<P>
    },
  }
  return Object.defineProperty(route, 'getRoutingPath', { enumerable: false })
}

// Pass only ZodType (the only member extendZodWithOpenApi reads at runtime)
// so bundlers like esbuild can tree-shake unused Zod exports such as locales.
extendZodWithOpenApi({ ZodType } as unknown as typeof z)
export { extendZodWithOpenApi, z }

// Converts Hono's path parameters to OpenAPI ones. The regex of a parameter such as `:id{[0-9]+}`
// is dropped because an OpenAPI path template can only hold the name.
function toOpenAPIPath(path: string) {
  return path.replaceAll(/:([^/{}]+)(?:\{(?:[^{}]|\{[^{}]*\})+\})?/g, '{$1}')
}

function addBasePathToDocument(document: Record<string, any>, basePath: string) {
  const updatedPaths: Record<string, any> = {}

  Object.keys(document.paths).forEach((path) => {
    updatedPaths[mergePath(toOpenAPIPath(basePath), path)] = document.paths[path]
  })

  return {
    ...document,
    paths: updatedPaths,
  }
}

function isJSONContentType(contentType: string) {
  return /^application\/([\w.-]+\+)?json\s*(?:;|$)/i.test(contentType)
}

// Mirrors hono/validator's checks. Anything looser lets Hono skip parsing and validate {}.
const jsonMediaTypeRegex = /^application\/([\w.-]+\+)?json$/

// A declared type that is exactly the one of the request wins over the ones that only match loosely,
// such as `application/vnd.api.v1+json` for `application/vnd.api.v2+json`.
function selectMediaTypes(contentType: string, declared: string[]) {
  const essence = contentType.split(';')[0].trim().toLowerCase()
  const exact = declared.filter((mediaType) => mediaType.toLowerCase() === essence)
  return exact.length > 0
    ? exact
    : declared.filter((mediaType) => matchesMediaType(contentType, mediaType))
}

function matchesMediaType(contentType: string, mediaType: string) {
  if (mediaType === '*/*') {
    return true
  }
  const essence = contentType.split(';')[0].trim().toLowerCase()
  if (isJSONContentType(mediaType)) {
    return jsonMediaTypeRegex.test(essence)
  }
  if (isFormContentType(mediaType)) {
    return essence === 'multipart/form-data' || essence === 'application/x-www-form-urlencoded'
  }
  if (mediaType.endsWith('/*')) {
    return essence.startsWith(mediaType.slice(0, -1).toLowerCase())
  }
  return essence === mediaType.toLowerCase()
}

// Peek at a clone so the body stays readable downstream and a slow body costs one chunk.
async function hasRequestBody(c: Context): Promise<boolean> {
  const raw = c.req.raw
  if (raw.body === null) {
    return false
  }
  if (raw.bodyUsed) {
    return (await c.req.arrayBuffer()).byteLength > 0
  }
  const body = raw.clone().body
  if (body === null) {
    return false
  }
  const reader = body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        return false
      }
      if (value.byteLength > 0) {
        return true
      }
    }
  } finally {
    reader.cancel().catch(() => {})
  }
}

function getBodyTarget(mediaType: string): 'json' | 'form' | undefined {
  if (isJSONContentType(mediaType)) {
    return 'json'
  }
  return isFormContentType(mediaType) ? 'form' : undefined
}

function isFormContentType(contentType: string) {
  const lower = contentType.toLowerCase()
  return (
    lower.startsWith('multipart/form-data') || lower.startsWith('application/x-www-form-urlencoded')
  )
}
