---
'@hono/auth-js': patch
---

fix(auth-js): use the port of `AUTH_URL` instead of the port of the incoming request, so that an app behind a reverse proxy no longer sends `https://example.com:3000` as its callback URL
