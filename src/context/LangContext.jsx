import { createContext, useContext } from 'react'

// The context object and its hook live here; the provider that fills it is in
// LangProvider.jsx. Keeping them apart lets Fast Refresh keep the
// provider's state while it is edited (a file it reloads may only export components).
export const LangContext = createContext({ lang: 'en', chosen: 'en', setLang: () => {} })

export const useLang = () => useContext(LangContext)
