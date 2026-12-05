import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { apiClient, setUnauthorizedHandler } from '../services/apiClient';
import {
  clearSession,
  readCachedProfile,
  readToken,
  saveSession,
} from '../services/sessionStore';
import {
  getCurrentUser,
  isMobileSellerProfile,
} from '../services/authService';

const MOBILE_ROLE_MESSAGE =
  'PaintERP Mobile is only for approved distributors and dealers. Company admins should use the Web Admin Panel.';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading');
  const [profile, setProfile] = useState(null);
  const [startupError, setStartupError] = useState('');

  const signOut = useCallback(async () => {
    await clearSession();
    delete apiClient.defaults.headers.common.Authorization;
    setProfile(null);
    setStatus('unauthenticated');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(signOut);
    return () => setUnauthorizedHandler(undefined);
  }, [signOut]);

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      try {
        const token = await readToken();
        if (!token) {
          if (active) {
            setStatus('unauthenticated');
          }
          return;
        }

        apiClient.defaults.headers.common.Authorization = `Bearer ${token}`;
        const cachedProfile = await readCachedProfile();
        try {
          const currentProfile = await getCurrentUser();
          const userStatus = String(currentProfile?.user?.status || 'ACTIVE').toUpperCase();
          if (userStatus === 'BLOCKED' || userStatus === 'DEACTIVATED' || userStatus !== 'ACTIVE') {
            await clearSession();
            delete apiClient.defaults.headers.common.Authorization;
            if (active) {
              setStartupError('Your account is blocked or deactivated. Please contact your administrator.');
              setStatus('unauthenticated');
            }
            return;
          }
          if (!isMobileSellerProfile(currentProfile)) {
            await clearSession();
            delete apiClient.defaults.headers.common.Authorization;
            if (active) {
              setStartupError(MOBILE_ROLE_MESSAGE);
              setStatus('unauthenticated');
            }
            return;
          }
          // Refresh cached profile with authoritative backend flags (including mustChangePassword)
          await saveSession(token, currentProfile);
          if (active) {
            setProfile(currentProfile);
            setStatus('authenticated');
          }
        } catch (error) {
          const httpStatus = error?.status ?? error?.response?.status ?? null;
          // Strictly NEVER restore cached session on HTTP 401 or 403 (invalid/expired/blocked/deactivated)
          if (httpStatus === 401 || httpStatus === 403) {
            await clearSession();
            delete apiClient.defaults.headers.common.Authorization;
            if (active) {
              setProfile(null);
              setStartupError(
                error?.message ||
                  'Your session is no longer valid. Please sign in again.',
              );
              setStatus('unauthenticated');
            }
            return;
          }

          const remainingToken = await readToken();
          const cachedUserStatus = String(cachedProfile?.user?.status || 'ACTIVE').toUpperCase();
          if (
            active &&
            error?.isNetworkError === true &&
            remainingToken &&
            cachedProfile &&
            cachedUserStatus === 'ACTIVE' &&
            isMobileSellerProfile(cachedProfile)
          ) {
            setProfile(cachedProfile);
            setStatus('authenticated');
          } else if (active) {
            await clearSession();
            delete apiClient.defaults.headers.common.Authorization;
            setProfile(null);
            setStartupError(error.message || 'Unable to verify your session. Please sign in again.');
            setStatus('unauthenticated');
          }
        }
      } catch (error) {
        if (active) {
          setStartupError(error.message);
          setStatus('unauthenticated');
        }
      }
    }

    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const acceptSession = useCallback(async session => {
    if (!isMobileSellerProfile({ user: session.user, seller: session.seller })) {
      throw new Error(MOBILE_ROLE_MESSAGE);
    }
    apiClient.defaults.headers.common.Authorization = `Bearer ${session.token}`;
    const nextProfile = { user: session.user, seller: session.seller };
    try {
      await saveSession(session.token, nextProfile);
    } catch (error) {
      await clearSession();
      delete apiClient.defaults.headers.common.Authorization;
      throw new Error(`Could not securely save your session: ${error.message}`);
    }
    setStartupError('');
    setProfile(nextProfile);
    setStatus('authenticated');
  }, []);

  const value = useMemo(
    () => ({
      status,
      profile,
      startupError,
      acceptSession,
      signOut,
      logout: signOut,
    }),
    [status, profile, startupError, acceptSession, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
