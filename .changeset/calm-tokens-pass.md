---
'@hono/firebase-auth': patch
---

fix(firebase-auth): accept valid tokens when the app runs without `env`, such as with `handle()` from `@hono/vercel`
