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
  useToast,
} from "../_components/ui";

export type Role = {
  id: string;
  name: string;
  position: number;
  system: boolean;
  permissions: string[];
  group_id?: string;
};

export default function RolesPage() {
  const [items, setItems] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const toast = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/admin/roles");
      if (!res.ok) throw new Error((await res.text()) || `Erro ${res.status}`);
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
      setError("");
    } catch (e) {
      setError(errMsg(e, "Erro ao carregar cargos"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Cargos" subtitle="Lista de cargos e suas permissões." />

      {error && (
        <div role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <Panel>
        {loading ? (
          <div className="p-0">
            <SkeletonTable rows={8} cols={5} />
          </div>
        ) : items.length === 0 ? (
          <Empty icon="users" title="Nenhum cargo" text="Nenhum cargo encontrado." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02]">
                <tr>
                  <Th>Nome</Th>
                  <Th>Posição</Th>
                  <Th>Sistema</Th>
                  <Th>Grupo</Th>
                  <Th className="max-w-[300px]">Permissões</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {items.map((r) => (
                  <tr key={r.id} className="group transition-colors hover:bg-white/[0.03]">
                    <td className="px-5 py-3.5 font-medium text-slate-100">{r.name}</td>
                    <td className="px-5 py-3.5 text-slate-400 font-mono text-xs">{r.position}</td>
                    <td className="px-5 py-3.5">
                      {r.system ? (
                        <Badge tone="amber">Sistema</Badge>
                      ) : (
                        <Badge tone="gray">Custom</Badge>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-slate-500 font-mono text-xs">
                      {r.group_id ? r.group_id.slice(0, 8) + "…" : "—"}
                    </td>
                    <td className="px-5 py-3.5 max-w-[300px]">
                      <div className="flex flex-wrap gap-1.5">
                        {r.permissions.length === 0 ? (
                          <span className="text-slate-500 text-xs">—</span>
                        ) : (
                          r.permissions.map((p) => (
                            <Badge key={p} tone="sky">
                              {p}
                            </Badge>
                          ))
                        )}
                      </div>
                    </td>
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
