---
'@hono/trpc-server': minor
---

feat(trpc-server): accept an `Env` generic so the `createContext` context is typed, e.g. `trpcServer<{ Bindings: { DB: D1Database } }>(...)` makes `c.env.DB` type-safe
