"use client";

import {
  API_URL, Badge, Btn, Empty, Field, Icon, Modal, PageHeader, Panel, SearchBox, SkeletonTable, Th,
  errMsg, fmtDate, inputCls, useToast,
} from "../../_components/ui";
import { useEffect, useMemo, useState } from "react";

type Voucher = {
  id: string;
  code_prefix: string;
  plan_id: string;
  plan_name: string;
  max_uses: number;
  used_count: number;
  expires_at: string | null;
  created_at: string;
};

type Plan = {
  id: string;
  name: string;
  duration: number;
  perks: string[];
  created_at: string;
};

async function fetchPlans() {
  const res = await fetch(`${API_URL}/admin/vip/plans`, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao carregar planos VIP");
  return res.json() as Promise<Plan[]>;
}

async function fetchVouchers() {
  const res = await fetch(`${API_URL}/admin/vip/vouchers`, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao carregar vouchers");
  return res.json() as Promise<Voucher[]>;
}

async function createVoucher(body: Record<string, unknown>) {
  const res = await fetch(`${API_URL}/admin/vip/vouchers`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Erro ao criar voucher");
  return res.json() as Promise<{ code: string }>;
}

export default function VouchersPage() {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  const [creating, setCreating] = useState(false);
  const [newPlanId, setNewPlanId] = useState("");
  const [newMaxUses, setNewMaxUses] = useState(1);
  const [newExpiresAt, setNewExpiresAt] = useState("");
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  useEffect(() => {
    Promise.all([fetchPlans(), fetchVouchers()])
      .then(([plansData, vouchersData]) => {
        setPlans(plansData ?? []);
        setVouchers(vouchersData ?? []);
      })
      .catch((e) => setError(errMsg(e, "Erro ao carregar dados")))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return vouchers.filter(
      (v) => !q || v.plan_name.toLowerCase().includes(q) || v.code_prefix.toLowerCase().includes(q),
    );
  }, [vouchers, query]);

  const handleCreate = async () => {
    if (!newPlanId) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        plan_id: newPlanId,
        max_uses: newMaxUses,
      };
      if (newExpiresAt) {
        body.expires_at = new Date(newExpiresAt).toISOString();
      }
      const data = await createVoucher(body);
      setCreating(false);
      setNewPlanId("");
      setNewMaxUses(1);
      setNewExpiresAt("");
      toast.show(`Voucher criado: ${data.code}`);
      const vouchersData = await fetchVouchers();
      setVouchers(vouchersData ?? []);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao criar voucher"), false);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SkeletonTable rows={6} cols={5} />;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Vouchers VIP"
        subtitle={`${vouchers.length} voucher(s) cadastrado(s). Crie códigos para assinaturas.`}
        action={
          <Btn onClick={() => setCreating(!creating)}><Icon name="plus" /> Novo voucher</Btn>
        }
      />

      {error && (
        <div className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={query} onChange={setQuery} placeholder="Buscar por plano ou código" />
      </div>

      {creating && (
        <Panel>
          <PageHeader title="Novo voucher VIP" subtitle="Selecione o plano e configure o voucher." />
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Plano VIP">
              <select value={newPlanId} onChange={(e) => setNewPlanId(e.target.value)} className={inputCls}>
                <option value="">Selecione um plano</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.duration} dias)</option>
                ))}
              </select>
            </Field>
            <Field label="Máx. usos">
              <input
                type="number"
                min={1}
                value={newMaxUses}
                onChange={(e) => setNewMaxUses(parseInt(e.target.value) || 1)}
                className={inputCls}
              />
            </Field>
            <Field label="Expira em (opcional)">
              <input
                type="datetime-local"
                value={newExpiresAt}
                onChange={(e) => setNewExpiresAt(e.target.value)}
                className={inputCls}
              />
            </Field>
            <div className="flex justify-end gap-2 md:col-span-3">
              <Btn variant="ghost" onClick={() => setCreating(false)}>Cancelar</Btn>
              <Btn onClick={handleCreate} disabled={saving || !newPlanId}>
                {saving ? "Criando…" : "Criar voucher"}
              </Btn>
            </div>
          </div>
        </Panel>
      )}

      <Panel>
        {visible.length === 0 ? (
          <Empty
            icon="crown"
            title={vouchers.length === 0 ? "Nenhum voucher VIP cadastrado" : "Nada encontrado"}
            text={vouchers.length === 0 ? "Cadastre o primeiro voucher para começar." : "Tente outro termo de busca."}
            action={vouchers.length === 0 ? <Btn onClick={() => setCreating(true)}><Icon name="plus" /> Criar primeiro voucher</Btn> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02]">
                <tr>
                  <Th>Código</Th>
                  <Th>Plano</Th>
                  <Th>Usos</Th>
                  <Th>Expira em</Th>
                  <Th>Criado em</Th>
                  <Th right>Ações</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visible.map((v) => (
                  <tr key={v.id} className="transition-colors hover:bg-white/[0.03]">
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-300">{v.code_prefix}…</td>
                    <td className="px-5 py-3.5 font-medium text-slate-100">{v.plan_name}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-300">{v.used_count} / {v.max_uses}</td>
                    <td className="px-5 py-3.5 text-slate-300">{v.expires_at ? fmtDate(v.expires_at) : "—"}</td>
                    <td className="px-5 py-3.5 text-slate-300">{fmtDate(v.created_at)}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-1">
                        <span className="flex items-center gap-1 px-2 py-1 rounded text-xs bg-white/5 text-slate-400" title="Copiar código completo não disponível">
                          <Icon name="alert" className="h-3 w-3" />
                          oculto
                        </span>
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