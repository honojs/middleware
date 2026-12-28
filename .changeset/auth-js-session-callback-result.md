---
'@hono/auth-js': patch
---

Use the session returned by the `session` callback in `authUser.session`, so fields added by a callback that returns a new object are no longer missing from `getAuthUser()` and `verifyAuth()`. Fields that such a callback leaves out are no longer in `authUser.session` either; `authUser.user` and `authUser.token` do not change.
