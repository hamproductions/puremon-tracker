import { Box } from 'styled-system/jsx';

export function CollectionPill({
  label,
  active,
  onClick
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <Box
      as="button"
      onClick={onClick}
      borderColor={active ? 'accent.default' : 'board.border'}
      borderRadius="full"
      borderWidth="1px"
      py="1.5"
      px="3.5"
      color={active ? 'accent.fg' : 'fg.muted'}
      fontSize="xs"
      fontWeight={active ? 'bold' : 'medium'}
      bgColor={active ? 'accent.default' : 'board.panel'}
      transition="all 0.12s"
      whiteSpace="nowrap"
      _hover={{ borderColor: 'accent.default' }}
    >
      {label}
    </Box>
  );
}
