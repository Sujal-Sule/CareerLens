export function BrandMark({ className = '' }: { className?: string }) {
  return <svg className={className} width="35" height="30" viewBox="0 0 40 34" fill="none" aria-hidden="true"><circle cx="16" cy="17" r="12" stroke="currentColor" strokeWidth="2.7" /><circle cx="25" cy="17" r="12" stroke="currentColor" strokeWidth="2.7" /><circle cx="20.5" cy="17" r="3.1" fill="currentColor" /></svg>
}

export function ReactMark({ size = 21 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="-12 -11 24 22" fill="none" aria-hidden="true"><circle r="1.8" fill="currentColor" />{[0, 60, 120].map((angle) => <ellipse key={angle} rx="10.5" ry="4.2" stroke="currentColor" strokeWidth="1.2" transform={`rotate(${angle})`} />)}</svg>
}
