---
'@hono/mcp': patch
---

Answer 404 `Session not found` to every request that reaches a closed transport, such as after the client sends `DELETE`. Before, `POST` and `GET` requests were left unanswered and a repeated `DELETE` got 200.
