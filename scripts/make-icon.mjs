/**
 * Generates a crisp 256×256 PNG and valid Windows .ICO (PNG-in-ICO) for White Serenity Collage Studio.
 * Zero native dependencies — pure Node zlib + PNG encoder.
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
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1)
    raw[rowStart] = 0
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4)
  }

  const compressed = zlib.deflateSync(raw, { level: 9 })
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function drawStudioIcon(size) {
  const buf = Buffer.alloc(size * size * 4)

  const setPixel = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    const idx = (y * size + x) * 4
    buf[idx] = r
    buf[idx + 1] = g
    buf[idx + 2] = b
    buf[idx + 3] = a
  }

  const inRoundedRect = (x, y, rx, ry, rw, rh, rad) => {
    if (x < rx || y < ry || x >= rx + rw || y >= ry + rh) return false
    const cx = x < rx + rad ? rx + rad : x > rx + rw - rad ? rx + rw - rad : x
    const cy = y < ry + rad ? ry + rad : y > ry + rh - rad ? ry + rh - rad : y
    const dx = x - cx
    const dy = y - cy
    return dx * dx + dy * dy <= rad * rad
  }

  const rad = Math.round(size * 0.2)
  const pad = Math.round(size * 0.16)
  const gap = Math.round(size * 0.05)
  const inner = size - pad * 2
  const half = Math.floor((inner - gap) / 2)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!inRoundedRect(x, y, 0, 0, size, size, rad)) continue

      // Dark studio charcoal base
      setPixel(x, y, 28, 27, 25, 255)

      // Subtle brass outer border
      const borderW = Math.max(2, Math.round(size * 0.025))
      if (!inRoundedRect(x, y, borderW, borderW, size - borderW * 2, size - borderW * 2, Math.max(2, rad - borderW))) {
        setPixel(x, y, 196, 169, 130, 190)
        continue
      }

      // 4-tile seamless collage emblem (2×2 grid: Cream, Brass, Warm Linen, Cream)
      const tileR = Math.max(2, Math.round(size * 0.04))
      if (inRoundedRect(x, y, pad, pad, half, half, tileR)) {
        setPixel(x, y, 250, 248, 243, 255) // Serenity Cream
      } else if (inRoundedRect(x, y, pad + half + gap, pad, half, half, tileR)) {
        setPixel(x, y, 196, 169, 130, 255) // Studio Brass
      } else if (inRoundedRect(x, y, pad, pad + half + gap, half, half, tileR)) {
        setPixel(x, y, 214, 199, 178, 255) // Warm Taupe
      } else if (inRoundedRect(x, y, pad + half + gap, pad + half + gap, half, half, tileR)) {
        setPixel(x, y, 250, 248, 243, 240) // Serenity Cream
      }
    }
  }

  return encodePNG(size, size, buf)
}

function createIcoFromPngs(pngList) {
  const count = pngList.length
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2) // ICO
  header.writeUInt16LE(count, 4)

  const dirEntries = []
  let offset = 6 + count * 16

  for (const { size, png } of pngList) {
    const entry = Buffer.alloc(16)
    entry[0] = size >= 256 ? 0 : size
    entry[1] = size >= 256 ? 0 : size
    entry[2] = 0
    entry[3] = 0
    entry.writeUInt16LE(1, 4)
    entry.writeUInt16LE(32, 6)
    entry.writeUInt32LE(png.length, 8)
    entry.writeUInt32LE(offset, 12)
    dirEntries.push(entry)
    offset += png.length
  }

  return Buffer.concat([header, ...dirEntries, ...pngList.map((p) => p.png)])
}

const outDir = path.resolve('build')
fs.mkdirSync(outDir, { recursive: true })

const png256 = drawStudioIcon(256)
const png64 = drawStudioIcon(64)
const png32 = drawStudioIcon(32)

fs.writeFileSync(path.join(outDir, 'icon.png'), png256)
fs.writeFileSync(
  path.join(outDir, 'icon.ico'),
  createIcoFromPngs([
    { size: 256, png: png256 },
    { size: 64, png: png64 },
    { size: 32, png: png32 },
  ])
)

console.log('Generated build/icon.png and build/icon.ico')
