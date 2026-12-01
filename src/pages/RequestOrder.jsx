import { useEffect, useState } from 'react'
import { addDoc, collection } from 'firebase/firestore'
import { communityDb } from '../firebase'
import { DEFAULT_PRODUCT } from '../lib/calc'
import { logStudentChange } from '../lib/communityLog'
import { useStudentAuth } from '../context/StudentAuthContext'
import ProductForm from '../components/ProductForm'
import { t } from '../lib/i18n'
import { useFlash } from '../lib/useFlash'
import CheckMark from '../components/CheckMark'

// A StudentLayout tab - sign-in (including which student this is) already
// happened at /student-login (see StudentAuthContext), so `verified`/
// `student` already have everything this needs (students, categories,
// product types, currencies). Submitting doesn't create a product directly
// - it drops a request in teams/{teamId}/orderRequests for an admin to
// accept or decline from the Orders page.
export default function RequestOrder() {
  const { verified, student } = useStudentAuth()
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(DEFAULT_PRODUCT)
  const [error, setError] = useState('')
  const [justSubmitted, setJustSubmitted] = useState(false)
  const [requested, flashRequested] = useFlash()

  useEffect(() => {
    document.title = `AttendX | ${t('Request Order')}`
  }, [])

  function startNew() {
    setForm(DEFAULT_PRODUCT)
    setJustSubmitted(false)
    setError('')
    setShowForm(true)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    try {
      const payload = {
        ...form,
        price: Number(form.price) || 0,
        countInInventory: 0,
        wantedCount: Number(form.wantedCount) || 0,
        requestedBy: student?.fullName || '',
        requestedAt: new Date().toISOString().slice(0, 10),
      }
      await addDoc(collection(communityDb, 'teams', verified.teamId, 'orderRequests'), payload)
      await logStudentChange(
        verified.teamId,
        'orderRequest',
        'create',
        `Requested order for "${payload.name}" ×${payload.wantedCount}`,
        student?.fullName
      )
      setShowForm(false)
      setJustSubmitted(true)
      flashRequested()
    } catch {
      setError(t('Something went wrong submitting that - please try again.'))
    }
  }

  return (
    <div className="page">
      <h1>{t('Request a product')}</h1>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 420 }}>
        {justSubmitted && <p className="muted">{t('Requested! An admin will review it. You can request another below.')}</p>}
        {error && <p className="form-error">{error}</p>}
        <button type="button" className={requested ? 'btn-confirmed' : undefined} onClick={startNew}>
          {requested ? (
            <>
              <CheckMark />
              {t('Requested')}
            </>
          ) : (
            t('+ Request product')
          )}
        </button>
      </div>

      <ProductForm
        open={showForm}
        onClose={() => setShowForm(false)}
        onSubmit={handleSubmit}
        form={form}
        setForm={setForm}
        editing={false}
        countField="wantedCount"
        countLabel={t('Wanted count')}
        categories={verified.categories}
        subcategories={verified.subcategories}
        suppliers={verified.suppliers}
        currencyCodes={verified.currencyCodes}
        productTypes={verified.productTypes}
      />
    </div>
  )
}
