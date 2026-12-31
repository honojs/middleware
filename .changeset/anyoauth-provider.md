---
'@hono/oauth-providers': minor
---

feat(oauth-providers): add AnyOAuth provider, available as `@hono/oauth-providers/anyoauth`. The
middleware signs in with Google, GitHub or passwordless email through AnyOAuth using PKCE S256, and
sets `token`, `user-anyoauth` and `granted-scopes` on the context after the callback.
