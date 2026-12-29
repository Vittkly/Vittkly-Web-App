import { z } from 'zod';
import type { ClientCatalogOption } from '../clients/client.constants';
import { getPeruDepartments, getPeruDistricts, getPeruProvinces } from '../ubigeo/peru-ubigeo';

const RING_CODE_REGEX = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export const COVERAGE_RING_MOBILITY_TYPES = ['sin_recargo', 'recargo', 'a_cotizar'] as const;

export type CoverageRingMobilityType = (typeof COVERAGE_RING_MOBILITY_TYPES)[number];

export const COVERAGE_RING_MOBILITY_LABELS: Record<CoverageRingMobilityType, string> = {
  sin_recargo: 'Sin recargo',
  recargo: 'Recargo de movilidad',
  a_cotizar: 'A cotizar',
};

export interface CoverageRingMobilityOption {
  value: CoverageRingMobilityType;
  label: string;
}

export const COVERAGE_RING_MOBILITY_OPTIONS: readonly CoverageRingMobilityOption[] = [
  { value: 'sin_recargo', label: COVERAGE_RING_MOBILITY_LABELS.sin_recargo },
  { value: 'recargo', label: COVERAGE_RING_MOBILITY_LABELS.recargo },
  { value: 'a_cotizar', label: COVERAGE_RING_MOBILITY_LABELS.a_cotizar },
] as const;

export interface ClientCoverageRing extends ClientCatalogOption {
  codigo: string;
  nombre: string;
  descripcion: string;
  movilidad_tipo: CoverageRingMobilityType;
  monto_sugerido: number;
  sin_cobro_desde: number;
  distritos: string[];
  orden: number;
  activo: boolean;
}

/**
 * Normaliza nombres de distritos o zonas para comparaciones sin distinción
 * de mayúsculas/minúsculas, tildes ni espacios repetidos.
 */
export function normalizeCoverageZoneKey(value: string): string {
  return value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function formatRingAmount(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '0';
  if (Number.isInteger(amount)) return String(amount);
  return Number(amount.toFixed(2)).toString();
}

/**
 * Construye la etiqueta descriptiva por defecto de un anillo según su regla de movilidad.
 * Ejemplos:
 * - ('sin_recargo', 0, 0) -> 'Sin recargo'
 * - ('recargo', 20, 200) -> 'Recargo S/ 20 (sin costo > S/ 200)'
 * - ('a_cotizar', 0, 300) -> 'Sujeto a cotización (sin costo > S/ 300)'
 */
export function buildDefaultRingDescription(
  movilidadTipo: CoverageRingMobilityType,
  montoSugerido = 0,
  sinCobroDesde = 0,
): string {
  const safeMonto = Number.isFinite(montoSugerido) && montoSugerido > 0 ? montoSugerido : 0;
  const safeUmbral = Number.isFinite(sinCobroDesde) && sinCobroDesde > 0 ? sinCobroDesde : 0;

  switch (movilidadTipo) {
    case 'sin_recargo':
      return 'Sin recargo';
    case 'recargo': {
      const base =
        safeMonto > 0 ? `Recargo S/ ${formatRingAmount(safeMonto)}` : 'Recargo de movilidad';
      return safeUmbral > 0 ? `${base} (sin costo > S/ ${formatRingAmount(safeUmbral)})` : base;
    }
    case 'a_cotizar': {
      const base = 'Sujeto a cotización';
      return safeUmbral > 0 ? `${base} (sin costo > S/ ${formatRingAmount(safeUmbral)})` : base;
    }
  }
}

/**
 * Resumen compacto de la regla de movilidad del anillo para badges e indicadores
 * en el formulario de direcciones (ej. 'Sin recargo', 'Recargo S/ 20', 'A cotizar').
 */
export function formatCoverageRingMobilitySummary(
  ring: Pick<ClientCoverageRing, 'movilidad_tipo' | 'monto_sugerido' | 'sin_cobro_desde'>,
): string {
  switch (ring.movilidad_tipo) {
    case 'sin_recargo':
      return 'Sin recargo';
    case 'recargo':
      return ring.monto_sugerido > 0
        ? `Recargo S/ ${formatRingAmount(ring.monto_sugerido)}`
        : 'Recargo de movilidad';
    case 'a_cotizar':
      return 'A cotizar';
  }
}

function slugifyRingCode(label: string, existingCodes?: Iterable<string>): string {
  const base =
    label
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'anillo';

  if (!existingCodes) {
    return base;
  }

  const taken = new Set<string>();
  for (const code of existingCodes) {
    const clean = code.trim().toLowerCase();
    if (clean) taken.add(clean);
  }

  if (!taken.has(base)) {
    return base;
  }

  let suffix = 2;
  while (taken.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

export const ClientCoverageRingSchema = z
  .object({
    codigo: z
      .string()
      .trim()
      .min(1, 'El código del anillo es obligatorio')
      .max(64, 'El código no puede superar los 64 caracteres')
      .regex(RING_CODE_REGEX, 'El código solo puede usar letras, números, guiones y guiones bajos'),
    nombre: z
      .string()
      .trim()
      .min(1, 'El nombre del anillo es obligatorio')
      .max(80, 'El nombre no puede superar los 80 caracteres'),
    descripcion: z
      .string()
      .trim()
      .max(160, 'La descripción del anillo no puede superar los 160 caracteres')
      .optional()
      .default(''),
    movilidad_tipo: z
      .enum(COVERAGE_RING_MOBILITY_TYPES, {
        message: 'Selecciona un tipo de movilidad válido',
      })
      .default('sin_recargo'),
    monto_sugerido: z
      .number()
      .finite('El monto sugerido debe ser un número válido')
      .min(0, 'El monto sugerido no puede ser negativo')
      .max(100_000, 'El monto sugerido es demasiado alto')
      .default(0),
    sin_cobro_desde: z
      .number()
      .finite('El consumo mínimo debe ser un número válido')
      .min(0, 'El consumo mínimo no puede ser negativo')
      .max(10_000_000, 'El consumo mínimo es demasiado alto')
      .default(0),
    distritos: z
      .array(
        z
          .string()
          .trim()
          .min(1, 'El nombre de la zona no puede estar vacío')
          .max(140, 'El nombre de la zona no puede superar los 140 caracteres'),
      )
      .max(250, 'Un anillo no puede superar las 250 zonas')
      .default([]),
    orden: z.number().int().min(1, 'El orden debe ser mayor o igual a 1').default(1),
    activo: z.boolean().default(true),
  })
  .superRefine((ring, ctx) => {
    const seenZones = new Set<string>();
    ring.distritos.forEach((zone, index) => {
      const key = normalizeCoverageZoneKey(zone);
      if (seenZones.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `La zona «${zone}» está repetida dentro de «${ring.nombre}».`,
          path: ['distritos', index],
        });
      } else {
        seenZones.add(key);
      }
    });
  })
  .transform((ring): ClientCoverageRing => {
    const montoSugerido = ring.movilidad_tipo === 'recargo' ? ring.monto_sugerido : 0;
    const sinCobroDesde = ring.movilidad_tipo === 'sin_recargo' ? 0 : ring.sin_cobro_desde;
    const cleanedDesc = ring.descripcion.trim();

    return {
      codigo: ring.codigo,
      nombre: ring.nombre,
      descripcion:
        cleanedDesc.length > 0
          ? cleanedDesc
          : buildDefaultRingDescription(ring.movilidad_tipo, montoSugerido, sinCobroDesde),
      movilidad_tipo: ring.movilidad_tipo,
      monto_sugerido: montoSugerido,
      sin_cobro_desde: sinCobroDesde,
      distritos: ring.distritos.map((d) => d.trim()).filter(Boolean),
      orden: ring.orden,
      activo: ring.activo,
    };
  });

export const ClientCoverageRingListSchema = z
  .array(ClientCoverageRingSchema)
  .min(1, 'Debe existir al menos un anillo de cobertura')
  .max(20, 'No se pueden superar los 20 anillos de cobertura')
  .superRefine((rings, ctx) => {
    const activeCount = rings.filter((ring) => ring.activo).length;
    if (activeCount < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Debe quedar al menos un anillo de cobertura activo.',
      });
    }

    const seenCodes = new Set<string>();
    const seenActiveNames = new Set<string>();
    const seenActiveDistricts = new Map<string, string>();

    rings.forEach((ring, ringIndex) => {
      const codeKey = ring.codigo.trim().toLowerCase();
      if (seenCodes.has(codeKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `El código de anillo «${ring.codigo}» está duplicado.`,
          path: [ringIndex, 'codigo'],
        });
      } else {
        seenCodes.add(codeKey);
      }

      if (!ring.activo) return;

      const nameKey = normalizeCoverageZoneKey(ring.nombre);
      if (seenActiveNames.has(nameKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Ya existe un anillo activo llamado «${ring.nombre}».`,
          path: [ringIndex, 'nombre'],
        });
      } else {
        seenActiveNames.add(nameKey);
      }

      ring.distritos.forEach((zone, zoneIndex) => {
        const zoneKey = normalizeCoverageZoneKey(zone);
        const ownerRingName = seenActiveDistricts.get(zoneKey);
        if (ownerRingName) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `La zona «${zone}» ya está asignada a «${ownerRingName}».`,
            path: [ringIndex, 'distritos', zoneIndex],
          });
        } else {
          seenActiveDistricts.set(zoneKey, ring.nombre);
        }
      });
    });
  })
  .transform((rings) =>
    rings.map((ring, index) => ({
      ...ring,
      orden: index + 1,
    })),
  );

export type ClientCoverageRingList = z.infer<typeof ClientCoverageRingListSchema>;

/**
 * Tabla base de fábrica: 56 zonas de Lima Metropolitana y Callao distribuidas en 5 anillos
 * (Anillo 1: 16 · Anillo 2: 13 · Anillo 3: 10 · Anillo 4: 15 · Anillo 5: 2).
 */
export const DEFAULT_ANILLOS_COBERTURA: readonly ClientCoverageRing[] = [
  {
    codigo: 'anillo_1',
    nombre: 'Anillo 1',
    descripcion: 'Sin recargo',
    movilidad_tipo: 'sin_recargo',
    monto_sugerido: 0,
    sin_cobro_desde: 0,
    distritos: [
      'Barranco',
      'Breña',
      'Jesús María',
      'La Molina (hasta Javier Prado / La Molina)',
      'La Victoria',
      'Cercado de Lima',
      'Lince',
      'Magdalena del Mar',
      'Miraflores',
      'Pueblo Libre',
      'San Borja',
      'San Isidro',
      'San Luis',
      'San Miguel',
      'Santiago de Surco',
      'Surquillo',
    ],
    orden: 1,
    activo: true,
  },
  {
    codigo: 'anillo_2',
    nombre: 'Anillo 2',
    descripcion: 'Sin recargo',
    movilidad_tipo: 'sin_recargo',
    monto_sugerido: 0,
    sin_cobro_desde: 0,
    distritos: [
      'Ate (Salamanca)',
      'Bellavista',
      'Callao Cercado',
      'Carmen de la Legua',
      'Chorrillos (hasta Óvalo La Curva)',
      'El Agustino',
      'Independencia (hasta Óvalo Izaguirre / Naranjal)',
      'La Perla',
      'La Molina (Rotonda - Musa)',
      'Los Olivos (hasta Izaguirre / Naranjal)',
      'Rímac',
      'San Juan de Miraflores (zona comercial)',
      'Santa Anita',
    ],
    orden: 2,
    activo: true,
  },
  {
    codigo: 'anillo_3',
    nombre: 'Anillo 3',
    descripcion: 'Recargo S/ 20 (sin costo > S/ 200)',
    movilidad_tipo: 'recargo',
    monto_sugerido: 20,
    sin_cobro_desde: 200,
    distritos: [
      'Ate (Vitarte)',
      'Chorrillos (pasando Óvalo La Curva)',
      'Comas (hasta la Municipalidad)',
      'La Punta',
      'Los Olivos (Pro - Huandoy)',
      'San Juan de Lurigancho (Zárate)',
      'San Juan de Miraflores (resto urbanizaciones)',
      'San Martín de Porres',
      'Villa El Salvador',
      'Villa María del Triunfo (Pesquero - La Esperanza)',
    ],
    orden: 3,
    activo: true,
  },
  {
    codigo: 'anillo_4',
    nombre: 'Anillo 4',
    descripcion: 'Recargo S/ 35 (sin costo > S/ 250)',
    movilidad_tipo: 'recargo',
    monto_sugerido: 35,
    sin_cobro_desde: 250,
    distritos: [
      'Ancón',
      'Ate (Santa Clara - Huaycán)',
      'Carabayllo',
      'Chaclacayo',
      'Cieneguilla',
      'Comas (Collique - zona norte)',
      'Lurigancho (Chosica)',
      'Lurín',
      'Mi Perú',
      'Pachacámac',
      'Puente Piedra',
      'Santa Rosa',
      'San Juan de Lurigancho (resto urbanizaciones)',
      'Ventanilla',
      'Villa María del Triunfo (José Gálvez - Cementos Lima)',
    ],
    orden: 4,
    activo: true,
  },
  {
    codigo: 'anillo_5',
    nombre: 'Anillo 5',
    descripcion: 'Sujeto a cotización (sin costo > S/ 300)',
    movilidad_tipo: 'a_cotizar',
    monto_sugerido: 0,
    sin_cobro_desde: 300,
    distritos: [
      'Playas del Sur · Km 20 al 39 (San Bartolo, Punta Hermosa, Punta Negra)',
      'Playas del Sur · Km 40 al 63 (Santa María del Mar, Pucusana, Chilca)',
    ],
    orden: 5,
    activo: true,
  },
] as const;

export function cloneCoverageRings(
  rings: readonly ClientCoverageRing[] = DEFAULT_ANILLOS_COBERTURA,
): ClientCoverageRing[] {
  return rings.map((ring) => ({
    ...ring,
    distritos: [...ring.distritos],
  }));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Hidrata de forma segura cualquier valor proveniente de BD (`clientes_configuracion.anillos_cobertura`),
 * incluyendo arreglos vacíos `[]`, objetos parciales o entradas legadas `{ codigo, nombre }`.
 */
export function normalizeCoverageRings(
  raw: unknown,
  fallback: readonly ClientCoverageRing[] = DEFAULT_ANILLOS_COBERTURA,
): ClientCoverageRing[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return cloneCoverageRings(fallback);
  }

  const parsed: ClientCoverageRing[] = [];
  const seenCodes = new Set<string>();
  const seenActiveDistricts = new Set<string>();

  raw.forEach((entry, index) => {
    let obj: Record<string, unknown>;
    if (typeof entry === 'string') {
      const trimmed = entry.trim();
      if (!trimmed) return;
      obj = { nombre: trimmed };
    } else if (isPlainObject(entry)) {
      obj = entry;
    } else {
      return;
    }

    const rawName = typeof obj.nombre === 'string' ? obj.nombre.trim() : '';
    const rawCode =
      typeof obj.codigo === 'string' && obj.codigo.trim().length > 0
        ? obj.codigo.trim()
        : rawName
          ? slugifyRingCode(rawName, seenCodes)
          : '';

    if (!rawCode && !rawName) return;

    const matchingDefault = fallback.find(
      (item) =>
        item.codigo.toLowerCase() === rawCode.toLowerCase() ||
        (rawName.length > 0 &&
          normalizeCoverageZoneKey(item.nombre) === normalizeCoverageZoneKey(rawName)),
    );

    const rawMobility = typeof obj.movilidad_tipo === 'string' ? obj.movilidad_tipo.trim() : '';
    const movilidadTipo: CoverageRingMobilityType = (
      COVERAGE_RING_MOBILITY_TYPES as readonly string[]
    ).includes(rawMobility)
      ? (rawMobility as CoverageRingMobilityType)
      : (matchingDefault?.movilidad_tipo ?? 'sin_recargo');

    const rawMonto =
      typeof obj.monto_sugerido === 'number' &&
      Number.isFinite(obj.monto_sugerido) &&
      obj.monto_sugerido >= 0
        ? Math.min(100_000, obj.monto_sugerido)
        : (matchingDefault?.monto_sugerido ?? 0);

    const rawUmbral =
      typeof obj.sin_cobro_desde === 'number' &&
      Number.isFinite(obj.sin_cobro_desde) &&
      obj.sin_cobro_desde >= 0
        ? Math.min(10_000_000, obj.sin_cobro_desde)
        : (matchingDefault?.sin_cobro_desde ?? 0);

    const activo = typeof obj.activo === 'boolean' ? obj.activo : true;

    const rawDistrictsSource = Array.isArray(obj.distritos)
      ? obj.distritos
      : matchingDefault
        ? matchingDefault.distritos
        : [];

    const cleanDistricts: string[] = [];
    const seenInThisRing = new Set<string>();
    for (const item of rawDistrictsSource) {
      if (typeof item !== 'string') continue;
      const trimmed = item.trim().slice(0, 140);
      if (!trimmed) continue;
      const key = normalizeCoverageZoneKey(trimmed);
      if (seenInThisRing.has(key)) continue;
      if (activo && seenActiveDistricts.has(key)) continue;
      seenInThisRing.add(key);
      if (activo) seenActiveDistricts.add(key);
      cleanDistricts.push(trimmed);
    }

    const rawDesc =
      typeof obj.descripcion === 'string' && obj.descripcion.trim().length > 0
        ? obj.descripcion.trim().slice(0, 160)
        : typeof obj.movilidad_tipo === 'string' ||
            typeof obj.monto_sugerido === 'number' ||
            typeof obj.sin_cobro_desde === 'number'
          ? buildDefaultRingDescription(movilidadTipo, rawMonto, rawUmbral)
          : (matchingDefault?.descripcion ??
            buildDefaultRingDescription(movilidadTipo, rawMonto, rawUmbral));

    const safeCode = RING_CODE_REGEX.test(rawCode)
      ? rawCode
      : slugifyRingCode(rawName || rawCode, seenCodes);

    const candidate = ClientCoverageRingSchema.safeParse({
      codigo: safeCode,
      nombre: (rawName || safeCode).slice(0, 80),
      descripcion: rawDesc,
      movilidad_tipo: movilidadTipo,
      monto_sugerido: rawMonto,
      sin_cobro_desde: rawUmbral,
      distritos: cleanDistricts,
      orden:
        typeof obj.orden === 'number' && Number.isFinite(obj.orden)
          ? Math.max(1, Math.trunc(obj.orden))
          : index + 1,
      activo,
    });

    if (!candidate.success) return;
    const codeKey = candidate.data.codigo.toLowerCase();
    if (seenCodes.has(codeKey)) return;
    seenCodes.add(codeKey);
    parsed.push(candidate.data);
  });

  if (parsed.length === 0) {
    return cloneCoverageRings(fallback);
  }

  parsed.sort((a, b) => a.orden - b.orden);
  if (!parsed.some((ring) => ring.activo)) {
    parsed[0] = { ...parsed[0]!, activo: true };
  }

  return parsed.slice(0, 20).map((ring, index) => ({
    ...ring,
    orden: index + 1,
  }));
}

// ---------------------------------------------------------------------------
// Auto-asignación de anillo por distrito / subzona
// ---------------------------------------------------------------------------

export interface CoverageRingSubzoneCandidate {
  zone: string;
  ring: ClientCoverageRing;
}

export interface CoverageRingResolution {
  matchedRing: ClientCoverageRing | null;
  matchedZone: string | null;
  candidateSubzones: CoverageRingSubzoneCandidate[];
}

const BASE_DISTRICT_DELIMITERS = [' (', '(', ' ·', ' -', ' –', ' —', ':', ' /'] as const;

function matchesBaseDistrictPrefix(normalizedZone: string, normalizedDistrict: string): boolean {
  for (const delimiter of BASE_DISTRICT_DELIMITERS) {
    if (normalizedZone.startsWith(`${normalizedDistrict}${delimiter}`)) {
      return true;
    }
  }
  return false;
}

const EQUIVALENT_DISTRICT_ALIASES: Readonly<Record<string, readonly string[]>> = {
  lima: ['cercado de lima', 'lima cercado'],
  'cercado de lima': ['lima', 'lima cercado'],
  'lima cercado': ['cercado de lima', 'lima'],
  callao: ['callao cercado', 'cercado del callao'],
  'callao cercado': ['callao', 'cercado del callao'],
  'carmen de la legua': ['carmen de la legua reynoso', 'carmen de la legua-reynoso'],
  'carmen de la legua reynoso': ['carmen de la legua'],
  'carmen de la legua-reynoso': ['carmen de la legua'],
  lurigancho: ['lurigancho chosica', 'lurigancho - chosica', 'chosica'],
  chosica: ['lurigancho (chosica)', 'lurigancho - chosica', 'lurigancho'],
};

function matchesParentheticalDistrictToken(
  normalizedZone: string,
  normalizedDistrict: string,
): boolean {
  const regex = /\(([^)]+)\)/g;
  let match = regex.exec(normalizedZone);
  while (match !== null) {
    const inner = match[1] ?? '';
    const tokens = inner
      .split(/[,/]+/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (tokens.includes(normalizedDistrict)) {
      return true;
    }
    match = regex.exec(normalizedZone);
  }
  return false;
}

/**
 * Resuelve automáticamente el anillo de cobertura para un distrito o zona dado:
 * 1) Coincidencia exacta (sin distinción de mayúsculas ni tildes) en los anillos activos.
 * 2) Coincidencia por distrito base / prefijo de subzona (ej. "La Molina" -> subzonas de Anillo 1 y Anillo 2),
 *    devolviendo el anillo de menor `orden` como `matchedRing` y todas las opciones en `candidateSubzones`.
 * 3) Equivalencias oficiales Ubigeo INEI ("Lima" <-> "Cercado de Lima", "Callao" <-> "Callao Cercado", etc.)
 *    y distritos agrupados entre paréntesis (ej. "Punta Hermosa" en "Playas del Sur · Km 20 al 39 (...)").
 */
export function resolveCoverageRingForDistrict(
  distrito: string,
  rings: readonly ClientCoverageRing[],
): CoverageRingResolution {
  const target = normalizeCoverageZoneKey(distrito ?? '');
  if (!target) {
    return { matchedRing: null, matchedZone: null, candidateSubzones: [] };
  }

  const activeRings = rings
    .filter((ring) => ring.activo !== false)
    .slice()
    .sort((a, b) => a.orden - b.orden);

  let exactMatch: CoverageRingSubzoneCandidate | null = null;
  const prefixMatches: CoverageRingSubzoneCandidate[] = [];

  for (const ring of activeRings) {
    for (const zone of ring.distritos) {
      const normZone = normalizeCoverageZoneKey(zone);
      if (!normZone) continue;

      if (!exactMatch && normZone === target) {
        exactMatch = { zone, ring };
      } else if (matchesBaseDistrictPrefix(normZone, target)) {
        prefixMatches.push({ zone, ring });
      }
    }
  }

  if (exactMatch) {
    const candidateSubzones = prefixMatches.length > 0 ? [exactMatch, ...prefixMatches] : [];
    return {
      matchedRing: exactMatch.ring,
      matchedZone: exactMatch.zone,
      candidateSubzones,
    };
  }

  if (prefixMatches.length > 0) {
    return {
      matchedRing: prefixMatches[0]!.ring,
      matchedZone: prefixMatches[0]!.zone,
      candidateSubzones: prefixMatches,
    };
  }

  const aliases = EQUIVALENT_DISTRICT_ALIASES[target] ?? [];
  if (aliases.length > 0) {
    const aliasMatches: CoverageRingSubzoneCandidate[] = [];
    for (const ring of activeRings) {
      for (const zone of ring.distritos) {
        const normZone = normalizeCoverageZoneKey(zone);
        if (
          aliases.some((alias) => normZone === alias || matchesBaseDistrictPrefix(normZone, alias))
        ) {
          aliasMatches.push({ zone, ring });
        }
      }
    }
    if (aliasMatches.length > 0) {
      return {
        matchedRing: aliasMatches[0]!.ring,
        matchedZone: aliasMatches[0]!.zone,
        candidateSubzones: aliasMatches.length > 1 ? aliasMatches : [],
      };
    }
  }

  const groupMatches: CoverageRingSubzoneCandidate[] = [];
  for (const ring of activeRings) {
    for (const zone of ring.distritos) {
      const normZone = normalizeCoverageZoneKey(zone);
      if (matchesParentheticalDistrictToken(normZone, target)) {
        groupMatches.push({ zone, ring });
      }
    }
  }

  if (groupMatches.length > 0) {
    return {
      matchedRing: groupMatches[0]!.ring,
      matchedZone: groupMatches[0]!.zone,
      candidateSubzones: groupMatches.length > 1 ? groupMatches : [],
    };
  }

  return { matchedRing: null, matchedZone: null, candidateSubzones: [] };
}

// ---------------------------------------------------------------------------
// Autocompletado de distritos oficiales del Perú (Ubigeo INEI)
// ---------------------------------------------------------------------------

export interface UbigeoDistrictSuggestion {
  distrito: string;
  provincia: string;
  departamento: string;
  ubicacion: string;
  isLimaCallao: boolean;
}

const UBIGEO_ORTHOGRAPHY_FIXES: Readonly<Record<string, string>> = {
  'Lima::Lima::Jesus Maria': 'Jesús María',
  'Lima::Lima::Lurin': 'Lurín',
  'Lima::Lima::Pachacamac': 'Pachacámac',
  'Lima::Lima::Santa Maria del Mar': 'Santa María del Mar',
  'Lima::Lima::Villa Maria del Triunfo': 'Villa María del Triunfo',
  'Callao::Callao::Carmen de La Legua': 'Carmen de la Legua',
};

interface IndexedUbigeoDistrict extends UbigeoDistrictSuggestion {
  normDistrito: string;
  normUbicacion: string;
  regionTier: 0 | 1 | 2;
}

let cachedUbigeoIndex: IndexedUbigeoDistrict[] | null = null;

function getUbigeoDistrictIndex(): IndexedUbigeoDistrict[] {
  if (cachedUbigeoIndex) {
    return cachedUbigeoIndex;
  }

  const items: IndexedUbigeoDistrict[] = [];
  for (const dep of getPeruDepartments()) {
    for (const prov of getPeruProvinces(dep)) {
      const isMetroLima = dep === 'Lima' && prov === 'Lima';
      const isCallao = dep === 'Callao' && prov === 'Callao';
      const isLimaCallao = isMetroLima || isCallao;
      const regionTier: 0 | 1 | 2 = isLimaCallao ? 0 : dep === 'Lima' ? 1 : 2;

      for (const rawDist of getPeruDistricts(dep, prov)) {
        const fixedDist = UBIGEO_ORTHOGRAPHY_FIXES[`${dep}::${prov}::${rawDist}`] ?? rawDist;
        const ubicacion = prov === dep ? dep : `${prov}, ${dep}`;
        items.push({
          distrito: fixedDist,
          provincia: prov,
          departamento: dep,
          ubicacion,
          isLimaCallao,
          normDistrito: normalizeCoverageZoneKey(fixedDist),
          normUbicacion: normalizeCoverageZoneKey(ubicacion),
          regionTier,
        });
      }
    }
  }

  items.sort((a, b) => {
    if (a.regionTier !== b.regionTier) return a.regionTier - b.regionTier;
    const byName = a.distrito.localeCompare(b.distrito, 'es');
    if (byName !== 0) return byName;
    return a.ubicacion.localeCompare(b.ubicacion, 'es');
  });

  cachedUbigeoIndex = items;
  return items;
}

/**
 * Sugiere distritos oficiales del Perú desde Ubigeo INEI filtrados por `query`,
 * priorizando Lima Metropolitana y Callao primero y excluyendo nombres exactos ya asignados.
 */
export function getUbigeoDistrictSuggestions(
  query: string,
  assignedZones: Iterable<string> = [],
  limit = 12,
): UbigeoDistrictSuggestion[] {
  const safeLimit = Math.max(1, Math.min(50, Math.trunc(limit) || 12));
  const assignedSet = new Set<string>();
  for (const zone of assignedZones) {
    const key = normalizeCoverageZoneKey(zone);
    if (key) assignedSet.add(key);
  }

  const normQuery = normalizeCoverageZoneKey(query ?? '');
  const index = getUbigeoDistrictIndex();

  if (!normQuery) {
    const results: UbigeoDistrictSuggestion[] = [];
    for (const entry of index) {
      if (assignedSet.has(entry.normDistrito)) continue;
      results.push({
        distrito: entry.distrito,
        provincia: entry.provincia,
        departamento: entry.departamento,
        ubicacion: entry.ubicacion,
        isLimaCallao: entry.isLimaCallao,
      });
      if (results.length >= safeLimit) break;
    }
    return results;
  }

  const scored: Array<{ entry: IndexedUbigeoDistrict; score: number }> = [];
  for (const entry of index) {
    if (assignedSet.has(entry.normDistrito)) continue;

    const startsWith = entry.normDistrito.startsWith(normQuery);
    const containsInDistrict = !startsWith && entry.normDistrito.includes(normQuery);
    const containsInLocation =
      !startsWith && !containsInDistrict && normQuery.length >= 3
        ? entry.normUbicacion.includes(normQuery)
        : false;

    if (!startsWith && !containsInDistrict && !containsInLocation) {
      continue;
    }

    // Menor score = mayor prioridad:
    // 0: Lima/Callao prefijo, 1: Lima/Callao substring, 2: Lima región prefijo, 3: Perú prefijo, 4+: resto
    let score: number;
    if (entry.regionTier === 0 && startsWith) {
      score = 0;
    } else if (entry.regionTier === 0 && containsInDistrict) {
      score = 1;
    } else if (entry.regionTier === 1 && startsWith) {
      score = 2;
    } else if (startsWith) {
      score = 3;
    } else if (entry.regionTier === 1 && containsInDistrict) {
      score = 4;
    } else if (containsInDistrict) {
      score = 5;
    } else {
      score = 6 + entry.regionTier;
    }

    scored.push({ entry, score });
  }

  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    const byName = a.entry.distrito.localeCompare(b.entry.distrito, 'es');
    if (byName !== 0) return byName;
    return a.entry.ubicacion.localeCompare(b.entry.ubicacion, 'es');
  });

  return scored.slice(0, safeLimit).map(({ entry }) => ({
    distrito: entry.distrito,
    provincia: entry.provincia,
    departamento: entry.departamento,
    ubicacion: entry.ubicacion,
    isLimaCallao: entry.isLimaCallao,
  }));
}
