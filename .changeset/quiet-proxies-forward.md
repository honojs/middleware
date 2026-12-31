---
'@hono/auth-js': patch
---

Use the first value of a comma-separated `X-Forwarded-Proto` / `X-Forwarded-Host`, so callback URLs stay correct behind chained proxies.
