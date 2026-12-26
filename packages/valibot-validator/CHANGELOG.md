# @hono/valibot-validator

## 0.6.3

### Patch Changes

- [#2322](https://github.com/honojs/middleware/pull/2322) [`69903c1`](https://github.com/honojs/middleware/commit/69903c1867e7e9d330b8771e7c71d39c025b56ce) Thanks [@hono-kun](https://github.com/apps/hono-kun)! - Do not echo the cookie header in nested parts of the default 400 body for header validation

## 0.6.2

### Patch Changes

- [#2203](https://github.com/honojs/middleware/pull/2203) [`6e0bda7e14e2f1fdca8f6c4e671bd42b1b3948e5`](https://github.com/honojs/middleware/commit/6e0bda7e14e2f1fdca8f6c4e671bd42b1b3948e5) Thanks [@yusukebe](https://github.com/yusukebe)! - Remove the `cookie` header from the default 400 response body of `header` validation

## 0.6.1

### Patch Changes

- [#1589](https://github.com/honojs/middleware/pull/1589) [`3b48bdb49793a724f47d2ba6f95866efb48a8328`](https://github.com/honojs/middleware/commit/3b48bdb49793a724f47d2ba6f95866efb48a8328) Thanks [@miyaji255](https://github.com/miyaji255)! - Fix undefined Response type

## 0.6.0

### Minor Changes

- [#1556](https://github.com/honojs/middleware/pull/1556) [`964472592d7bf580c156da416386d1e8cad107b5`](https://github.com/honojs/middleware/commit/964472592d7bf580c156da416386d1e8cad107b5) Thanks [@miyaji255](https://github.com/miyaji255)! - Fixed the error handling in the validation middleware to respect the type of `Response` returned by the hook.

## 0.5.3

### Patch Changes

- [#1287](https://github.com/honojs/middleware/pull/1287) [`a843d1c95f35ac965f6849ff82d2c2a81eb95ce8`](https://github.com/honojs/middleware/commit/a843d1c95f35ac965f6849ff82d2c2a81eb95ce8) Thanks [@BarryThePenguin](https://github.com/BarryThePenguin)! - Import `jsr:@valibot/valibot`

## 0.5.2

### Patch Changes

- [#914](https://github.com/honojs/middleware/pull/914) [`c5abbc993d8e3663dfd4f2af7ba921acd5bd83ed`](https://github.com/honojs/middleware/commit/c5abbc993d8e3663dfd4f2af7ba921acd5bd83ed) Thanks [@ajotaos](https://github.com/ajotaos)! - Fix request query types for valibot schemas

## 0.5.1

### Patch Changes

- [#821](https://github.com/honojs/middleware/pull/821) [`553112c2c6440f3326e9fde839681620acb3090e`](https://github.com/honojs/middleware/commit/553112c2c6440f3326e9fde839681620acb3090e) Thanks [@MathurAditya724](https://github.com/MathurAditya724)! - exported the Hook type

## 0.5.0

### Minor Changes

- [#819](https://github.com/honojs/middleware/pull/819) [`d6fcbbd3366b356616fd188d9943ddb3e8294e5b`](https://github.com/honojs/middleware/commit/d6fcbbd3366b356616fd188d9943ddb3e8294e5b) Thanks [@fabian-hiller](https://github.com/fabian-hiller)! - Upgrade Valibot peer dependency to >=v1.0.0-beta.4

## 0.4.1

### Patch Changes

- [#797](https://github.com/honojs/middleware/pull/797) [`0ff894aeb11da0713d461099ee68521cbe37f99a`](https://github.com/honojs/middleware/commit/0ff894aeb11da0713d461099ee68521cbe37f99a) Thanks [@fabian-hiller](https://github.com/fabian-hiller)! - Fix Valibot peer dependency to support dist-tags

## 0.4.0

### Minor Changes

- [#762](https://github.com/honojs/middleware/pull/762) [`05610f520e4dda7290f2b4a6fe7c4dba9d41be1a`](https://github.com/honojs/middleware/commit/05610f520e4dda7290f2b4a6fe7c4dba9d41be1a) Thanks [@fabian-hiller](https://github.com/fabian-hiller)! - Upgrade Valibot peer dependency to v1.0.0

## 0.3.1

### Patch Changes

- [#753](https://github.com/honojs/middleware/pull/753) [`9639103a9ae711707f240376ee7fed4d0e77b121`](https://github.com/honojs/middleware/commit/9639103a9ae711707f240376ee7fed4d0e77b121) Thanks [@MonsterDeveloper](https://github.com/MonsterDeveloper)! - Fix ESM/CJS exports and use `tsup` for building

## 0.3.0

### Minor Changes

- [#553](https://github.com/honojs/middleware/pull/553) [`7375c096b51b3e050cc808c29f5d122c028e4291`](https://github.com/honojs/middleware/commit/7375c096b51b3e050cc808c29f5d122c028e4291) Thanks [@chimame](https://github.com/chimame)! - changed supported version of valibot to 0.31.0 or later

## 0.2.5

### Patch Changes

- [#515](https://github.com/honojs/middleware/pull/515) [`f59edfe89c95a145cb75ef4c5c41b730f535d32e`](https://github.com/honojs/middleware/commit/f59edfe89c95a145cb75ef4c5c41b730f535d32e) Thanks [@mizno-hito](https://github.com/mizno-hito)! - Add supports async validation

## 0.2.4

### Patch Changes

- [#502](https://github.com/honojs/middleware/pull/502) [`d703577b551c82506e94c4a9c2ae9e7d933fb695`](https://github.com/honojs/middleware/commit/d703577b551c82506e94c4a9c2ae9e7d933fb695) Thanks [@y-hiraoka](https://github.com/y-hiraoka)! - improved vvalidator to infer route types with number queries

## 0.2.3

### Patch Changes

- [#463](https://github.com/honojs/middleware/pull/463) [`892ea7da85fb2c799eacc4d29651e1fa45a6aec0`](https://github.com/honojs/middleware/commit/892ea7da85fb2c799eacc4d29651e1fa45a6aec0) Thanks [@yudai-nkt](https://github.com/yudai-nkt)! - Update peer dependencies so that newer validators can be installed.

## 0.2.2

### Patch Changes

- [#384](https://github.com/honojs/middleware/pull/384) [`9b57c3bb30e9723b414eafe87979d11674b937ca`](https://github.com/honojs/middleware/commit/9b57c3bb30e9723b414eafe87979d11674b937ca) Thanks [@MonsterDeveloper](https://github.com/MonsterDeveloper)! - fix(valibot-validator): make validation input optional when schema is optional

## 0.2.1

### Patch Changes

- [#219](https://github.com/honojs/middleware/pull/219) [`b3d80a0`](https://github.com/honojs/middleware/commit/b3d80a0cca92db6b243d3a6e9761c20d931136a2) Thanks [@yusukebe](https://github.com/yusukebe)! - bump hono version of `peerDependencies`

## 0.2.0

### Minor Changes

- [#135](https://github.com/honojs/middleware/pull/135) [`dd620f0`](https://github.com/honojs/middleware/commit/dd620f0dc72976a76952c9506babdef9c33ffd7b) Thanks [@ZerNico](https://github.com/ZerNico)! - update valibot version

## 0.1.2

### Patch Changes

- [#111](https://github.com/honojs/middleware/pull/111) [`945938b`](https://github.com/honojs/middleware/commit/945938b6afe45f7f4f934b9fafebf9fb503560eb) Thanks [@yusukebe](https://github.com/yusukebe)! - bump up valibot

## 0.1.1

### Patch Changes

- [#105](https://github.com/honojs/middleware/pull/105) [`c783e09`](https://github.com/honojs/middleware/commit/c783e0943a0488cb3911833f5b4d576a3427cbf3) Thanks [@yusukebe](https://github.com/yusukebe)! - fix a Hook type

## 0.1.0

### Minor Changes

- [#102](https://github.com/honojs/middleware/pull/102) [`c15de7c`](https://github.com/honojs/middleware/commit/c15de7ce3cbaa3b76ee259f266d480235a47e8fa) Thanks [@ZerNico](https://github.com/ZerNico)! - first release
