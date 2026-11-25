"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { btnPrimary } from "@/lib/ui";

export function VipRedeemForm({ myVip }: { myVip: { has_active_vip: boolean; plan_name: string | null; expires_at: string | null; days_remaining: number; source: string | null } | null }) {
  const [voucherCode, setVoucherCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [error, setError] = useState("");
  const [redeemed, setRedeemed] = useState(false);

  const handleRedeem = async () => {
    if (!voucherCode.trim()) return;
    setRedeeming(true);
    setError("");
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080"}/vip/voucher`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: voucherCode.trim() }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || "Erro ao resgatar voucher");
      }
      setVoucherCode("");
      setRedeemed(true);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao resgatar voucher");
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div className="flex flex-col sm:flex-row gap-2 mb-6">
      <input
        type="text"
        value={voucherCode}
        onChange={(e) => setVoucherCode(e.target.value)}
        placeholder={redeemed ? "Voucher resgatado com sucesso!" : "Código do voucher"}
        disabled={redeemed}
        className="flex-1 h-11 pl-4 pr-4 bg-card border border-border rounded-xl text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
      />
      {error && (
        <p className="mt-1 text-xs text-red-400">{error}</p>
      )}
      <button
        onClick={handleRedeem}
        disabled={redeeming || !voucherCode.trim() || redeemed}
        className={`${btnPrimary} w-full sm:w-auto !h-11`}
      >
        <Sparkles className="w-4 h-4" />
        {redeeming ? "Resgatando…" : redeemed ? "Resgatado!" : "Resgatar voucher"}
      </button>
    </div>
  );
}
