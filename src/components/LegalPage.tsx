import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Footer } from "@/components/Footer";
import { business } from "@/config/business";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3">
          <Link href="/" className="btn-ghost !min-w-tap !px-2" aria-label="Home">
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <span className="font-bold text-gold">{business.appName}</span>
        </div>
      </header>
      <main className="prose-legal mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="!text-xs !text-zinc-500">Last updated: {business.lastUpdated}</p>
        {children}
      </main>
      <Footer />
    </>
  );
}
