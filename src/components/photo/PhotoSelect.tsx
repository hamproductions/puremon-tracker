import { styled } from 'styled-system/jsx';
import type { PhotoOption } from './photoTypes';

export function PhotoSelect({
  label,
  value,
  options,
  onChange,
  disabled
}: {
  label: string;
  value: string;
  options: PhotoOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <styled.label
      display="flex"
      gap="1"
      flexDirection="column"
      minW="0"
      fontSize="xs"
      fontWeight="medium"
    >
      {label}
      <styled.select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        cursor="pointer"
        borderColor="board.border"
        borderRadius="md"
        borderWidth="1px"
        w="full"
        minH="11"
        px="2"
        color="fg.default"
        fontSize="sm"
        bgColor="bg.default"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </styled.select>
    </styled.label>
  );
}
