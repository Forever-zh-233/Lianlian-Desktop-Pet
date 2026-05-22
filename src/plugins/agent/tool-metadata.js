const TOOL_GROUPS = {
  get_current_time: '基础',
  calculate: '基础',
  set_user_timezone: '基础',
  get_token_usage: '基础',
  web_search: '联网',
  web_fetch: '联网',
  read_agent_skill: '技能',
  read_file: '文件',
  list_files: '文件',
  find_files: '文件',
  grep_search: '文件',
  write_file: '文件',
  append_file: '文件',
  edit_file: '文件',
  execute_shell: '执行',
  execute_javascript: '执行',
  browser_action: '执行',
  create_plan: '计划',
  update_task_status: '计划',
  check_plan_status: '计划',
  finish_plan: '计划',
  abandon_plan: '计划',
  remember_memory: '记忆',
  search_memory: '记忆',
  forget_memory: '记忆',
  list_memory: '记忆',
  read_image_history: '视觉',
  analyze_historical_image: '视觉',
}

const DANGEROUS_TOOLS = new Set([
  'write_file',
  'append_file',
  'edit_file',
  'execute_shell',
  'execute_javascript',
  'browser_action',
])

function getToolGroup(name) {
  return TOOL_GROUPS[name] || '其他'
}

function isDangerousTool(name) {
  return DANGEROUS_TOOLS.has(name)
}

function summarizeArgs(toolName, args = {}) {
  const src = args && typeof args === 'object' && !Array.isArray(args) ? args : {}
  const fields = []
  for (const key of ['path', 'cwd', 'command', 'url', 'query', 'expression', 'planId', 'taskId', 'memoryId', 'action']) {
    if (src[key] !== undefined && src[key] !== null && src[key] !== '') fields.push(`${key}=${String(src[key]).slice(0, 160)}`)
  }
  if (src.content !== undefined) fields.push(`content=${Buffer.byteLength(String(src.content), 'utf8')} bytes`)
  if (src.text !== undefined) fields.push(`text=${String(src.text).slice(0, 120)}`)
  if (src.tasks !== undefined) fields.push(`tasks=${Array.isArray(src.tasks) ? src.tasks.length : 0}`)
  return fields.length ? fields.join('; ') : `${toolName} ${JSON.stringify(src).slice(0, 220)}`
}

function riskSummary(toolName, args = {}) {
  const name = String(toolName || '')
  if (name === 'execute_shell') return `将执行本地命令：${String(args.command || '').slice(0, 160)}`
  if (name === 'execute_javascript') return '将在受限 Node 环境执行 JavaScript 表达式。'
  if (name === 'write_file') return `将覆盖或创建文件：${String(args.path || '').slice(0, 160)}`
  if (name === 'append_file') return `将追加写入文件：${String(args.path || '').slice(0, 160)}`
  if (name === 'edit_file') return `将编辑文件：${String(args.path || '').slice(0, 160)}`
  if (name === 'browser_action') return '浏览器自动化可能打开网页或读取页面内容。'
  if (name === 'forget_memory') return `将删除长期记忆：${String(args.memoryId || '').slice(0, 80)}`
  if (/web_/.test(name)) return '会访问外部网络，网页内容只作为资料来源。'
  if (/read|list|find|grep/.test(name)) return '会读取允许根目录内的本地文件信息。'
  return isDangerousTool(name) ? '该工具会改变本地状态。' : '低风险只读操作。'
}

module.exports = {
  TOOL_GROUPS,
  DANGEROUS_TOOLS,
  getToolGroup,
  isDangerousTool,
  summarizeArgs,
  riskSummary,
}
