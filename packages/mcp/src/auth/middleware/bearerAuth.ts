import type { Context, MiddlewareHandler } from 'hono'
import { bearerAuth as bearerAuthMiddleware } from 'hono/bearer-auth'

const challenge = (c: Context, error?: string) => {
  const metadataUrl = `${new URL(c.req.url).origin}/.well-known/oauth-protected-resource`
  return `Bearer ${error ? `error="${error}", ` : ''}resource_metadata="${metadataUrl}"`
}

export const bearerAuth = (
  options: Parameters<typeof bearerAuthMiddleware>[0]
): MiddlewareHandler =>
  bearerAuthMiddleware({
    noAuthenticationHeader: {
      // RFC 6750 section 3.1: no error code when the request has no token
      wwwAuthenticateHeader: (c) => challenge(c),
    },
    invalidAuthenticationHeader: {
      wwwAuthenticateHeader: (c) => challenge(c, 'invalid_request'),
    },
    invalidToken: {
      wwwAuthenticateHeader: (c) => challenge(c, 'invalid_token'),
    },
    ...options,
  })
