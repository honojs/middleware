---
'@hono/zod-openapi': patch
---

fix(zod-openapi): type `param`, `query`, `header` and `cookie` inputs as the strings the client actually sends. Schemas like `z.number()` or `z.coerce.number()` no longer produce `number` or `unknown` in the RPC client, matching `@hono/zod-validator`. Requires `hono` >= 4.11.2
