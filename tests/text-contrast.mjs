// Contraste WCAG de texto HTML sobre superfícies de cores sólidas, com
// composição alfa. Canvas, imagens e controles nativos exigem revisão visual.
export function inspectText() {
  const ctx = document.createElement('canvas').getContext('2d', {willReadFrequently: true})
  const palette = new Map()
  function color(value) {
    if (!palette.has(value)) {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = value
      ctx.fillRect(0, 0, 1, 1)
      palette.set(value, Array.from(ctx.getImageData(0, 0, 1, 1).data))
    }
    return palette.get(value)
  }
  function over(top, bottom) {
    const a = top[3] / 255
    return top.slice(0, 3).map((n, i) => n * a + bottom[i] * (1 - a))
  }
  function luminance(rgb) {
    const [r, g, b] = rgb.map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  let tested = 0
  let complex = 0
  const failures = []
  let minimum = null
  for (const element of document.body.querySelectorAll('*')) {
    if (!(element instanceof HTMLElement) || !element.checkVisibility({opacityProperty: true, visibilityProperty: true})) continue
    if (element.matches('script, style, option, svg, canvas, select:disabled, input:disabled, button:disabled')) continue
    const rect = element.getBoundingClientRect()
    if (!rect.width || !rect.height || rect.right <= 0 || rect.bottom <= 0) continue
    const text = [...element.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent).join('').trim()
    const placeholder = !text && element instanceof HTMLInputElement && !element.value && element.placeholder
    if (!text && !placeholder) continue
    const ancestors = []
    for (let node = element; node; node = node.parentElement) ancestors.push(getComputedStyle(node))
    if (ancestors.some(s => s.backgroundImage !== 'none' || Number(s.opacity) < 1)) {
      complex++
      continue
    }
    let background = [255, 255, 255]
    for (const s of ancestors.reverse()) background = over(color(s.backgroundColor), background)
    const style = getComputedStyle(element, placeholder ? '::placeholder' : null)
    const fontSize = parseFloat(style.fontSize)
    const threshold = fontSize >= 24 || (fontSize >= 18.6667 && Number(style.fontWeight) >= 700) ? 3 : 4.5
    const light = luminance(over(color(style.color), background))
    const dark = luminance(background)
    const ratio = (Math.max(light, dark) + 0.05) / (Math.min(light, dark) + 0.05)
    const detail = {text: (text || placeholder).slice(0, 70), ratio: Number(ratio.toFixed(3)), threshold,
      element: element.tagName.toLowerCase() + '.' + element.className, foreground: style.color, background}
    if (minimum === null || ratio < minimum.ratio) minimum = detail
    if (ratio < threshold) failures.push(detail)
    tested++
  }
  return {tested, complex, minimum, failures}
}
