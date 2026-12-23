import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'ChronoSync — Every minute accounted for.',
  description:
    'Workforce attendance tracking, break management, and auditable timesheet corrections',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F4F7F6] text-slate-900 antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
