const Utils = {
  randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min
  },

  randomItem(arr) {
    return arr[Math.floor(Math.random() * arr.length)]
  },

  debounce(fn, delay) {
    let timer = null
    return function (...args) {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => fn.apply(this, args), delay)
    }
  },

  htmlEscape(str) {
    const div = document.createElement('div')
    div.textContent = str
    return div.innerHTML
  },

  formatTime(ts) {
    const d = new Date(ts)
    return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`
  },

  truncate(str, len) {
    if (str.length <= len) return str
    return str.slice(0, len) + '...'
  },
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Utils
}
