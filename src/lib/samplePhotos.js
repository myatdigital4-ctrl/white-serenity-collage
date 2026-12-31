/**
 * Generates high-resolution offline studio photography sample plates
 * so photographers can immediately test templates, panning, zooming, rotation,
 * Face-Safe Fit, and Before/After export without needing external stock URLs.
 */

function renderEditorialSample({ width, height, bgTop, bgBottom, accent, skinTone, hairTone, dressTone, mode, caption }) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  // Soft studio backdrop gradient
  const grad = ctx.createLinearGradient(0, 0, width * 0.4, height)
  grad.addColorStop(0, bgTop)
  grad.addColorStop(1, bgBottom)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, width, height)

  // Soft studio key light glow
  const glow = ctx.createRadialGradient(
    width * 0.35,
    height * 0.25,
    width * 0.05,
    width * 0.45,
    height * 0.32,
    width * 0.78
  )
  glow.addColorStop(0, 'rgba(255, 250, 240, 0.35)')
  glow.addColorStop(1, 'rgba(255, 250, 240, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, height)

  // Architectural studio arch / window light shaft
  ctx.save()
  ctx.fillStyle = accent
  ctx.globalAlpha = 0.22
  ctx.beginPath()
  ctx.roundRect(width * 0.14, height * 0.09, width * 0.72, height * 0.84, [width * 0.36, width * 0.36, 0, 0])
  ctx.fill()
  ctx.restore()

  if (mode === 'portrait' || mode === 'raw-before' || mode === 'graded-after') {
    const cx = width * 0.5
    const headY = height * 0.32
    const headR = Math.min(width, height) * 0.14

    // Shoulders & editorial gown/attire
    ctx.fillStyle = dressTone
    ctx.beginPath()
    ctx.moveTo(cx - headR * 2.5, height)
    ctx.quadraticCurveTo(cx - headR * 1.9, headY + headR * 1.55, cx - headR * 0.55, headY + headR * 1.35)
    ctx.lineTo(cx + headR * 0.55, headY + headR * 1.35)
    ctx.quadraticCurveTo(cx + headR * 1.9, headY + headR * 1.55, cx + headR * 2.5, height)
    ctx.closePath()
    ctx.fill()

    // Neck
    ctx.fillStyle = skinTone
    ctx.beginPath()
    ctx.roundRect(cx - headR * 0.34, headY + headR * 0.75, headR * 0.68, headR * 0.9, headR * 0.2)
    ctx.fill()

    // Hair backdrop
    ctx.fillStyle = hairTone
    ctx.beginPath()
    ctx.ellipse(cx, headY - headR * 0.08, headR * 1.18, headR * 1.35, 0, 0, Math.PI * 2)
    ctx.fill()

    // Face
    ctx.fillStyle = skinTone
    ctx.beginPath()
    ctx.ellipse(cx, headY, headR * 0.88, headR * 1.08, 0, 0, Math.PI * 2)
    ctx.fill()

    // Subtle facial studio sculpting (eyes / brows / cheek warmth)
    ctx.fillStyle = 'rgba(180, 120, 95, 0.18)'
    ctx.beginPath()
    ctx.ellipse(cx - headR * 0.34, headY + headR * 0.18, headR * 0.22, headR * 0.14, 0, 0, Math.PI * 2)
    ctx.ellipse(cx + headR * 0.34, headY + headR * 0.18, headR * 0.22, headR * 0.14, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.strokeStyle = hairTone
    ctx.lineWidth = Math.max(2, headR * 0.045)
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(cx - headR * 0.3, headY - headR * 0.05, headR * 0.12, Math.PI * 1.1, Math.PI * 1.9)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx + headR * 0.3, headY - headR * 0.05, headR * 0.12, Math.PI * 1.1, Math.PI * 1.9)
    ctx.stroke()

    // Soft veil / floral accent
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'
    ctx.lineWidth = Math.max(3, headR * 0.07)
    ctx.beginPath()
    ctx.arc(cx, headY + headR * 1.55, headR * 0.62, 0.15 * Math.PI, 0.85 * Math.PI)
    ctx.stroke()

    if (mode === 'raw-before') {
      // Simulate flat ungraded RAW exposure for Before/After comparison
      ctx.fillStyle = 'rgba(128, 138, 146, 0.28)'
      ctx.fillRect(0, 0, width, height)
    } else if (mode === 'graded-after') {
      // Warm filmic golden rim highlight
      const warm = ctx.createRadialGradient(width * 0.72, height * 0.24, 10, width * 0.6, height * 0.35, width * 0.75)
      warm.addColorStop(0, 'rgba(255, 224, 178, 0.36)')
      warm.addColorStop(1, 'rgba(165, 142, 115, 0.06)')
      ctx.fillStyle = warm
      ctx.fillRect(0, 0, width, height)
    }
  } else if (mode === 'couple') {
    const baseR = Math.min(width, height) * 0.125
    const people = [
      { cx: width * 0.41, y: height * 0.31, r: baseR * 1.04, dress: '#2E2B27', hair: '#1E1B18' },
      { cx: width * 0.59, y: height * 0.35, r: baseR * 0.94, dress: '#F6F2EA', hair: '#2C231D' },
    ]
    for (const p of people) {
      ctx.fillStyle = p.dress
      ctx.beginPath()
      ctx.moveTo(p.cx - p.r * 2.1, height)
      ctx.quadraticCurveTo(p.cx - p.r * 1.5, p.y + p.r * 1.5, p.cx - p.r * 0.4, p.y + p.r * 1.35)
      ctx.lineTo(p.cx + p.r * 0.4, p.y + p.r * 1.35)
      ctx.quadraticCurveTo(p.cx + p.r * 1.5, p.y + p.r * 1.5, p.cx + p.r * 2.1, height)
      ctx.closePath()
      ctx.fill()

      ctx.fillStyle = p.hair
      ctx.beginPath()
      ctx.ellipse(p.cx, p.y - p.r * 0.06, p.r * 1.12, p.r * 1.24, 0, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = skinTone
      ctx.beginPath()
      ctx.ellipse(p.cx, p.y, p.r * 0.85, p.r * 1.05, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (mode === 'floral') {
    // Still life bouquet / studio detail shot
    ctx.save()
    ctx.translate(width * 0.5, height * 0.52)
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2
      ctx.fillStyle = i % 2 === 0 ? '#F9F5EC' : '#E7D5C1'
      ctx.beginPath()
      ctx.ellipse(Math.cos(ang) * width * 0.14, Math.sin(ang) * height * 0.12, width * 0.11, width * 0.08, ang, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#C4A982'
    ctx.beginPath()
    ctx.arc(0, 0, width * 0.085, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Subtle film grain / studio texture lines
  ctx.fillStyle = 'rgba(40, 38, 32, 0.05)'
  ctx.font = `500 ${Math.round(Math.min(width, height) * 0.024)}px "Cormorant Garamond", Georgia, serif`
  ctx.textAlign = 'center'
  ctx.fillText(caption, width * 0.5, height * 0.94)

  return canvas.toDataURL('image/jpeg', 0.92)
}

export async function createStudioSamplePhotos() {
  const specs = [
    {
      name: 'PreWedding_Bride_01.jpg',
      width: 1000,
      height: 1400,
      bgTop: '#EFE8DC',
      bgBottom: '#D6C7B2',
      accent: '#FFFDF9',
      skinTone: '#DFB697',
      hairTone: '#2B211B',
      dressTone: '#FBF9F4',
      mode: 'portrait',
      caption: 'STUDIO SAMPLE · PORTRAIT',
      focalX: 0.5,
      focalY: 0.31,
    },
    {
      name: 'Couple_Serenity_02.jpg',
      width: 1400,
      height: 980,
      bgTop: '#E8E0D4',
      bgBottom: '#C7B69F',
      accent: '#FAF7F0',
      skinTone: '#DCAD8C',
      hairTone: '#231C18',
      dressTone: '#FAF7F0',
      mode: 'couple',
      caption: 'STUDIO SAMPLE · COUPLE',
      focalX: 0.5,
      focalY: 0.33,
    },
    {
      name: 'Editorial_Warm_03.jpg',
      width: 1000,
      height: 1350,
      bgTop: '#D9CBB8',
      bgBottom: '#A69076',
      accent: '#F5EFE6',
      skinTone: '#D9AA88',
      hairTone: '#1F1815',
      dressTone: '#2B2622',
      mode: 'portrait',
      caption: 'STUDIO SAMPLE · EDITORIAL',
      focalX: 0.5,
      focalY: 0.31,
    },
    {
      name: 'Bridal_Detail_04.jpg',
      width: 1100,
      height: 1100,
      bgTop: '#F3EDE3',
      bgBottom: '#DDD1C0',
      accent: '#FFFFFF',
      skinTone: '#DFB697',
      hairTone: '#2B211B',
      dressTone: '#FFFFFF',
      mode: 'floral',
      caption: 'STUDIO SAMPLE · DETAIL',
      focalX: 0.5,
      focalY: 0.5,
    },
    {
      name: 'Retouch_Before_RAW.jpg',
      width: 1000,
      height: 1350,
      bgTop: '#D4D6D4',
      bgBottom: '#ADB1AE',
      accent: '#E3E5E3',
      skinTone: '#C8A996',
      hairTone: '#363331',
      dressTone: '#E8E9E7',
      mode: 'raw-before',
      caption: 'RAW · UNGRADED',
      focalX: 0.5,
      focalY: 0.31,
    },
    {
      name: 'Retouch_After_Graded.jpg',
      width: 1000,
      height: 1350,
      bgTop: '#F2E7D8',
      bgBottom: '#C8B092',
      accent: '#FFFDF8',
      skinTone: '#E4B896',
      hairTone: '#231A15',
      dressTone: '#FCF9F2',
      mode: 'graded-after',
      caption: 'COLOR GRADED · FINAL',
      focalX: 0.5,
      focalY: 0.31,
    },
    {
      name: 'Graduation_Portrait_07.jpg',
      width: 1000,
      height: 1350,
      bgTop: '#E6DFD5',
      bgBottom: '#B8A996',
      accent: '#F8F5EE',
      skinTone: '#DDA988',
      hairTone: '#1D1815',
      dressTone: '#242220',
      mode: 'portrait',
      caption: 'STUDIO SAMPLE · GRADUATION',
      focalX: 0.5,
      focalY: 0.31,
    },
    {
      name: 'Family_Warmth_08.jpg',
      width: 1350,
      height: 1000,
      bgTop: '#F0EAE0',
      bgBottom: '#D2C2AE',
      accent: '#FFFFFF',
      skinTone: '#E0B292',
      hairTone: '#28201B',
      dressTone: '#EFE9DE',
      mode: 'couple',
      caption: 'STUDIO SAMPLE · FAMILY',
      focalX: 0.5,
      focalY: 0.33,
    },
    {
      name: 'Bouquet_Minimal_09.jpg',
      width: 1000,
      height: 1250,
      bgTop: '#ECE5D9',
      bgBottom: '#CABBA5',
      accent: '#FAF7F1',
      skinTone: '#DFB697',
      hairTone: '#2B211B',
      dressTone: '#FFFFFF',
      mode: 'floral',
      caption: 'STUDIO SAMPLE · MINIMAL',
      focalX: 0.5,
      focalY: 0.5,
    },
    {
      name: 'Editorial_Noir_10.jpg',
      width: 1100,
      height: 1100,
      bgTop: '#32312F',
      bgBottom: '#161615',
      accent: '#59554E',
      skinTone: '#D4A88B',
      hairTone: '#111010',
      dressTone: '#1E1D1C',
      mode: 'portrait',
      caption: 'STUDIO SAMPLE · NOIR',
      focalX: 0.5,
      focalY: 0.31,
    },
    {
      name: 'Studio_Golden_11.jpg',
      width: 1100,
      height: 1100,
      bgTop: '#E5C98B',
      bgBottom: '#B89251',
      accent: '#F7E7C2',
      skinTone: '#DFAF89',
      hairTone: '#241B15',
      dressTone: '#382B20',
      mode: 'portrait',
      caption: 'STUDIO SAMPLE · GOLDEN',
      focalX: 0.5,
      focalY: 0.31,
    },
    {
      name: 'Studio_Emerald_12.jpg',
      width: 1100,
      height: 1100,
      bgTop: '#354A42',
      bgBottom: '#1F2E28',
      accent: '#4F6B60',
      skinTone: '#E0B290',
      hairTone: '#1C1714',
      dressTone: '#A56D3B',
      mode: 'portrait',
      caption: 'STUDIO SAMPLE · EMERALD',
      focalX: 0.5,
      focalY: 0.31,
    },
  ]

  const results = []
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i]
    const url = renderEditorialSample(s)
    const img = new Image()
    await new Promise((resolve) => {
      img.onload = resolve
      img.src = url
    })
    results.push({
      id: `sample-${Date.now()}-${i}`,
      name: s.name,
      url,
      thumbUrl: url,
      fullUrl: url,
      img,
      width: s.width,
      height: s.height,
      orientation: s.width > s.height * 1.08 ? 'landscape' : s.width < s.height * 0.92 ? 'portrait' : 'square',
      focalX: s.focalX,
      focalY: s.focalY,
      focalMethod: 'studio-sample',
      isSample: true,
    })
  }
  return results
}
