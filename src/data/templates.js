// Clean, symmetrical, edge-to-edge seamless grids for 4, 6, 9, and 12 photos.
// Equal grids specify `cols` and `rows` so ANY selected Tile Ratio (1:1, 2:3, 5:7, 4:3, 4:5, 3:2)
// automatically shapes EVERY tile inside the collage to that exact aspect ratio!

function buildEqualGrid(cols, rows) {
  const slots = []
  let idx = 1
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      slots.push({
        id: `s${idx++}`,
        x: c / cols,
        y: r / rows,
        w: 1 / cols,
        h: 1 / rows,
      })
    }
  }
  return slots
}

export const QUICK_SEAMLESS_PICKS = [
  { id: 'quad-equal-2x2', label: '4 ပုံ (2×2)', count: 4 },
  { id: 'six-equal-2x3', label: '6 ပုံ (2×3)', count: 6 },
  { id: 'six-equal-3x2', label: '6 ပုံ (3×2)', count: 6 },
  { id: 'nine-equal-3x3', label: '9 ပုံ (3×3)', count: 9 },
  { id: 'twelve-equal-3x4', label: '12 ပုံ (3×4)', count: 12 },
  { id: 'twelve-equal-4x3', label: '12 ပုံ (4×3)', count: 12 },
]

export const TEMPLATES = [
  // ==========================================
  // 4 PHOTOS (4 ပုံတွဲ) — Seamless Equal First
  // ==========================================
  {
    id: 'quad-equal-2x2',
    name: '2×2 Seamless',
    count: 4,
    cols: 2,
    rows: 2,
    category: '4',
    equal: true,
    tags: ['4', 'equal', 'seamless'],
    slots: buildEqualGrid(2, 2),
  },
  {
    id: 'quad-equal-4x1',
    name: '4 Columns',
    count: 4,
    cols: 4,
    rows: 1,
    category: '4',
    equal: true,
    tags: ['4', 'equal', 'seamless'],
    slots: buildEqualGrid(4, 1),
  },
  {
    id: 'quad-equal-1x4',
    name: '4 Rows',
    count: 4,
    cols: 1,
    rows: 4,
    category: '4',
    equal: true,
    tags: ['4', 'equal', 'seamless'],
    slots: buildEqualGrid(1, 4),
  },
  {
    id: 'quad-hero-strip',
    name: 'Hero + 3 Equal',
    count: 4,
    cols: 1,
    rows: 1,
    category: '4',
    tags: ['4', 'editorial'],
    slots: [
      { id: 's1', x: 0, y: 0, w: 1, h: 0.62 },
      { id: 's2', x: 0, y: 0.62, w: 1 / 3, h: 0.38 },
      { id: 's3', x: 1 / 3, y: 0.62, w: 1 / 3, h: 0.38 },
      { id: 's4', x: 2 / 3, y: 0.62, w: 1 / 3, h: 0.38 },
    ],
  },

  // ==========================================
  // 6 PHOTOS (6 ပုံတွဲ) — Seamless Equal First
  // ==========================================
  {
    id: 'six-equal-2x3',
    name: '2×3 Seamless',
    count: 6,
    cols: 2,
    rows: 3,
    category: '6',
    equal: true,
    tags: ['6', 'equal', 'seamless'],
    slots: buildEqualGrid(2, 3),
  },
  {
    id: 'six-equal-3x2',
    name: '3×2 Seamless',
    count: 6,
    cols: 3,
    rows: 2,
    category: '6',
    equal: true,
    tags: ['6', 'equal', 'seamless'],
    slots: buildEqualGrid(3, 2),
  },
  {
    id: 'six-equal-6x1',
    name: '6 Columns',
    count: 6,
    cols: 6,
    rows: 1,
    category: '6',
    equal: true,
    tags: ['6', 'equal', 'seamless'],
    slots: buildEqualGrid(6, 1),
  },
  {
    id: 'six-equal-1x6',
    name: '6 Rows',
    count: 6,
    cols: 1,
    rows: 6,
    category: '6',
    equal: true,
    tags: ['6', 'equal', 'seamless'],
    slots: buildEqualGrid(1, 6),
  },

  // ==========================================
  // 9 PHOTOS (9 ပုံတွဲ) — Seamless Equal First
  // ==========================================
  {
    id: 'nine-equal-3x3',
    name: '3×3 Seamless',
    count: 9,
    cols: 3,
    rows: 3,
    category: '9',
    equal: true,
    tags: ['9', 'equal', 'seamless'],
    slots: buildEqualGrid(3, 3),
  },
  {
    id: 'nine-center-spotlight',
    name: 'Center Focus 9',
    count: 9,
    cols: 3,
    rows: 3,
    category: '9',
    tags: ['9', 'equal', 'editorial'],
    slots: [
      { id: 's1', x: 0, y: 0, w: 0.28, h: 0.28 },
      { id: 's2', x: 0.28, y: 0, w: 0.44, h: 0.28 },
      { id: 's3', x: 0.72, y: 0, w: 0.28, h: 0.28 },
      { id: 's4', x: 0, y: 0.28, w: 0.28, h: 0.44 },
      { id: 's5', x: 0.28, y: 0.28, w: 0.44, h: 0.44 },
      { id: 's6', x: 0.72, y: 0.28, w: 0.28, h: 0.44 },
      { id: 's7', x: 0, y: 0.72, w: 0.28, h: 0.28 },
      { id: 's8', x: 0.28, y: 0.72, w: 0.44, h: 0.28 },
      { id: 's9', x: 0.72, y: 0.72, w: 0.28, h: 0.28 },
    ],
  },

  // ==========================================
  // 12 PHOTOS (12 ပုံတွဲ) — Exact 3×4 & 4×3
  // ==========================================
  {
    id: 'twelve-equal-3x4',
    name: '3×4 Seamless',
    count: 12,
    cols: 3,
    rows: 4,
    category: '12',
    equal: true,
    tags: ['12', 'equal', 'seamless'],
    slots: buildEqualGrid(3, 4),
  },
  {
    id: 'twelve-equal-4x3',
    name: '4×3 Seamless',
    count: 12,
    cols: 4,
    rows: 3,
    category: '12',
    equal: true,
    tags: ['12', 'equal', 'seamless'],
    slots: buildEqualGrid(4, 3),
  },

  // ==========================================
  // 2–3 PHOTOS & BEFORE / AFTER
  // ==========================================
  {
    id: 'duo-equal-2x1',
    name: '2 Side-by-Side',
    count: 2,
    cols: 2,
    rows: 1,
    category: '2-3',
    equal: true,
    tags: ['2-3', 'equal', 'seamless'],
    slots: buildEqualGrid(2, 1),
  },
  {
    id: 'duo-equal-1x2',
    name: '2 Stacked',
    count: 2,
    cols: 1,
    rows: 2,
    category: '2-3',
    equal: true,
    tags: ['2-3', 'equal', 'seamless'],
    slots: buildEqualGrid(1, 2),
  },
  {
    id: 'trio-equal-3x1',
    name: '3 Columns',
    count: 3,
    cols: 3,
    rows: 1,
    category: '2-3',
    equal: true,
    tags: ['2-3', 'equal', 'seamless'],
    slots: buildEqualGrid(3, 1),
  },
  {
    id: 'trio-equal-1x3',
    name: '3 Rows',
    count: 3,
    cols: 1,
    rows: 3,
    category: '2-3',
    equal: true,
    tags: ['2-3', 'equal', 'seamless'],
    slots: buildEqualGrid(1, 3),
  },
  {
    id: 'before-after-vertical',
    name: 'Before / After Split',
    count: 2,
    cols: 2,
    rows: 1,
    category: 'before-after',
    equal: true,
    isBeforeAfter: true,
    tags: ['2-3', 'before-after', 'seamless'],
    slots: [
      { id: 's1', x: 0, y: 0, w: 0.5, h: 1, defaultBadge: 'BEFORE' },
      { id: 's2', x: 0.5, y: 0, w: 0.5, h: 1, defaultBadge: 'AFTER' },
    ],
  },
  {
    id: 'before-after-stacked',
    name: 'Before / After Stack',
    count: 2,
    cols: 1,
    rows: 2,
    category: 'before-after',
    equal: true,
    isBeforeAfter: true,
    tags: ['2-3', 'before-after', 'seamless'],
    slots: [
      { id: 's1', x: 0, y: 0, w: 1, h: 0.5, defaultBadge: 'BEFORE' },
      { id: 's2', x: 0, y: 0.5, w: 1, h: 0.5, defaultBadge: 'AFTER' },
    ],
  },
]

export const TEMPLATE_FILTERS = [
  { id: 'all', label: 'All' },
  { id: '4', label: '4 ပုံ' },
  { id: '6', label: '6 ပုံ' },
  { id: '9', label: '9 ပုံ' },
  { id: '12', label: '12 ပုံ' },
  { id: '2-3', label: '2–3' },
  { id: 'before-after', label: 'B/A' },
]
