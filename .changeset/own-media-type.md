---
'@hono/zod-openapi': patch
---

fix(zod-openapi): validate a body only with the schema of its own media type when a route declares several JSON or form types

A declared JSON or form type whose schema is not a Zod schema now reaches the handler without validation, even when another type of the same kind has a Zod schema.
