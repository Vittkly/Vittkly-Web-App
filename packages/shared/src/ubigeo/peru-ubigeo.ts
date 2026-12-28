import ubigeoInei from 'ubigeo-peru/src/ubigeo-inei.json';

interface RawUbigeoRow {
  departamento: string;
  provincia: string;
  distrito: string;
  nombre: string;
}

export const DEFAULT_UBIGEO_DEPARTAMENTO = 'Lima';
export const DEFAULT_UBIGEO_PROVINCIA = 'Lima';

const rows: RawUbigeoRow[] = (ubigeoInei as RawUbigeoRow[]).map((row) => {
  const nombre = row.nombre.trim();
  // Normaliza 3 anomalías conocidas del dataset upstream `ubigeo-inei.json` sin mutar node_modules:
  // - Amazonas/Bagua: provincia '00' en lugar de '02' (dejaba huérfanos los 6 distritos 01/02/*)
  // - Loreto/Putumayo (16/08): etiquetada como 'Maynas' (colisionaba con 16/01 y ocultaba Iquitos)
  // - San Martín/Bellavista (22/02): etiquetada como 'San Martín' (colisionaba con 22/09)
  if (
    row.departamento === '01' &&
    row.provincia === '00' &&
    row.distrito === '00' &&
    nombre === 'Bagua'
  ) {
    return { ...row, provincia: '02' };
  }
  if (
    row.departamento === '16' &&
    row.provincia === '08' &&
    row.distrito === '00' &&
    nombre === 'Maynas'
  ) {
    return { ...row, nombre: 'Putumayo' };
  }
  if (
    row.departamento === '22' &&
    row.provincia === '02' &&
    row.distrito === '00' &&
    nombre === 'San Martín'
  ) {
    return { ...row, nombre: 'Bellavista' };
  }
  return row;
});

const departmentCodeByName = new Map<string, string>();
const departmentNames: string[] = [];
const provincesByDepartment = new Map<string, string[]>();
const provinceCodeByKey = new Map<string, string>();
const districtsByProvinceKey = new Map<string, string[]>();

for (const row of rows) {
  const name = row.nombre.trim();
  if (row.provincia === '00' && row.distrito === '00') {
    if (
      !departmentCodeByName.has(name) &&
      !Array.from(departmentCodeByName.values()).includes(row.departamento)
    ) {
      departmentCodeByName.set(name, row.departamento);
      departmentNames.push(name);
    }
  }
}

const departmentNameByCode = new Map<string, string>();
for (const [name, code] of departmentCodeByName.entries()) {
  departmentNameByCode.set(code, name);
}

for (const row of rows) {
  const depName = departmentNameByCode.get(row.departamento);
  if (!depName) continue;
  const name = row.nombre.trim();

  if (row.provincia !== '00' && row.distrito === '00') {
    const list = provincesByDepartment.get(depName) ?? [];
    if (!list.includes(name)) {
      list.push(name);
      provincesByDepartment.set(depName, list);
    }
    provinceCodeByKey.set(`${depName}::${name}`, `${row.departamento}:${row.provincia}`);
  }
}

const provinceNameByCodes = new Map<string, { depName: string; provName: string }>();
for (const [key, codes] of provinceCodeByKey.entries()) {
  const [depName, provName] = key.split('::');
  if (depName && provName) {
    provinceNameByCodes.set(codes, { depName, provName });
  }
}

for (const row of rows) {
  if (row.provincia === '00' || row.distrito === '00') continue;
  const info = provinceNameByCodes.get(`${row.departamento}:${row.provincia}`);
  if (!info) continue;
  const key = `${info.depName}::${info.provName}`;
  const list = districtsByProvinceKey.get(key) ?? [];
  const name = row.nombre.trim();
  if (!list.includes(name)) {
    list.push(name);
    districtsByProvinceKey.set(key, list);
  }
}

departmentNames.sort((a, b) => a.localeCompare(b, 'es'));
for (const [dep, list] of provincesByDepartment.entries()) {
  list.sort((a, b) => a.localeCompare(b, 'es'));
  provincesByDepartment.set(dep, list);
}
for (const [key, list] of districtsByProvinceKey.entries()) {
  list.sort((a, b) => a.localeCompare(b, 'es'));
  districtsByProvinceKey.set(key, list);
}

export function getPeruDepartments(): string[] {
  return departmentNames;
}

export function getPeruProvinces(departamento: string): string[] {
  if (!departamento) return [];
  return provincesByDepartment.get(departamento.trim()) ?? [];
}

export function getPeruDistricts(departamento: string, provincia: string): string[] {
  if (!departamento || !provincia) return [];
  return districtsByProvinceKey.get(`${departamento.trim()}::${provincia.trim()}`) ?? [];
}

export function formatUbigeoCiudad(
  departamento?: string | null,
  provincia?: string | null,
  distrito?: string | null,
): string {
  return [departamento, provincia, distrito]
    .map((part) => (part ?? '').trim())
    .filter(Boolean)
    .join(' / ');
}

export function parseUbigeoFromCiudad(
  ciudad?: string | null,
  departamento?: string | null,
  provincia?: string | null,
  distrito?: string | null,
): { departamento: string; provincia: string; distrito: string } {
  const rawDep = (departamento ?? '').trim();
  const rawProv = (provincia ?? '').trim();
  const rawDist = (distrito ?? '').trim();

  if (rawDep && departmentCodeByName.has(rawDep)) {
    const validProvs = getPeruProvinces(rawDep);
    const validProv = validProvs.includes(rawProv) ? rawProv : (validProvs[0] ?? '');
    const validDists = getPeruDistricts(rawDep, validProv);
    const validDist = validDists.includes(rawDist) ? rawDist : '';
    return { departamento: rawDep, provincia: validProv, distrito: validDist };
  }

  const raw = (ciudad ?? '').trim();
  if (raw) {
    const parts = raw
      .split(/[\/,]+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0 && p.toLowerCase() !== 'perú' && p.toLowerCase() !== 'peru');

    if (parts.length > 0 && departmentCodeByName.has(parts[0]!)) {
      const dep = parts[0]!;
      const validProvs = getPeruProvinces(dep);
      const prov = parts[1] && validProvs.includes(parts[1]) ? parts[1] : (validProvs[0] ?? '');
      const validDists = getPeruDistricts(dep, prov);
      const dist = parts[2] && validDists.includes(parts[2]) ? parts[2] : '';
      return { departamento: dep, provincia: prov, distrito: dist };
    }
  }

  return {
    departamento: DEFAULT_UBIGEO_DEPARTAMENTO,
    provincia: DEFAULT_UBIGEO_PROVINCIA,
    distrito: '',
  };
}
