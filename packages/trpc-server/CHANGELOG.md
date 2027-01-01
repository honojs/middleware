# @hono/trpc-server

## 0.5.1

### Patch Changes

- [#2486](https://github.com/honojs/middleware/pull/2486) [`b4f884a`](https://github.com/honojs/middleware/commit/b4f884a69f42e9a4cc0d141ce8713e68c19168d5) Thanks [@loocnguyn](https://github.com/loocnguyn)! - Respect an explicit empty-string `endpoint` option instead of falling back to `'/trpc'`.

## 0.5.0

### Minor Changes

- [#2451](https://github.com/honojs/middleware/pull/2451) [`988ed9e`](https://github.com/honojs/middleware/commit/988ed9eccd7c5f112ea343338a99c57773110a75) Thanks [@devag7](https://github.com/devag7)! - feat(trpc-server): accept an `Env` generic so the `createContext` context is typed, e.g. `trpcServer<{ Bindings: { DB: D1Database } }>(...)` makes `c.env.DB` type-safe

### Patch Changes

- [#2456](https://github.com/honojs/middleware/pull/2456) [`0dddadd`](https://github.com/honojs/middleware/commit/0dddaddd9731872141cff61a331bb327e70e8fe6) Thanks [@xcscxr](https://github.com/xcscxr)! - Keep the `env` returned by `createContext` instead of replacing it with `c.env`

## 0.4.4

### Patch Changes

- [#2428](https://github.com/honojs/middleware/pull/2428) [`a726f39`](https://github.com/honojs/middleware/commit/a726f39349e422bf2d56e237337fb40f573f1e1c) Thanks [@Asdfyash1](https://github.com/Asdfyash1)! - Fix the 404 response when the auto-detected endpoint contains percent-encoded characters, such as a space or non-ASCII characters

## 0.4.3

### Patch Changes

- [#2393](https://github.com/honojs/middleware/pull/2393) [`b90b3be`](https://github.com/honojs/middleware/commit/b90b3bebbd22cb5a699bf0ef120793d3a4a79686) Thanks [@2ve2](https://github.com/2ve2)! - Resolve path parameters when auto-detecting the endpoint, so routes like `/:tenant/trpc/*` work

## 0.4.2

### Patch Changes

- [`1bdba5477b7cc697fecabd4beb394c6907bd03af`](https://github.com/honojs/middleware/commit/1bdba5477b7cc697fecabd4beb394c6907bd03af) Thanks [@yusukebe](https://github.com/yusukebe)! - fix: return response directly

## 0.4.1

### Patch Changes

- [#1599](https://github.com/honojs/middleware/pull/1599) [`4defad62ab1de77fa91024d5b0c45ce6389eafa0`](https://github.com/honojs/middleware/commit/4defad62ab1de77fa91024d5b0c45ce6389eafa0) Thanks [@yusukebe](https://github.com/yusukebe)! - fix: auto-detect endpoint from route path

## 0.4.0

### Minor Changes

- [#1243](https://github.com/honojs/middleware/pull/1243) [`054257a20073f0452dd65f1dc82bedbcf034fd93`](https://github.com/honojs/middleware/commit/054257a20073f0452dd65f1dc82bedbcf034fd93) Thanks [@BarryThePenguin](https://github.com/BarryThePenguin)! - Update package exports

  See #1064 for changes

## 0.3.4

### Patch Changes

- [#864](https://github.com/honojs/middleware/pull/864) [`d67e279d8289d8a0e5c0a71b80f8703b4a97a0c4`](https://github.com/honojs/middleware/commit/d67e279d8289d8a0e5c0a71b80f8703b4a97a0c4) Thanks [@Gaubee](https://github.com/Gaubee)! - fix(trpc-server) wrap Request with Proxy getter receiver should Request-instance

## 0.3.3

### Patch Changes

- [#850](https://github.com/honojs/middleware/pull/850) [`ee83665c5e01acbcfaaddcd552f2f6d2d3e8006c`](https://github.com/honojs/middleware/commit/ee83665c5e01acbcfaaddcd552f2f6d2d3e8006c) Thanks [@Gaubee](https://github.com/Gaubee)! - Use honoReq's bodyCache to provide a body function for trpc's req

## 0.3.2

### Patch Changes

- [#599](https://github.com/honojs/middleware/pull/599) [`43f34ea4dcc15925d1bd555b6d2bdb24e1eaa1a1`](https://github.com/honojs/middleware/commit/43f34ea4dcc15925d1bd555b6d2bdb24e1eaa1a1) Thanks [@BlankParticle](https://github.com/BlankParticle)! - chore: update `@hono/trpc-server` to allow using Trpc 11

## 0.3.1

### Patch Changes

- [#517](https://github.com/honojs/middleware/pull/517) [`8f669cd338013569e413641f5455f44dd1b8d19c`](https://github.com/honojs/middleware/commit/8f669cd338013569e413641f5455f44dd1b8d19c) Thanks [@BlankParticle](https://github.com/BlankParticle)! - use `c.body` to create response to avoid header loss

## 0.3.0

### Minor Changes

- [#482](https://github.com/honojs/middleware/pull/482) [`4446eeeb9f556e595be6ef8f9d6afa45770a2b67`](https://github.com/honojs/middleware/commit/4446eeeb9f556e595be6ef8f9d6afa45770a2b67) Thanks [@jikyu](https://github.com/jikyu)! - Support asynchronous context creation for trpc server middleware

## 0.2.0

### Minor Changes

- [#458](https://github.com/honojs/middleware/pull/458) [`2526e1e6854709b1c9630ff2aac7bf218fec7d57`](https://github.com/honojs/middleware/commit/2526e1e6854709b1c9630ff2aac7bf218fec7d57) Thanks [@benjamine](https://github.com/benjamine)! - access hono context from trpc procedures

## 0.1.1

### Patch Changes

- [#380](https://github.com/honojs/middleware/pull/380) [`ea19f6bdeb14216da0880baf5dd5885395c0f008`](https://github.com/honojs/middleware/commit/ea19f6bdeb14216da0880baf5dd5885395c0f008) Thanks [@CarlosZiegler](https://github.com/CarlosZiegler)! - fix: change peer dependency to support v4.0.0

## 0.1.0

### Minor Changes

- [#50](https://github.com/honojs/middleware/pull/50) [`b9e383f`](https://github.com/honojs/middleware/commit/b9e383fa88b676c65773997a60e66bfc24e55aa0) Thanks [@yusukebe](https://github.com/yusukebe)! - feat: bump up Hono version "v3"

## 0.0.2

### Patch Changes

- 520a453: `trpcServer` options extends FetchHandlerRequestOptions

## 0.0.1

### Patch Changes

- e7c60b3: Initial release
