import { HTTPException } from 'hono/http-exception'
import { toQueryParams } from '../../utils/objectToQuery'
import type { TwitchRevokingError } from './types'

export async function revokeToken(client_id: string, token: string): Promise<boolean> {
  const params = toQueryParams({
    client_id: client_id,
    token,
  })

  const res = await fetch('https://id.twitch.tv/oauth2/revoke', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params,
  })

  // Check HTTP status code first
  if (!res.ok) {
    // The body may not be JSON, so fall back to a generic error with the status
    const errorResponse = (await res.json().catch(() => null)) as TwitchRevokingError | null
    throw new HTTPException(400, {
      message: errorResponse?.message ?? `Token revocation failed with status: ${res.status}`,
    })
  }

  // Success case - Twitch returns 200 with empty body on successful revocation
  return true
}
