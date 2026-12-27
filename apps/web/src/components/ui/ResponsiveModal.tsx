"use client";

import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";

export interface ResponsiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  titleId: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClassName?: string;
  disableClose?: boolean;
  headerAction?: React.ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ResponsiveModal({
  isOpen,
  onClose,
  title,
  subtitle,
  titleId,
  children,
  footer,
  maxWidthClassName = "min-[900px]:max-w-xl",
  disableClose = false,
  headerAction,
}: ResponsiveModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const mouseDownOnBackdropRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    const previousFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    document.body.style.overflow = "hidden";
    panelRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !disableClose) {
        e.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }

      if (e.key === "Tab" && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((el) => !el.hasAttribute("hidden"));

        if (focusables.length === 0) {
          e.preventDefault();
          panelRef.current.focus();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            document.activeElement === panelRef.current
          ) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      if (previousFocused && previousFocused.isConnected) {
        previousFocused.focus();
      }
    };
  }, [isOpen, disableClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        mouseDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const startedOnBackdrop = mouseDownOnBackdropRef.current;
        mouseDownOnBackdropRef.current = false;
        if (
          startedOnBackdrop &&
          e.target === e.currentTarget &&
          !disableClose
        ) {
          onClose();
        }
      }}
      className="animate-sc-in bg-ink/45 fixed inset-0 z-50 flex items-stretch justify-center p-0 backdrop-blur-xs min-[900px]:items-center min-[900px]:p-4"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`bg-surface-raised min-[900px]:border-line min-[900px]:shadow-2 relative flex h-dvh w-full flex-col overflow-hidden rounded-none border-0 outline-none min-[900px]:h-auto min-[900px]:max-h-[90dvh] min-[900px]:rounded-2xl min-[900px]:border ${maxWidthClassName}`}
      >
        {/* Sticky Top Header */}
        <div className="border-line bg-surface-raised sticky top-0 z-10 flex shrink-0 items-start justify-between gap-3 border-b px-4 py-3.5 min-[900px]:px-5 min-[900px]:py-4">
          <div className="min-w-0 flex-1">
            <h2
              id={titleId}
              className="text-ink font-sans text-base font-extrabold tracking-tight"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="text-ink-muted mt-0.5 text-xs">{subtitle}</p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {headerAction}
            <button
              type="button"
              onClick={onClose}
              disabled={disableClose}
              aria-label="Cerrar modal"
              className="text-ink-muted hover:text-ink hover:bg-surface-sunken flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 min-[900px]:p-5">
          {children}
        </div>

        {/* Sticky Bottom Footer */}
        {footer && (
          <div className="border-line bg-surface-raised sticky bottom-0 z-10 shrink-0 border-t px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] min-[900px]:px-5 min-[900px]:py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export default ResponsiveModal;
