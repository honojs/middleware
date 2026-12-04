---
'@hono/event-emitter': patch
---

`createEmitter` and `emitter` now copy the handler arrays they are given. Previously `on()` pushed into the caller's arrays, so the handlers object changed and emitters created from the same object shared handlers.
