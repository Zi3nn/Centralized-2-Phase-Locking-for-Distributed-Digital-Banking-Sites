import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "C2PL Banking | Distributed Lock Manager Dashboard",
  description:
    "Real-time visualization and control panel for the Distributed C2PL Banking simulation — featuring a Global Lock Manager, branch topology, live logs, and benchmark analytics.",
  keywords: ["C2PL", "distributed database", "banking", "lock manager", "simulation"],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body className="antialiased bg-[#030712] text-slate-100 min-h-screen" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
