# @hono/standard-validator

## 0.4.3

### Patch Changes

- [#2313](https://github.com/honojs/middleware/pull/2313) [`a6c9e62`](https://github.com/honojs/middleware/commit/a6c9e627ae82723a6883a4f6d18d633e854e53e7) Thanks [@Aditya-linux](https://github.com/Aditya-linux)! - Handle field names that match `Object.prototype` properties in `flattenErrors`.

## 0.4.2

### Patch Changes

- [#2322](https://github.com/honojs/middleware/pull/2322) [`69903c1`](https://github.com/honojs/middleware/commit/69903c1867e7e9d330b8771e7c71d39c025b56ce) Thanks [@hono-kun](https://github.com/apps/hono-kun)! - Do not echo the cookie header in nested parts of the default 400 body for header validation

## 0.4.1

### Patch Changes

- [#2203](https://github.com/honojs/middleware/pull/2203) [`6e0bda7e14e2f1fdca8f6c4e671bd42b1b3948e5`](https://github.com/honojs/middleware/commit/6e0bda7e14e2f1fdca8f6c4e671bd42b1b3948e5) Thanks [@yusukebe](https://github.com/yusukebe)! - Remove the `cookie` header from the default 400 response body of `header` validation

## 0.4.0

### Minor Changes

- [#2050](https://github.com/honojs/middleware/pull/2050) [`98e4e81031769e7269f4fc6bab831bc429035a03`](https://github.com/honojs/middleware/commit/98e4e81031769e7269f4fc6bab831bc429035a03) Thanks [@KTrain5169](https://github.com/KTrain5169)! - Add a new flattenErrors utility that allows errors to be sorted by form and field errors, with field errors also being sorted by path.

## 0.3.0

### Minor Changes

- [#2013](https://github.com/honojs/middleware/pull/2013) [`47bd78d6b2c32e54c3fe4cb4b64bceb531cc0699`](https://github.com/honojs/middleware/commit/47bd78d6b2c32e54c3fe4cb4b64bceb531cc0699) Thanks [@brilliantnz](https://github.com/brilliantnz)! - Use `InferInput` from `hono/validator` instead of a local copy to avoid duplication (requires `hono >=4.11.2`)

## 0.2.3

### Patch Changes

- [#2008](https://github.com/honojs/middleware/pull/2008) [`a47c715fdbac8406e0399f8f5576dca596e2e5b8`](https://github.com/honojs/middleware/commit/a47c715fdbac8406e0399f8f5576dca596e2e5b8) Thanks [@MathurAditya724](https://github.com/MathurAditya724)! - fix(standard-validator): preserve literal union types in RPC input and fix hook data type
  - Port `InferInput` utility from `@hono/zod-validator` to preserve literal union types (e.g., `z.enum(["asc", "desc"])`) in the RPC client's input type, while still falling back to wire-level types (`string | string[]` for query, `string` for param/header/cookie) for non-literal values.
  - Fix hook `data` type to use `InferInput` instead of `InferOutput`, matching the runtime behavior where the raw input value is passed to the hook (fixes #1990).

## 0.2.2

### Patch Changes

- [#1698](https://github.com/honojs/middleware/pull/1698) [`52f0b4c95e87880c4718822b40e83eea2017b5e9`](https://github.com/honojs/middleware/commit/52f0b4c95e87880c4718822b40e83eea2017b5e9) Thanks [@ryuapp](https://github.com/ryuapp)! - fix: update @standard-schema/spec to use ^1.0.0 version range

## 0.2.1

### Patch Changes

- [#1589](https://github.com/honojs/middleware/pull/1589) [`3b48bdb49793a724f47d2ba6f95866efb48a8328`](https://github.com/honojs/middleware/commit/3b48bdb49793a724f47d2ba6f95866efb48a8328) Thanks [@miyaji255](https://github.com/miyaji255)! - Fix undefined Response type

## 0.2.0

### Minor Changes

- [#1556](https://github.com/honojs/middleware/pull/1556) [`964472592d7bf580c156da416386d1e8cad107b5`](https://github.com/honojs/middleware/commit/964472592d7bf580c156da416386d1e8cad107b5) Thanks [@miyaji255](https://github.com/miyaji255)! - Fixed the error handling in the validation middleware to respect the type of `Response` returned by the hook.

## 0.1.5

### Patch Changes

- [#1405](https://github.com/honojs/middleware/pull/1405) [`c467136448139a0c55f57db81e71db86ea1a6f3f`](https://github.com/honojs/middleware/commit/c467136448139a0c55f57db81e71db86ea1a6f3f) Thanks [@yusukebe](https://github.com/yusukebe)! - fix: preserve ArkError prototype chain in sanitizeIssues

## 0.1.4

### Patch Changes

- [#1282](https://github.com/honojs/middleware/pull/1282) [`2a46bfbba0695ae713b58211fd5e83a08b829ad6`](https://github.com/honojs/middleware/commit/2a46bfbba0695ae713b58211fd5e83a08b829ad6) Thanks [@MonsterDeveloper](https://github.com/MonsterDeveloper)! - Fix cookies output for arktype in standard schema validator

## 0.1.3

### Patch Changes

- [#1291](https://github.com/honojs/middleware/pull/1291) [`a22fbe78e5d3e8aa3790b39bbb590649cc34df2d`](https://github.com/honojs/middleware/commit/a22fbe78e5d3e8aa3790b39bbb590649cc34df2d) Thanks [@BarryThePenguin](https://github.com/BarryThePenguin)! - Import `jsr:@standard-schema/spec`

## 0.1.2

### Patch Changes

- [#964](https://github.com/honojs/middleware/pull/964) [`352507bc06857466b75dbf47f6f514d28719f47c`](https://github.com/honojs/middleware/commit/352507bc06857466b75dbf47f6f514d28719f47c) Thanks [@paihu](https://github.com/paihu)! - fix result type

## 0.1.1

### Patch Changes

- [#962](https://github.com/honojs/middleware/pull/962) [`8e5f49394bf6405396c2a166f26a17ef0cc644e2`](https://github.com/honojs/middleware/commit/8e5f49394bf6405396c2a166f26a17ef0cc644e2) Thanks [@muningis](https://github.com/muningis)! - Remove dead code

## 0.1.0

### Minor Changes

- [#887](https://github.com/honojs/middleware/pull/887) [`f77d7ba2e2226f86c302deb1a598cd7c9c8f35da`](https://github.com/honojs/middleware/commit/f77d7ba2e2226f86c302deb1a598cd7c9c8f35da) Thanks [@muningis](https://github.com/muningis)! - Initial implementation for Standard Schema support
