import type { MiddlewareHandler } from 'hono'
import { env } from 'hono/adapter'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'

import { checkAuthorizationError } from '../../utils/checkAuthorizationError'
import { getCodeChallenge } from '../../utils/getCodeChallenge'
import { getRandomState } from '../../utils/getRandomState'
import { AuthFlow } from './authFlow'
import type { AnyOAuthProvider } from './types'

export function anyoauthAuth(options: {
  client_id?: string
  client_secret?: string
  provider?: AnyOAuthProvider
  state?: string
  redirect_uri?: string
}): MiddlewareHandler {
  return async (c, next) => {
    const newState = options.state ?? getRandomState()
    const challenge = await getCodeChallenge()
    const { ANYOAUTH_ID, ANYOAUTH_SECRET } = env<{
      ANYOAUTH_ID?: string
      ANYOAUTH_SECRET?: string
    }>(c)

    // Create new Auth instance
    const auth = new AuthFlow({
      client_id: options.client_id ?? (ANYOAUTH_ID as string),
      client_secret: options.client_secret ?? (ANYOAUTH_SECRET as string),
      provider: options.provider ?? 'google',
      redirect_uri: options.redirect_uri ?? c.req.url.split('?')[0],
      state: newState,
      codeVerifier: getCookie(c, 'code-verifier') ?? challenge.codeVerifier,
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
    const storedState = getCookie(c, 'state')
    const state = c.req.query('state')
    if (!storedState || !state || state !== storedState) {
      throw new HTTPException(401)
    }

    deleteCookie(c, 'state', { path: '/' })
    deleteCookie(c, 'code-verifier', { path: '/' })

    // Retrieve user data from AnyOAuth
    await auth.getUserData()

    // Set return info
    c.set('token', auth.token)
    if (auth.refresh_token) {
      c.set('refresh-token', auth.refresh_token)
    }
    c.set('user-anyoauth', auth.user)
    c.set('granted-scopes', auth.granted_scopes)

    await next()
  }
}
