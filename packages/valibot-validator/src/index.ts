import type { Context, Env, Handler, Input, TypedResponse, ValidationTargets } from 'hono'
import { validator } from 'hono/validator'
import type {
  BaseIssue,
  GenericSchema,
  GenericSchemaAsync,
  InferInput,
  InferOutput,
  SafeParseResult,
} from 'valibot'
import { safeParseAsync } from 'valibot'

export type FailedResponse<T extends GenericSchema | GenericSchemaAsync> =
  SafeParseResult<T> extends infer U
    ? Response & TypedResponse<U extends { success: false } ? U : never, 400, 'json'>
    : never

type MustBeResponse<T, Schema extends GenericSchema | GenericSchemaAsync> =
  T extends Promise<infer U>
    ? Promise<MustBeResponse<U, Schema>>
    : T extends Response | TypedResponse<unknown>
      ? T
      : never

export type Hook<
  T extends GenericSchema | GenericSchemaAsync,
  E extends Env,
  P extends string,
  Target extends keyof ValidationTargets = keyof ValidationTargets,
  R extends
    | void
    | Response
    | TypedResponse<unknown>
    | Promise<Response | TypedResponse<unknown> | void> =
    | void
    | Response
    | TypedResponse<unknown>
    | Promise<Response | TypedResponse<unknown> | void>,
> = (
  result: SafeParseResult<T> & {
    target: Target
  },
  c: Context<E, P>
) => R

type HasUndefined<T> = undefined extends T ? true : false

const RESTRICTED_DATA_FIELDS: Partial<Record<keyof ValidationTargets, string[]>> = {
  header: ['cookie'],
}

const omitFields = (value: unknown, fields: string[]): unknown => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return value
  }
  // Header names are case-insensitive, and the schema may spell them in any case.
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => !fields.includes(key.toLowerCase()))
  )
}

type SchemaHolder = { entries?: object; wrapped?: unknown; options?: unknown[] }

// Object schemas keep their keys in `entries`. Wrapped schemas (optional, nullable, ...) keep the
// inner schema in `wrapped`, and unions, variants and intersections keep theirs in `options`.
const getHeaderKeys = (schema: unknown): string[] => {
  const s = schema as SchemaHolder
  if (s.entries) {
    return Object.keys(s.entries)
  }
  return [s.wrapped, ...(s.options ?? [])]
    .filter((child) => typeof child === 'object' && child !== null)
    .flatMap(getHeaderKeys)
}

const sanitizeIssue = (issue: BaseIssue<unknown>, fields: string[]): unknown => ({
  ...issue,
  input: omitFields(issue.input, fields),
  path: issue.path?.map((item) => ({ ...item, input: omitFields(item.input, fields) })),
  issues: issue.issues?.map((nested) => sanitizeIssue(nested, fields)),
})

/**
 * Removes sensitive fields (like cookies) from the output, from the `input` of each issue
 * and of each path item, and from nested issues, so that the default 400 response does not
 * echo them back to the client.
 */
const sanitizeResult = <T extends GenericSchema | GenericSchemaAsync>(
  result: SafeParseResult<T>,
  target: keyof ValidationTargets
): SafeParseResult<T> => {
  const fields = RESTRICTED_DATA_FIELDS[target]
  if (!fields || result.success) {
    return result
  }
  return {
    ...result,
    output: omitFields(result.output, fields),
    issues: result.issues.map((issue) => sanitizeIssue(issue, fields)),
  } as SafeParseResult<T>
}

export const vValidator = <
  T extends GenericSchema | GenericSchemaAsync,
  Target extends keyof ValidationTargets,
  E extends Env,
  P extends string,
  In = InferInput<T>,
  Out = InferOutput<T>,
  I extends Input = {
    in: HasUndefined<In> extends true
      ? {
          [K in Target]?: In extends ValidationTargets[K]
            ? In
            : { [K2 in keyof In]?: ValidationTargets[K][K2] }
        }
      : {
          [K in Target]: In extends ValidationTargets[K]
            ? In
            : { [K2 in keyof In]: ValidationTargets[K][K2] }
        }
    out: { [K in Target]: Out }
  },
  V extends I = I,
  R extends
    | void
    | Response
    | TypedResponse<unknown>
    | Promise<Response | TypedResponse<unknown> | void> = FailedResponse<T>,
>(
  target: Target,
  schema: T,
  hook?: Hook<T, E, P, Target, R>
): Handler<E, P, V, MustBeResponse<R, T>> => {
  const headerKeys = target === 'header' ? getHeaderKeys(schema) : []
  // Hono passes header names in lowercase. Give them the spelling the schema uses, unless the
  // schema also spells the name in lowercase, so that spelling keeps working.
  const headerKeymap = Object.fromEntries(
    headerKeys
      .filter((key) => !headerKeys.includes(key.toLowerCase()))
      .map((key) => [key.toLowerCase(), key])
  )

  // @ts-expect-error not typed well
  return validator(target, async (value, c) => {
    const input: unknown =
      target === 'header' && Object.keys(headerKeymap).length
        ? Object.fromEntries(
            Object.entries(value as Record<string, unknown>).map(([key, item]) => [
              Object.prototype.hasOwnProperty.call(headerKeymap, key) ? headerKeymap[key] : key,
              item,
            ])
          )
        : value
    const result = await safeParseAsync(schema, input)

    if (hook) {
      const hookResult = await hook({ ...result, target }, c)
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
      return c.json(sanitizeResult(result, target), 400)
    }

    return result.output
  })
}
