import React, { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Database,
  Download,
  Moon,
  Plus,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CONFIG_DEFAULT,
  clearAllUserData,
  db,
  exportDatabaseBackup,
  importDatabaseBackup,
} from '../db/database';
import type { IntervaloModo, RespaldoCompleto } from '../db/types';
import { formatDateShort, intervaloLabel, todayISO } from '../utils/format';
import { downloadFile } from '../utils/image';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/Toast';

export const AjustesView: React.FC = () => {
  const { showToast } = useToast();
  const config = useLiveQuery(() => db.configuracion.get('app'), []) ?? CONFIG_DEFAULT;
  const modos = useLiveQuery(() => db.modos.toArray(), []) ?? [];
  const counts = useLiveQuery(async () => {
    const [participantes, sesiones, pagos] = await Promise.all([
      db.participantes.count(),
      db.sesiones.count(),
      db.pagosCuotas.count(),
    ]);
    return { participantes, sesiones, pagos };
  }, []) ?? { participantes: 0, sesiones: 0, pagos: 0 };

  const [nombreAdmin, setNombreAdmin] = useState(config.nombreAdmin);
  const [moneda, setMoneda] = useState(config.moneda);
  const [codigoPais, setCodigoPais] = useState(config.codigoPais);
  const [storageInfo, setStorageInfo] = useState<string>('');
  const [pendingBackup, setPendingBackup] = useState<RespaldoCompleto | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Custom modo state
  const [modoNombre, setModoNombre] = useState('');
  const [modoIntervalo, setModoIntervalo] = useState<IntervaloModo>('days');
  const [modoCantidad, setModoCantidad] = useState(10);

  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNombreAdmin(config.nombreAdmin);
    setMoneda(config.moneda);
    setCodigoPais(config.codigoPais);
  }, [config.nombreAdmin, config.moneda, config.codigoPais]);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      navigator.storage
        .estimate()
        .then((est) => {
          const usedMb = ((est.usage ?? 0) / (1024 * 1024)).toFixed(2);
          setStorageInfo(`${usedMb} MB usados en este dispositivo`);
        })
        .catch(() => {});
    }
  }, [counts.participantes, counts.sesiones, counts.pagos]);

  const savePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    await db.configuracion.put({
      ...config,
      key: 'app',
      nombreAdmin: nombreAdmin.trim(),
      moneda: moneda.trim() || 'Bs.',
      codigoPais: codigoPais.replace(/\D/g, '') || '591',
    });
    showToast('Preferencias guardadas.');
  };

  const toggleTheme = async (tema: 'light' | 'dark') => {
    await db.configuracion.put({ ...config, key: 'app', tema });
    document.documentElement.classList.toggle('dark', tema === 'dark');
  };

  const handleExportBackup = async () => {
    try {
      const data = await exportDatabaseBackup();
      const json = JSON.stringify(data, null, 2);
      downloadFile(json, `respaldo-pasanaku-${todayISO()}.json`, 'application/json');
      showToast('Respaldo descargado. Guárdalo en Drive o WhatsApp.');
    } catch {
      showToast('No se pudo generar el respaldo.', 'error');
    }
  };

  const handlePickImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as RespaldoCompleto;
      if (parsed.app !== 'Pasanaku Digital' || !Array.isArray(parsed.participantes)) {
        throw new Error('Archivo de respaldo no válido.');
      }
      setPendingBackup(parsed);
    } catch {
      showToast('El archivo seleccionado no es un respaldo válido.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const confirmImport = async () => {
    if (!pendingBackup) return;
    try {
      await importDatabaseBackup(pendingBackup);
      showToast('Respaldo restaurado correctamente.');
      setPendingBackup(null);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleAddModo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modoNombre.trim() || modoCantidad < 1) return;
    await db.modos.add({
      nombre: modoNombre.trim(),
      intervalo: modoIntervalo,
      cantidad_intervalo: Number(modoCantidad),
      esBase: false,
    });
    setModoNombre('');
    setModoCantidad(10);
    showToast('Frecuencia personalizada agregada.');
  };

  const handleResetAll = async () => {
    await clearAllUserData();
    setConfirmReset(false);
    showToast('Todos los datos locales fueron eliminados.', 'info');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#11211C] dark:text-[#ECF2F0]">
          Ajustes y respaldo local
        </h1>
        <p className="mt-1 text-sm text-[#546660] dark:text-[#98ADA6]">
          Gestiona la instalación en Android, copias de seguridad y frecuencias de pago.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Android Install + Local Database */}
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#E2E8E5] bg-white p-5 dark:border-[#21312B] dark:bg-[#13201C]">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8F4F1] text-[#0D7A63] dark:bg-[#143029] dark:text-emerald-400">
                <Database className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#11211C] dark:text-[#ECF2F0]">
                  Base de datos local (IndexedDB)
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#546660] dark:text-[#98ADA6]">
                  Todos los participantes, QR, sorteos y cobros se guardan dentro de tu teléfono.
                  Funciona sin internet.
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#F6F8F7] p-3 text-center dark:bg-[#0F1916]">
              <div>
                <p className="font-mono text-lg font-bold text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
                  {counts.participantes}
                </p>
                <p className="text-[11px] text-[#6B7E77] dark:text-[#869C94]">Personas</p>
              </div>
              <div>
                <p className="font-mono text-lg font-bold text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
                  {counts.sesiones}
                </p>
                <p className="text-[11px] text-[#6B7E77] dark:text-[#869C94]">Sesiones</p>
              </div>
              <div>
                <p className="font-mono text-lg font-bold text-[#11211C] tabular-nums dark:text-[#ECF2F0]">
                  {counts.pagos}
                </p>
                <p className="text-[11px] text-[#6B7E77] dark:text-[#869C94]">Pagos</p>
              </div>
            </div>

            {storageInfo && (
              <p className="mt-3 text-xs text-[#6B7E77] dark:text-[#869C94]">
                Espacio ocupado: {storageInfo}
                {config.ultimoRespaldo && ` · Último respaldo: ${formatDateShort(config.ultimoRespaldo)}`}
              </p>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={handleExportBackup}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0D7A63] px-4 text-sm font-semibold text-white hover:bg-[#0A624F]"
              >
                <Download className="h-4 w-4" />
                Exportar respaldo
              </button>
              <input
                ref={importRef}
                type="file"
                accept="application/json,.json"
                onChange={handlePickImport}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => importRef.current?.click()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#DCE4E0] bg-white px-4 text-sm font-medium text-[#11211C] hover:bg-[#F3F6F5] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-[#ECF2F0]"
              >
                <Upload className="h-4 w-4" />
                Restaurar JSON
              </button>
            </div>

            <div className="mt-3">
              <PWAInstallButton />
            </div>
          </div>

          {/* Preferences */}
          <form
            onSubmit={savePreferences}
            className="space-y-4 rounded-2xl border border-[#E2E8E5] bg-white p-5 dark:border-[#21312B] dark:bg-[#13201C]"
          >
            <h2 className="text-base font-bold text-[#11211C] dark:text-[#ECF2F0]">
              Preferencias generales
            </h2>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                Tu nombre (administrador)
              </label>
              <input
                type="text"
                value={nombreAdmin}
                onChange={(e) => setNombreAdmin(e.target.value)}
                placeholder="Ej. Juan Carlos"
                className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                  Moneda
                </label>
                <input
                  type="text"
                  value={moneda}
                  onChange={(e) => setMoneda(e.target.value)}
                  placeholder="Bs."
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                  Código país WhatsApp
                </label>
                <input
                  type="text"
                  value={codigoPais}
                  onChange={(e) => setCodigoPais(e.target.value)}
                  placeholder="591"
                  className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 font-mono text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                />
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                Apariencia
              </span>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#E9EFEC] p-1 dark:bg-[#182722]">
                <button
                  type="button"
                  onClick={() => toggleTheme('light')}
                  className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
                    config.tema !== 'dark'
                      ? 'bg-white text-[#11211C] shadow-sm'
                      : 'text-[#546660] dark:text-[#98ADA6]'
                  }`}
                >
                  <Sun className="h-4 w-4" />
                  Claro
                </button>
                <button
                  type="button"
                  onClick={() => toggleTheme('dark')}
                  className={`flex min-h-[40px] items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
                    config.tema === 'dark'
                      ? 'bg-[#243831] text-white shadow-sm'
                      : 'text-[#546660] dark:text-[#98ADA6]'
                  }`}
                >
                  <Moon className="h-4 w-4" />
                  Oscuro
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#0D7A63] px-4 text-sm font-semibold text-white hover:bg-[#0A624F]"
            >
              Guardar preferencias
            </button>
          </form>
        </div>

        {/* Custom Frequencies + Danger Zone */}
        <div className="space-y-5">
          <div className="rounded-2xl border border-[#E2E8E5] bg-white p-5 dark:border-[#21312B] dark:bg-[#13201C]">
            <h2 className="text-base font-bold text-[#11211C] dark:text-[#ECF2F0]">
              Modos y frecuencias
            </h2>
            <p className="mt-1 text-xs text-[#546660] dark:text-[#98ADA6]">
              Incluye los 8 modos clásicos y te permite añadir intervalos personalizados.
            </p>

            <ul className="mt-3 max-h-60 divide-y divide-[#EDF1EF] overflow-y-auto text-sm dark:divide-[#1E2E28]">
              {modos.map((m) => (
                <li key={m.id} className="flex items-center justify-between py-2.5">
                  <span className="font-medium text-[#11211C] dark:text-[#ECF2F0]">{m.nombre}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#6B7E77] dark:text-[#869C94]">
                      {intervaloLabel(m.intervalo, m.cantidad_intervalo)}
                    </span>
                    {!m.esBase && m.id && (
                      <button
                        type="button"
                        onClick={async () => {
                          await db.modos.delete(m.id!);
                          showToast('Frecuencia eliminada.', 'info');
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-700 hover:bg-rose-50 dark:text-rose-400"
                        aria-label={`Eliminar ${m.nombre}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            <form
              onSubmit={handleAddModo}
              className="mt-4 space-y-2.5 border-t border-[#EDF1EF] pt-4 dark:border-[#1E2E28]"
            >
              <p className="text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                Agregar frecuencia personalizada
              </p>
              <input
                type="text"
                value={modoNombre}
                onChange={(e) => setModoNombre(e.target.value)}
                placeholder="Ej. Cada 10 días"
                className="min-h-[42px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={modoCantidad}
                  onChange={(e) => setModoCantidad(Number(e.target.value))}
                  className="min-h-[42px] w-20 rounded-xl border border-[#DCE4E0] bg-white px-3 text-center font-mono text-sm text-[#11211C] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                />
                <select
                  value={modoIntervalo}
                  onChange={(e) => setModoIntervalo(e.target.value as IntervaloModo)}
                  className="min-h-[42px] flex-1 rounded-xl border border-[#DCE4E0] bg-white px-3 text-sm text-[#11211C] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0]"
                >
                  <option value="days">Días</option>
                  <option value="weeks">Semanas</option>
                  <option value="months">Meses</option>
                  <option value="years">Años</option>
                </select>
                <button
                  type="submit"
                  className="flex min-h-[42px] items-center gap-1 rounded-xl bg-[#0D7A63] px-3.5 text-xs font-semibold text-white hover:bg-[#0A624F]"
                >
                  <Plus className="h-4 w-4" />
                  Añadir
                </button>
              </div>
            </form>
          </div>

          <div className="rounded-2xl border border-rose-200 bg-white p-5 dark:border-rose-900/50 dark:bg-[#13201C]">
            <h2 className="text-base font-bold text-rose-800 dark:text-rose-400">
              Reiniciar datos locales
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#546660] dark:text-[#98ADA6]">
              Elimina todos los participantes, sesiones y pagos guardados en este navegador.
              Exporta un respaldo antes si deseas conservarlos.
            </p>
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-800 transition-colors hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
            >
              <Trash2 className="h-4 w-4" />
              Borrar base de datos local
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={!!pendingBackup}
        title="Restaurar respaldo"
        message={`Se reemplazarán tus datos actuales por el respaldo con ${pendingBackup?.participantes.length ?? 0} participantes y ${pendingBackup?.sesiones.length ?? 0} sesiones. ¿Deseas continuar?`}
        confirmLabel="Sí, restaurar"
        onConfirm={confirmImport}
        onCancel={() => setPendingBackup(null)}
      />

      <ConfirmDialog
        open={confirmReset}
        title="Borrar todos los datos"
        message="Esta acción eliminará permanentemente tus participantes, sesiones, cronogramas y pagos de este teléfono. No se puede deshacer."
        confirmLabel="Borrar todo"
        destructive
        onConfirm={handleResetAll}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
};
