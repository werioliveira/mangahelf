"use client";

import { useCallback, useEffect, useState } from "react";
import {
  apiFetch,
  Badge,
  Empty,
  PageHeader,
  Panel,
  SkeletonTable,
  Th,
  errMsg,
  fmtDate,
  useToast,
} from "../_components/ui";
import type { AuditEntry } from "@/lib/api";

export default function AuditPage() {
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const toast = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/admin/audit?limit=100");
      if (!res.ok) throw new Error((await res.text()) || `Erro ${res.status}`);
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
      setError("");
    } catch (e) {
      setError(errMsg(e, "Erro ao carregar auditoria"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Auditoria" subtitle="Log de ações administrativas." />

      {error && (
        <div role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <Panel>
        {loading ? (
          <div className="p-0">
            <SkeletonTable rows={8} cols={4} />
          </div>
        ) : items.length === 0 ? (
          <Empty icon="layers" title="Sem registros" text="Nenhuma ação administrativa registrada." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02]">
                <tr>
                  <Th>Ação</Th>
                  <Th>Ator</Th>
                  <Th>Alvo</Th>
                  <Th>Data</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {items.map((e) => (
                  <tr key={e.id} className="group transition-colors hover:bg-white/[0.03]">
                    <td className="px-5 py-3.5">
                      <Badge tone="sky">{e.action}</Badge>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500" title={e.actor_id ?? ""}>
                      {e.actor_id ? `${e.actor_id.slice(0, 8)}…` : "—"}
                    </td>
                    <td className="px-5 py-3.5 text-slate-300">
                      {e.target_type ? (
                        <div className="flex flex-col gap-1">
                          <span>{e.target_type}</span>
                          {e.target_id && (
                            <span className="font-mono text-[11px] text-slate-500" title={e.target_id}>
                              {e.target_id.slice(0, 8)}…
                            </span>
                          )}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-slate-500">{fmtDate(e.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {toast.node}
    </div>
  );
}