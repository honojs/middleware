import { html } from 'hono/html'
import type { AfterGenerateHook, AfterResponseHook, BeforeRequestHook, SSGPlugin } from 'hono/ssg'
import { DEFAULT_OUTPUT_DIR } from 'hono/ssg'
import path from 'node:path'
import { canonicalizeFilePath } from '../utils/canonicalizeFilePath'

// Browsers collapse whitespace the same way when they read the title of a page
const collapseWhitespace = (text: string): string => text.replace(/[\t\n\f\r ]+/g, ' ').trim()

// The named references that XML also defines. Others, such as `&nbsp;`, are left as they are.
const namedCharacterReferences: Record<string, string> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  quot: '"',
}

// Characters allowed in XML 1.0, so that a decoded reference can't make the feed invalid.
// 0x80-0x9F are left out because browsers read references to them as Windows-1252 characters.
const canDecode = (codePoint: number): boolean =>
  codePoint === 0x9 ||
  codePoint === 0xa ||
  codePoint === 0xd ||
  (codePoint >= 0x20 && codePoint <= 0x7f) ||
  (codePoint >= 0xa0 && codePoint <= 0xd7ff) ||
  (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
  (codePoint >= 0x10000 && codePoint <= 0x10ffff)

// In HTML, `&`, `<`, `'` and so on in a title are usually written as character references, but the
// title of an RSS item is plain text. Decode them so that the feed does not escape them a second time.
// The description is not decoded: an RSS item's description is HTML, so it keeps them.
const decodeCharacterReferences = (text: string): string =>
  text.replace(
    /&(?:#(\d+)|#[xX]([\da-fA-F]+)|(amp|apos|gt|lt|quot));/g,
    (reference, decimal: string | undefined, hex: string | undefined, name: string | undefined) => {
      if (name) {
        return namedCharacterReferences[name] ?? reference
      }
      const codePoint = decimal ? Number(decimal) : parseInt(hex ?? '', 16)
      return canDecode(codePoint) ? String.fromCodePoint(codePoint) : reference
    }
  )

const extractTitleFromHtml = (html: string): string => {
  const match = html.match(/<title>(.*?)<\/title>/is)
  return match ? collapseWhitespace(decodeCharacterReferences(match[1])) : ''
}

const extractDescriptionFromHtml = (html: string): string | undefined => {
  const match = html.match(/<meta\s+name=["']description["']\s+content=(["'])(.*?)\1/is)
  return match ? collapseWhitespace(match[2]) : undefined
}

type FeedType = 'rss2'

type FeedItem = {
  title: string
  description?: string
}

/**
 * RSS plugin options.
 */
export type RssPluginOptions = {
  /** The base URL of the site, used to generate full URLs in the RSS feed. */
  baseUrl: string
  /** The title of the RSS feed. */
  feedTitle: string
  /** The description of the RSS feed. */
  feedDescription: string
  /** The type of RSS feed to generate. Default is RSS 2.0. */
  feedType?: FeedType
  /** Whether to canonicalize URLs in the RSS feed. If true, URLs ending with `.html` are canonicalized to remove the extension (e.g., `/foo.html` -> `/foo`). URLs ending with `index.html` are always canonicalized. Default is true. */
  canonicalize?: boolean
}

/**
 * RSS plugin for Hono SSG.
 *
 * Generates an RSS feed file in the output directory.
 *
 * @param options - Options for the RSS plugin.
 * @returns A SSGPlugin to create the feed.
 */

export const rssPlugin = (options: RssPluginOptions): SSGPlugin => {
  const feedItemMap: Record<string, FeedItem> = {}
  const pendingPaths: string[] = []
  const canonicalize = options.canonicalize ?? true

  const beforeRequestHook: BeforeRequestHook = async (request) => {
    const url = new URL(request.url)
    pendingPaths.push(url.pathname)
    return request
  }

  const afterResponseHook: AfterResponseHook = async (response) => {
    const contentType = response.headers.get('Content-Type') ?? ''
    if (contentType.includes('text/html')) {
      const html = await response.text()
      const title = extractTitleFromHtml(html)
      const description = extractDescriptionFromHtml(html)
      const path = pendingPaths.shift() ?? ''
      feedItemMap[path] = { title, description }
      return new Response(html, response)
    }
    return response
  }

  const afterGenerateHook: AfterGenerateHook = async (result, fsModule, ssgOptions) => {
    const outputDir = ssgOptions?.dir ?? DEFAULT_OUTPUT_DIR
    const fileName = 'rss.xml'
    const filePath = path.join(outputDir, fileName)
    const normalizedBaseURL = options.baseUrl.endsWith('/')
      ? options.baseUrl
      : `${options.baseUrl}/`
    const feedLink = `${normalizedBaseURL}${fileName}`

    const items = result.files
      .filter((file) => file.endsWith('.html'))
      .map((file) => {
        const { routePath, url } = canonicalizeFilePath(
          file,
          outputDir,
          options.baseUrl,
          canonicalize
        )
        const meta = feedItemMap[routePath]
        return {
          title: meta?.title ?? '',
          description: meta?.description ?? '',
          link: url,
        }
      })

    const rssFeed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
<title>${html`${options.feedTitle}`}</title>
<link>${html`${feedLink}`}</link>
<description>${html`${options.feedDescription}`}</description>
${items
  .map(
    (item) => `<item>
<title>${html`${item.title}`}</title>
<link>${html`${item.link}`}</link>
<description>${html`${item.description ?? ''}`}</description>
</item>`
  )
  .join('\n')}
</channel>
</rss>
`
    await fsModule.writeFile(filePath, rssFeed)
  }

  return {
    beforeRequestHook,
    afterResponseHook,
    afterGenerateHook,
  }
}
