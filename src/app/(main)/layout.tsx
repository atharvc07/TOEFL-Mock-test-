import Link from "next/link";
import { NavLinks } from "@/components/nav";

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-8 px-6">
          <Link href="/" className="font-semibold text-accent">Mock exams</Link>
          <NavLinks />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
      <footer className="border-t border-line">
        <p className="mx-auto max-w-6xl px-6 py-4 text-sm text-muted">
          Unofficial TOEFL-style practice simulator, not affiliated with ETS. Scores and adaptive routing are approximations, not ETS&apos;s proprietary scoring.
        </p>
      </footer>
    </div>
  );
}
