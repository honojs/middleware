---
'@hono/typebox-validator': patch
---

fix(typebox-validator): await the hook so that an async hook that returns nothing no longer skips the validation result
