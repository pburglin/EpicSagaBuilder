import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from '../types';
import { api } from '../lib/api';

interface AuthContextValue {
  user: User | null;
  demoAccounts: User[];
  loading: boolean;
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  signInDemo: (handle: string) => Promise<User>;
  signInGuest: (displayName: string) => Promise<User>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updatePreferences: (patch: Partial<Pick<User, 'displayName' | 'bio' | 'showImages' | 'enableAudioNarration'>>) => Promise<User>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const refreshUser = useCallback(async () => {
    try {
      const [meRes, demoRes] = await Promise.all([api.getMe(), api.getDemoAccounts()]);
      setUser(meRes.user);
      setDemoAccounts(demoRes.accounts);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const signInDemo = useCallback(async (handle: string) => {
    const u = await api.signInDemo(handle);
    setUser(u);
    setAuthModalOpen(false);
    return u;
  }, []);

  const signInGuest = useCallback(async (displayName: string) => {
    const u = await api.signInGuest(displayName);
    setUser(u);
    setAuthModalOpen(false);
    return u;
  }, []);

  const signOut = useCallback(async () => {
    await api.signOut();
    setUser(null);
  }, []);

  const updatePreferences = useCallback(
    async (patch: Partial<Pick<User, 'displayName' | 'bio' | 'showImages' | 'enableAudioNarration'>>) => {
      const res = await api.updateProfile(patch);
      setUser(res.user);
      return res.user;
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        demoAccounts,
        loading,
        authModalOpen,
        openAuthModal: () => setAuthModalOpen(true),
        closeAuthModal: () => setAuthModalOpen(false),
        signInDemo,
        signInGuest,
        signOut,
        refreshUser,
        updatePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
