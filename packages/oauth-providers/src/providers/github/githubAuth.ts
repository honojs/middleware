import type { MiddlewareHandler } from 'hono'
import { env } from 'hono/adapter'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'

import { getCodeChallenge } from '../../utils/getCodeChallenge'
import { getRandomState } from '../../utils/getRandomState'
import { AuthFlow } from './authFlow'
import type { GitHubScope } from './types'

const verifierCookieName = 'github-code-verifier'
const authCookieOptions = {
  maxAge: 60 * 10,
  httpOnly: true,
  path: '/',
  secure: true,
  sameSite: 'Lax',
} as const

export function githubAuth(options: {
  client_id?: string
  client_secret?: string
  scope?: GitHubScope[]
  oauthApp?: boolean
  redirect_uri?: string
  pkce?: boolean
}): MiddlewareHandler {
  return async (c, next) => {
    const newState = getRandomState()
    const code = c.req.query('code')
    let codeVerifier: string | undefined

    if (code) {
      const storedState = getCookie(c, 'state')
      const state = c.req.query('state')
      if (!storedState || !state || state !== storedState) {
        throw new HTTPException(401)
      }

      if (options.pkce) {
        codeVerifier = deleteCookie(c, verifierCookieName, authCookieOptions)
        if (!codeVerifier) {
          throw new HTTPException(401)
        }
      }
    }

    const auth = new AuthFlow({
      client_id: options.client_id || (env(c).GITHUB_ID as string),
      client_secret: options.client_secret || (env(c).GITHUB_SECRET as string),
      scope: options.scope,
      state: newState,
      oauthApp: options.oauthApp || false,
      code,
      codeVerifier,
    })

    // Redirect to login dialog
    if (!code) {
      const challenge = options.pkce ? await getCodeChallenge() : undefined
      setCookie(c, 'state', newState, authCookieOptions)
      if (challenge) {
        setCookie(c, verifierCookieName, challenge.codeVerifier, authCookieOptions)
      }

      // OAuth apps can't have multiple callback URLs, but GitHub Apps can.
      // As such, we want to make sure we call back to the same location
      // for GitHub apps and not the first configured callbackURL in the app config.
      return c.redirect(
        auth
          .redirect(challenge?.codeChallenge)
          .concat(options.oauthApp ? '' : `&redirect_uri=${options.redirect_uri || c.req.url}`)
      )
    }

    // Retrieve user data from github
    await auth.getUserData()

    // Set return info
    c.set('token', auth.token)
    c.set('refresh-token', auth.refresh_token)
    c.set('user-github', auth.user)
    c.set('granted-scopes', auth.granted_scopes)

    await next()
  }
}
