---
'@hono/oidc-auth': patch
---

fix(oidc-auth): do not respond with 500 when a handler returns a response with immutable headers, such as one from `fetch()`
