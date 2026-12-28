---
'@hono/mcp': patch
---

Reject an unknown `Last-Event-ID` with a 400 instead of opening a stream that never receives messages. This applies to `MemoryEventStore` and to any event store that implements `getStreamIdForEventId`. Subclasses of `MemoryEventStore` that generate their own event IDs should override `getStreamIdForEventId` as well
