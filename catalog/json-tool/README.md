# 可选 Node 插件示例

这是 `hbot.plugin/v1` 的 `node` 传输示例：插件入口是 `index.mjs`，由宿主通过
`CommandRunner` 启动**用户环境里的 `node`** 执行；宿主自身不依赖 Node。
同时演示四样插件工作台能力：`configSchema` 配置表单、声明式 `ui.pages` 工作面
（无脚本，由宿主按 `text` / `kv` / `tool` 渲染）、交互式 `ui.interactive` 工作面
（`ui/playground.html` 在插件独立 loopback 沙盒 origin 里运行，经注入的 `window.HBotPlugin`
用 `postMessage` 调用 `json.pretty`）与市场元数据 / 详情（`readme` / `changelog` / 工具列表）。

使用方式：

1. 把本目录复制到项目的 `.hbot/plugin-catalog/json-tool/`；
2. 打开「配置工作台 → 插件」或 Bot 详情「插件」页签，在市场里点安装；
3. 在项目的 `.hbot/agent.json` 里设置 Node 程序（**不要**把 `node` 放进
   `allowedPrograms`，那是 `run_command` 的白名单）：

```json
{
  "pluginNode": "node"
}
```

也可以用环境变量 `HBOT_PLUGIN_NODE=node`（或 node 的绝对路径）。`pluginNode` 与
`allowedPrograms` 是两条独立授权：放行插件不等于让 Agent 能直接跑 `node -e`。

4. 在插件的「配置」页签选缩进（2 / 4）并保存到 `.hbot/plugins/json-tool/config.json`，
   Node 适配器通过 `ctx.getConfig()` 读这份配置；
5. 在「工作面」或「工具」页签直接点「运行工具」试跑 `json.pretty`（表单来自
   `inputSchema`，默认参数 `{"text":"{\"a\":1}"}`）；
6. 在「工作面 → 交互式示例」里编辑 JSON 并点「格式化」：宿主先在 `127.0.0.1` 随机端口起
   本插件专用的沙盒服务，iframe 加载 `ui/playground.html`，页面外置脚本经
   `window.HBotPlugin.callTool('json.pretty', { text })` 调工具，结果以 Promise 返回并显示。
   沙盒响应 CSP 禁止联网（`connect-src 'none'`）、禁止内联脚本，页面只能加载 `ui/` 内同源
   外置脚本与样式。

更新：把新版本放进 `.hbot/plugin-catalog/json-tool/` 并提高 `version`，市场会显示
「更新到 vX.Y.Z」；覆盖更新保留已安装清单的 `enabled` 与 `config.json`，失败回滚旧目录。

注意：Node 插件能读写文件、访问网络、起子进程，不是 QuickJS 沙箱；最低沙箱档是
`danger`，只在明确需要 Node 生态时启用。不需要 Node 的工具应优先用 `command`
或 `http` 传输。

配置注入对三种传输都生效：Node 用 `ctx.getConfig()`（`HBOT_PLUGIN_CONFIG`），`command`
从环境变量 `HBOT_PLUGIN_CONFIG` 读，`http` 在传输里加 `"includeConfig": true` 时收到
`{"args": …, "config": …}`（缺省请求体仍然只是工具参数）。

## 宿主版本范围与配置 schema 提示

- 可选 `minHostVersion` / `maxHostVersion`（`x.y.z`，含端点）：不覆盖当前宿主时，市场会
  标出「不兼容当前宿主」，安装或更新需在页内确认条里显式放行（后端命令传
  `allowIncompatible: true`）。
- `title` / `description` 可写多语言对象，例如 `{ "default": "Indent spaces", "zh": "缩进空格数" }`；
  当前界面语言缺译文时回落 `default`。
- 字段可加 `showIf`（`equals` / `notEquals` / `oneOf` 引用另一个字段）、`control`
  （`text` / `textarea` / `password` / `code` / `model` / `bot` / `platform` / `tool`）、
  `language`（配合 `code`）与 `placeholder`；本示例的 `indent` 演示多语言，`text` 演示
  `textarea`。
- 交互式工作面：`ui.interactive` 每项写 `id` / `title` / `description` / `permissions`（清单
  子集）/ `entry`（必须在 `ui/` 目录内、以 `.html` 结尾）/ `height`（200–1200），与
  `ui.pages` 合计不超过 8 个且共用 `id` 命名空间。入口只允许外置脚本；桥接 API 为
  `window.HBotPlugin.onInit(fn)`、`onTheme(fn)`、`callTool(toolId, args) -> Promise`，
  宿主只放行当前插件 `tools` 中声明的工具。

## 发布到远端插件市场

```powershell
node scripts/pack-plugin-market.mjs keygen       # 生成 market-key.pem 并打印 pluginMarketKey
node scripts/pack-plugin-market.mjs pack --catalog examples/plugins --key market-key.pem --out market-site
```

把 `market-site` 托管到 HTTPS 静态站点，在项目 `.hbot/agent.json` 里填：

```json
{
  "pluginMarket": "https://你的站点/market.json",
  "pluginMarketKey": "keygen 打印的 base64 公钥"
}
```

然后在插件工作台的市场页头点「同步远端市场」。索引项与每个插件包都会验 Ed25519 签名和
SHA-256，全部校验通过才会替换 `.hbot/plugin-catalog/<id>`。