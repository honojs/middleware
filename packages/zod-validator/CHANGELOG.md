# @hono/zod-validator

## 0.9.4

### Patch Changes

- [#2474](https://github.com/honojs/middleware/pull/2474) [`34056af`](https://github.com/honojs/middleware/commit/34056afc3bc1bd0444ff25b17aa7bbf817a7e129) Thanks [@hono-kun](https://github.com/apps/hono-kun)! - Keep the name of a header such as `constructor` that matches an `Object.prototype` property

## 0.9.3

### Patch Changes

- [#2426](https://github.com/honojs/middleware/pull/2426) [`dc9a3f4`](https://github.com/honojs/middleware/commit/dc9a3f4789b9581500097a76a71ea9172f4fccca) Thanks [@nzanco](https://github.com/nzanco)! - Match header names case-insensitively when the header schema is a union, an intersection, a pipe, or wrapped with a method such as `.readonly()`

## 0.9.2

### Patch Changes

- [#2311](https://github.com/honojs/middleware/pull/2311) [`90436d1`](https://github.com/honojs/middleware/commit/90436d1fdef0e3f3ff59b9613d021f7beec9a3e8) Thanks [@Abhishek-B-R](https://github.com/Abhishek-B-R)! - Fix `zValidator('header', schema)` throwing at setup when a Zod v3 header schema uses `.refine()` or `.transform()`

## 0.9.1

### Patch Changes

- [#2112](https://github.com/honojs/middleware/pull/2112) [`51b7f976286d0429179142e8058dcc59d1e82d75`](https://github.com/honojs/middleware/commit/51b7f976286d0429179142e8058dcc59d1e82d75) Thanks [@T4ko0522](https://github.com/T4ko0522)! - Cached case-insensitive header schema metadata when creating validator middleware.

## 0.9.0

### Minor Changes

- [#2038](https://github.com/honojs/middleware/pull/2038) [`7bc11dffa7dd5b639c614b12c34bd76722d76354`](https://github.com/honojs/middleware/commit/7bc11dffa7dd5b639c614b12c34bd76722d76354) Thanks [@yusukebe](https://github.com/yusukebe)! - Use `InferInput` from `hono/validator` instead of a local copy to avoid duplication (requires `hono >=4.11.2`)

## 0.8.0

### Minor Changes

- [#1881](https://github.com/honojs/middleware/pull/1881) [`e90e4fb30877f3e3f4b0588bdb2bbfc337efbf67`](https://github.com/honojs/middleware/commit/e90e4fb30877f3e3f4b0588bdb2bbfc337efbf67) Thanks [@T4ko0522](https://github.com/T4ko0522)! - fix(zod-validator): surface the default `400` failure response so it propagates to the RPC schema (refs honojs/hono#3746).
  - Widen the no-hook overload return type to `MiddlewareHandler<E, P, V, TypedResponse<ZodValidatorFailureBody<T>, 400, 'json'>>`, so the default `c.json(result, 400)` body reaches `MergeMiddlewareResponse<M_k>` on the Hono side and shows up in `hc<typeof app>` as a typed `400` branch.
  - Intersect the inferred middleware response with `Response` (`Response & TypedResponse<...>`) in both `ZodValidatorFailureResponse<T>` and `ExtractValidationResponse<VF>` so a `zValidator(...)` middleware remains assignable to a plain `MiddlewareHandler` (avoids a `TS2322` regression caused by bare `TypedResponse`).
  - Collapse the no-hook overload to also accept `undefined` for the hook parameter together with the `options.validationFunction`, allowing `zValidator(target, schema, undefined, { validationFunction })` to match the typed-failure path.
  - Bump `peerDependencies.hono` to `>=4.10.0` because this PR now relies on the 4-argument `MiddlewareHandler<E, P, I, R>` signature introduced in Hono v4.10.0; on `hono` <4.10.0, `MiddlewareHandler` only accepts 3 type arguments and consumers would hit `TS2707` even though peer ranges currently allow it.

## 0.7.6

### Patch Changes

- [#1634](https://github.com/honojs/middleware/pull/1634) [`77cfae9f31ba290f81bf47b450a214c791a2944c`](https://github.com/honojs/middleware/commit/77cfae9f31ba290f81bf47b450a214c791a2944c) Thanks [@yusukebe](https://github.com/yusukebe)! - fix: query input supports union / optional types

## 0.7.5

### Patch Changes

- [#1558](https://github.com/honojs/middleware/pull/1558) [`5388c3f6ab217293b2d3068c00b3334c1b6569aa`](https://github.com/honojs/middleware/commit/5388c3f6ab217293b2d3068c00b3334c1b6569aa) Thanks [@shoji9x9](https://github.com/shoji9x9)! - Fixed so that the hook's return value is reflected in zValidator's return value.

  Response to #1550.

## 0.7.4

### Patch Changes

- [#1502](https://github.com/honojs/middleware/pull/1502) [`d6102352531aa3f030051f0b85065bd1051ebdac`](https://github.com/honojs/middleware/commit/d6102352531aa3f030051f0b85065bd1051ebdac) Thanks [@BThero](https://github.com/BThero)! - Fix a minor Zod v4 error type inference bug

## 0.7.3

### Patch Changes

- [#1436](https://github.com/honojs/middleware/pull/1436) [`713a9392f9adf521920d2d814894c4433ae718bf`](https://github.com/honojs/middleware/commit/713a9392f9adf521920d2d814894c4433ae718bf) Thanks [@yusukebe](https://github.com/yusukebe)! - fix: correct fallback behavior when using `coerce`

## 0.7.2

### Patch Changes

- [#1315](https://github.com/honojs/middleware/pull/1315) [`c6a16ab7aa8fba2403d4294e7673f96796020c65`](https://github.com/honojs/middleware/commit/c6a16ab7aa8fba2403d4294e7673f96796020c65) Thanks [@yusukebe](https://github.com/yusukebe)! - fix: support transform

## 0.7.1

### Patch Changes

- [#1302](https://github.com/honojs/middleware/pull/1302) [`9f6278f51c846a171a9baa6335fb8fbd9b42cb1c`](https://github.com/honojs/middleware/commit/9f6278f51c846a171a9baa6335fb8fbd9b42cb1c) Thanks [@kiki-kanri](https://github.com/kiki-kanri)! - correctly set the zod version to follow the official website doc

- [#1302](https://github.com/honojs/middleware/pull/1302) [`9f6278f51c846a171a9baa6335fb8fbd9b42cb1c`](https://github.com/honojs/middleware/commit/9f6278f51c846a171a9baa6335fb8fbd9b42cb1c) Thanks [@kiki-kanri](https://github.com/kiki-kanri)! - upgrade zod to v4 and import style to be more tree-shakeable in README.md

## 0.7.0

### Minor Changes

- [#1180](https://github.com/honojs/middleware/pull/1180) [`5c3f61f889f5d96f2ff4a79c9df89c03e25dd7f3`](https://github.com/honojs/middleware/commit/5c3f61f889f5d96f2ff4a79c9df89c03e25dd7f3) Thanks [@yusukebe](https://github.com/yusukebe)! - feat: update peerDependency to Zod `^3.25.0` and fix the types

## 0.6.0

### Minor Changes

- [#1173](https://github.com/honojs/middleware/pull/1173) [`a62b59f4505d10f41523a36ad7c02776f9e1cb01`](https://github.com/honojs/middleware/commit/a62b59f4505d10f41523a36ad7c02776f9e1cb01) Thanks [@yusukebe](https://github.com/yusukebe)! - feat: support Zod v4

## 0.5.0

### Minor Changes

- [#1140](https://github.com/honojs/middleware/pull/1140) [`8ed99d9d791ed6bd8b897c705289b0464947e632`](https://github.com/honojs/middleware/commit/8ed99d9d791ed6bd8b897c705289b0464947e632) Thanks [@yusukebe](https://github.com/yusukebe)! - feat: add `validationFunction` option

## 0.4.3

### Patch Changes

- [#968](https://github.com/honojs/middleware/pull/968) [`b65d5a58616f861520047dd08babc9cd1d81cbd1`](https://github.com/honojs/middleware/commit/b65d5a58616f861520047dd08babc9cd1d81cbd1) Thanks [@yusukebe](https://github.com/yusukebe)! - fix: fix commonjs import problem

## 0.4.2

### Patch Changes

- [#860](https://github.com/honojs/middleware/pull/860) [`803f011e41ecb3da503ddb2b3286c6d7606d9c4b`](https://github.com/honojs/middleware/commit/803f011e41ecb3da503ddb2b3286c6d7606d9c4b) Thanks [@askorupskyy](https://github.com/askorupskyy)! - Case-insensitive Zod schemas for headers

## 0.4.1

### Patch Changes

- [#766](https://github.com/honojs/middleware/pull/766) [`ed27af46ecb8a7c3b5399b725feded4feaf6f8a6`](https://github.com/honojs/middleware/commit/ed27af46ecb8a7c3b5399b725feded4feaf6f8a6) Thanks [@yusukebe](https://github.com/yusukebe)! - chore: releasing correctly

## 0.4.0

### Minor Changes

- [#763](https://github.com/honojs/middleware/pull/763) [`2a45247d805520c08501727af0d00fd52d34b429`](https://github.com/honojs/middleware/commit/2a45247d805520c08501727af0d00fd52d34b429) Thanks [@yusukebe](https://github.com/yusukebe)! - feat: support enum types for `query`

## 0.3.0

### Minor Changes

- [#695](https://github.com/honojs/middleware/pull/695) [`eda35847916cf7f7e84289eba29a8e5517615c6b`](https://github.com/honojs/middleware/commit/eda35847916cf7f7e84289eba29a8e5517615c6b) Thanks [@bartekbp](https://github.com/bartekbp)! - feat(zod-validator): pass target to a hook

## 0.2.2

### Patch Changes

- [#552](https://github.com/honojs/middleware/pull/552) [`aa055494974eb911ec784e6462691aafefd98125`](https://github.com/honojs/middleware/commit/aa055494974eb911ec784e6462691aafefd98125) Thanks [@EdamAme-x](https://github.com/EdamAme-x)! - fix: support async hook

## 0.2.1

### Patch Changes

- [#431](https://github.com/honojs/middleware/pull/431) [`c721d14d4b90b9702936ad64f54d15bfd7ecfc88`](https://github.com/honojs/middleware/commit/c721d14d4b90b9702936ad64f54d15bfd7ecfc88) Thanks [@MAKS11060](https://github.com/MAKS11060)! - fix export esm module

## 0.2.0

### Minor Changes

- [#411](https://github.com/honojs/middleware/pull/411) [`4875e1c53146d2c67846b8159d3630d465c2a310`](https://github.com/honojs/middleware/commit/4875e1c53146d2c67846b8159d3630d465c2a310) Thanks [@yusukebe](https://github.com/yusukebe)! - feat: support coerce

## 0.1.11

### Patch Changes

- [#215](https://github.com/honojs/middleware/pull/215) [`ab2176b`](https://github.com/honojs/middleware/commit/ab2176bf6ef6cf93b6b4ee67d9614fd83e8d3fb0) Thanks [@yusukebe](https://github.com/yusukebe)! - fix: bump Hono version of `peerDependencie`

## 0.1.10

### Patch Changes

- [#208](https://github.com/honojs/middleware/pull/208) [`46575b4`](https://github.com/honojs/middleware/commit/46575b4395011f4fdf8cd1dcf87f4a662e342cbe) Thanks [@MonsterDeveloper](https://github.com/MonsterDeveloper)! - fix(zod-validator): make validation input optional when schema is optional

## 0.1.9

### Patch Changes

- [#175](https://github.com/honojs/middleware/pull/175) [`a9123dd`](https://github.com/honojs/middleware/commit/a9123dd9e3e90d4d73f495d6b407ebacf9ea0ad8) Thanks [@WildEgo](https://github.com/WildEgo)! - add: Async zod support

## 0.1.8

### Patch Changes

- [#119](https://github.com/honojs/middleware/pull/119) [`3b37eb4`](https://github.com/honojs/middleware/commit/3b37eb4aefb22f6e7711c390f94b022eaa3695cf) Thanks [@yusukebe](https://github.com/yusukebe)! - fix(zod-validator): fixed zod-validator hook types

## 0.1.7

### Patch Changes

- [#116](https://github.com/honojs/middleware/pull/116) [`c271b6d`](https://github.com/honojs/middleware/commit/c271b6d502f1b9e193beb897ff561e08e3877ce5) Thanks [@yusukebe](https://github.com/yusukebe)! - fix(zod-validator): convert TypedResponse to Response in hook

## 0.1.6

### Patch Changes

- [#114](https://github.com/honojs/middleware/pull/114) [`3de3d7c`](https://github.com/honojs/middleware/commit/3de3d7cd1bfc064f4f2c38da35f46da4998dac35) Thanks [@yusukebe](https://github.com/yusukebe)! - fix(zod-validator): support TypedResponse in hook

## 0.1.5

### Patch Changes

- [#107](https://github.com/honojs/middleware/pull/107) [`8eb3967`](https://github.com/honojs/middleware/commit/8eb3967477fce4ccbaf995e811b6d6a014c2e052) Thanks [@yusukebe](https://github.com/yusukebe)! - fix passing data to hook

## 0.1.4

### Patch Changes

- [#104](https://github.com/honojs/middleware/pull/104) [`1fb2ab1`](https://github.com/honojs/middleware/commit/1fb2ab1dad5e1f7c4071e33af342a08690832054) Thanks [@yusukebe](https://github.com/yusukebe)! - fix a Hook type

## 0.1.3

### Patch Changes

- [#87](https://github.com/honojs/middleware/pull/87) [`b7fe359`](https://github.com/honojs/middleware/commit/b7fe359dbc63b493d275df09f00c676de80b3f11) Thanks [@Sacramentix](https://github.com/Sacramentix)! - merge zod import into 1 line

## 0.1.2

### Patch Changes

- [#74](https://github.com/honojs/middleware/pull/74) [`7d84e06`](https://github.com/honojs/middleware/commit/7d84e069431ad15ecfb86c953b940c3bb99a2a96) Thanks [@yusukebe](https://github.com/yusukebe)! - refactor: pass the path to Context for the hook

## 0.1.1

### Patch Changes

- [#69](https://github.com/honojs/middleware/pull/69) [`f263d58`](https://github.com/honojs/middleware/commit/f263d58c8734c09c622fd3e7734fa6bba1a6b706) Thanks [@yusukebe](https://github.com/yusukebe)! - patch: refactor types

## 0.1.0

### Minor Changes

- [#63](https://github.com/honojs/middleware/pull/63) [`3c9dca1`](https://github.com/honojs/middleware/commit/3c9dca1c2d1cb0bff34dfdbedfc4e0a502dafd98) Thanks [@yusukebe](https://github.com/yusukebe)! - feat: Support Hono v3.1.0

## 0.0.6

### Patch Changes

- [#48](https://github.com/honojs/middleware/pull/48) [`81d06f7`](https://github.com/honojs/middleware/commit/81d06f7c9c2fef680f757d3bb25b2d40607d5ce8) Thanks [@yusukebe](https://github.com/yusukebe)! - chore: bump up Hono version to v3

## 0.0.5

### Patch Changes

- [#46](https://github.com/honojs/middleware/pull/46) [`72604c7`](https://github.com/honojs/middleware/commit/72604c74dafffeebf360e35f2fc03d94385214ab) Thanks [@yusukebe](https://github.com/yusukebe)! - refactor: rename `ValidationType` to `ValidationTargets`

## 0.0.4

### Patch Changes

- e1a49cf: bump up Hono version

## 0.0.3

### Patch Changes

- e45805f: bump up Hono version to v3.0.0-rc.9

## 0.0.2

### Patch Changes

- a831696: fix and refactor types

## 0.0.1

### Patch Changes

- 58e42aa: first release
