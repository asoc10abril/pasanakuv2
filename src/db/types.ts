export type IntervaloModo = 'days' | 'weeks' | 'months' | 'years';

export type EstadoSesion =
  | 'CREADO'
  | 'SORTEADO'
  | 'EN_PROGRESO'
  | 'FINALIZADO'
  | 'ANULADO';

export type EstadoPagoCuota = 'PENDIENTE' | 'PAGADO' | 'PARCIAL';

export type MetodoPago = 'QR' | 'EFECTIVO' | 'TRANSFERENCIA';

export interface Participante {
  id?: number;
  nombre: string;
  celular: string;
  email?: string;
  qrDataUrl?: string;
  notas?: string;
  estado: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Modo {
  id?: number;
  nombre: string;
  intervalo: IntervaloModo;
  cantidad_intervalo: number;
  esBase?: boolean;
}

export interface Sesion {
  id?: number;
  nombre_sesion: string;
  fecha_inicio: string; // YYYY-MM-DD
  fecha_fin?: string; // YYYY-MM-DD
  cuota: number;
  qrcobroDataUrl?: string;
  qrTokenVersion?: number;
  modo_id: number;
  estado: EstadoSesion;
  notas?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SesionCronograma {
  id?: number;
  sesion_id: number;
  numero: number; // 1..N
  fecha: string; // YYYY-MM-DD
  observaciones?: string;
  fecha_pago?: string; // YYYY-MM-DD
  monto_entregado: number;
  procesado: boolean;
}

export interface SesionParticipante {
  id?: number;
  sesion_id: number;
  participante_id: number;
  sesioncronograma_id: number | null;
  cupo_etiqueta?: string; // e.g., "Cupo 1", "Cupo 2" when duplicate
}

export interface PagoCuota {
  id?: number;
  sesion_id: number;
  cronograma_id: number;
  sesion_participante_id: number;
  estado: EstadoPagoCuota;
  monto_pagado: number;
  metodo?: MetodoPago;
  fecha_pago?: string; // YYYY-MM-DD
  nota?: string;
  updatedAt: string;
}

export interface ConfiguracionApp {
  key: 'app';
  moneda: string;
  codigoPais: string;
  nombreAdmin: string;
  tema: 'light' | 'dark';
  ultimoRespaldo?: string;
}

export interface RespaldoCompleto {
  version: number;
  exportadoEn: string;
  app: 'Pasanaku Digital';
  participantes: Participante[];
  modos: Modo[];
  sesiones: Sesion[];
  sesionCronogramas: SesionCronograma[];
  sesionParticipantes: SesionParticipante[];
  pagosCuotas: PagoCuota[];
  configuracion?: ConfiguracionApp;
}
