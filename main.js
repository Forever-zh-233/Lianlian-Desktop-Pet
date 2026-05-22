const { app } = require('electron')
const path = require('path')
const App = require('./src/app')

app.disableHardwareAcceleration()

let appInstance = null

// ===== 单实例锁 =====
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (appInstance && appInstance.window && !appInstance.window.isDestroyed()) {
      if (appInstance.window.isMinimized()) appInstance.window.restore()
      appInstance.window.show()
      appInstance.window.focus()
    }
  })
}

// ===== 启动 =====
app.whenReady().then(async () => {
  appInstance = new App()

  process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught Exception:', err.message)
  })

  process.on('unhandledRejection', (err) => {
    console.error('[FATAL] Unhandled Rejection:', err?.message || err)
  })

  try {
    await appInstance.start()
    console.log('[莲莲桌宠] 启动完成')
  } catch (err) {
    console.error('[FATAL] App failed to start:', err.message)
    app.quit()
  }
})

// ===== 退出链 =====
// 窗口全部关闭时：只有标记了 isQuitting 才真退出
// 否则保持托盘存活（隐藏到托盘不算关闭窗口）
app.on('window-all-closed', () => {
  if (appInstance && appInstance.isQuitting) {
    app.quit()
  }
})

// 最终退出前保存配置
app.on('will-quit', () => {
  if (appInstance) {
    appInstance.saveConfig()
    appInstance.pluginLoader.saveStates(appInstance._pluginsConfigPath())
  }
})

// ===== 导出 =====
module.exports = {
  emitPetEvent: (event, data) => {
    if (appInstance) appInstance._emitToRenderer(event, data)
  },
  getApp: () => appInstance,
}
