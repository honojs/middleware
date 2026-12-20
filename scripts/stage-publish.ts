import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const read = (command: string, args: string[], cwd?: string): string =>
  spawnSync(command, args, { cwd, encoding: 'utf8' }).stdout?.trim() ?? ''

const ok = (command: string, args: string[], cwd?: string): boolean =>
  spawnSync(command, args, { cwd, stdio: 'inherit' }).status === 0

const staged: string[] = []
const failed: string[] = []

for (const dir of readdirSync('packages')) {
  const cwd = join('packages', dir)
  let pkg: { name: string; version: string; private?: boolean }
  try {
    pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')) as typeof pkg
  } catch {
    continue
  }
  const tag = `${pkg.name}@${pkg.version}`
  if (
    pkg.private ||
    read('npm', ['view', tag, 'version']) !== '' ||
    read('git', ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`]) !== ''
  ) {
    continue
  }
  // `pnpm pack` replaces the `workspace:` ranges, which `npm` does not understand
  const out = mkdtempSync(join(tmpdir(), 'stage-'))
  const tarball = ok('pnpm', ['pack', '--pack-destination', out], cwd)
    ? readdirSync(out).find((file) => file.endsWith('.tgz'))
    : undefined
  if (
    tarball &&
    ok('npm', ['stage', 'publish', join(out, tarball), '--provenance', '--access', 'public'])
  ) {
    staged.push(tag)
  } else {
    failed.push(tag)
  }
}

console.log(`Staged: ${staged.join(', ') || 'none'}`)

// A tag marks a version as staged, so that the next run does not stage it again while it waits for approval
if (!ok('pnpm', ['changeset', 'git-tag'])) {
  throw new Error('changeset git-tag failed')
}
if (failed.length > 0) {
  for (const tag of failed) {
    ok('git', ['tag', '-d', tag])
  }
  if (staged.length > 0) {
    ok('git', ['push', 'origin', ...staged.map((tag) => `refs/tags/${tag}`)])
  }
  throw new Error(`Failed to stage: ${failed.join(', ')}`)
}
