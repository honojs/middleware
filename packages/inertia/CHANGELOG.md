# @hono/inertia

## 0.8.2

### Patch Changes

- [#2365](https://github.com/honojs/middleware/pull/2365) [`edd3dc0`](https://github.com/honojs/middleware/commit/edd3dc06802733d1de97672c74c76594dabe4a56) Thanks [@fazal-bhinder](https://github.com/fazal-bhinder)! - Keep `Vary` values set before `c.render()` instead of replacing them.

## 0.8.1

### Patch Changes

- [#2177](https://github.com/honojs/middleware/pull/2177) [`149f0b9b5dacb547731bc36c37be3d577f898ecb`](https://github.com/honojs/middleware/commit/149f0b9b5dacb547731bc36c37be3d577f898ecb) Thanks [@ChethankumarGS](https://github.com/ChethankumarGS)! - Escape less-than signs in serialized page JSON so props containing `<!--<script>` cannot swallow the rest of the HTML document.

## 0.8.0

### Minor Changes

- [#2124](https://github.com/honojs/middleware/pull/2124) [`dbf7bae9546fe3e9921caf921968d82931d0576c`](https://github.com/honojs/middleware/commit/dbf7bae9546fe3e9921caf921968d82931d0576c) Thanks [@nkfr26](https://github.com/nkfr26)! - feat(inertia): add shared props through a `share` callback

  Shared props are combined with page props, with page props taking precedence when keys overlap. They are processed in the same way as props passed to `c.render()` and included in `PageProps` type inference. Their top-level keys are exposed through `sharedProps` page metadata.

  fix(inertia): correct the `c.render()` return type

  Change the return type of `c.render()` to `Response | Promise<Response>` so it correctly represents render results that involve asynchronous work.

## 0.7.2

### Patch Changes

- [#2103](https://github.com/honojs/middleware/pull/2103) [`67cf944ad362ba3794c7070af8fae11df68ed38c`](https://github.com/honojs/middleware/commit/67cf944ad362ba3794c7070af8fae11df68ed38c) Thanks [@nkfr26](https://github.com/nkfr26)! - Normalize the props resolved by `PageProps`: renders without props now resolve to `{}`, and when the same page is rendered with and without props by different handlers, the props-less variant shares the other renders' keys as optional `never`, so absent props must be accessed with `?.`.

## 0.7.1

### Patch Changes

- [#2109](https://github.com/honojs/middleware/pull/2109) [`3e5c8c6d1ec80641a7861903d7df752a9cd21ff7`](https://github.com/honojs/middleware/commit/3e5c8c6d1ec80641a7861903d7df752a9cd21ff7) Thanks [@ashunar0](https://github.com/ashunar0)! - Rewrite `302` redirects to `303` for `PUT`, `PATCH`, and `DELETE` Inertia requests, so the client follows them with a `GET` instead of replaying the original method against the redirect target.

## 0.7.0

### Minor Changes

- [#1991](https://github.com/honojs/middleware/pull/1991) [`4d78c0b464cd79e6c1549745c3f4a8b86fbea001`](https://github.com/honojs/middleware/commit/4d78c0b464cd79e6c1549745c3f4a8b86fbea001) Thanks [@nkfr26](https://github.com/nkfr26)! - feat(inertia): add an option to override `page.url`

  `c.render(component, props, options)` now accepts an optional third argument
  `options?: RenderOptions` with a `url` field. Overrides `page.url`. It is primarily
  used to prevent incorrect URLs when using no-referrer, origin, or strict-origin.

  ```ts
  app.post('/users', (c) => c.render('Users/New', {}, { url: '/users/new' }))
  ```

- [#1991](https://github.com/honojs/middleware/pull/1991) [`4d78c0b464cd79e6c1549745c3f4a8b86fbea001`](https://github.com/honojs/middleware/commit/4d78c0b464cd79e6c1549745c3f4a8b86fbea001) Thanks [@nkfr26](https://github.com/nkfr26)! - fix(inertia): use the Referer for non-GET requests to keep the original URL

  **Behavior change**: For non-GET requests, `page.url` previously used
  `c.req.url` (e.g. the POST target). It now uses the `Referer` header
  (falling back to `c.req.url` when unavailable). If you were relying on
  the old value, pass the explicit `options.url` instead.

## 0.6.0

### Minor Changes

- [#1934](https://github.com/honojs/middleware/pull/1934) [`35682a73136e7483bfd22e14659e9a307155f296`](https://github.com/honojs/middleware/commit/35682a73136e7483bfd22e14659e9a307155f296) Thanks [@ashunar0](https://github.com/ashunar0)! - feat(inertia): add infinite scroll with `scroll()`

  Adds a `scroll()` helper that wraps a paginated page payload with the metadata
  the Inertia client's `<InfiniteScroll>` adapter needs to keep loading more items
  as the user scrolls:

  ```ts
  users: scroll({
    data: await db.users.page(currentPage),
    currentPage,
    lastPage: 10,
    pageName: 'users_page',
    matchOn: 'id',
  })
  ```

  The value travels as-is; the renderer emits `page.scrollProps[key] = {
  previousPage, nextPage, currentPage, pageName }` on every response and opts the
  prop into the merge protocol — defaulting to `append`, switched to `prepend`
  when the client sends `X-Inertia-Infinite-Scroll-Merge-Intent: prepend`. The
  optional `matchOn` is forwarded as `page.matchPropsOn` for client-side dedupe.
  Mirrors `Inertia::scroll(...)` in inertia-laravel 3.x.

## 0.5.0

### Minor Changes

- [#1932](https://github.com/honojs/middleware/pull/1932) [`5318463bd4be3b6c7abb6f5c46a61bd1d5b36ca6`](https://github.com/honojs/middleware/commit/5318463bd4be3b6c7abb6f5c46a61bd1d5b36ca6) Thanks [@ashunar0](https://github.com/ashunar0)! - feat(inertia): add merge props with `merge()`, `prepend()`, and `deepMerge()`

  Adds three helpers that mark a prop for client-side combination on the
  **next partial reload**, instead of the default replace behavior:
  - `merge(data, { matchOn? })` — appends array items / shallow-spreads object keys.
  - `prepend(data, { matchOn? })` — same as `merge()` but inserts at the start.
  - `deepMerge(data, { matchOn? })` — recurses into nested arrays/objects (use for
    wrapper-shaped paginated props like `{ data: [...], meta: {...} }`).

  The value travels as-is; the renderer advertises which keys to combine via the
  new `page.mergeProps` / `page.prependProps` / `page.deepMergeProps` arrays and
  emits dot-paths on `page.matchPropsOn` for the client's dedupe logic.

  ```ts
  import { deepMerge, inertia, merge, prepend } from '@hono/inertia'

  app.use(inertia())

  app.get('/feed', (c) =>
    c.render('Feed', {
      posts: merge(await db.posts.page(n), { matchOn: 'id' }),
      notifications: prepend(await fetchNotifications(), { matchOn: 'id' }),
      conversations: deepMerge(
        { data: await db.messages.page(n), meta: { nextCursor } },
        { matchOn: 'data.id' }
      ),
    })
  )
  ```

  The merge metadata is emitted on every response (initial + partial) so the
  client knows which keys to combine on the next partial reload. Full page visits
  always replace props entirely.

## 0.4.0

### Minor Changes

- [#1911](https://github.com/honojs/middleware/pull/1911) [`c5758a6e4b3ca44c8c03a06effc2e6c7134e4d25`](https://github.com/honojs/middleware/commit/c5758a6e4b3ca44c8c03a06effc2e6c7134e4d25) Thanks [@{](https://github.com/{)! - feat(inertia): add deferred props with `defer()`

  Adds a `defer(resolver, group?)` helper that defers a prop until after the
  initial render. On the initial response the resolver is skipped and the
  prop key is advertised via `page.deferredProps[group]`; the Inertia client
  then issues one partial reload per group, at which point the resolver runs
  and the value is sent down.

  ```ts
  import { defer, inertia } from '@hono/inertia'

  app.use(inertia())

  app.get('/', (c) =>
    c.render('Dashboard', {
   id: 1 },                       // sent on initial response
      posts: defer(() => fetchPosts()),      // fetched after mount
      stats: defer(() => fetchStats(), 'secondary'),
    }),
  )
  ```

  Multiple deferred props that share a group are fetched together. The
  default group is `"default"`.

## 0.3.0

### Minor Changes

- [#1904](https://github.com/honojs/middleware/pull/1904) [`a1334f21e77cea7db953825d35f58c271aa7b9fb`](https://github.com/honojs/middleware/commit/a1334f21e77cea7db953825d35f58c271aa7b9fb) Thanks [@ashunar0](https://github.com/ashunar0)! - add server-side support for [Inertia.js partial reloads](https://inertiajs.com/partial-reloads). Honors the `X-Inertia-Partial-Component`, `X-Inertia-Partial-Data` (only), and `X-Inertia-Partial-Except` headers, and accepts function-valued props (`() => T | Promise<T>`) that are evaluated lazily — function props excluded from a partial reload are never invoked, so heavy data fetching can be skipped.

## 0.2.0

### Minor Changes

- [#1869](https://github.com/honojs/middleware/pull/1869) [`a42b19d2d9c6c2c549b0a6d44a4541429ec3d100`](https://github.com/honojs/middleware/commit/a42b19d2d9c6c2c549b0a6d44a4541429ec3d100) Thanks [@adwd](https://github.com/adwd)! - feat(inertia): return props for JSON requests

## 0.1.0

### Minor Changes

- [#1867](https://github.com/honojs/middleware/pull/1867) [`370af84db39a5e85767f14c8edf1969fe7b4d377`](https://github.com/honojs/middleware/commit/370af84db39a5e85767f14c8edf1969fe7b4d377) Thanks [@yusukebe](https://github.com/yusukebe)! - Add `@hono/inertia`: an [Inertia.js](https://inertiajs.com) adapter middleware for Hono. Wire up `c.render(component, props)` to speak the full Inertia protocol (JSON page objects for in-app navigation, full HTML for initial loads, `409` redirects on asset version mismatch). Framework agnostic via the `rootView` option, with a bundled `@hono/inertia/vite` plugin that generates a typed `pages.gen.ts` for end-to-end type safety on `c.render`.
