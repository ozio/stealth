import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '..')

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['inherit', 'pipe', 'pipe'],
    ...options
  })

  if (result.stdout) {
    process.stdout.write(result.stdout)
  }

  if (result.stderr) {
    process.stderr.write(result.stderr)
  }

  if (result.status !== 0) {
    const rendered = [command, ...args].join(' ')
    throw new Error(`Command failed: ${rendered}`)
  }

  return result.stdout
}

const consumerPackageJson = {
  name: 'playwright-stealth-smoke',
  private: true,
  type: 'module',
  scripts: {
    smoke: 'node smoke.mjs'
  }
}

const consumerSmokeScript = `import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import {
  addExtra,
  stealth,
  withStealth
} from '@mr_ozio/playwright-stealth'

assert.equal(typeof addExtra, 'function')
assert.equal(typeof stealth, 'function')
assert.equal(typeof withStealth, 'function')

async function runAddExtraFlow() {
  const browser = await addExtra(chromium).use(stealth()).launch({
    headless: true
  })

  try {
    const page = await browser.newPage()
    await page.goto('data:text/html,<title>smoke</title>', {
      waitUntil: 'domcontentloaded'
    })

    const snapshot = await page.evaluate(() => ({
      webdriver: navigator.webdriver,
      userAgent: navigator.userAgent,
      languages: navigator.languages
    }))

    assert.equal(snapshot.webdriver, false)
    assert.ok(!snapshot.userAgent.includes('HeadlessChrome'))
    assert.ok(Array.isArray(snapshot.languages) && snapshot.languages.length > 0)
    return snapshot
  } finally {
    await browser.close()
  }
}

async function runWithStealthFlow() {
  const browser = await withStealth(chromium).launch({
    headless: true
  })

  try {
    const context = await browser.newContext()
    const page = await context.newPage()
    await page.goto('data:text/html,<title>smoke-helper</title>', {
      waitUntil: 'domcontentloaded'
    })

    const snapshot = await page.evaluate(() => ({
      webdriver: navigator.webdriver,
      userAgent: navigator.userAgent
    }))

    assert.equal(snapshot.webdriver, false)
    assert.ok(!snapshot.userAgent.includes('HeadlessChrome'))
    return snapshot
  } finally {
    await browser.close()
  }
}

const addExtraSnapshot = await runAddExtraFlow()
const helperSnapshot = await runWithStealthFlow()

console.log(
  JSON.stringify(
    {
      ok: true,
      addExtraSnapshot,
      helperSnapshot
    },
    null,
    2
  )
)
`

let tempDir = ''
let tarballPath = ''

try {
  // Build explicitly so the smoke path works from a clean checkout, then pack
  // without lifecycle scripts to keep stdout machine-readable for --json.
  run('npm', ['run', 'build'])
  const packJson = run('npm', ['pack', '--json', '--ignore-scripts'])
  const packEntries = JSON.parse(packJson)
  const tarballName = packEntries.at(-1)?.filename

  if (!tarballName) {
    throw new Error('npm pack did not return a tarball filename')
  }

  tarballPath = path.join(repoRoot, tarballName)
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'playwright-stealth-smoke-'))

  await fs.writeFile(
    path.join(tempDir, 'package.json'),
    `${JSON.stringify(consumerPackageJson, null, 2)}\n`
  )
  await fs.writeFile(path.join(tempDir, 'smoke.mjs'), consumerSmokeScript)

  run('npm', ['install', 'playwright', tarballPath], { cwd: tempDir })
  run('npm', ['run', 'smoke'], { cwd: tempDir })
} finally {
  if (tarballPath) {
    await fs.rm(tarballPath, { force: true })
  }

  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
}
