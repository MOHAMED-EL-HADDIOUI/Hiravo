import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Careers — Powered by Hiravo',
  description: 'Search and apply for open career opportunities',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, padding: 0 }}>
        {children}
      </body>
    </html>
  );
}
