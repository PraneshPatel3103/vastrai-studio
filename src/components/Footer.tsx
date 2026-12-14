import Link from "next/link";
import { Code2 } from "lucide-react";
import { business } from "@/config/business";
import { publicEnv } from "@/lib/env";

export function Footer() {
  return (
    <footer className="border-t border-line bg-ink">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-8 text-sm text-zinc-400 sm:flex-row sm:items-center sm:justify-between">
        <p>
          © {new Date().getFullYear()} {business.tradeName} · {business.ownerLegalName}
        </p>
        <nav className="flex flex-wrap gap-x-4 gap-y-2">
          <Link href="/pro" className="hover:text-gold">Pricing</Link>
          <Link href="/privacy-policy" className="hover:text-gold">Privacy</Link>
          <Link href="/terms" className="hover:text-gold">Terms</Link>
          <Link href="/refund-policy" className="hover:text-gold">Refunds</Link>
          <Link href="/contact" className="hover:text-gold">Contact</Link>
          {publicEnv.sourceRepoUrl && (
            <a href={publicEnv.sourceRepoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-gold">
              <Code2 className="h-4 w-4" /> Source code (AGPL-3.0)
            </a>
          )}
        </nav>
      </div>
    </footer>
  );
}
