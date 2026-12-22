import { useEffect } from 'react';

export function useUnsavedGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    let navigationConfirmed = false;
    function guardUnload(event: BeforeUnloadEvent) {
      if (navigationConfirmed) return;
      event.preventDefault();
      event.returnValue = '';
    }
    const restoreUrl = window.location.href;
    const restoreState = structuredClone(window.history.state);
    function confirmDiscard() {
      navigationConfirmed = window.confirm(
        '保存されていない変更があります。移動して破棄しますか？'
      );
      return navigationConfirmed;
    }
    function guardLinkNavigation(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLAnchorElement>('a[href]');
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download'))
        return;
      const nextUrl = new URL(link.href, window.location.href);
      if (nextUrl.origin !== window.location.origin) return;
      const currentUrl = new URL(window.location.href);
      if (nextUrl.pathname === currentUrl.pathname && nextUrl.search === currentUrl.search) {
        return;
      }
      if (!confirmDiscard()) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }
    function guardHistoryNavigation(event: PopStateEvent) {
      if (confirmDiscard()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      window.history.pushState(restoreState, '', restoreUrl);
    }
    window.addEventListener('beforeunload', guardUnload);
    document.addEventListener('click', guardLinkNavigation, true);
    window.addEventListener('popstate', guardHistoryNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', guardUnload);
      document.removeEventListener('click', guardLinkNavigation, true);
      window.removeEventListener('popstate', guardHistoryNavigation, true);
    };
  }, [dirty]);
}
