"use client";

import React, { useEffect, useId, useRef } from "react";
import { Loader2, Save, X } from "lucide-react";

export interface ClientSettingsModalShellProps {
  isOpen: boolean;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onSave: () => void;
  isSaving?: boolean;
  saveDisabled?: boolean;
  saveLabel?: string;
  cancelLabel?: string;
  errorMessage?: string | null;
  maxWidthClass?: string;
  footerExtra?: React.ReactNode;
  children: React.ReactNode;
}

export function ClientSettingsModalShell({
  isOpen,
  eyebrow = "CRM & CLIENTES",
  title,
  subtitle,
  onClose,
  onSave,
  isSaving = false,
  saveDisabled = false,
  saveLabel = "Guardar",
  cancelLabel = "Cancelar",
  errorMessage = null,
  maxWidthClass = "sm:max-w-lg",
  footerExtra,
  children,
}: ClientSettingsModalShellProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, isSaving, onClose]);

  useEffect(() => {
    if (isOpen) {
      dialogRef.current?.focus();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="bg-surface-sunken/80 fixed inset-0 z-50 flex items-end justify-center p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSaving) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`border-line bg-surface-raised flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-lg border shadow-2xl outline-none sm:max-h-[88dvh] sm:rounded-lg ${maxWidthClass}`}
      >
        {/* Cabecera limpia estilo Central */}
        <header className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6">
          <div className="min-w-0 space-y-1">
            <p className="text-ink-muted text-[11px] font-semibold tracking-wider uppercase">
              {eyebrow}
            </p>
            <h2
              id={titleId}
              className="text-ink text-lg font-bold tracking-tight"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="text-ink-muted text-xs leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Cerrar ventana"
            className="text-ink-muted hover:text-ink focus-visible:outline-focus inline-flex min-h-9 min-w-9 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Cuerpo con scroll */}
        <div className="flex-1 overflow-y-auto px-5 py-2 sm:px-6">
          {errorMessage && (
            <div
              role="alert"
              className="border-danger/40 bg-danger-soft text-danger-ink mb-3 rounded-md border px-3 py-2 text-xs font-semibold"
            >
              {errorMessage}
            </div>
          )}
          {children}
        </div>

        {/* Pie limpio estilo Central: Guardar + Cancelar a la izquierda */}
        <footer className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-5 sm:px-6">
          <div className="flex w-full items-center gap-3 sm:w-auto">
            <button
              type="button"
              onClick={onSave}
              disabled={isSaving || saveDisabled}
              className="bg-primary hover:bg-primary-hover text-on-primary focus-visible:outline-focus inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-4 text-xs font-bold shadow-xs transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial"
            >
              {isSaving ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isSaving ? "Guardando..." : saveLabel}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="text-ink-muted hover:text-ink focus-visible:outline-focus inline-flex min-h-10 cursor-pointer items-center justify-center rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {cancelLabel}
            </button>
          </div>

          {footerExtra ? (
            <div className="flex items-center">{footerExtra}</div>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
