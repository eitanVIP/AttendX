import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Tx from '../../components/Tx'
import MoveButtons from '../../components/MoveButtons'
import { DEFAULT_ACCENT } from '../../lib/theme'
import { DEFAULT_LOG_RETENTION_DAYS, DEFAULT_STREAK_RESET_DAYS, movedTo } from '../../lib/calc'
import { updateTeamStructure } from '../../lib/actions'
import { t } from '../../lib/i18n'
import IconButton, { TrashIcon } from '../../components/IconButton'
import { swapNeighbours } from './rows'

// Each row/subdivision remembers the name it had when loaded (`original`,
// null for ones added since) - that's how a save tells a rename apart from
// a delete-plus-add, so students can follow the rename instead of losing
// the membership.
function teamToDivisionRows(team) {
  const divisions = team?.divisions || []
  const subs = team?.subdivisionsByDivision || {}
  return divisions.map((name, i) => ({
    key: `${name}-${i}`,
    original: name,
    name,
    subdivisions: (subs[name] || []).map((s, j) => ({ key: `${s}-${j}`, original: s, name: s })),
  }))
}

// The team's name, colour, thresholds and divisions (one form, one Save), and its number.
export default function TeamSection({ team }) {
  const [name, setName] = useState(team?.name || '')
  const [colorPrimary, setColorPrimary] = useState(team?.colorPrimary || DEFAULT_ACCENT)
  const [minAttendance, setMinAttendance] = useState(String(team?.minAttendancePercent || 0))
  const [streakResetDays, setStreakResetDays] = useState(String(team?.streakResetDays || DEFAULT_STREAK_RESET_DAYS))
  const [logRetentionDays, setLogRetentionDays] = useState(String(team?.logRetentionDays || DEFAULT_LOG_RETENTION_DAYS))
  const [rows, setRows] = useState(teamToDivisionRows(team))
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  // Team docs can change from elsewhere (or arrive after this page's first
  // render) - keep the editable copy in sync until the admin starts typing.
  useEffect(() => {
    setName(team?.name || '')
    setColorPrimary(team?.colorPrimary || DEFAULT_ACCENT)
    setMinAttendance(String(team?.minAttendancePercent || 0))
    setStreakResetDays(String(team?.streakResetDays || DEFAULT_STREAK_RESET_DAYS))
    setLogRetentionDays(String(team?.logRetentionDays || DEFAULT_LOG_RETENTION_DAYS))
    setRows(teamToDivisionRows(team))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id])

  function addDivision() {
    setRows([...rows, { key: `new-${Date.now()}`, original: null, name: '', subdivisions: [] }])
  }

  function removeDivision(key) {
    setRows(rows.filter((r) => r.key !== key))
  }

  function renameDivision(key, newName) {
    setRows(rows.map((r) => (r.key === key ? { ...r, name: newName } : r)))
  }

  function addSubdivision(key, subName) {
    const trimmed = subName.trim()
    if (!trimmed) return
    const sub = { key: `new-${Date.now()}`, original: null, name: trimmed }
    setRows(rows.map((r) => (r.key === key ? { ...r, subdivisions: [...r.subdivisions, sub] } : r)))
  }

  function renameSubdivision(key, subKey, newName) {
    setRows(
      rows.map((r) =>
        r.key === key
          ? { ...r, subdivisions: r.subdivisions.map((s) => (s.key === subKey ? { ...s, name: newName } : s)) }
          : r
      )
    )
  }

  function removeSubdivision(key, subKey) {
    setRows(rows.map((r) => (r.key === key ? { ...r, subdivisions: r.subdivisions.filter((s) => s.key !== subKey) } : r)))
  }

  function moveDivision(key, direction) {
    setRows(swapNeighbours(rows, (r) => r.key === key, direction))
  }

  function moveDivisionTo(key, toIndex) {
    setRows(movedTo(rows, rows.findIndex((r) => r.key === key), toIndex))
  }

  function moveSubdivision(key, subKey, direction) {
    setRows(
      rows.map((r) =>
        r.key === key ? { ...r, subdivisions: swapNeighbours(r.subdivisions, (s) => s.key === subKey, direction) } : r
      )
    )
  }

  function moveSubdivisionTo(key, subKey, toIndex) {
    setRows(
      rows.map((r) =>
        r.key === key
          ? { ...r, subdivisions: movedTo(r.subdivisions, r.subdivisions.findIndex((s) => s.key === subKey), toIndex) }
          : r
      )
    )
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    const cleanRows = rows
      .map((r) => ({
        ...r,
        name: r.name.trim(),
        subdivisions: r.subdivisions.map((s) => ({ ...s, name: s.name.trim() })).filter((s) => s.name),
      }))
      .filter((r) => r.name)
    const divisions = cleanRows.map((r) => r.name)
    const subdivisionsByDivision = Object.fromEntries(cleanRows.map((r) => [r.name, r.subdivisions.map((s) => s.name)]))
    const renames = { divisions: {}, subdivisions: {} }
    for (const r of cleanRows) {
      if (r.original && r.original !== r.name) renames.divisions[r.original] = r.name
      const subRenames = Object.fromEntries(
        r.subdivisions.filter((s) => s.original && s.original !== s.name).map((s) => [s.original, s.name])
      )
      if (Object.keys(subRenames).length) renames.subdivisions[r.original ?? r.name] = subRenames
    }
    const minAttendancePercent = Math.min(100, Math.max(0, Math.round(Number(minAttendance) || 0)))
    const streakResetDaysValue = Math.max(1, Math.round(Number(streakResetDays) || DEFAULT_STREAK_RESET_DAYS))
    const logRetentionDaysValue = Math.max(1, Math.round(Number(logRetentionDays) || DEFAULT_LOG_RETENTION_DAYS))
    await updateTeamStructure(
      team.id,
      {
        name,
        colorPrimary,
        minAttendancePercent,
        streakResetDays: streakResetDaysValue,
        logRetentionDays: logRetentionDaysValue,
        divisions,
        subdivisionsByDivision,
      },
      renames
    )
    // Re-baseline so a second rename in the same visit is computed against
    // the names just saved, not the ones the page loaded with.
    setRows(teamToDivisionRows({ divisions, subdivisionsByDivision }))
    setSaving(false)
    setSaved(true)
  }

  return (
    <>
      <div className="settings-section">
        <form className="card form-card" onSubmit={handleSubmit} style={{ margin: 0 }}>
          <div className="form-grid">
            <label className="span-2">
              {t('Team name')}
              <input value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
            <label>
              {t('Accent color')}
              <input type="color" value={colorPrimary} onChange={(e) => setColorPrimary(e.target.value)} />
            </label>
            <label>
              {t('Minimum attendance to stay active (%)')}
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={minAttendance}
                onChange={(e) => setMinAttendance(e.target.value)}
              />
            </label>
            <p className="muted span-2" style={{ margin: '-6px 0 0' }}>
      {t('Students below this attendance count as inactive until it recovers. 0 turns this off.')}
    </p>
            <label>
              {t('Training streak resets after (days)')}
              <input
                type="number"
                min="1"
                step="1"
                value={streakResetDays}
                onChange={(e) => setStreakResetDays(e.target.value)}
              />
            </label>
            <p className="muted span-2" style={{ margin: '-6px 0 0' }}>
      {t('A training streak resets to 0 after this many days without a training.')}
    </p>
            <label>
              {t('System log retention (days)')}
              <input
                type="number"
                min="1"
                step="1"
                value={logRetentionDays}
                onChange={(e) => setLogRetentionDays(e.target.value)}
              />
            </label>
            <p className="muted span-2" style={{ margin: '-6px 0 0' }}>
      <Tx text="Every change is logged - see the {log}. Older entries are cleared automatically." parts={{ log: <Link to="/settings/log">{t('system log')}</Link> }} />
    </p>
          </div>

          <h2 style={{ marginTop: 20 }}>{t('Divisions')}</h2>
          <p className="muted" style={{ marginBottom: 12 }}>
      {t('Divisions group your students; subdivisions are optional. Changes save when you click Save.')}
    </p>

          {/* One list, not a nested pair of columns: a division row
              (arrows + name + Remove, plus indented subdivisions) needs
              ~300px, and half of one settings column is well under that
              on ordinary screens - the rows just spill over into the
              next card. The outer .settings-columns balance copes with
              this form being tall on its own. */}
          <div className="division-editor">
            {rows.map((row, i) => (
              <DivisionRow
                key={row.key}
                row={row}
                index={i}
                count={rows.length}
                canUp={i > 0}
                canDown={i < rows.length - 1}
                onMove={(direction) => moveDivision(row.key, direction)}
                onMoveTo={(toIndex) => moveDivisionTo(row.key, toIndex)}
                onRename={(v) => renameDivision(row.key, v)}
                onRemove={() => removeDivision(row.key)}
                onAddSub={(v) => addSubdivision(row.key, v)}
                onRenameSub={(subKey, v) => renameSubdivision(row.key, subKey, v)}
                onRemoveSub={(subKey) => removeSubdivision(row.key, subKey)}
                onMoveSub={(subKey, direction) => moveSubdivision(row.key, subKey, direction)}
                onMoveSubTo={(subKey, toIndex) => moveSubdivisionTo(row.key, subKey, toIndex)}
              />
            ))}
            {rows.length === 0 && <p className="muted">{t('No divisions yet - everyone will be ungrouped.')}</p>}
          </div>
          <button type="button" className="secondary" onClick={addDivision} style={{ marginTop: 10 }}>
            {t('+ Add division')}
          </button>

          <div className="form-actions" style={{ marginTop: 20 }}>
            {saved && <span className="muted">{t('Saved.')}</span>}
            <button type="submit" disabled={saving}>
              {saving ? t('Saving…') : t('Save')}
            </button>
          </div>
        </form>
      </div>

      <div className="settings-section">
        <h2>{t('Team number')}</h2>
        <p className="muted">
      <Tx text="{id} - what people enter to join the team or log hours. It can't be changed." parts={{ id: <code>{team?.id}</code> }} />
    </p>
      </div>
    </>
  )
}

function DivisionRow({
  row,
  index,
  count,
  canUp,
  canDown,
  onMove,
  onMoveTo,
  onRename,
  onRemove,
  onAddSub,
  onRenameSub,
  onRemoveSub,
  onMoveSub,
  onMoveSubTo,
}) {
  const [subInput, setSubInput] = useState('')

  function submitSub() {
    onAddSub(subInput)
    setSubInput('')
  }

  return (
    <div className="card" style={{ padding: 12, marginBottom: 8 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <MoveButtons
          onUp={() => onMove(-1)}
          onDown={() => onMove(1)}
          canUp={canUp}
          canDown={canDown}
          index={index}
          count={count}
          onMoveTo={onMoveTo}
          label="division"
        />
        <input
          value={row.name}
          onChange={(e) => onRename(e.target.value)}
          placeholder={t('Division name, e.g. Mechanical')}
          style={{ flex: 1, minWidth: 0 }}
        />
        <IconButton icon={TrashIcon} label={t('Remove')} onClick={onRemove} danger />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
        {row.subdivisions.map((sub, i) => (
          <div key={sub.key} style={{ display: 'flex', gap: 6, alignItems: 'center', paddingInlineStart: 24 }}>
            <MoveButtons
              onUp={() => onMoveSub(sub.key, -1)}
              onDown={() => onMoveSub(sub.key, 1)}
              canUp={i > 0}
              canDown={i < row.subdivisions.length - 1}
              index={i}
              count={row.subdivisions.length}
              onMoveTo={(toIndex) => onMoveSubTo(sub.key, toIndex)}
              label="subdivision"
            />
            <input
              value={sub.name}
              onChange={(e) => onRenameSub(sub.key, e.target.value)}
              style={{ fontSize: 13, padding: '5px 8px', flex: 1, minWidth: 0 }}
            />
            <IconButton icon={TrashIcon} label={t('Remove {name}', { name: sub.name })} onClick={() => onRemoveSub(sub.key)} danger />
          </div>
        ))}
      </div>
      {/* Not a <form>: this row already lives inside the page's outer settings
          form, and nested forms are invalid HTML (the browser will hoist
          this one out, causing a real page submit instead of the handler). */}
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <input
          value={subInput}
          onChange={(e) => setSubInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              submitSub()
            }
          }}
          placeholder={t('Add a subdivision (optional)')}
          style={{ fontSize: 13, padding: '5px 8px' }}
        />
        <button type="button" className="secondary" onClick={submitSub} style={{ fontSize: 13, padding: '5px 10px' }}>
          {t('Add')}
        </button>
      </div>
    </div>
  )
}
