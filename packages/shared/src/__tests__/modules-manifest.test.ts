import { describe, expect, it } from 'vitest';
import {
  CANONICAL_MODULES,
  CANONICAL_MODULE_CODES,
  CANONICAL_PROCESSES,
  PLANS_CATALOG,
  getCanonicalModuleMeta,
  getFirstAllowedDashboardPath,
  getPlanModuleCodes,
  getRequiredPlanBadgeLabel,
  getRequiredPlanTooltip,
  isCanonicalModuleCode,
  isModuleIncludedInPlan,
  isModuleVisibleForOperationModel,
  isTenantAdminRole,
  normalizeModuleCodesToCanonical,
  resolveModuleBySlug,
} from '../dashboard/modules-manifest';

describe('modules-manifest', () => {
  it('defines exactly 23 canonical modules and 5 visual process containers', () => {
    expect(CANONICAL_MODULES).toHaveLength(23);
    expect(CANONICAL_MODULE_CODES).toHaveLength(23);
    expect(CANONICAL_PROCESSES.map((p) => p.key)).toEqual([
      'ventas',
      'operacion',
      'finanzas',
      'equipo',
      'crecimiento',
    ]);
    // Contenedores y retirados no forman parte del catálogo de módulos
    const codes = new Set<string>(CANONICAL_MODULE_CODES);
    for (const forbidden of [
      'ventas',
      'operacion',
      'finanzas',
      'equipo',
      'crecimiento',
      'configuraciones',
    ]) {
      expect(codes.has(forbidden)).toBe(false);
    }
  });

  it('enforces the exact 11 / 20 / 23 module counts across Inicia, Crece, and Empresa', () => {
    const inicia = getPlanModuleCodes('inicia');
    const crece = getPlanModuleCodes('crece');
    const empresa = getPlanModuleCodes('empresa');

    expect(inicia).toEqual([
      'dashboard',
      'calendario',
      'clientes',
      'cotizaciones',
      'inventario',
      'trabajos',
      'ocurrencias',
      'tiempo',
      'cobranzas',
      'comprobantes',
      'personal',
    ]);
    expect(inicia).toHaveLength(11);

    expect(crece).toHaveLength(20);
    for (const mod of [
      'contratos',
      'calidad',
      'post_venta',
      'liquidaciones',
      'valorizaciones',
      'rentabilidad',
      'pagos_personal',
      'biblioteca_academia',
      'reportes',
    ] as const) {
      expect(crece).toContain(mod);
      expect(isModuleIncludedInPlan(mod, 'inicia')).toBe(false);
      expect(getRequiredPlanBadgeLabel(resolveModuleBySlug(mod)!.minPlan)).toBe(
        'Disponible en plan Crece',
      );
    }

    expect(empresa).toHaveLength(23);
    for (const mod of ['caja_bancos', 'marketing', 'sitio_web_reservas'] as const) {
      expect(empresa).toContain(mod);
      expect(isModuleIncludedInPlan(mod, 'crece')).toBe(false);
      expect(getRequiredPlanBadgeLabel(resolveModuleBySlug(mod)!.minPlan)).toBe(
        'Disponible en plan Empresa',
      );
    }
  });

  it('resolves slugs and legacy aliases cleanly', () => {
    expect(resolveModuleBySlug('postventa')?.code).toBe('post_venta');
    expect(resolveModuleBySlug('post_venta')?.href).toBe('/dashboard/postventa');
    expect(resolveModuleBySlug('caja')?.code).toBe('caja_bancos');
    expect(resolveModuleBySlug('pagos-personal')?.code).toBe('pagos_personal');
    expect(resolveModuleBySlug('academia')?.code).toBe('biblioteca_academia');
    expect(resolveModuleBySlug('sitio-web')?.code).toBe('sitio_web_reservas');
    expect(resolveModuleBySlug('ocurrencias')?.code).toBe('ocurrencias');
    expect(resolveModuleBySlug('contratos')?.isPronto).toBe(true);
    expect(resolveModuleBySlug('calidad')?.isPronto).toBe(true);
    expect(resolveModuleBySlug('valorizaciones')?.isPronto).toBe(true);
    expect(resolveModuleBySlug('tiempo')?.label).toBe('Tiempo y asistencia');
  });

  it('filters modules by operation model (comun, visita, contrato, ambos)', () => {
    const visitaOnly = CANONICAL_MODULES.filter((m) => m.modelo === 'visita').map((m) => m.code);
    const contratoOnly = CANONICAL_MODULES.filter((m) => m.modelo === 'contrato').map(
      (m) => m.code,
    );
    expect(visitaOnly).toEqual(['post_venta', 'marketing', 'sitio_web_reservas']);
    expect(contratoOnly).toEqual(['contratos', 'calidad', 'valorizaciones']);

    expect(isModuleVisibleForOperationModel('comun', 'visita')).toBe(true);
    expect(isModuleVisibleForOperationModel('comun', 'contrato')).toBe(true);
    expect(isModuleVisibleForOperationModel('visita', 'visita')).toBe(true);
    expect(isModuleVisibleForOperationModel('visita', 'contrato')).toBe(false);
    expect(isModuleVisibleForOperationModel('contrato', 'visita')).toBe(false);
    expect(isModuleVisibleForOperationModel('contrato', 'contrato')).toBe(true);
    expect(isModuleVisibleForOperationModel('visita', 'ambos')).toBe(true);
    expect(isModuleVisibleForOperationModel('contrato', 'ambos')).toBe(true);
    expect(isModuleVisibleForOperationModel('visita', null)).toBe(true);
    expect(isModuleVisibleForOperationModel('contrato', undefined)).toBe(true);
  });

  it('never defaults null profile codes to admin in isTenantAdminRole', () => {
    expect(isTenantAdminRole(true, null)).toBe(true);
    expect(isTenantAdminRole(false, 'admin')).toBe(true);
    expect(isTenantAdminRole(false, 'administrador')).toBe(true);
    expect(isTenantAdminRole(false, null)).toBe(false);
    expect(isTenantAdminRole(false, '')).toBe(false);
    expect(isTenantAdminRole(false, 'ventas')).toBe(false);
  });

  it('normalizes legacy module arrays without keeping container or retired names', () => {
    const normalized = normalizeModuleCodesToCanonical([
      'calendario_trabajos',
      'cobranzas_comprobantes',
      'ocurrencias',
      'configuraciones',
      'academia',
      'sitio_web',
    ]);

    expect(normalized).toEqual([
      'calendario',
      'trabajos',
      'ocurrencias',
      'cobranzas',
      'comprobantes',
      'biblioteca_academia',
      'sitio_web_reservas',
    ]);

    expect(
      normalizeModuleCodesToCanonical([
        'convenios',
        'postventa',
        'caja',
        'biblioteca',
        'sitio-web',
        'finanzas',
      ]),
    ).toEqual([
      'post_venta',
      'cobranzas',
      'comprobantes',
      'liquidaciones',
      'caja_bancos',
      'rentabilidad',
      'biblioteca_academia',
      'sitio_web_reservas',
    ]);
  });

  it('enforces uniqueness across codes, slugs, hrefs, shortHeaderCodes, contiguous orden, and alias resolution', () => {
    expect(new Set(CANONICAL_MODULES.map((m) => m.code)).size).toBe(23);
    expect(new Set(CANONICAL_MODULES.map((m) => m.slug)).size).toBe(23);
    expect(new Set(CANONICAL_MODULES.map((m) => m.href)).size).toBe(23);
    expect(new Set(CANONICAL_MODULES.map((m) => m.shortHeaderCode)).size).toBe(23);
    expect(CANONICAL_MODULES.map((m) => m.orden)).toEqual(
      Array.from({ length: 23 }, (_, i) => i + 1),
    );

    for (const mod of CANONICAL_MODULES) {
      expect(isCanonicalModuleCode(mod.code)).toBe(true);
      expect(getCanonicalModuleMeta(mod.code)?.href).toBe(mod.href);
      expect(resolveModuleBySlug(mod.slug)?.code).toBe(mod.code);
      for (const alias of mod.aliasSlugs) {
        expect(resolveModuleBySlug(alias)?.code).toBe(mod.code);
      }
    }

    expect(isCanonicalModuleCode('inexistente')).toBe(false);
    expect(getCanonicalModuleMeta('inexistente')).toBeNull();
    expect(resolveModuleBySlug('   ')).toBeNull();
    expect(isModuleVisibleForOperationModel('contrato', 'modelo_desconocido')).toBe(true);
  });

  it('computes firstAllowedDashboardPath in strict Sidebar order and returns null for 0 modules', () => {
    expect(getFirstAllowedDashboardPath(['cotizaciones', 'clientes', 'cobranzas'], false)).toBe(
      '/dashboard/clientes',
    );
    expect(getFirstAllowedDashboardPath(['reportes'], false)).toBe('/dashboard/reportes');
    expect(getFirstAllowedDashboardPath([], true)).toBe('/dashboard/configuraciones');
    expect(getFirstAllowedDashboardPath([], false)).toBeNull();
  });

  it('exposes plan tooltips and PLANS_CATALOG with Inicia, Crece, and Empresa pricing', () => {
    expect(getRequiredPlanTooltip('inicia')).toBe('Incluido en el plan Inicia');
    expect(getRequiredPlanTooltip('crece')).toBe('Disponible desde el plan Crece');
    expect(getRequiredPlanTooltip('empresa')).toBe('Disponible desde el plan Empresa');

    expect(PLANS_CATALOG.map((p) => p.codigo)).toEqual(['inicia', 'crece', 'empresa']);
    expect(PLANS_CATALOG[0]).toMatchObject({
      codigo: 'inicia',
      precioMensual: 89,
      precioAnual: 890,
      usuariosIncluidos: 3,
    });
    expect(PLANS_CATALOG[1]).toMatchObject({
      codigo: 'crece',
      precioMensual: 189,
      precioAnual: 1890,
      usuariosIncluidos: 8,
      recomendado: true,
    });
    expect(PLANS_CATALOG[2]).toMatchObject({
      codigo: 'empresa',
      precioMensual: 349,
      precioAnual: 3490,
      usuariosIncluidos: 15,
    });
  });
});
