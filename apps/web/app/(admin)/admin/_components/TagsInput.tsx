"use client";

import { useEffect, useRef, useState } from "react";
import { API_URL, Icon } from "./ui";
import type { TagSuggestion } from "@/lib/api-types";

type Props = {
  values: TagSuggestion[];
  onChange: (tags: TagSuggestion[]) => void;
  suggestionsPath: string; // ex.: "/admin/tags-suggestions"
  placeholder?: string;
  categoryFilter?: "genre" | "content_warning" | "theme";
};

export function TagsInput({
  values,
  onChange,
  suggestionsPath,
  placeholder = "Digite e pressione Enter",
  categoryFilter,
}: Props) {
  const [input, setInput] = useState("");
  const [suggestions, setSuggestions] = useState<TagSuggestion[]>([]);
  const [showSug, setShowSug] = useState(false);
  const [activeSug, setActiveSug] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = { current: undefined as any };

  const existingSlugs = useMemoSlugs(values);

  // Debounce para buscar sugestões
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!input.trim()) {
      setSuggestions([]);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (input.trim()) params.set("q", input.trim());
        if (categoryFilter) params.set("category", categoryFilter);
        const res = await fetch(`${API_URL}${suggestionsPath}?${params.toString()}`, {
          credentials: "include",
        });
        if (res.ok) {
          const data = (await res.json()) as TagSuggestion[];
          // Filtra tags já adicionadas (por slug)
          const filtered = data.filter((t) => !existingSlugs.has(t.slug)).slice(0, 8);
          setSuggestions(filtered);
          setShowSug(true);
          setActiveSug(-1);
        }
      } catch {
        // silencioso
      }
    }, 250);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [input, suggestionsPath, categoryFilter, existingSlugs]);

  // Fecha sugestões ao clicar fora
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSug(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const addTag = (tag: TagSuggestion) => {
    if (existingSlugs.has(tag.slug)) return;
    onChange([...values, tag]);
    setInput("");
    setActiveSug(-1);
    setShowSug(false);
  };

  const removeTag = (slug: string) => {
    onChange(values.filter((t) => t.slug !== slug));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (activeSug >= 0 && suggestions[activeSug]) {
        addTag(suggestions[activeSug]);
      } else if (input.trim()) {
        // Cria tag ad-hoc a partir do texto digitado, garantindo slug único
        const base = input.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
        if (!base) return;
        let slug = base;
        let i = 1;
        while (existingSlugs.has(slug)) {
          slug = `${base}-${i}`;
          i++;
        }
        addTag({ slug, label: input.trim(), category: "genre", color: "#6366f1" });
      }
      return;
    }
    if (e.key === "Backspace" && !input && values.length > 0) {
      e.preventDefault();
      removeTag(values[values.length - 1].slug);
      return;
    }
    if (showSug && suggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveSug((p) => (p + 1) % suggestions.length);
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveSug((p) => (p <= 0 ? suggestions.length - 1 : p - 1));
      }
      if (e.key === "Escape") {
        setShowSug(false);
      }
    }
  };

  const CATEGORY_BADGE: Record<string, { label: string; tone: string }> = {
    genre: { label: "Gênero", tone: "sky" },
    content_warning: { label: "Aviso", tone: "amber" },
    theme: { label: "Tema", tone: "violet" },
  };

  return (
    <div ref={containerRef} className="relative">
      <div
        onClick={() => inputRef.current?.focus()}
        className="flex min-h-[42px] flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 focus-within:border-indigo-400/50"
      >
        {values.map((t) => {
          const cat = CATEGORY_BADGE[t.category] ?? { label: (t.category || "—"), tone: "gray" };
          return (
            <span
              key={t.slug}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-500/20 px-2.5 py-1 text-xs font-medium text-indigo-200 border border-indigo-500/30"
            >
              <span
                className={`inline-flex items-center justify-center min-w-[16px] h-5 rounded-full px-1.5 text-[10px] font-bold border ${cat.tone === "sky" ? "text-sky-300 border-sky-400/50 bg-sky-500/10" : cat.tone === "amber" ? "text-amber-300 border-amber-400/50 bg-amber-500/10" : cat.tone === "violet" ? "text-violet-300 border-violet-400/50 bg-violet-500/10" : "text-slate-300 border-slate-500/50 bg-slate-600/20"}`}
                style={{ borderColor: t.color }}
              >
                {cat.label.charAt(0)}
              </span>
              <span className="truncate max-w-[140px]">{t.label}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeTag(t.slug);
                }}
                aria-label={`Remover tag ${t.label}`}
                className="rounded hover:bg-indigo-500/30"
              >
                <Icon name="x" className="h-3 w-3" />
              </button>
            </span>
          );
        })}
        <input
          ref={inputRef}
          value={input}
          placeholder={values.length === 0 ? placeholder : ""}
          className="min-w-[120px] flex-1 bg-transparent px-1 py-0.5 text-sm text-slate-200 outline-none placeholder:text-slate-500"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          aria-label="Adicionar tag"
        />
      </div>

      {showSug && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-white/10 bg-[#0e1426] py-1 shadow-xl"
        >
          {suggestions.map((s, i) => {
            const cat = CATEGORY_BADGE[s.category] ?? { label: s.category, tone: "gray" };
            return (
              <li
                key={s.slug}
                role="option"
                aria-selected={i === activeSug}
                onMouseEnter={() => setActiveSug(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  addTag(s);
                }}
                className={`cursor-pointer px-3 py-2 text-sm ${
                  i === activeSug ? "bg-indigo-500/15 text-indigo-300" : "text-slate-300 hover:bg-white/5"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="truncate">{s.label}</span>
                  {(() => {
                    const c = CATEGORY_BADGE[s.category] ?? { label: (s.category || "—"), tone: "gray" };
                    return (
                      <span
                        className={`inline-flex items-center justify-center min-w-[16px] h-5 rounded-full px-1.5 text-[10px] font-bold border ${c.tone === "sky" ? "text-sky-300 border-sky-400/50 bg-sky-500/10" : c.tone === "amber" ? "text-amber-300 border-amber-400/50 bg-amber-500/10" : c.tone === "violet" ? "text-violet-300 border-violet-400/50 bg-violet-500/10" : "text-slate-300 border-slate-500/50 bg-slate-600/20"}`}
                        style={{ borderColor: s.color }}
                      >
                        {c.label.charAt(0)}
                      </span>
                    );
                  })()}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function useMemoSlugs(values: TagSuggestion[]): Set<string> {
  const set = new Set<string>();
  for (const t of values) set.add(t.slug);
  return set;
}
