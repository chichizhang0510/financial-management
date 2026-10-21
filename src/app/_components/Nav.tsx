"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/overview", label: "总理财" },
  { href: "/month", label: "每月分析" },
  { href: "/accounts", label: "账户" },
  { href: "/transactions", label: "流水" },
];

export function Nav() {
  const pathname = usePathname();
  return (
    <header className="topbar">
      <div className="brand">本地理财</div>
      <nav className="nav">
        {LINKS.map((link) => (
          <Link key={link.href} href={link.href} data-active={pathname === link.href || pathname.startsWith(`${link.href}/`)}>
            {link.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
