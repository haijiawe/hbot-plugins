# 贡献插件

1. 新建 `catalog/<plugin-id>/`，目录名必须与 `plugin.json` 的 `id` 一致。
2. `plugin.json` 使用 `schemaVersion: "hbot.plugin/v1"`，遵循 H-Bot 插件清单校验规则；必填 `id`、`name`、`version`（`x.y.z`）、`permissions`、`tools` 或 `hooks`。
3. 插件只能包含普通文件，不允许符号链接；单个插件最多 200 个文件、解包后不超过 8 MiB。
4. 依赖其他插件时在清单 `dependencies` 中声明（最多 16 项，版本要求支持 `*` / 比较 / `^` / `~`）。
5. 在 PR 描述里写清插件 id、版本、用途，以及它使用的权限（`network` / `command` / `read` 等）。

合入后由 GitHub Actions 自动打包、签名并更新 `market.json` 与 `<id>-<version>.json`。