// Runs Vitest with an upper-case drive letter. On Windows a shell started in `e:\Inventra` makes the
// test workers load a second copy of Vitest (file:///e:/… vs file:///E:/…), and every describe()
// fails with "Cannot read properties of undefined (reading 'config')" / "failed to find the runner".
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const upper = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase())
const cli = upper(createRequire(import.meta.url).resolve('vitest/package.json')).replace(
  /package\.json$/,
  'vitest.mjs',
)
const r = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], {
  cwd: upper(process.cwd()),
  stdio: 'inherit',
})
process.exit(r.status ?? 1)
