import type { SSGPlugin } from 'hono/ssg'
import { DEFAULT_OUTPUT_DIR } from 'hono/ssg'
import path from 'node:path'
import { canonicalizeFilePath } from '../utils/canonicalizeFilePath'

const XML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  "'": '&apos;',
  '"': '&quot;',
  '>': '&gt;',
  '<': '&lt;',
}

// https://www.sitemaps.org/protocol.html#escaping
const escapeXml = (value: string): string => value.replace(/[&'"<>]/g, (char) => XML_ENTITIES[char])

/**
 * Sitemap plugin options.
 */
export type SitemapPluginOptions = {
  /** The base URL of the site, used to generate full URLs in the sitemap. */
  baseUrl: string
  /** Whether to canonicalize URLs in the sitemap. If true, URLs ending with `.html` are canonicalized to remove the extension (e.g., `/foo.html` -> `/foo`). URLs ending with `index.html` are always canonicalized. Default is true. */
  canonicalize?: boolean
}

/**
 * Sitemap plugin for Hono SSG.
 *
 * Generates a `sitemap.xml` file based on the files generated during the SSG process.
 *
 * @param options - Options for the sitemap plugin.
 * @returns A SSGPlugin to create the sitemap.
 */
export const sitemapPlugin = ({
  baseUrl,
  canonicalize = true,
}: SitemapPluginOptions): SSGPlugin => {
  return {
    afterGenerateHook: async (result, fsModule, options) => {
      const outputDir = options?.dir ?? DEFAULT_OUTPUT_DIR
      const filePath = path.join(outputDir, 'sitemap.xml')

      const urls = result.files
        .filter((file) => file.endsWith('.html'))
        .map((file) => canonicalizeFilePath(file, outputDir, baseUrl, canonicalize).url)

      const siteMapText = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `<url><loc>${escapeXml(url)}</loc></url>`).join('\n')}
</urlset>
`
      await fsModule.writeFile(filePath, siteMapText)
    },
  }
}
