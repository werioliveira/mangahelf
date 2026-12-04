"use client";

import {
  API_URL, Badge, Empty, PageHeader, Panel, SearchBox, SkeletonTable, Th,
  errMsg, fmtDate,
} from "../../_components/ui";
import { useEffect, useMemo, useState } from "react";

type Order = {
  id: string;
  user_id: string;
  user_email: string;
  plan_id: string;
  plan_name: string;
  amount_cents: number;
  currency: string;
  status: string;
  provider: string;
  provider_ref: string | null;
  created_at: string;
  updated_at: string;
};

async function fetchOrders() {
  const res = await fetch(`${API_URL}/admin/vip/orders`, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao carregar pedidos");
  return res.json() as Promise<Order[]>;
}

const STATUS_TONES: Record<string, "green" | "amber" | "red" | "gray" | "sky"> = {
  paid: "green",
  pending: "amber",
  failed: "red",
  canceled: "gray",
  refunded: "sky",
};

const fmtAmount = (cents: number, currency: string) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: currency || "USD" }).format(
    (cents ?? 0) / 100,
  );

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    fetchOrders()
      .then((data) => setOrders(data ?? []))
      .catch((e) => setError(errMsg(e, "Erro ao carregar dados")))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter(
      (o) =>
        !q ||
        o.user_email.toLowerCase().includes(q) ||
        o.plan_name.toLowerCase().includes(q) ||
        o.id.toLowerCase().includes(q),
    );
  }, [orders, query]);

  if (loading) return <SkeletonTable rows={6} cols={7} />;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Pedidos VIP"
        subtitle={`${orders.length} pedido(s). Pedidos de pagamento (scaffolding, sem provedor real).`}
      />

      {error && (
        <div className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={query} onChange={setQuery} placeholder="Buscar por usuário, plano ou pedido" />
      </div>

      <Panel>
        {visible.length === 0 ? (
          <Empty
            icon="crown"
            title={orders.length === 0 ? "Nenhum pedido VIP" : "Nada encontrado"}
            text={orders.length === 0 ? "Os pedidos aparecerão aqui." : "Tente outro termo de busca."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02]">
                <tr>
                  <Th>Pedido</Th>
                  <Th>Usuário</Th>
                  <Th>Plano</Th>
                  <Th>Valor</Th>
                  <Th>Status</Th>
                  <Th>Provedor</Th>
                  <Th>Criado em</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visible.map((o) => (
                  <tr key={o.id} className="transition-colors hover:bg-white/[0.03]">
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-300">{o.id.slice(0, 8)}…</td>
                    <td className="px-5 py-3.5 text-slate-100">{o.user_email || o.user_id}</td>
                    <td className="px-5 py-3.5 font-medium text-slate-100">{o.plan_name}</td>
                    <td className="px-5 py-3.5 text-slate-300">{fmtAmount(o.amount_cents, o.currency)}</td>
                    <td className="px-5 py-3.5">
                      <Badge tone={STATUS_TONES[o.status] ?? "gray"}>{o.status}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-slate-300">{o.provider}</td>
                    <td className="px-5 py-3.5 text-slate-300">{fmtDate(o.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}