// how far each font's letters sit from the middle of their line, by font
const offsets = new Map()

// forms measured before their web fonts had loaded
const unsettled = new Set()
let fontsSettled = false

// measures how far each form's text sits from the middle of its line, which the stylesheet uses to center text
//
// every form is read before any is written to, so that the page is only laid out once
const measure = forms => {
  const measured = []
  for (const form of forms) {
    if (!form.isConnected) continue
    const { fontStyle, fontWeight, fontSize, fontFamily } = window.getComputedStyle(form)
    const font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`

    if (!offsets.has(font)) {
      // an empty inline-block sits on the baseline, which divides the line into the font's ascent and descent
      const line = document.createElement('div')
      line.style.cssText = `position:absolute;left:-9999px;top:0;white-space:nowrap;visibility:hidden;line-height:normal;padding:0;border:0;margin:0;font-style:${fontStyle};font-weight:${fontWeight};font-size:${fontSize};font-family:${fontFamily}`
      const marker = document.createElement('span')
      marker.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'
      line.append('Hxn', marker)
      document.body.append(line)
      const { top, height } = line.getBoundingClientRect()
      const ascent = marker.getBoundingClientRect().top - top
      const descent = height - ascent
      line.remove()

      // the height of the letters is read from their pixels, drawn at 8 times their size to be accurate to a fraction of one
      const scale = 8
      const size = parseFloat(fontSize) * scale
      const baseline = Math.round(size * 2)
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(size * 4)
      canvas.height = Math.ceil(size * 3)
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.fillStyle = '#000'
      context.font = `${fontStyle} ${fontWeight} ${size}px ${fontFamily}`
      context.fillText('Hxn', 10, baseline)
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      let ink = 0
      while (ink < pixels.length && pixels[ink] >= 128) ink += 4
      const inkTop = Math.floor(ink / 4 / canvas.width)

      // there is no ink when the font draws nothing, and ink in the first row when the browser hides the pixels to prevent fingerprinting. neither can be measured
      const ratio = window.devicePixelRatio
      const exact = inkTop > 0 && inkTop < canvas.height ? (ascent - descent - (baseline - inkTop) / scale) / 2 * ratio : 0

      // browsers put text on whole device pixels. halfway between two, the text in a field or on a button is rounded away from zero
      offsets.set(font, [Math.round(exact) / ratio, Math.sign(exact) * Math.round(Math.abs(exact)) / ratio])
    }
    measured.push([form, ...offsets.get(font)])
  }

  for (const [form, offset, fieldOffset] of measured) {
    form.style.setProperty('--semanticFormsTextInkOffset', `${offset}px`)
    form.style.setProperty('--semanticFormsFieldTextInkOffset', `${fieldOffset}px`)
  }

  // text is measured in its fallback font until its web font loads, so it is measured again after that. a web font only starts loading once text using it is laid out, so the first forms are always measured again
  if (!measured.length || (fontsSettled && document.fonts.status === 'loaded')) return
  const waiting = unsettled.size > 0
  for (const [form] of measured) unsettled.add(form)
  if (waiting) return
  document.fonts.ready.then(() => {
    const again = [...unsettled]
    fontsSettled = true
    unsettled.clear()
    offsets.clear()
    measure(again)
  })
}

// measures a form once it is laid out and comes near the screen. reading its style any sooner would make the browser render a form that content-visibility is skipping
let observer
module.exports = form => {
  observer ||= new window.IntersectionObserver(entries => {
    const near = entries.filter(entry => entry.isIntersecting).map(entry => entry.target)
    for (const form of near) observer.unobserve(form)
    measure(near)
  }, { rootMargin: '100% 0px' })
  observer.observe(form)
}
