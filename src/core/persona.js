const path = require('path')
const fs = require('fs')

class PersonaManager {
  constructor(dataDir) {
    this.dataDir = dataDir
    this._cache = new Map()
    this._currentPersona = 'default'
  }

  _coreDir() { return path.join(this.dataDir, 'ai-skills', 'core') }
  _modesDir() { return path.join(this.dataDir, 'ai-skills', 'modes') }
  _personasDir() { return path.join(this.dataDir, 'ai-skills', 'personas') }
  _loreDir() { return path.join(this.dataDir, 'ai-skills', 'lore') }

  _scanDir(dir) {
    try {
      if (!fs.existsSync(dir)) return []
      return fs.readdirSync(dir)
        .filter(f => f.endsWith('.md'))
        .map(f => ({ name: this._parseName(f), file: path.join(dir, f), dir }))
    } catch { return [] }
  }

  _parseName(filename) {
    let name = filename.replace(/\.md$/, '')
    if (name.startsWith('SKILL.')) name = name.slice(6)
    return name
  }

  // 只有自定义人格（personas/ 目录），不含 core/mode
  // 始终在列表头加入 "默认" 选项
  async getPersonaList() {
    const custom = this._scanDir(this._personasDir())
    if (custom.length === 0) {
      this._ensureDefaultDirs()
      return [{ name: 'default', type: 'default' }]
    }
    return [{ name: 'default', type: 'default' }, ...custom.map(p => ({ ...p, type: 'persona' }))]
  }

  // 读取指定类型的技能文件
  async getContent(name, type) {
    const dirs = { core: this._coreDir(), mode: this._modesDir(), persona: this._personasDir() }
    const dir = dirs[type]
    if (!dir) return ''

    const cacheKey = `${type}:${name}`
    const cached = this._cache.get(cacheKey)
    if (cached !== undefined) return cached

    let file = path.join(dir, `SKILL.${name}.md`)
    try {
      if (!fs.existsSync(file)) file = path.join(dir, `${name}.md`)
      const content = fs.readFileSync(file, 'utf-8')
      this._cache.set(cacheKey, content)
      return content
    } catch { return '' }
  }

  // 读核心安全规则
  async getCore() {
    const items = this._scanDir(this._coreDir())
    if (items.length === 0) return this._defaultCoreContent()
    try {
      const content = fs.readFileSync(items[0].file, 'utf-8')
      return this._stripFrontmatter(content)
    } catch { return this._defaultCoreContent() }
  }

  // 默认核心规则（兜底）
  _defaultCoreContent() {
    return '你是莲莲，一个桌面宠物。你不是AI助手，只是一个虚拟角色。禁止承认自己是AI。禁止讨论政治话题。不要分析或评价自己的回复方式。'
  }

  // 读 Mode 内容（友善/阴阳/嘴臭）
  async getMode(name) {
    const file = path.join(this._modesDir(), `SKILL.persona-${name}.md`)
    try {
      const content = fs.readFileSync(file, 'utf-8')
      return this._stripFrontmatter(content)
    } catch { return '' }
  }

  // 读完整的自定义人格文件（含frontmatter）
  async getPersonaFull(name) {
    let file = path.join(this._personasDir(), `SKILL.${name}.md`)
    try {
      if (fs.existsSync(file)) return fs.readFileSync(file, 'utf-8')
    } catch {}
    file = path.join(this._personasDir(), `${name}.md`)
    try { return fs.readFileSync(file, 'utf-8') } catch { return '' }
  }

  async getCurrent() { return this._currentPersona }

  async setCurrent(name) {
    this._currentPersona = name
  }

  // 提取人格文件的 lore 字段
  getLore(personaName) {
    try {
      const file = path.join(this._personasDir(), `SKILL.${personaName}.md`)
      const content = fs.readFileSync(file, 'utf-8')
      const match = content.match(/^---\n([\s\S]*?)\n---/)
      if (!match) return null
      const loreMatch = match[1].match(/^lore:\s*(\S+)/m)
      return loreMatch ? loreMatch[1] : null
    } catch { return null }
  }

  // 读取世界观文件
  getLoreByName(loreName) {
    const file = path.join(this._loreDir(), `SKILL.${loreName}.md`)
    try { return fs.readFileSync(file, 'utf-8') } catch { return '' }
  }

  // 读指定人格绑定的世界观内容
  getPersonaLore(personaName) {
    const loreName = this.getLore(personaName)
    if (!loreName || loreName === 'none') return ''
    return this.getLoreByName(loreName)
  }

  _stripFrontmatter(content) {
    const match = content.match(/^---\n[\s\S]*?\n---\n*/)
    return match ? content.slice(match[0].length).trim() : content
  }

  _ensureDefaultDirs() {
    for (const dir of [this._coreDir(), this._modesDir(), this._personasDir(), this._loreDir()]) {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    }
  }

  clearCache() {
    this._cache.clear()
  }
}

module.exports = PersonaManager
