/**
 * Generates crisp full-bleed opaque PNG icons for iOS Home Screen & PWA manifest:
 * - public/apple-touch-icon.png (180×180)
 * - public/icon-192.png (192×192)
 * - public/icon-512.png (512×512)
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

function renderAppleIcon(size) {
  const buf = Buffer.alloc(size * size * 4)
  const setPx = (x, y, r, g, b, a = 255) => {
    const idx = (y * size + x) * 4
    buf[idx] = r
    buf[idx + 1] = g
    buf[idx + 2] = b
    buf[idx + 3] = a
  }

  const pad = Math.round(size * 0.2)
  const gap = Math.max(3, Math.round(size * 0.048))
  const inner = size - pad * 2
  const half = Math.floor((inner - gap) / 2)
  const tileR = Math.max(2, Math.round(size * 0.045))

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Full opaque dark charcoal studio canvas (iOS applies its own squircle mask)
      setPx(x, y, 28, 27, 25, 255)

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

const pubDir = path.resolve('public')
fs.mkdirSync(pubDir, { recursive: true })
fs.writeFileSync(path.join(pubDir, 'apple-touch-icon.png'), renderAppleIcon(180))
fs.writeFileSync(path.join(pubDir, 'icon-192.png'), renderAppleIcon(192))
fs.writeFileSync(path.join(pubDir, 'icon-512.png'), renderAppleIcon(512))
console.log('Generated iOS PWA icons in public/')
