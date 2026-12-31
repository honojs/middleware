---
'@hono/session': patch
---

Wait for an asynchronous storage to save or delete the session before sending the response. A failed save or delete now reaches `onError`
