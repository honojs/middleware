import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const read = (command: string, args: string[]): string => {
  try {
    return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return ''
  }
}

for (const dir of readdirSync('packages')) {
  const cwd = join('packages', dir)
  const pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')) as {
    name: string
    version: string
    private?: boolean
  }
  const tag = `${pkg.name}@${pkg.version}`
  // A tag without a version on npm is a version that is staged and waits for approval
  if (
    pkg.private ||
    read('npm', ['view', tag, 'version']).trim() ||
    read('git', ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`]).trim()
  ) {
    continue
  }
  // `pnpm pack` replaces the `workspace:` ranges, which `npm` does not understand
  const out = mkdtempSync(join(tmpdir(), 'stage-'))
  execFileSync('pnpm', ['pack', '--pack-destination', out], { cwd, stdio: 'inherit' })
  execFileSync(
    'npm',
    [
      'stage',
      'publish',
      join(out, readdirSync(out)[0] ?? ''),
      '--provenance',
      '--access',
      'public',
    ],
    { stdio: 'inherit' }
  )
}
