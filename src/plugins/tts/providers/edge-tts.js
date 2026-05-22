const { spawn } = require('child_process')

async function speak(text, config) {
  return new Promise((resolve, reject) => {
    const args = [
      '--voice', config.voice || 'zh-CN-XiaoxiaoNeural',
      '--text', text,
      '--write-media', '-',
    ]

    if (config.rate) args.push('--rate', `${config.rate}%`)
    if (config.volume) args.push('--volume', `${config.volume}`)

    const proc = spawn('edge-tts', args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const chunks = []
    let errData = ''

    proc.stdout.on('data', (chunk) => chunks.push(chunk))
    proc.stderr.on('data', (chunk) => { errData += chunk.toString() })

    proc.on('close', (code) => {
      if (code === 0 && chunks.length > 0) {
        resolve(Buffer.concat(chunks))
      } else {
        reject(new Error(`edge-tts exited with code ${code}: ${errData}`))
      }
    })

    proc.on('error', reject)
  })
}

module.exports = { speak }
