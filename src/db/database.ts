import Dexie, { type Table } from 'dexie';
import type {
  ConfiguracionApp,
  Modo,
  PagoCuota,
  Participante,
  RespaldoCompleto,
  Sesion,
  SesionCronograma,
  SesionParticipante,
} from './types';

export const MODOS_BASE: Omit<Modo, 'id'>[] = [
  { nombre: 'Diario', intervalo: 'days', cantidad_intervalo: 1, esBase: true },
  { nombre: 'Semanal', intervalo: 'weeks', cantidad_intervalo: 1, esBase: true },
  { nombre: 'Quincenal', intervalo: 'weeks', cantidad_intervalo: 2, esBase: true },
  { nombre: 'Mensual', intervalo: 'months', cantidad_intervalo: 1, esBase: true },
  { nombre: 'Bimensual', intervalo: 'months', cantidad_intervalo: 2, esBase: true },
  { nombre: 'Trimestral', intervalo: 'months', cantidad_intervalo: 3, esBase: true },
  { nombre: 'Semestral', intervalo: 'months', cantidad_intervalo: 6, esBase: true },
  { nombre: 'Anual', intervalo: 'years', cantidad_intervalo: 1, esBase: true },
];

export const CONFIG_DEFAULT: ConfiguracionApp = {
  key: 'app',
  moneda: 'Bs.',
  codigoPais: '591',
  nombreAdmin: '',
  tema: 'light',
};

export class PasanakuDatabase extends Dexie {
  participantes!: Table<Participante, number>;
  modos!: Table<Modo, number>;
  sesiones!: Table<Sesion, number>;
  sesionCronogramas!: Table<SesionCronograma, number>;
  sesionParticipantes!: Table<SesionParticipante, number>;
  pagosCuotas!: Table<PagoCuota, number>;
  configuracion!: Table<ConfiguracionApp, string>;
  securityKeys!: Table<{ key: string; cryptoKey: CryptoKey }, string>;

  constructor() {
    super('PasanakuDigitalDB');
    this.version(1).stores({
      participantes: '++id, nombre, celular, email, estado',
      modos: '++id, nombre, intervalo, cantidad_intervalo',
      sesiones: '++id, nombre_sesion, fecha_inicio, modo_id, estado',
      sesionCronogramas: '++id, sesion_id, numero, fecha, procesado',
      sesionParticipantes: '++id, sesion_id, participante_id, sesioncronograma_id',
      pagosCuotas:
        '++id, [sesion_id+cronograma_id+sesion_participante_id], sesion_id, cronograma_id, sesion_participante_id, estado',
      configuracion: 'key',
    });
    this.version(2).stores({
      participantes: '++id, nombre, celular, email, estado',
      modos: '++id, nombre, intervalo, cantidad_intervalo',
      sesiones: '++id, nombre_sesion, fecha_inicio, modo_id, estado',
      sesionCronogramas: '++id, sesion_id, numero, fecha, procesado',
      sesionParticipantes: '++id, sesion_id, participante_id, sesioncronograma_id',
      pagosCuotas:
        '++id, [sesion_id+cronograma_id+sesion_participante_id], sesion_id, cronograma_id, sesion_participante_id, estado',
      configuracion: 'key',
      securityKeys: 'key',
    });
  }
}

export const db = new PasanakuDatabase();

let initPromise: Promise<void> | null = null;

export async function initializeDatabase(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const modosCount = await db.modos.count();
    if (modosCount === 0) {
      await db.modos.bulkAdd(MODOS_BASE as Modo[]);
    }
    const config = await db.configuracion.get('app');
    if (!config) {
      await db.configuracion.put(CONFIG_DEFAULT);
    }
    // Request persistent storage on Android Chrome so the local DB is protected from eviction
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
      try {
        await navigator.storage.persist();
      } catch {
        // Ignore if browser denies persistence silently
      }
    }
  })();
  return initPromise;
}

export async function exportDatabaseBackup(): Promise<RespaldoCompleto> {
  const [
    participantes,
    modos,
    sesiones,
    sesionCronogramas,
    sesionParticipantes,
    pagosCuotas,
    configuracion,
  ] = await Promise.all([
    db.participantes.toArray(),
    db.modos.toArray(),
    db.sesiones.toArray(),
    db.sesionCronogramas.toArray(),
    db.sesionParticipantes.toArray(),
    db.pagosCuotas.toArray(),
    db.configuracion.get('app'),
  ]);

  const now = new Date().toISOString();
  if (configuracion) {
    await db.configuracion.update('app', { ultimoRespaldo: now });
  }

  return {
    version: 1,
    exportadoEn: now,
    app: 'Pasanaku Digital',
    participantes,
    modos,
    sesiones,
    sesionCronogramas,
    sesionParticipantes,
    pagosCuotas,
    configuracion: configuracion ? { ...configuracion, ultimoRespaldo: now } : { ...CONFIG_DEFAULT, ultimoRespaldo: now },
  };
}

export async function importDatabaseBackup(backup: RespaldoCompleto): Promise<void> {
  if (!backup || backup.app !== 'Pasanaku Digital' || !Array.isArray(backup.participantes)) {
    throw new Error('El archivo no es un respaldo válido de Pasanaku Digital.');
  }

  await db.transaction(
    'rw',
    [
      db.participantes,
      db.modos,
      db.sesiones,
      db.sesionCronogramas,
      db.sesionParticipantes,
      db.pagosCuotas,
      db.configuracion,
    ],
    async () => {
      await Promise.all([
        db.participantes.clear(),
        db.modos.clear(),
        db.sesiones.clear(),
        db.sesionCronogramas.clear(),
        db.sesionParticipantes.clear(),
        db.pagosCuotas.clear(),
      ]);

      if (backup.modos?.length) {
        await db.modos.bulkPut(backup.modos);
      } else {
        await db.modos.bulkAdd(MODOS_BASE as Modo[]);
      }
      if (backup.participantes?.length) {
        await db.participantes.bulkPut(backup.participantes);
      }
      if (backup.sesiones?.length) {
        await db.sesiones.bulkPut(backup.sesiones);
      }
      if (backup.sesionCronogramas?.length) {
        await db.sesionCronogramas.bulkPut(backup.sesionCronogramas);
      }
      if (backup.sesionParticipantes?.length) {
        await db.sesionParticipantes.bulkPut(backup.sesionParticipantes);
      }
      if (backup.pagosCuotas?.length) {
        await db.pagosCuotas.bulkPut(backup.pagosCuotas);
      }
      if (backup.configuracion) {
        await db.configuracion.put({ ...CONFIG_DEFAULT, ...backup.configuracion, key: 'app' });
      }
    },
  );
}

export async function clearAllUserData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.participantes,
      db.sesiones,
      db.sesionCronogramas,
      db.sesionParticipantes,
      db.pagosCuotas,
    ],
    async () => {
      await Promise.all([
        db.participantes.clear(),
        db.sesiones.clear(),
        db.sesionCronogramas.clear(),
        db.sesionParticipantes.clear(),
        db.pagosCuotas.clear(),
      ]);
    },
  );
}
