---
'@hono/cloudflare-access': patch
---

fix(cloudflare-access): reject tokens whose header or payload is not a JSON object with 401 instead of an unhandled error
