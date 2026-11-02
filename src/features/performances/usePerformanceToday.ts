import { useEffect, useState } from 'react';
import { usePageContext } from 'vike-react/usePageContext';

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

export function usePerformanceToday() {
  const pageContext = usePageContext();
  const initial = pageContext.data as { performanceCatalogFetchedAt?: number } | undefined;
  const [today, setToday] = useState(() =>
    dayFormatter.format(initial?.performanceCatalogFetchedAt ?? Date.now())
  );
  useEffect(() => {
    setToday(dayFormatter.format(Date.now()));
  }, []);
  return today;
}
