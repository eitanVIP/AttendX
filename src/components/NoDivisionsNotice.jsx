import { Link } from 'react-router-dom'
import { t } from '../lib/i18n'

export default function NoDivisionsNotice({ team }) {
  if (team?.divisions?.length) return null
  return (
    <p className="notice">
      {t('This team has no divisions yet.')} <Link to="/settings">{t('Set them up in Settings')}</Link> {t('before adding students, trainings or sessions.')}
    </p>
  )
}
