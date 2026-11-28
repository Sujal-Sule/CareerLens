export function BrandMark({ className = '' }: { className?: string }) {
  return <svg className={className} width="35" height="30" viewBox="0 0 40 34" fill="none" aria-hidden="true"><circle cx="16" cy="17" r="12" stroke="currentColor" strokeWidth="2.7" /><circle cx="25" cy="17" r="12" stroke="currentColor" strokeWidth="2.7" /><circle cx="20.5" cy="17" r="3.1" fill="currentColor" /></svg>
}

export function ReactMark({ size = 21 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="-12 -11 24 22" fill="none" aria-hidden="true"><circle r="1.8" fill="currentColor" />{[0, 60, 120].map((angle) => <ellipse key={angle} rx="10.5" ry="4.2" stroke="currentColor" strokeWidth="1.2" transform={`rotate(${angle})`} />)}</svg>
}

export function GithubMark({ size = 24, strokeWidth = 1.75, className = '' }: { size?: number; strokeWidth?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </svg>
  )
}
