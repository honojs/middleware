---
'@hono/zod-validator': patch
---

Fix `zValidator('header', schema)` throwing at setup when a Zod v3 header schema uses `.refine()` or `.transform()`
