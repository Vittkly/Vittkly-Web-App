import { describe, expect, it } from 'vitest';
import {
  DEFAULT_UBIGEO_DEPARTAMENTO,
  DEFAULT_UBIGEO_PROVINCIA,
  formatUbigeoCiudad,
  getPeruDepartments,
  getPeruDistricts,
  getPeruProvinces,
  parseUbigeoFromCiudad,
} from '../ubigeo/peru-ubigeo';
import { getPeruDepartments as reExportedGetPeruDepartments } from '../index';

describe('peru-ubigeo', () => {
  it('re-exports ubigeo helpers from package root', () => {
    expect(reExportedGetPeruDepartments).toBe(getPeruDepartments);
  });

  it('exposes exactly 25 unique Peruvian departments sorted in Spanish locale order', () => {
    const departments = getPeruDepartments();
    expect(departments).toHaveLength(25);
    expect(new Set(departments).size).toBe(25);

    const expectedSorted = [...departments].sort((a, b) => a.localeCompare(b, 'es'));
    expect(departments).toEqual(expectedSorted);

    for (const required of [
      'Amazonas',
      'Arequipa',
      'Callao',
      'Cusco',
      'Lima',
      'Loreto',
      'Piura',
      'Ucayali',
    ]) {
      expect(departments).toContain(required);
    }

    // Bagua is a province of Amazonas, never a department
    expect(departments).not.toContain('Bagua');
  });

  it('maintains hierarchical integrity across all loaded departments, provinces, and districts', () => {
    const departments = getPeruDepartments();
    let totalProvinces = 0;
    let totalDistricts = 0;

    for (const dep of departments) {
      expect(dep.trim()).toBe(dep);
      const provinces = getPeruProvinces(dep);
      expect(provinces.length, `department ${dep} should have provinces`).toBeGreaterThan(0);
      expect(new Set(provinces).size).toBe(provinces.length);
      expect(provinces).toEqual([...provinces].sort((a, b) => a.localeCompare(b, 'es')));

      totalProvinces += provinces.length;

      for (const prov of provinces) {
        expect(prov.trim()).toBe(prov);
        const districts = getPeruDistricts(dep, prov);
        expect(districts.length, `province ${dep}/${prov} should have districts`).toBeGreaterThan(
          0,
        );
        expect(new Set(districts).size).toBe(districts.length);
        expect(districts).toEqual([...districts].sort((a, b) => a.localeCompare(b, 'es')));
        totalDistricts += districts.length;
      }
    }

    expect(totalProvinces).toBe(196);
    expect(totalDistricts).toBe(1874);
  });

  it('recovers the 3 upstream ubigeo-inei.json anomalies (Bagua, Maynas/Iquitos vs Putumayo, Bellavista vs San Martín)', () => {
    expect(getPeruProvinces('Amazonas')).toContain('Bagua');
    expect(getPeruDistricts('Amazonas', 'Bagua')).toHaveLength(6);
    expect(getPeruDistricts('Amazonas', 'Bagua')).toContain('Bagua');

    expect(getPeruProvinces('Loreto')).toContain('Maynas');
    expect(getPeruProvinces('Loreto')).toContain('Putumayo');
    expect(getPeruDistricts('Loreto', 'Maynas')).toContain('Iquitos');
    expect(getPeruDistricts('Loreto', 'Putumayo')).toContain('Putumayo');

    expect(getPeruProvinces('San Martín')).toContain('Bellavista');
    expect(getPeruProvinces('San Martín')).toContain('San Martín');
    expect(getPeruDistricts('San Martín', 'Bellavista')).toContain('Bellavista');
    expect(getPeruDistricts('San Martín', 'San Martín')).toContain('Tarapoto');
  });

  it('resolves canonical defaults (Lima / Lima) and Callao accurately', () => {
    expect(DEFAULT_UBIGEO_DEPARTAMENTO).toBe('Lima');
    expect(DEFAULT_UBIGEO_PROVINCIA).toBe('Lima');

    const limaDistricts = getPeruDistricts(DEFAULT_UBIGEO_DEPARTAMENTO, DEFAULT_UBIGEO_PROVINCIA);
    expect(limaDistricts).toHaveLength(43);
    for (const dist of ['Lima', 'Miraflores', 'San Isidro', 'Santiago de Surco', 'Surquillo']) {
      expect(limaDistricts).toContain(dist);
    }

    expect(getPeruProvinces('Callao')).toEqual(['Callao']);
    expect(getPeruDistricts('Callao', 'Callao')).toHaveLength(7);
  });

  it('trims valid lookups and returns empty arrays for empty or unknown codes', () => {
    expect(getPeruProvinces('  Lima  ')).toEqual(getPeruProvinces('Lima'));
    expect(getPeruDistricts(' Lima ', ' Lima ')).toEqual(getPeruDistricts('Lima', 'Lima'));

    expect(getPeruProvinces('')).toEqual([]);
    expect(getPeruProvinces('Atlántida')).toEqual([]);
    expect(getPeruDistricts('', 'Lima')).toEqual([]);
    expect(getPeruDistricts('Lima', '')).toEqual([]);
    expect(getPeruDistricts('Lima', 'Provincia Inexistente')).toEqual([]);
    expect(getPeruDistricts('Cusco', 'Miraflores')).toEqual([]);
  });

  describe('formatUbigeoCiudad', () => {
    it('joins non-empty trimmed ubigeo parts with " / "', () => {
      expect(formatUbigeoCiudad('Lima', 'Lima', 'Miraflores')).toBe('Lima / Lima / Miraflores');
      expect(formatUbigeoCiudad('  Cusco ', null, ' Wanchaq ')).toBe('Cusco / Wanchaq');
      expect(formatUbigeoCiudad(undefined, '', '   ')).toBe('');
    });
  });

  describe('parseUbigeoFromCiudad', () => {
    it('prefers valid explicit departamento/provincia/distrito fields over ciudad string', () => {
      expect(
        parseUbigeoFromCiudad('Cusco / Cusco / Cusco', 'Arequipa', 'Arequipa', 'Yanahuara'),
      ).toEqual({
        departamento: 'Arequipa',
        provincia: 'Arequipa',
        distrito: 'Yanahuara',
      });
    });

    it('falls back to first valid province and empty district when explicit province/district do not belong', () => {
      const result = parseUbigeoFromCiudad(null, 'Arequipa', 'Miraflores', 'Inexistente');
      expect(result.departamento).toBe('Arequipa');
      expect(result.provincia).toBe(getPeruProvinces('Arequipa')[0]);
      expect(result.distrito).toBe('');
    });

    it('parses legacy ciudad strings separated by "/" or "," and strips trailing Perú/Peru', () => {
      expect(parseUbigeoFromCiudad('Lima / Lima / Miraflores')).toEqual({
        departamento: 'Lima',
        provincia: 'Lima',
        distrito: 'Miraflores',
      });
      expect(parseUbigeoFromCiudad('Cusco, Cusco, San Blas, Perú')).toEqual({
        departamento: 'Cusco',
        provincia: 'Cusco',
        distrito: '',
      });
      expect(parseUbigeoFromCiudad('Arequipa, Arequipa, Cayma, Peru')).toEqual({
        departamento: 'Arequipa',
        provincia: 'Arequipa',
        distrito: 'Cayma',
      });
    });

    it('defaults safely to Lima / Lima / "" when ciudad and explicit fields are invalid or empty', () => {
      expect(parseUbigeoFromCiudad('')).toEqual({
        departamento: 'Lima',
        provincia: 'Lima',
        distrito: '',
      });
      expect(parseUbigeoFromCiudad('Ciudad Inventada / Zona 9', null, null, null)).toEqual({
        departamento: 'Lima',
        provincia: 'Lima',
        distrito: '',
      });
    });
  });
});
