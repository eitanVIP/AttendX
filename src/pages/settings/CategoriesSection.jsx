import { useEffect, useState } from 'react'
import MoveButtons from '../../components/MoveButtons'
import { useProducts } from '../../lib/firestore-hooks'
import { movedTo } from '../../lib/calc'
import { migrateConsumableCategoriesToProducts, updateCategories } from '../../lib/actions'
import { t } from '../../lib/i18n'
import IconButton, { TrashIcon } from '../../components/IconButton'
import { swapNeighbours } from './rows'

function subsToRows(names) {
  return (names || []).map((name, i) => ({ key: `${name}-${i}`, original: name, name }))
}

function teamToCategoryRows(team) {
  return (team?.categories || []).map((name, i) => ({
    key: `${name}-${i}`,
    original: name,
    name,
    subs: subsToRows(team?.subcategories?.[name]),
    subInput: '',
  }))
}

// Mirrors the flat community-types editor below, with each category
// optionally holding its own short list of subcategories (team.subcategories,
// { category: [names] }) - one level only, no sub-subcategories. Renaming or
// removing either here rewrites every product that used the old name (see
// updateCategories).
export default function CategoriesSection({ team }) {
  const [rows, setRows] = useState(teamToCategoryRows(team))
  const [input, setInput] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [migrating, setMigrating] = useState(false)
  // Only teams that had the old category-level flag set need this at all -
  // see migrateConsumableCategoriesToProducts in actions.js.
  const { data: products } = useProducts(team?.id)
  const legacyConsumableCategories = team?.consumableCategories || []

  useEffect(() => {
    setRows(teamToCategoryRows(team))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id])

  function addCategory() {
    const trimmed = input.trim()
    if (!trimmed || rows.some((r) => r.name === trimmed)) return
    setRows([...rows, { key: `new-${Date.now()}`, original: null, name: trimmed, subs: [], subInput: '' }])
    setInput('')
  }

  function updateRow(key, update) {
    setRows(rows.map((r) => (r.key === key ? { ...r, ...update(r) } : r)))
  }

  function addSubcategory(key) {
    updateRow(key, (r) => {
      const trimmed = r.subInput.trim()
      if (!trimmed || r.subs.some((s) => s.name === trimmed)) return {}
      return { subs: [...r.subs, { key: `new-${Date.now()}`, original: null, name: trimmed }], subInput: '' }
    })
  }

  function renameSubcategory(key, subKey, value) {
    updateRow(key, (r) => ({ subs: r.subs.map((s) => (s.key === subKey ? { ...s, name: value } : s)) }))
  }

  function removeSubcategory(key, subKey) {
    updateRow(key, (r) => ({ subs: r.subs.filter((s) => s.key !== subKey) }))
  }

  function renameCategory(key, value) {
    setRows(rows.map((r) => (r.key === key ? { ...r, name: value } : r)))
  }

  function removeCategory(key) {
    setRows(rows.filter((r) => r.key !== key))
  }

  function moveCategory(key, direction) {
    setRows(swapNeighbours(rows, (r) => r.key === key, direction))
  }

  function moveCategoryTo(key, toIndex) {
    setRows(movedTo(rows, rows.findIndex((r) => r.key === key), toIndex))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    const cleanRows = rows.map((r) => ({ ...r, name: r.name.trim() })).filter((r) => r.name)
    const categories = cleanRows.map((r) => r.name)
    // Only actual renames need listing (old name -> new, for rows that
    // survived under a different one) - updateCategories treats anything
    // else missing from `categories` as removed outright.
    const renames = {}
    for (const r of cleanRows) {
      if (r.original && r.original !== r.name) renames[r.original] = r.name
    }
    // Same idea one level down, keyed by the category's NEW name. A
    // category with no subcategories is left out of the map entirely.
    const subcategories = {}
    const subcategoryRenames = {}
    for (const r of cleanRows) {
      const subs = r.subs.map((s) => ({ ...s, name: s.name.trim() })).filter((s) => s.name)
      const names = [...new Set(subs.map((s) => s.name))]
      if (names.length) subcategories[r.name] = names
      for (const s of subs) {
        if (s.original && s.original !== s.name) {
          subcategoryRenames[r.name] = { ...subcategoryRenames[r.name], [s.original]: s.name }
        }
      }
    }
    await updateCategories(team.id, categories, renames, subcategories, subcategoryRenames)
    setRows(
      categories.map((name, i) => ({
        key: `${name}-${i}`,
        original: name,
        name,
        subs: subsToRows(subcategories[name]),
        subInput: '',
      }))
    )
    setSaving(false)
    setSaved(true)
  }

  async function handleMigrateConsumable() {
    setMigrating(true)
    await migrateConsumableCategoriesToProducts(team.id, products, legacyConsumableCategories)
    setMigrating(false)
  }

  return (
    <div className="settings-section">
      <h2>{t('Product categories')}</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('Categories offered when adding a product. Changes save when you click Save and apply to existing products. Subcategories are optional.')}
      </p>
      {legacyConsumableCategories.length > 0 && (
        <p className="card form-card" style={{ maxWidth: 520, marginBottom: 12, fontSize: 13 }}>
          {legacyConsumableCategories.length === 1
            ? t('Consumable was set per category: {categories} is still flagged. Migrate once to copy it onto each product.', { categories: legacyConsumableCategories.join(', ') })
            : t('Consumable was set per category: {categories} are still flagged. Migrate once to copy it onto each product.', { categories: legacyConsumableCategories.join(', ') })}
          <span className="form-actions" style={{ marginTop: 8 }}>
            <button type="button" className="secondary" onClick={handleMigrateConsumable} disabled={migrating}>
              {migrating ? t('Migrating…') : t('Migrate to per-product Consumable')}
            </button>
          </span>
        </p>
      )}
      <form className="card form-card" onSubmit={handleSubmit} style={{ maxWidth: 520 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.length === 0 && <span className="muted">{t('None yet')}</span>}
          {rows.map((r, i) => (
            <div key={r.key}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <MoveButtons
                  onUp={() => moveCategory(r.key, -1)}
                  onDown={() => moveCategory(r.key, 1)}
                  canUp={i > 0}
                  canDown={i < rows.length - 1}
                  index={i}
                  count={rows.length}
                  onMoveTo={(toIndex) => moveCategoryTo(r.key, toIndex)}
                  label="category"
                />
                <input
                  value={r.name}
                  onChange={(e) => renameCategory(r.key, e.target.value)}
                  style={{ fontSize: 13, padding: '5px 8px', flex: 1, minWidth: 0 }}
                />
                <IconButton icon={TrashIcon} label={t('Remove {name}', { name: r.name })} onClick={() => removeCategory(r.key)} danger />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, margin: '4px 0 4px 32px' }}>
                {r.subs.map((s) => (
                  <div key={s.key} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="muted" aria-hidden="true">↳</span>
                    <input
                      value={s.name}
                      onChange={(e) => renameSubcategory(r.key, s.key, e.target.value)}
                      aria-label={t('Subcategory of {name}', { name: r.name })}
                      style={{ fontSize: 12, padding: '4px 8px', flex: 1, minWidth: 0 }}
                    />
                    <IconButton icon={TrashIcon} label={t('Remove {name}', { name: s.name })} onClick={() => removeSubcategory(r.key, s.key)} danger />
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span className="muted" aria-hidden="true">↳</span>
                  <input
                    value={r.subInput}
                    onChange={(e) => updateRow(r.key, () => ({ subInput: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        addSubcategory(r.key)
                      }
                    }}
                    placeholder={t('Add subcategory (optional)')}
                    aria-label={t('New subcategory of {name}', { name: r.name })}
                    style={{ fontSize: 12, padding: '4px 8px', flex: 1, minWidth: 0 }}
                  />
                  <button type="button" className="link-btn" onClick={() => addSubcategory(r.key)}>
                    {t('Add')}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addCategory()
              }
            }}
            placeholder={t('e.g. Electrical')}
            style={{ fontSize: 13, padding: '5px 8px' }}
          />
          <button type="button" className="secondary" onClick={addCategory} style={{ fontSize: 13, padding: '5px 10px' }}>
            {t('Add')}
          </button>
        </div>
        <div className="form-actions" style={{ marginTop: 10 }}>
          {saved && <span className="muted">{t('Saved.')}</span>}
          <button type="submit" disabled={saving}>
            {saving ? t('Saving…') : t('Save')}
          </button>
        </div>
      </form>
    </div>
  )
}
