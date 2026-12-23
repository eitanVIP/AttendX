// Painted as a CSS mask rather than drawn as an <img> - that's what lets the
// symbol follow the team's accent colour and the word follow light/dark mode
// (see .brand-logo in index.css).
export default function Logo({ className = 'brand-logo' }) {
  return <span className={className} role="img" aria-label="AttendX" />
}
