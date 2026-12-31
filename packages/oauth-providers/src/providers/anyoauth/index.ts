import type { OAuthVariables } from '../../types'
import type { AnyOAuthUser } from './types'
export { anyoauthAuth } from './anyoauthAuth'
export * from './types'

declare module 'hono' {
  interface ContextVariableMap extends OAuthVariables {
    'user-anyoauth': Partial<AnyOAuthUser> | undefined
  }
}
