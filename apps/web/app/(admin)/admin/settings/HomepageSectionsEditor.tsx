"use client";

import { useMemo } from "react";

type HomeSection = { key: string; enabled: boolean };

const SECTION_LABELS: Record<string, string> = {
  hero: "Hero (carrossel de destaque)",
  latest: "Recentemente atualizadas",
  popular: "Mais populares (Top 10)",
  recommended: "Recomendados para você",
};

function parse(value: string): HomeSection[] {
  try {
    const v = JSON.parse(value);
    if (Array.isArray(v)) {
      return v
        .filter((x) => x && typeof x.key === "string")
        .map((x) => ({ key: x.key, enabled: x.enabled !== false }));
    }
  } catch {}
  return [];
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ease-in-out duration-200 focus:outline-none ${
        checked ? "bg-indigo-600" : "bg-slate-700"
      }`}
    >
      <span
        className={`pointer-events-none block h-5 w-5 rounded-full bg-white shadow ring-0 transition-transform ease-in-out duration-200 ${
          checked ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}

export function HomepageSectionsEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const sections = useMemo(() => parse(value), [value]);

  const commit = (next: HomeSection[]) => onChange(JSON.stringify(next));

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= sections.length) return;
    const next = [...sections];
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };

  const toggle = (i: number, enabled: boolean) => {
    const next = sections.map((s, idx) => (idx === i ? { ...s, enabled } : s));
    commit(next);
  };

  if (sections.length === 0) {
    return (
      <div className="text-xs text-slate-500">
        JSON inválido. Edite manualmente ou use o formato:
        <code className="block mt-1 text-[10px] text-slate-400">{'[{"key":"hero","enabled":true}]'}</code>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 min-w-[300px]">
      {sections.map((s, i) => (
        <div key={s.key} className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2">
          <span className="text-xs font-mono text-slate-400 w-6">{i + 1}</span>
          <Toggle checked={s.enabled} onChange={(v) => toggle(i, v)} />
          <span className="flex-1 text-sm text-slate-200">{SECTION_LABELS[s.key] ?? s.key}</span>
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => move(i, -1)}
              disabled={i === 0}
              aria-label="Mover para cima"
              className="rounded px-1.5 text-slate-400 hover:bg-white/10 disabled:opacity-30"
            >
              ▲
            </button>
            <button
              type="button"
              onClick={() => move(i, 1)}
              disabled={i === sections.length - 1}
              aria-label="Mover para baixo"
              className="rounded px-1.5 text-slate-400 hover:bg-white/10 disabled:opacity-30"
            >
              ▼
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}