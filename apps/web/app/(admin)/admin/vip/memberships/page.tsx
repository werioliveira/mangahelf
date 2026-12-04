"use client";

import {
  API_URL, Badge, Btn, Empty, Field, Icon, Modal, PageHeader, Panel, SearchBox, SkeletonTable, Th,
  errMsg, fmtDate, inputCls, useToast,
} from "../../_components/ui";
import { useEffect, useMemo, useState } from "react";

type Membership = {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  plan_id: string;
  plan_name: string;
  starts_at: string;
  expires_at: string;
  source: string;
  created_at: string;
};

type Plan = {
  id: string;
  name: string;
  duration: number;
  perks: string[];
  created_at: string;
};

async function fetchMemberships() {
  const res = await fetch(`${API_URL}/admin/vip/memberships`, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao carregar assinaturas");
  return res.json() as Promise<Membership[]>;
}

async function fetchPlans() {
  const res = await fetch(`${API_URL}/admin/vip/plans`, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao carregar planos VIP");
  return res.json() as Promise<Plan[]>;
}

async function grantMembership(body: Record<string, unknown>) {
  const res = await fetch(`${API_URL}/admin/vip/memberships/grant`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("Erro ao conceder VIP");
}

async function revokeMembership(membershipId: string) {
  const res = await fetch(`${API_URL}/admin/vip/memberships/revoke`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ membership_id: membershipId }),
  });
  if (!res.ok) throw new Error("Erro ao revogar VIP");
}

async function extendMembership(membershipId: string, extraDays: number) {
  const res = await fetch(`${API_URL}/admin/vip/memberships/extend`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ membership_id: membershipId, extra_days: extraDays }),
  });
  if (!res.ok) throw new Error("Erro ao estender VIP");
}

export default function MembershipsPage() {
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  const [creating, setCreating] = useState(false);
  const [newUserId, setNewUserId] = useState("");
  const [newPlanId, setNewPlanId] = useState("");
  const [saving, setSaving] = useState(false);
  const [extending, setExtending] = useState<{ membershipId: string; days: string } | null>(null);
  const [toRevoke, setToRevoke] = useState<Membership | null>(null);
  const toast = useToast();

  useEffect(() => {
    Promise.all([fetchMemberships(), fetchPlans()])
      .then(([membershipsData, plansData]) => {
        setMemberships(membershipsData ?? []);
        setPlans(plansData ?? []);
      })
      .catch((e) => setError(errMsg(e, "Erro ao carregar dados")))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return memberships.filter(
      (m) =>
        !q ||
        m.user_name.toLowerCase().includes(q) ||
        m.user_email.toLowerCase().includes(q) ||
        m.plan_name.toLowerCase().includes(q),
    );
  }, [memberships, query]);

  const handleGrant = async () => {
    if (!newUserId || !newPlanId) return;
    setSaving(true);
    try {
      await grantMembership({ user_id: newUserId, plan_id: newPlanId, source: "admin" });
      setCreating(false);
      setNewUserId("");
      setNewPlanId("");
      toast.show("VIP concedido.");
      const data = await fetchMemberships();
      setMemberships(data ?? []);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao conceder VIP"), false);
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async () => {
    if (!toRevoke) return;
    setSaving(true);
    try {
      await revokeMembership(toRevoke.id);
      setMemberships((m) => m.filter((m) => m.id !== toRevoke.id));
      toast.show("VIP revogado.");
      setToRevoke(null);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao revogar VIP"), false);
    } finally {
      setSaving(false);
    }
  };

  const handleExtend = async (membershipId: string, days: string) => {
    const extraDays = parseInt(days) || 0;
    if (extraDays <= 0) return;
    setSaving(true);
    try {
      await extendMembership(membershipId, extraDays);
      setExtending(null);
      toast.show("VIP estendido.");
      const data = await fetchMemberships();
      setMemberships(data ?? []);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao estender VIP"), false);
    } finally {
      setSaving(false);
    }
  };

  const openExtend = (m: Membership) => {
    setExtending({ membershipId: m.id, days: "30" });
  };

  if (loading) return <SkeletonTable rows={6} cols={7} />;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Assinaturas VIP"
        subtitle={`${memberships.length} assinatura(s). Gerencie membros VIP.`}
        action={
          <Btn onClick={() => setCreating(!creating)}><Icon name="plus" /> Conceder VIP</Btn>
        }
      />

      {error && (
        <div className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={query} onChange={setQuery} placeholder="Buscar por usuário, email ou plano" />
      </div>

      {creating && (
        <Panel>
          <PageHeader title="Conceder VIP" subtitle="Selecione o usuário e o plano." />
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="User ID">
              <input value={newUserId} onChange={(e) => setNewUserId(e.target.value)} className={inputCls} placeholder="UUID do usuário" />
            </Field>
            <Field label="Plano VIP">
              <select value={newPlanId} onChange={(e) => setNewPlanId(e.target.value)} className={inputCls}>
                <option value="">Selecione um plano</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.duration} dias)</option>
                ))}
              </select>
            </Field>
            <div className="flex justify-end gap-2 md:col-span-3">
              <Btn variant="ghost" onClick={() => setCreating(false)}>Cancelar</Btn>
              <Btn onClick={handleGrant} disabled={saving || !newUserId || !newPlanId}>
                {saving ? "Concedendo…" : "Conceder VIP"}
              </Btn>
            </div>
          </div>
        </Panel>
      )}

      <Panel>
        {visible.length === 0 ? (
          <Empty
            icon="crown"
            title={memberships.length === 0 ? "Nenhuma assinatura VIP" : "Nada encontrado"}
            text={memberships.length === 0 ? "Conceda o primeiro VIP para começar." : "Tente outro termo de busca."}
            action={memberships.length === 0 ? <Btn onClick={() => setCreating(true)}><Icon name="plus" /> Conceder primeiro VIP</Btn> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02]">
                <tr>
                  <Th>Usuário</Th>
                  <Th>Plano</Th>
                  <Th>Início</Th>
                  <Th>Expira em</Th>
                  <Th>Origem</Th>
                  <Th>Criado em</Th>
                  <Th right>Ações</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visible.map((m) => (
                  <tr key={m.id} className="transition-colors hover:bg-white/[0.03]">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-100">{m.user_name || "—"}</div>
                      <div className="text-xs text-slate-500">{m.user_email}</div>
                      <div className="font-mono text-xs text-slate-400">{m.user_id}</div>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-100">{m.plan_name}</td>
                    <td className="px-5 py-3.5 text-slate-300">{fmtDate(m.starts_at)}</td>
                    <td className="px-5 py-3.5 text-slate-300">{fmtDate(m.expires_at)}</td>
                    <td className="px-5 py-3.5">
                      <Badge tone={m.source === "admin" ? "violet" : m.source === "voucher" ? "sky" : "amber"}>{m.source}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-slate-300">{fmtDate(m.created_at)}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => openExtend(m)}
                          aria-label={`Estender ${m.plan_name}`}
                          className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"
                        >
                          <Icon name="revert" />
                        </button>
                        <button
                          onClick={() => setToRevoke(m)}
                          aria-label={`Revogar ${m.plan_name}`}
                          className="rounded-lg p-2 text-slate-400 hover:bg-red-500/10 hover:text-red-300"
                        >
                          <Icon name="trash" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {extending && (
        <Modal
          title="Estender assinatura VIP"
          onClose={() => setExtending(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setExtending(null)}>Cancelar</Btn>
              <Btn onClick={() => handleExtend(extending.membershipId, extending.days)} disabled={saving}>
                {saving ? "Estendendo…" : "Estender"}
              </Btn>
            </>
          }
        >
          <Field label="Dias adicionais">
            <input
              type="number"
              min={1}
              value={extending.days}
              onChange={(e) => setExtending({ ...extending, days: e.target.value })}
              className={inputCls}
            />
          </Field>
        </Modal>
      )}

      {toRevoke && (
        <Modal
          title="Revogar VIP"
          onClose={() => setToRevoke(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setToRevoke(null)}>Cancelar</Btn>
              <Btn variant="danger" onClick={handleRevoke} disabled={saving}>
                {saving ? "Revogando…" : "Revogar"}
              </Btn>
            </>
          }
        >
          <p className="text-sm text-slate-300">
            Tem certeza que deseja revogar o VIP <strong className="text-white">{toRevoke.plan_name}</strong> do usuário <strong className="text-white">{toRevoke.user_name || toRevoke.user_id}</strong>?
          </p>
        </Modal>
      )}

      {toast.node}
    </div>
  );
}