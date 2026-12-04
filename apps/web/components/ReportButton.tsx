"use client";

import { useEffect, useState } from "react";
import { Flag, X, AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { createReport, type ReportTargetType } from "@/lib/api";
import { Select } from "@/components/Select";

const REASONS = [
  "Conteúdo inadequado",
  "Violação de direitos autorais",
  "Spam ou publicidade",
  "Discurso de ódio",
  "Conteúdo sexual explícito",
  "Violência gráfica",
  "Outro",
];

interface ReportButtonProps {
  targetType: ReportTargetType;
  targetId: string;
  /** Rótulo do botão. Padrão: "Reportar". */
  label?: string;
  /** Se true, mostra apenas o ícone (para espaços compactos). */
  compact?: boolean;
  className?: string;
}

export function ReportButton({
  targetType,
  targetId,
  label = "Reportar",
  compact = false,
  className = "",
}: ReportButtonProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, submitting]);

  function openModal() {
    setReason(REASONS[0]);
    setDetails("");
    setError("");
    setDone(false);
    setOpen(true);
  }

  function close() {
    if (submitting) return;
    setOpen(false);
  }

  async function submit() {
    const finalReason =
      reason === "Outro"
        ? details.trim()
        : details.trim()
          ? `${reason}: ${details.trim()}`
          : reason;
    if (!finalReason) {
      setError("Descreva o motivo da denúncia.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await createReport(targetType, targetId, finalReason);
      setDone(true);
      setTimeout(() => setOpen(false), 1500);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível enviar a denúncia.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        aria-label={label}
        className={
          compact
            ? `inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${className}`
            : `inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${className}`
        }
      >
        <Flag className="h-4 w-4" />
        {!compact && <span>{label}</span>}
      </button>

      {open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={close} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={label}
            className="relative flex w-full max-w-md flex-col rounded-2xl border border-border bg-card shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h3 className="text-base font-semibold text-foreground">{label}</h3>
              <button
                onClick={close}
                aria-label="Fechar"
                disabled={submitting}
                className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {done ? (
              <div className="flex flex-col items-center gap-3 px-5 py-10 text-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-500" />
                <p className="text-sm font-medium text-foreground">Denúncia enviada</p>
                <p className="text-xs text-muted-foreground">
                  Obrigado. Nossa equipe de moderação irá revisar o conteúdo.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-4 px-5 py-5">
                  <p className="text-sm text-muted-foreground">
                    Selecione o motivo da denúncia. Sua identidade não será revelada ao autor do conteúdo.
                  </p>
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-foreground">Motivo</label>
                   <Select value={reason} onChange={(v) => setReason(v ?? REASONS[0])} options={REASONS.map((r) => ({ value: r, label: r }))} />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-foreground">
                      {reason === "Outro" ? "Descreva o motivo" : "Detalhes (opcional)"}
                    </label>
                    <textarea
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                      rows={3}
                      placeholder="Forneça mais informações para ajudar na moderação..."
                      className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
                    />
                  </div>
                  {error && (
                    <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
                      <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}
                </div>
                <div className="flex justify-end gap-2 border-t border-border px-5 py-4">
                  <button
                    onClick={close}
                    disabled={submitting}
                    className="inline-flex h-10 items-center rounded-lg border border-border px-4 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={submit}
                    disabled={submitting}
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Enviar denúncia
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}