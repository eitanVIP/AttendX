import { useMemo, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import FormPanel from '../components/FormPanel'
import DataTable from '../components/DataTable'
import NeedsTable from '../components/NeedsTable'
import { useProducts, useStudents, useSystems } from '../lib/firestore-hooks'
import {
  DEFAULT_SYSTEM,
  availableForProduct,
  consumableInventoryDeltas,
  overallocatedNeeds,
  usedQuantitiesByProduct,
} from '../lib/calc'
import { addSystem, deleteSystem, updateProduct, updateSystem } from '../lib/actions'
import { downloadCSV } from '../lib/csv'
import { t } from '../lib/i18n'
import IconButton, { PencilIcon, TrashIcon } from '../components/IconButton'

export default function Systems() {
  const { team } = useAuth()
  const { data: students } = useStudents(team, { withPlans: false })
  const { data: products } = useProducts(team?.id)
  const { data: systems, loading } = useSystems(team?.id)
  const [showForm, setShowForm] = useState(false)
  const [editingSystem, setEditingSystem] = useState(null)
  const [form, setForm] = useState(DEFAULT_SYSTEM)

  const categories = team?.categories || []
  const editingId = editingSystem?.id ?? null
  const studentName = (id) => students.find((s) => s.id === id)?.fullName || t('Unknown student')

  const sortedSystems = useMemo(
    () =>
      [...systems].sort(
        (a, b) => studentName(a.studentId).localeCompare(studentName(b.studentId)) || a.name.localeCompare(b.name)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [systems, students]
  )

  // Excludes the system currently open for editing so its own existing
  // claim doesn't count against itself - see usedQuantitiesByProduct.
  const usedQuantities = useMemo(() => usedQuantitiesByProduct(systems, editingId), [systems, editingId])

  function startNew() {
    setEditingSystem(null)
    setForm(DEFAULT_SYSTEM)
    setShowForm(true)
  }

  function startEdit(system) {
    setEditingSystem(system)
    setForm({ studentId: system.studentId, name: system.name, needs: system.needs || [] })
    setShowForm(true)
  }

  // Unlike the student side (MySystems), an admin already has full write
  // access to products - so "request an order" here just bumps the real
  // wantedCount directly, the same field Orders' to-buy math reads, rather
  // than going through orderRequests for someone else to review.
  async function handleRequestOrder(product, shortfall) {
    await updateProduct(team.id, product.id, { wantedCount: (product.wantedCount || 0) + shortfall })
  }

  // Checked here, at the Add/Save button, rather than per-field on blur -
  // see the comment in NeedsTable.jsx for why that was skippable by
  // pressing Enter. Confirming a product's shortfall bumps its wanted count
  // for the difference; declining just skips that request - the need itself
  // stays exactly what was entered (a system can still claim more than
  // what's available, same as before this prompt existed at all), so
  // declining doesn't silently shrink what the system actually needs.
  async function handleSubmit(e) {
    e.preventDefault()
    for (const { product, max, shortfall } of overallocatedNeeds(form.needs, products, usedQuantities)) {
      const ok = confirm(
        t('Only {max} {name} available - this needs {shortfall} more than that. Automatically request an order for the difference?', { max, name: product.name, shortfall })
      )
      if (ok) await handleRequestOrder(product, shortfall)
    }
    const payload = { name: form.name.trim(), studentId: form.studentId, needs: form.needs }
    const inventoryDeltas = consumableInventoryDeltas(editingSystem?.needs, form.needs, products)
    if (editingId) {
      updateSystem(team.id, editingId, payload, inventoryDeltas)
    } else {
      addSystem(team.id, payload, inventoryDeltas)
    }
    setShowForm(false)
  }

  async function handleDelete(system) {
    if (!confirm(t('Delete this system?'))) return
    const inventoryDeltas = consumableInventoryDeltas(system.needs, [], products)
    await deleteSystem(team.id, system, inventoryDeltas)
  }

  // Product, category, quantity, and what was available at export time
  // (excluding this system's own claim, same as editing it does) - the same
  // columns NeedsTable itself shows.
  function handleExportSystem(system) {
    const used = usedQuantitiesByProduct(systems, system.id)
    const headers = ['Product', 'Category', 'Quantity', 'Available']
    const rows = (system.needs || []).map((n) => {
      const product = products.find((p) => p.id === n.productId)
      const available = product ? availableForProduct(product, used) : ''
      return [product?.name || 'Unknown product', product?.category || '', n.quantity, available]
    })
    downloadCSV(`${system.name || 'system'}.csv`, headers, rows)
  }

  if (loading) return <div className="page-loading">{t('Loading systems…')}</div>

  return (
    <div className="page">
      <div className="page-header">
        <h1>{t('Systems')}</h1>
        <button onClick={startNew}>{t('+ Add system')}</button>
      </div>

      <FormPanel open={showForm} onClose={() => setShowForm(false)} onSubmit={handleSubmit}>
        <h2>{editingId ? t('Edit system') : t('New system')}</h2>
        <div className="form-grid">
          <label>
            {t('Name')}
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </label>
          <label>
            {t('Student')}
            <select
              value={form.studentId}
              onChange={(e) => setForm({ ...form, studentId: e.target.value })}
              required
            >
              <option value="" disabled>
                {t('Choose…')}
              </option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
          </label>
        </div>
        <NeedsTable
          products={products}
          categories={categories}
          needs={form.needs}
          usedQuantities={usedQuantities}
          onChange={(needs) => setForm({ ...form, needs })}
        />
        <div className="form-actions">
          <button type="button" className="secondary" onClick={() => setShowForm(false)}>
            {t('Cancel')}
          </button>
          <button type="submit">{editingId ? t('Save') : t('Add')}</button>
        </div>
      </FormPanel>

      <DataTable cards
        columns={[
          { key: 'name', header: t('System'), sticky: 'left', nowrap: true, cell: (system) => system.name },
          { key: 'student', header: t('Student'), spread: true, align: 'center', cell: (system) => studentName(system.studentId) },
          {
            key: 'needs',
            header: t('Needs'),
            spread: true,
            align: 'center',
            cellClassName: 'muted',
            cell: (system) =>
              (system.needs || [])
                .map((n) => `${products.find((p) => p.id === n.productId)?.name || 'Unknown'} ×${n.quantity}`)
                .join(', ') || '—',
          },
          {
            key: 'actions',
            header: '',
            sticky: 'right',
            nowrap: true,
            cell: (system) => (
              <div className="row-actions">
                <IconButton icon={PencilIcon} label={t('Edit')} onClick={() => startEdit(system)} />
                <button className="link-btn" onClick={() => handleExportSystem(system)}>
                  {t('Export CSV')}
                </button>
                <IconButton icon={TrashIcon} label={t('Delete')} onClick={() => handleDelete(system)} danger />
              </div>
            ),
          },
        ]}
        rows={sortedSystems}
        emptyMessage={t('No systems yet.')}
      />
    </div>
  )
}
