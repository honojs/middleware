import type { Context } from 'hono'

export const checkIssuerUrl = (issuer: URL): void => {
  // Technically RFC 8414 does not permit a localhost HTTPS exemption, but this will be necessary for ease of testing
  if (
    issuer.protocol !== 'https:' &&
    issuer.hostname !== 'localhost' &&
    issuer.hostname !== '127.0.0.1'
  ) {
    throw new Error('Issuer URL must be HTTPS')
  }
  if (issuer.hash) {
    throw new Error(`Issuer URL must not have a fragment: ${issuer}`)
  }
  if (issuer.search) {
    throw new Error(`Issuer URL must not have a query string: ${issuer}`)
  }
}

export function isJsonContentType(contentType: string | undefined): boolean {
  return contentType?.split(';', 1)[0]?.trim().toLowerCase() === 'application/json'
}

/** OAuth request bodies are form-encoded (RFC 6749, RFC 7009). JSON is still accepted. */
export const readBody = (c: Context): Promise<unknown> =>
  c.req.header('Content-Type')?.includes('application/json') ? c.req.json() : c.req.parseBody()
