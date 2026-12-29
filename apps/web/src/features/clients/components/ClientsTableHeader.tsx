"use client";

import React, { useEffect, useRef } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { CLIENT_TABLE_COLUMNS } from "../constants/client-directory.constants";
import type {
  ClientSortField,
  ClientSortState,
} from "../types/client-directory.types";

export interface ClientsTableHeaderProps {
  sortState: ClientSortState;
  onSortByColumn: (field: ClientSortField) => void;
  isAllSelected: boolean;
  isPartiallySelected: boolean;
  onToggleSelectAll: () => void;
  hasRows: boolean;
}

export function ClientsTableHeader({
  sortState,
  onSortByColumn,
  isAllSelected,
  isPartiallySelected,
  onToggleSelectAll,
  hasRows,
}: ClientsTableHeaderProps) {
  const masterCheckboxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (masterCheckboxRef.current) {
      masterCheckboxRef.current.indeterminate = isPartiallySelected;
    }
  }, [isPartiallySelected]);

  return (
    <thead>
      <tr className="border-line bg-surface-sunken border-b">
        <th scope="col" className="w-10 px-2 py-2.5 text-center">
          <input
            ref={masterCheckboxRef}
            type="checkbox"
            checked={hasRows && isAllSelected}
            disabled={!hasRows}
            onChange={onToggleSelectAll}
            aria-label="Seleccionar todos los clientes visibles"
            className="accent-primary focus-visible:outline-focus h-4 w-4 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
          />
        </th>

        {CLIENT_TABLE_COLUMNS.map((col) => {
          const isActive = sortState.field === col.key;
          const isAsc = isActive && sortState.direction === "asc";
          const isDesc = isActive && sortState.direction === "desc";
          const ariaSort = isActive
            ? isAsc
              ? "ascending"
              : "descending"
            : "none";

          return (
            <th
              key={col.key}
              scope="col"
              aria-sort={ariaSort}
              className={`px-2 py-2.5 text-xs font-semibold tracking-[0.06em] uppercase ${
                col.align === "right" ? "text-right" : "text-left"
              }`}
            >
              <button
                type="button"
                onClick={() => onSortByColumn(col.key)}
                className={`text-ink-muted hover:text-ink focus-visible:outline-focus inline-flex cursor-pointer items-center gap-1.5 rounded-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  col.align === "right" ? "ml-auto" : ""
                }`}
              >
                <span className={isActive ? "text-primary-ink" : ""}>
                  {col.label}
                </span>
                <span
                  aria-hidden="true"
                  className="inline-flex flex-col leading-none"
                >
                  <ChevronUp
                    className={`-mb-1 h-3 w-3 ${
                      isAsc ? "text-primary-ink" : "text-ink-muted/35"
                    }`}
                  />
                  <ChevronDown
                    className={`h-3 w-3 ${
                      isDesc ? "text-primary-ink" : "text-ink-muted/35"
                    }`}
                  />
                </span>
              </button>
            </th>
          );
        })}

        <th
          scope="col"
          className="text-ink-muted px-2 py-2.5 text-right text-xs font-semibold tracking-[0.06em] uppercase"
        >
          Acciones
        </th>
      </tr>
    </thead>
  );
}
