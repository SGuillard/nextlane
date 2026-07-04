import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { SignOutButton } from "./sign-out-button";

export const metadata: Metadata = {
  title: "Nextlane — Quotes",
  description: "Sales deal / quote slice of a Dealer Management System",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className="site">
          <div className="inner">
            <Link href="/quotes" className="brand">
              Nextlane
            </Link>
            <Link href="/quotes">Quotes</Link>
            <span className="spacer" />
            <SignOutButton />
          </div>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
