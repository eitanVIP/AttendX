import { splitIcons } from '../lib/guideIcons'
import { t } from '../lib/i18n'
import { CheckIcon, ChecklistIcon, DownloadIcon, PencilIcon, TrashIcon, UndoIcon, UploadIcon } from './IconButton'

const ICONS = {
  checklist: ChecklistIcon,
  check: CheckIcon,
  undo: UndoIcon,
  pencil: PencilIcon,
  download: DownloadIcon,
  upload: UploadIcon,
  trash: TrashIcon,
}

// What each symbol is called (shown on hover, read out by screen readers).
const NAMES = { checklist: 'Tasks done', check: 'Accept', undo: 'Undo', pencil: 'Edit', download: 'Export CSV', upload: 'Import CSV', trash: 'Delete' }

// A line of guide text where {pencil}-style tokens are drawn as the real symbol.
export default function GuideText({ text }) {
  return splitIcons(text).map((part, i) => {
    if (typeof part === 'string') return part
    const Icon = ICONS[part.icon]
    return (
      <span key={i} className={part.icon === 'trash' ? 'guide-icon guide-icon-danger' : 'guide-icon'} dir="ltr" role="img" aria-label={t(NAMES[part.icon])} title={t(NAMES[part.icon])}>
        <Icon />
      </span>
    )
  })
}
