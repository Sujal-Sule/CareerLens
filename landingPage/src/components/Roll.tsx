/**
 * A label that rolls over on hover: the visible line leaves upward while an
 * identical copy arrives from below. The copy is hidden from assistive tech so
 * the text is still announced once.
 */
export default function Roll({ children }: { children: string }) {
  return (
    <span className="roll">
      <span className="roll-line">{children}</span>
      <span className="roll-line roll-line-ghost" aria-hidden="true">
        {children}
      </span>
    </span>
  );
}
