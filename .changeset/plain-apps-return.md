---
'@hono/oauth-providers': patch
---

Leave the query string out of the `redirect_uri` that `githubAuth` sends for a GitHub App, which GitHub does not accept
