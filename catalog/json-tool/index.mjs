export function activate(ctx) {
  ctx.registerTool(
    {
      id: 'json.pretty',
      label: 'JSON 格式化',
      description: '解析并格式化 JSON 文本',
      risk: 'read',
    },
    ({ text }) => {
      const parsed = JSON.parse(String(text || ''))
      const raw = Number(ctx.getConfig().indent ?? 2)
      const indent = raw === 4 ? 4 : 2
      return { ok: true, formatted: JSON.stringify(parsed, null, indent) }
    },
  )
}