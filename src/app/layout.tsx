import type { Metadata } from "next";
import Link from "next/link";
import { Big_Shoulders, Saira, Spline_Sans_Mono } from "next/font/google";
import "./globals.css";
import { SignOutButton } from "./sign-out-button";

const display = Big_Shoulders({
  subsets: ["latin"],
  variable: "--font-big-shoulders",
});

const body = Saira({
  subsets: ["latin"],
  variable: "--font-saira",
});

const mono = Spline_Sans_Mono({
  subsets: ["latin"],
  variable: "--font-spline-mono",
});

export const metadata: Metadata = {
  title: "Nextlane — Quotes",
  description: "Sales deal / quote slice of a Dealer Management System",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <header className="sticky top-0 z-10 border-b border-asphalt-700/60 bg-asphalt-950/80 backdrop-blur-md">
          {/* Racing stripe */}
          <div className="h-[3px] bg-gradient-to-r from-gauge-600 via-gauge-400 to-transparent" />
          <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-3">
            <Link
              href="/quotes"
              className="font-display text-2xl font-bold uppercase tracking-wide text-chrome-100 hover:text-chrome-100 hover:no-underline"
            >
              Next<span className="text-gauge-400">lane</span>
            </Link>
            <span className="hidden rounded border border-asphalt-700 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.18em] text-chrome-500 sm:inline">
              Dealer Management
            </span>
            <nav className="ml-auto flex items-center gap-5">
              <Link
                href="/quotes"
                className="font-mono text-xs uppercase tracking-[0.14em] text-chrome-500 hover:text-gauge-300 hover:no-underline"
              >
                Quotes
              </Link>
              <SignOutButton />
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 pb-24 pt-8">{children}</main>
      </body>
    </html>
  );
}
