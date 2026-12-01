import { Fragment } from 'react'
import { t } from '../lib/i18n'

// A translated sentence with elements in the middle of it (a link, bold text,
// a code name). The sentence is one translatable string with {names} where the
// elements go, so Hebrew can put them wherever its word order needs:
//   <Tx text="Press {save} to keep it." parts={{ save: <strong>Save</strong> }} />
export default function Tx({ text, parts = {} }) {
  return t(text)
    .split(/(\{\w+\})/)
    .map((piece, i) => {
      const name = piece.match(/^\{(\w+)\}$/)?.[1]
      return <Fragment key={i}>{name && name in parts ? parts[name] : piece}</Fragment>
    })
}
