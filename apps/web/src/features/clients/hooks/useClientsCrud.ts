"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ResolvedClientSegment } from "@vittkly/shared";
import { getClientFichaDataAction } from "../actions/clients.actions";
import type {
  ClientHistoryOrderItem,
  ClientHistoryQuoteItem,
} from "../services/clients-profile.repository";
import type { ClientAuditEventItem } from "../types/client-directory.types";
import type { ClientDetail } from "../types/client.types";

function syncClientQueryParam(clientId: string | null) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (clientId) {
    url.searchParams.set("cliente", clientId);
  } else {
    url.searchParams.delete("cliente");
  }
  window.history.replaceState(window.history.state, "", url.toString());
}

interface UseClientsCrudOptions {
  canEdit: boolean;
  openNewOnMount: boolean;
  initialClientId?: string | null;
}

export function useClientsCrud({
  canEdit,
  openNewOnMount,
  initialClientId = null,
}: UseClientsCrudOptions) {
  const router = useRouter();
  const [isFormOpen, setIsFormOpen] = useState(() => openNewOnMount && canEdit);
  const [prevOpenNewOnMount, setPrevOpenNewOnMount] = useState(openNewOnMount);
  const [editingClient, setEditingClient] = useState<ClientDetail | null>(null);
  const [editingSegment, setEditingSegment] =
    useState<ResolvedClientSegment | null>(null);
  const [editingOrders, setEditingOrders] = useState<ClientHistoryOrderItem[]>(
    [],
  );
  const [editingQuotes, setEditingQuotes] = useState<ClientHistoryQuoteItem[]>(
    [],
  );
  const [editingAuditEvents, setEditingAuditEvents] = useState<
    ClientAuditEventItem[]
  >([]);
  const [isLoadingFicha, setIsLoadingFicha] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const handledNewParamRef = useRef(false);
  const handledInitialClientRef = useRef(false);
  const requestSeqRef = useRef(0);

  if (openNewOnMount !== prevOpenNewOnMount) {
    setPrevOpenNewOnMount(openNewOnMount);
    if (openNewOnMount && canEdit) {
      setEditingClient(null);
      setEditingSegment(null);
      setEditingOrders([]);
      setEditingQuotes([]);
      setEditingAuditEvents([]);
      setIsFormOpen(true);
    }
  }

  useEffect(() => {
    if (!openNewOnMount) {
      handledNewParamRef.current = false;
      return;
    }
    if (handledNewParamRef.current) return;
    handledNewParamRef.current = true;
    router.replace("/dashboard/clientes", { scroll: false });
  }, [openNewOnMount, router]);

  const openCreateModal = useCallback(() => {
    if (!canEdit) return;
    requestSeqRef.current += 1;
    setIsLoadingFicha(false);
    setActionError(null);
    setEditingClient(null);
    setEditingSegment(null);
    setEditingOrders([]);
    setEditingQuotes([]);
    setEditingAuditEvents([]);
    syncClientQueryParam(null);
    setIsFormOpen(true);
  }, [canEdit]);

  const openFichaById = useCallback(async (clientId: string) => {
    const seq = ++requestSeqRef.current;
    setActionError(null);
    setIsLoadingFicha(true);
    try {
      const res = await getClientFichaDataAction(clientId);
      if (seq !== requestSeqRef.current) return;
      if (!res.ok) {
        setActionError(res.error);
        return;
      }
      setEditingClient(res.data.clientDetail);
      setEditingSegment(res.data.segment);
      setEditingOrders(res.data.orders ?? []);
      setEditingQuotes(res.data.quotes ?? []);
      setEditingAuditEvents(res.data.auditEvents ?? []);
      setIsFormOpen(true);
      syncClientQueryParam(clientId);
    } catch {
      if (seq !== requestSeqRef.current) return;
      setActionError("No se pudo cargar la ficha. Revisa tu conexión.");
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoadingFicha(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!initialClientId || handledInitialClientRef.current) return;
    handledInitialClientRef.current = true;
    void openFichaById(initialClientId);
  }, [initialClientId, openFichaById]);

  const closeFormModal = useCallback(() => {
    requestSeqRef.current += 1;
    setIsLoadingFicha(false);
    setIsFormOpen(false);
    setEditingClient(null);
    setEditingSegment(null);
    setEditingOrders([]);
    setEditingQuotes([]);
    setEditingAuditEvents([]);
    syncClientQueryParam(null);
  }, []);

  const handleSaved = useCallback(() => {
    requestSeqRef.current += 1;
    setIsFormOpen(false);
    setEditingClient(null);
    setEditingSegment(null);
    setEditingOrders([]);
    setEditingQuotes([]);
    setEditingAuditEvents([]);
    syncClientQueryParam(null);
  }, []);

  const clearActionError = useCallback(() => {
    setActionError(null);
  }, []);

  return {
    isFormOpen,
    editingClient,
    editingSegment,
    editingOrders,
    editingQuotes,
    editingAuditEvents,
    isLoadingFicha,
    actionError,
    clearActionError,
    openCreateModal,
    openFichaById,
    closeFormModal,
    handleSaved,
  };
}
