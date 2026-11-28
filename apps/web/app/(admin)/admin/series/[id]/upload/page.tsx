"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  API_URL,
  apiFetch,
  Badge,
  Btn,
  Icon,
  Modal,
  Panel,
  PageHeader,
  Spinner,
  Th,
  useToast,
  errMsg,
  type Tone,
} from "../../../_components/ui";
import {
  createItem,
  computeParts,
  putPart,
  renewParts,
  completeItem,
  cancelItem,
  uploadWithRetry,
  runPool,
} from "@/lib/upload";

const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024; // 2GB
const MAX_FILES_PER_BATCH = 100;
const ACCEPTED_EXTENSIONS = [
  ".zip", ".cbz",
  ".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tiff", ".tif",
];
const REJECTED_EXTENSIONS = [".rar", ".7z"];

type ItemStatus = "queued" | "uploading" | "uploaded" | "processing" | "ready" | "failed";

type QueuedFile = {
  file: File;
  itemId: string;
  chapterHint: string;
  itemType: "archive" | "image";
  status: ItemStatus;
  progress: number;
  uploadedBytes: number;
  totalBytes: number;
  error?: string;
  abortController?: AbortController;
};

type UploadBatch = {
  id: string;
  series_id: string;
  user_id: string;
  status: "uploading" | "processing" | "review" | "published" | "failed";
  created_at: string;
  updated_at: string;
};

const STATUS_LABELS: Record<ItemStatus, string> = {
  queued: "Na fila",
  uploading: "Enviando",
  uploaded: "Enviado",
  processing: "Processando",
  ready: "Pronto",
  failed: "Falhou",
};

const STATUS_TONES: Record<ItemStatus, Tone> = {
  queued: "gray",
  uploading: "sky",
  uploaded: "green",
  processing: "amber",
  ready: "green",
  failed: "red",
};

function getItemType(file: File): "archive" | "image" {
  const ext = "." + file.name.toLowerCase().split(".").pop();
  return [".zip", ".cbz"].includes(ext) ? "archive" : "image";
}

function chapterHintOf(file: File): string {
  return file.name.replace(/\.(zip|cbz|jpg|jpeg|png|webp|gif|bmp|tiff|tif)$/i, "");
}

function validateFile(file: File): string | null {
  const ext = "." + file.name.toLowerCase().split(".").pop();
  if (REJECTED_EXTENSIONS.includes(ext)) {
    return `Extensão “${ext.toUpperCase()}” não suportada. Use .zip ou .cbz.`;
  }
  if (!ACCEPTED_EXTENSIONS.includes(ext)) {
    return `Tipo não suportado: ${file.name}`;
  }
  if (file.size > MAX_FILE_SIZE) return `Arquivo maior que 2 GB: ${file.name}`;
  return null;
}

function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["Bytes", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
}

function mapBackendStatus(status: string): ItemStatus {
  switch (status) {
    case "uploading": return "uploading";
    case "uploaded": return "uploaded";
    case "queued": return "queued";
    case "processing": return "processing";
    case "ready": return "ready";
    default: return "failed";
  }
}

export default function UploadPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [seriesTitle, setSeriesTitle] = useState("");

  const [batchId, setBatchId] = useState<string | null>(null);
  const [items, setItems] = useState<QueuedFile[]>([]);
  const [batchStatus, setBatchStatus] = useState<UploadBatch["status"]>("uploading");

  const [sseConnected, setSseConnected] = useState(false);
  const sseRef = useRef<EventSource | null>(null);

  const [retryModal, setRetryModal] = useState<QueuedFile | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [unloadGuard, setUnloadGuard] = useState(false);

  const loadSeries = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/admin/series`, { credentials: "include" });
      if (!res.ok) throw new Error(`Erro ${res.status}`);
      const list = (await res.json()) as Array<{ id: string; title: string }>;
      const found = list.find((s) => s.id === id);
      if (found) setSeriesTitle(found.title);
    } catch (e) {
      setLoadError(errMsg(e, "Erro ao carregar série"));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadSeries();
  }, [loadSeries]);

  // SSE: eventos de item e de lote
  useEffect(() => {
    if (!batchId) return;
    const es = new EventSource(`${API_URL}/admin/batches/${batchId}/events`, { withCredentials: true });
    sseRef.current = es;

    es.onopen = () => setSseConnected(true);
    es.onerror = () => {
      setSseConnected(false);
      es.close();
    };
    es.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data);
        const status = data.status;
        if (!status) return;
        const next = mapBackendStatus(status);
        const itemKey = data.item_id ?? data.itemId;
        if (itemKey) {
          setItems((prev) =>
            prev.map((f) =>
              f.itemId === itemKey
                ? { ...f, status: next, error: next === "failed" ? (data.error ?? data.message ?? undefined) : undefined }
                : f
            )
          );
        } else {
          setBatchStatus(status as UploadBatch["status"]);
        }
      } catch {}
    };

    return () => es.close();
  }, [batchId]);

  // guarda "não saia" enquanto houver envios em andamento
  useEffect(() => {
    setUnloadGuard(items.some((i) => i.status === "uploading"));
  }, [items]);

  useEffect(() => {
    if (!unloadGuard) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [unloadGuard]);

  const stats = useMemo(() => {
    const uploading = items.filter((i) => i.status === "uploading").length;
    const ready = items.filter((i) => i.status === "ready" || i.status === "uploaded").length;
    const failed = items.filter((i) => i.status === "failed").length;
    const totalProgress =
      items.length === 0 ? 0 : Math.round(items.reduce((acc, i) => acc + i.progress, 0) / items.length);
    return { uploading, ready, failed, totalProgress };
  }, [items]);

  const canProceedToReview = items.length > 0 && items.some((i) => i.status === "ready");
  const proceedHint =
    items.length === 0
      ? "Adicione arquivos"
      : stats.uploading > 0
        ? "Aguardando envios…"
        : "Aguardando processamento…";

  const createBatch = useCallback(async (): Promise<string> => {
    if (batchId) return batchId;
    const res = await apiFetch("/admin/batches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ series_id: id }),
    });
    if (!res.ok) throw new Error((await res.text()) || "Erro ao criar lote");
    const data = (await res.json()) as { id: string };
    setBatchId(data.id);
    setBatchStatus("uploading");
    return data.id;
  }, [batchId, id]);

  const addFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArray = Array.from(files);
      let validFiles = 0;
      const added: QueuedFile[] = [];

      for (const file of fileArray) {
        if (file.size === 0 && file.type === "") continue;
        const err = validateFile(file);
        if (err) {
          toast.show(err, false);
          continue;
        }
        added.push({
          file,
          itemId: crypto.randomUUID(),
          chapterHint: chapterHintOf(file),
          itemType: getItemType(file),
          status: "queued",
          progress: 0,
          uploadedBytes: 0,
          totalBytes: file.size,
        });
        validFiles++;
      }

      if (validFiles === 0) return;
      if (items.length + validFiles > MAX_FILES_PER_BATCH) {
        toast.show(`Limite de ${MAX_FILES_PER_BATCH} arquivos por lote.`, false);
        return;
      }

      setItems((prev) => [...prev, ...added]);
      const effectiveBatchId = await createBatch();

      const concurrency = 4;
      const queue = added.filter((i) => i.status === "queued");
      let index = 0;
      const runNext = () => {
        if (index >= queue.length) return;
        const item = queue[index++];
        processItem(item, effectiveBatchId).finally(() => runNext());
      };
      for (let i = 0; i < Math.min(concurrency, queue.length); i++) runNext();
    },
    [batchId, createBatch, items.length, toast]
  );

  // envio de um único arquivo: registro -> partes PUT -> complete
  const processItem = useCallback(
    async (item: QueuedFile, batchId: string) => {
      setItems((prev) =>
        prev.map((f) => f.itemId === item.itemId ? { ...f, status: "uploading", progress: 0, error: undefined } : f)
      );

      const controller = new AbortController();
      setItems((prev) =>
        prev.map((f) => f.itemId === item.itemId ? { ...f, abortController: controller } : f)
      );

      try {
        const created = await createItem(batchId, item.file.name, item.itemType, item.file.size);

        const parts = computeParts(item.file.size, created.partSize);
        const urlMap = new Map<number, string>();
        for (const u of created.urls) urlMap.set(u.part, u.url);

        const etags: { part: number; etag: string }[] = [];
        let uploadedBytes = 0;

        const resolveUrl = async (partNo: number): Promise<string> => {
          const existing = urlMap.get(partNo);
          if (existing) return existing;
          const renewed = await renewParts(batchId, created.itemId, [partNo]);
          const u = renewed.find((r) => r.part === partNo)?.url;
          if (!u) throw new Error(`Sem URL para a parte ${partNo}`);
          urlMap.set(partNo, u);
          return u;
        };

        await runPool(parts, 3, async (p) => {
          if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");
          const blob = item.file.slice(p.start, p.end);
          let url = await resolveUrl(p.part);
          let etag: string;
          try {
            etag = await uploadWithRetry(() => putPart(url, blob, controller.signal));
          } catch (e: any) {
            if (e?.status === 403) {
              url = await resolveUrl(p.part);
              etag = await putPart(url, blob, controller.signal);
            } else {
              throw e;
            }
          }
          etags.push({ part: p.part, etag });
          uploadedBytes += p.end - p.start;
          const pct = item.file.size ? Math.round((uploadedBytes / item.file.size) * 100) : 0;
          setItems((prev) =>
            prev.map((f) =>
              f.itemId === item.itemId ? { ...f, progress: pct, uploadedBytes } : f
            )
          );
        });

        if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");

        etags.sort((a, b) => a.part - b.part);
        await completeItem(batchId, created.itemId, etags);

        setItems((prev) =>
          prev.map((f) =>
            f.itemId === item.itemId
              ? { ...f, itemId: created.itemId, status: "ready", progress: 100, uploadedBytes: item.totalBytes }
              : f
          )
        );
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setItems((prev) =>
          prev.map((f) =>
            f.itemId === item.itemId ? { ...f, status: "failed", error: errMsg(e, "Erro ao enviar") } : f
          )
        );
        toast.show(errMsg(e, `Erro no upload de ${item.file.name}`), false);
      }
    },
    [toast]
  );

  const removeItem = useCallback((itemId: string) => {
    setItems((prev) => prev.filter((f) => f.itemId !== itemId));
  }, []);

  const cancelItemUpload = useCallback(async (item: QueuedFile) => {
    try {
      if (batchId) await cancelItem(batchId, item.itemId);
    } catch {}
    item.abortController?.abort();
    removeItem(item.itemId);
  }, [batchId]);

  const retryUpload = useCallback((item: QueuedFile) => {
    setRetryModal(null);
    setItems((prev) =>
      prev.map((f) =>
        f.itemId === item.itemId ? { ...f, status: "queued", progress: 0, uploadedBytes: 0, error: undefined, abortController: undefined } : f
      )
    );
    const reset = items.find((f) => f.itemId === item.itemId);
    if (reset) processItem(reset, batchId!);
  }, [batchId, items, processItem]);

  const handleFileInput = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        addFiles(e.target.files);
        e.target.value = "";
      }
    },
    [addFiles]
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDropActive(false);
      if (e.dataTransfer.files.length > 0) addFiles(e.dataTransfer.files);
    },
    [addFiles]
  );

  const handleRetrySubmit = () => {
    if (!retryModal) return;
    retryUpload(retryModal);
  };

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
          Voltar para as séries
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-8" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <nav className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/admin/series" className="hover:text-indigo-300">Séries</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/admin/series/${id}`} className="hover:text-indigo-300">
          {seriesTitle || "Série"}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="text-indigo-300">Upload de capítulos</span>
      </nav>

      <PageHeader
        title="Upload de capítulos"
        subtitle={`Envie ZIP/CBZ ou imagens para ${seriesTitle || ""}. O número do capítulo é detectado pelo nome do arquivo (.cbz/.zip) e confirmado na revisão. O processamento é automático após o upload.`}
        action={
          <Btn onClick={() => router.push(`/admin/series/${id}`)} className="hidden sm:inline-flex">
            Voltar para a série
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
                <Icon name="plus" className="h-4 w-4" /> Selecionar arquivos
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
            {/* Resumo do lote */}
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

            {/* Lista de arquivos */}
            <div className="overflow-x-auto border border-white/5 rounded-xl mb-4">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-white/5">
                    <Th className="w-10 text-center">#</Th>
                    <Th>Arquivo</Th>
                    <Th className="sm:hidden text-center">Tipo</Th>
                    <Th className="text-right w-24 sm:hidden">Tamanho</Th>
                    <Th className="text-center w-28">Progresso</Th>
                    <Th className="text-center w-20">Status</Th>
                    <Th className="text-right w-32">Ações</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {items.map((f, idx) => {
                    const tone = STATUS_TONES[f.status];
                    return (
                      <tr key={f.itemId} className="group hover:bg-white/5 transition-colors">
                        <td className="py-4 text-center">
                          <span className="inline-flex items-center justify-center h-6 w-6 rounded bg-white/10 text-[10px] font-bold text-slate-300">
                            {idx + 1}
                          </span>
                        </td>
                        <td className="py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded bg-white/10 flex items-center justify-center shrink-0">
                              <Icon name={f.itemType === "archive" ? "layers" : "book"} className="h-4 w-4 text-slate-400" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-medium text-slate-200 truncate" title={f.file.name}>
                                {f.file.name}
                              </div>
                              <div className="text-xs text-slate-500 truncate" title={f.chapterHint}>
                                {f.chapterHint}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-4 text-center sm:hidden">
                          <Badge tone={f.itemType === "archive" ? "violet" : "green"}>
                            {f.itemType === "archive" ? "Arquivo" : "Imagem"}
                          </Badge>
                        </td>
                        <td className="py-4 text-right font-mono text-xs text-slate-300 sm:hidden">
                          {formatBytes(f.totalBytes)}
                        </td>
                        <td className="py-4 text-center">
                          <div className="w-24 h-2 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-[width] duration-300 ${
                                f.status === "uploading"
                                  ? "bg-indigo-500 animate-pulse"
                                  : f.status === "failed"
                                    ? "bg-red-500/30"
                                    : "bg-emerald-500"
                              }`}
                              style={{ width: `${f.progress}%` }}
                            />
                          </div>
                          <div className="text-xs font-mono text-slate-400 mt-1">{f.progress}%</div>
                        </td>
                        <td className="py-4 text-center">
                          <Badge tone={tone}>{STATUS_LABELS[f.status]}</Badge>
                        </td>
                        <td className="py-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {f.status === "failed" && (
                              <button
                                onClick={() => setRetryModal(f)}
                                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
                                title="Tentar novamente"
                                aria-label={`Tentar novamente ${f.file.name}`}
                              >
                                <Icon name="alert" className="h-4 w-4" />
                              </button>
                            )}
                            {f.status === "uploading" && (
                              <button
                                onClick={() => cancelItemUpload(f)}
                                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
                                title="Cancelar upload"
                                aria-label={`Cancelar upload de ${f.file.name}`}
                              >
                                <Icon name="x" className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              onClick={() => removeItem(f.itemId)}
                              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
                              title="Remover"
                              aria-label={`Remover ${f.file.name}`}
                            >
                              <Icon name="trash" className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 pt-4 border-t border-white/5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-sm text-slate-400">
                <Badge tone="sky">{stats.uploading} enviando</Badge>
                <Badge tone="green">{stats.ready} pronto(s)</Badge>
                {stats.failed > 0 && <Badge tone="red">{stats.failed} falho(s)</Badge>}
              </div>
              <div className="flex gap-2">
                <Btn
                  variant="ghost"
                  onClick={() => router.push(`/admin/series/${id}`)}
                  disabled={stats.uploading > 0}
                  title={stats.uploading > 0 ? "Finalize os envios antes de sair" : undefined}
                >
                  Cancelar lote
                </Btn>
                <Btn
                  onClick={() => batchId && router.push(`/admin/series/${id}/review?batch=${batchId}`)}
                  disabled={!canProceedToReview}
                  title={!canProceedToReview ? proceedHint : undefined}
                  aria-disabled={!canProceedToReview}
                >
                  {canProceedToReview ? "Ir para Revisão" : proceedHint}
                </Btn>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              {canProceedToReview ? "Ao menos um capítulo está pronto. Na revisão você confirma o número e o título antes de publicar." : ""}
            </p>

            <div className="flex items-center gap-2 text-xs text-slate-500 mt-2">
              <span className={`h-2 w-2 rounded-full ${sseConnected ? "bg-emerald-400" : "bg-red-400"}`} />
              <span>{sseConnected ? "Conectado (SSE)" : "Desconectado"}</span>
            </div>
          </>
        )}
      </Panel>

      {retryModal && (
        <Modal
          title="Erro no upload"
          onClose={() => setRetryModal(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setRetryModal(null)}>
                Cancelar
              </Btn>
              <Btn variant="danger" onClick={() => removeItem(retryModal.itemId)}>
                Remover arquivo
              </Btn>
              <Btn onClick={handleRetrySubmit}>Tentar novamente</Btn>
            </>
          }
        >
          <p className="text-sm text-slate-300">
            O upload de <strong className="text-white">{retryModal.file.name}</strong> falhou.
          </p>
          {retryModal.error && (
            <p className="mt-2 text-sm text-red-300 font-mono">{retryModal.error}</p>
          )}
        </Modal>
      )}

      {toast.node}
    </div>
  );
}
