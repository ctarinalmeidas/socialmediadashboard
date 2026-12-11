"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Separadores entre páginas irmãs (mesmo aspeto do controlo segmentado). */
export function SubNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="seg subnav" aria-label="Secções">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={path === i.href ? "page" : undefined} className={path === i.href ? "on" : ""}>{i.label}</Link>
      ))}
    </nav>
  );
}
