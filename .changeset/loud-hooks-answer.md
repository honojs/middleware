---
'@hono/oidc-auth': patch
---

fix(oidc-auth): let errors thrown by `oidcAuthRefreshErrorHook` reach the app instead of replacing them with a 500 "Invalid session"
