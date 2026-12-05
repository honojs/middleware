---
'@hono/zod-openapi': minor
---

Add an opt-in `openAPIGenerator: 'zod'` option to `OpenAPIHono` that generates OpenAPI documents with Zod's `z.toJSONSchema()` instead of `@asteasolutions/zod-to-openapi`. Documents do not change unless the option is set.
