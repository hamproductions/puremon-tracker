import { useEffect, useState } from 'react';
import { usePageContext } from 'vike-react/usePageContext';

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

const DAY = 86_400_000;
const JAPAN_OFFSET = 9 * 3_600_000;

export const untilMidnightInJapan = (now: number) => DAY - ((now + JAPAN_OFFSET) % DAY);

/** The day in Japan. It moves on while the page stays open. */
export function usePerformanceToday() {
  const pageContext = usePageContext();
  const initial = pageContext.data as { performanceCatalogFetchedAt?: number } | undefined;
  const [today, setToday] = useState(() =>
    dayFormatter.format(initial?.performanceCatalogFetchedAt ?? Date.now())
  );
  useEffect(() => {
    let midnight: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(midnight);
      midnight = setTimeout(update, untilMidnightInJapan(Date.now()));
      setToday(dayFormatter.format(Date.now()));
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(midnight);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return today;
}
