import { useEffect, useRef, useState } from 'react'
import { dateLocale, langDir, t } from '../lib/i18n'
import { addDays, daysBetween, formatDMY } from '../lib/tasks'
import { todayISO } from '../lib/calc'
import { groupSeason, isCompetition, isDeadline, seasonNow } from '../lib/seasonGroups'
import usePhone from '../lib/usePhone'

const DAY_W = 11
const ROW_H = 30
const HEAD_H = 40

const isSunday = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 0

function daysLeft(days) {
  if (days === 0) return t('today!')
  return days === 1 ? t('tomorrow') : t('in {n} days', { n: days })
}

// The season at a glance: only the team calendar's stages, competitions and
// deadlines - everyday tasks live on the board and the list. A closed group
// still draws its bars on its own row. Competitions run as a red band through
// every row. Time runs with the reading direction.
export default function SeasonGantt({ events }) {
  const today = todayISO()
  const labelW = usePhone() ? 130 : 310
  const [toggled, setToggled] = useState({})
  const scroller = useRef(null)
  const rtl = langDir() === 'rtl'

  const hasEvents = events.length > 0
  const starts = [...events.map((e) => e.start), today].sort()
  const ends = [...events.map((e) => e.end), today].sort()
  const first = addDays(starts[0], -2)
  const x = (iso) => daysBetween(first, iso) * DAY_W
  const todayX = x(today)

  // Opens with today in view, a couple of weeks from the edge.
  useEffect(() => {
    if (hasEvents && scroller.current) scroller.current.scrollLeft = (rtl ? -1 : 1) * Math.max(0, todayX - 14 * DAY_W)
  }, [hasEvents, todayX, rtl])

  if (!hasEvents) return <p className="muted">{t('No season plan yet. It comes from the team calendar.')}</p>

  const totalDays = daysBetween(first, addDays(ends[ends.length - 1], 3)) + 1
  const width = totalDays * DAY_W
  const days = Array.from({ length: totalDays }, (_, i) => addDays(first, i))
  const { stages, next, competition } = seasonNow(events, today)

  const rows = []
  for (const group of groupSeason(events)) {
    const open = toggled[group.id] ?? group.id === 'events'
    rows.push({ key: group.id, group, open, bars: open ? [] : group.events })
    if (open) group.events.forEach((event, i) => rows.push({ key: `${group.id}-${i}`, group, event, bars: [event] }))
  }

  return (
    <>
      <div className="card" style={{ padding: '10px 12px', marginBottom: 10, display: 'flex', gap: 18, flexWrap: 'wrap' }}>
        {stages.length > 0 ? (
          <span>
            {t('Now:')} <strong>{stages.map((name) => t(name)).join(', ')}</strong>
          </span>
        ) : (
          next && (
            <span>
              {t('Next:')} <strong>{next.title}</strong> {daysLeft(next.days)}
            </span>
          )
        )}
        {competition && (
          <span>
            🏆 <strong>{competition.title}</strong> {daysLeft(competition.days)}
          </span>
        )}
      </div>
      <div ref={scroller} className="card" style={{ overflow: 'auto', maxHeight: '75vh', padding: 0 }} dir={rtl ? 'rtl' : 'ltr'}>
        <div style={{ width: labelW + width }}>
          <div style={{ display: 'flex', height: HEAD_H, position: 'sticky', top: 0, zIndex: 3, background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
            <div style={{ width: labelW, flexShrink: 0, position: 'sticky', insetInlineStart: 0, zIndex: 4, background: 'var(--bg)' }} />
            <div style={{ position: 'relative', width }}>
              {days.map((day, i) => (
                <div key={day}>
                  {((i === 0 && Number(day.slice(8)) < 24) || day.endsWith('-01')) && (
                    <strong style={{ position: 'absolute', top: 2, insetInlineStart: x(day) + 4, fontSize: 12, whiteSpace: 'nowrap' }}>
                      {new Date(`${day}T00:00:00`).toLocaleDateString(dateLocale(), { month: 'long' })}
                    </strong>
                  )}
                  {isSunday(day) && (
                    <span className="muted" style={{ position: 'absolute', bottom: 2, insetInlineStart: x(day), fontSize: 11 }}>
                      {Number(day.slice(8))}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex' }}>
            <div style={{ width: labelW, flexShrink: 0, position: 'sticky', insetInlineStart: 0, zIndex: 2, background: 'var(--bg)', borderInlineEnd: '1px solid var(--border)' }}>
              {rows.map((row) =>
                row.event ? (
                  <div key={row.key} title={row.event.title} style={{ height: ROW_H, lineHeight: `${ROW_H}px`, paddingInline: '22px 8px', fontSize: 13, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                    {isCompetition(row.event) ? '🏆 ' : isDeadline(row.event) ? '⏰ ' : ''}
                    <bdi>{row.event.title}</bdi>
                  </div>
                ) : (
                  <button
                    key={row.key}
                    type="button"
                    className="link-btn"
                    aria-expanded={row.open}
                    onClick={() => setToggled({ ...toggled, [row.group.id]: !row.open })}
                    style={{ display: 'block', width: '100%', height: ROW_H, padding: '0 8px', textAlign: 'start', fontWeight: 700, color: 'inherit', whiteSpace: 'nowrap', overflow: 'hidden' }}
                  >
                    {row.open ? '▾' : rtl ? '◂' : '▸'}{' '}
                    <span aria-hidden="true" style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: row.group.color }} /> {t(row.group.name)}{' '}
                    <span className="muted">({row.group.events.length})</span>
                  </button>
                )
              )}
            </div>
            <div style={{ position: 'relative', width, height: rows.length * ROW_H }}>
              {days.filter(isSunday).map((day) => (
                <div key={day} style={{ position: 'absolute', insetInlineStart: x(day), width: 1, top: 0, bottom: 0, background: 'var(--border)', opacity: 0.5 }} />
              ))}
              {events.filter(isCompetition).map((e) => (
                <div key={`${e.title}${e.start}`} style={{ position: 'absolute', insetInlineStart: x(e.start), width: (daysBetween(e.start, e.end) + 1) * DAY_W, top: 0, bottom: 0, background: 'var(--danger-soft)' }} />
              ))}
              <div title={t('Today')} style={{ position: 'absolute', insetInlineStart: todayX + DAY_W / 2, width: 2, top: 0, bottom: 0, background: 'var(--accent)' }} />
              {rows.flatMap((row, i) =>
                row.bars.map((e, j) => (
                  <div
                    key={`${row.key}-${j}`}
                    title={`${e.title} (${formatDMY(e.start)}${e.end !== e.start ? ` - ${formatDMY(e.end)}` : ''})`}
                    style={{
                      position: 'absolute',
                      top: i * ROW_H + (row.event ? 6 : 10),
                      height: ROW_H - (row.event ? 12 : 20),
                      insetInlineStart: x(e.start) + 1,
                      width: (daysBetween(e.start, e.end) + 1) * DAY_W - 2,
                      borderRadius: 3,
                      background: row.group.color,
                      opacity: e.end < today ? 0.35 : 1,
                    }}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
