---
'@hono/zod-openapi': patch
---

fix: drop the regex of a path parameter, such as `/:id{[0-9]+}`, from the paths of the OpenAPI document when it is used in `route()` or `basePath()`
