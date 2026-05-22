const { desktopCapturer } = require('electron')

async function captureScreen() {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: 800, height: 600 },
    fetchWindowIcons: false,
  })
  if (!sources || sources.length === 0) return null
  const source = sources[0]
  const img = source.thumbnail
  if (img.isEmpty()) return null
  return img.toDataURL()
}

module.exports = { captureScreen }
