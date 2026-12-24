import type { StandardSchemaV1 } from '@standard-schema/spec'
import type { ValidationTargets } from 'hono'

const RESTRICTED_DATA_FIELDS = {
  header: ['cookie'],
}

/**
 * Removes sensitive fields (like cookies) from the validated value before it is
 * returned to the client in the default 400 response.
 *
 * @param value - The value that was validated
 * @param target - The validation target being processed ('header', 'json', etc.)
 * @returns A copy of the value without the sensitive fields, or the value itself if nothing applies
 */
export function sanitizeData<T>(value: T, target: keyof ValidationTargets): T {
  if (
    !(target in RESTRICTED_DATA_FIELDS) ||
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    return value
  }

  const restrictedFields = RESTRICTED_DATA_FIELDS[target as keyof typeof RESTRICTED_DATA_FIELDS]
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => !restrictedFields.includes(key))
  ) as T
}

/**
 * Sanitizes validation issues by removing sensitive data fields from error messages.
 *
 * This function removes potentially sensitive information (like cookies) from validation
 * error messages before they are returned to the client. It handles different validation
 * library formats based on the vendor string.
 *
 * @param issues - Array of validation issues from Standard Schema validation
 * @param vendor - The validation library vendor identifier (e.g., 'arktype', 'valibot')
 * @param target - The validation target being processed ('header', 'json', etc.)
 * @returns Sanitized array of validation issues with sensitive data removed
 *
 * @example
 * ```ts
 * const issues = [{ message: 'Invalid header', data: { cookie: 'secret' } }]
 * const sanitized = sanitizeIssues(issues, 'arktype', 'header')
 * // Returns issues with cookie field removed from data
 * ```
 */
export function sanitizeIssues(
  issues: readonly StandardSchemaV1.Issue[],
  vendor: string,
  target: keyof ValidationTargets
): readonly StandardSchemaV1.Issue[] {
  if (!(target in RESTRICTED_DATA_FIELDS)) {
    return issues
  }

  const restrictedFields =
    RESTRICTED_DATA_FIELDS[target as keyof typeof RESTRICTED_DATA_FIELDS] || []

  if (vendor === 'arktype') {
    return sanitizeArktypeIssues(issues, restrictedFields)
  }

  if (vendor === 'valibot') {
    return sanitizeValibotIssues(issues, restrictedFields)
  }

  return issues
}

function sanitizeArktypeIssues(
  issues: readonly StandardSchemaV1.Issue[],
  restrictedFields: string[]
): readonly StandardSchemaV1.Issue[] {
  return issues.map((issue) => {
    if (
      issue &&
      typeof issue === 'object' &&
      'data' in issue &&
      typeof issue.data === 'object' &&
      issue.data !== null &&
      !Array.isArray(issue.data)
    ) {
      const dataCopy = { ...(issue.data as Record<string, unknown>) }
      for (const field of restrictedFields) {
        delete dataCopy[field]
      }
      // Preserve prototype chain to maintain toJSON method
      const sanitizedIssue = Object.create(
        Object.getPrototypeOf(issue),
        Object.getOwnPropertyDescriptors(issue)
      )
      Object.assign(sanitizedIssue, { data: dataCopy })
      const { input } = issue as { input?: { errors?: unknown } }
      if (Array.isArray(input?.errors)) {
        Object.assign(sanitizedIssue, {
          input: { ...input, errors: sanitizeArktypeIssues(input.errors, restrictedFields) },
        })
      }
      return sanitizedIssue
    }
    return issue
  }) as readonly StandardSchemaV1.Issue[]
}

type ValibotIssue = Omit<StandardSchemaV1.Issue, 'path'> & {
  input?: unknown
  path?: { input?: unknown }[]
  issues?: ValibotIssue[]
}

function omitFields(value: unknown, fields: string[]): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return value
  }
  return Object.fromEntries(Object.entries(value).filter(([key]) => !fields.includes(key)))
}

function sanitizeValibotIssue(issue: ValibotIssue, restrictedFields: string[]): ValibotIssue {
  return {
    ...issue,
    input: omitFields(issue.input, restrictedFields),
    path: issue.path?.map((item) => ({
      ...item,
      input: omitFields(item.input, restrictedFields),
    })),
    issues: issue.issues?.map((nested) => sanitizeValibotIssue(nested, restrictedFields)),
  }
}

function sanitizeValibotIssues(
  issues: readonly StandardSchemaV1.Issue[],
  restrictedFields: string[]
): readonly StandardSchemaV1.Issue[] {
  return (issues as readonly ValibotIssue[]).map((issue) =>
    sanitizeValibotIssue(issue, restrictedFields)
  ) as readonly StandardSchemaV1.Issue[]
}
