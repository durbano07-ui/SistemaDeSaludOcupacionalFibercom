import { lazy } from 'react';

// Pantallas que se cargan de forma perezosa (las de gráficos, junto con su librería, y las
// del administrador, que el médico nunca abre).
export const PantallaCapacitaciones = lazy(() => import('./capacitaciones/PantallaCapacitaciones'));
export const PantallaReportes = lazy(() => import('./reportes/PantallaReportes'));
export const PaginaEstadisticas = lazy(() => import('./admin/PaginaEstadisticas'));
export const PaginaBases = lazy(() => import('./admin/PaginaBases'));
export const PaginaDepartamentos = lazy(() => import('./admin/PaginaDepartamentos'));
export const PaginaUsuarios = lazy(() => import('./admin/PaginaUsuarios'));
export const PaginaRendimiento = lazy(() => import('./admin/PaginaRendimiento'));
export const PaginaLogs = lazy(() => import('./admin/logs/PaginaLogs'));
export const PantallaTutoriales = lazy(() => import('./tutoriales/PantallaTutoriales'));
export const PaginaBaseDatos = lazy(() => import('./admin/base-datos/PaginaBaseDatos'));
