---
'@hono/mcp': patch
---

Evict the least recently used stream from `MemoryEventStore` instead of the first created one, so that the events of a long-lived stream can still be replayed after many requests
