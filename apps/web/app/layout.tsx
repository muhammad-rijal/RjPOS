import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { ThemeProvider } from '@/lib/theme-context';
import { I18nProvider } from '@/lib/i18n';
import { AuthProvider } from '@/lib/auth-context';
import { ToastProvider } from '@/lib/toast-context';
import { AppLayout } from '@/components/layout/AppLayout';
import { NumericInputGuard } from '@/components/common/NumericInputGuard';

export const metadata: Metadata = {
  title: 'RjPOS - Modern Enterprise Retail POS & Inventory Platform',
  description: 'Retail point-of-sale, multi-warehouse inventory, dynamic loyalty and advanced P&L reporting platform.',
  icons: {
    icon: '/logo-rjpos.png',
  },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <link rel="icon" href="/logo-rjpos.png" />
      </head>
      <body suppressHydrationWarning>
        <ThemeProvider>
          <I18nProvider>
            <AuthProvider>
              <ToastProvider>
                <NumericInputGuard />
                <AppLayout>{children}</AppLayout>
              </ToastProvider>
            </AuthProvider>
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
