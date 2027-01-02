/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Context, Env, Input, MiddlewareHandler, TypedResponse, ValidationTargets } from 'hono'
import { validator } from 'hono/validator'
import type { InferInput } from 'hono/validator'
import type * as v3 from 'zod/v3'
import type { ZodSafeParseResult as v4ZodSafeParseResult } from 'zod/v4'
import type * as v4 from 'zod/v4/core'

type ZodSchema = v3.ZodType | v4.$ZodType
type ZodError<T extends ZodSchema> = T extends v4.$ZodType
  ? v4.$ZodError<v4.output<T>>
  : v3.ZodError
type ZodSafeParseResult<T, T2, T3 extends ZodSchema> = T3 extends v4.$ZodType
  ? v4ZodSafeParseResult<T>
  : v3.SafeParseReturnType<T, T2>
type zInput<T> = T extends v3.ZodType ? v3.input<T> : T extends v4.$ZodType ? v4.input<T> : never
type zOutput<T> = T extends v3.ZodType ? v3.output<T> : T extends v4.$ZodType ? v4.output<T> : never
type zInfer<T> = T extends v3.ZodType ? v3.infer<T> : T extends v4.$ZodType ? v4.infer<T> : never

// Failure variant of `safeParseAsync`'s return value.
// Mirrors the runtime body returned by `c.json(result, 400)` on validation failure.
type ZodValidatorFailureBody<T extends ZodSchema> = T extends v4.$ZodType
  ? Extract<v4ZodSafeParseResult<v4.output<T>>, { success: false }>
  : T extends v3.ZodType
    ? Extract<v3.SafeParseReturnType<v3.input<T>, v3.output<T>>, { success: false }>
    : never

type ZodValidatorFailureResponse<T extends ZodSchema> = Response &
  TypedResponse<ZodValidatorFailureBody<T>, 400, 'json'>

export type Hook<
  T,
  E extends Env,
  P extends string,
  Target extends keyof ValidationTargets = keyof ValidationTargets,
  O = {},
  Schema extends ZodSchema = any,
> = (
  result: ({ success: true; data: T } | { success: false; error: ZodError<Schema>; data: T }) & {
    target: Target
  },
  c: Context<E, P>
) => Response | void | TypedResponse<O> | Promise<Response | void | TypedResponse<O>>

type HasUndefined<T> = undefined extends T ? true : false

type ExtractValidationResponse<VF> = VF extends (value: any, c: any) => infer R
  ? R extends Promise<infer PR>
    ? PR extends TypedResponse<infer T, infer S, infer F>
      ? Response & TypedResponse<T, S, F>
      : PR extends Response
        ? PR
        : PR extends undefined
          ? never
          : never
    : R extends TypedResponse<infer T, infer S, infer F>
      ? Response & TypedResponse<T, S, F>
      : R extends Response
        ? R
        : R extends undefined
          ? never
          : never
  : never

type HookCanReturnUndefined<VF> = VF extends (value: any, c: any) => infer R
  ? undefined extends Awaited<R>
    ? true
    : false
  : false

type FallbackIfHookReturnsVoid<VF, T extends ZodSchema> =
  HookCanReturnUndefined<VF> extends true ? ZodValidatorFailureResponse<T> : never

type ValidationFunctionOption<T extends ZodSchema, Target extends keyof ValidationTargets> = {
  validationFunction: (
    schema: T,
    value: ValidationTargets[Target]
  ) => ZodSafeParseResult<any, any, T> | Promise<ZodSafeParseResult<any, any, T>>
}

type DefaultInput<Target extends keyof ValidationTargets, In, Out> = {
  in: HasUndefined<In> extends true
    ? {
        [K in Target]?: [In] extends [ValidationTargets[K]] ? In : InferInput<In, K>
      }
    : {
        [K in Target]: [In] extends [ValidationTargets[K]] ? In : InferInput<In, K>
      }
  out: { [K in Target]: Out }
}

type ShapeHolder = { shape?: object; _zod?: { def: SchemaDef }; _def?: SchemaDef }
// Where Zod keeps the wrapped schemas. `type` holds the schema of a v3 `.brand()`, and a string in v4.
type SchemaDef = {
  schema?: unknown
  innerType?: unknown
  in?: unknown
  left?: unknown
  right?: unknown
  options?: unknown[]
  type?: unknown
}

// Composed schemas have no `shape` of their own, so collect the keys of the schemas inside them.
const getHeaderKeys = (schema: unknown): string[] => {
  const s = schema as ShapeHolder
  const shape = s.shape
  if (shape) {
    return Object.keys(shape)
  }
  const def = s._zod?.def ?? s._def ?? {}
  return [def.schema, def.innerType, def.in, def.left, def.right, def.type, ...(def.options ?? [])]
    .filter((child) => typeof child === 'object')
    .flatMap(getHeaderKeys)
}

// without hook (with or without options)
function zValidatorFunction<
  T extends ZodSchema,
  Target extends keyof ValidationTargets,
  E extends Env,
  P extends string,
  In = zInput<T>,
  Out = zOutput<T>,
  I extends Input = DefaultInput<Target, In, Out>,
  V extends I = I,
>(
  target: Target,
  schema: T,
  hook?: undefined,
  options?: ValidationFunctionOption<T, Target>
): MiddlewareHandler<E, P, V, ZodValidatorFailureResponse<T>>

// with hook and options
function zValidatorFunction<
  T extends ZodSchema,
  Target extends keyof ValidationTargets,
  E extends Env,
  P extends string,
  HookFn extends Hook<InferredValue, E, P, Target, {}, T>,
  In = zInput<T>,
  Out = zOutput<T>,
  I extends Input = DefaultInput<Target, In, Out>,
  V extends I = I,
  InferredValue = zInfer<T>,
>(
  target: Target,
  schema: T,
  hook?: HookFn,
  options?: ValidationFunctionOption<T, Target>
): MiddlewareHandler<
  E,
  P,
  V,
  ExtractValidationResponse<HookFn> | FallbackIfHookReturnsVoid<HookFn, T>
>

// implementation
function zValidatorFunction<
  T extends ZodSchema,
  Target extends keyof ValidationTargets,
  E extends Env,
  P extends string,
  HookFn extends Hook<InferredValue, E, P, Target, {}, T>,
  In = zInput<T>,
  Out = zOutput<T>,
  I extends Input = DefaultInput<Target, In, Out>,
  V extends I = I,
  InferredValue = zInfer<T>,
>(
  target: Target,
  schema: T,
  hook?: HookFn,
  options?: ValidationFunctionOption<T, Target>
):
  | MiddlewareHandler<E, P, V, ZodValidatorFailureResponse<T>>
  | MiddlewareHandler<E, P, V, ExtractValidationResponse<HookFn>> {
  const headerKeys =
    target === 'header' && ('_def' in schema || '_zod' in schema)
      ? getHeaderKeys(schema)
      : undefined
  // A name that the schema also spells in lowercase stays as Hono passes it, so that spelling keeps working.
  const caseInsensitiveKeymap =
    headerKeys &&
    new Map(
      headerKeys
        .filter((key) => !headerKeys.includes(key.toLowerCase()))
        .map((key) => [key.toLowerCase(), key] as const)
    )

  // @ts-expect-error not typed well
  return validator(target, async (value: ValidationTargets[Target], c) => {
    let validatorValue = value

    // in case where our `target` === `header`, Hono parses all of the headers into lowercase.
    // this might not match the Zod schema, so we want to make sure that we account for that when parsing the schema.
    if (caseInsensitiveKeymap) {
      validatorValue = Object.fromEntries(
        Object.entries(value).map(([key, value]) => [caseInsensitiveKeymap.get(key) || key, value])
      )
    }

    const result =
      options && options.validationFunction
        ? await options.validationFunction(schema, validatorValue)
        : // @ts-expect-error z4.$ZodType has safeParseAsync
          await schema.safeParseAsync(validatorValue)

    if (hook) {
      const hookResult = await hook({ data: validatorValue, ...result, target }, c)
      if (hookResult) {
        if (hookResult instanceof Response) {
          return hookResult
        }

        if ('response' in hookResult) {
          return hookResult.response
        }
      }
    }

    if (!result.success) {
      return c.json(result, 400)
    }

    return result.data as zInfer<T>
  })
}

export const zValidator: typeof zValidatorFunction = zValidatorFunction
