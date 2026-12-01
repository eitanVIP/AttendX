import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Logo from '../components/Logo'
import PasswordInput from '../components/PasswordInput'
import { t } from '../lib/i18n'

function friendlyError(err) {
  switch (err.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return t('Email or password is incorrect.')
    case 'auth/email-already-in-use':
      return t('An account already exists for that email - sign in instead.')
    case 'auth/weak-password':
      return t('Password must be at least 6 characters.')
    default:
      return err.message
  }
}

export default function Login() {
  const { user } = useAuth()
  const [mode, setMode] = useState('signin')

  useEffect(() => {
    document.title = 'AttendX | Sign in'
  }, [])

  if (user) return <Navigate to="/teams" replace />

  return (
    <div className="login-page">
      <div className="login-card">
        <Logo className="auth-logo" />
        <div className="login-tabs">
          <button className={mode === 'signin' ? 'chip active' : 'chip'} onClick={() => setMode('signin')}>
            {t('Sign in')}
          </button>
          <button className={mode === 'signup' ? 'chip active' : 'chip'} onClick={() => setMode('signup')}>
            {t('Create account')}
          </button>
        </div>
        {mode === 'signin' ? <SignInForm /> : <SignUpForm />}
        <p className="muted" style={{ textAlign: 'center' }}>
          <Link to="/student-login">{t('Log in as a student')}</Link>
        </p>
      </div>
    </div>
  )
}

function SignInForm() {
  const { login, resetPassword } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setInfo('')
    setSubmitting(true)
    try {
      await login(email, password)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleReset() {
    setError('')
    setInfo('')
    if (!email) {
      setError(t('Enter your email above first, then click "Forgot password?".'))
      return
    }
    try {
      await resetPassword(email)
      setInfo(t('Reset link sent to {email} - check your inbox.', { email }))
    } catch (err) {
      setError(friendlyError(err))
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <p className="login-sub">{t('Sign in with your email and password')}</p>
      <label>
        {t('Email')}
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      </label>
      <label>
        {t('Password')}
        <PasswordInput
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      {info && <p className="muted">{info}</p>}
      <button type="submit" disabled={submitting}>
        {submitting ? t('Signing in…') : t('Sign in')}
      </button>
      <button type="button" className="link-btn" onClick={handleReset} style={{ alignSelf: 'center' }}>
        {t('Forgot password?')}
      </button>
    </form>
  )
}

function SignUpForm() {
  const { signup } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await signup(email, password)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <p className="login-sub">{t('Create your account - you\'ll join or create a team next')}</p>
      <label>
        {t('Email')}
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      </label>
      <label>
        {t('Password')}
        <PasswordInput
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          minLength={6}
          required
        />
      </label>
      {error && <p className="form-error">{error}</p>}
      <button type="submit" disabled={submitting}>
        {submitting ? t('Creating account…') : t('Create account')}
      </button>
    </form>
  )
}
