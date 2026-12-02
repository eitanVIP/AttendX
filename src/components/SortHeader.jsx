import { t } from '../lib/i18n'

// A table heading you can click to sort by that column. Shows ▲ (going up), ▼
// (going down) while it is the sorted column, and a faint ↕ otherwise. `sort` is
// { key, dir } and `onSort(key)` is what a click does (see nextSort in
// lib/studentOrder.js).
export default function SortHeader({ label, sortKey, sort, onSort }) {
  const active = sort.key === sortKey
  const arrow = !active ? '↕' : sort.dir === 'asc' ? '▲' : '▼'
  return (
    <button
      type="button"
      className={active ? 'sort-head sort-head-on' : 'sort-head'}
      onClick={() => onSort(sortKey)}
      title={t('Sort by {column}', { column: label })}
      aria-label={t('Sort by {column}', { column: label })}
    >
      {label}
      <span className="sort-arrow" aria-hidden="true">
        {arrow}
      </span>
    </button>
  )
}
