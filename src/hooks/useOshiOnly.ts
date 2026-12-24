import { useAuth } from '~/hooks/useAuth';
import { useLocalStorage } from '~/hooks/useLocalStorage';
import { useUserPreference } from '~/hooks/useUserPreference';
import { isApiConfigured } from '~/lib/api';
import { hasE2EProfile } from '~/lib/e2eAuth';

export function useOshiOnly(): [boolean, (next: boolean) => void] {
  const { profile } = useAuth();
  const [accountValue, setAccountValue] = useUserPreference('collections-oshi-only', false);
  const [deviceValue, setDeviceValue] = useLocalStorage<boolean>(
    'puremon:collections-oshi-only',
    false
  );
  return isApiConfigured && !hasE2EProfile() && Boolean(profile)
    ? [accountValue, setAccountValue]
    : [deviceValue ?? false, setDeviceValue];
}
