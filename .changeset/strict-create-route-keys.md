---
'@hono/zod-openapi': minor
---

fix(zod-openapi): reject unknown keys in `createRoute` so typos such as `middlewares` are compile errors instead of silently skipped middleware
