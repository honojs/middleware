import assert from 'node:assert'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { env } from 'node:process'

const initCwd = env['INIT_CWD']

assert(initCwd, 'INIT_CWD environment variable is not set')

const readJson = async (path: string) =>
  JSON.parse(await readFile(path, 'utf-8')) as Record<string, unknown>

const { version } = await readJson(join(initCwd, 'package.json'))
assert(typeof version === 'string' && version !== '0.0.0', `${initCwd}/package.json has no version`)

const denoJsonPath = join(initCwd, 'deno.json')
await writeFile(
  denoJsonPath,
  JSON.stringify({ ...(await readJson(denoJsonPath)), version }, null, 2)
)
execFileSync('vp', ['fmt', denoJsonPath], { stdio: 'inherit' })
