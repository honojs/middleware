---
'@hono/swagger-editor': patch
---

fix(swagger-editor): load the requested `version` of swagger-editor-dist instead of always using the default, and reject a `version` that is not a version, range or tag
