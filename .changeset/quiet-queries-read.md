---
'@hono/graphql-server': patch
---

Fix the 400 error on POST requests when an earlier middleware has already read the body through `c.req`
