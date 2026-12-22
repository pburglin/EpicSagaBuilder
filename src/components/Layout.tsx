import type { ReactNode } from 'react';
import { Header } from './Header';
import { Footer } from './Footer';
import { AuthModal } from './AuthModal';

export function Layout({ children, hideFooter = false }: { children: ReactNode; hideFooter?: boolean }) {
  return (
    <div className="min-h-screen flex flex-col bg-night-950 text-parchment-100 overflow-x-hidden">
      <Header />
      <main className="flex-1 w-full">{children}</main>
      {!hideFooter && <Footer />}
      <AuthModal />
    </div>
  );
}
