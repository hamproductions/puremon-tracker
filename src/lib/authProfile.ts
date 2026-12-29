import { api, ApiError } from '~/lib/api';
import type { Profile } from '~/types';

const ADMIN_HANDLES = (import.meta.env.PUBLIC_ENV__ADMIN_HANDLES ?? '')
  .split(',')
  .map((h) => h.trim().toLowerCase().replace(/^@/, ''))
  .filter(Boolean);

export function isAdminHandle(handle?: string): boolean {
  return handle ? ADMIN_HANDLES.includes(handle.toLowerCase()) : false;
}

const PROFILE_KEY = 'puremon:profile';

export async function fetchProfile(): Promise<Profile | null> {
  const { profile } = await api<{ profile: Profile | null }>('/me');
  return profile && { ...profile, isAdmin: profile.isAdmin || isAdminHandle(profile.handle) };
}

export function rememberProfile(profile: Profile | null) {
  try {
    if (profile) window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    else window.localStorage.removeItem(PROFILE_KEY);
  } catch (error) {
    console.warn('profile not remembered', error);
  }
}

export async function loadProfile(): Promise<Profile | null> {
  try {
    const profile = await fetchProfile();
    rememberProfile(profile);
    return profile;
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) throw error;
    console.error('profile load failed', error);
    return JSON.parse(window.localStorage.getItem(PROFILE_KEY) ?? 'null') as Profile | null;
  }
}
