---
'@hono/zod-openapi': patch
---

Pass only `ZodType` to `extendZodWithOpenApi` so bundlers can tree-shake unused Zod namespace exports such as locales.
