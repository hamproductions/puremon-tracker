import { useEffect } from 'react';

export function usePerformanceAnchor(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    let frame = 0;
    let nextFrame = 0;
    function scrollToAnchor() {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(nextFrame);
      frame = requestAnimationFrame(() => {
        nextFrame = requestAnimationFrame(() => {
          const target = document.getElementById(window.location.hash.slice(1));
          if (target instanceof HTMLDetailsElement) target.open = true;
          target?.scrollIntoView({ block: 'start' });
        });
      });
    }
    scrollToAnchor();
    window.addEventListener('hashchange', scrollToAnchor);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(nextFrame);
      window.removeEventListener('hashchange', scrollToAnchor);
    };
  }, [ready]);
}
