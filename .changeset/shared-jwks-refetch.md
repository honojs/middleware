---
'@hono/cloudflare-access': patch
---

fix(cloudflare-access): share one in-flight JWKS fetch between concurrent requests, re-fetch for an unknown `kid` at most once every 30 seconds, and keep using the cached keys when a refresh fails
