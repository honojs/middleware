---
'@hono/oauth-providers': patch
---

URL-encode the `redirect_uri` in the `githubAuth` redirect so a redirect URI with its own query string is no longer split into separate parameters
