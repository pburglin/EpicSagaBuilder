import { cloud, authenticate } from '../lib/cloud';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from '../types';
import { api } from '../lib/api';

interface AuthContextValue {
  user: User | null;
  demoAccounts: User[];
  loading: boolean;
  authModalOpen: boolean;
  openAuthModal: (afterAuth?: (user: User) => void) => void;
  closeAuthModal: () => void;
  signInEmail: (email:string,password:string,register:boolean,code:string)=>Promise<void>;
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
  const afterAuthRef = useRef<((user: User) => void) | null>(null);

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
    const listener = cloud?.auth.onAuthStateChange(event=>{
      if(event==='SIGNED_OUT') setUser(null);
      if(event==='SIGNED_IN') window.setTimeout(()=>void refreshUser(),0);
    });
    return ()=>listener?.data.subscription.unsubscribe();
  }, [refreshUser]);

  const finishAuth = useCallback((u: User) => {
    setUser(u);
    setAuthModalOpen(false);
    const cb = afterAuthRef.current;
    afterAuthRef.current = null;
    if (cb) cb(u);
  }, []);

  const signInDemo = useCallback(
    async (handle: string) => {
      const u = await api.signInDemo(handle);
      finishAuth(u);
      return u;
    },
    [finishAuth]
  );

  const signInGuest = useCallback(
    async (displayName: string) => {
      const u = await api.signInGuest(displayName);
      finishAuth(u);
      return u;
    },
    [finishAuth]
  );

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

  const openAuthModal = useCallback((afterAuth?: (u: User) => void) => {
    afterAuthRef.current = afterAuth || null;
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    afterAuthRef.current = null;
    setAuthModalOpen(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        demoAccounts,
        loading,
        authModalOpen,
        openAuthModal,
        closeAuthModal,
        async signInEmail(email,password,register,code) {
          await authenticate(email,password,register,code);
          const {user}=await api.getMe();
          if(!user) throw new Error('Could not load account.');
          finishAuth(user);
        },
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
