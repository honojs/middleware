---
'@hono/mcp': patch
---

Accept `POST` requests with any case of the `application/json` content type in `StreamableHTTPTransport`, and reject other content types that only mention it in a parameter.
