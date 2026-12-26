import type { Context } from 'hono'
import { bufferToFormData } from 'hono/utils/buffer'

// Decide by the media type alone, like `c.req.parseBody()`, so that the two can never disagree on a body
// ref: https://github.com/honojs/hono/blob/f740898a125172f74040fcbd6d75f3f5d1ea624e/src/validator/validator.ts#L25-L31
const isFormContentType = (contentType: string): boolean => {
  const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase()
  return mediaType === 'multipart/form-data' || mediaType === 'application/x-www-form-urlencoded'
}

export const getFormDataFromContext = async (ctx: Context): Promise<FormData> => {
  const contentType = ctx.req.header('Content-Type')
  if (!contentType || !isFormContentType(contentType)) {
    return new FormData()
  }

  const cache = ctx.req.bodyCache.formData
  if (cache) {
    return cache
  }

  const arrayBuffer = await ctx.req.arrayBuffer()
  const formData = await bufferToFormData(arrayBuffer, contentType)

  ctx.req.bodyCache.formData = formData

  return formData
}
