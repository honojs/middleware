import type { ValidationTargets } from 'hono'
import { z } from 'zod'

type QueryObject = { [key: string]: string | string[] | QueryObject | undefined }

function getQueryObject(schema: unknown): z.ZodObject | undefined {
  while (schema instanceof z.ZodPipe || schema instanceof z.ZodOptional) {
    schema = schema instanceof z.ZodPipe ? schema.in : schema.unwrap()
  }
  return schema instanceof z.ZodObject ? schema : undefined
}

export function parseNestedQuery(
  schema: z.ZodType,
  query: ValidationTargets['query']
): QueryObject {
  const shape = getQueryObject(schema)?.shape
  if (!shape) {
    return query
  }

  let nested: QueryObject | undefined
  for (const [key, value] of Object.entries(query)) {
    if (
      !/^[^[\]]+(?:\[[^[\]]+\])+$/.test(key) ||
      Object.prototype.hasOwnProperty.call(shape, key)
    ) {
      continue
    }

    const root = key.slice(0, key.indexOf('['))
    if (!Object.prototype.hasOwnProperty.call(shape, root) || !getQueryObject(shape[root])) {
      continue
    }

    const path = [root, ...key.slice(root.length + 1, -1).split('][')]
    if (
      path.some((part) => part === '__proto__' || part === 'constructor' || part === 'prototype')
    ) {
      continue
    }

    nested ??= Object.assign(Object.create(null) as QueryObject, query)
    let parent: QueryObject | undefined = nested
    const leaf = path.pop()
    for (const part of path) {
      const child: QueryObject | string | string[] = (parent[part] ??= Object.create(
        null
      ) as QueryObject)
      if (typeof child === 'string' || Array.isArray(child)) {
        parent = undefined
        break
      }
      parent = child
    }
    if (parent && leaf && parent[leaf] === undefined) {
      parent[leaf] = value
      Reflect.deleteProperty(nested, key)
    }
  }

  return nested ?? query
}
