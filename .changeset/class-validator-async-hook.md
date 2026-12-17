---
'@hono/class-validator': patch
---

fix(class-validator): await the hook so that an async hook that returns nothing no longer skips the validation result
