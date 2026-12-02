import { Component } from 'react'
import { reportError } from '../lib/errorReport'
import { t } from '../lib/i18n'

// Catches a screen that crashes while drawing, so people see a message and a
// way back instead of a blank page, and the crash is reported to the team (see
// lib/errorReport.js).
export default class ErrorBoundary extends Component {
  state = { failed: false, key: this.props.resetKey }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  // Moving to another page starts over.
  static getDerivedStateFromProps(props, state) {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey }
  }

  componentDidCatch(error) {
    reportError(error, 'screen')
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="page-loading" role="alert">
        <p>{t('Something went wrong on this page.')}</p>
        <button type="button" onClick={() => window.location.reload()}>
          {t('Reload')}
        </button>
      </div>
    )
  }
}
