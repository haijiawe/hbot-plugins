#!/usr/bin/env node
// 校验仓库根目录的 market.json：Ed25519 签名、撤销记录签名、包大小与 SHA-256。
// 只使用 Node 内置模块。

import { createPublicKey, createHash, verify } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MARKET_SCHEMA = 'hbot.plugin-market/v1'
const REVOCATION_SCHEMA = 'hbot.plugin-revocation/v1'
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

function fail(message) {
  console.error(`verify-market: ${message}`)
  process.exit(1)
}

function signingInput(entry) {
  return `${MARKET_SCHEMA}\n${entry.id}\n${entry.version}\n${entry.sha256}\n${entry.file}\n${entry.size}`
}

function normalizedVersion(version) {
  const trimmed = String(version || '').trim()
  return trimmed === '' || trimmed === '*' ? '*' : trimmed
}

function revocationSigningInput(entry) {
  return `${REVOCATION_SCHEMA}\n${entry.id}\n${normalizedVersion(entry.version)}\n${entry.reason}`
}

const keyText = readFileSync(join(ROOT, 'market-key.pub'), 'utf8').trim()
const keyBytes = Buffer.from(keyText, 'base64')
if (keyBytes.length !== 32) fail('market-key.pub 必须是 32 字节 base64 公钥')
const publicKey = createPublicKey({
  key: Buffer.concat([SPKI_PREFIX, keyBytes]),
  format: 'der',
  type: 'spki',
})

const index = JSON.parse(readFileSync(join(ROOT, 'market.json'), 'utf8'))
if (index.schemaVersion !== MARKET_SCHEMA) fail(`schemaVersion 必须是 ${MARKET_SCHEMA}`)
if (!Array.isArray(index.plugins) || index.plugins.length === 0) fail('plugins 不能为空')

const seen = new Set()
for (const entry of index.plugins) {
  if (seen.has(entry.id)) fail(`插件 id 重复：${entry.id}`)
  seen.add(entry.id)
  if (!verify(null, Buffer.from(signingInput(entry)), publicKey, Buffer.from(String(entry.signature), 'base64'))) {
    fail(`插件 ${entry.id} 的索引签名无效`)
  }
  const file = join(ROOT, entry.file)
  if (!existsSync(file)) fail(`插件 ${entry.id} 的包不存在：${entry.file}`)
  const bytes = readFileSync(file)
  if (bytes.length !== entry.size) fail(`插件 ${entry.id} 的大小不符：索引 ${entry.size}，实际 ${bytes.length}`)
  const digest = createHash('sha256').update(bytes).digest('hex')
  if (digest !== entry.sha256) fail(`插件 ${entry.id} 的 SHA-256 不符`)
  console.log(`ok ${entry.id} v${entry.version} (${entry.file})`)
}

const revoked = Array.isArray(index.revoked) ? index.revoked : []
for (const entry of revoked) {
  if (
    !verify(
      null,
      Buffer.from(revocationSigningInput(entry)),
      publicKey,
      Buffer.from(String(entry.signature), 'base64'),
    )
  ) {
    fail(`撤销记录 ${entry.id}（${normalizedVersion(entry.version)}）签名无效`)
  }
  console.log(`ok revoked ${entry.id} ${normalizedVersion(entry.version)}`)
}

console.log(`market ok: ${index.plugins.length} 个插件，${revoked.length} 条撤销`)