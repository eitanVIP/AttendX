// Decides which frozen columns stay frozen at the current width, and the
// sticky offset of each one. `sticky: 'left'` means "at the start of the row"
// and `sticky: 'right'` "at the end": in Hebrew (rtl) the row runs from the
// right, so the start columns (usually the name) freeze on the right and the
// end ones (usually Edit/Delete) on the left. The classes and offsets below
// are the physical side, which is what the scrolling code compares against.
export function planSticky(columns, widths, clientWidth, budget, mobile, rtl) {
  const lefts = []
  const rights = []
  columns.forEach((col, i) => {
    if (col.sticky === 'left') lefts.push(i)
    else if (col.sticky === 'right') rights.push(i)
  })
  const kept = new Set([...lefts, ...rights])

  // Phones only: frozen columns that together take more than `budget` of
  // the visible width leave nothing to scroll, so the least important ones
  // give up their stickiness - the most important one always keeps it. On
  // a wider screen a frozen column is frozen, full stop - a wide name
  // column plus a couple of frozen action columns is normal there, and
  // silently unfreezing one of them just looks broken.
  if (mobile && widths && clientWidth > 0 && kept.size > 1) {
    const priority = (i) => {
      const col = columns[i]
      if (col.stickyPriority != null) return col.stickyPriority
      // Default: the outermost columns matter most, left before right.
      return col.sticky === 'left' ? 1000 - lefts.indexOf(i) : 500 - (rights.length - 1 - rights.indexOf(i))
    }
    const dropOrder = [...kept].sort((a, b) => priority(a) - priority(b))
    const frozenWidth = () => [...kept].reduce((sum, i) => sum + (widths[i] || 0), 0)
    while (kept.size > 1 && frozenWidth() > budget * clientWidth) kept.delete(dropOrder.shift())
  }

  const startSide = rtl ? 'right' : 'left'
  const endSide = rtl ? 'left' : 'right'
  const startClass = rtl ? 'dt-sticky-r' : 'dt-sticky-l'
  const endClass = rtl ? 'dt-sticky-l' : 'dt-sticky-r'
  const style = {}
  const cls = {}
  let offset = 0
  let n = 0
  let lastLeft = -1
  for (const i of lefts) {
    if (!kept.has(i)) continue
    // Every frozen column past the first sits 1px further in than its true
    // offset, i.e. 1px under its neighbour: sticky cells land on fractional
    // positions, and without the overlap a hairline of whatever is
    // scrolling underneath shows through the seam between them.
    style[i] = { [startSide]: n === 0 ? 0 : Math.floor(offset) - n }
    cls[i] = startClass
    offset += widths?.[i] || 0
    n += 1
    lastLeft = i
  }
  offset = 0
  n = 0
  let firstRight = -1
  for (let k = rights.length - 1; k >= 0; k--) {
    const i = rights[k]
    if (!kept.has(i)) continue
    // The outermost right column also goes 1px past the scrollport's edge
    // (the seam there is between the cell and the edge itself).
    style[i] = { [endSide]: Math.floor(offset) - 1 - n }
    cls[i] = endClass
    offset += widths?.[i] || 0
    n += 1
    firstRight = i
  }
  if (lastLeft >= 0) cls[lastLeft] += rtl ? ' dt-edge-r' : ' dt-edge-l'
  if (firstRight >= 0) cls[firstRight] += rtl ? ' dt-edge-l' : ' dt-edge-r'
  return { style, cls }
}
