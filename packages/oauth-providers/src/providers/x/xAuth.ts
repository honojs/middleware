import type { MiddlewareHandler } from 'hono'
import { env } from 'hono/adapter'
import { getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'

import { checkAuthorizationError } from '../../utils/checkAuthorizationError'
import { getCodeChallenge } from '../../utils/getCodeChallenge'
import { getRandomState } from '../../utils/getRandomState'
import { AuthFlow } from './authFlow'
import type { XFields, XScopes } from './types'

export function xAuth(options: {
  scope: XScopes[]
  fields?: XFields[]
  client_id?: string
  client_secret?: string
  redirect_uri?: string
  state?: string
}): MiddlewareHandler {
  return async (c, next) => {
    // Generate encoded "keys"
    const newState = options.state || getRandomState()
    const challenge = await getCodeChallenge()

    const auth = new AuthFlow({
      client_id: options.client_id || (env(c).X_ID as string),
      client_secret: options.client_secret || (env(c).X_SECRET as string),
      redirect_uri: options.redirect_uri || c.req.url.split('?')[0],
      scope: options.scope,
      fields: options.fields,
      state: newState,
      codeVerifier: getCookie(c, 'code-verifier') || challenge.codeVerifier,
      codeChallenge: challenge.codeChallenge,
      code: c.req.query('code'),
    })

    // Redirect to login dialog
    if (!auth.code) {
      checkAuthorizationError(c)

      setCookie(c, 'state', newState, {
        maxAge: 60 * 10,
        httpOnly: true,
        path: '/',
        secure: true,
        sameSite: 'Lax',
      })
      setCookie(c, 'code-verifier', challenge.codeVerifier, {
        maxAge: 60 * 10,
        httpOnly: true,
        path: '/',
        secure: true,
        sameSite: 'Lax',
      })
      return c.redirect(auth.redirect())
    }

    // Avoid CSRF attack by checking state
    if (auth.code) {
      const storedState = getCookie(c, 'state')
      const state = c.req.query('state')
      if (!storedState || !state || state !== storedState) {
        throw new HTTPException(401)
      }
    }

    // Retrieve user data from x
    await auth.getUserData()

    // Set return info
    c.set('token', auth.token)
    c.set('refresh-token', auth.refresh_token)
    c.set('user-x', auth.user)
    c.set('granted-scopes', auth.granted_scopes)

    await next()
  }
}
