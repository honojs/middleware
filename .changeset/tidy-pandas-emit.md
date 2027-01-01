---
"@hono/event-emitter": patch
---

fix(event-emitter): iterate over a snapshot of handlers when emitting, so handlers added or removed during `emit`/`emitAsync` do not affect the current emit
