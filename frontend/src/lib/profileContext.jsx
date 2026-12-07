import { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../api/supabaseClient';
import { getUserSession } from './userSession';

const PROFILE_STORAGE_KEY = 'grammitra_user_profile';
const PROFILE_CACHE_TIMEOUT = 5 * 60 * 1000; // 5 minutes

export const ProfileContext = createContext(null);

function readCache() {
  try {
    const cached = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!cached) return null;
    const parsed = JSON.parse(cached);
    if (Date.now() - parsed.timestamp >= PROFILE_CACHE_TIMEOUT) return null;
    return parsed;
  } catch (e) {
    console.warn('Failed to load profile from cache:', e);
    return null;
  }
}

function clearCache() {
  try {
    localStorage.removeItem(PROFILE_STORAGE_KEY);
  } catch (e) {
    console.warn('Failed to clear profile cache:', e);
  }
}

export function ProfileProvider({ children }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Fetch profile from the API.
  // Pass an access token when you already have one (e.g. from the auth
  // listener). Otherwise the current session is looked up.
  const fetchProfile = async (accessToken, userId) => {
    try {
      setLoading(true);
      setError(null);

      let token = accessToken;
      let uid = userId;

      if (!token) {
        const session = await getUserSession();
        if (!session) return null; // not logged in
        token = session.access_token;
        uid = session.user?.id;
      }

      const response = await fetch('/api/v1/profile', {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error('Unauthorized');
        }
        throw new Error(`Failed to fetch profile: ${response.status}`);
      }

      const profileData = await response.json();

      // Cache the profile together with the user it belongs to
      try {
        localStorage.setItem(
          PROFILE_STORAGE_KEY,
          JSON.stringify({ data: profileData, userId: uid || null, timestamp: Date.now() })
        );
      } catch (e) {
        console.warn('Failed to cache profile:', e);
      }

      setProfile(profileData);
      return profileData;
    } catch (err) {
      console.error('Failed to fetch profile:', err);
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Refresh profile in the background (never throws)
  const refreshProfile = async () => {
    try {
      await fetchProfile();
    } catch (err) {
      console.warn('Background profile refresh failed:', err);
    }
  };

  useEffect(() => {
    // Show cached profile immediately while the real one loads
    const cached = readCache();
    if (cached) setProfile(cached.data);
    setLoading(false);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session) {
        // Logged out or no session
        setProfile(null);
        setError(null);
        clearCache();
        setLoading(false);
        return;
      }

      // Drop a cached profile that belongs to a different user
      const currentCache = readCache();
      if (currentCache && currentCache.userId && currentCache.userId !== session.user?.id) {
        setProfile(null);
        clearCache();
      }

      // Only fetch on login / app start. Token refreshes and tab refocus
      // do not need a new profile request.
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
        const token = session.access_token;
        const uid = session.user?.id;
        // Defer so we never call Supabase from inside its own callback,
        // and catch so a profile failure can never break the login.
        setTimeout(() => {
          fetchProfile(token, uid).catch(() => {});
        }, 0);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = {
    profile,
    loading,
    error,
    refetch: fetchProfile,
    refresh: refreshProfile,
  };

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export const useProfile = () => {
  const context = useContext(ProfileContext);
  if (!context) {
    throw new Error('useProfile must be used within a ProfileProvider');
  }
  return context;
};