"use client";

import React from "react";
import type {
  ClientDirectoryRow,
  ClientSortField,
  ClientSortState,
} from "../types/client-directory.types";
import { ClientsTableHeader } from "./ClientsTableHeader";
import { ClientsTableRow } from "./ClientsTableRow";

export interface ClientsTableProps {
  clients: ReadonlyArray<ClientDirectoryRow>;
  sortState: ClientSortState;
  onSortByColumn: (field: ClientSortField) => void;
  selectedIds: ReadonlySet<string>;
  isAllSelected: boolean;
  isPartiallySelected: boolean;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  onOpenFicha: (id: string) => void;
  getClientProfileHref?: (id: string) => string;
  referenceDate: Date;
}

export function ClientsTable({
  clients,
  sortState,
  onSortByColumn,
  selectedIds,
  isAllSelected,
  isPartiallySelected,
  onToggleSelect,
  onToggleSelectAll,
  onOpenFicha,
  getClientProfileHref,
  referenceDate,
}: ClientsTableProps) {
  return (
    <div className="border-line hidden overflow-x-auto rounded-[10px] border md:block">
      <table className="w-full border-collapse text-left">
        <ClientsTableHeader
          sortState={sortState}
          onSortByColumn={onSortByColumn}
          isAllSelected={isAllSelected}
          isPartiallySelected={isPartiallySelected}
          onToggleSelectAll={onToggleSelectAll}
          hasRows={clients.length > 0}
        />
        <tbody>
          {clients.map((client) => (
            <ClientsTableRow
              key={client.id}
              client={client}
              isSelected={selectedIds.has(client.id)}
              onToggleSelect={onToggleSelect}
              onOpenFicha={onOpenFicha}
              profileHref={
                getClientProfileHref
                  ? getClientProfileHref(client.id)
                  : `/dashboard/clientes/${client.id}`
              }
              referenceDate={referenceDate}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
