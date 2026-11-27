import type { Categoria, Regla } from '../analisis/motor';
import { REGLAS_ESTILO } from './estilo';
import { REGLAS_OBSOLETO, REGLAS_RENDIMIENTO } from './roblox';
import { REGLAS_ERRORES, REGLAS_SEGURIDAD } from './seguridad';

/** Todas las reglas, de las más graves a las de estilo. */
export const REGLAS: Regla[] = [...REGLAS_SEGURIDAD, ...REGLAS_ERRORES, ...REGLAS_RENDIMIENTO, ...REGLAS_OBSOLETO, ...REGLAS_ESTILO];

export const NOMBRE_CATEGORIA: Record<Categoria, string> = {
  seguridad: 'Seguridad',
  errores: 'Errores',
  rendimiento: 'Rendimiento',
  obsoleto: 'API obsoleta',
  estilo: 'Estilo',
};

export const porId = (id: string) => REGLAS.find((r) => r.id === id);
