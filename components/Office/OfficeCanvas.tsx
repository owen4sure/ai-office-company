'use client'
import { useEffect, useRef, useCallback } from 'react'
import { AgentId, AgentState } from '@/types'

interface AgentStates {
  manager: AgentState; coder: AgentState; qa: AgentState
  designer: AgentState; scribe: AgentState; uxTester: AgentState
  researcher: AgentState; devops: AgentState; writer: AgentState
}
interface SpeechBubble { agentId: AgentId; text: string; expiresAt: number }
interface Props {
  agentStates: AgentStates; speechBubbles: SpeechBubble[]
  agentNames: Record<AgentId, string>; onAgentClick: (agentId: AgentId) => void
  onPaClick?: () => void
}

// ── Layout: back row s≈2.8 (further/smaller), front row s≈3.3 (closer/larger)
// Manager gets wider desk (authority) + slightly larger scale
// UX Tester gets smaller desk (junior/field role)
// lean = 12*s  →  desk top depth in px
// Layout: 3 rows, all non-manager share s=2.8 (uniform size), manager s=3.2 (authority)
// Desk faces are covered when monitors extend past the face in x.
// Safety rule: cx - dx must exceed ≈ 84 (1 mon), 139 (2 mons), 179 (3 mons) at s=2.8
// Dev (coder, cx=200) sits directly in front of Dex (devops, cx=200) → same column = "next to each other"
const LAYOUT: Record<AgentId, { cx: number; dx: number; dy: number; dw: number; s: number; monitors: number }> = {
  // ── ROW 1 (dy=260): Management — Alex alone at back-centre ──
  manager:    { cx: 600,  dx: 420,  dy: 260, dw: 230, s: 3.2, monitors: 1 },

  // ── ROW 2 (dy=340): Engineering left ──
  coder:      { cx: 200,  dx: 35,   dy: 340, dw: 210, s: 2.8, monitors: 2 },  // cx-dx=165 > 139 ✓
  researcher: { cx: 440,  dx: 335,  dy: 340, dw: 145, s: 2.8, monitors: 1 },  // cx-dx=105 > 84  ✓

  // ── ROW 2 (dy=340): Creative right ──
  designer:   { cx: 760,  dx: 595,  dy: 340, dw: 210, s: 2.8, monitors: 2 },  // cx-dx=165 > 139 ✓
  writer:     { cx: 1000, dx: 895,  dy: 340, dw: 145, s: 2.8, monitors: 1 },  // cx-dx=105 > 84  ✓

  // ── ROW 3 (dy=420): Ops + UX left — Dex directly below Dev ──
  devops:     { cx: 200,  dx: 35,   dy: 420, dw: 210, s: 2.8, monitors: 2 },  // cx-dx=165 > 139 ✓
  uxTester:   { cx: 430,  dx: 325,  dy: 420, dw: 140, s: 2.8, monitors: 1 },  // cx-dx=105 > 84  ✓

  // ── ROW 3 (dy=420): QA + Admin right ──
  qa:         { cx: 710,  dx: 500,  dy: 420, dw: 255, s: 2.8, monitors: 3 },  // cx-dx=210 > 179 ✓
  scribe:     { cx: 940,  dx: 835,  dy: 420, dw: 150, s: 2.8, monitors: 1 },  // cx-dx=105 > 84  ✓
}

const COLORS: Record<AgentId, { skin: string; hair: string; shirt: string; pants: string; chair: string; accent: string }> = {
  // Alex = 男性主管：深棕髮、深藍西裝、紅領帶
  manager:    { skin: '#D4A574', hair: '#1E1008', shirt: '#1A3560', pants: '#151C2E', chair: '#12192A', accent: '#FFD700' },
  coder:      { skin: '#DEB887', hair: '#FF8C00', shirt: '#27AE60', pants: '#1A1A2E', chair: '#1B4332', accent: '#00FF41' },
  qa:         { skin: '#F0C07A', hair: '#6B0000', shirt: '#C0392B', pants: '#2C3E50', chair: '#7B241C', accent: '#F1C40F' },
  designer:   { skin: '#FDBCB4', hair: '#9B59B6', shirt: '#E74C3C', pants: '#2C2C2C', chair: '#6C3483', accent: '#FF69B4' },
  scribe:     { skin: '#F5D5B8', hair: '#2C3E50', shirt: '#7B3FA0', pants: '#3A3A4A', chair: '#3A1A50', accent: '#D7BDE2' },
  uxTester:   { skin: '#C8955A', hair: '#E8A020', shirt: '#E67E22', pants: '#2C3E50', chair: '#1A3A4A', accent: '#1ABC9C' },
  researcher: { skin: '#E8C9A0', hair: '#3A5A3A', shirt: '#1A6B5A', pants: '#2C3A2C', chair: '#1A3A30', accent: '#26A69A' },
  devops:     { skin: '#D4B896', hair: '#2A1A4A', shirt: '#3A2A6A', pants: '#1A1A2E', chair: '#1A1030', accent: '#7E57C2' },
  writer:     { skin: '#E8C4A0', hair: '#C75B00', shirt: '#FF8F00', pants: '#2C2018', chair: '#4A2800', accent: '#FF8F00' },
}

// Role labels shown in nameplate subtitle
const ROLE_LABELS: Record<AgentId, string> = {
  manager:    '專案主管',
  coder:      '工程師',
  qa:         'QA 測試',
  designer:   'UI/UX 設計',
  scribe:     '文件管理',
  uxTester:   'UX 測試員',
  researcher: '技術研究員',
  devops:     'DevOps 工程師',
  writer:     '內容寫手',
}

// Per-agent desk colors: [topStop0, topStop1, topStop2, frontTop, frontBot, backEdge, leftHighlight, frontLip, drawerHandle]
const DESK_STYLE: Record<AgentId, { t0:string; t1:string; t2:string; f0:string; f1:string; back:string; leftHL:string; lip:string; handle:string }> = {
  manager:    { t0:'#8A7025', t1:'#C4A045', t2:'#DEB855', f0:'#B08838', f1:'#7A5C18', back:'#5A4010', leftHL:'#E8CE70', lip:'#B08030', handle:'#D4AC40' },
  coder:      { t0:'#1A2A18', t1:'#2C4428', t2:'#3A5838', f0:'#2A3E28', f1:'#1A2A18', back:'#0E1C10', leftHL:'#4A6848', lip:'#223828', handle:'rgba(0,255,65,0.35)' },
  qa:         { t0:'#3A1208', t1:'#6A2410', t2:'#8A3418', f0:'#5A2010', f1:'#3A1008', back:'#200A04', leftHL:'#8A3018', lip:'#501810', handle:'rgba(255,80,60,0.45)' },
  designer:   { t0:'#AEAEAE', t1:'#D6D6D6', t2:'#F0F0F0', f0:'#D0D0D0', f1:'#AEAEAE', back:'#8C8C8C', leftHL:'#FDFDFD', lip:'#BEBEBE', handle:'rgba(233,30,99,0.6)' },
  scribe:     { t0:'#6A4818', t1:'#A87030', t2:'#C08840', f0:'#9A6A28', f1:'#6A4012', back:'#402808', leftHL:'#D0A058', lip:'#906020', handle:'rgba(255,215,120,0.50)' },
  uxTester:   { t0:'#1A2838', t1:'#2A4058', t2:'#324860', f0:'#243858', f1:'#182838', back:'#101A28', leftHL:'#3A5068', lip:'#1A2E48', handle:'rgba(100,200,255,0.5)' },
  researcher: { t0:'#0E2820', t1:'#1A4030', t2:'#225040', f0:'#1A3828', f1:'#0E2818', back:'#081810', leftHL:'#2A5840', lip:'#143020', handle:'rgba(38,166,154,0.45)' },
  devops:     { t0:'#1A1030', t1:'#2A1848', t2:'#361E5A', f0:'#241440', f1:'#181030', back:'#0E0820', leftHL:'#402870', lip:'#1C1038', handle:'rgba(126,87,194,0.50)' },
  writer:     { t0:'#2A1A08', t1:'#4A3010', t2:'#5A3C18', f0:'#3A2A10', f1:'#2A1808', back:'#180E04', leftHL:'#6A4A28', lip:'#3A2010', handle:'rgba(255,143,0,0.45)' },
}

// Canvas dimensions (fixed — CSS scales visually)
const CANVAS_W = 1200
// Lamp positions as ratios of canvas width (shared between static cache + dynamic render)
const LAMP_RATIOS = [0.10, 0.27, 0.50, 0.73, 0.90]
const LAMP_X = LAMP_RATIOS.map(r => r * CANVAS_W)  // [120, 324, 600, 876, 1080]

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  try { if ((ctx as any).roundRect) { (ctx as any).roundRect(x, y, w, h, r) } else { ctx.rect(x, y, w, h) } }
  catch { ctx.rect(x, y, w, h) }
}

// ─────────────────────────────────────────────────────────
//  STATIC BACKGROUND  (cached to OffscreenCanvas — no frame dependency)
// ─────────────────────────────────────────────────────────
function drawStaticBackground(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const WALL_TOP = 32, WALL_BOT = 145

  // ── Ceiling (dark attic wood) ──
  ctx.fillStyle = '#120800'
  ctx.fillRect(0, 0, W, WALL_TOP)
  // Ceiling beams — enhanced 3D (top highlight + bottom shadow)
  const beamColors = ['#1E0C03', '#160800', '#221005']
  for (let bx = 60; bx < W; bx += 188) {
    const idx = Math.floor(bx / 188) % 3
    ctx.fillStyle = beamColors[idx]
    ctx.fillRect(bx, 0, 22, WALL_TOP)
    // Top edge warm highlight
    ctx.fillStyle = 'rgba(255,140,40,0.10)'
    ctx.fillRect(bx, 0, 22, 4)
    // Bottom edge shadow (beam underside darker = 3D)
    ctx.fillStyle = 'rgba(20,5,0,0.28)'
    ctx.fillRect(bx, WALL_TOP - 6, 22, 6)
    // Subtle warm glow on left face
    ctx.fillStyle = 'rgba(255,140,40,0.04)'
    ctx.fillRect(bx + 1, 0, 3, WALL_TOP)
  }
  // Ceiling edge trim
  ctx.fillStyle = '#2A1208'
  ctx.fillRect(0, WALL_TOP - 4, W, 4)

  // ── Brick wall ──
  const brickGrad = ctx.createLinearGradient(0, WALL_TOP, 0, WALL_BOT)
  brickGrad.addColorStop(0, '#5A2408')
  brickGrad.addColorStop(1, '#6E3318')
  ctx.fillStyle = brickGrad
  ctx.fillRect(0, WALL_TOP, W, WALL_BOT - WALL_TOP)

  const BW = 54, BH = 16
  for (let row = 0; row * BH < WALL_BOT - WALL_TOP + BH; row++) {
    const ox = (row % 2) * (BW / 2)
    for (let col = -1; col <= W / BW + 1; col++) {
      const bx = Math.floor(col * BW + ox)
      const by = WALL_TOP + row * BH
      const v = (row * 11 + col * 7 + row * col) % 6
      ctx.fillStyle = ['#7B3D18','#6B3010','#8A4520','#724020','#5C2810','#7E4218'][v]
      ctx.fillRect(bx + 2, by + 2, BW - 4, BH - 4)
      // Brick top warm highlight (new — gives each brick a lit top edge)
      ctx.fillStyle = 'rgba(255,140,50,0.07)'
      ctx.fillRect(bx + 2, by + 2, BW - 4, 2)
      // Mortar bottom shadow (stronger)
      ctx.fillStyle = 'rgba(0,0,0,0.30)'
      ctx.fillRect(bx + 1, by + BH - 2, BW - 2, 2)
      // Mortar right shadow
      ctx.fillStyle = 'rgba(0,0,0,0.22)'
      ctx.fillRect(bx + BW - 2, by + 2, 2, BH - 4)
    }
  }

  // Wall baseboard
  ctx.fillStyle = '#3A1A07'
  ctx.fillRect(0, WALL_BOT - 10, W, 12)
  ctx.fillStyle = '#4A2A12'
  ctx.fillRect(0, WALL_BOT - 10, W, 2)
  ctx.fillStyle = '#261006'
  ctx.fillRect(0, WALL_BOT + 1, W, 3)

  // ── Wood floor ──
  const FLOOR_Y = WALL_BOT
  const floorGrad = ctx.createLinearGradient(0, FLOOR_Y, 0, H)
  floorGrad.addColorStop(0,   '#A87828')
  floorGrad.addColorStop(0.3, '#C8982E')
  floorGrad.addColorStop(0.65,'#D4A840')
  floorGrad.addColorStop(1,   '#9A6E20')
  ctx.fillStyle = floorGrad
  ctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y)

  // Floor plank horizontal lines (perspective spacing)
  const floorH = H - FLOOR_Y
  for (let i = 1; i <= 18; i++) {
    const t = i / 19
    const py = FLOOR_Y + floorH * Math.pow(t, 1.6)
    ctx.strokeStyle = `rgba(0,0,0,${0.06 + t * 0.16})`
    ctx.lineWidth = 0.5 + t * 1.8
    ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(W, py); ctx.stroke()
  }

  // Floor plank vertical joints (perspective converge to center-top)
  const VPX = W / 2, VPY = FLOOR_Y - 20
  for (let i = 0; i <= 20; i++) {
    const fx = (i / 20) * W
    ctx.strokeStyle = `rgba(0,0,0,0.048)`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(VPX + (fx - VPX) * 0.03, VPY + 25)
    ctx.lineTo(fx, H)
    ctx.stroke()
  }

  // Wood grain (deterministic — no Math.random to avoid frame flicker)
  ctx.lineWidth = 0.5
  for (let g = 0; g < 22; g++) {
    const seed = g * 137 + 42
    const py = FLOOR_Y + (H - FLOOR_Y) * (g / 22)
    const startX = (seed * 17) % (W * 0.3)
    const len = ((seed * 31 + 50) % (W * 0.5)) + W * 0.25
    ctx.strokeStyle = `rgba(0,0,0,${0.02 + (g / 22) * 0.04})`
    ctx.setLineDash([(seed % 40) + 15, (seed % 15) + 5])
    ctx.beginPath(); ctx.moveTo(startX, py); ctx.lineTo(startX + len, py); ctx.stroke()
  }
  ctx.setLineDash([])

  // Floor gloss near wall (light reflection)
  const gloss = ctx.createLinearGradient(0, FLOOR_Y, 0, FLOOR_Y + 90)
  gloss.addColorStop(0, 'rgba(255,210,100,0.18)')
  gloss.addColorStop(1, 'rgba(255,210,100,0)')
  ctx.fillStyle = gloss
  ctx.fillRect(0, FLOOR_Y, W, 90)

  // Floor shadow strip at very bottom
  const botShad = ctx.createLinearGradient(0, H - 30, 0, H)
  botShad.addColorStop(0, 'rgba(0,0,0,0)')
  botShad.addColorStop(1, 'rgba(0,0,0,0.25)')
  ctx.fillStyle = botShad
  ctx.fillRect(0, H - 30, W, 30)

  // ── WINDOW (left wall) — static frame + glass only ──
  drawWindowStatic(ctx, 22, 42, 108, 86)

  // ── SERVER RACK (right wall) — static ──
  drawServerRackStatic(ctx, W - 150, 42)

  // ── FLOOR PLANTS ──
  const plants = [
    { x: 12,  y: H - 56, s: 38 }, { x: W - 58, y: H - 52, s: 33 },
    { x: 348, y: H - 48, s: 26 }, { x: 744,    y: H - 48, s: 26 },
    { x: W * 0.53, y: H - 46, s: 24 },
    // Mid-room plants between rows
    { x: 294, y: 370,    s: 22 }, { x: 698, y: 365, s: 20 },
  ]
  plants.forEach(p => drawPlant(ctx, p.x, p.y, p.s))
}

// ── Window static (frame, sky, glass — no animated shimmer) ──
function drawWindowStatic(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = '#6B4520'
  ctx.fillRect(x - 6, y - 6, w + 12, h + 12)
  const sky = ctx.createLinearGradient(x, y, x, y + h)
  sky.addColorStop(0, '#1A3080'); sky.addColorStop(1, '#4A78C8')
  ctx.fillStyle = sky; ctx.fillRect(x, y, w, h)
  ctx.fillStyle = '#8A6030'
  ctx.fillRect(x + w / 2 - 2, y, 4, h)
  ctx.fillRect(x, y + h / 2 - 2, w, 4)
  const shimmer = ctx.createLinearGradient(x, y, x + w, y + h)
  shimmer.addColorStop(0, 'rgba(255,255,255,0.22)')
  shimmer.addColorStop(0.5, 'rgba(255,255,255,0)')
  shimmer.addColorStop(1, 'rgba(255,255,255,0.08)')
  ctx.fillStyle = shimmer; ctx.fillRect(x, y, w, h)
  ctx.strokeStyle = '#A07840'; ctx.lineWidth = 2
  ctx.strokeRect(x - 6, y - 6, w + 12, h + 12)
}

// ── Server rack static (no LED blink animation) ──
function drawServerRackStatic(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = '#181818'
  ctx.fillRect(x, y, 118, 132)
  ctx.fillStyle = '#222'
  ctx.fillRect(x + 116, y, 10, 132)
  ctx.fillRect(x, y + 130, 126, 10)
  ctx.strokeStyle = '#2E2E2E'; ctx.lineWidth = 1.5
  ctx.strokeRect(x, y, 118, 132)
  ctx.fillStyle = '#262626'
  ctx.fillRect(x + 2, y + 2, 114, 14)
  for (let row = 0; row < 7; row++) {
    const ry = y + 18 + row * 16
    ctx.fillStyle = row % 2 === 0 ? '#202020' : '#252525'
    ctx.fillRect(x + 3, ry, 112, 14)
    for (let d = 0; d < 4; d++) {
      ctx.fillStyle = '#2C2C2C'
      ctx.fillRect(x + 6 + d * 24, ry + 2, 20, 10)
      ctx.fillStyle = '#1A1A1A'
      ctx.fillRect(x + 7 + d * 24, ry + 3, 18, 8)
    }
    ctx.fillStyle = row < 6 ? '#00DD44' : '#DD1111'
    ctx.beginPath(); ctx.arc(x + 107, ry + 7, 3, 0, Math.PI * 2); ctx.fill()
  }
  const moniW = [50, 46], moniX = [x - 58, x - 58 + 54]
  moniW.forEach((mw, mi) => {
    ctx.fillStyle = '#111'
    ctx.fillRect(moniX[mi], y - 20, mw, 36)
    ctx.fillStyle = '#001E30'
    ctx.fillRect(moniX[mi] + 2, y - 18, mw - 4, 32)
    ctx.fillStyle = '#003050'
    for (let gx = 0; gx < 2; gx++) for (let gy = 0; gy < 2; gy++) {
      const gw = (mw - 8) / 2, gh = 13
      ctx.fillRect(moniX[mi] + 2 + gx * (gw + 1), y - 18 + gy * (gh + 1), gw, gh)
      ctx.strokeStyle = '#001A28'; ctx.lineWidth = 1
      ctx.strokeRect(moniX[mi] + 2 + gx * (gw + 1), y - 18 + gy * (gh + 1), gw, gh)
    }
  })
}

// ─────────────────────────────────────────────────────────
//  DYNAMIC BACKGROUND  (animated: pendant lights, neon sign, window shimmer, rack LEDs)
// ─────────────────────────────────────────────────────────
function renderDynamicBackground(ctx: CanvasRenderingContext2D, W: number, H: number, frame: number) {
  const WALL_TOP = 32

  // ── NEON SIGN ──
  const SX = W / 2
  const nflk = 0.82 + 0.18 * Math.sin(frame * 0.048)
  ctx.fillStyle = '#060402'
  ctx.beginPath(); rr(ctx, SX - 148, 40, 296, 80, 8); ctx.fill()
  ctx.save()
  ctx.shadowColor = `rgba(0,230,255,${0.85 * nflk})`
  ctx.shadowBlur = 22
  ctx.strokeStyle = `rgba(0,215,255,${0.6 * nflk})`
  ctx.lineWidth = 1.8
  ctx.beginPath(); rr(ctx, SX - 146, 42, 292, 76, 6); ctx.stroke()
  ctx.fillStyle = `rgba(20,255,255,${nflk})`
  ctx.font = 'bold 32px monospace'
  ctx.textAlign = 'center'
  ctx.fillText('AI OFFICE', SX, 84)
  ctx.shadowBlur = 12
  ctx.fillStyle = `rgba(160,220,255,${0.9 * nflk})`
  ctx.font = '13px monospace'
  ctx.fillText('VIRTUAL TEAM · ALWAYS ON', SX, 108)
  ctx.restore()
  ctx.textAlign = 'left'

  // ── WINDOW light rays ──
  ctx.save()
  ctx.globalAlpha = 0.05 + 0.02 * Math.sin(frame * 0.018)
  ctx.fillStyle = '#D8F0FF'
  for (let r = 0; r < 3; r++) {
    ctx.beginPath()
    ctx.moveTo(130, 42 + r * 28.7 + 2)
    ctx.lineTo(290, 42 + r * 28.7 + 80)
    ctx.lineTo(290, 42 + r * 28.7 + 60)
    ctx.lineTo(130, 42 + r * 28.7 + 18)
    ctx.closePath(); ctx.fill()
  }
  ctx.restore()

  // ── SERVER RACK LED blinks ──
  const rrX = W - 150
  for (let row = 0; row < 6; row++) {
    const ry = 42 + 18 + row * 16
    if (Math.floor((frame + row * 33) / 45) % 2 === 0) {
      ctx.fillStyle = 'rgba(0,255,80,0.30)'
      ctx.beginPath(); ctx.arc(rrX + 107, ry + 7, 7, 0, Math.PI * 2); ctx.fill()
    }
  }

  // ── PENDANT LIGHTS (enhanced: lighter mode, breathing flicker, dust particles) ──
  LAMP_X.forEach((lx, i) => {
    // Breathing flicker: main slow wave + micro-tremor
    const breathe = Math.sin(frame * 0.008 + i * 2.1)
    const micro   = Math.sin(frame * 0.031 + i * 5.7) * 0.12
    const flk = 0.88 + 0.09 * breathe + 0.03 * micro

    // Lamp cord
    ctx.strokeStyle = '#2C1206'; ctx.lineWidth = 2.5
    ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, WALL_TOP + 2); ctx.stroke()

    // Shade trapezoid
    ctx.fillStyle = '#180905'
    ctx.beginPath()
    ctx.moveTo(lx - 13, WALL_TOP + 2)
    ctx.lineTo(lx + 13, WALL_TOP + 2)
    ctx.lineTo(lx + 9,  WALL_TOP + 22)
    ctx.lineTo(lx - 9,  WALL_TOP + 22)
    ctx.closePath(); ctx.fill()
    ctx.strokeStyle = '#2E1108'; ctx.lineWidth = 1.2; ctx.stroke()
    ctx.strokeStyle = 'rgba(180,80,20,0.4)'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(lx - 13, WALL_TOP + 2); ctx.lineTo(lx + 13, WALL_TOP + 2); ctx.stroke()

    // Bulb base
    const bulbY = WALL_TOP + 26
    ctx.fillStyle = `rgba(255,240,150,${flk})`
    ctx.beginPath(); ctx.arc(lx, bulbY, 8, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = `rgba(255,255,230,${0.96 * flk})`
    ctx.beginPath(); ctx.arc(lx, bulbY - 2, 4, 0, Math.PI * 2); ctx.fill()

    // Bulb halo (lighter composite — additive glow)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.55 * flk
    const haloGrad = ctx.createRadialGradient(lx, bulbY, 0, lx, bulbY, 32)
    haloGrad.addColorStop(0,   'rgba(255,240,160,0.80)')
    haloGrad.addColorStop(0.5, 'rgba(255,200,80,0.25)')
    haloGrad.addColorStop(1,   'rgba(255,160,30,0)')
    ctx.fillStyle = haloGrad
    ctx.beginPath(); ctx.arc(lx, bulbY, 32, 0, Math.PI * 2); ctx.fill()
    ctx.globalAlpha = 1
    ctx.restore()

    // Large ambient floor pool (lighter)
    const gR = 200 + i * 10
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.65
    const gl = ctx.createRadialGradient(lx, bulbY, 0, lx, H * 0.55, gR)
    gl.addColorStop(0,   `rgba(255,160,30,${0.38 * flk})`)
    gl.addColorStop(0.35,`rgba(255,140,20,${0.18 * flk})`)
    gl.addColorStop(0.7, `rgba(200,100,0,${0.06 * flk})`)
    gl.addColorStop(1,   'rgba(180,80,0,0)')
    ctx.fillStyle = gl
    ctx.beginPath(); ctx.ellipse(lx, H * 0.55, gR * 1.1, gR * 0.7, 0, 0, Math.PI * 2); ctx.fill()
    ctx.globalAlpha = 1
    ctx.restore()

    // Downward light cone (lighter)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.12 * flk
    ctx.fillStyle = '#FF9820'
    ctx.beginPath()
    ctx.moveTo(lx - 8, bulbY + 4)
    ctx.lineTo(lx + 8, bulbY + 4)
    ctx.lineTo(lx + 145, H)
    ctx.lineTo(lx - 145, H)
    ctx.closePath(); ctx.fill()
    ctx.restore()

    // Dust particles in cone (deterministic seed — no Math.random frame jitter)
    for (let d = 0; d < 6; d++) {
      const seed = i * 17 + d * 31
      const px = lx - 80 + (seed % 160)
      const py = bulbY + 40 + (seed % 80)
      const floatY = py + Math.sin(frame * 0.007 + seed * 0.42) * 18
      const floatX = px + Math.sin(frame * 0.011 + seed * 0.88) * 6
      const alpha  = (0.10 + 0.06 * Math.sin(frame * 0.013 + seed)) * flk
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = alpha
      ctx.fillStyle = '#FFF8E0'
      ctx.beginPath(); ctx.arc(floatX, floatY, 0.7, 0, Math.PI * 2); ctx.fill()
      ctx.restore()
    }
  })
}

// ─────────────────────────────────────────────────────────
//  FLOOR SHADOWS  (pre-pass: drawn before all furniture so shadows never float)
// ─────────────────────────────────────────────────────────
function renderFloorShadows(ctx: CanvasRenderingContext2D) {
  // Draw_order matches main loop so back-row shadows are under front-row furniture
  const DRAW_ORDER_SHADOW: AgentId[] = ['manager', 'coder', 'researcher', 'designer', 'writer', 'devops', 'uxTester', 'qa', 'scribe']
  DRAW_ORDER_SHADOW.forEach(agentId => {
    const L = LAYOUT[agentId]
    ctx.fillStyle = 'rgba(40,10,0,0.28)'   // warm dark brown (not cold gray)
    ctx.beginPath()
    ctx.ellipse(L.cx, L.dy + 15,
      Math.round(28 * L.s), Math.round(8 * L.s), 0, 0, Math.PI * 2)
    ctx.fill()
  })
}

function drawPlant(ctx: CanvasRenderingContext2D, x: number, y: number, sz: number) {
  // Pot shadow
  ctx.fillStyle = 'rgba(0,0,0,0.20)'
  ctx.beginPath()
  ctx.ellipse(x, y + sz * 0.72 + 3, sz * 0.44, sz * 0.12, 0, 0, Math.PI * 2)
  ctx.fill()
  // Pot body
  ctx.fillStyle = '#8A4018'
  ctx.beginPath()
  ctx.moveTo(x - sz * 0.45, y)
  ctx.lineTo(x + sz * 0.45, y)
  ctx.lineTo(x + sz * 0.36, y + sz * 0.7)
  ctx.lineTo(x - sz * 0.36, y + sz * 0.7)
  ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#6A2E10'
  ctx.fillRect(x - sz * 0.48, y - sz * 0.07, sz * 0.96, sz * 0.1)
  ctx.fillStyle = '#1E0C00'
  ctx.fillRect(x - sz * 0.4, y - sz * 0.03, sz * 0.8, sz * 0.1)
  // Soil
  ctx.fillStyle = '#2A1A08'
  ctx.beginPath(); ctx.ellipse(x, y + 1, sz * 0.38, sz * 0.1, 0, 0, Math.PI * 2); ctx.fill()
  // Leaves (multiple layers for fullness)
  const leafColors = ['#1A5C18','#246820','#2E7D28','#388E34','#44A040','#50B44A']
  for (let layer = 0; layer < 2; layer++) {
    for (let l = 0; l < 8; l++) {
      const ang = (l / 8) * Math.PI * 2 - Math.PI * 0.5 + layer * 0.4
      const dist = sz * (0.30 + layer * 0.12)
      ctx.fillStyle = leafColors[(l + layer * 3) % leafColors.length]
      ctx.beginPath()
      ctx.ellipse(
        x + Math.cos(ang) * dist,
        y - sz * (0.32 + layer * 0.08) + Math.sin(ang) * sz * 0.18,
        sz * (0.24 - layer * 0.04), sz * (0.10 - layer * 0.01),
        ang - 0.15, 0, Math.PI * 2
      )
      ctx.fill()
    }
  }
  // Center cluster
  ctx.fillStyle = '#2E7D28'
  ctx.beginPath(); ctx.arc(x, y - sz * 0.35, sz * 0.28, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#44A040'
  ctx.beginPath(); ctx.arc(x, y - sz * 0.42, sz * 0.18, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#56B852'
  ctx.beginPath(); ctx.arc(x - sz * 0.06, y - sz * 0.48, sz * 0.10, 0, Math.PI * 2); ctx.fill()
}

// ─────────────────────────────────────────────────────────
//  CHAIR  (office chair with cushion + armrests)
// ─────────────────────────────────────────────────────────
function drawChair(ctx: CanvasRenderingContext2D, cx: number, topY: number, s: number, color: string, agentId: AgentId) {
  const isExec = agentId === 'manager'
  const bw = Math.round(14 * s)
  const bh = isExec ? Math.round(26 * s) : Math.round(17 * s)  // executive = taller back
  // Chair shadow
  ctx.fillStyle = 'rgba(0,0,0,0.15)'
  ctx.beginPath()
  ctx.ellipse(cx, topY + bh + Math.round(4 * s), bw * 0.7, Math.round(3 * s), 0, 0, Math.PI * 2)
  ctx.fill()
  // Chair back (main cushion)
  ctx.fillStyle = color
  ctx.beginPath(); rr(ctx, cx - bw / 2, topY, bw, bh, Math.round(2.5 * s)); ctx.fill()
  // Cushion inner highlight
  ctx.fillStyle = 'rgba(255,255,255,0.09)'
  ctx.beginPath(); rr(ctx, cx - bw / 2 + 3, topY + 3, bw - 6, bh - 6, Math.round(2 * s)); ctx.fill()
  // Horizontal cushion seams
  ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1
  const seamCount = isExec ? 4 : 2
  for (let ci = 1; ci < seamCount + 1; ci++) {
    const cy2 = topY + bh * (ci / (seamCount + 1))
    ctx.beginPath(); ctx.moveTo(cx - bw / 2 + 4, cy2); ctx.lineTo(cx + bw / 2 - 4, cy2); ctx.stroke()
  }
  // Vertical seam center
  ctx.beginPath(); ctx.moveTo(cx, topY + 3); ctx.lineTo(cx, topY + bh - 3); ctx.stroke()
  // Executive headrest nub
  if (isExec) {
    ctx.fillStyle = color
    ctx.beginPath(); rr(ctx, cx - Math.round(5 * s), topY - Math.round(4 * s), Math.round(10 * s), Math.round(5 * s), Math.round(2 * s)); ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.09)'
    ctx.beginPath(); rr(ctx, cx - Math.round(4 * s), topY - Math.round(3.5 * s), Math.round(8 * s), Math.round(3.5 * s), Math.round(1.5 * s)); ctx.fill()
  }
  // Armrests
  const armW = Math.round(5 * s), armH = Math.round(3 * s)
  const armY = topY + Math.round(bh * 0.58)
  ctx.fillStyle = color
  ctx.beginPath(); rr(ctx, cx - bw / 2 - armW + 3, armY, armW, armH, 1); ctx.fill()
  ctx.beginPath(); rr(ctx, cx + bw / 2 - 3, armY, armW, armH, 1); ctx.fill()
  // Armrest pads (lighter)
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  ctx.fillRect(cx - bw / 2 - armW + 4, armY, armW - 3, armH - 1)
  ctx.fillRect(cx + bw / 2 - 2, armY, armW - 3, armH - 1)
}

// ─────────────────────────────────────────────────────────
//  CHARACTER  (seated, upper body visible above desk)
// ─────────────────────────────────────────────────────────
function drawCharacter(
  ctx: CanvasRenderingContext2D,
  agentId: AgentId, state: AgentState,
  cx: number, deskY: number, s: number, frame: number
) {
  const c = COLORS[agentId]
  const lean = Math.round(12 * s)
  const deskTopY = deskY - lean        // desk back-edge = character body anchor
  const bH = Math.round(10 * s), bW = Math.round(12 * s)
  const hH = Math.round(9 * s),  hW = Math.round(10 * s)
  // bodyBottom is 6px below desk back-edge → covered by desk top rect
  const bodyBottom = deskTopY + 6
  const bodyTop    = bodyBottom - bH
  const headTop    = bodyTop - hH + Math.round(2 * s)

  const bob = state === 'resting'
    ? Math.sin(frame * 0.025) * 2.5 + 2   // slow sway + 2px droop (dozing off)
    : state === 'idle' ? Math.sin(frame * 0.042) * 1.5 : 0
  const hy = headTop + bob
  const by = bodyTop + bob

  // ─ Torso ─
  ctx.fillStyle = c.shirt
  ctx.beginPath(); rr(ctx, cx - bW / 2, by, bW, bH, Math.round(s)); ctx.fill()
  // Shirt shading (sides darker)
  ctx.fillStyle = 'rgba(0,0,0,0.16)'
  ctx.fillRect(cx - bW / 2, by, Math.round(2.5 * s), bH)
  ctx.fillRect(cx + bW / 2 - Math.round(2.5 * s), by, Math.round(2.5 * s), bH)
  // Collar / V-neck
  ctx.fillStyle = c.skin
  ctx.beginPath()
  ctx.moveTo(cx - Math.round(1.8 * s), by)
  ctx.lineTo(cx + Math.round(1.8 * s), by)
  ctx.lineTo(cx, by + Math.round(3.5 * s))
  ctx.closePath(); ctx.fill()

  // ─ Arms reaching to desk top ─
  const armW = Math.round(4 * s), armH = Math.round(5.5 * s)
  ctx.fillStyle = c.shirt
  if (state === 'thinking') {
    // Typing animation: both hands on desk, alternating micro-movement
    const typL = Math.sin(frame * 0.3) * 2   // left hand bounce
    const typR = Math.cos(frame * 0.3) * 2   // right hand bounce (anti-phase)
    ctx.beginPath(); rr(ctx, cx - bW / 2 - armW + 2, deskTopY - armH + Math.round(s) + typL, armW, armH, 1); ctx.fill()
    ctx.beginPath(); rr(ctx, cx + bW / 2 - 2, deskTopY - armH + Math.round(s) + typR, armW, armH, 1); ctx.fill()
    ctx.fillStyle = c.skin
    ctx.beginPath(); ctx.arc(cx - bW / 2 - armW / 2 + 2, deskTopY - 4 + typL, Math.round(2.2 * s), 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.arc(cx + bW / 2 + armW / 2 - 2, deskTopY - 4 + typR, Math.round(2.2 * s), 0, Math.PI * 2); ctx.fill()
  } else {
    ctx.beginPath(); rr(ctx, cx - bW / 2 - armW + 2, deskTopY - armH + Math.round(s), armW, armH, 1); ctx.fill()
    ctx.beginPath(); rr(ctx, cx + bW / 2 - 2, deskTopY - armH + Math.round(s), armW, armH, 1); ctx.fill()
    ctx.fillStyle = c.skin
    ctx.beginPath(); ctx.arc(cx - bW / 2 - armW / 2 + 2, deskTopY - 4, Math.round(2.2 * s), 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.arc(cx + bW / 2 + armW / 2 - 2, deskTopY - 4, Math.round(2.2 * s), 0, Math.PI * 2); ctx.fill()
  }

  // ─ Head ─
  ctx.fillStyle = c.skin
  ctx.beginPath(); rr(ctx, cx - hW / 2, hy, hW, hH, Math.round(2 * s)); ctx.fill()
  // Head shading
  ctx.fillStyle = 'rgba(0,0,0,0.07)'
  ctx.fillRect(cx + hW / 4, hy + 2, hW / 4 - 1, hH - 3)

  // ─ Hair ─
  drawHair(ctx, cx, hy, hW, hH, s, agentId, c)

  // ─ Eyes ─
  const eyeY = hy + Math.round(3.5 * s)
  const eW = Math.round(2.2 * s), eH = Math.round(1.8 * s)
  ctx.fillStyle = '#FFF'
  ctx.fillRect(cx - Math.round(3.4 * s), eyeY, eW, eH)
  ctx.fillRect(cx + Math.round(1.2 * s), eyeY, eW, eH)
  ctx.fillStyle = '#1E1008'
  ctx.fillRect(cx - Math.round(2.7 * s), eyeY, Math.round(1.1 * s), eH)
  ctx.fillRect(cx + Math.round(1.9 * s), eyeY, Math.round(1.1 * s), eH)
  // Pupils (small highlight)
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.fillRect(cx - Math.round(2.4 * s), eyeY + 1, Math.round(0.7 * s), Math.round(0.7 * s))
  ctx.fillRect(cx + Math.round(2.2 * s), eyeY + 1, Math.round(0.7 * s), Math.round(0.7 * s))
  // Blink
  if (Math.floor(frame / 128) % 7 === 0 && frame % 9 < 3) {
    ctx.fillStyle = c.skin
    ctx.fillRect(cx - Math.round(3.7 * s), eyeY - 1, eW * 2 + Math.round(2.5 * s), eH + 2)
  }

  // ─ Mouth ─
  const mY = hy + Math.round(6.5 * s)
  if (state === 'talking' && Math.floor(frame / 6) % 2 === 0) {
    ctx.fillStyle = '#7A1A1A'
    ctx.beginPath(); rr(ctx, cx - Math.round(1.2 * s), mY, Math.round(2.4 * s), Math.round(1.8 * s), 1); ctx.fill()
  } else {
    ctx.strokeStyle = '#7A3020'
    ctx.lineWidth = Math.max(1, Math.round(0.55 * s))
    ctx.beginPath()
    ctx.arc(cx, mY + Math.round(0.6 * s), Math.round(1.4 * s), 0.1, Math.PI - 0.1)
    ctx.stroke()
  }

  // ─ Accessories ─
  drawAccessory(ctx, cx, hy, by, deskTopY, agentId, c, s, state, frame)
}

function drawHair(ctx: CanvasRenderingContext2D, cx: number, hy: number, hW: number, hH: number, s: number, agentId: AgentId, c: { hair: string; accent: string }) {
  ctx.fillStyle = c.hair
  switch (agentId) {
    case 'manager':
      // Short professional male hair — dark brown, side-parted, neat
      // Top flat coverage
      ctx.fillRect(cx - hW / 2, hy - Math.round(1.5 * s), hW, Math.round(3.5 * s))
      // Short sides (not hanging down far)
      ctx.fillRect(cx - hW / 2 - Math.round(s), hy, Math.round(2 * s), Math.round(2.5 * s))
      ctx.fillRect(cx + hW / 2 - Math.round(s), hy, Math.round(2 * s), Math.round(2 * s))
      // Side part highlight (light strip left-of-center)
      ctx.fillStyle = '#2E1A0A'
      ctx.fillRect(cx - Math.round(3 * s), hy - Math.round(1.5 * s), Math.round(2 * s), Math.round(2 * s))
      // Slight pomade shine on top
      ctx.fillStyle = 'rgba(80,40,0,0.18)'
      ctx.fillRect(cx - Math.round(1.5 * s), hy - Math.round(1.5 * s), Math.round(5 * s), Math.round(1.5 * s))
      break
    case 'coder':
      // Green hoodie with orange hair peek
      ctx.fillStyle = c.accent
      ctx.fillRect(cx - hW / 2 - Math.round(2 * s), hy - Math.round(3 * s), hW + Math.round(4 * s), Math.round(4 * s))
      ctx.fillRect(cx - hW / 2 - Math.round(2 * s), hy, Math.round(2.5 * s), Math.round(5 * s))
      ctx.fillRect(cx + hW / 2 - Math.round(0.5 * s), hy, Math.round(2.5 * s), Math.round(5 * s))
      ctx.fillStyle = c.hair
      ctx.fillRect(cx - hW / 2, hy, hW, Math.round(2.5 * s))
      ctx.fillRect(cx, hy - Math.round(2 * s), Math.round(3.5 * s), Math.round(2.5 * s))
      ctx.fillRect(cx - Math.round(4 * s), hy - Math.round(1.5 * s), Math.round(2.5 * s), Math.round(1.5 * s))
      break
    case 'qa':
      // Short dark red, authoritative
      ctx.fillRect(cx - hW / 2 - Math.round(s), hy - Math.round(1.5 * s), hW + Math.round(2 * s), Math.round(4 * s))
      ctx.fillRect(cx - hW / 2 - Math.round(s), hy, Math.round(1.5 * s), Math.round(2.5 * s))
      ctx.fillRect(cx + hW / 2 - Math.round(0.5 * s), hy, Math.round(1.5 * s), Math.round(2.5 * s))
      break
    case 'designer':
      // Purple with stylish bun
      ctx.fillRect(cx - hW / 2, hy, hW, Math.round(3 * s))
      ctx.fillRect(cx - hW / 2 - Math.round(s), hy, Math.round(1.5 * s), Math.round(4 * s))
      ctx.beginPath()
      ctx.arc(cx + Math.round(3.5 * s), hy - Math.round(3.2 * s), Math.round(4 * s), 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#7B1FA2'
      ctx.beginPath()
      ctx.arc(cx + Math.round(3.5 * s), hy - Math.round(3.2 * s), Math.round(2 * s), 0, Math.PI * 2)
      ctx.fill()
      break
    case 'scribe':
      // Neat dark hair, side part, professional
      ctx.fillRect(cx - hW / 2, hy - Math.round(1.5 * s), hW, Math.round(4 * s))
      ctx.fillRect(cx - hW / 2 - Math.round(s), hy, Math.round(1.5 * s), Math.round(3.5 * s))
      ctx.fillRect(cx + hW / 2 - Math.round(0.5 * s), hy, Math.round(1.5 * s), Math.round(2.5 * s))
      ctx.fillStyle = '#1A2030'
      ctx.fillRect(cx + Math.round(s), hy - Math.round(s), Math.round(2.5 * s), Math.round(3.5 * s))
      break
    case 'uxTester':
      // Teal beanie
      ctx.fillStyle = c.accent
      ctx.beginPath(); rr(ctx, cx - hW / 2 - Math.round(s), hy - Math.round(4 * s), hW + Math.round(2 * s), Math.round(5.5 * s), Math.round(2.5 * s)); ctx.fill()
      ctx.fillStyle = '#0E9070'
      ctx.fillRect(cx - hW / 2 - Math.round(s), hy + Math.round(s), hW + Math.round(2 * s), Math.round(1.2 * s))
      ctx.fillStyle = c.hair
      ctx.fillRect(cx - hW / 2 - Math.round(s), hy, Math.round(1.5 * s), Math.round(3.5 * s))
      ctx.fillRect(cx + hW / 2 - Math.round(0.5 * s), hy, Math.round(1.5 * s), Math.round(3.5 * s))
      break
  }
}

function drawAccessory(
  ctx: CanvasRenderingContext2D, cx: number, hy: number, by: number, deskTopY: number,
  agentId: AgentId, c: { skin: string; hair: string; shirt: string; pants: string; chair: string; accent: string },
  s: number, state: AgentState, frame: number
) {
  switch (agentId) {
    case 'manager': {
      // Gold-rim glasses (professional executive look)
      ctx.strokeStyle = '#C8A850'; ctx.lineWidth = Math.max(1, s * 0.6)
      ctx.strokeRect(cx - Math.round(3.8 * s), hy + Math.round(3.2 * s), Math.round(3 * s), Math.round(1.8 * s))
      ctx.strokeRect(cx + Math.round(0.8 * s), hy + Math.round(3.2 * s), Math.round(3 * s), Math.round(1.8 * s))
      ctx.beginPath(); ctx.moveTo(cx - Math.round(0.8 * s), hy + Math.round(4.1 * s)); ctx.lineTo(cx + Math.round(0.8 * s), hy + Math.round(4.1 * s)); ctx.stroke()
      // Red power tie (pentagon shape pointing down)
      const tieX = cx - Math.round(1.2 * s)
      const tieW = Math.round(2.4 * s)
      const tieTop = by + Math.round(0.5 * s)
      const tieMid = tieTop + Math.round(3 * s)
      const tieTip = tieMid + Math.round(3 * s)
      ctx.fillStyle = '#C62020'
      ctx.beginPath()
      ctx.moveTo(tieX, tieTop)
      ctx.lineTo(tieX + tieW, tieTop)
      ctx.lineTo(tieX + tieW + Math.round(s), tieMid)
      ctx.lineTo(cx, tieTip)
      ctx.lineTo(tieX - Math.round(s), tieMid)
      ctx.closePath(); ctx.fill()
      // Tie knot (slightly lighter at top)
      ctx.fillStyle = '#E03030'
      ctx.beginPath()
      ctx.moveTo(tieX, tieTop)
      ctx.lineTo(tieX + tieW, tieTop)
      ctx.lineTo(cx, tieTop + Math.round(2.5 * s))
      ctx.closePath(); ctx.fill()
      // Tie highlight stripe
      ctx.fillStyle = 'rgba(255,255,255,0.12)'
      ctx.fillRect(cx - Math.round(0.5 * s), tieTop, Math.round(s), Math.round(4 * s))
      // Navy blazer lapels
      ctx.fillStyle = '#0F2040'
      // Left lapel
      ctx.beginPath()
      ctx.moveTo(cx - Math.round(1.2 * s), by)
      ctx.lineTo(cx - Math.round(6 * s), by + Math.round(2 * s))
      ctx.lineTo(cx - Math.round(5 * s), by + Math.round(5 * s))
      ctx.lineTo(cx - Math.round(1.2 * s), by + Math.round(3 * s))
      ctx.closePath(); ctx.fill()
      // Right lapel
      ctx.beginPath()
      ctx.moveTo(cx + Math.round(1.2 * s), by)
      ctx.lineTo(cx + Math.round(6 * s), by + Math.round(2 * s))
      ctx.lineTo(cx + Math.round(5 * s), by + Math.round(5 * s))
      ctx.lineTo(cx + Math.round(1.2 * s), by + Math.round(3 * s))
      ctx.closePath(); ctx.fill()
      break
    }
    case 'coder': {
      // Over-ear headphones
      ctx.strokeStyle = '#2A2A2A'; ctx.lineWidth = Math.round(s * 1.0)
      ctx.beginPath(); ctx.arc(cx, hy + Math.round(3.5 * s), Math.round(6 * s), -Math.PI * 0.78, -Math.PI * 0.22); ctx.stroke()
      ctx.fillStyle = '#222'
      ctx.beginPath(); rr(ctx, cx - Math.round(7 * s), hy + Math.round(1.8 * s), Math.round(2.2 * s), Math.round(4.5 * s), 1); ctx.fill()
      ctx.beginPath(); rr(ctx, cx + Math.round(4.8 * s), hy + Math.round(1.8 * s), Math.round(2.2 * s), Math.round(4.5 * s), 1); ctx.fill()
      ctx.fillStyle = c.accent
      ctx.beginPath(); ctx.arc(cx - Math.round(5.9 * s), hy + Math.round(4 * s), Math.round(1.4 * s), 0, Math.PI * 2); ctx.fill()
      ctx.beginPath(); ctx.arc(cx + Math.round(5.9 * s), hy + Math.round(4 * s), Math.round(1.4 * s), 0, Math.PI * 2); ctx.fill()
      break
    }
    case 'qa': {
      // Red-frame reading glasses + clipboard
      ctx.strokeStyle = '#C62828'; ctx.lineWidth = Math.max(1, s * 0.6)
      ctx.strokeRect(cx - Math.round(4 * s), hy + Math.round(3.2 * s), Math.round(3.2 * s), Math.round(1.8 * s))
      ctx.strokeRect(cx + Math.round(0.8 * s), hy + Math.round(3.2 * s), Math.round(3.2 * s), Math.round(1.8 * s))
      ctx.beginPath(); ctx.moveTo(cx - Math.round(0.8 * s), hy + Math.round(4.1 * s)); ctx.lineTo(cx + Math.round(0.8 * s), hy + Math.round(4.1 * s)); ctx.stroke()
      // Red pen
      if (state === 'thinking' || state === 'typing') {
        ctx.fillStyle = '#D32F2F'
        ctx.fillRect(cx + Math.round(6.5 * s), deskTopY - Math.round(6.5 * s), Math.round(s), Math.round(7 * s))
        ctx.fillStyle = '#FFF'
        ctx.fillRect(cx + Math.round(6.5 * s), deskTopY - Math.round(6.5 * s), Math.round(s), Math.round(s))
        ctx.fillStyle = '#111'
        ctx.fillRect(cx + Math.round(6.5 * s), deskTopY - Math.round(0.5 * s), Math.round(s), Math.round(s))
      }
      break
    }
    case 'designer': {
      // Hoop earrings
      ctx.strokeStyle = c.accent; ctx.lineWidth = Math.max(1, s * 0.55)
      ctx.beginPath(); ctx.arc(cx - Math.round(5.5 * s), hy + Math.round(6 * s), Math.round(1.7 * s), 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.arc(cx + Math.round(5.5 * s), hy + Math.round(6 * s), Math.round(1.7 * s), 0, Math.PI * 2); ctx.stroke()
      // Stylus
      ctx.fillStyle = '#FF69B4'
      ctx.fillRect(cx + Math.round(7 * s), deskTopY - Math.round(6.5 * s), Math.round(s), Math.round(7 * s))
      ctx.fillStyle = '#111'
      ctx.fillRect(cx + Math.round(7 * s), deskTopY - Math.round(0.5 * s), Math.round(s), Math.round(s))
      break
    }
    case 'scribe': {
      // Dark thick-frame glasses
      ctx.strokeStyle = '#555'; ctx.lineWidth = Math.max(1.5, s * 0.65)
      ctx.strokeRect(cx - Math.round(3.8 * s), hy + Math.round(3.2 * s), Math.round(3.2 * s), Math.round(1.8 * s))
      ctx.strokeRect(cx + Math.round(0.6 * s), hy + Math.round(3.2 * s), Math.round(3.2 * s), Math.round(1.8 * s))
      ctx.beginPath(); ctx.moveTo(cx - Math.round(0.6 * s), hy + Math.round(4.1 * s)); ctx.lineTo(cx + Math.round(0.6 * s), hy + Math.round(4.1 * s)); ctx.stroke()
      // Notepad on desk
      ctx.fillStyle = '#FFFDE7'
      ctx.fillRect(cx - Math.round(5.5 * s), deskTopY - Math.round(2.5 * s), Math.round(6.5 * s), Math.round(5.5 * s))
      ctx.strokeStyle = '#CCC'; ctx.lineWidth = 0.5
      for (let nl = 1; nl < 5; nl++) {
        ctx.beginPath()
        ctx.moveTo(cx - Math.round(5 * s), deskTopY - Math.round(2.5 * s) + nl * Math.round(s))
        ctx.lineTo(cx + Math.round(0.5 * s), deskTopY - Math.round(2.5 * s) + nl * Math.round(s))
        ctx.stroke()
      }
      break
    }
    case 'uxTester': {
      // Phone in hand
      const phW = Math.round(3.2 * s), phH = Math.round(6 * s)
      ctx.fillStyle = '#111'
      ctx.beginPath(); rr(ctx, cx - Math.round(9 * s), deskTopY - phH, phW, phH, Math.round(s)); ctx.fill()
      ctx.fillStyle = '#4FC3F7'
      ctx.beginPath(); rr(ctx, cx - Math.round(9 * s) + 1, deskTopY - phH + 1, phW - 2, phH - 2, Math.round(s * 0.7)); ctx.fill()
      ctx.fillStyle = '#FFF'
      ctx.fillRect(cx - Math.round(9 * s) + 1, deskTopY - phH + 1, phW - 2, Math.round(s * 1.4))
      ctx.fillStyle = '#29B6F6'
      ctx.fillRect(cx - Math.round(9 * s) + 1, deskTopY - phH + Math.round(s * 1.8), phW - 2, Math.round(s))
      ctx.fillRect(cx - Math.round(9 * s) + 1, deskTopY - phH + Math.round(s * 3), phW - 2, Math.round(s))
      if (Math.floor(frame / 55) % 3 === 0) {
        ctx.strokeStyle = 'rgba(0,200,255,0.6)'; ctx.lineWidth = 1
        ctx.beginPath(); ctx.arc(cx - Math.round(9 * s) + phW / 2, deskTopY - phH / 2, phW * 0.85, 0, Math.PI * 2); ctx.stroke()
      }
      break
    }
  }
}

// ─────────────────────────────────────────────────────────
//  SLEEP Zzz ANIMATION
// ─────────────────────────────────────────────────────────
function drawSleepZzz(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number) {
  const zLetters = ['z', 'Z', 'Z']
  const sizes = [8, 11, 14]
  ctx.save()
  for (let i = 0; i < 3; i++) {
    const phase = ((frame * 0.02 + i * 0.35) % 1)
    const floatY = y - phase * 28
    const floatX = x + i * 6 + Math.sin(phase * Math.PI) * 4
    const alpha = 1 - phase * 0.7
    ctx.globalAlpha = Math.max(0, alpha * 0.7)
    ctx.fillStyle = '#A0B8D0'
    ctx.font = `bold ${sizes[i]}px monospace`
    ctx.fillText(zLetters[i], floatX, floatY)
  }
  ctx.restore()
}

// ─────────────────────────────────────────────────────────
//  DESK  (warm wood, elevated 2.5D view, lean=12s)
// ─────────────────────────────────────────────────────────
function drawDesk(ctx: CanvasRenderingContext2D, agentId: AgentId, dx: number, dy: number, dw: number, s: number) {
  const lean = Math.round(s * 12)
  const thick = Math.round(s * 7.5)
  const ds = DESK_STYLE[agentId]

  // ── TOP SURFACE (the big elevated-view payoff) ──
  const topGrad = ctx.createLinearGradient(dx, dy - lean, dx, dy)
  topGrad.addColorStop(0, ds.t0); topGrad.addColorStop(0.45, ds.t1); topGrad.addColorStop(1, ds.t2)
  ctx.fillStyle = topGrad
  ctx.fillRect(dx, dy - lean, dw, lean)

  // Surface wood grain lines
  ctx.strokeStyle = 'rgba(0,0,0,0.08)'; ctx.lineWidth = 1
  for (let g = 1; g < 5; g++) {
    const gy = dy - lean + lean * (g / 5)
    ctx.beginPath(); ctx.moveTo(dx + 2, gy); ctx.lineTo(dx + dw - 2, gy); ctx.stroke()
  }
  // Back edge (darkest — furthest)
  ctx.fillStyle = ds.back
  ctx.fillRect(dx, dy - lean, dw, 2)
  // Left highlight edge
  ctx.fillStyle = ds.leftHL
  ctx.fillRect(dx, dy - lean + 1, 3, lean - 2)
  // Right shadow edge
  ctx.fillStyle = 'rgba(0,0,0,0.25)'
  ctx.fillRect(dx + dw - 3, dy - lean, 3, lean)
  // Front-edge lip (transition to front face)
  ctx.fillStyle = ds.lip
  ctx.fillRect(dx, dy - 2, dw, 3)

  // ── FRONT FACE ──
  const frontGrad = ctx.createLinearGradient(0, dy, 0, dy + thick)
  frontGrad.addColorStop(0, ds.f0); frontGrad.addColorStop(1, ds.f1)
  ctx.fillStyle = frontGrad
  ctx.fillRect(dx, dy, dw, thick)
  // Front face top highlight
  ctx.fillStyle = 'rgba(255,200,90,0.28)'
  ctx.fillRect(dx, dy, dw, 2)
  // Front face bottom shadow
  ctx.fillStyle = 'rgba(0,0,0,0.30)'
  ctx.fillRect(dx, dy + thick - 2, dw, 2)
  // Wood grain on front face
  ctx.strokeStyle = 'rgba(0,0,0,0.11)'; ctx.lineWidth = 1
  for (let g = 1; g < 3; g++) {
    const gy = dy + thick * (g / 3)
    ctx.beginPath(); ctx.moveTo(dx, gy); ctx.lineTo(dx + dw, gy); ctx.stroke()
  }
  // Drawer divider (on larger desks)
  if (dw > 150) {
    const dxd = dx + dw - Math.round(dw * 0.30)
    ctx.strokeStyle = 'rgba(0,0,0,0.20)'; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(dxd, dy + 2); ctx.lineTo(dxd, dy + thick - 2); ctx.stroke()
    // Drawer handle
    ctx.fillStyle = ds.handle
    ctx.fillRect(dxd + Math.round(dw * 0.04), dy + thick * 0.38, Math.round(dw * 0.09), 3)
  }

  // ── LEGS ──
  const legW = 8, legH = 22
  ctx.fillStyle = '#3A2008'
  ctx.fillRect(dx + 9, dy + thick, legW, legH)
  ctx.fillRect(dx + dw - 9 - legW, dy + thick, legW, legH)
  // Leg highlight
  ctx.fillStyle = 'rgba(255,180,80,0.15)'
  ctx.fillRect(dx + 9, dy + thick, 2, legH)
  ctx.fillRect(dx + dw - 9 - legW, dy + thick, 2, legH)
  // Under-desk shadow on floor
  ctx.fillStyle = 'rgba(0,0,0,0.22)'
  ctx.beginPath()
  ctx.ellipse(dx + dw / 2, dy + thick + legH + 4, dw / 2 * 0.85, 5, 0, 0, Math.PI * 2)
  ctx.fill()

  // Desk surface amber light spill (nearest pendant lamp casts warm glow on tabletop)
  const deskCenterX = dx + dw / 2
  const nearestDist = Math.min(...LAMP_X.map(lx => Math.abs(lx - deskCenterX)))
  const glowAlpha = Math.max(0, 0.11 - nearestDist * 0.00028)
  if (glowAlpha > 0.005) {
    const deskTopY = dy - lean
    const dg = ctx.createRadialGradient(
      deskCenterX, deskTopY + lean * 0.4, 0,
      deskCenterX, deskTopY + lean * 0.4, dw * 0.55
    )
    dg.addColorStop(0, `rgba(255,175,50,${glowAlpha})`)
    dg.addColorStop(1, 'rgba(255,175,50,0)')
    ctx.fillStyle = dg
    ctx.fillRect(dx, deskTopY, dw, lean + 2)
  }
}

// ─────────────────────────────────────────────────────────
//  MONITORS + SCREEN CONTENT
// ─────────────────────────────────────────────────────────
function drawMonitors(ctx: CanvasRenderingContext2D, agentId: AgentId, dx: number, deskY: number, dw: number, s: number, count: number, frame: number, state?: AgentState) {
  const mW = Math.round(16 * s), mH = Math.round(10 * s)
  const lean = Math.round(s * 12)
  const gap = Math.round(3.5 * s)
  const startCX = dx + Math.round(9 * s) + mW / 2
  const positions = Array.from({ length: count }, (_, i) => startCX + i * (mW + gap))

  positions.forEach((mx, idx) => {
    const screenY = deskY - lean - mH - Math.round(2.5 * s)
    const screenX = mx - mW / 2

    // Monitor stand column
    ctx.fillStyle = '#252525'
    const stW = Math.round(3.5 * s)
    ctx.fillRect(mx - stW / 2, screenY + mH, stW, Math.round(3.5 * s))
    // Stand base
    ctx.fillStyle = '#1E1E1E'
    ctx.beginPath()
    rr(ctx, mx - Math.round(5 * s), screenY + mH + Math.round(3 * s), Math.round(10 * s), Math.round(2 * s), 1)
    ctx.fill()

    // Monitor bezel
    ctx.fillStyle = '#1A1A1A'
    ctx.beginPath(); rr(ctx, screenX - 2, screenY - 2, mW + 4, mH + 4, 2); ctx.fill()
    // Bezel inner edge highlight
    ctx.strokeStyle = '#2E2E2E'; ctx.lineWidth = 1
    ctx.beginPath(); rr(ctx, screenX - 2, screenY - 2, mW + 4, mH + 4, 2); ctx.stroke()

    // Screen content
    drawScreenContent(ctx, screenX, screenY, mW, mH, agentId, frame, idx)

    // Resting: dim the screen almost entirely
    if (state === 'resting') {
      ctx.fillStyle = 'rgba(0,0,0,0.82)'
      ctx.fillRect(screenX, screenY, mW, mH)
    }

    // Active states: pulsing glow overlay on screen
    if (state === 'thinking' || state === 'typing' || state === 'talking') {
      const pulse = 0.06 + Math.sin(frame * 0.08) * 0.04
      ctx.fillStyle = `rgba(100,200,255,${pulse})`
      ctx.fillRect(screenX, screenY, mW, mH)
    }

    // Screen ambient glow
    const gc = getScreenGlowColor(agentId, idx)
    const gl = ctx.createRadialGradient(mx, screenY + mH / 2, 2, mx, screenY + mH / 2, mW)
    gl.addColorStop(0, gc + '22')
    gl.addColorStop(1, gc + '00')
    ctx.fillStyle = gl
    ctx.beginPath(); ctx.arc(mx, screenY + mH / 2, mW, 0, Math.PI * 2); ctx.fill()

    // LED dot on bezel
    ctx.fillStyle = idx === 0 ? '#00CC55' : '#0044AA'
    ctx.beginPath(); ctx.arc(screenX + mW - 4, screenY + mH + 2, 2, 0, Math.PI * 2); ctx.fill()
  })
}

function getScreenGlowColor(agentId: AgentId, idx = 0): string {
  const map: Record<AgentId, string[]> = {
    manager:    ['#4A90D9'],
    coder:      ['#00FF41', '#89B4FA'],
    qa:         ['#FF5252', '#FF5252', '#69F0AE'],
    designer:   ['#FFFFFF', '#E91E63'],
    scribe:     ['#FFFDE7'],
    uxTester:   ['#4FC3F7'],
    researcher: ['#26A69A', '#80CBC4'],
    devops:     ['#7E57C2', '#B39DDB'],
    writer:     ['#FF8F00', '#FFB300'],
  }
  return (map[agentId] ?? ['#4488FF'])[idx] ?? '#4488FF'
}

function drawScreenContent(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, agentId: AgentId, frame: number, idx: number) {
  switch (agentId) {
    case 'manager': {
      ctx.fillStyle = '#0A1828'; ctx.fillRect(x, y, w, h)
      const cols = ['#4A90D9','#E67E22','#27AE60','#E74C3C','#9B59B6']
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = cols[i]
        const bw = 8 + ((frame * 0.012 + i * 0.82) % 1) * (w * 0.52)
        ctx.fillRect(x + 3, y + 2 + i * ((h - 4) / 5), bw, (h - 4) / 5 - 1)
      }
      // Title bar
      ctx.fillStyle = '#1A3050'; ctx.fillRect(x, y, w, 5)
      break
    }
    case 'coder': {
      const bgC = idx === 0 ? '#1E1E2E' : '#0D1117'
      ctx.fillStyle = bgC; ctx.fillRect(x, y, w, h)
      const lines = ['#89B4FA','#A6E3A1','#CDD6F4','#F38BA8','#89DCEB','#FAB387','#F9E2AF']
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = lines[i % lines.length]
        const indent = (i % 3) * 4
        ctx.fillRect(x + 2 + indent, y + 1 + i * ((h - 2) / 7), 6 + (i * 11 + idx * 18) % (w - 14 - indent), 2)
      }
      if (Math.floor(frame / 28) % 2 === 0) {
        ctx.fillStyle = '#CDD6F4'
        ctx.fillRect(x + 4, y + h - 5, 2, 4)
      }
      break
    }
    case 'qa': {
      if (idx === 2) {
        ctx.fillStyle = '#001208'; ctx.fillRect(x, y, w, h)
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = '#00DD44'
          ctx.fillRect(x + 2, y + 1 + i * ((h - 2) / 6), 4 + (i * 13) % (w - 8), 2)
        }
      } else {
        ctx.fillStyle = '#150808'; ctx.fillRect(x, y, w, h)
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i < 4 ? '#FF5252' : '#69F0AE'
          ctx.fillRect(x + 3, y + 1 + i * ((h - 2) / 6), w - 15, 2)
          ctx.fillStyle = i < 4 ? '#FF5252' : '#69F0AE'
          ctx.font = '5px monospace'
          ctx.fillText(i < 4 ? '✗' : '✓', x + w - 9, y + 5 + i * ((h - 2) / 6))
        }
        const scanY = y + ((frame * 0.25) % (h - 2))
        ctx.fillStyle = 'rgba(255,82,82,0.14)'
        ctx.fillRect(x, scanY, w, 2)
      }
      break
    }
    case 'designer': {
      if (idx === 0) {
        ctx.fillStyle = '#F0F0F0'; ctx.fillRect(x, y, w, h)
        const palette = ['#E91E63','#9C27B0','#2196F3','#4CAF50','#FF9800']
        palette.forEach((cl, i) => { ctx.fillStyle = cl; ctx.fillRect(x + 2 + i * 10, y + 2, 8, 8) })
        ctx.strokeStyle = '#BDBDBD'; ctx.lineWidth = 1
        ctx.strokeRect(x + 3, y + 13, w - 8, h - 16)
        ctx.fillStyle = '#E3F2FD'; ctx.fillRect(x + 4, y + 14, w - 10, 7)
        ctx.fillStyle = '#BDBDBD'
        for (let r = 0; r < 2; r++) ctx.fillRect(x + 4, y + 23 + r * 5, (w - 10) * 0.7, 3)
      } else {
        ctx.fillStyle = '#1A1A1A'; ctx.fillRect(x, y, w, h)
        const pal = ['#FF6B6B','#FFD700','#7FFF00','#00CED1','#9370DB','#FF69B4','#FF8C00','#4FC3F7']
        for (let i = 0; i < 8; i++) {
          ctx.fillStyle = pal[i]
          ctx.fillRect(x + 2 + (i % 4) * (w / 4 - 1), y + 2 + Math.floor(i / 4) * (h / 2 - 2), w / 4 - 3, h / 2 - 4)
        }
      }
      break
    }
    case 'scribe': {
      ctx.fillStyle = '#FFFDE7'; ctx.fillRect(x, y, w, h)
      ctx.fillStyle = '#6D4C41'
      for (let i = 0; i < 8; i++) {
        const lw = Math.round(8 + (i * 11) % (w - 12))
        ctx.fillRect(x + 3, y + 1 + i * ((h - 2) / 8), lw, 1.5)
      }
      const writeX = x + 3 + (frame * 0.55) % (w - 9)
      ctx.fillStyle = '#3E2723'
      ctx.fillRect(writeX, y + 1 + 7 * ((h - 2) / 8), 3, 2)
      break
    }
    case 'uxTester': {
      ctx.fillStyle = '#EEF2FF'; ctx.fillRect(x, y, w, h)
      ctx.fillStyle = '#333'
      ctx.beginPath(); rr(ctx, x + w / 4, y + 2, w / 2, h - 4, 3); ctx.fill()
      ctx.fillStyle = '#4FC3F7'
      ctx.beginPath(); rr(ctx, x + w / 4 + 2, y + 5, w / 2 - 4, h - 10, 2); ctx.fill()
      ctx.fillStyle = '#FFF'; ctx.fillRect(x + w / 4 + 2, y + 5, w / 2 - 4, 5)
      ctx.fillStyle = '#B3E5FC'
      for (let r = 0; r < 3; r++) ctx.fillRect(x + w / 4 + 2, y + 12 + r * 5, w / 2 - 4, 3)
      break
    }
    case 'researcher': {
      // Teal terminal: scrolling search results
      ctx.fillStyle = '#071A18'; ctx.fillRect(x, y, w, h)
      // Progress bar at top (search loading)
      const loadPct = ((frame * 0.009) % 1)
      ctx.fillStyle = '#0E3A32'; ctx.fillRect(x + 1, y + 1, w - 2, 3)
      ctx.fillStyle = loadPct > 0.9 ? '#80CBC4' : '#26A69A'
      ctx.fillRect(x + 1, y + 1, Math.round((w - 2) * (loadPct > 0.9 ? 1 : loadPct)), 3)
      // Scrolling result lines
      const resultCols = ['#80CBC4', '#4DB6AC', '#26A69A', '#B2DFDB', '#4DB6AC', '#80CBC4']
      const scroll = (frame * 0.15) % (h - 6)
      for (let i = 0; i < 6; i++) {
        const ly = y + 6 + i * ((h - 6) / 6) - (scroll % ((h - 6) / 6))
        if (ly >= y + 5 && ly < y + h - 1) {
          ctx.fillStyle = resultCols[i % resultCols.length]
          ctx.fillRect(x + 2, Math.round(ly), 3 + (i * 11 + 5) % (w - 7), 1.5)
        }
      }
      // Cursor blink
      if (Math.floor(frame / 22) % 2 === 0) {
        ctx.fillStyle = '#26A69A'
        ctx.fillRect(x + 2, y + h - 3, 4, 2)
      }
      break
    }
    case 'devops': {
      if (idx === 0) {
        // Pipeline / CI-CD bars
        ctx.fillStyle = '#0D0820'; ctx.fillRect(x, y, w, h)
        ctx.fillStyle = '#1A1040'; ctx.fillRect(x, y, w, 4)
        const numStages = 4
        for (let i = 0; i < numStages; i++) {
          const stageProgress = Math.min(1, ((frame * 0.005 + i * 0.22) % 1.3))
          const barY = y + 5 + i * Math.round((h - 5) / numStages)
          const barH = Math.round((h - 5) / numStages) - 1
          ctx.fillStyle = '#221050'; ctx.fillRect(x + 2, barY, w - 4, barH)
          const done = stageProgress >= 1
          ctx.fillStyle = done ? '#66BB6A' : '#7E57C2'
          ctx.fillRect(x + 2, barY, Math.round((w - 4) * (done ? 1 : stageProgress)), barH)
          // stage dot
          ctx.fillStyle = done ? '#A5D6A7' : '#CE93D8'
          ctx.beginPath(); ctx.arc(x + w - 3, barY + barH / 2, 1.5, 0, Math.PI * 2); ctx.fill()
        }
      } else {
        // Server metrics (CPU / MEM / NET)
        ctx.fillStyle = '#0D0820'; ctx.fillRect(x, y, w, h)
        const metrics = [
          { val: 0.38 + 0.22 * Math.abs(Math.sin(frame * 0.023)), col: '#7E57C2' },
          { val: 0.60 + 0.10 * Math.sin(frame * 0.017),           col: '#AB47BC' },
          { val: 0.10 + 0.40 * Math.abs(Math.sin(frame * 0.041)), col: '#5C6BC0' },
        ]
        metrics.forEach((m, i) => {
          const barY = y + 2 + i * Math.round((h - 2) / 3)
          ctx.fillStyle = '#1A1030'; ctx.fillRect(x + 2, barY, w - 4, 3)
          ctx.fillStyle = m.col; ctx.fillRect(x + 2, barY, Math.round((w - 4) * m.val), 3)
        })
        // Status LED (blink every 45 frames)
        const ledOn = Math.floor(frame / 45) % 2 === 0
        ctx.fillStyle = ledOn ? '#66BB6A' : '#1B3320'
        ctx.beginPath(); ctx.arc(x + w - 3, y + h - 3, 2, 0, Math.PI * 2); ctx.fill()
      }
      break
    }
    case 'writer': {
      // Warm amber document editor: scrolling text lines with cursor
      ctx.fillStyle = '#1A0E00'; ctx.fillRect(x, y, w, h)
      // Header bar (title bar amber)
      ctx.fillStyle = '#3A2000'; ctx.fillRect(x, y, w, 4)
      ctx.fillStyle = '#FF8F00'; ctx.fillRect(x + 2, y + 1, Math.round(w * 0.55), 2)
      // Text lines
      const textCols = ['#FFB300', '#FFA000', '#FF8F00', '#FFD54F', '#FFB300', '#FFC107', '#FFCA28']
      for (let i = 0; i < 7; i++) {
        const indent = (i % 2) * 3
        const lw = 4 + (i * 13 + 7) % (w - 8 - indent)
        ctx.fillStyle = textCols[i % textCols.length]
        ctx.fillRect(x + 2 + indent, y + 5 + i * Math.round((h - 6) / 7), lw, 1.5)
      }
      // Cursor blink on last line
      if (Math.floor(frame / 28) % 2 === 0) {
        const cursorX = x + 2 + (frame * 0.4) % (w - 6)
        ctx.fillStyle = '#FFD54F'
        ctx.fillRect(cursorX, y + h - 4, 2, 3)
      }
      break
    }
  }
}

// ─────────────────────────────────────────────────────────
//  DESK PROPS (mugs, papers, items — on top surface)
// ─────────────────────────────────────────────────────────
function drawDeskProps(ctx: CanvasRenderingContext2D, agentId: AgentId, dx: number, deskY: number, dw: number, s: number) {
  const lean = Math.round(s * 12)
  const surfY = deskY - lean   // desk back-edge = prop base line

  // Keyboard on desk (coder + qa + scribe + designer)
  if (agentId === 'coder' || agentId === 'qa' || agentId === 'scribe' || agentId === 'designer') {
    const kbX = dx + Math.round(dw * 0.44), kbW = Math.round(9 * s), kbH = Math.round(3.5 * s)
    const kbColor = agentId === 'coder' ? '#1C2A1C' : '#2A2A2A'
    ctx.fillStyle = kbColor
    ctx.beginPath(); rr(ctx, kbX, surfY - kbH + Math.round(lean * 0.5), kbW, kbH, 1); ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.08)'
    for (let row = 0; row < 3; row++) {
      ctx.fillRect(kbX + 2, surfY - kbH + Math.round(lean * 0.5) + 1 + row * Math.round(s), kbW - 4, Math.round(s) - 1)
    }
    // Coder: mechanical keyboard RGB glow strip
    if (agentId === 'coder') {
      const rgbCols = ['#FF0044','#FF8800','#FFFF00','#00FF88','#0088FF','#8800FF','#FF0044','#FF8800']
      const kbY0 = surfY - kbH + Math.round(lean * 0.5)
      rgbCols.forEach((col, ri) => {
        ctx.fillStyle = col
        ctx.globalAlpha = 0.5
        ctx.fillRect(kbX + 2 + ri * Math.round((kbW - 4) / rgbCols.length), kbY0 + kbH - 2, Math.round((kbW - 4) / rgbCols.length), 1.5)
        ctx.globalAlpha = 1
      })
    }
  }

  // Coffee / drink mug (right side, per agent)
  const drawMug = (color: string) => {
    const mugX = dx + dw - Math.round(14 * s)
    const mugY = surfY - Math.round(5.5 * s)
    const mugW = Math.round(4.5 * s), mugH = Math.round(5.5 * s)
    ctx.fillStyle = color
    ctx.beginPath(); rr(ctx, mugX, mugY, mugW, mugH, 1); ctx.fill()
    ctx.fillStyle = '#3A1A08'
    ctx.beginPath(); ctx.ellipse(mugX + mugW / 2, mugY + 2, mugW / 2 - 1, Math.round(s * 0.6), 0, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.2, Math.round(s * 0.65))
    ctx.beginPath()
    ctx.arc(mugX + mugW + Math.round(s * 0.6), mugY + mugH / 2, Math.round(1.8 * s), -Math.PI * 0.5, Math.PI * 0.5)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(220,220,220,0.35)'; ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(mugX + mugW * 0.35, mugY - 2)
    ctx.quadraticCurveTo(mugX + mugW * 0.1, mugY - 6, mugX + mugW * 0.45, mugY - 10)
    ctx.stroke()
  }

  // Agent-specific props
  switch (agentId) {
    case 'coder': {
      drawMug('#2D5A27')
      // Mini cactus (left corner)
      const cx2 = dx + Math.round(10 * s)
      const cy2 = surfY - Math.round(7 * s)
      ctx.fillStyle = '#5A3C20'; ctx.fillRect(cx2 - Math.round(s), cy2 + Math.round(4 * s), Math.round(2 * s), Math.round(3 * s))
      ctx.fillStyle = '#2E7D32'; ctx.fillRect(cx2 - Math.round(s), cy2, Math.round(2 * s), Math.round(5 * s))
      ctx.fillRect(cx2 - Math.round(3.5 * s), cy2 + Math.round(s), Math.round(3.5 * s), Math.round(1.5 * s))
      ctx.fillRect(cx2 + Math.round(s), cy2 + Math.round(2 * s), Math.round(2.5 * s), Math.round(1.5 * s))
      // Energy drink can
      const canX = dx + Math.round(22 * s), canY = surfY - Math.round(6 * s)
      const canW = Math.round(2.5 * s), canH = Math.round(6 * s)
      ctx.fillStyle = '#00D4FF'
      ctx.beginPath(); rr(ctx, canX, canY, canW, canH, 1); ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(canX + 1, canY + 1, canW / 2, canH - 2)
      ctx.fillStyle = '#005080'; ctx.fillRect(canX, canY + Math.round(canH * 0.35), canW, Math.round(canH * 0.25))
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = `${Math.round(2.5 * s)}px monospace`
      ctx.fillText('NRG', canX + 1, canY + Math.round(canH * 0.55))
      break
    }
    case 'designer': {
      drawMug('#E91E63')
      // Drawing tablet (prominent — left of desk)
      const tabX = dx + Math.round(6 * s), tabY = surfY - Math.round(5.5 * s)
      const tabW = Math.round(14 * s), tabH = Math.round(9 * s)
      ctx.fillStyle = '#1A1A1A'
      ctx.beginPath(); rr(ctx, tabX, tabY, tabW, tabH, 2); ctx.fill()
      ctx.fillStyle = '#2A2A2A'
      ctx.beginPath(); rr(ctx, tabX + 2, tabY + 2, tabW - 4, tabH - 4, 1); ctx.fill()
      // Active area (lighter center)
      ctx.fillStyle = '#333'
      ctx.fillRect(tabX + 3, tabY + 3, tabW - 6, tabH - 6)
      // Stylus resting on tablet
      ctx.fillStyle = '#FF69B4'
      ctx.save(); ctx.translate(tabX + tabW * 0.7, tabY - 2); ctx.rotate(0.25)
      ctx.fillRect(-1, -Math.round(7 * s), Math.round(s), Math.round(7 * s))
      ctx.fillStyle = '#111'; ctx.fillRect(-1, -1, Math.round(s), 2)
      ctx.restore()
      // Color swatch fan (right side)
      const cols = ['#E91E63','#9C27B0','#2196F3','#4CAF50','#FF9800']
      cols.forEach((col, i) => {
        ctx.fillStyle = col
        ctx.save()
        ctx.translate(tabX + tabW + Math.round(5 * s), surfY - 2)
        ctx.rotate((-0.3 + i * 0.15) * Math.PI)
        ctx.fillRect(-Math.round(1.5 * s), -Math.round(7 * s), Math.round(3 * s), Math.round(7 * s))
        ctx.restore()
      })
      break
    }
    case 'qa': {
      drawMug('#555')
      // Stack of test printouts with ✓/✗ marks
      const pBase = dx + Math.round(8 * s)
      ;[0, 2, 4].forEach((off, oi) => {
        ctx.fillStyle = ['#FFFDE7','#FFF8E1','#FFF3CD'][oi]
        const px = pBase + off * 0.5, py = surfY - Math.round(4.5 * s) - off * 0.8
        const pw = Math.round(11 * s), ph = Math.round(5.5 * s)
        ctx.fillRect(px, py, pw, ph)
        ctx.strokeStyle = '#CCC0A0'; ctx.lineWidth = 0.5; ctx.strokeRect(px, py, pw, ph)
        // ✓ / ✗ lines on top sheet
        if (oi === 2) {
          ctx.fillStyle = '#D32F2F'; ctx.font = `${Math.round(s * 1.8)}px monospace`
          ctx.fillText('✗', px + 2, py + Math.round(ph * 0.35))
          ctx.fillText('✗', px + 2, py + Math.round(ph * 0.65))
          ctx.fillStyle = '#2E7D32'
          ctx.fillText('✓', px + Math.round(pw * 0.5), py + Math.round(ph * 0.35))
        }
      })
      // Sticky "BUG" note
      const stickyX = dx + Math.round(22 * s), stickyY = surfY - Math.round(4 * s)
      ctx.fillStyle = '#FF5252'
      ctx.fillRect(stickyX, stickyY, Math.round(6 * s), Math.round(5 * s))
      ctx.fillStyle = '#FFCDD2'; ctx.font = `bold ${Math.round(2.2 * s)}px monospace`
      ctx.fillText('BUG', stickyX + 1, stickyY + Math.round(3.5 * s))
      break
    }
    case 'scribe': {
      drawMug('#7B3FA0')
      // Stack of reference books (3 books, different colors)
      const bkX = dx + Math.round(7 * s)
      const books = [
        { c: '#1565C0', h: Math.round(8 * s) },
        { c: '#558B2F', h: Math.round(6.5 * s) },
        { c: '#C62828', h: Math.round(5 * s) },
      ]
      let bkOffset = 0
      books.forEach(bk => {
        const bkY = surfY - bk.h
        ctx.fillStyle = bk.c
        ctx.fillRect(bkX + bkOffset, bkY, Math.round(5.5 * s), bk.h)
        ctx.fillStyle = 'rgba(255,255,255,0.15)'
        ctx.fillRect(bkX + bkOffset + 1, bkY + 1, Math.round(s), bk.h - 2)
        // Title bar band
        ctx.fillStyle = 'rgba(0,0,0,0.20)'
        ctx.fillRect(bkX + bkOffset, bkY + 2, Math.round(5.5 * s), Math.round(s * 1.5))
        bkOffset += Math.round(6 * s) + 1
      })
      // Pen cup (right side)
      const pcX = dx + dw - Math.round(10 * s), pcY = surfY - Math.round(4 * s)
      ctx.fillStyle = '#7B3FA0'
      ctx.beginPath(); rr(ctx, pcX, pcY, Math.round(4.5 * s), Math.round(4 * s), 1); ctx.fill()
      // Pens sticking out
      const penColors: string[] = ['#D32F2F','#1565C0','#2E7D32']
      penColors.forEach((pc: string, pi: number) => {
        ctx.fillStyle = pc
        ctx.fillRect(pcX + Math.round(s) + pi * Math.round(1.2 * s), pcY - Math.round(3 * s), Math.round(0.8 * s), Math.round(3 * s))
      })
      break
    }
    case 'manager': {
      drawMug('#C8A800')
      // Golden nameplate (large, centered)
      const npX = dx + dw / 2 - Math.round(10 * s)
      ctx.fillStyle = '#8B6914'
      ctx.fillRect(npX, surfY - Math.round(3.8 * s), Math.round(20 * s), Math.round(3.8 * s))
      ctx.fillStyle = '#D4A017'
      ctx.fillRect(npX + 1, surfY - Math.round(3.3 * s), Math.round(18 * s), Math.round(2.8 * s))
      ctx.fillStyle = 'rgba(0,0,0,0.30)'
      ctx.fillRect(npX + 3, surfY - Math.round(2.5 * s), Math.round(12 * s), Math.round(s))
      // Award trophy (left of nameplate)
      const trX = dx + Math.round(6 * s), trY = surfY - Math.round(8 * s)
      ctx.fillStyle = '#D4AF37'
      ctx.beginPath(); rr(ctx, trX, trY, Math.round(4 * s), Math.round(5 * s), 1); ctx.fill()
      ctx.fillStyle = '#FFD700'
      ctx.beginPath(); rr(ctx, trX + Math.round(0.5 * s), trY + Math.round(0.5 * s), Math.round(3 * s), Math.round(4 * s), 1); ctx.fill()
      ctx.fillStyle = '#D4AF37'; ctx.fillRect(trX + Math.round(s), trY + Math.round(5 * s), Math.round(2 * s), Math.round(s))
      ctx.fillRect(trX, trY + Math.round(6 * s), Math.round(4 * s), Math.round(s))
      // Inbox tray (right)
      const inX = dx + dw - Math.round(22 * s), inY = surfY - Math.round(2.5 * s)
      ctx.fillStyle = '#8B6914'; ctx.fillRect(inX, inY, Math.round(10 * s), Math.round(2.5 * s))
      ctx.fillStyle = '#B8922A'; ctx.fillRect(inX + 1, inY, Math.round(10 * s) - 2, Math.round(s))
      // Papers in tray
      ctx.fillStyle = '#FFFDE7'; ctx.fillRect(inX + 1, inY - Math.round(1.5 * s), Math.round(9 * s), Math.round(1.5 * s))
      ctx.strokeStyle = '#D4C080'; ctx.lineWidth = 0.5; ctx.strokeRect(inX + 1, inY - Math.round(1.5 * s), Math.round(9 * s), Math.round(1.5 * s))
      break
    }
    case 'uxTester': {
      // Phone (left side)
      const phW = Math.round(3.2 * s), phH = Math.round(6 * s)
      const phX = dx + Math.round(6 * s), phY = surfY - phH
      ctx.fillStyle = '#111'; ctx.beginPath(); rr(ctx, phX, phY, phW, phH, Math.round(s)); ctx.fill()
      ctx.fillStyle = '#4FC3F7'; ctx.beginPath(); rr(ctx, phX + 1, phY + 1, phW - 2, phH - 2, Math.round(s * 0.7)); ctx.fill()
      ctx.fillStyle = '#FFF'; ctx.fillRect(phX + 1, phY + 1, phW - 2, Math.round(s * 1.4))
      ctx.fillStyle = '#29B6F6'
      ctx.fillRect(phX + 1, phY + Math.round(s * 1.8), phW - 2, Math.round(s))
      ctx.fillRect(phX + 1, phY + Math.round(s * 3), phW - 2, Math.round(s))
      // Tablet on stand (center)
      const tabX = dx + Math.round(11 * s), tabY = surfY - Math.round(6 * s)
      ctx.fillStyle = '#222'; ctx.beginPath(); rr(ctx, tabX, tabY, Math.round(10 * s), Math.round(7 * s), 1); ctx.fill()
      ctx.fillStyle = '#3A8ED8'; ctx.beginPath(); rr(ctx, tabX + 1, tabY + 1, Math.round(9 * s), Math.round(6 * s) - 1, 1); ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(tabX + 1, tabY + 1, Math.round(9 * s), Math.round(2 * s))
      // Post-it notes cluster
      const notes = [
        { col:'#FFFF80', ox: dx + dw - Math.round(12 * s), oy: surfY - Math.round(4 * s) },
        { col:'#80FFCC', ox: dx + dw - Math.round(10 * s), oy: surfY - Math.round(5.5 * s) },
        { col:'#FF80AA', ox: dx + dw - Math.round(8 * s),  oy: surfY - Math.round(3.5 * s) },
      ]
      notes.forEach(n => {
        ctx.fillStyle = n.col
        ctx.fillRect(n.ox, n.oy, Math.round(4.5 * s), Math.round(4 * s))
        ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 0.5
        ctx.strokeRect(n.ox, n.oy, Math.round(4.5 * s), Math.round(4 * s))
        // Lines on note
        ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 0.5
        for (let nl = 0; nl < 2; nl++) {
          ctx.beginPath()
          ctx.moveTo(n.ox + 2, n.oy + Math.round(s) + nl * Math.round(1.5 * s))
          ctx.lineTo(n.ox + Math.round(3.5 * s), n.oy + Math.round(s) + nl * Math.round(1.5 * s))
          ctx.stroke()
        }
      })
      break
    }
  }
}

// ─────────────────────────────────────────────────────────
//  SPEECH + THINKING BUBBLES
// ─────────────────────────────────────────────────────────
function drawThinkingBubble(ctx: CanvasRenderingContext2D, x: number, y: number, frame: number) {
  for (let i = 0; i < 3; i++) {
    const op = 0.3 + 0.7 * Math.abs(Math.sin(frame * 0.055 + i * 1.3))
    const r = 4.5 + i * 0.5
    ctx.fillStyle = `rgba(255,255,255,${op})`
    ctx.beginPath(); ctx.arc(x - 22 + i * 13, y, r, 0, Math.PI * 2); ctx.fill()
  }
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.beginPath(); ctx.arc(x - 30, y + 7, 3.5, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.arc(x - 35, y + 13, 2.5, 0, Math.PI * 2); ctx.fill()
}

function drawSpeechBubble(ctx: CanvasRenderingContext2D, x: number, y: number, text: string) {
  const maxW = 195, pad = 9, lh = 15, fs = 11.5
  ctx.font = `${fs}px sans-serif`
  const words = text.split(' ')
  const lines: string[] = []
  let cur = ''
  for (const w2 of words) {
    const test = cur ? `${cur} ${w2}` : w2
    if (ctx.measureText(test).width > maxW - pad * 2) { if (cur) lines.push(cur); cur = w2 } else { cur = test }
  }
  if (cur) lines.push(cur)
  const show = lines.slice(0, 3)
  if (lines.length > 3) show[2] = show[2].slice(0, -3) + '...'
  const bw = maxW, bh = show.length * lh + pad * 2
  const bx = x - bw / 2, by = y - bh - 20
  // Drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.20)'
  ctx.beginPath(); rr(ctx, bx + 3, by + 3, bw, bh, 9); ctx.fill()
  // Body
  ctx.fillStyle = 'rgba(255,255,255,0.97)'
  ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1
  ctx.beginPath(); rr(ctx, bx, by, bw, bh, 9); ctx.fill(); ctx.stroke()
  // Tail
  ctx.fillStyle = 'rgba(255,255,255,0.97)'
  ctx.beginPath()
  ctx.moveTo(x - 8, by + bh); ctx.lineTo(x + 8, by + bh); ctx.lineTo(x, by + bh + 13)
  ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#222'; ctx.font = `${fs}px sans-serif`
  show.forEach((line, i) => ctx.fillText(line, bx + pad, by + pad + (i + 1) * lh - 3))
}

// ─────────────────────────────────────────────────────────
//  [REMOVED] Wall monitor is now rendered as HTML overlay (WallMonitor.tsx)
//  Canvas position reference: x=148, y=46, w=117, h=80  (wall y=32–145; window right ~136)
// ─────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────
//  PERSONAL ASSISTANT  (cute robot, desk next to Alex)
//  Fixed position: cx=810, dy=260, s=2.0  — smaller than employees
// ─────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────
//  Orangutan helper: draw fluffy fur bumps around a circle edge
// ─────────────────────────────────────────────────────────
function drawFurBumps(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, count: number, bumpR: number, color: string) {
  ctx.fillStyle = color
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2
    ctx.beginPath()
    ctx.arc(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, bumpR, 0, Math.PI * 2)
    ctx.fill()
  }
}

// ─────────────────────────────────────────────────────────
//  Personal assistant: cute baby orangutan (IKEA Djungelskog style)
// ─────────────────────────────────────────────────────────
function drawPersonalAssistant(ctx: CanvasRenderingContext2D, cx: number, dy: number, s: number, frame: number) {
  const lean  = Math.round(12 * s)
  const thick = Math.round(7.5 * s)
  const dx    = cx - 80
  const dw    = 130
  const deskTopY = dy - lean

  // ── Warm bamboo desk (matches orangutan theme) ──
  const tg = ctx.createLinearGradient(dx, deskTopY, dx, dy)
  tg.addColorStop(0, '#3A2008'); tg.addColorStop(0.5, '#5C3A14'); tg.addColorStop(1, '#6A4218')
  ctx.fillStyle = tg; ctx.fillRect(dx, deskTopY, dw, lean)
  ctx.fillStyle = '#200E04'; ctx.fillRect(dx, deskTopY, dw, 2)
  ctx.fillStyle = '#7A4A20'; ctx.fillRect(dx, deskTopY + 1, 2, lean - 2)
  ctx.fillStyle = 'rgba(0,0,0,0.20)'; ctx.fillRect(dx + dw - 2, deskTopY, 2, lean)
  // grain lines
  ctx.strokeStyle = 'rgba(0,0,0,0.07)'; ctx.lineWidth = 1
  for (let g = 1; g < 4; g++) {
    const gy = deskTopY + lean * (g / 4)
    ctx.beginPath(); ctx.moveTo(dx + 2, gy); ctx.lineTo(dx + dw - 2, gy); ctx.stroke()
  }
  const fg = ctx.createLinearGradient(0, dy, 0, dy + thick)
  fg.addColorStop(0, '#4A2810'); fg.addColorStop(1, '#2E1808')
  ctx.fillStyle = fg; ctx.fillRect(dx, dy, dw, thick)
  ctx.fillStyle = 'rgba(255,160,60,0.20)'; ctx.fillRect(dx, dy, dw, 2)
  ctx.fillStyle = '#241004'
  ctx.fillRect(dx + 6, dy + thick, 6, 14); ctx.fillRect(dx + dw - 12, dy + thick, 6, 14)

  // ── Laptop (warm amber-tinted screen) ──
  const mW = Math.round(16 * s), mH = Math.round(10 * s)
  const sY = deskTopY - mH - Math.round(2 * s)
  const sX = dx + Math.round(7 * s)
  ctx.fillStyle = '#1C1814'; ctx.beginPath(); rr(ctx, sX - 2, sY - 2, mW + 4, mH + 4, 2); ctx.fill()
  ctx.fillStyle = '#100C08'; ctx.fillRect(sX, sY, mW, mH)
  for (let i = 0; i < 4; i++) {
    const alpha = 0.30 + 0.18 * Math.sin(frame * 0.04 + i * 0.9)
    ctx.fillStyle = `rgba(230,130,50,${alpha})`
    const lw = 2 + Math.round((i * 5 + frame * 0.025) % (mW - 5))
    ctx.fillRect(sX + 2, sY + 2 + i * Math.round(mH / 4.5), lw, 1)
  }
  const sg = ctx.createRadialGradient(sX + mW / 2, sY, 0, sX + mW / 2, sY, mW)
  sg.addColorStop(0, 'rgba(200,110,30,0.18)'); sg.addColorStop(1, 'rgba(200,110,30,0)')
  ctx.fillStyle = sg; ctx.fillRect(sX - mW, sY - mH * 2, mW * 3, mH * 3)

  // ── Orangutan character (IKEA Djungelskog style) ──
  const bob  = Math.sin(frame * 0.038) * 1.5
  const rock = Math.sin(frame * 0.024) * 0.05

  const headR = Math.round(14 * s)   // large head — Djungelskog is mostly head
  const bodyR = Math.round(5 * s)
  const bcy   = deskTopY - bodyR
  const hcy   = bcy - Math.round(bodyR * 0.3) - headR + bob

  // Djungelskog palette
  const furDark  = '#3A1A06'   // very dark outline/shadow
  const furMain  = '#5E2E0A'   // main dark chocolate brown
  const furMid   = '#7A4015'   // lighter fur (inner)
  const cream    = '#DDB850'   // face/tummy — warm tan/cream
  const creamHi  = '#F0D070'   // face highlight
  const darkDot  = '#150704'   // nose, eyes, mouth

  // Floor shadow
  ctx.fillStyle = 'rgba(40,15,0,0.20)'
  ctx.beginPath()
  ctx.ellipse(cx, deskTopY + 3, Math.round(bodyR * 1.8), Math.round(s * 2.2), 0, 0, Math.PI * 2)
  ctx.fill()

  // Body (mostly hidden behind desk)
  ctx.fillStyle = furMain
  ctx.beginPath(); ctx.arc(cx, bcy, bodyR, 0, Math.PI * 2); ctx.fill()

  // Long drooping arms on each side
  const armW2 = Math.round(3.5 * s), armLen = Math.round(11 * s)
  for (const side of [-1, 1]) {
    const ax = cx + side * (bodyR - Math.round(s * 0.5))
    ctx.fillStyle = furMain
    ctx.beginPath()
    rr(ctx, ax + (side > 0 ? 0 : -armW2), bcy - Math.round(s * 2), armW2, armLen, Math.round(s * 1.8))
    ctx.fill()
    // Hand (small cream blob resting on desk)
    ctx.fillStyle = cream
    ctx.globalAlpha = 0.7
    ctx.beginPath()
    ctx.arc(ax + (side > 0 ? armW2 * 0.5 : armW2 * -0.5), deskTopY - Math.round(s * 0.5), Math.round(s * 2.2), 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  // Ears (before head — head overlaps)
  const earR = Math.round(5.5 * s)
  const earOX = Math.round(headR * 0.87)
  const earY  = hcy + Math.round(s * 1.8)
  for (const side of [-1, 1]) {
    const ex = cx + side * earOX
    ctx.fillStyle = furMain
    ctx.beginPath(); ctx.arc(ex, earY, earR, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = furMid
    ctx.beginPath(); ctx.arc(ex, earY + Math.round(s * 0.5), earR * 0.5, 0, Math.PI * 2); ctx.fill()
  }

  // Head — apply gentle tilt
  ctx.save()
  ctx.translate(cx, hcy)
  ctx.rotate(rock)

  // Head base: large dark-chocolate circle
  const hg = ctx.createRadialGradient(-Math.round(s * 3), -Math.round(s * 4), 0, 0, 0, headR)
  hg.addColorStop(0, furMid); hg.addColorStop(0.55, furMain); hg.addColorStop(1, furDark)
  ctx.fillStyle = hg
  ctx.beginPath(); ctx.arc(0, 0, headR, 0, Math.PI * 2); ctx.fill()

  // Shaggy fur bumps ring — the "mane" that frames the face
  drawFurBumps(ctx, 0, 0, headR * 0.93, 20, Math.round(s * 2.4), furMain)
  drawFurBumps(ctx, 0, 0, headR * 1.02, 14, Math.round(s * 1.8), furDark)

  // ── Big cream face disk (DJUNGELSKOG's defining feature) ──
  // Offset slightly downward like the actual toy
  const fdCY = Math.round(s * 1.5)
  const fdW  = headR * 0.86, fdH = headR * 0.88
  const fg2 = ctx.createRadialGradient(-Math.round(s), fdCY - Math.round(s * 2), 0, 0, fdCY, fdW)
  fg2.addColorStop(0, creamHi); fg2.addColorStop(1, cream)
  ctx.fillStyle = fg2
  ctx.beginPath(); ctx.ellipse(0, fdCY, fdW, fdH, 0, 0, Math.PI * 2); ctx.fill()
  // Slight shadow at top of face (fur casting shadow)
  ctx.fillStyle = furDark
  ctx.globalAlpha = 0.12
  ctx.beginPath(); ctx.ellipse(0, fdCY - Math.round(s * 2), fdW * 0.9, fdH * 0.28, 0, Math.PI, Math.PI * 2); ctx.fill()
  ctx.globalAlpha = 1

  // ── Eyes: small dark button eyes — simple, toy-like ──
  const eyeY  = fdCY - Math.round(s * 2.8)
  const eyeX  = Math.round(s * 3.2)
  const eyeR2 = Math.round(s * 1.7)
  const blink = Math.floor(frame / 95) % 8 === 0 && frame % 12 < 4
  for (const ox of [-eyeX, eyeX]) {
    ctx.fillStyle = darkDot
    if (blink) {
      ctx.beginPath(); ctx.ellipse(ox, eyeY, eyeR2, Math.round(s * 0.3), 0, 0, Math.PI * 2); ctx.fill()
    } else {
      ctx.beginPath(); ctx.arc(ox, eyeY, eyeR2, 0, Math.PI * 2); ctx.fill()
    }
    // Shine (small)
    ctx.fillStyle = 'rgba(255,255,255,0.80)'
    ctx.beginPath(); ctx.arc(ox + Math.round(s * 0.5), eyeY - Math.round(s * 0.5), Math.round(s * 0.55), 0, Math.PI * 2); ctx.fill()
  }

  // ── Nose: flat dark oval ──
  const nY = fdCY + Math.round(s * 0.2)
  ctx.fillStyle = darkDot
  ctx.beginPath(); ctx.ellipse(0, nY, Math.round(s * 2.2), Math.round(s * 1.4), 0, 0, Math.PI * 2); ctx.fill()
  // Nostril shine
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  ctx.beginPath(); ctx.ellipse(-Math.round(s * 0.7), nY - Math.round(s * 0.3), Math.round(s * 0.6), Math.round(s * 0.4), -0.3, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.ellipse(Math.round(s * 0.7), nY - Math.round(s * 0.3), Math.round(s * 0.6), Math.round(s * 0.4), 0.3, 0, Math.PI * 2); ctx.fill()

  // ── Mouth: simple stitched gentle smile ──
  ctx.strokeStyle = darkDot
  ctx.lineWidth = Math.max(1.2, s * 0.85)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(0, nY + Math.round(s * 1.6), Math.round(s * 2.0), 0.28, Math.PI - 0.28)
  ctx.stroke()

  // Subtle cheek blush
  ctx.fillStyle = 'rgba(200,70,30,0.13)'
  for (const ox of [-Math.round(s * 5.2), Math.round(s * 5.2)]) {
    ctx.beginPath()
    ctx.ellipse(ox, nY + Math.round(s * 0.2), Math.round(s * 2.8), Math.round(s * 1.8), 0, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()  // end head tilt

  // ── Nameplate (floating above head, drawn in canvas) ──
  const lw2 = Math.round(32 * s), lh2 = Math.round(10 * s)
  const headTopY = hcy - headR - Math.round(s)
  const ly = headTopY - lh2 - Math.round(s * 1)
  ctx.fillStyle = 'rgba(15,8,2,0.82)'
  ctx.beginPath(); rr(ctx, cx - lw2 / 2, ly, lw2, lh2, Math.round(2 * s)); ctx.fill()
  ctx.strokeStyle = 'rgba(200,130,50,0.55)'; ctx.lineWidth = 1
  ctx.beginPath(); rr(ctx, cx - lw2 / 2, ly, lw2, lh2, Math.round(2 * s)); ctx.stroke()
  ctx.fillStyle = '#F5C870'
  ctx.font = `bold ${Math.round(5.5 * s)}px system-ui`
  ctx.textAlign = 'center'
  ctx.fillText('波波', cx, ly + lh2 - Math.round(3.2 * s))
  ctx.textAlign = 'left'
}

// ─────────────────────────────────────────────────────────
//  MAIN COMPONENT
// ─────────────────────────────────────────────────────────
const DRAW_ORDER: AgentId[] = ['manager', 'coder', 'researcher', 'designer', 'writer', 'devops', 'uxTester', 'qa', 'scribe']

export default function OfficeCanvas({ agentStates, speechBubbles, agentNames, onAgentClick, onPaClick }: Props) {
  const canvasRef  = useRef<HTMLCanvasElement>(null)
  const frameRef   = useRef(0)
  const animRef    = useRef<number | undefined>(undefined)
  const bgCacheRef = useRef<OffscreenCanvas | null>(null)

  // Build static background cache once on mount (saves ~150 draw calls per frame)
  useEffect(() => {
    if (typeof OffscreenCanvas === 'undefined') return
    const oc = new OffscreenCanvas(1200, 500)
    const octx = oc.getContext('2d')
    if (octx) {
      drawStaticBackground(octx as unknown as CanvasRenderingContext2D, 1200, 500)
      bgCacheRef.current = oc
    }
  }, [])

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = canvas.width, H = canvas.height
    frameRef.current++
    const frame = frameRef.current

    ctx.clearRect(0, 0, W, H)

    // 1. Static background (from OffscreenCanvas cache or direct draw as fallback)
    if (bgCacheRef.current) {
      ctx.drawImage(bgCacheRef.current, 0, 0)
    } else {
      drawStaticBackground(ctx, W, H)
    }

    // 2. Dynamic elements: pendant lights, neon sign, window shimmer, rack LEDs
    renderDynamicBackground(ctx, W, H, frame)

    // 3. Floor shadow pre-pass (warm ellipses under all furniture — must be before agents)
    renderFloorShadows(ctx)

    DRAW_ORDER.forEach(agentId => {
      const L = LAYOUT[agentId]
      const state = (agentStates[agentId] ?? 'idle') as AgentState
      const { cx, dx, dy, dw, s } = L
      const lean     = Math.round(12 * s)
      const deskTopY = dy - lean                                // desk back edge
      const bodyBottom = deskTopY + 6
      const bodyTop  = bodyBottom - Math.round(10 * s)
      const headTopY = bodyTop - Math.round(9 * s) + Math.round(2 * s)

      // 1. Chair (drawn first — appears behind character and desk)
      const chairTopY = headTopY - 10
      drawChair(ctx, cx, chairTopY, s, COLORS[agentId].chair, agentId)

      // 2. Character (upper body above desk — lower body covered by desk top)
      drawCharacter(ctx, agentId, state, cx, dy, s, frame)

      // 3. Desk top surface + front face (covers character lower body)
      drawDesk(ctx, agentId, dx, dy, dw, s)

      // 4. Props on desk surface
      drawDeskProps(ctx, agentId, dx, dy, dw, s)

      // 5. Monitors on desk (left side)
      drawMonitors(ctx, agentId, dx, dy, dw, s, L.monitors, frame, state)

      // 6. Thinking bubble
      if (state === 'thinking') {
        drawThinkingBubble(ctx, cx + Math.round(8 * s), headTopY - 10, frame)
      }

      // 6b. Sleep Zzz for resting
      if (state === 'resting') {
        drawSleepZzz(ctx, cx + Math.round(10 * s), headTopY - 8, frame)
      }

      // 7. State glow ring
      if (state === 'talking' || state === 'typing') {
        const glowC = state === 'talking' ? 'rgba(80,220,80,0.55)' : 'rgba(60,160,255,0.55)'
        ctx.strokeStyle = glowC; ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(cx, headTopY + Math.round(s * 6.5), Math.round(s * 11), 0, Math.PI * 2)
        ctx.stroke()
        // Inner glow
        ctx.globalAlpha = 0.15
        ctx.fillStyle = glowC
        ctx.beginPath()
        ctx.arc(cx, headTopY + Math.round(s * 6.5), Math.round(s * 11), 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
      }
      if (state === 'done') {
        // Done sparkle
        ctx.fillStyle = '#26C6DA'
        ctx.font = `${Math.round(10 * s)}px sans-serif`
        ctx.textAlign = 'center'
        ctx.fillText('✓', cx, headTopY - 6)
        ctx.textAlign = 'left'
      }

      // Personal assistant sits at same row as manager, drawn right after Alex
      if (agentId === 'manager') {
        drawPersonalAssistant(ctx, 810, 260, 2.0, frame)
      }

    })

    // Speech bubbles (top layer)
    const now = Date.now()
    speechBubbles
      .filter(b => b.expiresAt > now)
      .forEach(b => {
        const L = LAYOUT[b.agentId]
        // headTopY formula: (dy-lean)+6-10*s-9*s+2*s = dy-lean-17*s+6
        const headTopY = L.dy - Math.round(12 * L.s) - Math.round(17 * L.s) + 6
        drawSpeechBubble(ctx, L.cx, headTopY - 8, b.text)
      })

    animRef.current = requestAnimationFrame(draw)
  }, [agentStates, speechBubbles, agentNames])

  useEffect(() => {
    animRef.current = requestAnimationFrame(draw)
    return () => { if (animRef.current) cancelAnimationFrame(animRef.current) }
  }, [draw])

  const handleClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const sx = canvas.width / rect.width, sy = canvas.height / rect.height
    const cx = (e.clientX - rect.left) * sx, cy = (e.clientY - rect.top) * sy

    // Check personal assistant (cx=810, dy=260, s=2.0)
    const PA_CX = 810, PA_DY = 260, PA_S = 2.0
    const paLean = Math.round(12 * PA_S), paBodyR = Math.round(5 * PA_S), paHeadR = Math.round(14 * PA_S)
    const paBcy = PA_DY - paLean - paBodyR
    const paHcy = paBcy - Math.round(paBodyR * 0.3) - paHeadR
    if (cx >= PA_CX - paHeadR - 10 && cx <= PA_CX + paHeadR + 10 && cy >= paHcy - paHeadR - 5 && cy <= PA_DY + 10) {
      onPaClick?.()
      return
    }

    for (const agentId of DRAW_ORDER) {
      const L = LAYOUT[agentId]
      const headTopY = L.dy - Math.round(12 * L.s) - Math.round(17 * L.s) + 6
      if (cx >= L.cx - 60 && cx <= L.cx + 60 && cy >= headTopY - 5 && cy <= L.dy + 45) {
        onAgentClick(agentId)
        return
      }
    }
  }, [onAgentClick, onPaClick])

  return (
    <canvas
      ref={canvasRef}
      width={1200}
      height={500}
      className="w-full cursor-pointer rounded-lg border border-gray-700 shadow-lg"
      style={{ imageRendering: 'pixelated' }}
      onClick={handleClick}
    />
  )
}
