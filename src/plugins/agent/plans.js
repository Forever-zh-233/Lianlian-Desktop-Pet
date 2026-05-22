const fs = require('fs/promises')
const path = require('path')

let planDir = null
const MAX_PLAN_BYTES = 512 * 1024

function initAgentPlans(dataDir) {
  planDir = path.join(dataDir, 'agent-plans')
}

function getPlanDir() {
  return planDir || path.join(require('../../core/constants').DATA_DIR, 'agent-plans')
}

function safePlanId(id = '') {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 90)
}

function buildPlanId(now = Date.now()) {
  const date = new Date(now).toISOString().slice(0, 10).replace(/-/g, '')
  return `plan_${date}_${now.toString(36)}`
}

function getPlanFile(id) {
  const safe = safePlanId(id)
  if (!safe) throw new Error('计划 ID 无效')
  return path.join(getPlanDir(), safe + '.json')
}

function normalizeTask(task = {}, index = 0) {
  return {
    id: safePlanId(task.id || `t${index + 1}`),
    desc: String(task.desc || task.description || '').trim().slice(0, 500) || `任务 ${index + 1}`,
    state: ['todo', 'in_progress', 'done', 'abandoned', 'failed'].includes(task.state) ? task.state : 'todo',
    outcome: task.outcome === undefined || task.outcome === null ? '' : String(task.outcome).slice(0, 2000),
    toolCallCount: Math.max(0, parseInt(task.toolCallCount, 10) || 0),
    updatedAt: Number(task.updatedAt || Date.now()),
  }
}

function normalizePlan(plan = {}) {
  const now = Date.now()
  const tasks = Array.isArray(plan.tasks) ? plan.tasks : []
  return {
    id: safePlanId(plan.id || buildPlanId(now)),
    title: String(plan.title || 'Agent 计划').trim().slice(0, 200) || 'Agent 计划',
    state: ['todo', 'executing', 'done', 'abandoned', 'failed'].includes(plan.state) ? plan.state : 'executing',
    channel: String(plan.channel || 'pet').slice(0, 40),
    channelKey: String(plan.channelKey || 'desktop').slice(0, 120),
    userId: String(plan.userId || 'desktop-user').slice(0, 120),
    userName: String(plan.userName || '').slice(0, 120),
    tasks: tasks.map(normalizeTask).slice(0, 50),
    summary: String(plan.summary || '').slice(0, 4000),
    createdAt: Number(plan.createdAt || now),
    updatedAt: Number(plan.updatedAt || now),
  }
}

async function readPlan(file, fallback = null) {
  try {
    const stat = await fs.stat(file)
    if (!stat.isFile() || stat.size > MAX_PLAN_BYTES) return fallback
    return normalizePlan(JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '')))
  } catch {
    return fallback
  }
}

async function writePlan(plan) {
  const normalized = normalizePlan({ ...plan, updatedAt: Date.now() })
  const file = getPlanFile(normalized.id)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid + '-' + Date.now()
  await fs.writeFile(tmp, JSON.stringify(normalized, null, 2), 'utf8')
  await fs.rename(tmp, file)
  return normalized
}

function formatPlan(plan) {
  if (!plan) return '没有找到计划。'
  const lines = [
    `${plan.id} | ${plan.title} | ${plan.state}`,
    ...plan.tasks.map(task => `- ${task.id} [${task.state}] ${task.desc}${task.outcome ? `：${task.outcome}` : ''}`),
  ]
  if (plan.summary) lines.push(`总结：${plan.summary}`)
  return lines.join('\n')
}

async function createPlan(params = {}, context = {}) {
  const tasks = Array.isArray(params.tasks) ? params.tasks : []
  const plan = await writePlan({
    title: params.title,
    tasks,
    channel: context.channel,
    channelKey: context.channelKey,
    userId: context.userId,
    userName: context.userName,
  })
  return plan
}

async function listPlans(limit = 30) {
  await fs.mkdir(getPlanDir(), { recursive: true })
  const files = await fs.readdir(getPlanDir()).catch(() => [])
  const plans = []
  for (const name of files) {
    if (!/^plan_.*\.json$/.test(name)) continue
    const plan = await readPlan(path.join(getPlanDir(), name), null)
    if (plan) plans.push(plan)
  }
  return plans.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, Math.max(1, Math.min(100, parseInt(limit, 10) || 30)))
}

async function getPlan(planId) {
  const safe = safePlanId(planId)
  if (!safe) return null
  return readPlan(getPlanFile(safe), null)
}

async function updateTaskStatus(params = {}) {
  const plan = await getPlan(params.planId)
  if (!plan) throw new Error('计划不存在')
  const task = plan.tasks.find(item => item.id === safePlanId(params.taskId))
  if (!task) throw new Error('任务不存在')
  task.state = ['todo', 'in_progress', 'done', 'abandoned', 'failed'].includes(params.state) ? params.state : task.state
  task.outcome = params.outcome === undefined ? task.outcome : String(params.outcome || '').slice(0, 2000)
  task.toolCallCount = Math.max(0, parseInt(params.toolCallCount, 10) || task.toolCallCount || 0)
  task.updatedAt = Date.now()
  const allDone = plan.tasks.length > 0 && plan.tasks.every(item => item.state === 'done')
  plan.state = allDone ? 'done' : 'executing'
  return writePlan(plan)
}

async function checkPlanStatus(planId) {
  if (planId) return getPlan(planId)
  return listPlans(20)
}

async function finishPlan(params = {}) {
  const plan = await getPlan(params.planId)
  if (!plan) throw new Error('计划不存在')
  plan.state = 'done'
  plan.summary = String(params.summary || plan.summary || '').slice(0, 4000)
  return writePlan(plan)
}

async function abandonPlan(params = {}) {
  const plan = await getPlan(params.planId)
  if (!plan) throw new Error('计划不存在')
  plan.state = 'abandoned'
  plan.summary = String(params.reason || plan.summary || '').slice(0, 4000)
  return writePlan(plan)
}

module.exports = {
  initAgentPlans,
  safePlanId,
  buildPlanId,
  formatPlan,
  createPlan,
  listPlans,
  getPlan,
  updateTaskStatus,
  checkPlanStatus,
  finishPlan,
  abandonPlan,
}
