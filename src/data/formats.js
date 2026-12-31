/**
 * Tile Aspect Ratios & Canvas Dimension Calculator.
 * Selecting a Tile Ratio (e.g. 2:3, 5:7, 4:3, 1:1) guarantees EVERY individual photo tile
 * inside equal grids (2×2, 2×3, 3×2, 3×3, 3×4, 4×3, etc.) has that exact proportion!
 * Also supports fixed full-canvas presets like 9:16 Story.
 */

export const TILE_RATIOS = [
  {
    id: 'tile-1x1',
    short: '1:1',
    name: 'Square',
    mode: 'tile',
    w: 1,
    h: 1,
    description: 'Each photo tile is exact 1:1 square',
  },
  {
    id: 'tile-2x3',
    short: '2:3',
    name: 'DSLR',
    mode: 'tile',
    w: 2,
    h: 3,
    description: 'Each photo tile is exact 2:3 DSLR portrait (zero head crop)',
  },
  {
    id: 'tile-5x7',
    short: '5:7',
    name: 'Print',
    mode: 'tile',
    w: 5,
    h: 7,
    description: 'Each photo tile is exact 5:7 studio portrait ratio',
  },
  {
    id: 'tile-4x3',
    short: '4:3',
    name: 'Classic',
    mode: 'tile',
    w: 4,
    h: 3,
    description: 'Each photo tile is exact 4:3 horizontal frame',
  },
  {
    id: 'tile-4x5',
    short: '4:5',
    name: 'IG',
    mode: 'tile',
    w: 4,
    h: 5,
    description: 'Each photo tile is exact 4:5 Instagram portrait',
  },
  {
    id: 'tile-3x2',
    short: '3:2',
    name: 'Wide',
    mode: 'tile',
    w: 3,
    h: 2,
    description: 'Each photo tile is exact 3:2 DSLR landscape',
  },
  {
    id: 'canvas-9x16',
    short: '9:16',
    name: 'Story',
    mode: 'canvas',
    width: 1080,
    height: 1920,
    description: 'Fixed 9:16 vertical Story / Reels canvas',
    safeGuide: {
      type: 'story',
      topRatio: 0.13,
      bottomRatio: 0.17,
      label: 'Story UI safe zone',
    },
  },
]

// Backwards-compatible alias for components expecting FORMATS
export const FORMATS = TILE_RATIOS

/**
 * Resolve exact pixel dimensions for a page given its selected format/tileRatio & template.
 * Keeps the long edge at 1440px (1×) so 2× Retina HD exports at 2880px crisp studio resolution.
 */
export function resolveCanvasFormat(formatId, template) {
  const preset = TILE_RATIOS.find((f) => f.id === formatId) || TILE_RATIOS[0]

  if (preset.mode === 'canvas') {
    return {
      ...preset,
      width: preset.width,
      height: preset.height,
    }
  }

  const cols = template?.cols || 1
  const rows = template?.rows || 1
  const totalWUnits = cols * preset.w
  const totalHUnits = rows * preset.h
  const aspect = totalWUnits / Math.max(0.01, totalHUnits)

  const baseLongEdge = 1440
  let width
  let height
  if (aspect >= 1) {
    width = baseLongEdge
    height = Math.round(baseLongEdge / aspect)
  } else {
    height = baseLongEdge
    width = Math.round(baseLongEdge * aspect)
  }

  // Round to even pixels cleanly
  width = Math.max(400, Math.round(width / 2) * 2)
  height = Math.max(400, Math.round(height / 2) * 2)

  return {
    ...preset,
    width,
    height,
    tileLabel: template?.cols && template?.rows ? `${preset.short} per tile` : preset.short,
  }
}

export const PAPER_SWATCHES = [
  { id: 'ws-cream', name: 'Serenity Cream', hex: '#FAF8F3' },
  { id: 'pure-white', name: 'Pure White', hex: '#FFFFFF' },
  { id: 'warm-linen', name: 'Warm Linen', hex: '#F1EBE0' },
  { id: 'stone-matte', name: 'Soft Stone', hex: '#E4DDD2' },
  { id: 'taupe-blush', name: 'Warm Taupe', hex: '#D8CFC2' },
  { id: 'studio-charcoal', name: 'Studio Charcoal', hex: '#22201D' },
  { id: 'matte-black', name: 'Matte Black', hex: '#111110' },
]

export const DEFAULT_BRANDING = {
  placement: 'off',
  title: 'WHITE SERENITY STUDIO',
  subtitle: 'Myitkyina · 09 794 497 589',
  fontStyle: 'editorial',
  textColor: 'auto',
}

export const DEFAULT_STYLE_PRESETS = [
  {
    id: 'seamless-zero',
    name: 'Seamless (Zero Gap)',
    builtIn: true,
    background: '#111110',
    padding: 0,
    gap: 0,
    radius: 0,
    innerBorder: 0,
    edgeBlend: 0,
    branding: {
      placement: 'off',
      title: 'WHITE SERENITY STUDIO',
      subtitle: 'Myitkyina · 09 794 497 589',
      fontStyle: 'editorial',
      textColor: 'auto',
    },
  },
  {
    id: 'seamless-soft-blend',
    name: 'Seamless Soft Blend',
    builtIn: true,
    background: '#FAF8F3',
    padding: 0,
    gap: 0,
    radius: 0,
    innerBorder: 0,
    edgeBlend: 14,
    branding: {
      placement: 'off',
      title: 'WHITE SERENITY STUDIO',
      subtitle: 'Myitkyina · 09 794 497 589',
      fontStyle: 'editorial',
      textColor: 'auto',
    },
  },
  {
    id: 'seamless-hairline',
    name: 'Seamless Thin Hairline',
    builtIn: true,
    background: '#FFFFFF',
    padding: 0,
    gap: 0.4,
    radius: 0,
    innerBorder: 0,
    edgeBlend: 0,
    branding: {
      placement: 'off',
      title: 'WHITE SERENITY STUDIO',
      subtitle: 'Myitkyina · 09 794 497 589',
      fontStyle: 'clean',
      textColor: 'auto',
    },
  },
  {
    id: 'ws-editorial-cream',
    name: 'Serenity Cream Framed',
    builtIn: true,
    background: '#FAF8F3',
    padding: 4,
    gap: 1.4,
    radius: 0,
    innerBorder: 0,
    edgeBlend: 0,
    branding: {
      placement: 'bottom',
      title: 'WHITE SERENITY STUDIO',
      subtitle: 'Myitkyina · 09 794 497 589',
      fontStyle: 'editorial',
      textColor: 'auto',
    },
  },
]
