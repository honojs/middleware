import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import type { ResolvedConfig } from 'vite'
import { afterEach, describe, expect, it } from 'vitest'
import { inertiaPages } from './vite'

describe('inertiaPages', () => {
  const dirs: string[] = []

  const createProjectRoot = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'inertia-vite-root-'))
    dirs.push(dir)
    return dir
  }

  afterEach(() => {
    for (const dir of dirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('resolves default pagesDir and outFile relative to the Vite project root', async () => {
    const projectRoot = createProjectRoot()
    mkdirSync(join(projectRoot, 'app', 'pages', 'Posts'), { recursive: true })
    writeFileSync(
      join(projectRoot, 'app', 'pages', 'Home.tsx'),
      'export default function Home() {}'
    )
    writeFileSync(
      join(projectRoot, 'app', 'pages', 'Posts', 'Show.tsx'),
      'export default function Show() {}'
    )
    writeFileSync(
      join(projectRoot, 'app', 'pages', 'Layout.tsx'),
      'export default function Layout() {}'
    )

    const server = await createServer({
      root: projectRoot,
      configFile: false,
      logLevel: 'silent',
      server: { middlewareMode: true },
      plugins: [inertiaPages()],
    })
    try {
      const generated = readFileSync(join(projectRoot, 'app', 'pages.gen.ts'), 'utf8')
      expect(generated).toContain("export type PageName = 'Home' | 'Posts/Show'")
      expect(generated).not.toContain("'Layout'")
    } finally {
      await server.close()
    }
  })

  it('resolves custom relative pagesDir and outFile relative to the Vite project root', async () => {
    const projectRoot = createProjectRoot()
    mkdirSync(join(projectRoot, 'src', 'views'), { recursive: true })
    mkdirSync(join(projectRoot, 'src', 'generated'), { recursive: true })
    writeFileSync(
      join(projectRoot, 'src', 'views', 'About.tsx'),
      'export default function About() {}'
    )

    const server = await createServer({
      root: projectRoot,
      configFile: false,
      logLevel: 'silent',
      server: { middlewareMode: true },
      plugins: [
        inertiaPages({
          pagesDir: 'src/views',
          outFile: 'src/generated/pages.ts',
        }),
      ],
    })
    try {
      const generated = readFileSync(join(projectRoot, 'src', 'generated', 'pages.ts'), 'utf8')
      expect(generated).toContain("export type PageName = 'About'")
    } finally {
      await server.close()
    }
  })

  it('uses config.root during buildStart after configResolved', async () => {
    const projectRoot = createProjectRoot()
    mkdirSync(join(projectRoot, 'app', 'pages'), { recursive: true })
    writeFileSync(
      join(projectRoot, 'app', 'pages', 'Dashboard.tsx'),
      'export default function Dashboard() {}'
    )

    const plugin = inertiaPages()
    const configResolved = plugin.configResolved
    const buildStart = plugin.buildStart
    if (typeof configResolved === 'function') {
      await configResolved.call({} as never, { root: projectRoot } as ResolvedConfig)
    }
    if (typeof buildStart === 'function') {
      await buildStart.call({} as never, {} as never)
    }

    const generated = readFileSync(join(projectRoot, 'app', 'pages.gen.ts'), 'utf8')
    expect(generated).toContain("export type PageName = 'Dashboard'")
  })
})
