# @hono/arktype-validator

## 2.0.4

### Patch Changes

- [#2327](https://github.com/honojs/middleware/pull/2327) [`4f233c2`](https://github.com/honojs/middleware/commit/4f233c27cc613d50681c73ead1b6d3037231cbcc) Thanks [@moka-qiita](https://github.com/moka-qiita)! - fix(arktype-validator): await async hook so validation failures are rejected

## 2.0.3

### Patch Changes

- [#2322](https://github.com/honojs/middleware/pull/2322) [`69903c1`](https://github.com/honojs/middleware/commit/69903c1867e7e9d330b8771e7c71d39c025b56ce) Thanks [@hono-kun](https://github.com/apps/hono-kun)! - Do not echo the cookie header in nested parts of the default 400 body for header validation

## 2.0.2

### Patch Changes

- [#2265](https://github.com/honojs/middleware/pull/2265) [`c8dd59d`](https://github.com/honojs/middleware/commit/c8dd59dd2c324dabc3e633310a6b616fcd422449) Thanks [@ssalbdivad](https://github.com/ssalbdivad)! - Support ArkType 3: an invalid `header` responds 400 instead of throwing `out.map is not a function`

## 2.0.1

### Patch Changes

- [#1137](https://github.com/honojs/middleware/pull/1137) [`01cd896e9b3c6a00c3c16ed59e0c3d20f5983918`](https://github.com/honojs/middleware/commit/01cd896e9b3c6a00c3c16ed59e0c3d20f5983918) Thanks [@MonsterDeveloper](https://github.com/MonsterDeveloper)! - Don't return restricted data fields on error responses

## 2.0.0

### Major Changes

- [#542](https://github.com/honojs/middleware/pull/542) [`c05e5456cb10b6a61df8a203d11f5588b696e824`](https://github.com/honojs/middleware/commit/c05e5456cb10b6a61df8a203d11f5588b696e824) Thanks [@ssalbdivad](https://github.com/ssalbdivad)! - Migrate to ArkType 2.0

  If you're still using `arktype-1.x`, you should remain on `@hono/arktype-validator@1.0.0`.

  If you're using `arktype-2.x` (latest), you'll need to upgrade to `@hono/arktype-validator@2.0.0`.

## 1.0.0

### Major Changes

- [#325](https://github.com/honojs/middleware/pull/325) [`b84c6c8eb3734c1e42e2a9931adaa3e138af253b`](https://github.com/honojs/middleware/commit/b84c6c8eb3734c1e42e2a9931adaa3e138af253b) Thanks [@MonsterDeveloper](https://github.com/MonsterDeveloper)! - Create Arktype validator middleware
