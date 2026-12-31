import { HTTPException } from 'hono/http-exception'

import type { Token } from '../../types'
import { toQueryParams } from '../../utils/objectToQuery'
import type {
  AnyOAuthErrorResponse,
  AnyOAuthProvider,
  AnyOAuthTokenResponse,
  AnyOAuthUser,
} from './types'

const AUTHORIZE_URL = 'https://api.anyoauth.com/authorize'
const TOKEN_URL = 'https://api.anyoauth.com/v1/token'
const PROFILE_URL = 'https://api.anyoauth.com/v1/profile'

const providers: AnyOAuthProvider[] = ['google', 'github', 'email']

type AnyOAuthAuthFlow = {
  client_id: string
  client_secret: string
  provider: AnyOAuthProvider
  redirect_uri: string
  state: string
  codeVerifier: string
  codeChallenge: string
  code: string | undefined
}

function getErrorMessage(data: unknown, fallback: string): string {
  if (data !== null && typeof data === 'object') {
    const error = data as AnyOAuthErrorResponse
    return error.message ?? error.error_description ?? error.error ?? fallback
  }
  return fallback
}

export class AuthFlow {
  client_id: string
  client_secret: string
  provider: AnyOAuthProvider
  redirect_uri: string
  state: string
  code_verifier: string
  code_challenge: string
  code: string | undefined
  token: Token | undefined
  refresh_token: Token | undefined
  granted_scopes: string[] | undefined
  user: Partial<AnyOAuthUser> | undefined

  constructor({
    client_id,
    client_secret,
    provider,
    redirect_uri,
    state,
    codeVerifier,
    codeChallenge,
    code,
  }: AnyOAuthAuthFlow) {
    if (client_id === undefined || client_secret === undefined) {
      throw new HTTPException(400, {
        message: 'Required parameters were not found. Please provide them to proceed.',
      })
    }

    // AnyOAuth requires a state of at least 16 characters. A short custom state
    // would otherwise only fail after the redirect to the provider.
    if (!state || state.length < 16) {
      throw new HTTPException(400, {
        message: 'The state parameter must be at least 16 characters long.',
      })
    }

    if (!providers.includes(provider)) {
      throw new HTTPException(400, {
        message: 'Invalid provider. Supported providers are google, github and email.',
      })
    }

    this.client_id = client_id
    this.client_secret = client_secret
    this.provider = provider
    this.redirect_uri = redirect_uri
    this.state = state
    this.code_verifier = codeVerifier
    this.code_challenge = codeChallenge
    this.code = code
    this.token = undefined
    this.refresh_token = undefined
    this.granted_scopes = undefined
    this.user = undefined
  }

  redirect(): string {
    const parsedOptions = toQueryParams({
      response_type: 'code',
      client_id: this.client_id,
      redirect_uri: this.redirect_uri,
      provider: this.provider,
      state: this.state,
      code_challenge: this.code_challenge,
      code_challenge_method: 'S256',
    })

    return `${AUTHORIZE_URL}?${parsedOptions}`
  }

  private async getTokenFromCode(): Promise<void> {
    const response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        grant_type: 'authorization_code',
        client_id: this.client_id,
        client_secret: this.client_secret,
        code: this.code,
        redirect_uri: this.redirect_uri,
        code_verifier: this.code_verifier,
      }),
    })

    const data = (await response.json().catch(() => undefined)) as
      | AnyOAuthTokenResponse
      | AnyOAuthErrorResponse
      | undefined

    if (
      !response.ok ||
      data === undefined ||
      !('access_token' in data) ||
      typeof data.access_token !== 'string' ||
      data.access_token.length === 0
    ) {
      throw new HTTPException(400, {
        message: getErrorMessage(data, 'Could not exchange the authorization code.'),
      })
    }

    this.token = {
      token: data.access_token,
      expires_in: data.expires_in,
    }
    this.granted_scopes = data.scope ? data.scope.split(' ').filter(Boolean) : []

    if (data.refresh_token) {
      this.refresh_token = {
        token: data.refresh_token,
      }
    }
  }

  async getUserData(): Promise<void> {
    await this.getTokenFromCode()

    const response = await fetch(PROFILE_URL, {
      headers: {
        Authorization: `Bearer ${this.token?.token}`,
        Accept: 'application/json',
      },
    })

    const data = (await response.json().catch(() => undefined)) as
      | AnyOAuthUser
      | AnyOAuthErrorResponse
      | undefined

    if (!response.ok || data === undefined) {
      throw new HTTPException(400, {
        message: getErrorMessage(
          data,
          response.statusText || 'Could not retrieve the AnyOAuth profile.'
        ),
      })
    }

    if (!('subject' in data) || typeof data.subject !== 'string' || data.subject.length === 0) {
      throw new HTTPException(400, {
        message: 'AnyOAuth returned a profile without a subject.',
      })
    }

    this.user = data
  }
}
