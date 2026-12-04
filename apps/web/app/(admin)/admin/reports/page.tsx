"use client";

import { useCallback, useEffect, useState } from "react";
import {
  apiFetch,
  Badge,
  Btn,
  Empty,
  Icon,
  Modal,
  PageHeader,
  Panel,
  Segmented,
  SkeletonTable,
  Th,
  errMsg,
  fmtDate,
  useToast,
  type Tone,
} from "../_components/ui";
import type { Report, ReportStatus, ReportTargetType } from "@/lib/api";

const STATUS_LABEL: Record<ReportStatus, string> = {
  pending: "Pendente",
  resolved: "Resolvida",
  dismissed: "Dispensada",
};

const STATUS_TONE: Record<ReportStatus, Tone> = {
  pending: "amber",
  resolved: "green",
  dismissed: "gray",
};

const TARGET_LABEL: Record<ReportTargetType, string> = {
  series: "Série",
  chapter: "Capítulo",
  comment: "Comentário",
};

const TARGET_TONE: Record<ReportTargetType, Tone> = {
  series: "sky",
  chapter: "violet",
  comment: "amber",
};

type Filter = "" | ReportStatus;

export default function ReportsPage() {
  const [items, setItems] = useState<Report[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState<Filter>("pending");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ report: Report; action: "resolve" | "dismiss" } | null>(null);
  const toast = useToast();

  const load = useCallback(
    async (cur: string | null = null, append = false, status: Filter = filter) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const params = new URLSearchParams({ limit: "50" });
        if (cur) params.set("cursor", cur);
        if (status) params.set("status", status);
        const res = await apiFetch(`/admin/reports?${params.toString()}`);
        if (!res.ok) throw new Error((await res.text()) || `Erro ${res.status}`);
        const data = await res.json();
        const newItems: Report[] = Array.isArray(data?.items) ? data.items : [];
        setItems((prev) => (append ? [...prev, ...newItems] : newItems));
        setCursor(data?.next_cursor ?? null);
        setTotal(typeof data?.total === "number" ? data.total : newItems.length);
        setError("");
      } catch (e) {
        setError(errMsg(e, "Erro ao carregar denúncias"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [filter],
  );

  useEffect(() => {
    load(null, false, filter);
  }, [filter, load]);

  const runAction = async () => {
    if (!confirm) return;
    const { report, action } = confirm;
    setBusyId(report.id);
    try {
      const res = await apiFetch(`/admin/reports/${report.id}/${action === "resolve" ? "resolve" : "dismiss"}`, {
        method: "POST",
      });
      if (!res.ok) throw new Error((await res.text()) || `Erro ${res.status}`);
      toast.show(action === "resolve" ? "Denúncia resolvida." : "Denúncia dispensada.");
      setConfirm(null);
      load(null, false, filter);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao processar denúncia"), false);
    } finally {
      setBusyId(null);
    }
  };

  const filterOptions: { value: Filter; label: string; count?: number }[] = [
    { value: "pending", label: "Pendentes" },
    { value: "resolved", label: "Resolvidas" },
    { value: "dismissed", label: "Dispensadas" },
    { value: "", label: "Todas" },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Denúncias"
        subtitle={`${total} ${total === 1 ? "denúncia" : "denúncias"} ${
          filter ? `com status "${STATUS_LABEL[filter]}"` : "no total"
        }. Revise o conteúdo reportado pela comunidade.`}
      />

      {error && (
        <div role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented options={filterOptions} value={filter} onChange={(v) => setFilter(v)} />
        <p className="ml-auto text-sm text-slate-500" aria-live="polite">
          {items.length} de {total}
        </p>
      </div>

      <Panel>
        {loading ? (
          <div className="p-0">
            <SkeletonTable rows={8} cols={6} />
          </div>
        ) : items.length === 0 ? (
          <Empty
            icon="alert"
            title={filter === "pending" ? "Nenhuma denúncia pendente" : "Nenhuma denúncia encontrada"}
            text={
              filter === "pending"
                ? "Tudo em dia. Não há denúncias aguardando revisão."
                : "Não há denúncias para o filtro selecionado."
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/5 bg-white/[0.02]">
                  <tr>
                    <Th>Conteúdo</Th>
                    <Th>Motivo</Th>
                    <Th>Denunciante</Th>
                    <Th>Status</Th>
                    <Th>Criada em</Th>
                    <Th right>Ações</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {items.map((r) => (
                    <tr key={r.id} className="group transition-colors hover:bg-white/[0.03]">
                      <td className="px-5 py-3.5">
                        <div className="flex flex-col gap-1">
                          <Badge tone={TARGET_TONE[r.target_type]}>{TARGET_LABEL[r.target_type]}</Badge>
                          <span className="font-mono text-[11px] text-slate-500" title={r.target_id}>
                            {r.target_id.slice(0, 8)}…
                          </span>
                        </div>
                      </td>
                      <td className="max-w-sm px-5 py-3.5 text-slate-300">{r.reason}</td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-500" title={r.reporter_id}>
                        {r.reporter_id.slice(0, 8)}…
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                      </td>
                      <td className="px-5 py-3.5 text-slate-500">{fmtDate(r.created_at)}</td>
                      <td className="px-5 py-3.5">
                        {r.status === "pending" ? (
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => setConfirm({ report: r, action: "resolve" })}
                              disabled={busyId === r.id}
                              aria-label="Resolver denúncia"
                              className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-emerald-500/10 hover:text-emerald-300 disabled:opacity-50"
                            >
                              <Icon name="check" />
                            </button>
                            <button
                              onClick={() => setConfirm({ report: r, action: "dismiss" })}
                              disabled={busyId === r.id}
                              aria-label="Dispensar denúncia"
                              className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/5 hover:text-white disabled:opacity-50"
                            >
                              <Icon name="x" />
                            </button>
                          </div>
                        ) : (
                          <div className="text-right text-xs text-slate-600">
                            {r.resolved_at ? fmtDate(r.resolved_at) : "—"}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {cursor && (
              <div className="border-t border-white/5 p-4 text-center">
                <Btn variant="ghost" onClick={() => load(cursor, true)} disabled={loadingMore}>
                  {loadingMore ? "Carregando…" : "Carregar mais"}
                </Btn>
              </div>
            )}
          </>
        )}
      </Panel>

      {confirm && (
        <Modal
          title={confirm.action === "resolve" ? "Resolver denúncia" : "Dispensar denúncia"}
          onClose={() => setConfirm(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setConfirm(null)} disabled={busyId === confirm.report.id}>
                Cancelar
              </Btn>
              <Btn
                variant={confirm.action === "resolve" ? "primary" : "danger"}
                onClick={runAction}
                disabled={busyId === confirm.report.id}
              >
                {busyId === confirm.report.id
                  ? "Processando…"
                  : confirm.action === "resolve"
                    ? "Resolver"
                    : "Dispensar"}
              </Btn>
            </>
          }
        >
          <p className="text-sm text-slate-300">
            {confirm.action === "resolve"
              ? "Confirma que esta denúncia foi verificada e o conteúdo deve ser tratado?"
              : "Confirma que esta denúncia não procede e deve ser descartada?"}
          </p>
          <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.02] p-3 text-sm text-slate-400">
            <span className="text-slate-500">Motivo: </span>
            {confirm.report.reason}
          </div>
        </Modal>
      )}

      {toast.node}
    </div>
  );
}