"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { btnPrimary } from "@/lib/ui";

type RedeemKind = "voucher" | "coupon";

const ENDPOINTS: Record<RedeemKind, string> = {
  voucher: "/vip/voucher",
  coupon: "/vip/coupon",
};

const LABELS: Record<RedeemKind, { placeholder: string; success: string; button: string; error: string }> = {
  voucher: {
    placeholder: "Código do voucher",
    success: "Voucher resgatado com sucesso!",
    button: "Resgatar voucher",
    error: "Erro ao resgatar voucher",
  },
  coupon: {
    placeholder: "Código do cupom",
    success: "Cupom resgatado com sucesso!",
    button: "Resgatar cupom",
    error: "Erro ao resgatar cupom",
  },
};

export function VipRedeemForm({ myVip }: { myVip: { has_active_vip: boolean; plan_name: string | null; expires_at: string | null; days_remaining: number; source: string | null } | null }) {
  const [kind, setKind] = useState<RedeemKind>("voucher");
  const [code, setCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [error, setError] = useState("");
  const [redeemed, setRedeemed] = useState(false);

  const labels = LABELS[kind];

  const switchKind = (next: RedeemKind) => {
    if (next === kind) return;
    setKind(next);
    setCode("");
    setError("");
    setRedeemed(false);
  };

  const handleRedeem = async () => {
    if (!code.trim()) return;
    setRedeeming(true);
    setError("");
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "/api"}${ENDPOINTS[kind]}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || labels.error);
      }
      setCode("");
      setRedeemed(true);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : labels.error);
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div className="mb-6">
      <div className="flex justify-center gap-1 mb-3">
        {(["voucher", "coupon"] as RedeemKind[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => switchKind(k)}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
              kind === k ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {k === "voucher" ? "Voucher" : "Cupom"}
          </button>
        ))}
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={redeemed ? labels.success : labels.placeholder}
          disabled={redeemed}
          className="flex-1 h-11 pl-4 pr-4 bg-card border border-border rounded-xl text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {error && (
          <p className="mt-1 text-xs text-red-400">{error}</p>
        )}
        <button
          onClick={handleRedeem}
          disabled={redeeming || !code.trim() || redeemed}
          className={`${btnPrimary} w-full sm:w-auto !h-11`}
        >
          <Sparkles className="w-4 h-4" />
          {redeeming ? "Resgatando…" : redeemed ? "Resgatado!" : labels.button}
        </button>
      </div>
    </div>
  );
}