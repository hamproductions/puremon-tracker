import { FaChevronDown } from 'react-icons/fa6';

export function ToggleChevron({ open = false }: { open?: boolean }) {
  return (
    <FaChevronDown
      style={{ width: 10, height: 10, transform: open ? 'rotate(180deg)' : undefined }}
      aria-hidden="true"
    />
  );
}
