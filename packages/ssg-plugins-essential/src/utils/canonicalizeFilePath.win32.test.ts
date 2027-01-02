import type * as NodePath from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { canonicalizeFilePath } from './canonicalizeFilePath'

// Use the Windows path rules, so that this is also tested on Linux and macOS
vi.mock('node:path', async (importOriginal) => {
  const { win32 } = await importOriginal<typeof NodePath>()
  return { ...win32, default: win32 }
})

describe('canonicalizeFilePath on Windows', () => {
  it('should return a routePath with forward slashes for nested pages', () => {
    const post = canonicalizeFilePath(
      'static\\blog\\post-1.html',
      './static',
      'https://example.com'
    )
    expect(post.routePath).toBe('/blog/post-1')
    expect(post.url).toBe('https://example.com/blog/post-1')

    const index = canonicalizeFilePath(
      'static\\docs\\index.html',
      './static',
      'https://example.com'
    )
    expect(index.routePath).toBe('/docs/')
    expect(index.url).toBe('https://example.com/docs/')
  })
})
