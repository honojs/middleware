---
'@hono/graphql-server': patch
---

fix(graphql-server): ignore the body of GET requests, so a GET with a `Content-Type: application/json` header (as Apollo Client sends) is no longer rejected
