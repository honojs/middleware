import type { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js'
import { InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js'
import type {
  AuthorizationParams,
  OAuthServerProvider,
} from '@modelcontextprotocol/sdk/server/auth/provider.js'
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js'
import type {
  OAuthClientInformationFull,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js'
import type { Context } from 'hono'
import { Hono } from 'hono'
import { authorizeHandler } from './authorize'

describe('Authorization Handler', () => {
  // Mock client data
  const validClient: OAuthClientInformationFull = {
    client_id: 'valid-client',
    client_secret: 'valid-secret',
    redirect_uris: ['https://example.com/callback'],
    scope: 'profile email',
  }

  const multiRedirectClient: OAuthClientInformationFull = {
    client_id: 'multi-redirect-client',
    client_secret: 'valid-secret',
    redirect_uris: ['https://example.com/callback1', 'https://example.com/callback2'],
    scope: 'profile email',
  }

  const loopbackClient: OAuthClientInformationFull = {
    client_id: 'loopback-client',
    client_secret: 'valid-secret',
    redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
    scope: 'profile email',
  }

  // Mock client store
  const mockClientStore: OAuthRegisteredClientsStore = {
    async getClient(clientId: string): Promise<OAuthClientInformationFull | undefined> {
      if (clientId === 'valid-client') {
        return validClient
      } else if (clientId === 'multi-redirect-client') {
        return multiRedirectClient
      } else if (clientId === 'loopback-client') {
        return loopbackClient
      }
      return undefined
    },
  }

  // Mock provider
  const mockProvider: OAuthServerProvider = {
    clientsStore: mockClientStore,

    async authorize(
      _client: OAuthClientInformationFull,
      params: AuthorizationParams,
      ctx: Context
    ): Promise<void> {
      // Mock implementation - redirects to redirectUri with code and state
      const redirectUrl = new URL(params.redirectUri)
      redirectUrl.searchParams.set('code', 'mock_auth_code')
      if (params.state) {
        redirectUrl.searchParams.set('state', params.state)
      }
      ctx.res = ctx.redirect(redirectUrl.toString())
    },

    async challengeForAuthorizationCode(): Promise<string> {
      return 'mock_challenge'
    },

    async exchangeAuthorizationCode(): Promise<OAuthTokens> {
      return {
        access_token: 'mock_access_token',
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: 'mock_refresh_token',
      }
    },

    async exchangeRefreshToken(): Promise<OAuthTokens> {
      return {
        access_token: 'new_mock_access_token',
        token_type: 'bearer',
        expires_in: 3600,
        refresh_token: 'new_mock_refresh_token',
      }
    },

    async verifyAccessToken(token: string): Promise<AuthInfo> {
      if (token === 'valid_token') {
        return {
          token,
          clientId: 'valid-client',
          scopes: ['read', 'write'],
          expiresAt: Date.now() / 1000 + 3600,
        }
      }
      throw new InvalidTokenError('Token is invalid or expired')
    },

    async revokeToken(): Promise<void> {
      // Do nothing in mock
    },
  }

  // Setup hono app with handler
  let app: Hono

  beforeEach(() => {
    app = new Hono()
    app.on(['GET', 'POST'], '/authorize', authorizeHandler(mockProvider))
  })

  describe('HTTP method validation', () => {
    it('rejects non-GET/POST methods', async () => {
      const response = await app.request('/authorize', {
        method: 'PUT',
        body: JSON.stringify({ client_id: 'valid-client' }),
      })

      expect(response.status).toBe(404) // Method not found response from handler
    })
  })

  describe('Client validation', () => {
    it('requires client_id parameter', async () => {
      const response = await app.request('/authorize')

      expect(response.status).toBe(400)
      expect(await response.text()).toContain('client_id')
    })

    it('validates that client exists', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'nonexistent-client')
      const response = await app.request(url)

      expect(response.status).toBe(400)
    })
  })

  describe('Redirect URI validation', () => {
    it('uses the only redirect_uri if client has just one and none provided', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.origin + location.pathname).toBe('https://example.com/callback')
    })

    it('requires redirect_uri if client has multiple', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'multi-redirect-client')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      const response = await app.request(url)

      expect(response.status).toBe(400)
    })

    it('validates redirect_uri against client registered URIs', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://malicious.com/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      const response = await app.request(url)

      expect(response.status).toBe(400)
    })

    it('accepts valid redirect_uri that client registered with', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.origin + location.pathname).toBe('https://example.com/callback')
    })

    it('accepts localhost redirect_uri with different port per RFC 8252', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'loopback-client')
      url.searchParams.set('redirect_uri', 'http://localhost:58621/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.origin + location.pathname).toBe('http://localhost:58621/callback')
    })

    it('accepts 127.0.0.1 redirect_uri with different port per RFC 8252', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'loopback-client')
      url.searchParams.set('redirect_uri', 'http://127.0.0.1:9999/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.origin + location.pathname).toBe('http://127.0.0.1:9999/callback')
    })

    it('rejects loopback redirect_uri with different path', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'loopback-client')
      url.searchParams.set('redirect_uri', 'http://localhost:58621/evil')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      const response = await app.request(url)

      expect(response.status).toBe(400)
    })

    it('rejects loopback redirect_uri with different query string', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'loopback-client')
      url.searchParams.set('redirect_uri', 'http://localhost:58621/callback?extra=param')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      const response = await app.request(url)

      expect(response.status).toBe(400)
    })

    it('does not apply loopback port matching to non-loopback URIs', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com:9999/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      const response = await app.request(url)

      expect(response.status).toBe(400)
    })
  })

  describe('Authorization request validation', () => {
    it('requires response_type=code', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com/callback')
      url.searchParams.set('response_type', 'token') // invalid - we only support code flow
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.searchParams.get('error')).toBe('invalid_request')
    })

    it('requires code_challenge parameter', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge_method', 'S256')
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.searchParams.get('error')).toBe('invalid_request')
    })

    it('requires code_challenge_method=S256', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'plain') // Only S256 is supported
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.searchParams.get('error')).toBe('invalid_request')
    })

    it('preserves state on error redirect when response_type is invalid per RFC 6749', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com/callback')
      url.searchParams.set('response_type', 'token')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      url.searchParams.set('state', 'csrf-state-123')
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const locationHeader = response.headers.get('location')
      expect(locationHeader).toBeTruthy()
      const location = new URL(locationHeader ?? '')
      expect(location.searchParams.get('error')).toBe('invalid_request')
      expect(location.searchParams.get('state')).toBe('csrf-state-123')
    })

    it('preserves state on error redirect when code_challenge is missing', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge_method', 'S256')
      url.searchParams.set('state', 'csrf-state-456')
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const locationHeader = response.headers.get('location')
      expect(locationHeader).toBeTruthy()
      const location = new URL(locationHeader ?? '')
      expect(location.searchParams.get('error')).toBe('invalid_request')
      expect(location.searchParams.get('state')).toBe('csrf-state-456')
    })

    it('preserves state on POST error redirect and ignores non-string state', async () => {
      const validStateRes = await app.request('/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: 'valid-client',
          redirect_uri: 'https://example.com/callback',
          response_type: 'token',
          state: 'post-csrf-state',
        }),
      })

      expect(validStateRes.status).toBe(302)
      const validLocationHeader = validStateRes.headers.get('location')
      expect(validLocationHeader).toBeTruthy()
      const validLocation = new URL(validLocationHeader ?? '')
      expect(validLocation.searchParams.get('error')).toBe('invalid_request')
      expect(validLocation.searchParams.get('state')).toBe('post-csrf-state')

      const nonStringStateRes = await app.request('/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: 'valid-client',
          redirect_uri: 'https://example.com/callback',
          response_type: 'token',
          state: 12345,
        }),
      })

      expect(nonStringStateRes.status).toBe(302)
      const nonStringLocationHeader = nonStringStateRes.headers.get('location')
      expect(nonStringLocationHeader).toBeTruthy()
      const nonStringLocation = new URL(nonStringLocationHeader ?? '')
      expect(nonStringLocation.searchParams.get('error')).toBe('invalid_request')
      expect(nonStringLocation.searchParams.has('state')).toBe(false)
    })
  })

  describe('Scope validation', () => {
    it('validates requested scopes against client registered scopes', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      url.searchParams.set('scope', 'profile email admin') // 'admin' not in client scopes
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.searchParams.get('error')).toBe('invalid_scope')
    })

    it('accepts valid scopes subset', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      url.searchParams.set('scope', 'profile') // subset of client scopes
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.searchParams.has('code')).toBe(true)
    })
  })

  describe('Resource parameter validation', () => {
    it('propagates resource parameter', async () => {
      const mockProviderWithResource = vi.spyOn(mockProvider, 'authorize')

      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      url.searchParams.set('resource', 'https://api.example.com/resource')
      const response = await app.request(url)

      expect(response.status).toBe(302)
      expect(mockProviderWithResource).toHaveBeenCalledWith(
        validClient,
        expect.objectContaining({
          resource: new URL('https://api.example.com/resource'),
          redirectUri: 'https://example.com/callback',
          codeChallenge: 'challenge123',
        }),
        expect.any(Object)
      )
    })
  })

  describe('Successful authorization', () => {
    it('handles successful authorization with all parameters', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      url.searchParams.set('scope', 'profile email')
      url.searchParams.set('state', 'xyz789')
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.origin + location.pathname).toBe('https://example.com/callback')
      expect(location.searchParams.get('code')).toBe('mock_auth_code')
      expect(location.searchParams.get('state')).toBe('xyz789')
    })

    it('preserves state parameter in response', async () => {
      const url = new URL('/authorize', 'https://example.com')
      url.searchParams.set('client_id', 'valid-client')
      url.searchParams.set('redirect_uri', 'https://example.com/callback')
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('code_challenge', 'challenge123')
      url.searchParams.set('code_challenge_method', 'S256')
      url.searchParams.set('state', 'state-value-123')
      const response = await app.request(url)

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.searchParams.get('state')).toBe('state-value-123')
    })

    it.each([
      ['form', undefined],
      ['JSON', 'application/json; charset=utf-8'],
      ['case-insensitive JSON', 'Application/JSON; charset=utf-8'],
    ])('handles POST requests with a %s body the same as GET', async (_name, contentType) => {
      const params = {
        client_id: 'valid-client',
        redirect_uri: 'https://example.com/callback',
        response_type: 'code',
        code_challenge: 'challenge123',
        code_challenge_method: 'S256',
      }
      const response = await app.request('/authorize', {
        method: 'POST',
        body: contentType ? JSON.stringify(params) : new URLSearchParams(params),
        headers: contentType ? { 'Content-Type': contentType } : {},
      })

      expect(response.status).toBe(302)
      const location = new URL(response.headers.get('location')!)
      expect(location.searchParams.has('code')).toBe(true)
    })
  })
})
