---
'@hono/oauth-providers': patch
---

fix(oauth-providers): throw an error in `xAuth` when X rejects the user data request, for example with a rate limit, instead of continuing without a user
