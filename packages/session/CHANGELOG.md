# @hono/session

## 0.2.5

### Patch Changes

- [#2367](https://github.com/honojs/middleware/pull/2367) [`3f5f2d6`](https://github.com/honojs/middleware/commit/3f5f2d605628e4454a7420c6e4794d1616ef79e4) Thanks [@fazal-bhinder](https://github.com/fazal-bhinder)! - Delete the old session data from storage when `refresh` returns `null`

## 0.2.4

### Patch Changes

- [#2358](https://github.com/honojs/middleware/pull/2358) [`6171695`](https://github.com/honojs/middleware/commit/61716950d565e150b1c17cc23966792c82972f23) Thanks [@Hussnain-Butt](https://github.com/Hussnain-Butt)! - fix(session): `get()` and `update()` now keep the changes made earlier in the same request

## 0.2.3

### Patch Changes

- [#2315](https://github.com/honojs/middleware/pull/2315) [`287fd38`](https://github.com/honojs/middleware/commit/287fd38dfbbd3b4895c4b010571a0dd866ebdc77) Thanks [@yusukebe](https://github.com/yusukebe)! - fix(session): `update()` after `delete()` in the same request now creates a session with a new id

## 0.2.2

### Patch Changes

- [#2195](https://github.com/honojs/middleware/pull/2195) [`6e7baa2`](https://github.com/honojs/middleware/commit/6e7baa261deac5c00cb8a60683d68dece7b9effa) Thanks [@sebxt](https://github.com/sebxt)! - Replace the data stored in a stateless session cookie on `update()` and refresh, so keys removed from the session data are no longer kept in the cookie. In stateless mode, `update()` now replaces the session data instead of merging it with the data already in the cookie, matching the behaviour with `useSessionStorage()`.

## 0.2.1

### Patch Changes

- [#1929](https://github.com/honojs/middleware/pull/1929) [`5c31f325be19d2254569118f169fd7049190e640`](https://github.com/honojs/middleware/commit/5c31f325be19d2254569118f169fd7049190e640) Thanks [@orpheus6678](https://github.com/orpheus6678)! - Use of `env()` adapter to facilitate the retrieval of `AUTH_SECRET` across different runtimes as opposed to just cloudflare workers

## 0.2.0

### Minor Changes

- [#1272](https://github.com/honojs/middleware/pull/1272) [`68cbb31af43fd5916173f9f6b07c8cedb3dbe706`](https://github.com/honojs/middleware/commit/68cbb31af43fd5916173f9f6b07c8cedb3dbe706) Thanks [@yusukebe](https://github.com/yusukebe)! - feat: enable accessing sid via `c.var.session.id`

## 0.1.1

### Patch Changes

- [#1301](https://github.com/honojs/middleware/pull/1301) [`037fd94b7b0e17a049c979fa8750bd6673fdae19`](https://github.com/honojs/middleware/commit/037fd94b7b0e17a049c979fa8750bd6673fdae19) Thanks [@BarryThePenguin](https://github.com/BarryThePenguin)! - Fix types for `SessionOptions` cookie methods

## 0.1.0

### Minor Changes

- [#1188](https://github.com/honojs/middleware/pull/1188) [`18b1ebc662c276212097615a310f7c6c28883a34`](https://github.com/honojs/middleware/commit/18b1ebc662c276212097615a310f7c6c28883a34) Thanks [@BarryThePenguin](https://github.com/BarryThePenguin)! - Initial release
