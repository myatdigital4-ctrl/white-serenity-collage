/**
 * Generates crisp Android launcher icons (standard, round, adaptive foreground)
 * across mdpi, hdpi, xhdpi, xxhdpi, xxxhdpi for phones & Mi Pad tablets.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
    }
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1)
    raw[rowStart] = 0
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function inRoundedRect(x, y, rx, ry, rw, rh, rad) {
  if (x < rx || y < ry || x >= rx + rw || y >= ry + rh) return false
  const cx = x < rx + rad ? rx + rad : x > rx + rw - rad ? rx + rw - rad : x
  const cy = y < ry + rad ? ry + rad : y > ry + rh - rad ? ry + rh - rad : y
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= rad * rad
}

function renderIcon(size, mode = 'square') {
  const buf = Buffer.alloc(size * size * 4)
  const setPx = (x, y, r, g, b, a = 255) => {
    const idx = (y * size + x) * 4
    buf[idx] = r
    buf[idx + 1] = g
    buf[idx + 2] = b
    buf[idx + 3] = a
  }

  const isFg = mode === 'foreground'
  const isRound = mode === 'round'
  const pad = Math.round(size * (isFg ? 0.27 : 0.18))
  const gap = Math.max(2, Math.round(size * (isFg ? 0.036 : 0.05)))
  const inner = size - pad * 2
  const half = Math.floor((inner - gap) / 2)
  const tileR = Math.max(1, Math.round(size * 0.035))
  const outerR = Math.round(size * 0.22)
  const halfS = size / 2

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!isFg) {
        if (isRound) {
          const dx = x + 0.5 - halfS
          const dy = y + 0.5 - halfS
          if (dx * dx + dy * dy > halfS * halfS) continue
        } else if (!inRoundedRect(x, y, 0, 0, size, size, outerR)) {
          continue
        }
        setPx(x, y, 28, 27, 25, 255)
      }

      if (inRoundedRect(x, y, pad, pad, half, half, tileR)) {
        setPx(x, y, 250, 248, 243, 255)
      } else if (inRoundedRect(x, y, pad + half + gap, pad, half, half, tileR)) {
        setPx(x, y, 196, 169, 130, 255)
      } else if (inRoundedRect(x, y, pad, pad + half + gap, half, half, tileR)) {
        setPx(x, y, 214, 199, 178, 255)
      } else if (inRoundedRect(x, y, pad + half + gap, pad + half + gap, half, half, tileR)) {
        setPx(x, y, 250, 248, 243, 242)
      }
    }
  }
  return encodePNG(size, size, buf)
}

const densities = [
  { dir: 'mipmap-mdpi', launcher: 48, fg: 108 },
  { dir: 'mipmap-hdpi', launcher: 72, fg: 162 },
  { dir: 'mipmap-xhdpi', launcher: 96, fg: 216 },
  { dir: 'mipmap-xxhdpi', launcher: 144, fg: 324 },
  { dir: 'mipmap-xxxhdpi', launcher: 192, fg: 432 },
]

const resRoot = path.resolve('android/app/src/main/res')
for (const d of densities) {
  const dir = path.join(resRoot, d.dir)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'ic_launcher.png'), renderIcon(d.launcher, 'square'))
  fs.writeFileSync(path.join(dir, 'ic_launcher_round.png'), renderIcon(d.launcher, 'round'))
  fs.writeFileSync(path.join(dir, 'ic_launcher_foreground.png'), renderIcon(d.fg, 'foreground'))
}

// Dark studio background for adaptive icon
const bgXmlPath = path.join(resRoot, 'values', 'ic_launcher_background.xml')
fs.writeFileSync(
  bgXmlPath,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1C1B19</color>\n</resources>\n`
)

console.log('Generated Android launcher icons for all densities (Phone & Mi Pad)')
