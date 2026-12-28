import React, { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  QrCode,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CONFIG_DEFAULT, db } from '../db/database';
import type { Participante } from '../db/types';
import { compressQrImage } from '../utils/image';
import { buildWhatsAppUrl } from '../utils/share';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { QrViewerModal } from '../components/ui/QrViewerModal';
import { useToast } from '../components/ui/Toast';

export const ParticipantesView: React.FC = () => {
  const { showToast } = useToast();
  const participantes = useLiveQuery(() => db.participantes.orderBy('nombre').toArray(), []) ?? [];
  const sesionParticipantes = useLiveQuery(() => db.sesionParticipantes.toArray(), []) ?? [];
  const sesiones = useLiveQuery(() => db.sesiones.toArray(), []) ?? [];
  const config = useLiveQuery(() => db.configuracion.get('app'), []) ?? CONFIG_DEFAULT;

  const [query, setQuery] = useState('');
  const [filterEstado, setFilterEstado] = useState<'todos' | 'activos' | 'inactivos'>('todos');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Participante | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Participante | null>(null);
  const [qrViewer, setQrViewer] = useState<{ title: string; subtitle?: string; src: string } | null>(
    null,
  );

  // Form state
  const [nombre, setNombre] = useState('');
  const [celular, setCelular] = useState('');
  const [email, setEmail] = useState('');
  const [notas, setNotas] = useState('');
  const [estado, setEstado] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const cuposActivosMap = useMemo(() => {
    const activasIds = new Set(
      sesiones
        .filter((s) => s.estado !== 'ANULADO' && s.estado !== 'FINALIZADO')
        .map((s) => s.id as number),
    );
    const map = new Map<number, number>();
    for (const sp of sesionParticipantes) {
      if (activasIds.has(sp.sesion_id)) {
        map.set(sp.participante_id, (map.get(sp.participante_id) || 0) + 1);
      }
    }
    return map;
  }, [sesionParticipantes, sesiones]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return participantes.filter((p) => {
      if (filterEstado === 'activos' && !p.estado) return false;
      if (filterEstado === 'inactivos' && p.estado) return false;
      if (!q) return true;
      return (
        p.nombre.toLowerCase().includes(q) ||
        p.celular.toLowerCase().includes(q) ||
        (p.email ?? '').toLowerCase().includes(q)
      );
    });
  }, [participantes, query, filterEstado]);

  const openCreate = () => {
    setEditing(null);
    setNombre('');
    setCelular('');
    setEmail('');
    setNotas('');
    setEstado(true);
    setQrDataUrl(undefined);
    setModalOpen(true);
  };

  const openEdit = (p: Participante) => {
    setEditing(p);
    setNombre(p.nombre);
    setCelular(p.celular);
    setEmail(p.email ?? '');
    setNotas(p.notas ?? '');
    setEstado(p.estado);
    setQrDataUrl(p.qrDataUrl);
    setModalOpen(true);
  };

  const handleQrFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressQrImage(file);
      setQrDataUrl(compressed);
      showToast('Imagen QR cargada correctamente.', 'info');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNombre = nombre.trim();
    const cleanCelular = celular.trim();
    if (!cleanNombre || !cleanCelular) {
      showToast('Ingresa el nombre y el número de celular.', 'error');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      if (editing?.id) {
        await db.participantes.update(editing.id, {
          nombre: cleanNombre,
          celular: cleanCelular,
          email: email.trim() || undefined,
          notas: notas.trim() || undefined,
          estado,
          qrDataUrl,
          updatedAt: now,
        });
        showToast('Participante actualizado.');
      } else {
        await db.participantes.add({
          nombre: cleanNombre,
          celular: cleanCelular,
          email: email.trim() || undefined,
          notas: notas.trim() || undefined,
          estado,
          qrDataUrl,
          createdAt: now,
          updatedAt: now,
        });
        showToast('Participante agregado.');
      }
      setModalOpen(false);
    } catch {
      showToast('No se pudo guardar el participante.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget?.id) return;
    const assigned = sesionParticipantes.some((sp) => sp.participante_id === deleteTarget.id);
    if (assigned) {
      await db.participantes.update(deleteTarget.id, {
        estado: false,
        updatedAt: new Date().toISOString(),
      });
      showToast(
        'El participante pertenece a sesiones; se marcó como inactivo para proteger tu historial.',
        'info',
      );
    } else {
      await db.participantes.delete(deleteTarget.id);
      showToast('Participante eliminado.');
    }
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#11211C] dark:text-[#ECF2F0]">
            Participantes
          </h1>
          <p className="mt-1 text-sm text-[#546660] dark:text-[#98ADA6]">
            {participantes.length} registrados · guarda su celular y QR bancario localmente.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0D7A63] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0A624F]"
        >
          <Plus className="h-4 w-4" />
          Nuevo participante
        </button>
      </div>

      {/* Search + filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7E77]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, celular o correo"
            className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white pl-10 pr-4 text-sm text-[#11211C] outline-none transition-colors placeholder:text-[#7E908A] focus:border-[#0D7A63] dark:border-[#243630] dark:bg-[#13201C] dark:text-[#ECF2F0] dark:focus:border-emerald-500"
          />
        </div>
        <div className="inline-flex rounded-xl bg-[#E9EFEC] p-1 dark:bg-[#182722]">
          {(['todos', 'activos', 'inactivos'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilterEstado(tab)}
              className={`min-h-[38px] flex-1 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold capitalize transition-colors ${
                filterEstado === tab
                  ? 'bg-white text-[#11211C] shadow-sm dark:bg-[#243831] dark:text-white'
                  : 'text-[#546660] hover:text-[#11211C] dark:text-[#98ADA6] dark:hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#E2E8E5] bg-white p-8 text-center text-sm text-[#546660] dark:border-[#21312B] dark:bg-[#13201C] dark:text-[#98ADA6]">
          {participantes.length === 0
            ? 'Aún no has registrado participantes. Toca "Nuevo participante" para empezar.'
            : 'No se encontraron participantes con ese criterio.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => {
            const cupos = cuposActivosMap.get(p.id as number) || 0;
            return (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-2xl border border-[#E2E8E5] bg-white p-4 dark:border-[#21312B] dark:bg-[#13201C]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold text-[#11211C] dark:text-[#ECF2F0]">
                      {p.nombre}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#546660] dark:text-[#98ADA6]">
                      <span
                        className={
                          p.estado
                            ? 'font-semibold text-[#0D7A63] dark:text-emerald-400'
                            : 'font-semibold text-rose-700 dark:text-rose-400'
                        }
                      >
                        {p.estado ? 'Activo' : 'Inactivo'}
                      </span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{p.celular}</span>
                      {cupos > 0 && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {cupos} {cupos === 1 ? 'cupo activo' : 'cupos activos'}
                          </span>
                        </>
                      )}
                    </p>
                    {p.email && (
                      <p className="mt-1 truncate text-xs text-[#6B7E77] dark:text-[#869C94]">
                        {p.email}
                      </p>
                    )}
                  </div>
                  {p.qrDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setQrViewer({
                          title: p.nombre,
                          subtitle: p.celular,
                          src: p.qrDataUrl!,
                        })
                      }
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#DCE4E0] bg-[#F6F8F7] text-[#0D7A63] transition-colors hover:bg-[#E8F4F1] dark:border-[#2A3F38] dark:bg-[#192823] dark:text-emerald-400"
                      title="Ver QR del participante"
                      aria-label={`Ver QR de ${p.nombre}`}
                    >
                      <QrCode className="h-5 w-5" />
                    </button>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EDF1EF] pt-3 dark:border-[#1E2E28]">
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`tel:${p.celular}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F2F6F4] text-[#283B35] transition-colors hover:bg-[#E3EBE7] dark:bg-[#1B2C26] dark:text-[#D1E0DA]"
                      aria-label={`Llamar a ${p.nombre}`}
                      title="Llamar"
                    >
                      <Phone className="h-4 w-4" />
                    </a>
                    <a
                      href={buildWhatsAppUrl(
                        p.celular,
                        `Hola ${p.nombre}, te escribo desde Pasanaku Digital.`,
                        config.codigoPais,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F5EF] text-[#0D7A63] transition-colors hover:bg-[#D4ECE2] dark:bg-[#143029] dark:text-emerald-400"
                      aria-label={`WhatsApp a ${p.nombre}`}
                      title="Abrir WhatsApp"
                    >
                      <MessageCircle className="h-4 w-4" />
                    </a>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      className="flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-[#3B4E48] transition-colors hover:bg-[#F2F6F4] dark:text-[#BDD0C9] dark:hover:bg-[#1B2C26]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-rose-700 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                      aria-label={`Eliminar a ${p.nombre}`}
                      title="Eliminar"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Editar participante' : 'Nuevo participante'}
        subtitle="La información y el QR se guardan en este teléfono."
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-medium text-[#3B4E48] hover:bg-[#EEF2F0] dark:text-[#BDD0C9] dark:hover:bg-[#1B2C26]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="form-participante"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-[#0D7A63] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0A624F] disabled:opacity-60"
            >
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
          </>
        }
      >
        <form id="form-participante" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
              Nombre completo
            </label>
            <input
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. María Elena Quispe"
              className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0] dark:focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                Celular (WhatsApp)
              </label>
              <input
                type="tel"
                required
                value={celular}
                onChange={(e) => setCelular(e.target.value)}
                placeholder="Ej. 70012345"
                className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 font-mono text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0] dark:focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
                Correo (opcional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="correo@ejemplo.com"
                className="min-h-[44px] w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0] dark:focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
              QR para recibir su pasanaku (opcional)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleQrFile}
              className="hidden"
            />
            {qrDataUrl ? (
              <div className="flex items-center gap-3 rounded-xl border border-[#DCE4E0] p-2.5 dark:border-[#2A3F38]">
                <img
                  src={qrDataUrl}
                  alt="Vista previa QR"
                  className="h-16 w-16 rounded-lg bg-white object-contain p-1 ring-1 ring-[#E2E8E5]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[#11211C] dark:text-[#ECF2F0]">
                    QR guardado localmente
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-xs font-semibold text-[#0D7A63] hover:underline dark:text-emerald-400"
                    >
                      Cambiar
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrDataUrl(undefined)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:underline dark:text-rose-400"
                    >
                      <X className="h-3 w-3" />
                      Quitar
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#B7C7C0] bg-[#F8FAF9] px-4 text-sm font-medium text-[#3B4E48] transition-colors hover:bg-[#EFF4F2] dark:border-[#314A41] dark:bg-[#0F1916] dark:text-[#BDD0C9] dark:hover:bg-[#172620]"
              >
                <Upload className="h-4 w-4" />
                Subir imagen de QR desde galería
              </button>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#3B4E48] dark:text-[#C4D5CF]">
              Notas (opcional)
            </label>
            <textarea
              rows={2}
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Ej. Banco Unión, prefiere recibir turno al final"
              className="w-full rounded-xl border border-[#DCE4E0] bg-white px-3.5 py-2.5 text-sm text-[#11211C] outline-none focus:border-[#0D7A63] dark:border-[#2A3F38] dark:bg-[#0F1916] dark:text-[#ECF2F0] dark:focus:border-emerald-500"
            />
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={estado}
              onChange={(e) => setEstado(e.target.checked)}
              className="h-5 w-5 rounded border-[#C2D0CA] text-[#0D7A63] focus:ring-[#0D7A63]"
            />
            <span className="text-sm text-[#11211C] dark:text-[#ECF2F0]">Participante activo</span>
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Eliminar participante"
        message={`¿Deseas eliminar a ${deleteTarget?.nombre}? Si ya está en alguna sesión, se marcará como inactivo para no afectar tu historial.`}
        confirmLabel="Continuar"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <QrViewerModal
        open={!!qrViewer}
        title={qrViewer?.title ?? ''}
        subtitle={qrViewer?.subtitle}
        imageDataUrl={qrViewer?.src}
        onClose={() => setQrViewer(null)}
      />
    </div>
  );
};
