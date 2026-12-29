"use client";

import React, { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  normalizeClientDocument,
  normalizeClientSearchText,
  normalizePhoneDigits,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import { FeedbackBanner } from "@/components/ui/FeedbackBanner";
import { ResponsiveModal } from "@/components/ui/ResponsiveModal";
import { mergeDuplicateClientsAction } from "../actions/client-duplicates.actions";
import type { ClientDirectoryRow } from "../types/client-directory.types";
import { formatPenCurrency } from "../utils/client-format.utils";

export type DuplicateReason =
  "mismo celular" | "mismo DNI/RUC" | "mismo nombre";

export interface DuplicateClientGroup {
  key: string;
  reasons: DuplicateReason[];
  items: ClientDirectoryRow[];
}

class UnionFind {
  private parent: number[];

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
  }

  find(x: number): number {
    let root = x;
    while (this.parent[root] !== root) {
      root = this.parent[root];
    }
    let current = x;
    while (this.parent[current] !== root) {
      const next = this.parent[current];
      this.parent[current] = root;
      current = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA !== rootB) {
      this.parent[rootB] = rootA;
    }
  }
}

function getPhoneKey(client: ClientDirectoryRow): string {
  const digits = normalizePhoneDigits(client.phone ?? "");
  return digits.length >= 9 ? digits.slice(-9) : "";
}

function getDocKey(client: ClientDirectoryRow): string {
  const doc = normalizeClientDocument(client.documentNumber ?? "");
  return doc.length >= 8 ? doc : "";
}

function getNameKey(client: ClientDirectoryRow): string {
  const normalized = normalizeClientSearchText(client.fullName);
  const words = normalized.split(/\s+/).filter(Boolean);
  return words.length >= 2 ? normalized : "";
}

function compareGroupClients(
  a: ClientDirectoryRow,
  b: ClientDirectoryRow,
): number {
  const quotesDiff = b.metrics.quotesCount - a.metrics.quotesCount;
  if (quotesDiff !== 0) return quotesDiff;
  return a.createdAt.localeCompare(b.createdAt);
}

/**
 * Agrupa posibles clientes duplicados usando Union-Find:
 * - Mismo celular (últimos 9 dígitos, >= 9 dígitos) -> "mismo celular"
 * - Mismo documento (>= 8 caracteres) -> "mismo DNI/RUC"
 * - Mismo nombre normalizado (>= 2 palabras) si al menos uno no tiene teléfono ni documento -> "mismo nombre"
 */
export function findDuplicateGroups(
  clients: ReadonlyArray<ClientDirectoryRow>,
): DuplicateClientGroup[] {
  const count = clients.length;
  if (count < 2) return [];

  const uf = new UnionFind(count);
  const byPhone = new Map<string, number>();
  const byDoc = new Map<string, number>();
  const byName = new Map<string, number[]>();
  const pairReasons: Array<{ a: number; b: number; reason: DuplicateReason }> =
    [];

  const hasPhoneOrDoc = new Array<boolean>(count);

  for (let i = 0; i < count; i++) {
    const client = clients[i];
    const phoneKey = getPhoneKey(client);
    const docKey = getDocKey(client);
    const nameKey = getNameKey(client);

    hasPhoneOrDoc[i] = Boolean(phoneKey || docKey);

    if (phoneKey) {
      const prev = byPhone.get(phoneKey);
      if (prev !== undefined) {
        uf.union(prev, i);
        pairReasons.push({ a: prev, b: i, reason: "mismo celular" });
      } else {
        byPhone.set(phoneKey, i);
      }
    }

    if (docKey) {
      const prev = byDoc.get(docKey);
      if (prev !== undefined) {
        uf.union(prev, i);
        pairReasons.push({ a: prev, b: i, reason: "mismo DNI/RUC" });
      } else {
        byDoc.set(docKey, i);
      }
    }

    if (nameKey) {
      const list = byName.get(nameKey);
      if (list) {
        for (const prev of list) {
          if (!hasPhoneOrDoc[prev] || !hasPhoneOrDoc[i]) {
            uf.union(prev, i);
            pairReasons.push({ a: prev, b: i, reason: "mismo nombre" });
          }
        }
        list.push(i);
      } else {
        byName.set(nameKey, [i]);
      }
    }
  }

  const membersByRoot = new Map<number, ClientDirectoryRow[]>();
  for (let i = 0; i < count; i++) {
    const root = uf.find(i);
    const group = membersByRoot.get(root);
    if (group) {
      group.push(clients[i]);
    } else {
      membersByRoot.set(root, [clients[i]]);
    }
  }

  const reasonsByRoot = new Map<number, Set<DuplicateReason>>();
  for (const edge of pairReasons) {
    const root = uf.find(edge.a);
    let set = reasonsByRoot.get(root);
    if (!set) {
      set = new Set<DuplicateReason>();
      reasonsByRoot.set(root, set);
    }
    set.add(edge.reason);
  }

  const reasonOrder: ReadonlyArray<DuplicateReason> = [
    "mismo celular",
    "mismo DNI/RUC",
    "mismo nombre",
  ];

  const groups: DuplicateClientGroup[] = [];
  for (const [root, items] of membersByRoot.entries()) {
    if (items.length < 2) continue;
    const sortedItems = [...items].sort(compareGroupClients);
    const reasonSet = reasonsByRoot.get(root) ?? new Set<DuplicateReason>();
    const reasons = reasonOrder.filter((r) => reasonSet.has(r));
    const key = sortedItems
      .map((item) => item.id)
      .sort()
      .join("|");
    groups.push({ key, reasons, items: sortedItems });
  }

  return groups;
}

export interface ClientDuplicatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  clients: ReadonlyArray<ClientDirectoryRow>;
  canEdit: boolean;
  onMerged: () => void;
}

export function ClientDuplicatesModal({
  isOpen,
  onClose,
  clients,
  canEdit,
  onMerged,
}: ClientDuplicatesModalProps) {
  const groups = useMemo(() => findDuplicateGroups(clients), [clients]);
  const [selectedKeepByGroup, setSelectedKeepByGroup] = useState<
    Record<string, string>
  >({});
  const [confirmMergeAll, setConfirmMergeAll] = useState(false);
  const [mergingGroupKey, setMergingGroupKey] = useState<string | null>(null);
  const [mergeAllProgress, setMergeAllProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isBusy = mergingGroupKey !== null || mergeAllProgress !== null;

  const totalCopies = useMemo(
    () => groups.reduce((sum, group) => sum + (group.items.length - 1), 0),
    [groups],
  );

  const handleClose = () => {
    if (isBusy) return;
    setConfirmMergeAll(false);
    setErrorMessage(null);
    onClose();
  };

  const getSelectedKeepId = (group: DuplicateClientGroup): string => {
    const selected = selectedKeepByGroup[group.key];
    if (selected && group.items.some((item) => item.id === selected)) {
      return selected;
    }
    return group.items[0].id;
  };

  const handleMergeGroup = async (group: DuplicateClientGroup) => {
    if (!canEdit || isBusy) return;
    const keepClientId = getSelectedKeepId(group);
    const duplicateClientIds = group.items
      .filter((item) => item.id !== keepClientId)
      .map((item) => item.id);

    if (duplicateClientIds.length === 0) return;

    setErrorMessage(null);
    setConfirmMergeAll(false);
    setMergingGroupKey(group.key);
    try {
      const result = await mergeDuplicateClientsAction({
        keepClientId,
        duplicateClientIds,
      });
      if (!result.ok) {
        setErrorMessage(result.error);
        return;
      }
      onMerged();
    } catch {
      setErrorMessage(
        "No se pudieron fusionar los clientes. Intenta nuevamente.",
      );
    } finally {
      setMergingGroupKey(null);
    }
  };

  const handleMergeAll = async () => {
    if (!canEdit || isBusy || groups.length < 2) return;
    if (!confirmMergeAll) {
      setConfirmMergeAll(true);
      setErrorMessage(null);
      return;
    }

    setErrorMessage(null);
    setConfirmMergeAll(false);
    setMergeAllProgress({ done: 0, total: groups.length });

    let mergedAny = false;
    try {
      for (let i = 0; i < groups.length; i++) {
        const group = groups[i];
        const keepClientId = group.items[0].id;
        const duplicateClientIds = group.items.slice(1).map((item) => item.id);

        const result = await mergeDuplicateClientsAction({
          keepClientId,
          duplicateClientIds,
        });

        if (!result.ok) {
          setErrorMessage(result.error);
          break;
        }

        mergedAny = true;
        setMergeAllProgress({ done: i + 1, total: groups.length });
      }
      if (mergedAny) {
        onMerged();
      }
    } catch {
      setErrorMessage(
        "Ocurrió un error al fusionar los grupos. Intenta nuevamente.",
      );
      if (mergedAny) {
        onMerged();
      }
    } finally {
      setMergeAllProgress(null);
    }
  };

  const subtitle =
    groups.length > 0
      ? `${groups.length} grupo(s) con datos en común. Elige cuál conservar: sus teléfonos, correos, direcciones, notas y cotizaciones se unen en una sola ficha y las demás se eliminan.`
      : undefined;

  return (
    <ResponsiveModal
      isOpen={isOpen}
      onClose={handleClose}
      title="Clientes duplicados"
      subtitle={subtitle}
      titleId="clients-duplicates-modal-title"
      disableClose={isBusy}
      maxWidthClassName="min-[900px]:max-w-2xl"
      footer={
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClose}
            disabled={isBusy}
            className="min-h-11 rounded-[10px] px-4 sm:min-h-10"
          >
            Cerrar
          </Button>
        </div>
      }
    >
      <div className="space-y-3.5">
        {errorMessage && (
          <FeedbackBanner
            variant="danger"
            message={errorMessage}
            onClose={() => setErrorMessage(null)}
          />
        )}

        {groups.length === 0 ? (
          <p className="text-ink-muted py-2 text-sm">
            No se encontraron clientes duplicados.
          </p>
        ) : (
          <>
            {groups.length > 1 && canEdit && (
              <div className="border-line bg-surface-sunken flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-ink text-xs leading-relaxed">
                  Fusionar los{" "}
                  <span className="font-bold tabular-nums">
                    {groups.length}
                  </span>{" "}
                  grupos de una vez: en cada uno se conserva la ficha con más
                  cotizaciones (o la más antigua). Se eliminarán{" "}
                  <span className="font-bold tabular-nums">{totalCopies}</span>{" "}
                  copia(s).
                </p>
                <div className="flex shrink-0 items-center gap-2">
                  {confirmMergeAll && !mergeAllProgress && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setConfirmMergeAll(false)}
                      disabled={isBusy}
                      className="min-h-11 rounded-[10px] px-3 sm:min-h-9"
                    >
                      Cancelar
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant={confirmMergeAll ? "danger" : "primary"}
                    size="sm"
                    onClick={() => void handleMergeAll()}
                    disabled={isBusy}
                    className="min-h-11 rounded-[10px] px-3.5 sm:min-h-9"
                  >
                    {mergeAllProgress ? (
                      <>
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                        <span className="tabular-nums">
                          Fusionando {mergeAllProgress.done}/
                          {mergeAllProgress.total}...
                        </span>
                      </>
                    ) : confirmMergeAll ? (
                      `Confirmar: eliminar ${totalCopies} copia(s)`
                    ) : (
                      "Fusionar todos"
                    )}
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {groups.map((group) => {
                const selectedKeepId = getSelectedKeepId(group);
                const isMergingThis = mergingGroupKey === group.key;
                const reasonLabel = group.reasons.join(" · ");

                return (
                  <div
                    key={group.key}
                    className="border-line bg-surface-sunken space-y-2.5 rounded-xl border p-3.5"
                  >
                    <p className="text-ink text-xs font-bold tracking-wider uppercase">
                      {reasonLabel}
                    </p>

                    <div className="space-y-2">
                      {group.items.map((client) => {
                        const isChecked = selectedKeepId === client.id;
                        const doc = client.documentNumber?.trim() || "";
                        const district = client.location.district?.trim() || "";
                        const contactLine = `${client.phone || "Sin teléfono"}${doc ? ` · ${doc}` : ""}${district ? ` · ${district}` : ""}`;
                        const quotesCount = client.metrics.quotesCount;
                        const totalAmount = client.metrics.totalPurchasedAmount;
                        const salesLine = `${quotesCount} cotización(es) · ${totalAmount > 0 ? `${formatPenCurrency(totalAmount)} vendidos` : "sin ventas"}`;

                        return (
                          <label
                            key={client.id}
                            className={`flex cursor-pointer items-start gap-3 rounded-lg border p-2.5 transition-colors ${
                              isChecked
                                ? "border-primary bg-surface-raised"
                                : "border-line bg-surface-raised hover:border-primary/40"
                            } ${isBusy ? "cursor-not-allowed opacity-70" : ""}`}
                          >
                            <input
                              type="radio"
                              name={`dup-group-${group.key}`}
                              value={client.id}
                              checked={isChecked}
                              disabled={!canEdit || isBusy}
                              onChange={() =>
                                setSelectedKeepByGroup((prev) => ({
                                  ...prev,
                                  [group.key]: client.id,
                                }))
                              }
                              className="accent-primary mt-1 h-4 w-4 shrink-0"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="text-ink truncate text-sm font-bold">
                                {client.fullName}
                              </div>
                              <div className="text-ink-muted text-xs tabular-nums">
                                {contactLine}
                              </div>
                              <div className="text-ink-muted text-xs tabular-nums">
                                {salesLine}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    {canEdit && (
                      <div className="flex justify-end pt-1">
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleMergeGroup(group)}
                          className="min-h-11 rounded-[10px] px-3.5 sm:min-h-9"
                        >
                          {isMergingThis ? (
                            <>
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin"
                                aria-hidden="true"
                              />
                              <span>Fusionando...</span>
                            </>
                          ) : (
                            "Fusionar en el elegido"
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </ResponsiveModal>
  );
}
