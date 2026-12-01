import { describe, expect, it } from 'vitest'
import { planSticky } from './stickyPlan'

// A table of a name column frozen at the start, two ordinary columns and an
// actions column frozen at the end - the shape of most tables in the app.
const columns = [{ sticky: 'left' }, {}, {}, { sticky: 'right' }]
const widths = [100, 80, 80, 90]
const plan = (rtl) => planSticky(columns, widths, 1000, 0.5, false, rtl)

describe('frozen columns in English (left to right)', () => {
  it('freezes the first column on the left and the last on the right', () => {
    const { style, cls } = plan(false)
    expect(style[0]).toEqual({ left: 0 })
    expect(cls[0]).toBe('dt-sticky-l dt-edge-l')
    expect(style[3]).toEqual({ right: -1 })
    expect(cls[3]).toBe('dt-sticky-r dt-edge-r')
  })
})

describe('frozen columns in Hebrew (right to left)', () => {
  it('freezes the first column on the right and the last on the left', () => {
    const { style, cls } = plan(true)
    expect(style[0]).toEqual({ right: 0 })
    expect(cls[0]).toBe('dt-sticky-r dt-edge-r')
    expect(style[3]).toEqual({ left: -1 })
    expect(cls[3]).toBe('dt-sticky-l dt-edge-l')
  })

  it('stacks several start columns inward from the right edge', () => {
    const { style, cls } = planSticky([{ sticky: 'left' }, { sticky: 'left' }, {}], [100, 60, 80], 1000, 0.5, false, true)
    expect(style[0]).toEqual({ right: 0 })
    expect(style[1]).toEqual({ right: 99 })
    expect(cls[1]).toBe('dt-sticky-r dt-edge-r')
  })

  it('stacks several end columns inward from the left edge', () => {
    const { style } = planSticky([{}, { sticky: 'right' }, { sticky: 'right' }], [80, 60, 100], 1000, 0.5, false, true)
    expect(style[2]).toEqual({ left: -1 })
    expect(style[1]).toEqual({ left: 98 })
  })
})
