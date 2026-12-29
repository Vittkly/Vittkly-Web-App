import "server-only";

import {
  DEFAULT_ANILLOS_COBERTURA,
  normalizeClientDocument,
  normalizeCoverageRings,
  normalizePhoneDigits,
  resolveCoverageRingForDistrict,
  validateClientImportRow,
  type ClientConfigCatalog,
  type ClientCoverageRing,
  type ClientImportConfirmResult,
  type ClientImportDuplicateStrategy,
  type ClientImportPreviewResult,
  type ClientImportPreviewRow,
  type ClientImportRawRow,
} from "@vittkly/shared";
import type { Database, Json } from "@vittkly/db-types";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { getClientsConfig } from "./clients.repository";
import { recalculateCompanyClientSegments } from "./clients-profile.repository";

interface ExistingClientMatch {
  id: string;
  displayName: string;
}

type SupabaseServerClient = Awaited<ReturnType<typeof createServerClient>>;

function resolveCompanyCoverageRings(
  config: ClientConfigCatalog,
): readonly ClientCoverageRing[] {
  if (
    Array.isArray(config.anillos_cobertura) &&
    config.anillos_cobertura.length > 0
  ) {
    return normalizeCoverageRings(
      config.anillos_cobertura,
      DEFAULT_ANILLOS_COBERTURA,
    );
  }
  return DEFAULT_ANILLOS_COBERTURA;
}

function resolveImportedAddressRing(
  distrito: string | null | undefined,
  rings: readonly ClientCoverageRing[],
): string | null {
  const clean = (distrito ?? "").trim();
  if (!clean) return null;
  const resolved = resolveCoverageRingForDistrict(clean, rings);
  return resolved.matchedRing?.nombre ?? null;
}

async function runClientImportPreview(
  supabase: SupabaseServerClient,
  empresaId: string,
  rows: ClientImportRawRow[],
): Promise<{
  preview: ClientImportPreviewResult;
  config: ClientConfigCatalog;
}> {
  const [config, existingClientsRes, existingPhonesRes] = await Promise.all([
    getClientsConfig(empresaId),
    supabase
      .from("clientes")
      .select("id, nombre_completo, documento_numero_normalizado, telefono")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null),
    supabase
      .from("cliente_telefonos")
      .select("cliente_id, numero_digitos")
      .eq("empresa_id", empresaId)
      .is("eliminado_en", null),
  ]);

  const byDoc = new Map<string, ExistingClientMatch>();
  const byPhone = new Map<string, ExistingClientMatch>();
  const clientNameById = new Map<string, string>();

  for (const c of existingClientsRes.error
    ? []
    : (existingClientsRes.data ?? [])) {
    const displayName = c.nombre_completo?.trim() || "Cliente sin nombre";
    clientNameById.set(c.id, displayName);

    const docNorm = normalizeClientDocument(c.documento_numero_normalizado);
    if (docNorm && !byDoc.has(docNorm)) {
      byDoc.set(docNorm, { id: c.id, displayName });
    }

    const phoneDigits = normalizePhoneDigits(c.telefono);
    if (phoneDigits.length >= 6 && !byPhone.has(phoneDigits)) {
      byPhone.set(phoneDigits, { id: c.id, displayName });
    }
  }

  for (const p of existingPhonesRes.error
    ? []
    : (existingPhonesRes.data ?? [])) {
    const digits = normalizePhoneDigits(p.numero_digitos);
    const displayName = clientNameById.get(p.cliente_id);
    if (digits.length >= 6 && displayName && !byPhone.has(digits)) {
      byPhone.set(digits, { id: p.cliente_id, displayName });
    }
  }

  const seenDocsInFile = new Map<
    string,
    { rowNumber: number; displayName: string }
  >();
  const seenPhonesInFile = new Map<
    string,
    { rowNumber: number; displayName: string }
  >();

  const previewRows: ClientImportPreviewRow[] = [];
  let toCreate = 0;
  let duplicates = 0;
  let withErrors = 0;

  for (const raw of rows) {
    const validation = validateClientImportRow(raw, config);
    if (!validation.valid || !validation.normalized) {
      withErrors += 1;
      previewRows.push({
        rowNumber: raw.rowNumber,
        status: "error",
        displayName: validation.displayName,
        raw,
        normalized: null,
        errors: validation.errors,
      });
      continue;
    }

    const norm = validation.normalized;

    // 1. Duplicado contra BD por documento
    if (norm.documento_numero_normalizado) {
      const dbDocMatch = byDoc.get(norm.documento_numero_normalizado);
      if (dbDocMatch) {
        duplicates += 1;
        previewRows.push({
          rowNumber: raw.rowNumber,
          status: "duplicate",
          displayName: norm.displayName,
          raw,
          normalized: norm,
          errors: [],
          duplicateReason: "documento",
          duplicateScope: "database",
          existingClientId: dbDocMatch.id,
          existingClientName: dbDocMatch.displayName,
        });
        continue;
      }
    }

    // 2. Duplicado contra BD por teléfono
    if (norm.telefono_digitos) {
      const dbPhoneMatch = byPhone.get(norm.telefono_digitos);
      if (dbPhoneMatch) {
        duplicates += 1;
        previewRows.push({
          rowNumber: raw.rowNumber,
          status: "duplicate",
          displayName: norm.displayName,
          raw,
          normalized: norm,
          errors: [],
          duplicateReason: "telefono",
          duplicateScope: "database",
          existingClientId: dbPhoneMatch.id,
          existingClientName: dbPhoneMatch.displayName,
        });
        continue;
      }
    }

    // 3. Duplicado dentro del mismo archivo (documento o teléfono)
    if (
      norm.documento_numero_normalizado &&
      seenDocsInFile.has(norm.documento_numero_normalizado)
    ) {
      const earlier = seenDocsInFile.get(norm.documento_numero_normalizado)!;
      duplicates += 1;
      previewRows.push({
        rowNumber: raw.rowNumber,
        status: "duplicate",
        displayName: norm.displayName,
        raw,
        normalized: norm,
        errors: [],
        duplicateReason: "documento",
        duplicateScope: "file",
        existingClientName: `${earlier.displayName} (fila ${earlier.rowNumber})`,
      });
      continue;
    }

    if (norm.telefono_digitos && seenPhonesInFile.has(norm.telefono_digitos)) {
      const earlier = seenPhonesInFile.get(norm.telefono_digitos)!;
      duplicates += 1;
      previewRows.push({
        rowNumber: raw.rowNumber,
        status: "duplicate",
        displayName: norm.displayName,
        raw,
        normalized: norm,
        errors: [],
        duplicateReason: "telefono",
        duplicateScope: "file",
        existingClientName: `${earlier.displayName} (fila ${earlier.rowNumber})`,
      });
      continue;
    }

    if (norm.documento_numero_normalizado) {
      seenDocsInFile.set(norm.documento_numero_normalizado, {
        rowNumber: raw.rowNumber,
        displayName: norm.displayName,
      });
    }
    if (norm.telefono_digitos) {
      seenPhonesInFile.set(norm.telefono_digitos, {
        rowNumber: raw.rowNumber,
        displayName: norm.displayName,
      });
    }

    toCreate += 1;
    previewRows.push({
      rowNumber: raw.rowNumber,
      status: "create",
      displayName: norm.displayName,
      raw,
      normalized: norm,
      errors: [],
    });
  }

  return {
    preview: {
      summary: {
        total: rows.length,
        toCreate,
        duplicates,
        withErrors,
      },
      rows: previewRows,
    },
    config,
  };
}

/**
 * Vista previa de importación de clientes (VIT-109 AC #2).
 * Estricto modo solo lectura: NUNCA escribe en base de datos.
 */
export async function previewClientImportInDb(
  empresaId: string,
  rows: ClientImportRawRow[],
): Promise<ClientImportPreviewResult> {
  const supabase = await createServerClient();
  const { preview } = await runClientImportPreview(supabase, empresaId, rows);
  return preview;
}

/**
 * Ejecuta la importación confirmada por el usuario (VIT-109 AC #3 y #4):
 * crea nuevos clientes (+ teléfonos, correos, direcciones con auto-asignación de anillo),
 * salta o actualiza duplicados, y recalcula segmentos automáticos.
 */
export async function confirmClientImportInDb(
  empresaId: string,
  userId: string,
  rows: ClientImportRawRow[],
  duplicateStrategy: ClientImportDuplicateStrategy,
): Promise<ClientImportConfirmResult> {
  const supabase = await createServerClient();
  const { preview, config } = await runClientImportPreview(
    supabase,
    empresaId,
    rows,
  );
  const coverageRings = resolveCompanyCoverageRings(config);

  const actionableCount = preview.rows.filter(
    (item) =>
      (item.status === "create" && Boolean(item.normalized)) ||
      (item.status === "duplicate" &&
        duplicateStrategy === "update" &&
        Boolean(item.existingClientId) &&
        Boolean(item.normalized)),
  ).length;
  const loadMode: "masiva" | "individual" =
    actionableCount > 1 ? "masiva" : "individual";

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const failedRows: ClientImportConfirmResult["failedRows"] = [];

  for (const item of preview.rows) {
    if (item.status === "error" || !item.normalized) {
      failedRows.push({
        rowNumber: item.rowNumber,
        displayName: item.displayName,
        raw: item.raw,
        errors:
          item.errors.length > 0
            ? item.errors
            : ["Fila con datos inválidos para importar."],
      });
      continue;
    }

    const norm = item.normalized;

    if (item.status === "duplicate") {
      if (duplicateStrategy === "skip" || !item.existingClientId) {
        skippedCount += 1;
        continue;
      }

      const updatePayload: Database["public"]["Tables"]["clientes"]["Update"] =
        {
          tipo_persona: norm.tipo_persona,
          nombre_completo: norm.displayName,
          nombres:
            norm.tipo_persona === "persona" ? norm.nombres || null : null,
          apellidos:
            norm.tipo_persona === "persona" ? norm.apellidos || null : null,
          razon_social: norm.razon_social || null,
          nombre_comercial: norm.nombre_comercial || null,
          actualizado_por: userId,
        };

      if (norm.documento_numero) {
        updatePayload.documento_tipo = norm.documento_tipo || null;
        updatePayload.documento_numero = norm.documento_numero;
      }
      if (norm.telefono) updatePayload.telefono = norm.telefono;
      if (norm.correo) updatePayload.correo = norm.correo;
      if (norm.distrito) updatePayload.distrito = norm.distrito;
      if (norm.direccion) updatePayload.direccion = norm.direccion;
      if (norm.referencia) updatePayload.referencia = norm.referencia;
      if (norm.origen) updatePayload.origen = norm.origen;
      if (norm.notas) updatePayload.notas = norm.notas;
      if (norm.segmento_manual) {
        updatePayload.segmento_manual = norm.segmento_manual;
      }
      if (norm.latitud !== null && norm.longitud !== null) {
        updatePayload.latitud = norm.latitud;
        updatePayload.longitud = norm.longitud;
      }
      const { data: existingRow } = await supabase
        .from("clientes")
        .select("campos_personalizados")
        .eq("empresa_id", empresaId)
        .eq("id", item.existingClientId)
        .is("eliminado_en", null)
        .maybeSingle();
      const currentCustom =
        existingRow?.campos_personalizados &&
        typeof existingRow.campos_personalizados === "object" &&
        !Array.isArray(existingRow.campos_personalizados)
          ? (existingRow.campos_personalizados as Record<string, unknown>)
          : {};
      updatePayload.campos_personalizados = {
        ...currentCustom,
        ...norm.campos_personalizados,
        _origen_carga: loadMode,
      } as NonNullable<Json>;

      const { error: updateErr } = await supabase
        .from("clientes")
        .update(updatePayload)
        .eq("empresa_id", empresaId)
        .eq("id", item.existingClientId)
        .is("eliminado_en", null);

      if (updateErr) {
        failedRows.push({
          rowNumber: item.rowNumber,
          displayName: norm.displayName,
          raw: item.raw,
          errors: [
            updateErr.message || "No se pudo actualizar el cliente existente.",
          ],
        });
        continue;
      }

      if (norm.direccion || norm.distrito || norm.referencia) {
        const { data: existingAddr } = await supabase
          .from("cliente_direcciones")
          .select("id")
          .eq("empresa_id", empresaId)
          .eq("cliente_id", item.existingClientId)
          .is("eliminado_en", null)
          .order("es_principal", { ascending: false })
          .order("creado_en", { ascending: true })
          .limit(1)
          .maybeSingle();

        if (existingAddr?.id) {
          const addrUpdate: Database["public"]["Tables"]["cliente_direcciones"]["Update"] =
            {
              actualizado_por: userId,
            };
          if (norm.direccion) addrUpdate.direccion = norm.direccion;
          if (norm.distrito) {
            addrUpdate.distrito = norm.distrito;
            addrUpdate.anillo_cobertura =
              norm.anillo_cobertura ||
              resolveImportedAddressRing(norm.distrito, coverageRings);
          } else if (norm.anillo_cobertura) {
            addrUpdate.anillo_cobertura = norm.anillo_cobertura;
          }
          if (norm.referencia) addrUpdate.referencia = norm.referencia;

          await supabase
            .from("cliente_direcciones")
            .update(addrUpdate)
            .eq("empresa_id", empresaId)
            .eq("id", existingAddr.id)
            .is("eliminado_en", null);
        } else if (norm.direccion || norm.distrito) {
          await supabase.from("cliente_direcciones").insert({
            empresa_id: empresaId,
            cliente_id: item.existingClientId,
            tipo: norm.direccion_tipo || "casa",
            direccion: norm.direccion || norm.distrito,
            departamento: norm.departamento || null,
            provincia: norm.provincia || null,
            distrito: norm.distrito || null,
            anillo_cobertura:
              norm.anillo_cobertura ||
              (norm.distrito
                ? resolveImportedAddressRing(norm.distrito, coverageRings)
                : null),
            referencia: norm.referencia || null,
            latitud: norm.latitud,
            longitud: norm.longitud,
            es_principal: true,
            creado_por: userId,
            actualizado_por: userId,
          });
        }
      }

      updatedCount += 1;
      continue;
    }

    // status === 'create'
    const { data: inserted, error: insertErr } = await supabase
      .from("clientes")
      .insert({
        empresa_id: empresaId,
        tipo_persona: norm.tipo_persona,
        nombre_completo: norm.displayName,
        nombres: norm.tipo_persona === "persona" ? norm.nombres || null : null,
        apellidos:
          norm.tipo_persona === "persona" ? norm.apellidos || null : null,
        razon_social: norm.razon_social || null,
        nombre_comercial: norm.nombre_comercial || null,
        documento_tipo: norm.documento_numero
          ? norm.documento_tipo || null
          : null,
        documento_numero: norm.documento_numero || null,
        origen: norm.origen || null,
        notas: norm.notas || null,
        telefono: norm.telefono || null,
        correo: norm.correo || null,
        distrito: norm.distrito || null,
        direccion: norm.direccion || null,
        referencia: norm.referencia || null,
        segmento_manual: norm.segmento_manual,
        latitud: norm.latitud,
        longitud: norm.longitud,
        campos_personalizados: {
          ...norm.campos_personalizados,
          _origen_carga: loadMode,
        } as NonNullable<Json>,
        creado_por: userId,
        actualizado_por: userId,
      })
      .select("id")
      .single();

    if (insertErr || !inserted) {
      failedRows.push({
        rowNumber: item.rowNumber,
        displayName: norm.displayName,
        raw: item.raw,
        errors: [
          insertErr?.message || "No se pudo registrar el cliente en la base.",
        ],
      });
      continue;
    }

    const childOps: Array<PromiseLike<unknown>> = [];

    if (norm.telefono) {
      childOps.push(
        supabase.from("cliente_telefonos").insert({
          empresa_id: empresaId,
          cliente_id: inserted.id,
          tipo: norm.telefono_tipo || "movil",
          etiqueta_contacto: norm.telefono_contacto || null,
          numero: norm.telefono,
          es_principal: true,
          usos: [],
          creado_por: userId,
          actualizado_por: userId,
        }),
      );
    }

    if (norm.telefono_2 && norm.telefono_2 !== norm.telefono) {
      childOps.push(
        supabase.from("cliente_telefonos").insert({
          empresa_id: empresaId,
          cliente_id: inserted.id,
          tipo: norm.telefono_2_tipo || "movil",
          numero: norm.telefono_2,
          es_principal: false,
          usos: [],
          creado_por: userId,
          actualizado_por: userId,
        }),
      );
    }

    if (norm.correo) {
      childOps.push(
        supabase.from("cliente_correos").insert({
          empresa_id: empresaId,
          cliente_id: inserted.id,
          tipo: norm.correo_tipo || "personal",
          etiqueta_contacto: norm.correo_contacto || null,
          correo: norm.correo,
          es_principal: true,
          usos: [],
          creado_por: userId,
          actualizado_por: userId,
        }),
      );
    }

    if (
      norm.direccion ||
      norm.distrito ||
      norm.departamento ||
      norm.provincia
    ) {
      childOps.push(
        supabase.from("cliente_direcciones").insert({
          empresa_id: empresaId,
          cliente_id: inserted.id,
          tipo: norm.direccion_tipo || "casa",
          direccion:
            norm.direccion ||
            norm.distrito ||
            norm.provincia ||
            norm.departamento,
          departamento: norm.departamento || null,
          provincia: norm.provincia || null,
          distrito: norm.distrito || null,
          anillo_cobertura:
            norm.anillo_cobertura ||
            (norm.distrito
              ? resolveImportedAddressRing(norm.distrito, coverageRings)
              : null),
          referencia: norm.referencia || null,
          latitud: norm.latitud,
          longitud: norm.longitud,
          es_principal: true,
          creado_por: userId,
          actualizado_por: userId,
        }),
      );
    }

    if (childOps.length > 0) {
      await Promise.all(childOps);
    }

    createdCount += 1;
  }

  if (createdCount > 0 || updatedCount > 0) {
    try {
      await recalculateCompanyClientSegments(empresaId);
    } catch {
      // Non-fatal: clients were already persisted
    }
  }

  return {
    createdCount,
    updatedCount,
    skippedCount,
    failedRows,
  };
}
