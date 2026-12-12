"use client";

import React from "react";
import { Keyboard } from "lucide-react";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";

export interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUT_ITEMS: Array<{
  keys: string[];
  description: string;
}> = [
  {
    keys: ["Ctrl", "K", "/", "⌘", "K", "·", "/"],
    description: "Buscar en toda la Central",
  },
  {
    keys: ["C"],
    description: "Abrir «Crear»",
  },
  {
    keys: ["Esc"],
    description: "Cerrar ventanas, menús y el buscador",
  },
  {
    keys: ["↑", "↓", "+", "Enter"],
    description: "Moverse y abrir en el buscador",
  },
];

export function KeyboardShortcutsModal({
  isOpen,
  onClose,
}: KeyboardShortcutsModalProps) {
  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={onClose}
      titleId="keyboard-shortcuts-modal-title"
      maxWidthClassName="min-[900px]:max-w-md"
      title={
        <span className="flex items-center gap-2">
          <Keyboard className="text-primary-ink h-4 w-4 shrink-0" />
          <span>Atajos de teclado</span>
        </span>
      }
      subtitle="Funcionan en cualquier pantalla, menos cuando estás escribiendo en un campo."
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="text-primary-ink hover:bg-surface-sunken min-h-[44px] cursor-pointer rounded-xl px-3 py-2 text-xs font-bold transition-colors min-[900px]:min-h-[36px]"
          >
            Cerrar
          </button>
        </div>
      }
    >
      <ul className="divide-line divide-y text-xs">
        {SHORTCUT_ITEMS.map((item) => (
          <li
            key={item.description}
            className="flex items-center justify-between gap-4 py-3"
          >
            <span className="flex flex-wrap items-center gap-1">
              {item.keys.map((token, idx) =>
                token === "/" || token === "·" || token === "+" ? (
                  <span
                    key={`${token}-${idx}`}
                    className="text-ink-muted px-0.5 text-[11px] font-medium"
                  >
                    {token}
                  </span>
                ) : (
                  <kbd
                    key={`${token}-${idx}`}
                    className="border-line bg-surface-sunken text-ink rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-semibold"
                  >
                    {token}
                  </kbd>
                ),
              )}
            </span>
            <span className="text-ink text-right font-medium">
              {item.description}
            </span>
          </li>
        ))}
      </ul>
    </ResponsiveModal>
  );
}
