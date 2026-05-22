const fs = require('fs')
const path = require('path')

class PluginLoader {
  constructor(pluginDir) {
    this.pluginDir = pluginDir
    this.plugins = new Map()
    this.loaded = new Map()
    this.states = {}
    this.app = null
  }

  async loadStates(configPath) {
    try {
      const raw = fs.readFileSync(configPath, 'utf-8')
      this.states = JSON.parse(raw)
    } catch {
      this.states = {}
    }
  }

  async saveStates(configPath) {
    const dir = path.dirname(configPath)
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true })
    }
    fs.writeFileSync(configPath, JSON.stringify(this.states, null, 2), 'utf-8')
  }

  async discover() {
    if (!fs.existsSync(this.pluginDir)) return

    const entries = fs.readdirSync(this.pluginDir, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const pluginPath = path.join(this.pluginDir, entry.name, 'index.js')
      if (!fs.existsSync(pluginPath)) continue

      try {
        const plugin = require(pluginPath)
        plugin.dir = path.join(this.pluginDir, entry.name)
        this.plugins.set(entry.name, plugin)
      } catch (err) {
        console.error(`[PluginLoader] Failed to load plugin "${entry.name}":`, err.message)
      }
    }
  }

  async loadAll(app) {
    this.app = app
    for (const [name, plugin] of this.plugins) {
      const enabled = this.states[name]?.enabled
      if (enabled === false) continue
      try {
        await plugin.onLoad(app)
        this.loaded.set(name, plugin)
        if (!this.states[name]) this.states[name] = {}
        this.states[name].enabled = true
        plugin._enabled = true
      } catch (err) {
        console.error(`[PluginLoader] Failed to init plugin "${name}":`, err.message)
      }
    }
  }

  async unloadAll() {
    for (const [name, plugin] of this.loaded) {
      try {
        if (plugin.onUnload) await plugin.onUnload()
      } catch (err) {
        console.error(`[PluginLoader] Failed to unload plugin "${name}":`, err.message)
      }
    }
    this.loaded.clear()
  }

  async setEnabled(name, enabled) {
    const plugin = this.plugins.get(name)
    if (!plugin) throw new Error(`Plugin "${name}" not found`)

    if (enabled && !this.loaded.has(name)) {
      await plugin.onLoad(this.app)
      this.loaded.set(name, plugin)
      plugin._enabled = true
      this.states[name] = this.states[name] || {}
      this.states[name].enabled = true
    } else if (!enabled && this.loaded.has(name)) {
      if (plugin.onUnload) await plugin.onUnload()
      this.loaded.delete(name)
      plugin._enabled = false
      this.states[name].enabled = false
    }

    return this.getPluginInfo(name)
  }

  isLoaded(name) {
    return this.loaded.has(name)
  }

  getLoaded(name) {
    return this.loaded.get(name)
  }

  getAllPluginInfo() {
    const info = []
    for (const [name, plugin] of this.plugins) {
      info.push(this.getPluginInfo(name))
    }
    return info
  }

  getPluginInfo(name) {
    const plugin = this.plugins.get(name)
    if (!plugin) return null
    return {
      name,
      version: plugin.version || '0.0.0',
      description: plugin.description || '',
      enabled: !!plugin._enabled,
      hasUI: !!plugin.hasUI,
      dependencies: plugin.dependencies || [],
    }
  }

  heartbeat() {
    for (const [name, plugin] of this.loaded) {
      if (plugin.onHeartbeat) {
        try {
          plugin.onHeartbeat()
        } catch (err) {
          console.error(`[PluginLoader] Heartbeat failed for "${name}":`, err.message)
        }
      }
    }
  }
}

module.exports = PluginLoader
