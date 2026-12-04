import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./InfoPageShell.module.css";

const links = [
  { href: "/about", label: "About" },
  { href: "/faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];

export default function InfoPageShell({
  title,
  eyebrow = "RVNB INFORMATION",
  children,
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
}) {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.brand} href="/">RVNB</Link>
        <nav className={styles.nav} aria-label="Information pages">
          {links.map((link) => (
            <Link key={link.href} href={link.href}>{link.label}</Link>
          ))}
          <Link href="/search">Explore stays</Link>
        </nav>
      </header>
      <article className={styles.content}>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1>{title}</h1>
        {children}
      </article>
      <footer className={styles.footer}>
        <Link href="/">RVNB home</Link>
        <span>Information pages are subject to owner review.</span>
      </footer>
    </main>
  );
}
