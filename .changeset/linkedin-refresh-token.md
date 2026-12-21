---
'@hono/oauth-providers': patch
---

Fix LinkedIn `refreshToken`, which always threw because the request URL started with `POST `
