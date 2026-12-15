'use strict'

const {scenarios, modes, run} = require('./race.js')
const screen = wx.createCanvas()
const pen = screen.getContext('2d')
const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null
const safe = info.safeArea || {top: 0, bottom: info.windowHeight}
const y0 = Math.max(safe.top || 0, menu && menu.bottom || 0) + 8
const w = info.windowWidth, h = info.windowHeight
const dpr = Math.min(3, info.pixelRatio || 1)
const zoom = Math.min((w - 14) / 350, (Math.min(safe.bottom || h, h) - y0 - 6) / 550, 1.45)
const left = (w - 350 * zoom) / 2
screen.width = Math.round(w * dpr)
screen.height = Math.round(h * dpr)
pen.scale(dpr, dpr)
pen.fillStyle = '#f0f5f0'
pen.fillRect(0, 0, w, h)
pen.translate(left, y0)
pen.scale(zoom, zoom)
pen.textBaseline = 'middle'

const ink = '#123d39', muted = '#507169', active = '#006e5c', red = '#a7322b'
const buttons = []
let selected = 0, mode = 0, running = false, result = null, error = ''

function label(text, x, y, size, color = ink, bold = false, align = 'left') {
  pen.fillStyle = color
  pen.textAlign = align
  pen.font = (bold ? 'bold ' : '') + size + 'px sans-serif'
  pen.fillText(String(text), x, y)
}

function box(x, y, width, height, color, r = 12) {
  pen.fillStyle = color
  pen.beginPath()
  pen.moveTo(x + r, y)
  pen.arcTo(x + width, y, x + width, y + height, r)
  pen.arcTo(x + width, y + height, x, y + height, r)
  pen.arcTo(x, y + height, x, y, r)
  pen.arcTo(x, y, x + width, y, r)
  pen.closePath()
  pen.fill()
}

function choice(x, y, width, text, chosen, tap) {
  buttons.push({x, y, width, height: 40, tap})
  box(x, y, width, 40, chosen ? active : '#fff')
  label(text, x + width / 2, y + 20, 15, chosen ? '#fff' : ink, true, 'center')
}

function paint() {
  pen.fillStyle = '#f0f5f0'
  pen.fillRect(0, 0, 350, 550)
  buttons.length = 0
  label('好友榜跨设备复核', 8, 20, 23, ink, true)
  box(253, 6, 89, 28, '#ffe8a8', 14)
  label('本机模拟', 297, 20, 14, '#6e4b00', true, 'center')
  label('V1.2.0  ·  Stage5.3-R1     不联网，不写入微信成绩', 8, 49, 13, muted)
  label('同一账号的设备成绩', 8, 85, 15, ink, true)
  label('单位为只', 342, 85, 12, muted, false, 'right')
  scenarios.forEach((scores, i) => {
    const three = scores.length === 3
    const text = scores.map((n, j) => 'ABC'[j] + (three ? '' : ' ') + n).join(three ? '  ' : '    ')
    choice(8 + i % 2 * 171, 103 + Math.floor(i / 2) * 47, 163,
      text, i === selected, () => replay(i, three ? mode : Math.min(mode, 1)))
  })
  label('提交顺序', 8, 268, 15, ink, true)
  const count = scenarios[selected].length
  const width = (334 - (count - 1) * 7) / count
  modes.slice(0, count).forEach((name, i) => {
    choice(8 + i * (width + 7), 286, width, name, i === mode, () => replay(selected, i))
  })
  box(8, 344, 334, 140, '#fff')
  label('只读设备看到的好友成绩', 22, 367, 14, muted)
  if (running || error || !result) {
    label(error || '读取中…', 22, 410, 14, error ? red : muted, true)
  } else {
    const color = result.ok ? active : red
    label(result.actual + ' 只', 22, 402, 28, color, true)
    label('预期 ' + result.expected + ' 只', 135, 403, 14, muted)
    label(result.ok ? '一致' : '不一致', 324, 402, 17, color, true, 'right')
    label(result.order.map(k => k + ' ' + result.scores['ABC'.indexOf(k)]).join('  →  ') + '  →  读榜',
      22, 437, 14, ink, true)
    label('同时读取旧值，写入即退出，随后由新设备查榜', 22, 463, 13, muted)
  }
  choice(8, 499, 334, running ? '正在复核…' : '重新运行本组', true, () => replay(selected, mode))
}

async function replay(index, next) {
  if (running) return
  selected = index
  mode = next
  running = true
  error = ''
  paint()
  try { result = await run(index, next) }
  catch (e) { error = e.message || '本机模拟发生错误' }
  running = false
  paint()
}

wx.onTouchStart(event => {
  const touch = event.touches[0]
  if (!touch || running) return
  const x = (touch.clientX - left) / zoom, y = (touch.clientY - y0) / zoom
  const hit = buttons.find(b => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height)
  if (hit) hit.tap()
})
replay(0, 0)
