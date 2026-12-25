---
'@hono/zod-openapi': patch
---

fix: validate JSON bodies whose media type contains a digit or an underscore, such as `application/vnd.example.v2+json`
