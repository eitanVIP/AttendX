import { useState } from 'react'
import { t } from '../lib/i18n'

export function RevealButton({ revealed, onClick }) {
  return (
    <button
      type="button"
      className="reveal-btn"
      onClick={onClick}
      aria-label={revealed ? t('Hide') : t('Show')}
      aria-pressed={revealed}
      title={revealed ? t('Hide') : t('Show')}
    >
      {/* Both icons stay mounted and trade places (opacity, scale, blur) so
          the swap reads as one icon changing rather than a flicker. */}
      <span className="swap-icon" data-on={revealed ? 'true' : 'false'}>
        <svg className="swap-a" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <svg className="swap-b" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
          <line x1="1" y1="1" x2="23" y2="23" />
        </svg>
      </span>
    </button>
  )
}

export default function PasswordInput(props) {
  const [revealed, setRevealed] = useState(false)
  return (
    <span className="password-field">
      <input {...props} type={revealed ? 'text' : 'password'} />
      <RevealButton revealed={revealed} onClick={() => setRevealed((r) => !r)} />
    </span>
  )
}
