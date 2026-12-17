---
'@hono/auth-js': patch
---

Fix `getAuthUser()` and `verifyAuth()` throwing a `TypeError` when the request body has already been read
