export type AnyOAuthProvider = 'google' | 'github' | 'email'

export type AnyOAuthErrorResponse = {
  error?: string
  error_description?: string
  message?: string
}

export type AnyOAuthTokenResponse = {
  access_token: string
  token_type: string
  expires_in: number
  scope: string
  refresh_token?: string
}

export type AnyOAuthUser = {
  subject: string
  provider: AnyOAuthProvider
  providerSubject?: string
  name: string | null
  username: string | null
  email: string | null
  emailVerified: boolean
  avatarUrl: string | null
}
