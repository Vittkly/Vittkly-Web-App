import React from "react";

export interface ResponsiveTableColumn<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  headerClassName?: string;
  cellClassName?: string;
  /** Etiqueta alternativa para la vista de tarjeta móvil (< 900px). */
  mobileLabel?: React.ReactNode;
  /** Oculta esta columna en las tarjetas móviles cuando ya se muestra en cardTitle/cardActions. */
  hideInMobileCard?: boolean;
}

export interface ResponsiveTableProps<T> {
  columns: readonly ResponsiveTableColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T) => string;
  emptyState: React.ReactNode;
  cardTitle: (row: T) => React.ReactNode;
  cardSubtitle?: (row: T) => React.ReactNode;
  cardActions?: (row: T) => React.ReactNode;
  tableClassName?: string;
  containerClassName?: string;
}

export function ResponsiveTable<T>({
  columns,
  rows,
  getRowKey,
  emptyState,
  cardTitle,
  cardSubtitle,
  cardActions,
  tableClassName = "",
  containerClassName = "",
}: ResponsiveTableProps<T>) {
  if (rows.length === 0) {
    return (
      <div className="border-line bg-surface-raised rounded-xl border p-8 text-center">
        {emptyState}
      </div>
    );
  }

  const shouldCollapseToCards = columns.length > 3;

  const tableElement = (
    <div className="overflow-x-auto">
      <table
        className={`w-full border-collapse text-left text-xs ${tableClassName}`}
      >
        <thead>
          <tr className="border-line bg-surface-sunken/60 text-ink-muted border-b font-mono text-[11px] font-bold tracking-wider uppercase">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`px-4 py-3 ${col.headerClassName ?? ""}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {rows.map((row) => (
            <tr
              key={getRowKey(row)}
              className="hover:bg-surface-sunken/40 transition-colors"
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`px-4 py-3.5 ${col.cellClassName ?? ""}`}
                >
                  {col.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  if (!shouldCollapseToCards) {
    return (
      <div
        data-testid="responsive-table-compact"
        className={`border-line bg-surface-raised overflow-visible rounded-xl border ${containerClassName}`}
      >
        {tableElement}
      </div>
    );
  }

  return (
    <>
      {/* Vista móvil (< 900px): tarjetas apiladas */}
      <div
        data-testid="responsive-table-cards"
        className="flex flex-col gap-3 min-[900px]:hidden"
      >
        {rows.map((row) => {
          const subtitle = cardSubtitle?.(row);
          const actions = cardActions?.(row);
          const visibleCardColumns = columns.filter(
            (col) => !col.hideInMobileCard,
          );

          return (
            <article
              key={getRowKey(row)}
              className="border-line bg-surface-raised flex flex-col gap-3 rounded-2xl border p-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-ink text-sm font-bold">
                    {cardTitle(row)}
                  </div>
                  {subtitle && (
                    <div className="text-ink-muted mt-0.5 text-xs">
                      {subtitle}
                    </div>
                  )}
                </div>
                {actions && <div className="shrink-0">{actions}</div>}
              </div>

              {visibleCardColumns.length > 0 && (
                <dl className="border-line flex flex-col gap-2.5 border-t pt-3">
                  {visibleCardColumns.map((col) => (
                    <div key={col.key} className="flex flex-col gap-1">
                      <dt className="text-ink-muted font-mono text-[11px] font-bold tracking-wider uppercase">
                        {col.mobileLabel ?? col.header}
                      </dt>
                      <dd className="text-ink text-xs">{col.cell(row)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </article>
          );
        })}
      </div>

      {/* Vista escritorio (>= 900px): tabla semántica */}
      <div
        data-testid="responsive-table-desktop"
        className={`border-line bg-surface-raised hidden overflow-visible rounded-xl border min-[900px]:block ${containerClassName}`}
      >
        {tableElement}
      </div>
    </>
  );
}

export default ResponsiveTable;
