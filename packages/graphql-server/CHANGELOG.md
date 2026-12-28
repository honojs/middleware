# @hono/graphql-server

## 0.7.5

### Patch Changes

- [#2418](https://github.com/honojs/middleware/pull/2418) [`f88a518`](https://github.com/honojs/middleware/commit/f88a5188d7b1fdf52ad8af69857b69631dcc3e89) Thanks [@maynak-kumar](https://github.com/maynak-kumar)! - Fix the 400 error on POST requests when an earlier middleware has already read the body through `c.req`

## 0.7.4

### Patch Changes

- [#2376](https://github.com/honojs/middleware/pull/2376) [`e317e33`](https://github.com/honojs/middleware/commit/e317e33994b57bb2e46b1347f4795a9e6a0382cc) Thanks [@madhurMongia](https://github.com/madhurMongia)! - fix(graphql-server): ignore the body of GET requests, so a GET with a `Content-Type: application/json` header (as Apollo Client sends) is no longer rejected

- [#2377](https://github.com/honojs/middleware/pull/2377) [`7464e54`](https://github.com/honojs/middleware/commit/7464e541bf5be4cd19db4b44fdf8b3f1ff0f552d) Thanks [@madhurMongia](https://github.com/madhurMongia)! - fix(graphql-server): send the error message when the request parameters cannot be read, instead of `{"errors":[{}]}`

## 0.7.3

### Patch Changes

- [#2379](https://github.com/honojs/middleware/pull/2379) [`2a72fc9`](https://github.com/honojs/middleware/commit/2a72fc9297cdf58b87c5898260d7b4022a949ae6) Thanks [@rajultandi](https://github.com/rajultandi)! - Read GET parameters whose values contain a literal `?`.

## 0.7.2

### Patch Changes

- [#2299](https://github.com/honojs/middleware/pull/2299) [`c723bfc`](https://github.com/honojs/middleware/commit/c723bfc4858b503667493594c762022bae43f512) Thanks [@Aditya-linux](https://github.com/Aditya-linux)! - Accept Content-Type headers with parameters.

## 0.7.1

### Patch Changes

- [#2217](https://github.com/honojs/middleware/pull/2217) [`a6ff362`](https://github.com/honojs/middleware/commit/a6ff362e484ee79292d514b9e19eb9694ae8e575) Thanks [@yusukebe](https://github.com/yusukebe)! - Escape the request path embedded in the GraphiQL page script

## 0.7.0

### Minor Changes

- [#1454](https://github.com/honojs/middleware/pull/1454) [`81b01fe1314b3da3767445f4d1cdf95e5820efe9`](https://github.com/honojs/middleware/commit/81b01fe1314b3da3767445f4d1cdf95e5820efe9) Thanks [@ThomOrlo](https://github.com/ThomOrlo)! - feat: upgrade GraphiQL

## 0.6.2

### Patch Changes

- [#1252](https://github.com/honojs/middleware/pull/1252) [`205aced16bc4061277f33a00edee2814063e8a6d`](https://github.com/honojs/middleware/commit/205aced16bc4061277f33a00edee2814063e8a6d) Thanks [@BarryThePenguin](https://github.com/BarryThePenguin)! - Update package repository directory, see #1251

## 0.6.1

### Patch Changes

- [#1197](https://github.com/honojs/middleware/pull/1197) [`ab390305fba1d9bd99da46537f28763f7d5df8df`](https://github.com/honojs/middleware/commit/ab390305fba1d9bd99da46537f28763f7d5df8df) Thanks [@BarryThePenguin](https://github.com/BarryThePenguin)! - Add explicit `Response` return type

## 0.6.0

### Minor Changes

- [#1155](https://github.com/honojs/middleware/pull/1155) [`7d3aa32e7987289a6585a0023ff63624ec4430cc`](https://github.com/honojs/middleware/commit/7d3aa32e7987289a6585a0023ff63624ec4430cc) Thanks [@ThomOrlo](https://github.com/ThomOrlo)! - feat: upgrade GraphiQL

## 0.5.1

### Patch Changes

- [#705](https://github.com/honojs/middleware/pull/705) [`9cac146245bc410f328ce59e1b82358464307a88`](https://github.com/honojs/middleware/commit/9cac146245bc410f328ce59e1b82358464307a88) Thanks [@metrue](https://github.com/metrue)! - Make argument (context) for the root resolver function from optional to required.

## 0.5.0

### Minor Changes

- [#670](https://github.com/honojs/middleware/pull/670) [`e3eafbc117103ef408f8b242784b53c9ffdb326e`](https://github.com/honojs/middleware/commit/e3eafbc117103ef408f8b242784b53c9ffdb326e) Thanks [@3w36zj6](https://github.com/3w36zj6)! - feat: add GraphiQL support

## 0.4.4

### Patch Changes

- [#667](https://github.com/honojs/middleware/pull/667) [`41ab4b029d225901b7369d88fb29b64f6c217dda`](https://github.com/honojs/middleware/commit/41ab4b029d225901b7369d88fb29b64f6c217dda) Thanks [@3w36zj6](https://github.com/3w36zj6)! - fix: add type to Middleware Handler

## 0.4.3

### Patch Changes

- [#390](https://github.com/honojs/middleware/pull/390) [`c789dab697687249eb3d94068ae8e27f7b5a7e5d`](https://github.com/honojs/middleware/commit/c789dab697687249eb3d94068ae8e27f7b5a7e5d) Thanks [@a-skua](https://github.com/a-skua)! - fix: change peer dependency to support v4.0.0

## 0.4.2

### Patch Changes

- [#361](https://github.com/honojs/middleware/pull/361) [`2c7b25fc2a89490ac3138b6143f8e71657b49fe8`](https://github.com/honojs/middleware/commit/2c7b25fc2a89490ac3138b6143f8e71657b49fe8) Thanks [@metrue](https://github.com/metrue)! - Fix the context not propagated down to resovlers issue.

## 0.4.1

### Patch Changes

- [#201](https://github.com/honojs/middleware/pull/201) [`989d968`](https://github.com/honojs/middleware/commit/989d96879566a190c58804d01888e8356dbc762c) Thanks [@koralle](https://github.com/koralle)! - add type safety to RootResolvers and Options

## 0.4.0

### Minor Changes

- [#53](https://github.com/honojs/middleware/pull/53) [`ca1a210`](https://github.com/honojs/middleware/commit/ca1a2103a7b2692d05e29c67f891a9a147240efb) Thanks [@lrazovic](https://github.com/lrazovic)! - feat: bump up Hono to version 3.0.0

## 0.2.0

### Minor Changes

- a05c98d: renamed `@honojs/graphql-server` to `@hono/graphql-server`
