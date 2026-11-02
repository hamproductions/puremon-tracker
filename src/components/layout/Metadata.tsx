import { Fragment } from 'react';
import { Helmet } from 'react-helmet-async';
import { usePageContext } from 'vike-react/usePageContext';

const SITE_NAME = 'ピュアリーモンスター ブロマイド管理';
const DEFAULT_DESC =
  'ピュアリーモンスターのブロマイド・コレクション管理＆交換ツール。ログインして所持/未所持を同期し、不足確認と画像投稿ができます。';

interface MetadataProps {
  title?: string;
  description?: string;
  helmet?: boolean;
  imagePath?: string;
  imageAlt?: string;
}

export function Metadata({ title, description, helmet, imagePath, imageAlt }: MetadataProps) {
  const { urlPathname, data } = usePageContext();
  const preview = (
    data as { performanceMetadata?: { imagePath?: string; imageAlt?: string } } | undefined
  )?.performanceMetadata;
  const origin = 'https://purelymonster-bromide.netlify.app';
  const url = new URL(urlPathname, origin).href;
  const image = new URL(imagePath ?? preview?.imagePath ?? '/social-preview.png', origin).href;
  const alt =
    imageAlt ?? preview?.imageAlt ?? 'ピュアリーモンスター 公演・セットリスト・楽曲データベース';
  const fullTitle = title ? `${title}｜${SITE_NAME}` : SITE_NAME;
  const desc = description ?? DEFAULT_DESC;
  const Wrapper = helmet ? Helmet : Fragment;
  return (
    <Wrapper>
      <title>{fullTitle}</title>
      <link data-rh="true" rel="canonical" href={url} />
      <meta data-rh="true" name="description" content={desc} />
      <meta data-rh="true" property="og:type" content="website" />
      <meta data-rh="true" property="og:site_name" content={SITE_NAME} />
      <meta data-rh="true" property="og:title" content={fullTitle} />
      <meta data-rh="true" property="og:description" content={desc} />
      <meta data-rh="true" property="og:locale" content="ja_JP" />
      <meta data-rh="true" property="og:url" content={url} />
      <meta data-rh="true" property="og:image" content={image} />
      <meta data-rh="true" property="og:image:type" content="image/png" />
      <meta data-rh="true" property="og:image:width" content="1200" />
      <meta data-rh="true" property="og:image:height" content="630" />
      <meta data-rh="true" property="og:image:alt" content={alt} />
      <meta data-rh="true" name="twitter:card" content="summary_large_image" />
      <meta data-rh="true" name="twitter:title" content={fullTitle} />
      <meta data-rh="true" name="twitter:description" content={desc} />
      <meta data-rh="true" name="twitter:image" content={image} />
      <meta data-rh="true" name="twitter:image:alt" content={alt} />
    </Wrapper>
  );
}
