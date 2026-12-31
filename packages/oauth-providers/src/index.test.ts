import { Hono } from 'hono'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import {
  anyOAuthCodeError,
  anyOAuthProfileError,
  anyOAuthRejectedCode,
  anyOAuthToken,
  anyOAuthUser,
  discordCodeError,
  discordRefreshToken,
  discordRefreshTokenError,
  discordToken,
  discordUser,
  dummyCode,
  dummyToken,
  facebookCodeError,
  facebookUser,
  githubCodeError,
  githubToken,
  githubUser,
  googleCodeError,
  googleUser,
  handlers,
  linkedInCodeError,
  linkedInToken,
  linkedInUser,
  msentraCodeError,
  msentraRefreshToken,
  msentraToken,
  msentraUser,
  openStreetMapCodeError,
  openStreetMapRejectedCode,
  openStreetMapRevokeTokenError,
  openStreetMapToken,
  openStreetMapUser,
  openStreetMapUserError,
  xCodeError,
  xRefreshToken,
  xRefreshTokenError,
  xRevokeTokenError,
  xToken,
  xUser,
  twitchCodeError,
  twitchRefreshToken,
  twitchRefreshTokenError,
  twitchRevokeTokenError,
  twitchToken,
  twitchTokenError,
  twitchUser,
  twitchValidateSuccess,
  twitchValidateError,
} from '../mocks'
import type { AnyOAuthProvider, AnyOAuthUser } from './providers/anyoauth'
import { anyoauthAuth } from './providers/anyoauth'
import type { DiscordUser } from './providers/discord'
import {
  discordAuth,
  refreshToken as discordRefresh,
  revokeToken as discordRevoke,
} from './providers/discord'
import { facebookAuth } from './providers/facebook'
import type { FacebookUser } from './providers/facebook'
import { githubAuth } from './providers/github'
import type { GitHubUser } from './providers/github'
import { googleAuth } from './providers/google'
import type { GoogleUser } from './providers/google'
import { linkedinAuth } from './providers/linkedin'
import type { LinkedInUser } from './providers/linkedin'
import type { MSEntraUser } from './providers/msentra'
import { msentraAuth, refreshToken as msentraRefresh } from './providers/msentra'
import type { OpenStreetMapUser } from './providers/openstreetmap'
import { openstreetmapAuth, revokeToken as openstreetmapRevoke } from './providers/openstreetmap'
import type { TwitchUser } from './providers/twitch'
import {
  twitchAuth,
  refreshToken as twitchRefresh,
  revokeToken as twitchRevoke,
  validateToken as twitchValidate,
} from './providers/twitch'
import type { XUser } from './providers/x'
import { refreshToken, revokeToken, xAuth } from './providers/x'
import type { Token } from './types'

const server = setupServer(...handlers)

const client_id = '1jsdsldjkssd-4343dsasdsd34ghhn4-dummyid'
const client_secret = 'SDJS943hS_jj45dummysecret'

describe('OAuth Middleware', () => {
  const app = new Hono()

  // Google
  app.use(
    '/google',
    googleAuth({
      client_id,
      client_secret,
      scope: ['openid', 'email', 'profile'],
    })
  )
  app.use('/google-custom-redirect', (c, next) => {
    return googleAuth({
      client_id,
      client_secret,
      scope: ['openid', 'email', 'profile'],
      redirect_uri: 'http://localhost:3000/google',
    })(c, next)
  })
  app.use('/google-custom-params', (c, next) => {
    return googleAuth({
      client_id,
      client_secret,
      scope: ['openid', 'email', 'profile'],
      redirect_uri: 'http://localhost:3000/google',
      login_hint: 'test-login-hint',
      prompt: 'select_account',
      state: 'test-state',
      access_type: 'offline',
    })(c, next)
  })
  app.get('/google', (c) => {
    const user = c.get('user-google')
    const token = c.get('token')
    const grantedScopes = c.get('granted-scopes')
    const refreshToken = c.get('refresh-token')

    return c.json({
      user,
      token,
      grantedScopes,
      refreshToken,
    })
  })

  // Facebook
  app.use(
    '/facebook',
    facebookAuth({
      client_id,
      client_secret,
      scope: ['email', 'public_profile'],
      fields: [
        'email',
        'id',
        'first_name',
        'last_name',
        'middle_name',
        'name',
        'picture',
        'short_name',
      ],
    })
  )
  app.use('/facebook-custom-redirect', (c, next) =>
    facebookAuth({
      client_id,
      client_secret,
      scope: [],
      fields: [],
      redirect_uri: 'http://localhost:3000/facebook',
    })(c, next)
  )
  app.get('/facebook', (c) => {
    const user = c.get('user-facebook')
    const token = c.get('token')
    const grantedScopes = c.get('granted-scopes')

    return c.json({
      user,
      token,
      grantedScopes,
    })
  })

  // Github
  app.use(
    '/github/app',
    githubAuth({
      client_id,
      client_secret,
    })
  )
  app.use('/github/app-custom-redirect', (c, next) =>
    githubAuth({
      client_id,
      client_secret,
      redirect_uri: 'http://localhost:3000/github/app',
    })(c, next)
  )
  app.get('/github/app', (c) => {
    const token = c.get('token')
    const refreshToken = c.get('refresh-token')
    const user = c.get('user-github')
    const grantedScopes = c.get('granted-scopes')

    return c.json({
      token,
      refreshToken,
      user,
      grantedScopes,
    })
  })
  app.use(
    '/github/oauth-app',
    githubAuth({
      client_id,
      client_secret,
      scope: ['public_repo', 'read:user', 'user', 'user:email', 'user:follow'],
      oauthApp: true,
    })
  )
  app.get('/github/oauth-app', (c) => {
    const token = c.get('token')
    const user = c.get('user-github')
    const grantedScopes = c.get('granted-scopes')

    return c.json({
      user,
      token,
      grantedScopes,
    })
  })

  // LinkedIn
  app.use(
    '/linkedin',
    linkedinAuth({
      client_id,
      client_secret,
      scope: ['email', 'openid', 'profile'],
    })
  )
  app.use('/linkedin-custom-redirect', (c, next) =>
    linkedinAuth({
      client_id,
      client_secret,
      scope: ['email', 'openid', 'profile'],
      redirect_uri: 'http://localhost:3000/linkedin',
    })(c, next)
  )
  app.get('/linkedin', (c) => {
    const token = c.get('token')
    const refreshToken = c.get('refresh-token')
    const user = c.get('user-linkedin')
    const grantedScopes = c.get('granted-scopes')

    return c.json({
      token,
      refreshToken,
      grantedScopes,
      user,
    })
  })

  // X
  app.use(
    '/x',
    xAuth({
      client_id,
      client_secret,
      scope: [
        'tweet.read',
        'users.read',
        'users.email',
        'follows.read',
        'follows.write',
        'offline.access',
        'dm.read',
        'dm.write',
        'media.write',
      ],
      fields: [
        'confirmed_email',
        'connection_status',
        'created_at',
        'description',
        'entities',
        'is_identity_verified',
        'location',
        'most_recent_tweet_id',
        'parody',
        'pinned_tweet_id',
        'profile_banner_url',
        'profile_image_url',
        'protected',
        'public_metrics',
        'receives_your_dm',
        'subscribes_to_you',
        'subscription',
        'subscription_type',
        'url',
        'verified',
        'verified_followers_count',
        'verified_type',
        'withheld',
      ],
    })
  )
  app.use('/x-custom-redirect', (c, next) =>
    xAuth({
      client_id,
      client_secret,
      scope: [],
      fields: [],
      redirect_uri: 'http://localhost:3000/x',
    })(c, next)
  )
  app.get('/x', (c) => {
    const token = c.get('token')
    const refreshToken = c.get('refresh-token')
    const user = c.get('user-x')
    const grantedScopes = c.get('granted-scopes')

    return c.json({
      token,
      refreshToken,
      grantedScopes,
      user,
    })
  })
  app.get('x/refresh', async (c) => {
    const response = await refreshToken(
      client_id,
      client_secret,
      'MzJvY0QyNmNzWUtBU3BUelpOU1NLdXFOd05qdGROZFhtR3o3QkpPNHZpQ2xrOjE3MDEyOTU0ODkxMzM6MTowOnJ0OjE'
    )
    return c.json(response)
  })
  app.get('x/refresh/error', async (c) => {
    const response = await refreshToken(client_id, client_secret, 'wrong-refresh-token')
    return c.json(response)
  })
  app.get('/x/revoke', async (c) => {
    const response = await revokeToken(
      client_id,
      client_secret,
      'RkNwZzE4X0EtRmNkWTktN1hoYmdWSFQ4RjBPTzhvNGZod01lZmIxSjY0Xy1pOjE3MDEyOTYyMTY1NjM6MToxOmF0OjE'
    )
    return c.json(response)
  })
  app.get('x/revoke/error', async (c) => {
    const response = await revokeToken(client_id, client_secret, 'wrong-token')
    return c.json(response)
  })

  // Discord
  app.use(
    '/discord',
    discordAuth({
      client_id,
      client_secret,
      scope: ['identify', 'email'],
    })
  )
  app.use('/discord-custom-redirect', (c, next) =>
    discordAuth({
      client_id,
      client_secret,
      scope: ['identify', 'email'],
      redirect_uri: 'http://localhost:3000/discord',
    })(c, next)
  )
  app.get('/discord', (c) => {
    const token = c.get('token')
    const refreshToken = c.get('refresh-token')
    const user = c.get('user-discord')
    const grantedScopes = c.get('granted-scopes')

    return c.json({
      token,
      refreshToken,
      grantedScopes,
      user,
    })
  })
  app.get('/discord/refresh', async (c) => {
    const response = await discordRefresh(
      client_id,
      client_secret,
      'MzJvY0QyNmNzWUtBU3BUelpOU1NLdXFOd05qdGROZFhtR3o3QkpPNHZpQ2xrOjE3MDEyOTU0ODkxMzM6MTowOnJ0OjE'
    )
    return c.json(response)
  })
  app.get('/discord/refresh/error', async (c) => {
    const response = await discordRefresh(client_id, client_secret, 'wrong-refresh-token')
    return c.json(response)
  })
  app.get('/discord/revoke', async (c) => {
    const response = await discordRevoke(
      client_id,
      client_secret,
      'RkNwZzE4X0EtRmNkWTktN1hoYmdWSFQ4RjBPTzhvNGZod01lZmIxSjY0Xy1pOjE3MDEyOTYyMTY1NjM6MToxOmF0OjE'
    )
    return c.json(response)
  })
  app.get('/discord/revoke/error', async (c) => {
    const response = await discordRevoke(client_id, client_secret, 'wrong-token')
    return c.json(response)
  })

  // Twitch
  app.use(
    '/twitch',
    twitchAuth({
      client_id,
      client_secret,
      scope: ['user:read:email', 'channel:read:subscriptions', 'bits:read'],
      redirect_uri: 'http://localhost:3000/twitch', // Redirect URI
    })
  )
  app.use('/twitch-custom-redirect', (c, next) =>
    twitchAuth({
      client_id,
      client_secret,
      scope: ['user:read:email'],
      redirect_uri: 'http://localhost:3000/twitch',
    })(c, next)
  )
  app.use('/twitch-force-verify', (c, next) =>
    twitchAuth({
      client_id,
      client_secret,
      scope: ['user:read:email'],
      redirect_uri: 'http://localhost:3000/twitch',
      force_verify: true,
    })(c, next)
  )
  app.use('/twitch-custom-state', (c, next) =>
    twitchAuth({
      client_id,
      client_secret,
      scope: ['user:read:email'],
      redirect_uri: 'http://localhost:3000/twitch',
      state: 'test-state',
    })(c, next)
  )
  app.get('/twitch', (c) => {
    const token = c.get('token')
    const refreshToken = c.get('refresh-token')
    const user = c.get('user-twitch')
    const grantedScopes = c.get('granted-scopes')

    return c.json({
      token,
      refreshToken,
      grantedScopes,
      user,
    })
  })
  app.get('/twitch/refresh', async (c) => {
    const response = await twitchRefresh(client_id, client_secret, 'twitchr4nd0mr3fr3sht0k3n')
    return c.json(response)
  })
  app.get('/twitch/refresh/error', async (c) => {
    const response = await twitchRefresh(client_id, client_secret, 'wrong-refresh-token')
    return c.json(response)
  })
  app.get('/twitch/revoke', async (c) => {
    const response = await twitchRevoke(client_id, 'twitchr4nd0m4cc3sst0k3n')
    return c.json(response)
  })
  app.get('/twitch/revoke/error', async (c) => {
    const response = await twitchRevoke(client_id, 'wrong-token')
    return c.json(response)
  })

  // MSEntra
  app.use(
    '/msentra',
    msentraAuth({
      client_id,
      client_secret,
      tenant_id: 'fake-tenant-id',
      scope: ['openid', 'email', 'profile'],
    })
  )
  app.use('/msentra-custom-redirect', (c, next) => {
    return msentraAuth({
      client_id,
      client_secret,
      tenant_id: 'fake-tenant-id',
      scope: ['openid', 'email', 'profile'],
      redirect_uri: 'http://localhost:3000/msentra',
    })(c, next)
  })
  app.use('/msentra-custom-state', (c, next) => {
    return msentraAuth({
      client_id,
      client_secret,
      tenant_id: 'fake-tenant-id',
      scope: ['openid', 'email', 'profile'],
      state: 'test-state',
    })(c, next)
  })
  app.get('/msentra', (c) => {
    const user = c.get('user-msentra')
    const token = c.get('token')
    const grantedScopes = c.get('granted-scopes')

    return c.json({
      user,
      token,
      grantedScopes,
    })
  })
  app.get('/msentra/refresh', async (c) => {
    const response = await msentraRefresh({
      client_id,
      client_secret,
      tenant_id: 'fake-tenant-id',
      refresh_token: msentraRefreshToken,
    })
    return c.json(response)
  })
  app.get('/msentra/refresh/error', async (c) => {
    const response = await msentraRefresh({
      client_id,
      client_secret,
      tenant_id: 'fake-tenant-id',
      refresh_token: 'wrong-refresh-token',
    })
    return c.json(response)
  })

  // OpenStreetMap
  app.use(
    '/openstreetmap',
    openstreetmapAuth({
      client_id,
      client_secret,
      scope: ['read_prefs', 'write_api', 'read_email'],
    })
  )
  app.use(
    '/openstreetmap-custom-redirect',
    openstreetmapAuth({
      client_id,
      client_secret,
      scope: ['read_prefs'],
      redirect_uri: 'http://localhost:3000/openstreetmap',
    })
  )
  app.use(
    '/openstreetmap-custom-state',
    openstreetmapAuth({
      client_id,
      client_secret,
      scope: ['read_prefs'],
      state: 'test-state',
    })
  )
  // Without the options the middleware falls back to the environment, which
  // does not carry the OpenStreetMap credentials either.
  app.use('/openstreetmap-no-credentials', openstreetmapAuth({ scope: ['read_prefs'] }))
  app.get('/openstreetmap', (c) => {
    const token = c.get('token')
    const refreshToken = c.get('refresh-token')
    const user = c.get('user-openstreetmap')
    const grantedScopes = c.get('granted-scopes')

    return c.json({
      token,
      refreshToken,
      grantedScopes,
      user,
    })
  })
  app.get('/openstreetmap/revoke', async (c) => {
    const response = await openstreetmapRevoke(
      client_id,
      client_secret,
      openStreetMapToken.access_token
    )
    return c.json(response)
  })
  app.get('/openstreetmap/revoke/error', async (c) => {
    const response = await openstreetmapRevoke(client_id, client_secret, 'wrong-token')
    return c.json(response)
  })

  // AnyOAuth
  app.use(
    '/anyoauth',
    anyoauthAuth({
      client_id,
      client_secret,
    })
  )
  app.use(
    '/anyoauth-custom-redirect',
    anyoauthAuth({
      client_id,
      client_secret,
      redirect_uri: 'http://localhost:3000/anyoauth',
    })
  )
  app.use(
    '/anyoauth-custom-state',
    anyoauthAuth({
      client_id,
      client_secret,
      state: 'test-state-for-anyoauth',
    })
  )
  app.use(
    '/anyoauth-github',
    anyoauthAuth({
      client_id,
      client_secret,
      provider: 'github',
    })
  )
  app.use(
    '/anyoauth-email',
    anyoauthAuth({
      client_id,
      client_secret,
      provider: 'email',
    })
  )
  // Without the options the middleware falls back to the environment, which
  // does not carry the AnyOAuth credentials either.
  app.use('/anyoauth-no-credentials', anyoauthAuth({}))
  app.get('/anyoauth', (c) => {
    const token = c.get('token')
    const refreshToken = c.get('refresh-token')
    const user = c.get('user-anyoauth')
    const grantedScopes = c.get('granted-scopes')

    return c.json({
      token,
      refreshToken,
      grantedScopes,
      user,
    })
  })

  beforeAll(() => {
    server.listen()
  })
  afterEach(() => {
    server.resetHandlers()
  })
  afterAll(() => {
    server.close()
  })

  describe('authorization denied by the user', () => {
    const paths = [
      '/google',
      '/facebook',
      '/github/app',
      '/github/oauth-app',
      '/linkedin',
      '/x',
      '/discord',
      '/twitch',
      '/msentra',
      '/openstreetmap',
      '/anyoauth',
    ]

    it.each(paths)(
      'Should throw instead of redirecting back to the provider at %s',
      async (path) => {
        const res = await app.request(
          `${path}?error=access_denied&error_description=The+user+denied+access&state=valid-state`,
          { headers: { cookie: 'state=valid-state' } }
        )

        expect(res.status).toBe(400)
        expect(await res.text()).toBe('The user denied access')
      }
    )

    it('Should use the error code when there is no description', async () => {
      const res = await app.request('/x?error=access_denied&state=valid-state', {
        headers: { cookie: 'state=valid-state' },
      })

      expect(res.status).toBe(400)
      expect(await res.text()).toBe('access_denied')
    })

    it.each(['', '&state=other-state'])(
      'Should start the flow when the error does not come from the provider (%j)',
      async (state) => {
        const res = await app.request(`/google?error=access_denied${state}`, {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res.status).toBe(302)
      }
    )
  })

  describe('googleAuth middleware', () => {
    it('Should redirect', async () => {
      const res = await app.request('/google')

      expect(res).not.toBeNull()
      expect(res.status).toBe(302)
      expect(res.headers)
    })

    it('Should redirect to custom redirect_uri', async () => {
      const res = await app.request('/google-custom-redirect')
      expect(res).not.toBeNull()
      expect(res.status).toBe(302)
      const redirectLocation = res.headers.get('location')!
      const redirectUrl = new URL(redirectLocation)
      expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3000/google')
    })

    it('Should attach custom parameters', async () => {
      const res = await app.request('/google-custom-params')
      expect(res).not.toBeNull()
      expect(res.status).toBe(302)

      const redirectLocation = res.headers.get('location')!
      const redirectUrl = new URL(redirectLocation)
      expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3000/google')
      expect(redirectUrl.searchParams.get('scope')).toBe('openid email profile')
      expect(redirectUrl.searchParams.get('login_hint')).toBe('test-login-hint')
      expect(redirectUrl.searchParams.get('prompt')).toBe('select_account')
      expect(redirectUrl.searchParams.get('state')).toBe('test-state')
      expect(redirectUrl.searchParams.get('access_type')).toBe('offline')
    })

    it('Prevent CSRF attack', async () => {
      const res = await app.request(`/google?code=${dummyCode}&state=malware-state`)

      expect(res).not.toBeNull()
      expect(res.status).toBe(401)
    })

    it('Prevent login CSRF when state is omitted', async () => {
      const res = await app.request(`/google?code=${dummyCode}`)

      expect(res).not.toBeNull()
      expect(res.status).toBe(401)
    })

    it('Should throw error for invalide code', async () => {
      const res = await app.request('/google?code=9348ffdsd-sdsdbad-code&state=valid-state', {
        headers: { cookie: 'state=valid-state' },
      })

      expect(res).not.toBeNull()
      expect(res.status).toBe(400)
      expect(await res.text()).toBe(googleCodeError.error.message)
    })

    it('Should work with received code', async () => {
      const res = await app.request(`/google?code=${dummyCode}&state=valid-state`, {
        headers: { cookie: 'state=valid-state' },
      })
      const response = (await res.json()) as {
        token: Token
        refreshToken: Token
        user: GoogleUser
        grantedScopes: string[]
      }

      expect(res).not.toBeNull()
      expect(res.status).toBe(200)
      expect(response.user).toEqual(googleUser)
      expect(response.grantedScopes).toEqual(dummyToken.scope.split(' '))
      expect(response.token).toEqual({
        token: dummyToken.access_token,
        expires_in: dummyToken.expires_in,
      })
      expect(response.refreshToken).toEqual({
        token: dummyToken.refresh_token,
        expires_in: dummyToken.refresh_token_expires_in,
      })
    })
  })

  describe('facebookAuth middleware', () => {
    it('Should redirect', async () => {
      const res = await app.request('/facebook')

      expect(res).not.toBeNull()
      expect(res.status).toBe(302)
    })

    it('Should redirect to custom redirect_uri', async () => {
      const res = await app.request('/facebook-custom-redirect')
      expect(res?.status).toBe(302)
      const redirectLocation = res.headers.get('location')!
      const redirectUrl = new URL(redirectLocation)
      expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3000/facebook')
    })

    it('Prevent CSRF attack', async () => {
      const res = await app.request(`/facebook?code=${dummyCode}&state=malware-state`)
      expect(res).not.toBeNull()
      expect(res.status).toBe(401)
    })

    it('Should throw error for invalid code', async () => {
      const res = await app.request('/facebook?code=9348ffdsd-sdsdbad-code&state=valid-state', {
        headers: { cookie: 'state=valid-state' },
      })

      expect(res).not.toBeNull()
      expect(res.status).toBe(400)
      expect(await res.text()).toBe(facebookCodeError.error.message)
    })

    it('Should work with received code', async () => {
      const res = await app.request(
        `/facebook?code=${dummyCode}&granted_scopes=email%2Cpublic_profile&state=valid-state`,
        { headers: { cookie: 'state=valid-state' } }
      )
      const response = (await res.json()) as {
        token: Token
        user: FacebookUser
        grantedScopes: string[]
      }

      expect(res).not.toBeNull()
      expect(res.status).toBe(200)
      expect(response.user).toEqual(facebookUser)
      expect(response.grantedScopes).toEqual(['email', 'public_profile'])
      expect(response.token).toEqual({
        token: dummyToken.access_token,
        expires_in: dummyToken.expires_in,
      })
    })
  })

  describe('githubAuth middleware', () => {
    describe.each(['app', 'oauth-app'])('PKCE with /github/%s', (path) => {
      it('Should send the challenge of the verifier in the cookie', async () => {
        const res = await app.request(`/github/${path}`)
        const { searchParams } = new URL(res.headers.get('location') ?? '')
        const verifier = /code-verifier=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1]
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
        expect(searchParams.get('code_challenge_method')).toBe('S256')
        expect(searchParams.get('code_challenge')).toBe(Buffer.from(digest).toString('base64url'))
      })

      it.each([
        ['the verifier', '; code-verifier=valid-code-verifier', 'valid-code-verifier'],
        ['no verifier for a login that started without one', '', undefined],
      ])('Should exchange the code with %s', async (_, cookie, expected) => {
        let body: { code_verifier?: string } = {}
        server.use(
          http.post('https://github.com/login/oauth/access_token', async ({ request }) => {
            body = (await request.json()) as typeof body
            return HttpResponse.json(githubToken)
          })
        )
        const res = await app.request(`/github/${path}?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: `state=valid-state${cookie}` },
        })
        expect(res.status).toBe(200)
        expect(body.code_verifier).toBe(expected)
      })
    })

    describe('Github with Github App', () => {
      it('Should redirect', async () => {
        const res = await app.request('/github/app')

        expect(res).not.toBeNull()
        expect(res.status).toBe(302)
      })

      it('Should redirect to custom redirect_uri', async () => {
        const res = await app.request('/github/app-custom-redirect')
        expect(res?.status).toBe(302)
        const redirectLocation = res.headers.get('location')!
        const redirectUrl = new URL(redirectLocation)
        expect(redirectUrl.searchParams.get('redirect_uri')).toBe(
          'http://localhost:3000/github/app'
        )
      })

      it('Should leave the query string of the request URL out of redirect_uri', async () => {
        const res = await app.request('http://localhost/github/app?next=/a&b=1')
        expect(res?.status).toBe(302)
        const redirectUrl = new URL(res.headers.get('location') ?? '')
        expect(redirectUrl.searchParams.get('b')).toBeNull()
        expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost/github/app')
      })

      it('Should URL-encode a custom redirect_uri', async () => {
        const customApp = new Hono().use(
          githubAuth({
            client_id: '1',
            client_secret: '1',
            redirect_uri: 'http://localhost/callback?next=/a&b=1',
          })
        )
        const res = await customApp.request('/')
        const redirectUrl = new URL(res.headers.get('location') ?? '')
        expect(redirectUrl.searchParams.get('b')).toBeNull()
        expect(redirectUrl.searchParams.get('redirect_uri')).toBe(
          'http://localhost/callback?next=/a&b=1'
        )
      })

      it('Should throw error for invalide code', async () => {
        const res = await app.request('/github/app?code=9348ffdsd-sdsdbad-code&state=valid-state', {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(githubCodeError.error_description)
      })

      it('Should work with received code', async () => {
        const res = await app.request(`/github/app?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })
        const response = (await res.json()) as {
          token: Token
          refreshToken: Token
          user: GitHubUser
          grantedScopes: string[]
        }

        expect(res).not.toBeNull()
        expect(res.status).toBe(200)
        expect(response.user).toEqual(githubUser)
        expect(response.grantedScopes).toEqual(['public_repo', 'user'])
        expect(response.token).toEqual({
          token: githubToken.access_token,
          expires_in: githubToken.expires_in,
        })
        expect(response.refreshToken).toEqual({
          token: githubToken.refresh_token,
          expires_in: githubToken.refresh_token_expires_in,
        })
      })

      it('Should keep the profile email when the token cannot read the emails', async () => {
        server.use(
          http.get('https://api.github.com/user/emails', () =>
            HttpResponse.json(
              { message: 'Resource not accessible by integration' },
              { status: 403 }
            )
          )
        )

        const res = await app.request(`/github/app?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res.status).toBe(200)
        const { user } = (await res.json()) as { user: GitHubUser }
        expect(user).toEqual(githubUser)
      })

      it('Should throw the error message when the emails request fails for another reason', async () => {
        server.use(
          http.get('https://api.github.com/user/emails', () =>
            HttpResponse.json({ message: 'Server Error' }, { status: 500 })
          )
        )

        const res = await app.request(`/github/app?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res.status).toBe(400)
        expect(await res.text()).toBe('Server Error')
      })

      it('Should skip unverified primary emails and fall back to a verified email', async () => {
        server.use(
          http.get('https://api.github.com/user/emails', () =>
            HttpResponse.json([
              {
                email: 'unverified@example.com',
                primary: true,
                verified: false,
                visibility: 'private',
              },
              {
                email: 'verified@example.com',
                primary: false,
                verified: true,
                visibility: 'public',
              },
            ])
          )
        )

        const res = await app.request(`/github/app?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res.status).toBe(200)
        const { user } = (await res.json()) as { user: GitHubUser }
        expect(user.email).toBe('verified@example.com')
      })

      it('Should ignore unverified fallback emails when no verified non-noreply email exists', async () => {
        server.use(
          http.get('https://api.github.com/user', () =>
            HttpResponse.json({ ...githubUser, email: null })
          ),
          http.get('https://api.github.com/user/emails', () =>
            HttpResponse.json([
              {
                email: 'unverified@example.com',
                primary: false,
                verified: false,
                visibility: 'public',
              },
              {
                email: '671450+test@users.noreply.github.com',
                primary: false,
                verified: true,
                visibility: null,
              },
            ])
          )
        )

        const res = await app.request(`/github/app?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res.status).toBe(200)
        const { user } = (await res.json()) as { user: GitHubUser }
        expect(user.email).toBeNull()
      })
    })

    describe('Github with OAuth App', () => {
      it('Should redirect', async () => {
        const res = await app.request('/github/oauth-app')

        expect(res).not.toBeNull()
        expect(res.status).toBe(302)
      })

      it('Should throw error for invalide code', async () => {
        const res = await app.request(
          '/github/oauth-app?code=9348ffdsd-sdsdbad-code&state=valid-state',
          { headers: { cookie: 'state=valid-state' } }
        )

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(githubCodeError.error_description)
      })

      it('Should work with received code', async () => {
        const res = await app.request(`/github/oauth-app?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })
        const response = (await res.json()) as {
          token: Token
          user: GitHubUser
          grantedScopes: string[]
        }

        expect(res).not.toBeNull()
        expect(res.status).toBe(200)
        expect(response.user).toEqual(githubUser)
        expect(response.grantedScopes).toEqual(['public_repo', 'user'])
        expect(response.token).toEqual({
          token: githubToken.access_token,
          expires_in: githubToken.expires_in,
        })
      })

      it('Should return a null email when it is private and the user:email scope is not granted', async () => {
        server.use(
          http.get('https://api.github.com/user', () =>
            HttpResponse.json({ ...githubUser, email: null })
          ),
          http.get('https://api.github.com/user/emails', () =>
            HttpResponse.json({ message: 'Not Found' }, { status: 404 })
          )
        )

        const res = await app.request(`/github/oauth-app?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res.status).toBe(200)
        const { user } = (await res.json()) as { user: GitHubUser }
        expect(user).toEqual({ ...githubUser, email: null })
      })
    })
  })

  describe('linkedinAuth middleware', () => {
    it('Should redirect', async () => {
      const res = await app.request('/linkedin')

      expect(res).not.toBeNull()
      expect(res.status).toBe(302)
    })

    it('Should redirect to custom redirect_uri', async () => {
      const res = await app.request('/linkedin-custom-redirect')
      expect(res?.status).toBe(302)
      const redirectLocation = res.headers.get('location')!
      const redirectUrl = new URL(redirectLocation)
      expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3000/linkedin')
    })

    it('Should throw error for invalide code', async () => {
      const res = await app.request('/linkedin?code=9348ffdsd-sdsdbad-code&state=valid-state', {
        headers: { cookie: 'state=valid-state' },
      })

      expect(res).not.toBeNull()
      expect(res.status).toBe(400)
      expect(await res.text()).toBe(linkedInCodeError.error)
    })

    it('Should work with received code', async () => {
      const res = await app.request(`/linkedin?code=${dummyCode}&state=valid-state`, {
        headers: { cookie: 'state=valid-state' },
      })
      const response = (await res.json()) as {
        token: Token
        refreshToken: Token
        user: LinkedInUser
        grantedScopes: string[]
      }

      expect(res).not.toBeNull()
      expect(res.status).toBe(200)
      expect(response.user).toEqual(linkedInUser)
      expect(response.grantedScopes).toEqual(['email', 'openid', 'profile'])
      expect(response.token).toEqual({
        token: linkedInToken.access_token,
        expires_in: linkedInToken.expires_in,
      })
      expect(response.refreshToken).toEqual({
        token: linkedInToken.refresh_token,
        expires_in: linkedInToken.refresh_token_expires_in,
      })
    })

    it('Should not set a refresh token when LinkedIn does not return one', async () => {
      server.use(
        http.post('https://www.linkedin.com/oauth/v2/accessToken', () =>
          HttpResponse.json({
            access_token: linkedInToken.access_token,
            expires_in: linkedInToken.expires_in,
            scope: linkedInToken.scope,
          })
        )
      )

      const res = await app.request(`/linkedin?code=${dummyCode}&state=valid-state`, {
        headers: { cookie: 'state=valid-state' },
      })
      const response = (await res.json()) as { token: Token; refreshToken?: Token }

      expect(res.status).toBe(200)
      expect(response.token.token).toBe(linkedInToken.access_token)
      expect(response.refreshToken).toBeUndefined()
    })
  })

  describe('xAuth middleware', () => {
    describe('middleware', () => {
      it('Should redirect', async () => {
        const res = await app.request('/x')

        expect(res).not.toBeNull()
        expect(res.status).toBe(302)
      })

      it('Should redirect to custom redirect_uri', async () => {
        const res = await app.request('/x-custom-redirect')
        expect(res?.status).toBe(302)
        const redirectLocation = res.headers.get('location')!
        const redirectUrl = new URL(redirectLocation)
        expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3000/x')
      })

      it('Prevent CSRF attack', async () => {
        const res = await app.request(`/x?code=${dummyCode}&state=malware-state`)
        expect(res).not.toBeNull()
        expect(res.status).toBe(401)
      })

      it('Prevent login CSRF when state is omitted', async () => {
        const res = await app.request(`/x?code=${dummyCode}`)

        expect(res).not.toBeNull()
        expect(res.status).toBe(401)
      })

      it('Should throw error for invalid code', async () => {
        const res = await app.request('/x?code=9348ffdsd-sdsdbad-code&state=valid-state', {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(xCodeError.error_description)
      })

      it.each([
        [
          { title: 'Too Many Requests', detail: 'Too Many Requests', type: 'about:blank' },
          'Too Many Requests',
        ],
        [{ errors: [{ code: 88, message: 'Rate limit exceeded' }] }, 'Rate limit exceeded'],
        [{ errors: [{ detail: 'User has been suspended' }] }, 'User has been suspended'],
        [{ title: 'Unauthorized' }, 'Unauthorized'],
        [{}, 'Failed to get the user data'],
      ])('Should throw error when the user data cannot be read: %j', async (body, message) => {
        server.use(
          http.get('https://api.twitter.com/2/users/me', () =>
            HttpResponse.json(body, { status: 429 })
          )
        )

        const res = await app.request(`/x?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res.status).toBe(400)
        expect(await res.text()).toBe(message)
      })

      it('Should work with received code', async () => {
        const res = await app.request(`/x?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })
        const response = (await res.json()) as {
          token: Token
          refreshToken: Token
          user: XUser
          grantedScopes: string[]
        }

        expect(res).not.toBeNull()
        expect(res.status).toBe(200)
        expect(response.user).toEqual(xUser.data)
        expect(response.grantedScopes).toEqual([
          'tweet.read',
          'users.read',
          'follows.read',
          'follows.write',
          'offline.access',
        ])
        expect(response.token).toEqual({
          token: xToken.access_token,
          expires_in: xToken.expires_in,
        })
        expect(response.refreshToken).toEqual({
          token: xToken.refresh_token,
          expires_in: 0,
        })
      })
    })

    describe('Refresh Token', () => {
      it('Should refresh token', async () => {
        const res = await app.request('/x/refresh')

        expect(res).not.toBeNull()
        expect(await res.json()).toEqual(xRefreshToken)
      })

      it('Should return error for refresh', async () => {
        const res = await app.request('/x/refresh/error')

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(xRefreshTokenError.error_description)
      })

      it.each([
        [{ title: 'Too Many Requests', detail: 'Rate limit exceeded' }, 'Rate limit exceeded'],
        [{ title: 'Service Unavailable' }, 'Service Unavailable'],
        [{}, 'Failed to refresh the token'],
      ])('Should throw when the X API rejects the refresh: %j', async (body, message) => {
        server.use(
          http.post('https://api.twitter.com/2/oauth2/token', () =>
            HttpResponse.json(body, { status: 429 })
          )
        )

        const res = await app.request('/x/refresh')

        expect(res.status).toBe(400)
        expect(await res.text()).toBe(message)
      })
    })

    describe('Revoke Token', () => {
      it('Should revoke token', async () => {
        const res = await app.request('/x/revoke')

        expect(res).not.toBeNull()
        expect(await res.json()).toEqual(true)
      })

      it('Should return error for revoke', async () => {
        const res = await app.request('/x/revoke/error')

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(xRevokeTokenError.error_description)
      })
    })
  })

  describe('discordAuth middleware', () => {
    describe('middleware', () => {
      it('Should redirect', async () => {
        const res = await app.request('/discord')

        expect(res).not.toBeNull()
        expect(res.status).toBe(302)
      })

      it('Should redirect to custom redirect_uri', async () => {
        const res = await app.request('/discord-custom-redirect')
        expect(res?.status).toBe(302)
        const redirectLocation = res.headers.get('location')!
        const redirectUrl = new URL(redirectLocation)
        expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3000/discord')
      })

      it('Prevent CSRF attack', async () => {
        const res = await app.request(`/discord?code=${dummyCode}&state=malware-state`)
        expect(res).not.toBeNull()
        expect(res.status).toBe(401)
      })

      it('Should throw error for invalid code', async () => {
        const res = await app.request('/discord?code=9348ffdsd-sdsdbad-code&state=valid-state', {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(discordCodeError.error)
      })

      it('Should work with received code', async () => {
        const res = await app.request(`/discord?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })
        const response = (await res.json()) as {
          token: Token
          refreshToken: Token
          user: DiscordUser
          grantedScopes: string[]
        }

        expect(res).not.toBeNull()
        expect(res.status).toBe(200)
        expect(response.user).toEqual(discordUser.user)
        expect(response.grantedScopes).toEqual(['identify', 'email'])
        expect(response.token).toEqual({
          token: discordToken.access_token,
          expires_in: discordToken.expires_in,
        })
        expect(response.refreshToken).toEqual({
          token: discordToken.refresh_token,
          expires_in: 0,
        })
      })
    })

    describe('Refresh Token', () => {
      it('Should refresh token', async () => {
        const res = await app.request('/discord/refresh')

        expect(res).not.toBeNull()
        expect(await res.json()).toEqual(discordRefreshToken)
      })

      it('Should return error for refresh', async () => {
        const res = await app.request('/discord/refresh/error')

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(discordRefreshTokenError.error)
      })

      it('Should return error for refresh when Discord sends no error field', async () => {
        server.use(
          http.post('https://discord.com/api/oauth2/token', () =>
            HttpResponse.json(
              { message: 'You are being rate limited.', retry_after: 64.57, global: false },
              { status: 429 }
            )
          )
        )
        const res = await app.request('/discord/refresh')

        expect(res.status).toBe(400)
        expect(await res.text()).toBe('You are being rate limited.')
      })
    })
  })

  describe('twitchAuth middleware', () => {
    it('Should work with custom state', async () => {
      const res = await app.request('/twitch-custom-state')
      expect(res).not.toBeNull()
      expect(res.status).toBe(302)
      const redirectLocation = res.headers.get('location')!
      const redirectUrl = new URL(redirectLocation)
      expect(redirectUrl.searchParams.get('state')).toBe('test-state')
    })
  })

  describe('twitchAuth middleware', () => {
    describe('middleware', () => {
      it('Should redirect', async () => {
        const res = await app.request('/twitch')

        expect(res).not.toBeNull()
        expect(res.status).toBe(302)
      })

      it('Should redirect to custom redirect_uri', async () => {
        const res = await app.request('/twitch-custom-redirect')
        expect(res?.status).toBe(302)
        const redirectLocation = res.headers.get('location')!
        const redirectUrl = new URL(redirectLocation)
        expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3000/twitch')
      })

      it('Should include force_verify when enabled', async () => {
        const res = await app.request('/twitch-force-verify')
        expect(res?.status).toBe(302)
        const redirectLocation = res.headers.get('location')!
        const redirectUrl = new URL(redirectLocation)
        expect(redirectUrl.searchParams.get('force_verify')).toBe('true')
      })

      it('Prevent CSRF attack', async () => {
        const res = await app.request(`/twitch?code=${dummyCode}&state=malware-state`)
        expect(res).not.toBeNull()
        expect(res.status).toBe(401)
      })

      it('Should throw error for invalid code', async () => {
        const res = await app.request('/twitch?code=9348ffdsd-sdsdbad-code&state=valid-state', {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(twitchCodeError.error)
      })

      it('Should throw the message Twitch returns when the code exchange fails', async () => {
        const res = await app.request('/twitch?code=expired-code&state=valid-state', {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res.status).toBe(400)
        expect(await res.text()).toBe(twitchTokenError.message)
      })

      it('Should work with received code', async () => {
        const res = await app.request(`/twitch?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })
        const response = (await res.json()) as {
          token: Token
          refreshToken: Token
          user: TwitchUser
          grantedScopes: string[]
        }

        expect(res).not.toBeNull()
        expect(res.status).toBe(200)
        expect(response.user).toEqual(twitchUser.data[0])
        expect(response.grantedScopes).toEqual(twitchToken.scope)
        expect(response.token).toEqual({
          token: twitchToken.access_token,
          expires_in: twitchToken.expires_in,
        })
        expect(response.refreshToken).toEqual({
          token: twitchToken.refresh_token,
          expires_in: 0,
        })
      })
    })

    describe('Refresh Token', () => {
      it('Should refresh token', async () => {
        const res = await app.request('/twitch/refresh')

        expect(res).not.toBeNull()
        expect(await res.json()).toEqual(twitchRefreshToken)
      })

      it('Should return error for refresh', async () => {
        const res = await app.request('/twitch/refresh/error')

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(twitchRefreshTokenError.error)
      })
    })

    describe('Revoke Token', () => {
      it('Should revoke token', async () => {
        const res = await app.request('/twitch/revoke')

        expect(res).not.toBeNull()
        expect(await res.json()).toEqual(true)
      })

      it('Should return error for revoke', async () => {
        const res = await app.request('/twitch/revoke/error')

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(twitchRevokeTokenError.message)
      })
    })

    describe('Validate Token', () => {
      it('Should validate a valid token', async () => {
        const res = await twitchValidate('twitchr4nd0m4cc3sst0k3n')
        expect(res).toEqual(twitchValidateSuccess)
      })

      it('Should throw error for invalid token', async () => {
        const res = twitchValidate('invalid-token')
        await expect(res).rejects.toThrow(twitchValidateError.message)
      })
    })
  })

  describe('msentraAuth middleware', () => {
    describe('middleware', () => {
      it('Should redirect', async () => {
        const res = await app.request('/msentra')

        expect(res).not.toBeNull()
        expect(res.status).toBe(302)
        expect(res.headers)
      })

      it('Should redirect to custom redirect_uri', async () => {
        const res = await app.request('/msentra-custom-redirect')
        expect(res).not.toBeNull()
        expect(res.status).toBe(302)
        const redirectLocation = res.headers.get('location')!
        const redirectUrl = new URL(redirectLocation)
        expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3000/msentra')
      })

      it('Should work with custom state', async () => {
        const res = await app.request('/msentra-custom-state')
        expect(res).not.toBeNull()
        expect(res.status).toBe(302)
        const redirectLocation = res.headers.get('location')!
        const redirectUrl = new URL(redirectLocation)
        expect(redirectUrl.searchParams.get('state')).toBe('test-state')
      })

      it('Prevent CSRF attack', async () => {
        const res = await app.request(`/msentra?code=${dummyCode}&state=malware-state`)

        expect(res).not.toBeNull()
        expect(res.status).toBe(401)
      })

      it('Should throw error for invalid code', async () => {
        const res = await app.request('/msentra?code=9348ffdsd-sdsdbad-code&state=valid-state', {
          headers: { cookie: 'state=valid-state' },
        })
        const text = await res.text()

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(text).toBe(msentraCodeError.error_description)
      })

      it('Should work with received code', async () => {
        const res = await app.request(`/msentra?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state' },
        })
        const response = (await res.json()) as {
          token: Token
          user: MSEntraUser
          grantedScopes: string[]
        }

        expect(res).not.toBeNull()
        expect(res.status).toBe(200)
        expect(response.user).toEqual(msentraUser)
        expect(response.grantedScopes).toEqual(msentraToken.scope.split(' '))
        expect(response.token).toEqual({
          token: msentraToken.access_token,
          expires_in: msentraToken.expires_in,
          refresh_token: msentraToken.refresh_token,
        })
      })
    })

    describe('Refresh Token', () => {
      it('Should refresh token', async () => {
        const res = await app.request('/msentra/refresh')

        expect(res).not.toBeNull()
        expect(await res.json()).toEqual(msentraToken)
      })

      it('Should return error for refresh', async () => {
        const res = await app.request('/msentra/refresh/error')

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(msentraCodeError.error_description)
      })
    })
  })

  describe('openstreetmapAuth middleware', () => {
    describe('middleware', () => {
      it('Should redirect', async () => {
        const res = await app.request('/openstreetmap')

        expect(res).not.toBeNull()
        expect(res.status).toBe(302)

        const redirectUrl = new URL(res.headers.get('location') ?? '')
        expect(redirectUrl.origin.concat(redirectUrl.pathname)).toBe(
          'https://www.openstreetmap.org/oauth2/authorize'
        )
        expect(redirectUrl.searchParams.get('response_type')).toBe('code')
        expect(redirectUrl.searchParams.get('client_id')).toBe(client_id)
        expect(redirectUrl.searchParams.get('scope')).toBe('read_prefs write_api read_email')
      })

      it('Should redirect with a PKCE challenge', async () => {
        const res = await app.request('/openstreetmap')

        const redirectUrl = new URL(res.headers.get('location') ?? '')
        expect(redirectUrl.searchParams.get('code_challenge_method')).toBe('S256')
        expect(redirectUrl.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9\-_]{43}$/)
        // The verifier has to survive the round trip to the token endpoint.
        expect(res.headers.get('set-cookie')).toContain('code-verifier=')
      })

      it('Should redirect to custom redirect_uri', async () => {
        const res = await app.request('/openstreetmap-custom-redirect')

        expect(res.status).toBe(302)
        const redirectUrl = new URL(res.headers.get('location') ?? '')
        expect(redirectUrl.searchParams.get('redirect_uri')).toBe(
          'http://localhost:3000/openstreetmap'
        )
      })

      it('Should redirect with custom state', async () => {
        const res = await app.request('/openstreetmap-custom-state')

        expect(res.status).toBe(302)
        const redirectUrl = new URL(res.headers.get('location') ?? '')
        expect(redirectUrl.searchParams.get('state')).toBe('test-state')
      })

      it('Prevent CSRF attack', async () => {
        const res = await app.request(`/openstreetmap?code=${dummyCode}&state=malware-state`, {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res).not.toBeNull()
        expect(res.status).toBe(401)
      })

      it('Prevent login CSRF when state is omitted', async () => {
        const res = await app.request(`/openstreetmap?code=${dummyCode}`, {
          headers: { cookie: 'state=valid-state' },
        })

        expect(res).not.toBeNull()
        expect(res.status).toBe(401)
      })

      it('Should throw error for invalid code', async () => {
        const res = await app.request(
          '/openstreetmap?code=9348ffdsd-sdsdbad-code&state=valid-state',
          { headers: { cookie: 'state=valid-state; code-verifier=valid-code-verifier' } }
        )

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(openStreetMapCodeError.error_description)
      })

      it('Should throw error when the API rejects the token', async () => {
        const res = await app.request(
          `/openstreetmap?code=${openStreetMapRejectedCode}&state=valid-state`,
          { headers: { cookie: 'state=valid-state; code-verifier=valid-code-verifier' } }
        )

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(openStreetMapUserError)
      })

      it('Should throw error when the credentials are missing', async () => {
        const res = await app.request('/openstreetmap-no-credentials')

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(
          'Required parameters were not found. Please provide them to proceed.'
        )
      })

      it('Should work with received code', async () => {
        const res = await app.request(`/openstreetmap?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: 'state=valid-state; code-verifier=valid-code-verifier' },
        })
        const response = (await res.json()) as {
          token: Token
          refreshToken: Token
          user: OpenStreetMapUser
          grantedScopes: string[]
        }

        expect(res).not.toBeNull()
        expect(res.status).toBe(200)
        expect(response.user).toEqual(openStreetMapUser)
        expect(response.grantedScopes).toEqual(['read_prefs', 'write_api', 'read_email'])
        // OpenStreetMap access tokens neither expire nor come with a refresh token.
        expect(response.token).toEqual({ token: openStreetMapToken.access_token })
        expect(response.refreshToken).toBeUndefined()
      })
    })

    describe('Revoke Token', () => {
      it('Should revoke token', async () => {
        const res = await app.request('/openstreetmap/revoke')

        expect(res).not.toBeNull()
        expect(await res.json()).toEqual(true)
      })

      it('Should return error for revoke', async () => {
        const res = await app.request('/openstreetmap/revoke/error')

        expect(res).not.toBeNull()
        expect(res.status).toBe(400)
        expect(await res.text()).toBe(openStreetMapRevokeTokenError.error_description)
      })
    })
  })

  describe('anyoauthAuth middleware', () => {
    const verifier = 'valid-code-verifier-from-the-cookie-1234567890'
    const callbackCookie = `state=valid-state; code-verifier=${verifier}`

    it('Should redirect to AnyOAuth', async () => {
      const res = await app.request('/anyoauth')

      expect(res.status).toBe(302)
      const redirectUrl = new URL(res.headers.get('location') ?? '')
      expect(redirectUrl.origin.concat(redirectUrl.pathname)).toBe(
        'https://api.anyoauth.com/authorize'
      )
      expect(redirectUrl.searchParams.get('response_type')).toBe('code')
      expect(redirectUrl.searchParams.get('client_id')).toBe(client_id)
      expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost/anyoauth')
      expect(redirectUrl.searchParams.get('provider')).toBe('google')
      expect(redirectUrl.searchParams.get('state')).toMatch(/^[A-Za-z0-9\-_]{43}$/)
      expect(redirectUrl.searchParams.get('code_challenge_method')).toBe('S256')
      expect(redirectUrl.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9\-_]{43}$/)
    })

    it('Should send the challenge of the verifier and the state stored in the cookies', async () => {
      const res = await app.request('/anyoauth')

      const { searchParams } = new URL(res.headers.get('location') ?? '')
      const setCookie = res.headers.get('set-cookie') ?? ''
      const storedState = /(?:^|, )state=([^;]+)/.exec(setCookie)?.[1]
      const storedVerifier = /code-verifier=([^;]+)/.exec(setCookie)?.[1]
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(storedVerifier))

      expect(searchParams.get('state')).toBe(storedState)
      expect(storedState?.length).toBeGreaterThanOrEqual(16)
      expect(searchParams.get('code_challenge')).toBe(Buffer.from(digest).toString('base64url'))
    })

    it('Should set HttpOnly, Secure, SameSite=Lax cookies', async () => {
      const res = await app.request('/anyoauth')
      const setCookie = res.headers.get('set-cookie') ?? ''

      expect(setCookie).toContain('state=')
      expect(setCookie).toContain('code-verifier=')
      expect(setCookie).toContain('Max-Age=600')
      expect(setCookie).toContain('HttpOnly')
      expect(setCookie).toContain('Secure')
      expect(setCookie).toContain('SameSite=Lax')
      expect(setCookie).toContain('Path=/')
    })

    it('Should redirect to custom redirect_uri', async () => {
      const res = await app.request('/anyoauth-custom-redirect')

      expect(res.status).toBe(302)
      const redirectUrl = new URL(res.headers.get('location') ?? '')
      expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost:3000/anyoauth')
    })

    it('Should leave the query string of the request URL out of redirect_uri', async () => {
      const res = await app.request('http://localhost/anyoauth?next=/a&b=1')

      expect(res.status).toBe(302)
      const redirectUrl = new URL(res.headers.get('location') ?? '')
      expect(redirectUrl.searchParams.get('b')).toBeNull()
      expect(redirectUrl.searchParams.get('redirect_uri')).toBe('http://localhost/anyoauth')
    })

    it('Should redirect with custom state', async () => {
      const res = await app.request('/anyoauth-custom-state')

      expect(res.status).toBe(302)
      const redirectUrl = new URL(res.headers.get('location') ?? '')
      expect(redirectUrl.searchParams.get('state')).toBe('test-state-for-anyoauth')
    })

    it.each([
      ['/anyoauth-github', 'github'],
      ['/anyoauth-email', 'email'],
    ])('Should redirect with the explicit provider at %s', async (path, provider) => {
      const res = await app.request(path)

      expect(res.status).toBe(302)
      const redirectUrl = new URL(res.headers.get('location') ?? '')
      expect(redirectUrl.searchParams.get('provider')).toBe(provider)
    })

    it('Should fall back to ANYOAUTH_ID and ANYOAUTH_SECRET from the environment', async () => {
      const previousId = process.env['ANYOAUTH_ID']
      const previousSecret = process.env['ANYOAUTH_SECRET']
      let tokenBody: Record<string, unknown> = {}
      server.use(
        http.post('https://api.anyoauth.com/v1/token', async ({ request }) => {
          tokenBody = (await request.json()) as Record<string, unknown>
          return HttpResponse.json(anyOAuthToken)
        })
      )
      process.env['ANYOAUTH_ID'] = 'env-client-id'
      process.env['ANYOAUTH_SECRET'] = 'env-client-secret'
      try {
        const res = await app.request('/anyoauth-no-credentials')

        expect(res.status).toBe(302)
        const redirectUrl = new URL(res.headers.get('location') ?? '')
        expect(redirectUrl.searchParams.get('client_id')).toBe('env-client-id')

        await app.request(`/anyoauth-no-credentials?code=${dummyCode}&state=valid-state`, {
          headers: { cookie: callbackCookie },
        })
        expect(tokenBody['client_id']).toBe('env-client-id')
        expect(tokenBody['client_secret']).toBe('env-client-secret')
      } finally {
        if (previousId === undefined) {
          delete process.env['ANYOAUTH_ID']
        } else {
          process.env['ANYOAUTH_ID'] = previousId
        }
        if (previousSecret === undefined) {
          delete process.env['ANYOAUTH_SECRET']
        } else {
          process.env['ANYOAUTH_SECRET'] = previousSecret
        }
      }
    })

    it('Should throw error when the credentials are missing', async () => {
      const res = await app.request('/anyoauth-no-credentials')

      expect(res.status).toBe(400)
      expect(await res.text()).toBe(
        'Required parameters were not found. Please provide them to proceed.'
      )
    })

    it('Should reject an unsupported provider', async () => {
      const invalidProviderApp = new Hono().use(
        '/anyoauth',
        anyoauthAuth({
          client_id,
          client_secret,
          provider: 'twitter' as unknown as AnyOAuthProvider,
        })
      )
      const res = await invalidProviderApp.request('/anyoauth')

      expect(res.status).toBe(400)
      expect(await res.text()).toBe(
        'Invalid provider. Supported providers are google, github and email.'
      )
    })

    it('Should reject a custom state shorter than 16 characters', async () => {
      const shortStateApp = new Hono().use(
        '/anyoauth',
        anyoauthAuth({
          client_id,
          client_secret,
          state: 'too-short',
        })
      )
      const res = await shortStateApp.request('/anyoauth')

      expect(res.status).toBe(400)
      expect(await res.text()).toBe('The state parameter must be at least 16 characters long.')
    })

    it('Prevent CSRF attack', async () => {
      const res = await app.request(`/anyoauth?code=${dummyCode}&state=malware-state`, {
        headers: { cookie: 'state=valid-state' },
      })

      expect(res.status).toBe(401)
    })

    it('Prevent login CSRF when state is omitted', async () => {
      const res = await app.request(`/anyoauth?code=${dummyCode}`, {
        headers: { cookie: 'state=valid-state' },
      })

      expect(res.status).toBe(401)
    })

    it('Should throw error for invalid code', async () => {
      const res = await app.request('/anyoauth?code=invalid-code&state=valid-state', {
        headers: { cookie: callbackCookie },
      })

      expect(res.status).toBe(400)
      expect(await res.text()).toBe(anyOAuthCodeError.message)
    })

    it('Should throw error when the profile API rejects the token', async () => {
      const res = await app.request(`/anyoauth?code=${anyOAuthRejectedCode}&state=valid-state`, {
        headers: { cookie: callbackCookie },
      })

      expect(res.status).toBe(400)
      expect(await res.text()).toBe(anyOAuthProfileError.message)
    })

    it('Should throw error when the profile has no subject', async () => {
      server.use(
        http.get('https://api.anyoauth.com/v1/profile', () =>
          HttpResponse.json({ ...anyOAuthUser, subject: '' })
        )
      )
      const res = await app.request(`/anyoauth?code=${dummyCode}&state=valid-state`, {
        headers: { cookie: callbackCookie },
      })

      expect(res.status).toBe(400)
      expect(await res.text()).toBe('AnyOAuth returned a profile without a subject.')
    })

    it('Should exchange the code with the verifier stored in the cookie', async () => {
      let body: Record<string, unknown> = {}
      server.use(
        http.post('https://api.anyoauth.com/v1/token', async ({ request }) => {
          body = (await request.json()) as Record<string, unknown>
          return HttpResponse.json(anyOAuthToken)
        })
      )
      const res = await app.request(`/anyoauth?code=${dummyCode}&state=valid-state`, {
        headers: { cookie: callbackCookie },
      })

      expect(res.status).toBe(200)
      expect(body).toEqual({
        grant_type: 'authorization_code',
        client_id,
        client_secret,
        code: dummyCode,
        redirect_uri: 'http://localhost/anyoauth',
        code_verifier: verifier,
      })
    })

    it('Should clear the state and verifier cookies on callback', async () => {
      const res = await app.request(`/anyoauth?code=${dummyCode}&state=valid-state`, {
        headers: { cookie: callbackCookie },
      })

      expect(res.status).toBe(200)
      const setCookies = res.headers.getSetCookie()
      expect(setCookies.some((cookie) => /^state=;.*Max-Age=0/.test(cookie))).toBe(true)
      expect(setCookies.some((cookie) => /^code-verifier=;.*Max-Age=0/.test(cookie))).toBe(true)
    })

    it('Should work with received code', async () => {
      const res = await app.request(`/anyoauth?code=${dummyCode}&state=valid-state`, {
        headers: { cookie: callbackCookie },
      })
      const response = (await res.json()) as {
        token: Token
        refreshToken: Token
        user: AnyOAuthUser
        grantedScopes: string[]
      }

      expect(res.status).toBe(200)
      expect(response.user).toEqual(anyOAuthUser)
      expect(response.grantedScopes).toEqual(['profile'])
      expect(response.token).toEqual({
        token: anyOAuthToken.access_token,
        expires_in: anyOAuthToken.expires_in,
      })
      expect(response.refreshToken).toBeUndefined()
    })

    it('Should set refresh-token when the token response includes one', async () => {
      const refreshToken = 'aor_0123456789abcdefghijklmnopqrstuvwxyzABCDEFG'
      server.use(
        http.post('https://api.anyoauth.com/v1/token', () =>
          HttpResponse.json({
            ...anyOAuthToken,
            refresh_token: refreshToken,
          })
        )
      )
      const res = await app.request(`/anyoauth?code=${dummyCode}&state=valid-state`, {
        headers: { cookie: callbackCookie },
      })
      const response = (await res.json()) as { refreshToken: Token }

      expect(res.status).toBe(200)
      expect(response.refreshToken).toEqual({ token: refreshToken })
    })
  })
})
