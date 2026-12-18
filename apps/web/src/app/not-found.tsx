import React from "react";
import Link from "next/link";
import { ArrowLeft, FileQuestion } from "lucide-react";
import { VittklyLogo } from "@/components/brand/VittklyLogo";

export default function GlobalNotFoundPage() {
  return (
    <main className="bg-surface flex min-h-dvh flex-col items-center justify-center p-4 transition-colors sm:p-6">
      <section
        aria-labelledby="global-not-found-heading"
        className="border-line bg-surface-raised shadow-2 flex w-full max-w-md flex-col items-center gap-5 rounded-2xl border p-6 text-center sm:p-8"
      >
        <VittklyLogo variant="wordmark" height={28} />

        <div className="bg-surface-sunken border-line text-ink-muted flex h-12 w-12 items-center justify-center rounded-2xl border">
          <FileQuestion
            className="h-6 w-6"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </div>

        <div className="flex flex-col items-center gap-2">
          <h1
            id="global-not-found-heading"
            className="text-ink font-sans text-lg font-extrabold tracking-tight"
          >
            No encontramos esta página
          </h1>
          <p className="text-ink-muted text-xs leading-relaxed">
            La dirección que buscas no existe o fue movida.
          </p>
        </div>

        <div className="border-line flex w-full justify-center border-t pt-4">
          <Link
            href="/dashboard"
            className="bg-primary text-on-primary hover:bg-primary-hover focus-visible:outline-focus inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Volver al Inicio</span>
          </Link>
        </div>
      </section>
    </main>
  );
}
