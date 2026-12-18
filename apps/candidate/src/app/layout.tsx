import type { Metadata } from 'next';
import './globals.css';
import { MediaProvider } from '@/lib/MediaContext';

export const metadata: Metadata = {
  title: 'WelHire Test Labs — Candidate Examination Portal',
  description:
    'Distraction-free technical coding and workplace behavioural preference examination portal.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
        <MediaProvider>{children}</MediaProvider>
      </body>
    </html>
  );
}
