import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'WelHire Test Labs — Recruiter & Assessment Workspace',
  description:
    'Enterprise AI-powered coding and workplace behavioural assessment workspace.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">{children}</body>
    </html>
  );
}
