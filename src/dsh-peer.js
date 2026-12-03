import { createRequire } from 'node:module'
import { join } from 'node:path'

let cached

/** Resolve the peer from this package in tests, then from the active DSH installation. */
export function dshLlm() {
  if (cached) return cached
  const attempts = [() => createRequire(import.meta.url)('@deepseek-ai/dsh-llm')]
  if (typeof process.env.DSH_INSTALL_DIR === 'string' && process.env.DSH_INSTALL_DIR !== '') {
    attempts.push(() => createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'))('@deepseek-ai/dsh-llm'))
  }
  let lastError
  for (const attempt of attempts) {
    try { cached = attempt(); return cached } catch (error) { lastError = error }
  }
  throw new Error('The DSH runtime peer @deepseek-ai/dsh-llm is not resolvable', { cause: lastError })
}

export function tryDshLlm() {
  try { return dshLlm() } catch { return undefined }
}
