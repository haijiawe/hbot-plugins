# H-Bot 公共插件市场

这是 H-Bot（`haijiawe/H-Bot`）的公开插件仓库，提供经过签名的静态插件市场索引：

- 索引：`market.json`（`hbot.plugin-market/v1`）
- 插件包：`<id>-<version>.json`（`hbot.plugin-package/v1`）
- 验签公钥：`market-key.pub`（base64 编码的 32 字节 Ed25519 公钥）
- 插件源码：`catalog/<id>/`

## 在 H-Bot 中使用

在项目 `.hbot/agent.json` 中配置：

```json
{
  "pluginMarket": "https://raw.githubusercontent.com/haijiawe/hbot-plugins/main/market.json",
  "pluginMarketKey": "40n+QS1Qvk0SPFdXaIrRRrEguTDiYxofjpemKL1/4wI="
}
```

然后在插件工作台的插件市场区点击「同步远端市场」。同步会校验索引、每个插件包的大小、SHA-256 与 Ed25519 签名；全部通过后才写入项目的 `.hbot/plugin-catalog/`。

也可以用环境变量 `HBOT_PLUGIN_MARKET` / `HBOT_PLUGIN_MARKET_KEY` 覆盖。

## 发布者账号与发布流程

本仓库使用 GitHub 账号作为发布者身份：

1. 在 `catalog/<id>/` 添加插件源码，准备 `plugin.json`（可以声明 `author`、`homepage`、`dependencies` 等字段）。
2. 通过 Pull Request 提交；CI 会验证签名与包哈希。
3. 维护者审核合入 `main` 后，GitHub Actions 使用仓库 Secret `MARKET_KEY_PEM` 重新生成并提交 `market.json` 与 `<id>-<version>.json`。

也就是说，发布者账号就是能通过该仓库 PR 审核的 GitHub 账号；所有上架插件都由本仓库维护者用同一把市场密钥签名。

## 本地验证

```bash
node scripts/verify-market.mjs
```

会检查 `market.json` 中每个插件项和撤销记录的签名、包文件大小与 SHA-256。