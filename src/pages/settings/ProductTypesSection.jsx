import { useState } from 'react'
import FormPanel from '../../components/FormPanel'
import MoveButtons from '../../components/MoveButtons'
import DataTable from '../../components/DataTable'
import { useProducts, usePurchases } from '../../lib/firestore-hooks'
import { movedTo, oldPackPurchases } from '../../lib/calc'
import { evaluateFormula, isReservedFieldName, isValidFieldName } from '../../lib/formula'
import { fixOldPackPurchases, markPackPurchaseFixed, updateProductTypes, updateTeam } from '../../lib/actions'
import { t } from '../../lib/i18n'
import IconButton, { PencilIcon, TrashIcon } from '../../components/IconButton'
import { swapNeighbours } from './rows'

const emptyProductType = { name: '', fields: [], toBuyFormula: '', totalPriceFormula: '', packSizeKey: '' }

// Catches a genuine syntax error at save time without false-flagging a
// legitimate custom.<field> reference - every possible custom field reads
// as 1 here, so only a real parse/unknown-function problem can surface.
// Keys are lowercase because the parser lowercases every identifier it
// reads (formula.js), regardless of how the formula itself capitalizes it.
const FORMULA_PROBE_SCOPE = {
  sku: 1,
  price: 1,
  stock: 1,
  wanted: 1,
  tobuy: 1,
  convertedprice: 1,
  custom: new Proxy({}, { get: () => 1 }),
}

function validateFormula(source) {
  if (!source.trim()) return null
  return evaluateFormula(source, FORMULA_PROBE_SCOPE).error
}

// Templates for products that need more than the usual fields (see
// hasCustomData/customData in calc.js) - each one is a name, an ordered
// list of field names, and optionally a to-buy/total-price formula, edited
// one at a time in a modal (unlike Categories' flat inline list) since a
// type's own field list needs its own add/remove/reorder UI. A product
// only ever stores which type it is (by name) and its own field values -
// never a copy of the formulas - so editing a formula here changes every
// product of that type immediately (see computeToBuy/computeTotalPrice in
// calc.js). Renaming a type, or renaming one of its fields, carries every
// product already using it over to the new name (see updateProductTypes)
// so their custom field values stay attached instead of silently
// disappearing from the form; deleting a type or a field still just leaves
// those products' stored values as-is, unreferenced, the same as it always
// has. Fields are tracked in `form.fields` as { key, original, name } (key
// is a stable identity for reordering, `original` is the field's saved
// name or null for one just added in this edit) rather than plain strings,
// the same reason CategoriesSection's rows aren't - a plain string array
// can't tell "renamed in place" apart from "removed one, added another"
// once fields have also been reordered.
export default function ProductTypesSection({ team }) {
  const types = team?.productTypes || []
  const [showForm, setShowForm] = useState(false)
  const [editingIndex, setEditingIndex] = useState(null)
  const [form, setForm] = useState(emptyProductType)
  const [fieldInput, setFieldInput] = useState('')
  const [error, setError] = useState('')
  const { data: products } = useProducts(team?.id)
  const { data: purchases } = usePurchases(team?.id)
  const [fixing, setFixing] = useState(false)
  // Purchases logged before a type had a pack size only added packs to stock
  // - offered as a one-time fix once the pack size is set.
  const oldPackFixes = oldPackPurchases(purchases, products, types)

  async function handleFixOldPacks() {
    const units = oldPackFixes.reduce((sum, f) => sum + f.purchase.quantity * (f.packSize - 1), 0)
    if (!confirm(t('Add the missing {units} units to stock across {length} purchase(s)? Only do this once - check below that these are right.', { units, length: oldPackFixes.length }))) return
    setFixing(true)
    await fixOldPackPurchases(team.id, oldPackFixes)
    setFixing(false)
  }

  function startNew() {
    setEditingIndex(null)
    setForm(emptyProductType)
    setFieldInput('')
    setError('')
    setShowForm(true)
  }

  function startEdit(index) {
    const t = types[index]
    setEditingIndex(index)
    setForm({
      name: t.name,
      fields: t.fields.map((f, i) => ({ key: `${f}-${i}`, original: f, name: f })),
      toBuyFormula: t.toBuyFormula || '',
      totalPriceFormula: t.totalPriceFormula || '',
      // Tracked by the field row's key, not its name, so renaming the field
      // in this same edit keeps it selected.
      packSizeKey: t.packSizeField ? `${t.packSizeField}-${t.fields.indexOf(t.packSizeField)}` : '',
    })
    setFieldInput('')
    setError('')
    setShowForm(true)
  }

  function addField() {
    const trimmed = fieldInput.trim()
    if (!trimmed || form.fields.some((r) => r.name === trimmed)) return
    if (isReservedFieldName(trimmed)) {
      setError(t('"{trimmed}" is reserved for the to-buy/total-price formulas below - pick another name.', { trimmed }))
      return
    }
    if (!isValidFieldName(trimmed)) {
      setError(t('"{trimmed}" isn\'t a valid field name - it can\'t start and end with "__", or contain "/".', { trimmed }))
      return
    }
    setForm({ ...form, fields: [...form.fields, { key: `new-${Date.now()}`, original: null, name: trimmed }] })
    setFieldInput('')
    setError('')
  }

  function renameField(key, value) {
    setForm({ ...form, fields: form.fields.map((r) => (r.key === key ? { ...r, name: value } : r)) })
  }

  function removeField(key) {
    setForm({ ...form, fields: form.fields.filter((r) => r.key !== key) })
  }

  function moveField(key, direction) {
    setForm({ ...form, fields: swapNeighbours(form.fields, (r) => r.key === key, direction) })
  }

  function moveFieldTo(key, toIndex) {
    setForm({ ...form, fields: movedTo(form.fields, form.fields.findIndex((r) => r.key === key), toIndex) })
  }

  function handleSubmit(e) {
    e.preventDefault()
    const name = form.name.trim()
    const cleanFields = form.fields.map((r) => ({ ...r, name: r.name.trim() })).filter((r) => r.name)
    const fields = cleanFields.map((r) => r.name)
    const others = types.filter((_, i) => i !== editingIndex)
    if (others.some((tx) => tx.name === name)) {
      setError(t('A product type with this name already exists.'))
      return
    }
    // addField already blocks these on the way in, but a field can also be
    // renamed in place afterwards, so this is the real gate before
    // anything reaches Firestore.
    const badField = fields.find((f) => isReservedFieldName(f) || !isValidFieldName(f))
    if (badField) {
      setError(t('"{badField}" isn\'t a usable field name - see the note above.', { badField }))
      return
    }
    const toBuyFormula = form.toBuyFormula.trim()
    const totalPriceFormula = form.totalPriceFormula.trim()
    const toBuyError = validateFormula(toBuyFormula)
    if (toBuyError) {
      setError(t('To buy formula: {toBuyError}', { toBuyError }))
      return
    }
    const totalError = validateFormula(totalPriceFormula)
    if (totalError) {
      setError(t('Total price formula: {totalError}', { totalError }))
      return
    }
    const nextType = { name, fields }
    if (toBuyFormula) nextType.toBuyFormula = toBuyFormula
    if (totalPriceFormula) nextType.totalPriceFormula = totalPriceFormula
    const packRow = cleanFields.find((r) => r.key === form.packSizeKey)
    if (packRow) nextType.packSizeField = packRow.name
    const nextTypes = [...types]
    // Only editing an existing type (not adding a new one) can have
    // products already pointing at it - `typeName` is what they're
    // currently keyed under, so it still matches even when the type's own
    // name is also changing in this same edit (see updateProductTypes).
    const originalTypeName = editingIndex !== null ? types[editingIndex].name : null
    const rename = originalTypeName && originalTypeName !== name ? { from: originalTypeName, to: name } : null
    const fieldRenames = Object.fromEntries(
      cleanFields.filter((r) => r.original && r.original !== r.name).map((r) => [r.original, r.name])
    )
    if (editingIndex === null) nextTypes.push(nextType)
    else nextTypes[editingIndex] = nextType
    updateProductTypes(team.id, nextTypes, { typeName: originalTypeName, rename, fieldRenames })
    setShowForm(false)
  }

  async function handleDelete(index) {
    if (
      !confirm(
        t('Delete the "{name}" product type? Products already using it keep their stored field values, but fall back to the plain to-buy/total-price math right away.', { name: types[index].name })
      )
    )
      return
    await updateTeam(team.id, { productTypes: types.filter((_, i) => i !== index) })
  }

  return (
    <div className="settings-section">
      <h2>{t('Product types')}</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('Optional templates for products with extra fields, e.g. an "Aluminum sheet" type with Thickness and Width.')}
      </p>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('Students can request products of these types from the Request Order tab. Accept or decline them on Orders.')}
      </p>
      {oldPackFixes.length > 0 && (
        <div className="card form-card" style={{ maxWidth: 520, marginBottom: 12, fontSize: 13 }}>
          <p style={{ marginTop: 0 }}>
            {oldPackFixes.length === 1
              ? t('1 purchase was logged in packs before pack sizes were set up, so it added packs to stock instead of units:')
              : t('{n} purchases were logged in packs before pack sizes were set up, so they added packs to stock instead of units:', { n: oldPackFixes.length })}
          </p>
          <ul style={{ margin: '0 0 8px', paddingInlineStart: 18, maxHeight: 160, overflowY: 'auto' }}>
            {oldPackFixes.map(({ purchase, product, packSize }) => (
              <li key={purchase.id}>
                {purchase.quantity === 1
                  ? t('{name}: 1 pack of {size} - adds the missing {missing}', { name: product.name, size: packSize, missing: purchase.quantity * (packSize - 1) })
                  : t('{name}: {n} packs of {size} - adds the missing {missing}', { name: product.name, n: purchase.quantity, size: packSize, missing: purchase.quantity * (packSize - 1) })}{' '}
                <button
                  type="button"
                  className="link-btn"
                  title={t('Stock for this one was already corrected by hand - just stop listing it')}
                  onClick={() => markPackPurchaseFixed(team.id, { purchase, packSize })}
                >
                  {t('Already fixed')}
                </button>
              </li>
            ))}
          </ul>
          <span className="form-actions">
            <button type="button" className="secondary" onClick={handleFixOldPacks} disabled={fixing}>
              {fixing ? t('Fixing…') : t('Fix their stock')}
            </button>
          </span>
        </div>
      )}
      <DataTable cards
        columns={[
          { key: 'name', header: t('Type'), cell: (tx) => tx.name },
          { key: 'fields', header: t('Fields'), spread: true, cellClassName: 'muted', cell: (tx) => tx.fields.join(', ') || '—' },
          {
            key: 'actions',
            header: '',
            cell: (tx, { index }) => (
              <div className="row-actions">
                <IconButton icon={PencilIcon} label={t('Edit')} onClick={() => startEdit(index)} />
                <IconButton icon={TrashIcon} label={t('Delete')} onClick={() => handleDelete(index)} danger />
              </div>
            ),
          },
        ]}
        rows={types}
        getRowId={(tx) => tx.name}
        emptyMessage={t('No custom product types yet.')}
        style={{ maxWidth: 420 }}
      />
      <button type="button" className="secondary" onClick={startNew}>
        {t('+ New product type')}
      </button>

      <FormPanel open={showForm} onClose={() => setShowForm(false)} onSubmit={handleSubmit}>
        <h2>{editingIndex === null ? t('New product type') : t('Edit product type')}</h2>
        <div className="form-grid">
          <label className="span-2">
            {t('Name')}
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={t('e.g. Aluminum sheet')}
              required
            />
          </label>
        </div>

        <label style={{ marginTop: 10 }}>{t('Fields')}</label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {form.fields.length === 0 && <span className="muted">{t('None yet')}</span>}
          {form.fields.map((r, i) => (
            <div key={r.key} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <MoveButtons
                onUp={() => moveField(r.key, -1)}
                onDown={() => moveField(r.key, 1)}
                canUp={i > 0}
                canDown={i < form.fields.length - 1}
                index={i}
                count={form.fields.length}
                onMoveTo={(toIndex) => moveFieldTo(r.key, toIndex)}
                label="field"
              />
              <input
                value={r.name}
                onChange={(e) => renameField(r.key, e.target.value)}
                style={{ fontSize: 13, padding: '5px 8px', flex: 1, minWidth: 0 }}
              />
              <IconButton icon={TrashIcon} label={t('Remove {name}', { name: r.name })} onClick={() => removeField(r.key)} danger />
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <input
            value={fieldInput}
            onChange={(e) => setFieldInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addField()
              }
            }}
            placeholder={t('e.g. Thickness')}
            style={{ fontSize: 13, padding: '5px 8px' }}
          />
          <button type="button" className="secondary" onClick={addField} style={{ fontSize: 13, padding: '5px 10px' }}>
            {t('Add')}
          </button>
        </div>

        <label style={{ marginTop: 10 }}>
          {t('Pack size field (optional)')}
          <select value={form.packSizeKey} onChange={(e) => setForm({ ...form, packSizeKey: e.target.value })}>
            <option value="">{t('None - bought one at a time')}</option>
            {form.fields
              .filter((r) => r.name.trim())
              .map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}
                </option>
              ))}
          </select>
        </label>
        <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
        {t('For things bought in packs (e.g. bags of 50): pick the field holding the pack size. Purchases then count in packs, priced per pack.')}
      </p>

        <label style={{ marginTop: 10 }}>
          {t('To buy formula (optional)')}
          <input
            value={form.toBuyFormula}
            onChange={(e) => setForm({ ...form, toBuyFormula: e.target.value })}
            placeholder={t('e.g. max(wanted - stock, 0)')}
            style={{ fontFamily: 'monospace', fontSize: 13 }}
          />
        </label>
        <div className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
          <p style={{ margin: '0 0 6px' }}>
        {t('Replaces the "to buy" column for this type; blank keeps wanted minus in stock. Available:')}
      </p>
          <ul style={{ margin: '0 0 6px', paddingInlineStart: 18 }}>
            <li>
              <code>sku</code>, <code>price</code> {t('- this product\'s own SKU and price, as entered')}
            </li>
            <li>
              <code>stock</code>, <code>wanted</code> {t('- its count in inventory and wanted count')}
            </li>
            <li>
              <code>custom.Width</code> {t('(or')} <code>custom["Field name"]</code> {t('for one with spaces) - one of this type\'s own fields, always text so numbers still need parsing')}
            </li>
            <li>
              <code>int()</code>, <code>floor()</code>, <code>ceil()</code>, <code>round()</code>,{' '}
              <code>double()</code>, <code>abs()</code>, <code>min()</code>, <code>max()</code>
            </li>
          </ul>
          <p style={{ margin: 0 }}>
        {t('Example:')} <code>ceil(wanted / int(custom.PackSize))</code> {t('rounds up to whole packs.')}
      </p>
        </div>

        <label style={{ marginTop: 10 }}>
          {t('Total price formula (optional)')}
          <input
            value={form.totalPriceFormula}
            onChange={(e) => setForm({ ...form, totalPriceFormula: e.target.value })}
            placeholder={t('e.g. convertedPrice * toBuy')}
            style={{ fontFamily: 'monospace', fontSize: 13 }}
          />
        </label>
        <div className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
          <p style={{ margin: '0 0 6px' }}>
        {t('Replaces the "total" column; blank keeps price × to buy. Everything above is available, plus:')}
      </p>
          <ul style={{ margin: '0 0 6px', paddingInlineStart: 18 }}>
            <li>
              <code>toBuy</code> {t('- this product\'s to-buy result, from the formula above (or the default if it\'s blank)')}
            </li>
            <li>
              <code>convertedPrice</code> {t('- price converted to the team\'s preferred currency (what the Price column actually shows)')}
            </li>
          </ul>
          <p style={{ margin: 0 }}>
        {t('Example:')} <code>double(custom.PackPrice) * toBuy</code> {t('prices per pack.')}
      </p>
        </div>

        {error && <p className="form-error">{error}</p>}
        <div className="form-actions" style={{ marginTop: 16 }}>
          <button type="button" className="secondary" onClick={() => setShowForm(false)}>
            {t('Cancel')}
          </button>
          <button type="submit">{editingIndex === null ? t('Create') : t('Save')}</button>
        </div>
      </FormPanel>
    </div>
  )
}
