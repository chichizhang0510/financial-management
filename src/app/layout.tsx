import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Nav } from "./_components/Nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "本地理财",
  description: "Local personal finance data panel",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-Hans">
      <body>
        <div className="shell">
          <Nav />
          {children}
        </div>
      </body>
    </html>
  );
}
