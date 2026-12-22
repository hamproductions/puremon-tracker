import { useCallback, useRef, useState, type ReactNode } from 'react';
import { HStack, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Dialog } from '~/components/ui/dialog';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';

export interface ConfirmOptions {
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
}

export function ConfirmDialog({
  open,
  options,
  onOpenChange,
  onConfirm
}: {
  open: boolean;
  options: ConfirmOptions | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(event) => onOpenChange(event.open)}
      role="alertdialog"
      lazyMount
      unmountOnExit
    >
      <Dialog.Backdrop />
      <Dialog.Positioner>
        <Dialog.Content w="full" maxW="sm" mx="4" p="5">
          <Stack gap="4">
            <Stack gap="1.5">
              <Dialog.Title asChild>
                <Heading as="h2" fontSize="lg">
                  {options?.title}
                </Heading>
              </Dialog.Title>
              {options?.description ? (
                <Dialog.Description asChild>
                  <Text as="div" color="fg.muted" fontSize="sm">
                    {options.description}
                  </Text>
                </Dialog.Description>
              ) : null}
            </Stack>
            <HStack gap="2" justifyContent="flex-end">
              <Dialog.CloseTrigger asChild>
                <Button type="button" variant="outline">
                  キャンセル
                </Button>
              </Dialog.CloseTrigger>
              <Button
                type="button"
                onClick={onConfirm}
                colorPalette={options?.destructive ? 'red' : undefined}
              >
                {options?.confirmLabel}
              </Button>
            </HStack>
          </Stack>
        </Dialog.Content>
      </Dialog.Positioner>
    </Dialog.Root>
  );
}

export function useConfirm() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [open, setOpen] = useState(false);
  const resolver = useRef<((confirmed: boolean) => void) | null>(null);

  const settle = useCallback((confirmed: boolean) => {
    setOpen(false);
    resolver.current?.(confirmed);
    resolver.current = null;
  }, []);

  const confirm = useCallback((next: ConfirmOptions) => {
    resolver.current?.(false);
    setOptions(next);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const confirmDialog = (
    <ConfirmDialog
      open={open}
      options={options}
      onOpenChange={(next) => {
        if (!next) settle(false);
      }}
      onConfirm={() => settle(true)}
    />
  );

  return { confirm, confirmDialog };
}
