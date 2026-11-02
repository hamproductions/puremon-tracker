import { FaLock, FaXTwitter } from 'react-icons/fa6';
import { Box, Center, Stack } from 'styled-system/jsx';
import { Button } from '~/components/ui/button';
import { Card } from '~/components/ui/card';
import { Heading } from '~/components/ui/heading';
import { Text } from '~/components/ui/text';
import { useAuth } from '~/hooks/useAuth';

export function AdminGate() {
  const { isConfigured, profile, signInWithTwitter } = useAuth();

  let message = 'このページは管理者専用です。';
  if (isConfigured && profile && !profile.isAdmin) message = '管理者権限がありません';
  else if (isConfigured && !profile) message = 'ログインしてください';
  else if (!isConfigured) message = '現在、管理ページを利用できません';

  return (
    <Center py="10">
      <Card.Root w="full" maxW="md">
        <Card.Header>
          <Stack gap="2" alignItems="center" textAlign="center">
            <Box color="accent.default" fontSize="2xl">
              <FaLock />
            </Box>
            <Card.Title asChild>
              <Heading as="h2" fontSize="xl">
                {message}
              </Heading>
            </Card.Title>
          </Stack>
        </Card.Header>
        <Card.Body>
          <Stack gap="4">
            {isConfigured && profile && !profile.isAdmin ? (
              <Text color="fg.muted" fontSize="sm" textAlign="center">
                管理者アカウントに切り替えてください。
              </Text>
            ) : null}

            {isConfigured && !profile ? (
              <Button onClick={() => void signInWithTwitter()} variant="solid">
                <FaXTwitter />
                Xでログイン
              </Button>
            ) : null}

            {!isConfigured ? (
              <Text color="fg.muted" fontSize="sm" textAlign="center">
                管理機能の利用については、サイト管理者に確認してください。
              </Text>
            ) : null}
          </Stack>
        </Card.Body>
      </Card.Root>
    </Center>
  );
}
