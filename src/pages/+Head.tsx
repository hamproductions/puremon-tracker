import { Metadata } from '~/components/layout/Metadata';
import { usePageContext } from 'vike-react/usePageContext';
import { toAppUrl } from '~/utils/url';

export function Head() {
  const { data } = usePageContext();
  const metadata = (
    data as { performanceMetadata?: { title: string; description: string } } | undefined
  )?.performanceMetadata;
  return (
    <>
      <Metadata title={metadata?.title} description={metadata?.description} />
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      <link rel="manifest" href={toAppUrl('/manifest.webmanifest')} />
      <link rel="icon" href={toAppUrl('/favicon.svg')} type="image/svg+xml" />
      <link rel="apple-touch-icon" href={toAppUrl('/apple-touch-icon.png')} />
      <meta name="apple-mobile-web-app-title" content="ピュアモン" />
      <meta name="theme-color" content="#36c5f0" />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link
        href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700;900&display=swap"
        rel="stylesheet"
      />
    </>
  );
}
