---
'@hono/clerk-auth': patch
---

Read `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `CLERK_API_URL` and `CLERK_API_VERSION` from the environment when `clerkMiddleware()` is given options that do not set them
