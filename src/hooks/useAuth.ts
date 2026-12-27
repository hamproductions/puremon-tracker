import { createContext, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, isApiConfigured } from '~/lib/api';
import { loadProfile, rememberProfile } from '~/lib/authProfile';
import { clearE2EProfile, readE2EProfile } from '~/lib/e2eAuth';
import { rememberLoginReturn, takeLoginReturnHash } from '~/lib/loginReturn';
import { clearAnonymousOwnershipState } from '~/lib/localProductState';
import type { Profile } from '~/types';

interface AuthState {
  profile: Profile | null;
  loading: boolean;
  isAdmin: boolean;
  isConfigured: boolean;
  signInWithTwitter: () => Promise<void>;
  signOut: () => Promise<void>;
}

const authChannel = () => new BroadcastChannel('puremon:auth');

export const AuthContext = createContext<AuthState | null>(null);

export function useProvideAuth(): AuthState {
  const queryClient = useQueryClient();
  const initialE2EProfile = readE2EProfile();
  const [profile, setProfile] = useState<Profile | null>(initialE2EProfile);
  const [loading, setLoading] = useState(isApiConfigured && !initialE2EProfile);

  useEffect(() => {
    const hash = takeLoginReturnHash(window.location);
    if (hash) window.location.replace(hash);
  }, []);

  useEffect(() => {
    const e2eProfile = readE2EProfile();
    if (e2eProfile) {
      setProfile(e2eProfile);
      setLoading(false);
      return;
    }
    if (!isApiConfigured) return;
    let active = true;
    const refresh = () =>
      loadProfile()
        .then((next) => {
          if (active) setProfile(next);
        })
        .catch((error) => console.error('profile load failed', error))
        .finally(() => {
          if (active) setLoading(false);
        });
    void refresh();
    const channel = authChannel();
    channel.onmessage = () => void refresh();
    return () => {
      active = false;
      channel.close();
    };
  }, []);

  const signInWithTwitter = async () => {
    if (!isApiConfigured) return;
    const returnTo = rememberLoginReturn(window.location);
    const { url } = await api<{ url: string }>('/auth/sign-in/social', {
      method: 'POST',
      body: { provider: 'twitter', callbackURL: returnTo, errorCallbackURL: returnTo }
    });
    window.location.assign(url);
  };

  const signOut = async () => {
    clearE2EProfile();
    clearAnonymousOwnershipState();
    if (isApiConfigured) await api('/auth/sign-out', { method: 'POST', body: {} });
    rememberProfile(null);
    setProfile(null);
    queryClient.clear();
    const channel = authChannel();
    channel.postMessage('signed-out');
    channel.close();
  };

  const isAdmin = Boolean(profile?.isAdmin);

  return {
    profile,
    loading,
    isAdmin,
    isConfigured: isApiConfigured,
    signInWithTwitter,
    signOut
  };
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
