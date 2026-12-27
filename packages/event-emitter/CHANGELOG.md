# @hono/event-emitter

## 2.0.3

### Patch Changes

- [#2411](https://github.com/honojs/middleware/pull/2411) [`a7b794c`](https://github.com/honojs/middleware/commit/a7b794cfd41c5e30c88d94f2eeda4f0c5e512faf) Thanks [@loocnguyn](https://github.com/loocnguyn)! - Call the initial handlers of events whose key is a symbol

## 2.0.2

### Patch Changes

- [#2389](https://github.com/honojs/middleware/pull/2389) [`c29d7ba`](https://github.com/honojs/middleware/commit/c29d7bab5fa1832eed2ed2329d67c87cba0f655f) Thanks [@acolasso](https://github.com/acolasso)! - Do not throw when `on()` receives a handler that is already registered and the `maxHandlers` limit is reached

## 2.0.1

### Patch Changes

- [#2294](https://github.com/honojs/middleware/pull/2294) [`c8b72cc`](https://github.com/honojs/middleware/commit/c8b72cc2214657bff82315f211c717941ebd5b6a) Thanks [@Mohith-Kumar28](https://github.com/Mohith-Kumar28)! - `createEmitter` and `emitter` now copy the handler arrays they are given. Previously `on()` pushed into the caller's arrays, so the handlers object changed and emitters created from the same object shared handlers.

## 2.0.0

### Major Changes

- [#649](https://github.com/honojs/middleware/pull/649) [`0b6d821c110ff6ac71846cdd7ffad6e36050b4e7`](https://github.com/honojs/middleware/commit/0b6d821c110ff6ac71846cdd7ffad6e36050b4e7) Thanks [@DavidHavl](https://github.com/DavidHavl)! - ### Added:
  - New `emitAsync` method to the EventEmitter to enable invoking asynchronous handlers.
  - Added prevention for potential memory leak when adding handlers inside of middleware via `on` method.
  - Introduced new option of EventEmitter `maxHandlers` that limits number of handlers that can be added to a single event.
  - Significantly improved documentation.

  ### Changed:
  - Moved context parameter to the first position in the `emit` method.

## 1.0.0

### Major Changes

- [#615](https://github.com/honojs/middleware/pull/615) [`53b4f331906f3da57da81e87d461889d0aff5cb4`](https://github.com/honojs/middleware/commit/53b4f331906f3da57da81e87d461889d0aff5cb4) Thanks [@DavidHavl](https://github.com/DavidHavl)! - Full release of Event Emitter middleware for Hono
