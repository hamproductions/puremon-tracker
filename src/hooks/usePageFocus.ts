import { useEffect, useRef } from 'react';

/** Takes keyboard and screen reader along to a new page. A filter is no new page and must not count in its name. */
export function usePageFocus(page: string) {
  const shown = useRef(page);

  useEffect(() => {
    if (shown.current === page) return;
    shown.current = page;
    const main = document.querySelector('main');
    const target = main?.querySelector('h1') ?? main;
    if (!target) return;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }, [page]);
}
