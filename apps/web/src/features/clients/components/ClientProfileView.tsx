"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  ClipboardList,
  FileText,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  SlidersHorizontal,
  User,
  X,
} from "lucide-react";
import {
  CLIENT_SEGMENT_KEYS,
  type ClientConfigCatalog,
  type ClientSegmentKey,
  type ResolvedClientSegment,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import { updateClientManualSegmentAction } from "../actions/client-profile.actions";
import type { ClientProfileData } from "../services/clients.repository";
import type { ClientDetail } from "../types/client.types";
import { ClientAuditLine } from "./ClientAuditLine";
import { ClientFormModal } from "./ClientFormModal";
import { ClientSegmentBadge } from "./ClientSegmentBadge";

export interface ClientProfileViewProps {
  profile: ClientProfileData;
  canAccessConfig?: boolean;
  empresaId?: string;
  config?: ClientConfigCatalog;
  clientDetail?: ClientDetail | null;
  canEdit?: boolean;
  backHref?: string;
}

type HistoryTab = "ordenes" | "cotizaciones";

function formatCurrency(amount: number, moneda = "PEN"): string {
  const prefix = moneda === "USD" ? "$ " : "S/ ";
  return `${prefix}${amount.toLocaleString("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function toWhatsappDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}

function formatCustomFieldValue(
  valor: unknown,
  tipo: string,
  unidad?: string,
): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  if (tipo === "booleano" || typeof valor === "boolean") {
    return valor === true || valor === "true" ? "Sí" : "No";
  }
  if (tipo === "medida" && unidad) {
    return `${String(valor)} ${unidad}`;
  }
  return String(valor);
}

export function ClientProfileView({
  profile,
  canAccessConfig = false,
  empresaId,
  config,
  clientDetail,
  canEdit = false,
  backHref = "/dashboard/clientes",
}: ClientProfileViewProps) {
  const router = useRouter();
  const [segment, setSegment] = useState<ResolvedClientSegment>(
    profile.segment,
  );
  const [historyTab, setHistoryTab] = useState<HistoryTab>("ordenes");
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const canOpenEdit = Boolean(canEdit && empresaId && config && clientDetail);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const selectedSegmentValue = segment.isManual ? segment.key : "auto";

  const handleSegmentChange = (rawValue: string) => {
    const nextManual: ClientSegmentKey | null =
      rawValue === "auto" ? null : (rawValue as ClientSegmentKey);

    setFeedback(null);
    startTransition(async () => {
      const result = await updateClientManualSegmentAction({
        clientId: profile.id,
        segmentoManual: nextManual,
      });

      if (!result.ok) {
        setFeedback({
          tone: "error",
          message: result.error,
        });
        return;
      }

      setSegment(result.segment);
      setFeedback({
        tone: "success",
        message: result.segment.isManual
          ? `Segmento fijado manualmente como «${result.segment.label}».`
          : `Segmento en modo automático («${result.segment.label}»).`,
      });
      router.refresh();
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 pb-12 sm:p-6">
      {/* Navegación superior */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={backHref}
          className="text-ink-muted hover:text-ink inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Volver a clientes</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {canAccessConfig && (
            <Link
              href="/dashboard/configuraciones/crm-clientes"
              className="text-primary-ink inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold hover:underline"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Configurar segmentos</span>
            </Link>
          )}
          {canOpenEdit && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="min-h-11"
              onClick={() => setIsEditOpen(true)}
            >
              <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Editar</span>
            </Button>
          )}
        </div>
      </div>

      {clientDetail && (
        <ClientAuditLine
          creadoPorNombre={clientDetail.creado_por?.nombre ?? null}
          creadoEnFormatted={clientDetail.creado_en_formatted}
          actualizadoPorNombre={clientDetail.actualizado_por?.nombre ?? null}
          actualizadoEnFormatted={clientDetail.actualizado_en_formatted}
          fueEditado={clientDetail.fue_editado}
        />
      )}

      {/* Feedback de guardado */}
      {feedback && (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          data-testid="client-segment-feedback"
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-semibold ${
            feedback.tone === "success"
              ? "border-success/40 bg-success-soft text-success-ink"
              : "border-danger/40 bg-danger-soft text-danger-ink"
          }`}
        >
          <div className="flex items-start gap-2">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Cerrar aviso"
            className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md opacity-80 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* CABECERA DE LA FICHA + SELECTOR DE SEGMENTO                       */}
      {/* ================================================================= */}
      <section className="border-line bg-surface-raised flex flex-col gap-4 rounded-lg border p-4 sm:p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-ink text-lg font-bold tracking-tight break-words sm:text-xl">
                {profile.displayName}
              </h1>
              <ClientSegmentBadge segment={segment} size="md" />
            </div>

            <div className="text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1">
                {profile.tipoPersona === "empresa" ? (
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {profile.tipoPersona === "empresa" ? "Empresa" : "Persona"}
                </span>
              </span>

              <span aria-hidden="true">·</span>

              <span>
                {profile.documentoNumero ? (
                  <>
                    <span className="text-ink font-semibold">
                      {profile.documentoTipoLabel ||
                        profile.documentoTipo ||
                        "Número de documento"}
                      :
                    </span>{" "}
                    <span className="font-mono">{profile.documentoNumero}</span>
                  </>
                ) : (
                  "Sin número de documento"
                )}
              </span>

              {profile.origenLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Origen: {profile.origenLabel}</span>
                </>
              )}
            </div>

            {profile.tipoPersona === "empresa" &&
              profile.razonSocial &&
              profile.razonSocial !== profile.displayName && (
                <p className="text-ink-muted text-xs">
                  Razón social: {profile.razonSocial}
                </p>
              )}
          </div>

          {/* Selector de segmento (Automático vs Manual) */}
          <div className="flex w-full flex-col gap-1 md:w-64 md:shrink-0">
            <label
              htmlFor="client-segment-select"
              className="text-ink-muted text-[11px] font-bold tracking-wide uppercase"
            >
              Segmento del cliente
            </label>
            <select
              id="client-segment-select"
              value={selectedSegmentValue}
              disabled={isPending}
              onChange={(e) => handleSegmentChange(e.target.value)}
              className="border-line bg-surface text-ink focus:border-primary min-h-11 w-full rounded-md border px-3 text-base font-medium outline-none disabled:opacity-60 sm:text-sm"
            >
              <option value="auto">
                Automático ({segment.automaticLabel})
              </option>
              {CLIENT_SEGMENT_KEYS.map((key) => (
                <option key={key} value={key}>
                  Manual: {profile.settings.umbrales_segmentos[key].nombre}
                </option>
              ))}
            </select>
            <span className="text-ink-muted text-[11px]">
              {segment.isManual
                ? `Asignado a mano · Cálculo automático: ${segment.automaticLabel}`
                : "Se recalcula automáticamente según sus compras y umbrales."}
            </span>
          </div>
        </div>

        {/* KPIs compactos (2x2 en 360px, 4 cols en desktop) */}
        <div className="border-line grid grid-cols-2 gap-3 border-t pt-4 sm:grid-cols-4">
          <div className="border-line bg-surface rounded-md border p-3">
            <p className="text-ink-muted text-[11px] font-semibold">
              Servicios / compras
            </p>
            <p className="text-ink mt-0.5 text-base font-bold tabular-nums">
              {profile.metrics.comprasCount}
            </p>
          </div>

          <div className="border-line bg-surface rounded-md border p-3">
            <p className="text-ink-muted text-[11px] font-semibold">
              Total comprado
            </p>
            <p className="text-ink mt-0.5 text-base font-bold tabular-nums">
              {formatCurrency(profile.metrics.montoTotal)}
            </p>
          </div>

          <div className="border-line bg-surface rounded-md border p-3">
            <p className="text-ink-muted text-[11px] font-semibold">
              Último servicio
            </p>
            <p className="text-ink mt-0.5 text-sm font-bold">
              {formatShortDate(profile.metrics.ultimoServicioEn)}
            </p>
            {profile.metrics.diasSinServicio !== null && (
              <p className="text-ink-muted text-[11px] tabular-nums">
                hace {profile.metrics.diasSinServicio} día(s)
              </p>
            )}
          </div>

          <div className="border-line bg-surface rounded-md border p-3">
            <p className="text-ink-muted text-[11px] font-semibold">
              Cotizaciones
            </p>
            <p className="text-ink mt-0.5 text-base font-bold tabular-nums">
              {profile.metrics.cotizacionesCount}
            </p>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* CUERPO: CONTACTOS + DIRECCIONES + CAMPOS | HISTORIAL              */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Columna izquierda: Contactos, direcciones, campos y notas */}
        <div className="flex flex-col gap-4 lg:col-span-5">
          {/* Teléfonos y correos */}
          <section className="border-line bg-surface-raised flex flex-col gap-4 rounded-lg border p-4 sm:p-5">
            <div>
              <h2 className="text-ink text-sm font-bold">Contactos</h2>
              <p className="text-ink-muted text-xs">
                Teléfonos y correos registrados para este cliente
              </p>
            </div>

            {/* Teléfonos */}
            <div className="space-y-2">
              <h3 className="text-ink-muted text-[11px] font-bold tracking-wider uppercase">
                Teléfonos
              </h3>
              {profile.telefonos.length === 0 ? (
                <p className="text-ink-muted text-xs">
                  Sin teléfonos registrados.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {profile.telefonos.map((tel) => {
                    const digits = toWhatsappDigits(tel.numero);
                    return (
                      <div
                        key={tel.id}
                        className="border-line bg-surface flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <a
                              href={`tel:${tel.numero}`}
                              className="text-ink hover:text-primary-ink inline-flex items-center gap-1.5 text-sm font-semibold"
                            >
                              <Phone
                                className="text-ink-muted h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="break-all">{tel.numero}</span>
                            </a>
                            <span className="text-ink-muted text-[11px]">
                              · {tel.tipoLabel}
                            </span>
                            {tel.esPrincipal && (
                              <span className="bg-primary-soft text-primary-ink rounded-sm px-1.5 py-0.5 text-[10px] font-bold">
                                Principal
                              </span>
                            )}
                          </div>
                          {tel.etiquetaContacto && (
                            <p className="text-ink-muted mt-0.5 text-[11px]">
                              {tel.etiquetaContacto}
                            </p>
                          )}
                        </div>

                        {digits.length >= 8 && (
                          <a
                            href={`https://wa.me/${digits}`}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Escribir por WhatsApp a ${tel.numero}`}
                            className="border-line bg-surface-raised hover:bg-success-soft hover:text-success-ink text-ink inline-flex min-h-9 items-center gap-1 rounded-md border px-2.5 text-xs font-semibold transition-colors"
                          >
                            <MessageCircle
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>WhatsApp</span>
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Correos */}
            <div className="border-line space-y-2 border-t pt-3">
              <h3 className="text-ink-muted text-[11px] font-bold tracking-wider uppercase">
                Correos electrónicos
              </h3>
              {profile.correos.length === 0 ? (
                <p className="text-ink-muted text-xs">
                  Sin correos registrados.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {profile.correos.map((mail) => (
                    <div
                      key={mail.id}
                      className="border-line bg-surface flex flex-col gap-0.5 rounded-md border px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={`mailto:${mail.correo}`}
                          className="text-ink hover:text-primary-ink inline-flex items-center gap-1.5 text-sm font-semibold break-all"
                        >
                          <Mail
                            className="text-ink-muted h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{mail.correo}</span>
                        </a>
                        <span className="text-ink-muted text-[11px]">
                          · {mail.tipoLabel}
                        </span>
                        {mail.esPrincipal && (
                          <span className="bg-primary-soft text-primary-ink rounded-sm px-1.5 py-0.5 text-[10px] font-bold">
                            Principal
                          </span>
                        )}
                      </div>
                      {mail.etiquetaContacto && (
                        <p className="text-ink-muted text-[11px]">
                          {mail.etiquetaContacto}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Direcciones */}
          <section className="border-line bg-surface-raised flex flex-col gap-3 rounded-lg border p-4 sm:p-5">
            <div>
              <h2 className="text-ink text-sm font-bold">
                Direcciones de atención
              </h2>
              <p className="text-ink-muted text-xs">
                Ubicaciones registradas para prestar servicios
              </p>
            </div>

            {profile.direcciones.length === 0 ? (
              <p className="text-ink-muted text-xs">
                Sin direcciones registradas.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {profile.direcciones.map((dir) => {
                  const ubigeo = [dir.distrito, dir.provincia, dir.departamento]
                    .filter(Boolean)
                    .join(", ");
                  return (
                    <div
                      key={dir.id}
                      className="border-line bg-surface flex flex-col gap-1 rounded-md border px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <MapPin
                          className="text-ink-muted h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-ink text-xs font-bold">
                          {dir.tipoLabel}
                        </span>
                        {dir.esPrincipal && (
                          <span className="bg-primary-soft text-primary-ink rounded-sm px-1.5 py-0.5 text-[10px] font-bold">
                            Principal
                          </span>
                        )}
                      </div>
                      <p className="text-ink text-sm break-words">
                        {dir.direccion}
                      </p>
                      {ubigeo && (
                        <p className="text-ink-muted text-xs">{ubigeo}</p>
                      )}
                      {dir.referencia && (
                        <p className="text-ink-muted text-xs">
                          Ref.: {dir.referencia}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Campos personalizados y notas */}
          {(profile.camposPersonalizados.length > 0 || profile.notas) && (
            <section className="border-line bg-surface-raised flex flex-col gap-3 rounded-lg border p-4 sm:p-5">
              {profile.camposPersonalizados.length > 0 && (
                <div className="space-y-2">
                  <h2 className="text-ink text-sm font-bold">
                    Campos personalizados
                  </h2>
                  <dl className="divide-line divide-y">
                    {profile.camposPersonalizados.map((field) => (
                      <div
                        key={field.codigo}
                        className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-xs"
                      >
                        <dt className="text-ink-muted font-medium">
                          {field.nombre}
                          {field.archivado ? " (histórico)" : ""}
                        </dt>
                        <dd className="text-ink font-semibold">
                          {formatCustomFieldValue(
                            field.valor,
                            field.tipo,
                            field.unidad,
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {profile.notas && (
                <div
                  className={
                    profile.camposPersonalizados.length > 0
                      ? "border-line space-y-1 border-t pt-3"
                      : "space-y-1"
                  }
                >
                  <h2 className="text-ink text-sm font-bold">Notas internas</h2>
                  <p className="text-ink-muted text-xs leading-relaxed whitespace-pre-wrap">
                    {profile.notas}
                  </p>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Columna derecha: Historial de órdenes, trabajos y cotizaciones */}
        <section className="border-line bg-surface-raised flex flex-col gap-4 rounded-lg border p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-ink text-sm font-bold">
                Historial de órdenes y trabajos
              </h2>
              <p className="text-ink-muted text-xs">
                Seguimiento de servicios y cotizaciones del cliente
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Tipo de historial del cliente"
              className="flex items-center gap-1.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={historyTab === "ordenes"}
                onClick={() => setHistoryTab("ordenes")}
                className={`min-h-9 cursor-pointer rounded-md border px-3 text-xs font-semibold transition-colors ${
                  historyTab === "ordenes"
                    ? "border-primary bg-primary-soft text-primary-ink font-bold"
                    : "border-line bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                Órdenes ({profile.ordenes.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={historyTab === "cotizaciones"}
                onClick={() => setHistoryTab("cotizaciones")}
                className={`min-h-9 cursor-pointer rounded-md border px-3 text-xs font-semibold transition-colors ${
                  historyTab === "cotizaciones"
                    ? "border-primary bg-primary-soft text-primary-ink font-bold"
                    : "border-line bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                Cotizaciones ({profile.cotizaciones.length})
              </button>
            </div>
          </div>

          {historyTab === "ordenes" ? (
            profile.ordenes.length === 0 ? (
              <div
                data-testid="client-history-empty"
                className="border-line bg-surface flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center"
              >
                <ClipboardList
                  className="text-ink-muted h-7 w-7"
                  aria-hidden="true"
                />
                <p className="text-ink text-sm font-bold">
                  Todavía no hay órdenes ni trabajos registrados
                </p>
                <p className="text-ink-muted max-w-sm text-xs leading-relaxed">
                  Cuando programes o completes servicios para{" "}
                  {profile.displayName}, aparecerán aquí junto con su estado y
                  monto.
                </p>
              </div>
            ) : (
              <div className="divide-line divide-y">
                {profile.ordenes.map((order) => (
                  <div
                    key={order.id}
                    className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-primary-ink font-mono text-xs font-bold">
                          {order.codigo}
                        </span>
                        <span className="border-line bg-surface text-ink rounded-sm border px-2 py-0.5 text-[11px] font-semibold capitalize">
                          {order.estado.replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="text-ink mt-1 text-sm font-semibold break-words">
                        {order.titulo}
                      </p>
                      <p className="text-ink-muted text-xs">
                        {formatShortDate(
                          order.completadoEn || order.fechaProgramada,
                        )}
                        {order.distrito ? ` · ${order.distrito}` : ""}
                      </p>
                    </div>
                    <div className="text-ink shrink-0 text-sm font-bold tabular-nums">
                      {formatCurrency(order.montoTotal, order.moneda)}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : profile.cotizaciones.length === 0 ? (
            <div className="border-line bg-surface flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-10 text-center">
              <FileText className="text-ink-muted h-7 w-7" aria-hidden="true" />
              <p className="text-ink text-sm font-bold">
                Todavía no hay cotizaciones registradas
              </p>
              <p className="text-ink-muted max-w-sm text-xs leading-relaxed">
                Las cotizaciones enviadas o aprobadas para este cliente se
                mostrarán en esta pestaña.
              </p>
            </div>
          ) : (
            <div className="divide-line divide-y">
              {profile.cotizaciones.map((quote) => (
                <div
                  key={quote.id}
                  className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-primary-ink font-mono text-xs font-bold">
                        {quote.codigo}
                      </span>
                      <span className="border-line bg-surface text-ink rounded-sm border px-2 py-0.5 text-[11px] font-semibold capitalize">
                        {quote.estado.replace(/_/g, " ")}
                      </span>
                    </div>
                    <p className="text-ink mt-1 text-sm font-semibold break-words">
                      {quote.titulo || "Cotización de servicio"}
                    </p>
                    <p className="text-ink-muted text-xs">
                      Emitida el {formatShortDate(quote.fechaEmision)}
                    </p>
                  </div>
                  <div className="text-ink shrink-0 text-sm font-bold tabular-nums">
                    {formatCurrency(quote.total, quote.moneda)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {canOpenEdit && empresaId && config && clientDetail && (
        <ClientFormModal
          isOpen={isEditOpen}
          onClose={() => setIsEditOpen(false)}
          empresaId={empresaId}
          config={config}
          client={clientDetail}
          onSaved={() => {
            setIsEditOpen(false);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
