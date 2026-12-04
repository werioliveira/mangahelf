"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Upload } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import {
  API_URL,
  Badge,
  Btn,
  Icon,
  PageHeader,
  Panel,
  Spinner,
  useToast,
  errMsg,
} from "../../../_components/ui";
import { useUploadStore, ACCEPTED_EXTENSIONS, summarizeBatch, itemName, itemLabel, itemTone } from "@/lib/upload-store";

export default function UploadPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [seriesTitle, setSeriesTitle] = useState("");

  const { batchId, items, addFiles, seriesId: storeSeriesId, clearBatch } = useUploadStore();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dropActive, setDropActive] = useState(false);

  // Se o store carrega um lote de outra série (navegação entre séries), limpa
  // para não reutilizar o batch errado nem mostrar itens antigos.
  useEffect(() => {
    if (storeSeriesId && storeSeriesId !== id) clearBatch();
  }, [storeSeriesId, id, clearBatch]);

  const summary = useMemo(() => summarizeBatch(items), [items]);
  // bytes ainda sendo enviados (uploading/queued). Após o último byte, libera
  // o fluxo para a revisão mesmo com o worker ainda processando.
  const bytesInFlight = summary.uploading > 0 || summary.queued > 0;
  const allBytesDone = items.length > 0 && !bytesInFlight;
  // Lote terminal: nada em envio nem em processamento (tudo pronto/failed/cancelled).
  const batchTerminal = items.length > 0 && summary.pending === 0;

  // Limpa o lote concluído para a tela de upload ficar limpa para um novo envio.
  // Não dispara enquanto há bytes/processamento em andamento.
  useEffect(() => {
    if (batchTerminal) clearBatch();
  }, [batchTerminal, clearBatch]);

  // Auto-redirect: só dispara se NESTA página vimos um envio em andamento e ele
  // acabou de terminar. Itens de um lote anterior (já concluídos) não disparam.
  const redirectedRef = useRef(false);
  const sawInFlightRef = useRef(false);
  useEffect(() => {
    if (bytesInFlight) sawInFlightRef.current = true;
    if (allBytesDone && sawInFlightRef.current && batchId && !redirectedRef.current) {
      redirectedRef.current = true;
      router.push(`/admin/series/${id}/review?batch=${batchId}`);
    }
    if (!allBytesDone) redirectedRef.current = false;
  }, [allBytesDone, bytesInFlight, batchId, id, router]);

  const loadSeries = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/admin/series`, { credentials: "include", headers: { "X-MS-Admin": "1" } });
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      const data = await res.json();
      const list = (data.items ?? []) as Array<{ id: string; title: string }>;
      const found = list.find((s) => s.id === id);
      if (found) setSeriesTitle(found.title);
    } catch (e) {
      setLoadError(errMsg(e, "Erro ao carregar serie"));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadSeries();
  }, [loadSeries]);

  const handleAdd = useCallback(
    (files: FileList | File[]) => {
      void addFiles(files, id).catch((e) => {
        toast.show(e instanceof Error ? e.message : "Erro ao adicionar arquivos", false);
      });
    },
    [addFiles, id, toast],
  );

  const stats = useMemo(() => {
    const uploading = items.filter((i) => (i.serverStatus ?? i.status) === "uploading").length;
    const ready = items.filter((i) => (i.serverStatus ?? i.status) === "ready").length;
    const failed = items.filter((i) => (i.serverStatus ?? i.status) === "failed").length;
    const totalProgress =
      items.length === 0 ? 0 : Math.round(items.reduce((acc, i) => acc + i.progress, 0) / items.length);
    return { uploading, ready, failed, totalProgress };
  }, [items]);

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        handleAdd(e.target.files);
        e.target.value = "";
      }
    },
    [handleAdd],
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDropActive(false);
      if (e.dataTransfer.files.length > 0) handleAdd(e.dataTransfer.files);
    },
    [handleAdd],
  );

  if (loading)
    return (
      <div className="mx-auto max-w-7xl py-16">
        <Spinner label="Carregando…" />
      </div>
    );

  if (loadError)
    return (
      <div className="mx-auto max-w-7xl py-16 text-center">
        <p className="text-slate-300">{loadError}</p>
        <Link href="/admin/series" className="text-sm text-indigo-300 hover:text-indigo-200">
          Voltar para as series
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-8" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <nav className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/admin/series" className="hover:text-indigo-300">Series</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/admin/series/${id}`} className="hover:text-indigo-300">
          {seriesTitle || "Serie"}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-indigo-300">Upload de capitulos</span>
      </nav>

      <PageHeader
        title="Upload de capitulos"
        subtitle={`Envie ZIP/CBZ ou imagens para ${seriesTitle || ""}. O lote e criado ao adicionar arquivos e voce e direcionado automaticamente para a revisao; os envios continuam em segundo plano.`}
        action={
          <Btn onClick={() => router.push(`/admin/series/${id}`)} className="hidden sm:inline-flex">
            Voltar para a serie
          </Btn>
        }
      />

      {loadError && (
        <div role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {loadError}
        </div>
      )}

      <Panel className="p-0 overflow-hidden">
        <div
          onDragOver={() => setDropActive(true)}
          onDragLeave={() => setDropActive(false)}
          onDrop={onDrop}
          className={`rounded-xl border border-white/10 bg-white/5 p-6 mb-4 transition-colors ${dropActive ? "ring-2 ring-indigo-400 bg-white/10" : ""}`}
        >
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="w-12 h-12 rounded bg-white/10 flex items-center justify-center shrink-0">
              <Icon name="book" className="h-6 w-6 text-slate-300" />
            </div>
            <div className="flex-1">
              <p className="text-sm text-slate-300">Arraste arquivos ou clique para selecionar</p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-3 sm:mt-0 inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-sm font-medium text-indigo-300 hover:bg-white/10 hover:text-white transition-colors"
              >
                <Upload className="h-4 w-4" /> Selecionar arquivos
              </button>
              <p className="mt-2 text-xs text-slate-500">
                ZIP, CBZ ou imagens (máx. 2 GB cada). RAR e 7Z não são suportados.
              </p>
            </div>
          </div>
          <p className="mt-4 text-xs text-slate-500 text-center sm:text-left">
            O número do capítulo é detectado pelo nome do arquivo (ex.: “Capítulo 1.zip” → cap. 1) e confirmado na revisão.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ACCEPTED_EXTENSIONS.join(",")}
            className="hidden"
            onChange={handleFileInput}
          />
        </div>

        {items.length > 0 && (
          <>
            <div className="bg-white/5 rounded-xl p-4 border border-white/10 mb-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <div>
                  <div className="text-xs text-slate-500">Arquivos</div>
                  <div className="font-semibold text-white">{items.length}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Enviando</div>
                  <div className={`font-semibold ${stats.uploading > 0 ? "text-sky-400" : "text-white"}`}>{stats.uploading}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Pronto</div>
                  <div className={`font-semibold ${stats.ready > 0 ? "text-emerald-400" : "text-white"}`}>{stats.ready}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">Falhou</div>
                  <div className={`font-semibold ${stats.failed > 0 ? "text-red-400" : "text-white"}`}>{stats.failed}</div>
                </div>
              </div>
              <div className="mt-4">
                <div className="flex justify-between text-xs text-slate-400 mb-1">
                  <span>Progresso geral</span>
                  <span>{stats.totalProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-indigo-500 transition-[width] duration-300" style={{ width: `${stats.totalProgress}%` }} />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-sm text-slate-400">
                <Badge tone="sky">{summary.uploading + summary.queued} enviando</Badge>
                <Badge tone="amber">{summary.processing} processando</Badge>
                <Badge tone="green">{summary.ready} pronto(s)</Badge>
                {summary.failed > 0 && <Badge tone="red">{summary.failed} falho(s)</Badge>}
              </div>
              <div className="flex gap-2">
                <Btn
                  variant="ghost"
                  onClick={() => router.push(`/admin/series/${id}`)}
                  disabled={bytesInFlight}
                  title={bytesInFlight ? "Finalize os envios antes de sair" : undefined}
                >
                  Cancelar lote
                </Btn>
                {batchId ? (
                  <Btn
                    onClick={() => router.push(`/admin/series/${id}/review?batch=${batchId}`)}
                    disabled={bytesInFlight}
                    title={bytesInFlight ? "Aguarde o envio dos arquivos terminar" : undefined}
                  >
                    {bytesInFlight ? `Enviando ${summary.uploading + summary.queued}…` : "Ir para Revisão"}
                  </Btn>
                ) : null}
              </div>
            </div>

            {/* stepper do lote */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <ol className="flex flex-wrap items-center gap-2 text-xs">
                {(["Enviando", "Enviado", "Na fila", "Processando", "Pronto"] as const).map((label, i) => {
                  const activeIdx = bytesInFlight ? 0 : summary.processing > 0 ? 3 : summary.ready > 0 ? 4 : 1;
                  const done = i < activeIdx;
                  const active = i === activeIdx;
                  return (
                    <li key={label} className="flex items-center gap-1.5">
                      <span className={done ? "text-emerald-400" : active ? "text-sky-300" : "text-slate-600"}>
                        {done ? "●" : active ? "◐" : "○"}
                      </span>
                      <span className={active ? "text-slate-200" : "text-slate-500"}>{label}</span>
                      {i < 4 && <span className="text-slate-700">›</span>}
                    </li>
                  );
                })}
              </ol>
              <p className="mt-2 text-xs text-slate-400" aria-live="polite">
                {allBytesDone
                  ? summary.failed > 0
                    ? `Arquivos enviados. ${summary.failed} falhou(ram) no processamento.`
                    : "Arquivos enviados. Processando no servidor…"
                  : "Enviando arquivos…"}
              </p>
            </div>

            {/* lista resumida por arquivo */}
            <ul className="space-y-1.5">
              {items.map((it) => (
                <li key={it.itemId} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-3 py-1.5 text-xs">
                  <span className="min-w-0 flex-1 truncate text-slate-300" title={itemName(it)}>{itemName(it)}</span>
                  <span className="shrink-0 text-slate-500">{itemLabel(it)}</span>
                  <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-white/10">
                    <span
                      className={`block h-full rounded-full ${itemTone(it) === "sky" ? "bg-sky-500 animate-pulse" : "bg-emerald-500"}`}
                      style={{ width: `${it.progress}%` }}
                    />
                  </span>
                </li>
              ))}
            </ul>

            <p className="text-xs text-slate-500">
              {summary.ready > 0
                ? "Ao menos um capítulo está pronto. Na revisão você confirma o número e o título antes de publicar."
                : allBytesDone
                  ? "O processamento continua na revisão; você será levado para lá automaticamente."
                  : ""}
            </p>
          </>
        )}

        <p className="text-xs text-slate-500">
          {items.length === 0
            ? "Adicione arquivos para criar o lote e iniciar os envios. Voce pode trocar de pagina: a bandeja inferior mostra o progresso e os envios continuam."
            : ""}
        </p>

        {toast.node}
      </Panel>
    </div>
  );
}
