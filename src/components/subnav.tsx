"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Separadores entre páginas irmãs (mesmo aspeto do controlo segmentado). */
export function SubNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  const on = (href: string) => path === href || path.startsWith(`${href}/`);
  return (
    <nav className="seg subnav" aria-label="Secções">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={on(i.href) ? "page" : undefined} className={on(i.href) ? "on" : ""}>{i.label}</Link>
      ))}
    </nav>
  );
}
