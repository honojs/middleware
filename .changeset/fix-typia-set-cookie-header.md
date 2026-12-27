---
"@hono/typia-validator": patch
---

Store `Set-Cookie` header values under the lowercase `'set-cookie'` key in `@hono/typia-validator/http` so `typia.http.createValidateHeaders` receives `getSetCookie()` as `string[]` instead of a single string.
