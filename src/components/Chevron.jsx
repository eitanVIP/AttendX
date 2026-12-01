// The little expand arrow: points along the reading direction when closed and
// turns down when open (see .chev in index.css), instead of two text
// characters swapping places.
export default function Chevron({ open }) {
  return (
    <svg className="chev" data-open={open ? 'true' : 'false'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}
