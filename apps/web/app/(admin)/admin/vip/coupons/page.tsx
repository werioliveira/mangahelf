"use client";

import {
  API_URL, Badge, Btn, Empty, Field, Icon, Modal, PageHeader, Panel, SearchBox, SkeletonTable, Th,
  errMsg, fmtDate, inputCls, useToast,
} from "../../_components/ui";
import { useEffect, useMemo, useState } from "react";

type Coupon = {
  id: string;
  code: string;
  plan_id: string;
  plan_name: string;
  discount_percent: number;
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

async function fetchCoupons() {
  const res = await fetch(`${API_URL}/admin/vip/coupons`, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao carregar cupons");
  return res.json() as Promise<Coupon[]>;
}

async function createCoupon(body: Record<string, unknown>) {
  const res = await fetch(`${API_URL}/admin/vip/coupons`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Erro ao criar cupom");
  return res.json() as Promise<{ code: string }>;
}

export default function CouponsPage() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  const [creating, setCreating] = useState(false);
  const [newPlanId, setNewPlanId] = useState("");
  const [newDiscount, setNewDiscount] = useState(0);
  const [newMaxUses, setNewMaxUses] = useState(1);
  const [newExpiresAt, setNewExpiresAt] = useState("");
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  useEffect(() => {
    Promise.all([fetchPlans(), fetchCoupons()])
      .then(([plansData, couponsData]) => {
        setPlans(plansData ?? []);
        setCoupons(couponsData ?? []);
      })
      .catch((e) => setError(errMsg(e, "Erro ao carregar dados")))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return coupons.filter(
      (c) => !q || c.plan_name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
    );
  }, [coupons, query]);

  const handleCreate = async () => {
    if (!newPlanId) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        plan_id: newPlanId,
        discount_percent: newDiscount,
        max_uses: newMaxUses,
      };
      if (newExpiresAt) {
        body.expires_at = new Date(newExpiresAt).toISOString();
      }
      const data = await createCoupon(body);
      setCreating(false);
      setNewPlanId("");
      setNewDiscount(0);
      setNewMaxUses(1);
      setNewExpiresAt("");
      toast.show(`Cupom criado: ${data.code}`);
      const couponsData = await fetchCoupons();
      setCoupons(couponsData ?? []);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao criar cupom"), false);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SkeletonTable rows={6} cols={6} />;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Cupons VIP"
        subtitle={`${coupons.length} cupom(ns) cadastrado(s). Crie códigos com desconto e limites de uso.`}
        action={
          <Btn onClick={() => setCreating(!creating)}><Icon name="plus" /> Novo cupom</Btn>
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
          <PageHeader title="Novo cupom VIP" subtitle="Selecione o plano e configure o cupom." />
          <div className="grid gap-4 md:grid-cols-4">
            <Field label="Plano VIP">
              <select value={newPlanId} onChange={(e) => setNewPlanId(e.target.value)} className={inputCls}>
                <option value="">Selecione um plano</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.duration} dias)</option>
                ))}
              </select>
            </Field>
            <Field label="Desconto (%)">
              <input
                type="number"
                min={0}
                max={100}
                value={newDiscount}
                onChange={(e) => setNewDiscount(parseInt(e.target.value) || 0)}
                className={inputCls}
              />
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
            <div className="flex justify-end gap-2 md:col-span-4">
              <Btn variant="ghost" onClick={() => setCreating(false)}>Cancelar</Btn>
              <Btn onClick={handleCreate} disabled={saving || !newPlanId}>
                {saving ? "Criando…" : "Criar cupom"}
              </Btn>
            </div>
          </div>
        </Panel>
      )}

      <Panel>
        {visible.length === 0 ? (
          <Empty
            icon="crown"
            title={coupons.length === 0 ? "Nenhum cupom VIP cadastrado" : "Nada encontrado"}
            text={coupons.length === 0 ? "Cadastre o primeiro cupom para começar." : "Tente outro termo de busca."}
            action={coupons.length === 0 ? <Btn onClick={() => setCreating(true)}><Icon name="plus" /> Criar primeiro cupom</Btn> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02]">
                <tr>
                  <Th>Código</Th>
                  <Th>Plano</Th>
                  <Th>Desconto</Th>
                  <Th>Usos</Th>
                  <Th>Expira em</Th>
                  <Th>Criado em</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visible.map((c) => (
                  <tr key={c.id} className="transition-colors hover:bg-white/[0.03]">
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-300">{c.code.slice(0, 8)}…</td>
                    <td className="px-5 py-3.5 font-medium text-slate-100">{c.plan_name}</td>
                    <td className="px-5 py-3.5">
                      <Badge tone="green">{c.discount_percent}%</Badge>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-300">{c.used_count} / {c.max_uses}</td>
                    <td className="px-5 py-3.5 text-slate-300">{c.expires_at ? fmtDate(c.expires_at) : "—"}</td>
                    <td className="px-5 py-3.5 text-slate-300">{fmtDate(c.created_at)}</td>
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