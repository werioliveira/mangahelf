"use client";

import { useState, useRef, useEffect, useCallback, memo } from "react";
import { ChevronDown, Search as SearchIcon, X } from "lucide-react";

type SelectOption = {
  value: string;
  label: string;
  icon?: React.ReactNode;
};

const SelectOption = memo(({ option, value, onSelect, close }: { option: SelectOption; value: string | null; onSelect: (v: string) => void; close: () => void }) => {
  const active = value === option.value;
  return (
    <button
      type="button"
      onClick={() => { onSelect(option.value); close(); }}
      className={`w-full flex items-center gap-2 px-3 py-2.5 text-sm transition-colors ${active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-secondary/50"}`}
    >
      {option.icon && <span className="w-4 h-4 shrink-0">{option.icon}</span>}
      <span className={active ? "font-medium" : "font-normal"}>{option.label}</span>
    </button>
  );
});

export function Select({
  value,
  onChange,
  options,
  placeholder = "Selecionar",
  searchable = false,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  options: SelectOption[];
  placeholder?: string;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filteredOptions = useCallback(() => {
    if (!query) return options;
    const q = query.toLowerCase();
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, query]);

  const selected = options.find((o) => o.value === value);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false);
    if (e.key === "Enter" && inputRef.current && filteredOptions().length > 0) {
      e.preventDefault();
      onChange(filteredOptions()[0].value);
      setOpen(false);
    }
  };

  return (
    <div ref={ref} className="relative w-full" onKeyDown={handleKeyDown}>
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          if (!open && searchable && inputRef.current) inputRef.current.focus();
        }}
        className="w-full h-10 px-3 pr-10 bg-card border border-border rounded-xl text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring focus:border-primary flex items-center justify-between gap-2 group transition-colors min-w-[120px]"
        disabled={false}
      >
        <span className="flex-1 truncate text-left">
          {selected ? (
            <span className="font-medium text-foreground">{selected.label}</span>
          ) : (
            <span className="text-muted-foreground">{placeholder}</span>
          )}
        </span>
        <ChevronDown className={`w-4 h-4 shrink-0 text-muted-foreground group-focus:text-primary transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute z-50 mt-1.5 w-full bg-card border border-border rounded-xl shadow-xl overflow-hidden animate-in fade-in slide-in-from-top-2 duration-200">
          {searchable && (
            <div className="px-3 py-2 border-b border-border bg-background/50">
              <div className="relative">
                <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <input
                  ref={inputRef}
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar..."
                  className="w-full pl-9 pr-3 py-1.5 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-0"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="max-h-48 overflow-y-auto py-1">
            <button
              type="button"
              onClick={() => { onChange(null); setOpen(false); }}
              className="w-full text-left px-3 py-2.5 text-sm hover:bg-secondary/50 text-muted-foreground"
            >
              Limpar
            </button>
            {filteredOptions().map((o) => (
              <SelectOption key={o.value} option={o} value={value} onSelect={onChange} close={() => setOpen(false)} />
            ))}
            {filteredOptions().length === 0 && (
              <div className="px-3 py-3 text-sm text-muted-foreground text-center">
                Nenhuma opção encontrada
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

SelectOption.displayName = "SelectOption";
