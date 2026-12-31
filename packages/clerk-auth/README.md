# Clerk middleware for Hono

[![codecov](https://codecov.io/github/honojs/middleware/graph/badge.svg?flag=clerk-auth)](https://codecov.io/github/honojs/middleware)

This is a [Clerk](https://clerk.com) third-party middleware for [Hono](https://github.com/honojs/hono).

This middleware can be used to inject the active Clerk session into the request context.

## Official Clerk support

Clerk now maintains the official Hono SDK, [`@clerk/hono`](https://www.npmjs.com/package/@clerk/hono). For a new app, follow the [Clerk Hono quickstart](https://clerk.com/docs/hono/getting-started/quickstart). The instructions below remain available for apps using `@hono/clerk-auth`.

Thank you to the Hono community for maintaining [`@hono/clerk-auth`](https://github.com/honojs/middleware/tree/main/packages/clerk-auth), which has connected Clerk and Hono since 2023. There is no need to migrate immediately; Clerk will continue to backport security patches to `@hono/clerk-auth` until its next major release.

To switch an existing app to `@clerk/hono`, install the new package and remove the old one:

```sh
npm install @clerk/hono
npm uninstall @hono/clerk-auth
```

Then change imports from `@hono/clerk-auth` to `@clerk/hono`. If you use the `ClerkAuthVariables` type, rename it to `ClerkHonoVariables`.

## Installation

```plain
npm i hono @hono/clerk-auth
```

## Configuration

Before starting using the middleware you must set the following environment variables:

```plain
CLERK_SECRET_KEY=<You-secret-key>
CLERK_PUBLISHABLE_KEY=<Your-publishable-key>
```

## How to Use

```ts
import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { Hono } from 'hono'

const app = new Hono()

app.use('*', clerkMiddleware())
app.get('/', (c) => {
  const { userId } = getAuth(c)

  if (!userId) {
    return c.json({
      message: 'You are not logged in.',
    })
  }

  return c.json({
    message: 'You are logged in!',
    userId,
  })
})

export default app
```

## Accessing instance of Backend API client

```ts
import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { Hono } from 'hono'

const app = new Hono()

app.use('*', clerkMiddleware())
app.get('/', async (c) => {
  const clerkClient = c.get('clerk')

  try {
    const user = await clerkClient.users.getUser('user_id_....')

    return c.json({
      user,
    })
  } catch (e) {
    return c.json(
      {
        message: 'User not found.',
      },
      404
    )
  }
})

export default app
```

## Using `acceptsToken` to verify other types of token

`acceptsToken` is an option of `getAuth()`, not of `clerkMiddleware()`: the middleware options omit it (`Omit<AuthenticateRequestOptions, 'acceptsToken'>`) and the middleware authenticates with `acceptsToken: 'any'` internally. To verify a specific token type — `session_token` (the default), `api_key`, `oauth_token`, or `machine_token` — pass it to `getAuth()` as a single value, an array of values, or `'any'`. For example, to accept OAuth tokens, use `getAuth(c, { acceptsToken: 'oauth_token' })`.

```ts
import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { Hono } from 'hono'

const app = new Hono()

app.use('*', clerkMiddleware())
app.get('/', (c) => {
  const { userId } = getAuth(c, { acceptsToken: 'api_key' })

  if (!userId) {
    return c.json({
      message: 'You are not logged in.',
    })
  }

  return c.json({
    message: 'You are logged in!',
    userId,
  })
})

export default app
```

## Author

Vaggelis Yfantis <https://github.com/octoper>
