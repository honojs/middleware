---
'@hono/mcp': minor
---

`StreamableHTTPTransport` without `sessionIdGenerator` now handles only one request and throws an error on the second one. A shared transport without sessions could send a response to another client. Create a transport for each request, or set `sessionIdGenerator`.
