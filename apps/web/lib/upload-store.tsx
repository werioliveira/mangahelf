"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import {
  createBatch,
  createItem,
  putPart,
  renewParts,
  completeItem,
  cancelItem as cancelItemApi,
  uploadWithRetry,
  computeParts,
  runPool,
} from "@/lib/upload";
import { apiFetch, API_URL } from "@/app/(admin)/admin/_components/ui";

// ---------- constantes / validacao (mesmas regras da pagina de upload) ----------

export const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024; // 2 GB
export const MAX_FILES_PER_BATCH = 100;
export const ACCEPTED_EXTENSIONS = [
  ".zip", ".cbz",
  ".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".tiff", ".tif",
];
export const REJECTED_EXTENSIONS = [".rar", ".7z"];

export function getItemType(file: File): "archive" | "image" {
  const ext = "." + file.name.toLowerCase().split(".").pop();
  return [".zip", ".cbz"].includes(ext) ? "archive" : "image";
}

export function chapterHintOf(file: File): string {
  return file.name.replace(/\.(zip|cbz|jpg|jpeg|png|webp|gif|bmp|tiff|tif)$/i, "");
}

export function validateFile(file: File): string | null {
  const ext = "." + file.name.toLowerCase().split(".").pop();
  if (REJECTED_EXTENSIONS.includes(ext)) {
    return `Extensao “${ext.toUpperCase()}” nao suportada. Use .zip ou .cbz.`;
  }
  if (!ACCEPTED_EXTENSIONS.includes(ext)) {
    return `Tipo nao suportado: ${file.name}`;
  }
  if (file.size > MAX_FILE_SIZE) return `Arquivo maior que 2 GB: ${file.name}`;
  return null;
}

export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["Bytes", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
}

// ---------- tipos ----------

export type ItemStatus = "queued" | "uploading" | "uploaded" | "processing" | "ready" | "failed" | "cancelled";

export type UploadItem = {
  itemId: string;
  file?: File;
  originalName?: string;
  chapterHint: string;
  itemType: "archive" | "image";
  sizeBytes: number;
  uploadedBytes: number;
  status: ItemStatus;
  progress: number;
  error?: string;
  errorCode?: string;
  abortController?: AbortController;
  batchId?: string;
  serverStatus?: string;
  serverError?: string;
  serverUploadedBytes?: number;
  serverSizeBytes?: number;
  chapterId?: string;
  pagesTotal?: number;
  pagesDone?: number;
  heartbeatAt?: string;
  hydrated?: boolean;
};

export function itemName(item: UploadItem): string {
  return item.file?.name ?? item.originalName ?? "Arquivo";
}

export type UploadState = {
  batchId: string | null;
  seriesId: string | null;
  batchStatus: string;
  items: UploadItem[];
};

const INITIAL_STATE: UploadState = { batchId: null, seriesId: null, batchStatus: "uploading", items: [] };

// ---------- store externo (useSyncExternalStore) ----------

let state = INITIAL_STATE;
const listeners = new Set<() => void>();

const notify = () => {
  for (const cb of listeners) cb();
};

export const getSnapshot = (): UploadState => state;
export const getServerSnapshot = (): UploadState => INITIAL_STATE;
export const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

function setState(next: UploadState) {
  state = next;
  notify();
}

function setItem(targetItemId: string, patch: Partial<Omit<UploadItem, "itemId" | "file">> & { itemId?: string }) {
  const it = state.items.find((i) => i.itemId === targetItemId);
  if (!it) return;
  const next = { ...it, ...patch, itemId: patch.itemId ?? it.itemId };
  state = { ...state, items: state.items.map((i) => (i.itemId === targetItemId ? next : i)) };
  notify();
}

function setServerItem(
  itemId: string,
  status?: string,
  errorMessage?: string,
  uploadedBytes?: number,
  sizeBytes?: number,
  extra?: Partial<Omit<UploadItem, "itemId" | "file">>,
) {
  const it = state.items.find((i) => i.itemId === itemId);
  if (!it) return;
  setItem(itemId, {
    serverStatus: status,
    serverError: errorMessage,
    ...(uploadedBytes !== undefined ? { serverUploadedBytes: uploadedBytes } : {}),
    ...(sizeBytes !== undefined ? { serverSizeBytes: sizeBytes } : {}),
    ...(status === "failed" && errorMessage ? { error: errorMessage } : {}),
    ...extra,
  });
}

// ---------- rede ----------

async function reportProgress(batchId: string, itemId: string, uploadedBytes: number): Promise<void> {
  await apiFetch(`/admin/batches/${batchId}/items/${itemId}/progress`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uploaded_bytes: uploadedBytes }),
  });
}

// ---------- hidratação a partir do servidor (refresh / outra aba) ----------

type ServerItem = {
  id: string;
  original_name: string;
  item_type: string;
  size_bytes?: number;
  uploaded_bytes?: number;
  status: string;
  error_code?: string;
  error_message?: string;
  chapter_id?: string;
  pages_total?: number;
  pages_done?: number;
  heartbeat_at?: string;
};

type ServerBatch = { id: string; series_id: string; status: string };

function itemTypeOf(name: string): "archive" | "image" {
  return getItemType({ name } as File);
}

function mapServerItem(si: ServerItem, batchId: string): UploadItem {
  const sizeBytes = si.size_bytes ?? 0;
  const uploadedBytes = si.uploaded_bytes ?? 0;
  const pct = sizeBytes ? Math.round((uploadedBytes / sizeBytes) * 100) : 0;
  const status = (si.status as ItemStatus) ?? "queued";
  return {
    itemId: si.id,
    originalName: si.original_name,
    chapterHint: chapterHintOf({ name: si.original_name } as File),
    itemType: itemTypeOf(si.original_name),
    sizeBytes,
    uploadedBytes,
    status: status === "uploaded" ? "uploaded" : status,
    progress: pct,
    error: si.error_message || undefined,
    errorCode: si.error_code || undefined,
    batchId,
    serverStatus: si.status,
    serverError: si.error_message || undefined,
    serverUploadedBytes: uploadedBytes,
    serverSizeBytes: sizeBytes,
    chapterId: si.chapter_id || undefined,
    pagesTotal: si.pages_total ?? 0,
    pagesDone: si.pages_done ?? 0,
    heartbeatAt: si.heartbeat_at || undefined,
    hydrated: true,
  };
}

// Hidrata o store a partir de GET /admin/batches/{id}. Preserva itens locais
// (que ainda têm File/AbortController) e mescla os do servidor por itemId.
export async function hydrateBatch(batchId: string, seriesId: string): Promise<void> {
  try {
    const res = await apiFetch(`/admin/batches/${batchId}`);
    if (!res.ok) return;
    const data = (await res.json()) as { batch: ServerBatch; items: ServerItem[] };
    const serverItems = (data.items ?? []).map((si) => mapServerItem(si, batchId));
    const localById = new Map(state.items.map((i) => [i.itemId, i]));
    const merged = serverItems.map((si) => {
      const local = localById.get(si.itemId);
      // mantém o objeto local (com File) e só atualiza campos de servidor
      if (local) return { ...local, ...si, file: local.file, hydrated: local.hydrated };
      return si;
    });
    setState({ ...state, batchId, seriesId, batchStatus: data.batch?.status ?? state.batchStatus, items: merged });
  } catch {
    // silencioso: hidratação é best-effort
  }
}

// Busca lotes ativos da série e hidrata o mais recente (usado quando não há ?batch).
export async function hydrateActiveBatchForSeries(seriesId: string): Promise<string | null> {
  try {
    const res = await apiFetch(`/admin/series/${seriesId}/batches?active=true`);
    if (!res.ok) return null;
    const data = (await res.json()) as { batches: ServerBatch[] };
    const active = data.batches?.[0];
    if (!active) return null;
    await hydrateBatch(active.id, seriesId);
    return active.id;
  } catch {
    return null;
  }
}

// Reprocessa um item que falhou (server-side). Usado em cards hidratados.
export async function retryServerItem(itemId: string): Promise<void> {
  const it = state.items.find((i) => i.itemId === itemId);
  const bid = it?.batchId ?? state.batchId;
  if (!bid) return;
  setItem(itemId, { status: "queued", serverStatus: "queued", error: undefined, errorCode: undefined, progress: 0, uploadedBytes: 0 });
  try {
    await apiFetch(`/admin/batches/${bid}/items/${itemId}/retry`, { method: "POST" });
  } catch {
    // o SSE/snapshot reconcilia o estado real
  }
}

// ---------- acoes assincronas ----------

export async function addFiles(files: FileList | File[], seriesId: string): Promise<string | null> {
  const fileArray = Array.from(files);
  const added: UploadItem[] = [];
  let validFiles = 0;

  for (const file of fileArray) {
    if (file.size === 0 && file.type === "") continue;
    const err = validateFile(file);
    if (err) {
      // eslint-disable-next-line no-console
      console.warn(err);
      continue;
    }
    added.push({
      itemId: crypto.randomUUID(),
      file,
      chapterHint: chapterHintOf(file),
      itemType: getItemType(file),
      sizeBytes: file.size,
      uploadedBytes: 0,
      status: "queued",
      progress: 0,
    });
    validFiles++;
  }

  if (validFiles === 0) return null;
  if (state.items.length + validFiles > MAX_FILES_PER_BATCH) {
    throw new Error(`Limite de ${MAX_FILES_PER_BATCH} arquivos por lote.`);
  }

  setState({ ...state, items: [...state.items, ...added] });

  let batchId = state.batchId;
  if (!batchId) {
    batchId = await createBatch(seriesId);
    setState({
      ...state,
      batchId,
      seriesId,
      batchStatus: "uploading",
      items: state.items.map((i) => ({ ...i, batchId: batchId ?? undefined })),
    });
  } else if (state.seriesId !== seriesId) {
    setState({ ...state, seriesId });
  }

  const queue = added.filter((i) => i.status === "queued");
  let index = 0;
  const runNext = () => {
    if (index >= queue.length) return;
    const item = queue[index++];
    void processItem(item.itemId, batchId!).finally(() => runNext());
  };
  const concurrency = Math.min(4, queue.length);
  for (let i = 0; i < concurrency; i++) runNext();

  return batchId;
}

async function processItem(itemId: string, batchId: string): Promise<void> {
  setItem(itemId, { status: "uploading", progress: 0, error: undefined });

  const controller = new AbortController();
  setItem(itemId, { abortController: controller });

  const it = state.items.find((i) => i.itemId === itemId);
  if (!it || !it.file) return;
  const { file, sizeBytes } = it;

  try {
    const created = await createItem(batchId, file.name, it.itemType, sizeBytes);

    const parts = computeParts(sizeBytes, created.partSize);
    const urlMap = new Map<number, string>();
    for (const u of created.urls) urlMap.set(u.part, u.url);

    const etags: { part: number; etag: string }[] = [];
    let uploadedBytes = 0;
    let lastReport = 0;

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
      const blob = file.slice(p.start, p.end);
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
      const pct = sizeBytes ? Math.round((uploadedBytes / sizeBytes) * 100) : 0;
      setItem(itemId, { progress: pct, uploadedBytes, status: "uploading" });
      const now = Date.now();
      if (now - lastReport >= 1000) {
        lastReport = now;
        void reportProgress(batchId, created.itemId, uploadedBytes);
      }
    });

    if (controller.signal.aborted) throw new DOMException("Aborted", "AbortError");

    // relatorio final (idempotente no servidor)
    void reportProgress(batchId, created.itemId, uploadedBytes);

    etags.sort((a, b) => a.part - b.part);
    await completeItem(batchId, created.itemId, etags);

    setItem(itemId, { itemId: created.itemId, status: "uploaded", progress: 100, uploadedBytes: sizeBytes, error: undefined });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return;
    const msg = e instanceof Error ? e.message : "Erro ao enviar";
    setItem(itemId, { status: "failed", error: msg });
  }
}

export function cancelItem(itemId: string): void {
  const it = state.items.find((i) => i.itemId === itemId);
  const bid = (it && it.batchId) || state.batchId;
  if (bid) {
    void cancelItemApi(bid, itemId).catch(() => {});
  }
  it?.abortController?.abort();
  setState({ ...state, items: state.items.filter((i) => i.itemId !== itemId) });
}

export function retryItem(itemId: string): void {
  const it = state.items.find((i) => i.itemId === itemId);
  if (!it) return;
  setItem(itemId, { status: "queued", progress: 0, uploadedBytes: 0, error: undefined, abortController: undefined });
  void processItem(itemId, (it.batchId || state.batchId)!);
}

export function removeItem(itemId: string): void {
  const it = state.items.find((i) => i.itemId === itemId);
  const bid = (it && it.batchId) || state.batchId;
  if (it && it.status === "uploading" && bid) {
    void cancelItemApi(bid, itemId).catch(() => {});
  }
  it?.abortController?.abort();
  setState({ ...state, items: state.items.filter((i) => i.itemId !== itemId) });
}

export function setBatch(batchId: string, seriesId: string, batchStatus = "uploading"): void {
  setState({
    ...state,
    batchId,
    seriesId,
    batchStatus,
    items: state.items.map((i) => (i.batchId ? i : { ...i, batchId })),
  });
}

export function clearBatch(): void {
  setState(INITIAL_STATE);
}

// ---------- derivados ----------

const STATUS_LABELS: Record<ItemStatus, string> = {
  queued: "Na fila",
  uploading: "Enviando",
  uploaded: "Enviado",
  processing: "Processando",
  ready: "Pronto",
  failed: "Falhou",
  cancelled: "Cancelado",
};

const STATUS_TONES: Record<ItemStatus, "green" | "violet" | "sky" | "amber" | "red" | "gray"> = {
  queued: "gray",
  uploading: "sky",
  uploaded: "green",
  processing: "amber",
  ready: "green",
  failed: "red",
  cancelled: "gray",
};

export function itemLabel(item: UploadItem): string {
  if (item.status === "uploading") return `Enviando ${item.progress}%`;
  return STATUS_LABELS[(item.serverStatus ?? item.status) as ItemStatus] ?? STATUS_LABELS[item.status];
}

export function itemTone(item: UploadItem): "green" | "violet" | "sky" | "amber" | "red" | "gray" {
  if (item.status === "uploading") return "sky";
  return STATUS_TONES[(item.serverStatus ?? item.status) as ItemStatus] ?? STATUS_TONES[item.status];
}

export function itemBytesText(item: UploadItem): string {
  const up = item.serverUploadedBytes ?? item.uploadedBytes;
  const total = item.serverSizeBytes ?? item.sizeBytes;
  if (!total) return "";
  const pct = Math.round((up / total) * 100);
  return `${formatBytes(up)} / ${formatBytes(total)} (${pct}%)`;
}

export function hasActiveUploads(): boolean {
  return state.items.some((i) => i.status === "uploading" || i.status === "queued" || i.status === "processing");
}

// Apenas bytes ainda sendo enviados (para beforeunload; não dispara durante o
// processamento do worker, que roda no servidor).
export function hasBytesInFlight(): boolean {
  return state.items.some((i) => i.status === "uploading" || i.status === "queued");
}

export type BatchStatus = "uploading" | "processing" | "needs_attention" | "done";

export type BatchSummary = {
  status: BatchStatus;
  total: number;
  uploading: number;
  queued: number;
  processing: number;
  ready: number;
  failed: number;
  cancelled: number;
  done: number;
  pending: number;
};

// Deriva o status do lote e contadores a partir dos itens (fonte única no front).
export function summarizeBatch(items: UploadItem[]): BatchSummary {
  const s: BatchSummary = {
    status: "done", total: items.length, uploading: 0, queued: 0, processing: 0,
    ready: 0, failed: 0, cancelled: 0, done: 0, pending: 0,
  };
  for (const it of items) {
    const st = (it.serverStatus ?? it.status) as ItemStatus;
    if (st === "uploading") s.uploading++;
    else if (st === "queued") s.queued++;
    else if (st === "processing" || st === "uploaded") s.processing++;
    else if (st === "ready") s.ready++;
    else if (st === "failed") s.failed++;
    else if (st === "cancelled") s.cancelled++;
  }
  s.done = s.ready;
  s.pending = s.uploading + s.queued + s.processing;
  if (s.failed > 0) s.status = "needs_attention";
  else if (s.uploading > 0 || s.queued > 0) s.status = "uploading";
  else if (s.processing > 0) s.status = "processing";
  else s.status = "done";
  return s;
}

// Item preso: em queued/processing sem heartbeat há mais de N ms.
export function isStuck(item: UploadItem, thresholdMs = 5 * 60 * 1000): boolean {
  const st = (item.serverStatus ?? item.status) as ItemStatus;
  if (st !== "queued" && st !== "processing") return false;
  if (!item.heartbeatAt) return false;
  const t = Date.parse(item.heartbeatAt);
  if (Number.isNaN(t)) return false;
  return Date.now() - t > thresholdMs;
}

// ---------- React ----------

export function useUploadStore() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return {
    ...snapshot,
    addFiles,
    cancelItem,
    retryItem,
    removeItem,
    setBatch,
    clearBatch,
    hydrateBatch,
    hydrateActiveBatchForSeries,
    retryServerItem,
  };
}

export function UploadProvider({ children }: { children: ReactNode }) {
  const snapshot = useUploadStore();
  const inFlight = hasBytesInFlight();

  useEffect(() => {
    if (!inFlight) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [inFlight]);

  useEffect(() => {
    if (!snapshot.batchId) return;
    const es = new EventSource(`${API_URL}/admin/batches/${snapshot.batchId}/events`, { withCredentials: true });

    const onItem = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data);
        if (!data || typeof data.id !== "string") return;
        setServerItem(data.id, data.status, data.error_message, data.uploaded_bytes, data.size_bytes, {
          ...(data.error_code ? { errorCode: data.error_code } : {}),
          ...(data.chapter_id ? { chapterId: data.chapter_id } : {}),
          ...(typeof data.pages_total === "number" ? { pagesTotal: data.pages_total } : {}),
          ...(typeof data.pages_done === "number" ? { pagesDone: data.pages_done } : {}),
          ...(data.heartbeat_at ? { heartbeatAt: data.heartbeat_at } : {}),
        });
      } catch {}
    };

    const onBatch = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data);
        if (data && typeof data.status === "string") {
          setState({ ...state, batchStatus: data.status });
        }
      } catch {}
    };

    es.addEventListener("item", onItem);
    es.addEventListener("batch", onBatch);
    return () => es.close();
  }, [snapshot.batchId]);

  return <>{children}</>;
}
