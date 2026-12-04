---
'@hono/auth-js': patch
---

Forward the `Set-Cookie` headers from the Auth.js session response in `getAuthUser()` and `verifyAuth()`, so a session token updated in the `jwt` callback reaches the browser
