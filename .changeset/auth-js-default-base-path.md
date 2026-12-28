---
'@hono/auth-js': patch
---

Use `/api/auth` as the base path in `authHandler()` when a request below `/api/auth/` arrives and the base path is `/auth` (the default of Auth.js) or `/` (from an `AUTH_URL` without a path). These requests always failed with 400 `UnknownAction`. Other base paths do not change.
