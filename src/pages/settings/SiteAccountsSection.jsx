import { useState } from 'react'
import { useSiteAccounts, useStudents } from '../../lib/firestore-hooks'
import { linkSiteAccount } from '../../lib/actions'
import { suggestedStudent } from '../../lib/siteAccounts'
import { t } from '../../lib/i18n'

// Matches accounts on the team's website to students, so their training-ground
// progress counts here. Shows only for a team whose sync brings accounts in.
export default function SiteAccountsSection({ team }) {
  const { data: accounts } = useSiteAccounts(team?.id)
  if (accounts.length === 0) return null
  return <SiteAccounts team={team} accounts={accounts} />
}

function SiteAccounts({ team, accounts }) {
  const { data: students } = useStudents(team, { withPlans: false })
  const [error, setError] = useState('')
  const known = new Set(students.map((s) => s.id))
  const isMatched = (a) => known.has(a.studentId)
  // Those still waiting for a mentor first.
  const sorted = [...accounts].sort((a, b) => isMatched(a) - isMatched(b) || a.name.localeCompare(b.name))
  const waiting = accounts.filter((a) => !isMatched(a)).length

  async function link(account, student) {
    setError('')
    try {
      await linkSiteAccount(team.id, account, student)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="settings-section">
      <h2>{t('Website accounts')}</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('Match each account on the team website to its student. Their training ground progress then shows here within a few minutes.')}
      </p>
      <div className="card site-accounts">
        <p className="muted">{waiting > 0 ? t('Waiting for a match: {n}', { n: waiting }) : t('Every account is matched.')}</p>
        {error && <p className="form-error">{error}</p>}
        {sorted.map((account) => {
          const suggestion = isMatched(account) ? null : suggestedStudent(account, students, accounts)
          return (
            <div key={account.id} className="site-account">
              <span className="site-account-name">
                <strong>{account.name}</strong> <bdi className="muted">@{account.username}</bdi>
              </span>
              <select
                value={isMatched(account) ? account.studentId : ''}
                aria-label={t('Student for @{username}', { username: account.username })}
                onChange={(e) => link(account, students.find((s) => s.id === e.target.value))}
              >
                <option value="">{t('Not matched')}</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName}
                  </option>
                ))}
              </select>
              {suggestion && (
                <button type="button" onClick={() => link(account, suggestion)}>
                  {t('Confirm {name}', { name: suggestion.fullName })}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
