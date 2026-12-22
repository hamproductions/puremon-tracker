import type { IconType } from 'react-icons';
import { FaHouse, FaImages, FaListOl, FaMusic, FaTicket } from 'react-icons/fa6';
import { Box, styled } from 'styled-system/jsx';
import { Link } from '~/components/ui/link';
import { isActiveRoute, toAppUrl } from '~/utils/url';

const TABS: { path: string; label: string; icon: IconType; exact?: boolean }[] = [
  { path: '/', label: 'ホーム', icon: FaHouse, exact: true },
  { path: '/performances', label: 'ライブ', icon: FaListOl },
  { path: '/songs', label: '楽曲', icon: FaMusic },
  { path: '/attendance', label: '参戦記録', icon: FaTicket },
  { path: '/collections', label: 'コレクション', icon: FaImages }
];

export function BottomNav({ currentPath }: { currentPath: string }) {
  return (
    <Box
      as="nav"
      aria-label="メインメニュー"
      hideFrom="lg"
      zIndex="30"
      position="fixed"
      left="0"
      right="0"
      bottom="0"
      borderColor="board.border"
      borderTopWidth="1px"
      pb="env(safe-area-inset-bottom)"
      bgColor="board.panelSolid"
    >
      <Box display="grid" gridTemplateColumns="repeat(5, minmax(0, 1fr))">
        {TABS.map(({ path, label, icon: Icon, exact }) => {
          const active = isActiveRoute(path, currentPath, exact);
          return (
            <Link
              key={path}
              href={toAppUrl(path)}
              aria-current={active ? 'page' : undefined}
              display="flex"
              gap="1"
              flexDirection="column"
              justifyContent="center"
              alignItems="center"
              h="14"
              color={active ? 'accent.text' : 'fg.muted'}
              textDecoration="none"
              fontWeight={active ? 'bold' : 'medium'}
              _hover={{ textDecoration: 'none' }}
            >
              <Icon size={18} aria-hidden />
              <styled.span fontSize="min(11px, 3.1vw)" lineHeight="1" whiteSpace="nowrap">
                {label}
              </styled.span>
            </Link>
          );
        })}
      </Box>
    </Box>
  );
}
