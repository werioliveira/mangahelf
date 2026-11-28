import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Crown, Check, Sparkles } from "lucide-react";
import { btnPrimary } from "@/lib/ui";
import { VipRedeemForm } from "@/components/vip/vip-redeem-form";

type Plan = {
  id: string;
  name: string;
  duration: number;
  perks: string[];
  created_at: string;
};

type VipStatus = {
  has_active_vip: boolean;
  plan_name: string | null;
  expires_at: string | null;
  days_remaining: number;
  source: string | null;
};

async function fetchPlans(): Promise<Plan[]> {
  const cookieStore = await cookies();
  const res = await fetch(`${process.env.API_INTERNAL_URL || "http://localhost:8080"}/vip/plans`, {
    cache: "no-store",
    headers: { cookie: cookieStore.toString() },
  });
  if (!res.ok) return [];
  return res.json();
}

async function fetchMyVip(): Promise<VipStatus | null> {
  const cookieStore = await cookies();
  const res = await fetch(`${process.env.API_INTERNAL_URL || "http://localhost:8080"}/vip/me`, {
    cache: "no-store",
    headers: { cookie: cookieStore.toString() },
  });
  if (!res.ok) return null;
  return res.json();
}

export const metadata: Metadata = {
  title: "VIP",
  description: "Apoie o MangaShelf e desbloqueie vantagens.",
};

export default async function VipPage() {
  const [plansRaw, myVip] = await Promise.all([fetchPlans(), fetchMyVip()]);
  const plans = plansRaw ?? [];

  const activePlan = myVip?.has_active_vip ? myVip.plan_name : null;
  const daysRemaining = myVip?.days_remaining ?? 0;

  return (
    <section className="relative py-12 md:py-20">
      <div className="max-w-[1400px] mx-auto px-6">
        {/* User VIP status */}
        <div className="relative max-w-lg mx-auto bg-card rounded-2xl border border-primary/20 overflow-hidden shadow-2xl shadow-primary/10">
          <div className="absolute -inset-16 bg-primary/5 blur-3xl -z-0" />
          <div className="relative p-8 md:p-10 text-center">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-accent/10 border border-accent/20 mb-6">
              <Crown className="w-8 h-8 text-accent" />
            </div>
            <h1 className="font-heading text-3xl md:text-4xl font-black text-foreground mb-2">MangaShelf VIP</h1>
            <p className="text-sm text-muted-foreground mb-6">
              Apoie a plataforma e a comunidade de tradução.
            </p>

            {myVip?.has_active_vip ? (
              <div className="mb-6 p-4 rounded-xl bg-green/10 border border-green/20">
                <div className="flex items-center justify-center gap-2 mb-2">
                  <Check className="w-5 h-5 text-green" />
                  <span className="font-semibold text-foreground">Seu VIP está ativo</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Plano: <span className="text-foreground font-medium">{myVip.plan_name}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  Expira em: <span className="text-foreground font-medium">{daysRemaining} dia(s)</span>
                </p>
              </div>
            ) : (
              <div className="flex items-end justify-center gap-1 mb-6">
                <span className="font-heading text-5xl font-black text-primary">R$ 12</span>
                <span className="text-sm text-muted-foreground pb-1.5">/mês</span>
              </div>
            )}

            <VipRedeemForm myVip={myVip} />

            {myVip?.has_active_vip ? (
              <p className="text-sm text-muted-foreground">
                Seu acesso VIP está ativo. Aproveite a leitura antecipada e conteúdo exclusivo.
              </p>
            ) : (
              <button className={`${btnPrimary} w-full !h-11`}>
                <Sparkles className="w-4 h-4" />
                Assinar VIP
              </button>
            )}
          </div>
        </div>

        {/* Plans list */}
        <div className="mt-12">
          <h2 className="font-heading text-2xl font-black text-foreground mb-6">Planos disponíveis</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {plans.length === 0 ? (
              <div className="col-span-3 text-center py-20">
                <p className="text-sm text-muted-foreground">Nenhum plano cadastrado ainda.</p>
              </div>
            ) : (
              plans.map((p) => (
                <div key={p.id} className="rounded-2xl border border-border bg-card p-6 hover:border-primary/50 transition-all">
                  <h3 className="font-bold text-lg text-foreground mb-2">{p.name}</h3>
                  <p className="text-sm text-muted-foreground mb-4">{p.duration} dias de acesso</p>
                  <div className="mb-4">
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Benefícios</span>
                    <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                      {Array.isArray(p.perks) && p.perks.length > 0
                        ? p.perks.map((perk, i) => <li key={i}>{perk}</li>)
                        : [<li key={0}>Sem benefícios específicos</li>]}
                    </ul>
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <span className="font-heading text-xl font-black text-primary">R$ {Math.round(p.duration / 30 * 12)},00</span>
                    <span className="text-xs text-muted-foreground">/ {p.duration} dias</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

