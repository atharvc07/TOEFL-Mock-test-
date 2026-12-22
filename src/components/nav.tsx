"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [["/", "Dashboard"], ["/tests", "Tests"], ["/progress", "Progress"], ["/settings", "Settings"]] as const;
export function NavLinks() {
  const path = usePathname();
  return (
    <nav className="flex gap-1" aria-label="Main">
      {LINKS.map(([href, label]) => {
        const on = href === "/" ? path === "/" : path.startsWith(href);
        return <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${on ? "bg-tint font-medium text-accent" : "text-muted hover:text-ink"}`}>{label}</Link>;
      })}
    </nav>
  );
}
