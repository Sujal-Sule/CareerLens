import { flushSync } from 'react-dom';

export function transitionNavigate(navigate, to, direction = 'forward', options = {}) {
  const { replace = false, focusSelector = 'h1, [data-transition-focus]' } = options;
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const focusTarget = () => {
    requestAnimationFrame(() => {
      const target = document.querySelector(focusSelector);
      if (target && typeof target.focus === 'function') {
        if (!target.hasAttribute('tabindex')) {
          target.setAttribute('tabindex', '-1');
        }
        target.focus({ preventScroll: true });
      }
    });
  };

  if (typeof document === 'undefined' || !document.startViewTransition || reduced) {
    navigate(to, { replace });
    focusTarget();
    return null;
  }

  const rootEl = document.documentElement;
  rootEl.dataset.vtDir = direction;

  let transition;
  try {
    transition = document.startViewTransition({
      update: () => {
        flushSync(() => {
          navigate(to, { replace });
        });
      },
      types: [direction]
    });
  } catch {
    transition = document.startViewTransition(() => {
      flushSync(() => {
        navigate(to, { replace });
      });
    });
  }

  transition?.finished?.finally(() => {
    delete rootEl.dataset.vtDir;
    focusTarget();
  });

  return transition;
}
