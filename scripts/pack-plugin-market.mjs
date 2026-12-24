#!/usr/bin/env node
// 打包并签名远端插件市场索引（hbot.plugin-market/v1）。
//
// 用法：
//   node scripts/pack-plugin-market.mjs keygen
//       生成 Ed25519 私钥 market-key.pem，并打印可填进 agent.json 的 pluginMarketKey
//       （base64 编码的 32 字节原始公钥）。
//   node scripts/pack-plugin-market.mjs pack --catalog <目录> --key <market-key.pem> --out <输出目录> [--revocations <撤销列表.json>]
//       扫描 <目录> 下每个含 plugin.json 的子目录，生成 <id>-<version>.json 插件包与
//       market.json 签名索引。可选 --revocations 指向一个 JSON 数组，每项
//       { "id": "greeter", "version": "1.0.0", "reason": "安全漏洞" }；version 省略或
//       "*" 表示撤销该插件全部版本。撤销记录会和插件项一样用同一私钥签名，写进索引的
//       "revoked" 字段；同步时会跳过被撤销版本并移除本地目录里命中的插件目录。
//       把输出目录整个托管到 HTTPS 静态站点，再把 market.json 的
//       URL 写进项目 .hbot/agent.json 的 pluginMarket 即可在插件工作台点「同步远端市场」。
//
// 只依赖 Node 内置模块；不加依赖、不联网。

import { createPrivateKey, generateKeyPairSync, sign, createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, lstatSync, writeFileSync, existsSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

const MARKET_SCHEMA = 'hbot.plugin-market/v1'
const REVOCATION_SCHEMA = 'hbot.plugin-revocation/v1'
const PACKAGE_SCHEMA = 'hbot.plugin-package/v1'
const MAX_FILES = 200
const MAX_BYTES = 8 * 1024 * 1024
const MAX_REVOCATIONS = 128
const PLUGIN_ID_RE = /^[a-z][a-z0-9-]{1,39}$/
const SEMVER_RE = /^\d+\.\d+\.\d+$/

function fail(message) {
  console.error(`pack-plugin-market: ${message}`)
  process.exit(1)
}

function signingInput(entry) {
  return `${MARKET_SCHEMA}\n${entry.id}\n${entry.version}\n${entry.sha256}\n${entry.file}\n${entry.size}`
}

function revocationSigningInput(entry) {
  return `${REVOCATION_SCHEMA}\n${entry.id}\n${entry.version}\n${entry.reason}`
}

function signRevocations(filePath, privateKey) {
  if (!filePath) return []
  if (!existsSync(filePath)) fail(`--revocations 不存在：${filePath}`)
  let raw
  try {
    raw = JSON.parse(readFileSync(filePath, 'utf8'))
  } catch (error) {
    fail(`--revocations 不是合法 JSON：${error.message}`)
  }
  if (!Array.isArray(raw)) fail('--revocations 必须是 JSON 数组')
  if (raw.length > MAX_REVOCATIONS) fail(`--revocations 最多 ${MAX_REVOCATIONS} 条`)
  const seen = new Set()
  const revoked = []
  for (let index = 0; index < raw.length; index += 1) {
    const item = raw[index]
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      fail(`--revocations[${index}] 必须是对象`)
    }
    const id = typeof item.id === 'string' ? item.id.trim() : ''
    if (!PLUGIN_ID_RE.test(id)) {
      fail(`--revocations[${index}].id 必须是小写字母开头、2–40 位字母/数字/连字符`)
    }
    const rawVersion = typeof item.version === 'string' ? item.version.trim() : ''
    const version = rawVersion === '' || rawVersion === '*' ? '*' : rawVersion
    if (version !== '*' && !SEMVER_RE.test(version)) {
      fail(`--revocations[${index}].version 必须是 x.y.z、* 或留空`)
    }
    const reason = typeof item.reason === 'string' ? item.reason : ''
    if ([...reason].length > 200) fail(`--revocations[${index}].reason 不能超过 200 字`)
    const identity = `${id}\n${version}`
    if (seen.has(identity)) fail(`--revocations 重复：${id}（${version}）`)
    seen.add(identity)
    const entry = {
      id,
      version: rawVersion,
      reason,
      signature: '',
    }
    entry.signature = sign(null, Buffer.from(revocationSigningInput({ ...entry, version })), privateKey).toString(
      'base64',
    )
    revoked.push(entry)
  }
  return revoked
}

function keygen() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' })
  const der = publicKey.export({ type: 'spki', format: 'der' })
  // Ed25519 SPKI DER 的最后 32 字节就是原始公钥（前 12 字节是固定前缀）。
  const raw = der.subarray(der.length - 32)
  writeFileSync('market-key.pem', pem)
  console.log('已写入 Ed25519 私钥：market-key.pem（请妥善保管，不要提交进仓库）')
  console.log(`pluginMarketKey（base64）：${raw.toString('base64')}`)
}

function walk(dir, base, files) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name)
    const stat = lstatSync(full)
    if (stat.isSymbolicLink()) fail(`插件目录不允许符号链接：${relative(base, full)}`)
    if (stat.isDirectory()) {
      walk(full, base, files)
      continue
    }
    if (!stat.isFile()) continue
    const rel = relative(base, full).split(sep).join('/')
    if (rel === 'config.json') continue // 用户自己的配置不进包
    files.push([rel, readFileSync(full)])
  }
}

function pack(catalogDir, keyPath, outDir, revocationsPath) {
  if (!existsSync(catalogDir)) fail(`--catalog 不存在：${catalogDir}`)
  if (!existsSync(keyPath)) fail(`--key 不存在：${keyPath}`)
  const privateKey = createPrivateKey(readFileSync(keyPath))
  const revoked = signRevocations(revocationsPath, privateKey)
  mkdirSync(outDir, { recursive: true })
  const plugins = []
  for (const name of readdirSync(catalogDir).sort()) {
    const pluginDir = join(catalogDir, name)
    const manifestPath = join(pluginDir, 'plugin.json')
    if (!existsSync(manifestPath)) continue
    let manifest
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    } catch (error) {
      fail(`${name}/plugin.json 不是合法 JSON：${error.message}`)
    }
    if (manifest.schemaVersion !== 'hbot.plugin/v1') fail(`${name} 的 schemaVersion 必须是 hbot.plugin/v1`)
    if (manifest.id !== name) fail(`${name} 目录名必须与清单 id 一致`)
    const files = []
    walk(pluginDir, pluginDir, files)
    if (files.length > MAX_FILES) fail(`${name} 文件数超过 ${MAX_FILES}`)
    let total = 0
    const map = {}
    for (const [rel, bytes] of files) {
      total += bytes.length
      if (total > MAX_BYTES) fail(`${name} 总大小超过 8 MiB`)
      map[rel] = bytes.toString('base64')
    }
    const packageBytes = Buffer.from(
      JSON.stringify({ schemaVersion: PACKAGE_SCHEMA, id: manifest.id, version: manifest.version, files: map }),
    )
    const file = `${manifest.id}-${manifest.version}.json`
    writeFileSync(join(outDir, file), packageBytes)
    const entry = {
      id: manifest.id,
      name: String(manifest.name || ''),
      version: String(manifest.version || ''),
      description: String(manifest.description || ''),
      category: String(manifest.category || ''),
      tags: Array.isArray(manifest.tags) ? manifest.tags.map(String) : [],
      author: String(manifest.author || ''),
      homepage: String(manifest.homepage || ''),
      file,
      sha256: createHash('sha256').update(packageBytes).digest('hex'),
      size: packageBytes.length,
      signature: '',
    }
    entry.signature = sign(null, Buffer.from(signingInput(entry)), privateKey).toString('base64')
    plugins.push(entry)
    console.log(`已打包 ${entry.id} v${entry.version}（${packageBytes.length} 字节）`)
  }
  if (plugins.length === 0) fail('目录里没有找到含 plugin.json 的插件')
  const index = { schemaVersion: MARKET_SCHEMA, plugins }
  if (revoked.length > 0) index.revoked = revoked
  writeFileSync(join(outDir, 'market.json'), `${JSON.stringify(index, null, 2)}\n`)
  console.log(`已写入签名索引：${join(outDir, 'market.json')}（${plugins.length} 个插件${revoked.length > 0 ? `，${revoked.length} 条撤销` : ''}）`)
  console.log(`下一步：托管 ${resolve(outDir)}，把 market.json 的 URL 填进 .hbot/agent.json 的 pluginMarket`)
}

const [command, ...rest] = process.argv.slice(2)
if (command === 'keygen') {
  keygen()
} else if (command === 'pack') {
  const options = {}
  for (let index = 0; index < rest.length; index += 2) {
    options[rest[index]?.replace(/^--/, '')] = rest[index + 1]
  }
  if (!options.catalog || !options.key || !options.out) {
    fail(
      '用法：pack --catalog <插件目录> --key <market-key.pem> --out <输出目录> [--revocations <撤销列表.json>]',
    )
  }
  pack(options.catalog, options.key, options.out, options.revocations)
} else {
  fail('用法：keygen | pack --catalog <目录> --key <market-key.pem> --out <输出目录>')
}