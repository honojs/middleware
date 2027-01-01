---
"@hono/otel": patch
---

Fix `http.route` and span names reporting the middleware's own path (`/*`) under Hono v5 by tracking the deepest `routeIndex` reached during `next()`.
