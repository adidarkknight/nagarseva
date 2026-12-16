import type { Metadata, Viewport } from "next";

import { Providers } from "@/components/providers";
import { AppShell } from "@/components/shell/AppShell";
import { getShellMessages } from "@/lib/shell-strings";

import "./globals.css";

const messages = getShellMessages();

export const metadata: Metadata = {
  title: `${messages.app.name} — ${messages.app.tagline}`,
  description: messages.app.tagline,
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#173c8a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
