import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://qwixx-strength-lab.sora-mastery.chatgpt.site"),
  title: "Qwixx Strength Lab",
  description:
    "Play Qwixx, compare your score with an Expert Race seat shadow, and improve your game.",
  openGraph: {
    title: "Qwixx Strength Lab",
    description:
      "Play Qwixx, compare your score with an Expert Race seat shadow, and improve your game.",
    type: "website",
    siteName: "Qwixx Strength Lab",
    images: [
      {
        url: "/og.png",
        width: 1731,
        height: 909,
        alt: "Qwixx Strength Lab scorecards comparing you with a Race seat shadow",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Qwixx Strength Lab",
    description:
      "Play Qwixx, compare your score with an Expert Race seat shadow, and improve your game.",
    images: ["/og.png"],
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
