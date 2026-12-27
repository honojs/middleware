import type { Context } from 'hono'
import { getCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'

// When the user denies access, the provider redirects back with an `error` instead of a `code`
// (RFC 6749 4.1.2.1). Starting the flow again would send the user back to the provider forever.
export function checkAuthorizationError(c: Context): void {
  const error = c.req.query('error')
  const state = c.req.query('state')

  // The state shows that the error answers a flow started here
  if (error && state && state === getCookie(c, 'state')) {
    throw new HTTPException(400, { message: c.req.query('error_description') ?? error })
  }
}
