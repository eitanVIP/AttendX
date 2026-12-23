import { useState } from 'react'
import Logo from '../components/Logo'
import { langDir, setLang, t } from '../lib/i18n'

// Shown instead of the whole app when the build has VITE_MOVED_TO set: the site
// now lives at another address, and nothing should be entered here any more.
// It stands outside LangProvider, so it picks its own language: Hebrew first,
// with a button for English. main.jsx loads the Hebrew dictionary for it.
export default function Moved({ url }) {
  const [lang, choose] = useState(() => setLang('he'))
  const site = url.replace(/\/+$/, '')
  const other = lang === 'he' ? 'en' : 'he'
  return (
    <div className="login-page" dir={langDir(lang)} lang={lang}>
      <main className="login-card">
        <Logo className="auth-logo" />
        <h1>{t('AttendX has moved')}</h1>
        <p>{t('The team now uses a new address. All the information is already there.')}</p>
        <a className="moved-link" href={`${site}/student-login`}>{t("I'm a student")}</a>
        <a className="moved-link" href={`${site}/login`}>{t("I'm an admin")}</a>
        <p className="muted">{t('Students sign in with the same team number and code. Admins create a new account there and join with the same admin code.')}</p>
        <p className="muted">{t('If AttendX is on your home screen, remove it and add it again from the new address.')}</p>
        <button type="button" className="chip" lang={other} onClick={() => choose(setLang(other))}>
          {other === 'he' ? 'עברית' : 'English'}
        </button>
      </main>
    </div>
  )
}
