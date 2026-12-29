"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  MinusCircle,
  RefreshCw,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import {
  CLIENT_IMPORT_TEMPLATE_COLUMNS,
  buildClientImportErrorsCsv,
  buildClientImportTemplateCsv,
  buildClientImportTemplateXlsx,
  parseClientImportFile,
  type ClientConfigCatalog,
  type ClientImportConfirmResult,
  type ClientImportDuplicateStrategy,
  type ClientImportPreviewResult,
  type ClientImportPreviewRow,
  type ClientImportRawRow,
} from "@vittkly/shared";
import { Button } from "@/components/ui/Button";
import {
  confirmClientImportAction,
  previewClientImportAction,
} from "../actions/client-import.actions";

export interface ClientImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
  config?: ClientConfigCatalog;
}

type ImportStep = 1 | 2 | 3;
type PreviewFilterTab = "all" | "create" | "duplicate" | "error";

const EXPECTED_COLUMNS_HINT =
  "Tipo, Nombres, Apellidos, Razón social, Nombre comercial, Tipo/Número de documento, Teléfono principal (+ contacto y Teléfono 2), Correo (+ contacto), Dirección (Departamento, Provincia, Distrito, Referencia, Anillo de cobertura, Enlace Google Maps), Origen, Segmento y Notas";

function triggerBrowserDownload(
  content: BlobPart,
  mimeType: string,
  fileName: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getDuplicateReasonText(row: ClientImportPreviewRow): string {
  const fieldLabel =
    row.duplicateReason === "documento" ? "documento" : "teléfono";
  const target = row.existingClientName || "un cliente existente";
  if (row.duplicateScope === "file") {
    return `Duplicado en el archivo por ${fieldLabel} con ${target}.`;
  }
  return `Coincide por ${fieldLabel} con ${target}.`;
}

export function ClientImportModal({
  isOpen,
  onClose,
  onImported,
  config,
}: ClientImportModalProps) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<ImportStep>(1);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [rawRows, setRawRows] = useState<ClientImportRawRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [preview, setPreview] = useState<ClientImportPreviewResult | null>(
    null,
  );
  const [previewTab, setPreviewTab] = useState<PreviewFilterTab>("all");
  const [duplicateStrategy, setDuplicateStrategy] =
    useState<ClientImportDuplicateStrategy>("skip");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmResult, setConfirmResult] =
    useState<ClientImportConfirmResult | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const resetState = () => {
    setStep(1);
    setSelectedFileName(null);
    setRawRows([]);
    setParseError(null);
    setIsAnalyzing(false);
    setIsDragging(false);
    setPreview(null);
    setPreviewTab("all");
    setDuplicateStrategy("skip");
    setIsSubmitting(false);
    setSubmitError(null);
    setConfirmResult(null);
    setShowDiscardConfirm(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    titleRef.current?.focus();
  }, [isOpen, step]);

  const requestClose = () => {
    if (isSubmitting) return;
    if (step === 2 && preview) {
      setShowDiscardConfirm(true);
      return;
    }
    if (step === 3 && confirmResult) {
      resetState();
      onImported();
      return;
    }
    resetState();
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (isSubmitting) return;
        if (step === 2 && preview) {
          setShowDiscardConfirm(true);
        } else if (step === 3 && confirmResult) {
          resetState();
          onImported();
        } else {
          resetState();
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, step, preview, confirmResult, onClose, onImported]);

  const filteredPreviewRows = useMemo(() => {
    if (!preview) return [];
    if (previewTab === "all") return preview.rows;
    return preview.rows.filter((r) => r.status === previewTab);
  }, [preview, previewTab]);

  const previewErrorRows = useMemo(
    () => (preview ? preview.rows.filter((r) => r.status === "error") : []),
    [preview],
  );

  const dbDuplicatesCount = useMemo(
    () =>
      preview
        ? preview.rows.filter(
            (r) => r.status === "duplicate" && r.duplicateScope === "database",
          ).length
        : 0,
    [preview],
  );

  const fileDuplicatesCount = useMemo(
    () =>
      preview
        ? preview.rows.filter(
            (r) => r.status === "duplicate" && r.duplicateScope === "file",
          ).length
        : 0,
    [preview],
  );

  const plannedCounts = useMemo(() => {
    if (!preview) {
      return { toCreate: 0, toUpdate: 0, toSkip: 0, totalActionable: 0 };
    }
    const toCreate = preview.summary.toCreate;
    const toUpdate = duplicateStrategy === "update" ? dbDuplicatesCount : 0;
    const toSkip =
      duplicateStrategy === "update"
        ? fileDuplicatesCount
        : preview.summary.duplicates;
    return {
      toCreate,
      toUpdate,
      toSkip,
      totalActionable: toCreate + toUpdate,
    };
  }, [preview, duplicateStrategy, dbDuplicatesCount, fileDuplicatesCount]);

  const activeCustomFields = useMemo(
    () =>
      (config?.campos_personalizados ?? []).filter(
        (field) => field.activo !== false,
      ),
    [config],
  );

  if (!isOpen) return null;

  const handleDownloadXlsxTemplate = () => {
    const bytes = buildClientImportTemplateXlsx({ config });
    triggerBrowserDownload(
      bytes as unknown as BlobPart,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "plantilla-clientes-vittkly.xlsx",
    );
  };

  const handleDownloadCsvTemplate = () => {
    const csv = buildClientImportTemplateCsv(config);
    triggerBrowserDownload(
      csv,
      "text/csv;charset=utf-8",
      "plantilla-clientes-vittkly.csv",
    );
  };

  const handleDownloadErrorsCsv = (
    rowsToExport: ReadonlyArray<{
      rowNumber: number;
      raw: ClientImportRawRow;
      errors: string[];
    }>,
  ) => {
    if (rowsToExport.length === 0) return;
    const csv = buildClientImportErrorsCsv(rowsToExport, config);
    triggerBrowserDownload(
      csv,
      "text/csv;charset=utf-8",
      "clientes-filas-con-error.csv",
    );
  };

  const processSelectedFile = async (file: File) => {
    setParseError(null);
    setSubmitError(null);
    setSelectedFileName(file.name);
    setIsAnalyzing(true);

    try {
      const buffer = await file.arrayBuffer();
      const parsed = await parseClientImportFile(buffer, file.name);

      if (!parsed.ok) {
        setRawRows([]);
        setPreview(null);
        setParseError(parsed.error);
        return;
      }

      setRawRows(parsed.rows);

      const previewRes = await previewClientImportAction(parsed.rows);
      if (!previewRes.ok) {
        setPreview(null);
        setParseError(previewRes.error);
        return;
      }

      setPreview(previewRes.data);
      setPreviewTab("all");
      setStep(2);
    } catch (err) {
      setPreview(null);
      setParseError(
        err instanceof Error
          ? err.message
          : "No pudimos analizar el archivo seleccionado.",
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFileInputChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    void processSelectedFile(file);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    void processSelectedFile(file);
  };

  const handleConfirmImport = async () => {
    if (isSubmitting || plannedCounts.totalActionable === 0) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setStep(3);

    try {
      const result = await confirmClientImportAction({
        rows: rawRows,
        duplicateStrategy,
      });

      if (!result.ok) {
        setSubmitError(result.error);
        setStep(2);
        return;
      }

      setConfirmResult(result.data);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Ocurrió un error inesperado durante la importación.",
      );
      setStep(2);
    } finally {
      setIsSubmitting(false);
    }
  };

  const steps: Array<{ num: ImportStep; label: string }> = [
    { num: 1, label: "1. Subir" },
    { num: 2, label: "2. Revisar" },
    { num: 3, label: "3. Resultado" },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          requestClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="client-import-modal"
        className="border-line bg-surface-raised fixed inset-0 flex flex-col overflow-hidden sm:static sm:max-h-[90dvh] sm:w-full sm:max-w-3xl sm:rounded-lg sm:border sm:shadow-2xl"
      >
        {/* Sticky Header */}
        <header className="border-line bg-surface-raised flex shrink-0 flex-col gap-3 border-b px-4 py-3.5 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2
                id={titleId}
                ref={titleRef}
                tabIndex={-1}
                className="text-ink text-base font-extrabold tracking-tight outline-none sm:text-lg"
              >
                Importar clientes desde Excel
              </h2>
              <p className="text-ink-muted mt-0.5 text-xs">
                Revisa tu archivo antes de guardar. No se creará ningún cliente
                hasta que confirmes.
              </p>
            </div>
            <button
              type="button"
              onClick={requestClose}
              disabled={isSubmitting}
              aria-label="Cerrar importador de clientes"
              className="text-ink-muted hover:bg-surface-sunken hover:text-ink focus-visible:outline-focus inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* 3-Step Stepper */}
          <nav aria-label="Pasos de importación">
            <ol className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
              {steps.map((item) => {
                const isActive = step === item.num;
                const isCompleted = step > item.num;
                return (
                  <li
                    key={item.num}
                    aria-current={isActive ? "step" : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 ${
                      isActive
                        ? "bg-primary text-on-primary"
                        : isCompleted
                          ? "bg-success-soft text-success-ink"
                          : "bg-surface-sunken text-ink-muted"
                    }`}
                  >
                    {isCompleted && (
                      <CheckCircle2
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    )}
                    <span>{item.label}</span>
                  </li>
                );
              })}
            </ol>
          </nav>

          {showDiscardConfirm && (
            <div
              role="alert"
              className="border-warning/40 bg-warning-soft text-warning-ink flex flex-col gap-2 rounded-md border p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
            >
              <span className="font-semibold">
                Tienes una vista previa lista. ¿Seguro que quieres salir sin
                importar?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(false)}
                  className="border-line bg-surface-raised text-ink min-h-9 cursor-pointer rounded-md border px-3 text-xs font-bold"
                >
                  Seguir revisando
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetState();
                    onClose();
                  }}
                  className="bg-danger text-on-danger min-h-9 cursor-pointer rounded-md px-3 text-xs font-bold"
                >
                  Descartar y cerrar
                </button>
              </div>
            </div>
          )}
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
          {/* STEP 1: SUBIR ARCHIVO */}
          {step === 1 && (
            <div className="flex flex-col gap-4">
              {/* Template Card */}
              <div className="border-line bg-surface flex flex-col gap-3 rounded-lg border p-3.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5">
                    <div className="bg-primary-soft text-primary-ink flex h-10 w-10 shrink-0 items-center justify-center rounded-md">
                      <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-ink text-sm font-bold">
                        1. Descarga la plantilla de clientes
                      </p>
                      <p className="text-ink-muted mt-0.5 text-xs leading-relaxed">
                        Incluye ejemplos de Persona y Empresa con las columnas
                        listas para llenar.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadXlsxTemplate}
                      className="border-line bg-surface-raised hover:bg-surface-sunken text-ink focus-visible:outline-focus inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-bold transition-colors focus-visible:outline-2 sm:flex-initial"
                    >
                      <Download
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Descargar plantilla (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCsvTemplate}
                      className="border-line bg-surface-raised hover:bg-surface-sunken text-ink-muted hover:text-ink focus-visible:outline-focus inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-2"
                    >
                      <span>.csv</span>
                    </button>
                  </div>
                </div>

                <p className="text-ink-muted border-line border-t pt-2.5 text-[11px] leading-relaxed">
                  <span className="text-ink font-semibold">
                    Incluye {CLIENT_IMPORT_TEMPLATE_COLUMNS.length} columnas
                    base
                    {activeCustomFields.length > 0
                      ? ` y ${activeCustomFields.length} campo(s) personalizado(s) activo(s)`
                      : ""}
                    :
                  </span>{" "}
                  {EXPECTED_COLUMNS_HINT}. En Excel incluye listas desplegables
                  automáticas según tu configuración de CRM &amp; Clientes.
                  Obligatorios: Nombres (o Razón social para empresas).
                </p>
              </div>

              {/* Dropzone / File Picker */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                  isDragging
                    ? "border-primary bg-primary-soft/40"
                    : "border-line-strong hover:border-primary bg-surface"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileInputChange}
                  aria-label="Seleccionar archivo Excel o CSV"
                  data-testid="client-import-file-input"
                  className="sr-only"
                />

                {isAnalyzing ? (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <Loader2
                      className="text-primary h-8 w-8 animate-spin"
                      aria-hidden="true"
                    />
                    <p className="text-ink text-sm font-bold">
                      Analizando «{selectedFileName}»...
                    </p>
                    <p className="text-ink-muted text-xs">
                      Validando formatos y detectando duplicados sin guardar
                      cambios.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="bg-surface-sunken text-ink-muted flex h-12 w-12 items-center justify-center rounded-full">
                      <Upload className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <p className="text-ink text-sm font-bold">
                        2. Sube tu archivo Excel (.xlsx) o CSV (.csv)
                      </p>
                      <p className="text-ink-muted text-xs">
                        Arrastra el archivo aquí o selecciona uno desde tu
                        equipo (máx. 2,000 filas).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        className="min-h-11"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          {selectedFileName
                            ? "Cambiar archivo"
                            : "Seleccionar archivo"}
                        </span>
                      </Button>
                    </div>
                    {selectedFileName && !parseError && (
                      <p className="text-ink-muted text-xs font-medium">
                        Archivo seleccionado: {selectedFileName} (
                        {rawRows.length} filas)
                      </p>
                    )}
                  </>
                )}
              </div>

              {parseError && (
                <div
                  role="alert"
                  data-testid="client-import-parse-error"
                  className="border-danger/40 bg-danger-soft text-danger-ink flex items-start gap-2.5 rounded-lg border p-3.5 text-xs font-semibold"
                >
                  <XCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{parseError}</span>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: VISTA PREVIA */}
          {step === 2 && preview && (
            <div className="flex flex-col gap-4">
              {/* File info bar */}
              <div className="border-line bg-surface flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs">
                <span className="text-ink font-semibold break-all">
                  Archivo: {selectedFileName} · {preview.summary.total}{" "}
                  {preview.summary.total === 1 ? "fila" : "filas"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setParseError(null);
                    setSubmitError(null);
                  }}
                  className="text-primary-ink cursor-pointer text-xs font-bold hover:underline"
                >
                  Cambiar archivo
                </button>
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="border-danger/40 bg-danger-soft text-danger-ink flex items-start gap-2 rounded-lg border p-3 text-xs font-semibold"
                >
                  <XCircle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{submitError}</span>
                </div>
              )}

              {/* 3 Interactive KPI Cards */}
              <div
                className="grid grid-cols-3 gap-2"
                data-testid="import-preview-kpis"
              >
                <button
                  type="button"
                  aria-pressed={previewTab === "create"}
                  onClick={() =>
                    setPreviewTab((prev) =>
                      prev === "create" ? "all" : "create",
                    )
                  }
                  className={`border-success/40 bg-success-soft text-success-ink focus-visible:outline-focus flex min-h-16 cursor-pointer flex-col items-start justify-between rounded-lg border p-2.5 text-left transition-all focus-visible:outline-2 sm:p-3 ${
                    previewTab === "create"
                      ? "ring-primary ring-2 ring-offset-1"
                      : ""
                  }`}
                >
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase">
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Nuevos</span>
                  </span>
                  <span className="text-lg font-extrabold tabular-nums sm:text-xl">
                    {preview.summary.toCreate}
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={previewTab === "duplicate"}
                  onClick={() =>
                    setPreviewTab((prev) =>
                      prev === "duplicate" ? "all" : "duplicate",
                    )
                  }
                  className={`border-warning/40 bg-warning-soft text-warning-ink focus-visible:outline-focus flex min-h-16 cursor-pointer flex-col items-start justify-between rounded-lg border p-2.5 text-left transition-all focus-visible:outline-2 sm:p-3 ${
                    previewTab === "duplicate"
                      ? "ring-primary ring-2 ring-offset-1"
                      : ""
                  }`}
                >
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase">
                    <AlertTriangle
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Duplicados</span>
                  </span>
                  <span className="text-lg font-extrabold tabular-nums sm:text-xl">
                    {preview.summary.duplicates}
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={previewTab === "error"}
                  onClick={() =>
                    setPreviewTab((prev) =>
                      prev === "error" ? "all" : "error",
                    )
                  }
                  className={`border-danger/40 bg-danger-soft text-danger-ink focus-visible:outline-focus flex min-h-16 cursor-pointer flex-col items-start justify-between rounded-lg border p-2.5 text-left transition-all focus-visible:outline-2 sm:p-3 ${
                    previewTab === "error"
                      ? "ring-primary ring-2 ring-offset-1"
                      : ""
                  }`}
                >
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase">
                    <XCircle
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Con errores</span>
                  </span>
                  <span className="text-lg font-extrabold tabular-nums sm:text-xl">
                    {preview.summary.withErrors}
                  </span>
                </button>
              </div>

              {/* Duplicate Strategy Selector */}
              {preview.summary.duplicates > 0 && (
                <div className="border-line bg-surface flex flex-col gap-2 rounded-lg border p-3">
                  <p className="text-ink text-xs font-bold">
                    ¿Qué hacemos con los {preview.summary.duplicates}{" "}
                    {preview.summary.duplicates === 1
                      ? "cliente duplicado"
                      : "clientes duplicados"}
                    ?
                  </p>
                  <div
                    role="radiogroup"
                    aria-label="Acción para clientes duplicados"
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={duplicateStrategy === "skip"}
                      onClick={() => setDuplicateStrategy("skip")}
                      className={`focus-visible:outline-focus flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-3 text-xs font-bold transition-colors focus-visible:outline-2 ${
                        duplicateStrategy === "skip"
                          ? "border-primary bg-primary-soft text-primary-ink"
                          : "border-line bg-surface-raised text-ink hover:bg-surface-sunken"
                      }`}
                    >
                      Saltar duplicados
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={duplicateStrategy === "update"}
                      onClick={() => setDuplicateStrategy("update")}
                      className={`focus-visible:outline-focus flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-3 text-xs font-bold transition-colors focus-visible:outline-2 ${
                        duplicateStrategy === "update"
                          ? "border-primary bg-primary-soft text-primary-ink"
                          : "border-line bg-surface-raised text-ink hover:bg-surface-sunken"
                      }`}
                    >
                      Actualizar existentes
                    </button>
                  </div>
                </div>
              )}

              {/* Filter Tabs + Download Error Rows */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div
                  role="tablist"
                  aria-label="Filtrar filas de vista previa"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {(
                    [
                      {
                        key: "all",
                        label: `Todas (${preview.summary.total})`,
                      },
                      {
                        key: "create",
                        label: `Nuevos (${preview.summary.toCreate})`,
                      },
                      {
                        key: "duplicate",
                        label: `Duplicados (${preview.summary.duplicates})`,
                      },
                      {
                        key: "error",
                        label: `Errores (${preview.summary.withErrors})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={previewTab === tab.key}
                      onClick={() => setPreviewTab(tab.key)}
                      className={`min-h-9 cursor-pointer rounded-md border px-2.5 text-xs font-semibold transition-colors ${
                        previewTab === tab.key
                          ? "border-primary bg-primary-soft text-primary-ink font-bold"
                          : "border-line bg-surface text-ink-muted hover:text-ink"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {previewErrorRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleDownloadErrorsCsv(previewErrorRows)}
                    className="border-danger/40 bg-danger-soft text-danger-ink focus-visible:outline-focus inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-bold transition-opacity hover:opacity-90 focus-visible:outline-2"
                  >
                    <Download
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Descargar filas con error (.csv)</span>
                  </button>
                )}
              </div>

              {/* Row List: Desktop Table + Mobile Cards */}
              {filteredPreviewRows.length === 0 ? (
                <p className="border-line bg-surface text-ink-muted rounded-lg border border-dashed p-6 text-center text-xs">
                  No hay filas en esta categoría.
                </p>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="border-line hidden max-h-72 overflow-y-auto rounded-lg border md:block">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="bg-surface-sunken text-ink-muted sticky top-0 z-10 text-[11px] font-bold tracking-wider uppercase">
                        <tr>
                          <th scope="col" className="px-3 py-2.5">
                            Fila
                          </th>
                          <th scope="col" className="px-3 py-2.5">
                            Cliente
                          </th>
                          <th scope="col" className="px-3 py-2.5">
                            Documento / Teléfono
                          </th>
                          <th scope="col" className="px-3 py-2.5">
                            Estado
                          </th>
                          <th scope="col" className="px-3 py-2.5">
                            Detalle
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-line divide-y">
                        {filteredPreviewRows.map((row) => (
                          <tr
                            key={row.rowNumber}
                            className="bg-surface-raised hover:bg-surface/60"
                          >
                            <td className="text-ink-muted px-3 py-2.5 font-mono tabular-nums">
                              #{row.rowNumber}
                            </td>
                            <td className="text-ink px-3 py-2.5 font-bold">
                              {row.displayName}
                            </td>
                            <td className="text-ink-muted px-3 py-2.5 font-mono">
                              {[
                                row.normalized?.documento_numero ||
                                  row.raw.documento_numero,
                                row.normalized?.telefono || row.raw.telefono,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "—"}
                            </td>
                            <td className="px-3 py-2.5">
                              {row.status === "create" && (
                                <span className="bg-success-soft text-success-ink inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-bold">
                                  <CheckCircle2
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Nuevo
                                </span>
                              )}
                              {row.status === "duplicate" && (
                                <span className="bg-warning-soft text-warning-ink inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-bold">
                                  <AlertTriangle
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Duplicado
                                </span>
                              )}
                              {row.status === "error" && (
                                <span className="bg-danger-soft text-danger-ink inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-bold">
                                  <XCircle
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Error
                                </span>
                              )}
                            </td>
                            <td className="text-ink-muted px-3 py-2.5">
                              {row.status === "create" &&
                                "Listo para crear cliente."}
                              {row.status === "duplicate" &&
                                getDuplicateReasonText(row)}
                              {row.status === "error" && (
                                <span className="text-danger-ink font-medium">
                                  {row.errors.join(" ")}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards (< 768px, 360px-safe) */}
                  <ul className="flex flex-col gap-2.5 md:hidden">
                    {filteredPreviewRows.map((row) => (
                      <li
                        key={row.rowNumber}
                        className="border-line bg-surface flex flex-col gap-1.5 rounded-lg border p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-ink-muted font-mono text-[11px] tabular-nums">
                              Fila #{row.rowNumber}
                            </span>
                            <p className="text-ink text-sm font-bold break-words">
                              {row.displayName}
                            </p>
                          </div>
                          {row.status === "create" && (
                            <span className="bg-success-soft text-success-ink inline-flex shrink-0 items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-bold">
                              <CheckCircle2
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              Nuevo
                            </span>
                          )}
                          {row.status === "duplicate" && (
                            <span className="bg-warning-soft text-warning-ink inline-flex shrink-0 items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-bold">
                              <AlertTriangle
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              Duplicado
                            </span>
                          )}
                          {row.status === "error" && (
                            <span className="bg-danger-soft text-danger-ink inline-flex shrink-0 items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-bold">
                              <XCircle className="h-3 w-3" aria-hidden="true" />
                              Error
                            </span>
                          )}
                        </div>

                        {(row.raw.documento_numero || row.raw.telefono) && (
                          <p className="text-ink-muted font-mono text-xs">
                            {[
                              row.normalized?.documento_numero ||
                                row.raw.documento_numero,
                              row.normalized?.telefono || row.raw.telefono,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}

                        {row.status === "duplicate" && (
                          <p className="text-warning-ink text-xs font-medium">
                            {getDuplicateReasonText(row)}
                          </p>
                        )}
                        {row.status === "error" && (
                          <p className="text-danger-ink text-xs font-medium">
                            {row.errors.join(" ")}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {/* STEP 3: RESULTADO */}
          {step === 3 && (
            <div className="flex flex-col gap-4 py-2">
              {isSubmitting ? (
                <div
                  role="status"
                  className="border-line bg-surface flex flex-col items-center gap-3 rounded-lg border p-8 text-center"
                >
                  <Loader2
                    className="text-primary h-9 w-9 animate-spin"
                    aria-hidden="true"
                  />
                  <p className="text-ink text-sm font-bold">
                    Importando clientes...
                  </p>
                  <p className="text-ink-muted text-xs">
                    Por favor no cierres esta ventana mientras guardamos tus
                    clientes y recalculamos los segmentos.
                  </p>
                </div>
              ) : confirmResult ? (
                <>
                  <div className="border-success/40 bg-success-soft text-success-ink flex items-start gap-3 rounded-lg border p-4">
                    <CheckCircle2
                      className="mt-0.5 h-5 w-5 shrink-0"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-sm font-extrabold">
                        Importación completada
                      </p>
                      <p className="mt-0.5 text-xs">
                        Tus clientes ya están disponibles en el directorio y sus
                        segmentos han sido actualizados.
                      </p>
                    </div>
                  </div>

                  <div
                    className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                    data-testid="import-result-summary"
                  >
                    <div className="border-success/40 bg-success-soft text-success-ink flex flex-col gap-1 rounded-lg border p-3">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase">
                        <CheckCircle2
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        Creados
                      </span>
                      <span className="text-xl font-extrabold tabular-nums">
                        {confirmResult.createdCount}
                      </span>
                    </div>

                    <div className="border-primary/40 bg-primary-soft text-primary-ink flex flex-col gap-1 rounded-lg border p-3">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase">
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Actualizados
                      </span>
                      <span className="text-xl font-extrabold tabular-nums">
                        {confirmResult.updatedCount}
                      </span>
                    </div>

                    <div className="border-warning/40 bg-warning-soft text-warning-ink flex flex-col gap-1 rounded-lg border p-3">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase">
                        <MinusCircle
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        Omitidos
                      </span>
                      <span className="text-xl font-extrabold tabular-nums">
                        {confirmResult.skippedCount}
                      </span>
                    </div>

                    <div className="border-danger/40 bg-danger-soft text-danger-ink flex flex-col gap-1 rounded-lg border p-3">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase">
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Errores
                      </span>
                      <span className="text-xl font-extrabold tabular-nums">
                        {confirmResult.failedRows.length}
                      </span>
                    </div>
                  </div>

                  {confirmResult.failedRows.length > 0 && (
                    <div className="border-danger/40 bg-surface flex flex-col gap-2.5 rounded-lg border p-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-danger-ink text-xs font-semibold">
                        {confirmResult.failedRows.length}{" "}
                        {confirmResult.failedRows.length === 1
                          ? "fila no pudo importarse"
                          : "filas no pudieron importarse"}
                        . Descárgalas para corregirlas y subirlas de nuevo.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          handleDownloadErrorsCsv(confirmResult.failedRows)
                        }
                        className="border-danger/40 bg-danger-soft text-danger-ink inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-bold"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        <span>Descargar filas con error (.csv)</span>
                      </button>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <footer className="border-line bg-surface-raised flex shrink-0 flex-col-reverse gap-2 border-t p-4 sm:flex-row sm:items-center sm:justify-between">
          {step === 1 && (
            <>
              <span className="text-ink-muted text-center text-xs sm:text-left">
                Nada se guarda hasta el paso 2.
              </span>
              <button
                type="button"
                onClick={requestClose}
                className="border-line bg-surface hover:bg-surface-sunken text-ink min-h-11 cursor-pointer rounded-md border px-4 text-xs font-bold"
              >
                Cancelar
              </button>
            </>
          )}

          {step === 2 && preview && (
            <>
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setSubmitError(null);
                  }}
                  className="border-line bg-surface hover:bg-surface-sunken text-ink inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3.5 text-xs font-bold"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Volver</span>
                </button>
                <p
                  data-testid="import-confirmation-summary"
                  className="text-ink-muted text-center text-xs font-semibold sm:text-left"
                >
                  Se crearán {plannedCounts.toCreate}, se actualizarán{" "}
                  {plannedCounts.toUpdate}, se omitirán {plannedCounts.toSkip}.
                </p>
              </div>

              <Button
                type="button"
                variant="primary"
                className="min-h-11 w-full sm:w-auto"
                disabled={plannedCounts.totalActionable === 0 || isSubmitting}
                onClick={handleConfirmImport}
              >
                <span>
                  Confirmar importación ({plannedCounts.totalActionable})
                </span>
              </Button>
            </>
          )}

          {step === 3 && (
            <>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={resetState}
                className="border-line bg-surface hover:bg-surface-sunken text-ink min-h-11 cursor-pointer rounded-md border px-4 text-xs font-bold disabled:opacity-40"
              >
                Importar otro archivo
              </button>
              <Button
                type="button"
                variant="primary"
                className="min-h-11 w-full sm:w-auto"
                disabled={isSubmitting}
                onClick={() => {
                  resetState();
                  onImported();
                }}
              >
                <span>Ver clientes</span>
              </Button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
