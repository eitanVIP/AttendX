// Battery tracking: the numbers behind the Batteries page.
//
// A battery is a plain doc ({ label, season, notes, retired }). Every time one
// is tested, a reading is logged for it, as the CTRE Battery Beak shows it: V0
// (voltage with no load), V1 and V2 (voltage under its two loads), the
// internal resistance it works out and its Charge (%). The page shows the
// latest resistance of each battery on a colour: green is ready for
// competition, yellow for practice, red for isolated testing only.

// What each battery is good for, from its internal resistance (the team's own
// rule): up to 15 mΩ is competition ready, over 15 and up to 20 mΩ is practice
// ready, and over 20 mΩ is for isolated testing only. These two numbers are
// the only place to change it.
export const RESISTANCE_COMPETITION_MAX_MILLIOHM = 15
export const RESISTANCE_PRACTICE_MAX_MILLIOHM = 20

// The ring on a battery's card: full at BEST mΩ or lower, empty at WORST mΩ or higher.
export const RESISTANCE_BEST_MILLIOHM = 8
export const RESISTANCE_WORST_MILLIOHM = 25

export const DEFAULT_BATTERY = { label: '', season: '', notes: '', retired: false }
export const DEFAULT_READING = { batteryId: '', date: '', v0: '', v1: '', v2: '', resistance: '', charge: '' }

const num = (v) => {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

// The Beak shows the resistance in ohms (0.010 is 10 mΩ), always a whole number
// of milliohms. The form takes it as the Beak shows it; it is saved in mΩ.
export const ohmsToMilliohm = (ohms) => {
  const v = num(ohms)
  return v === null ? null : Math.round(v * 1000)
}
export const milliohmToOhms = (milliohm) => {
  const v = num(milliohm)
  return v === null ? '' : (v / 1000).toFixed(3)
}

// What a form turns into when saved: every number as a number (null when left empty).
export function buildReading(form, today) {
  return {
    batteryId: form.batteryId,
    date: form.date || today,
    v0: num(form.v0),
    v1: num(form.v1),
    v2: num(form.v2),
    resistance: ohmsToMilliohm(form.resistance),
    charge: num(form.charge),
  }
}

// null when the reading can be saved, otherwise what to tell the user.
export function readingProblem(form) {
  if (!form.batteryId) return 'Pick a battery.'
  const volts = ['v0', 'v1', 'v2'].map((k) => num(form[k]))
  const resistance = num(form.resistance)
  const charge = num(form.charge)
  if ([...volts, resistance, charge].every((v) => v === null)) return 'Enter at least one number from the Beak.'
  if (volts.some((v) => v !== null && (v < 0 || v > 20))) return 'The voltage should be between 0 and 20 V.'
  // Under load the voltage only drops, so V1 and V2 can never be above V0 (no load).
  const [v0, v1, v2] = volts
  if (v0 !== null && v2 !== null && v2 > v0) return 'V2 cannot be higher than V0.'
  if (v0 !== null && v1 !== null && v1 > v0) return 'V1 cannot be higher than V0.'
  if (resistance !== null && resistance < 0) return 'The resistance cannot be negative.'
  // A battery is a few hundredths of an ohm; 12 typed here would be milliohms by mistake.
  if (resistance !== null && resistance > 0.5) return 'The Beak shows the resistance in ohms, like 0.012.'
  // The Beak caps Charge at 130%.
  if (charge !== null && (charge < 0 || charge > 130)) return 'Charge should be between 0 and 130 %.'
  return null
}

// 'competition' | 'practice' | 'testing' | 'unknown' from a resistance in mΩ.
export function healthOf(resistance) {
  const r = num(resistance)
  if (r === null) return 'unknown'
  if (r > RESISTANCE_PRACTICE_MAX_MILLIOHM) return 'testing'
  if (r > RESISTANCE_COMPETITION_MAX_MILLIOHM) return 'practice'
  return 'competition'
}

// How full the ring is, 0 to 1 (null when there is no resistance yet).
export function healthScore(resistance) {
  const r = num(resistance)
  if (r === null) return null
  const score = (RESISTANCE_WORST_MILLIOHM - r) / (RESISTANCE_WORST_MILLIOHM - RESISTANCE_BEST_MILLIOHM)
  return Math.min(1, Math.max(0, score))
}

// Newest first: by date, then by the order they were saved (`at`).
export const newestReadingFirst = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || '').localeCompare(a.at || '')

// One row per battery: its readings newest first, the latest reading, the
// latest one that has a resistance, and the tier that resistance puts it in.
export function summarizeBatteries(batteries, readings) {
  const byBattery = new Map()
  for (const r of readings) {
    if (!byBattery.has(r.batteryId)) byBattery.set(r.batteryId, [])
    byBattery.get(r.batteryId).push(r)
  }
  return batteries.map((battery) => {
    const list = (byBattery.get(battery.id) || []).slice().sort(newestReadingFirst)
    const withResistance = list.filter((r) => num(r.resistance) !== null)
    const latestResistance = withResistance[0] || null
    const before = withResistance[1] || null
    return {
      battery,
      readings: list,
      latest: list[0] || null,
      latestResistance,
      health: battery.retired ? 'retired' : healthOf(latestResistance?.resistance),
      // 1 if the resistance went up since the reading before it, -1 if down, 0 if the same or unknown.
      trend: latestResistance && before ? Math.sign(Number(latestResistance.resistance) - Number(before.resistance)) : 0,
      // The last 8 resistances, oldest first - the line on the card.
      recent: withResistance.slice(0, 8).reverse().map((r) => Number(r.resistance)),
      uses: list.length,
    }
  })
}

export const formatNumber = (v, digits = 1) => (num(v) === null ? '—' : String(Math.round(Number(v) * 10 ** digits) / 10 ** digits))

// Batteries from several years live together: the same number (B1) can exist
// in every season, so a battery is told apart by its label AND its season.
export const seasonOf = (battery) => String(battery?.season ?? '').trim()

// The name shown where batteries from different seasons can be mixed (the
// export, the picker): "B1 · 2026", or just "B1" with no season.
export const batteryName = (battery, withSeason) => (withSeason && seasonOf(battery) ? `${battery.label} · ${seasonOf(battery)}` : battery?.label || '')

// Newest season first, batteries with no season last; within a season by label (B2 before B10).
export const bySeasonThenLabel = (a, b) => {
  const sa = seasonOf(a)
  const sb = seasonOf(b)
  if (sa !== sb) return sa === '' ? 1 : sb === '' ? -1 : sb.localeCompare(sa, undefined, { numeric: true })
  return (a.label || '').localeCompare(b.label || '', undefined, { numeric: true })
}

// The summaries split by season, newest season first: [{ season, items }].
export function groupBySeason(summaries) {
  const groups = new Map()
  for (const s of summaries.slice().sort((a, b) => bySeasonThenLabel(a.battery, b.battery))) {
    const season = seasonOf(s.battery)
    if (!groups.has(season)) groups.set(season, [])
    groups.get(season).push(s)
  }
  return [...groups].map(([season, items]) => ({ season, items }))
}

// A battery with this label already exists in the same season (ignoring one battery, the one being edited).
export const labelTaken = (batteries, label, season, exceptId) =>
  batteries.some((b) => b.id !== exceptId && b.label.trim().toLowerCase() === label.trim().toLowerCase() && seasonOf(b) === String(season ?? '').trim())
