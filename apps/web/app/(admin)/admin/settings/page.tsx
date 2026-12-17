"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  API_URL, Badge, Btn, Empty, Field, Icon, Modal, PageHeader, Panel, SearchBox, SkeletonTable, Th,
  errMsg, fmtDate, inputCls, useToast, type Tone,
} from "../_components/ui";
import { HomepageSectionsEditor } from "./HomepageSectionsEditor";
import { Select } from "@/components/Select";

type Group = "site" | "search" | "ui" | "internal" | "reading" | "vip" | "content" | "analytics" | "security";

const GROUP_LABELS: Record<Group, string> = {
  site: "Site",
  search: "Busca",
  ui: "Interface",
  internal: "Interno",
  reading: "Leitura",
  vip: "VIP",
  content: "Conteúdo",
  analytics: "Analytics",
  security: "Segurança",
};

const GROUP_ICONS: Record<Group, React.ReactNode> = {
  site: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M3 7v16a2 2 0 002 2h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2-2z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M17 17h5M17 12h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  search: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="11" cy="11" r="8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M21 21l-4.3-4.3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  ui: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="3" width="20" height="14" rx="2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="8" y1="21" x2="16" y2="21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="12" y1="17" x2="12" y2="21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  internal: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="2" y="2" width="20" height="20" rx="5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 11.37A4 4 0 1112.63 8 4 4 0 018.75 3.25" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  reading: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  vip: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  content: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  analytics: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <line x1="18" y1="20" x2="18" y2="4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="12" y1="20" x2="12" y2="4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="6" y1="20" x2="6" y2="4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  security: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
};

const GROUPS: { key: Group; label: string }[] = [
  { key: "site", label: "Site" },
  { key: "search", label: "Busca" },
  { key: "ui", label: "Interface" },
  { key: "reading", label: "Leitura" },
  { key: "vip", label: "VIP" },
  { key: "content", label: "Conteúdo" },
  { key: "analytics", label: "Analytics" },
  { key: "security", label: "Segurança" },
  { key: "internal", label: "Interno" },
];

const unquote = (v: unknown): string => {
  if (typeof v !== "string") return String(v);
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  return v;
};

const displayValue = (v: unknown) => {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return String(v);
  if (Array.isArray(v) || (typeof v === "object" && v !== null)) {
    const json = JSON.stringify(v);
    return json.length > 60 ? `${json.slice(0, 57)}...` : json;
  }
  const s = unquote(v);
  return s.length > 40 ? `${s.slice(0, 37)}...` : s;
};

const TYPE_COLORS: Record<string, string> = {
  string: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20",
  boolean: "bg-sky-400/10 text-sky-300 ring-sky-400/20",
  color: "bg-violet-400/10 text-violet-300 ring-violet-400/20",
  json: "bg-amber-400/10 text-amber-300 ring-amber-400/20",
  number: "bg-indigo-400/10 text-indigo-300 ring-indigo-400/20",
};

const TYPE_LABELS: Record<string, string> = {
  string: "Texto",
  boolean: "Booleano",
  color: "Cor",
  json: "JSON",
  number: "Número",
};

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

function validateValue(type: string, value: string): { ok: boolean; parsed: unknown; error?: string } {
  switch (type) {
    case "boolean":
      if (value !== "true" && value !== "false") return { ok: false, parsed: null, error: "Use true ou false." };
      return { ok: true, parsed: value === "true" };
    case "number": {
      const n = Number(value);
      if (!Number.isFinite(n)) return { ok: false, parsed: null, error: "Informe um número válido." };
      return { ok: true, parsed: n };
    }
    case "color": {
      if (!/^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/.test(value)) {
        return { ok: false, parsed: null, error: "Use formato hexadecimal (ex: #3b82f6)." };
      }
      return { ok: true, parsed: value };
    }
    case "json": {
      try {
        return { ok: true, parsed: JSON.parse(value) };
      } catch {
        return { ok: false, parsed: null, error: "JSON inválido." };
      }
    }
    default:
      return { ok: true, parsed: value };
  }
}

// Opções travadas para chaves de configuração conhecidas.
const SETTING_OPTIONS: Record<string, string[]> = {
  image_pipeline: ["imgproxy", "static", "direct"],
  search_engine: ["postgres", "meilisearch"],
  search_provider: ["postgres", "meilisearch"],
  ui_theme: ["light", "dark", "system"],
  reading_direction: ["ltr", "rtl"],
  reader_fit_mode: ["width", "height", "contain"],
  ui_font_heading: ["Space Grotesk", "Inter"],
  ui_font_body: ["Inter", "Space Grotesk"],
};

// Descricao amigavel para chaves conhecidas.
const SETTING_DESCRIPTIONS: Record<string, string> = {
  app_name: "Nome exibido no título do site e na aba do navegador.",
  site_title: "Título principal da página inicial.",
  site_description: "Descrição curta usada na meta description e rodapé.",
  site_keywords: "Palavras-chave para SEO, separadas por vírgula.",
  social_image_url: "Imagem padrão para compartilhamento em redes sociais (OpenGraph).",
  maintenance_mode: "Quando ativo, bloqueia acesso público ao site (apenas admin acessa).",
  registration_enabled: "Permite ou não o cadastro de novos usuários na tela pública.",
  search_engine: "Motor de busca: postgres (FTS nativo) ou meilisearch.",
  search_provider: "Provedor de busca utilizado pelo frontend.",
  search_min_query_len: "Tamanho mínimo da query de busca (caracteres).",
  search_highlight_enabled: "Exibe trechos destacados nos resultados de busca.",
  meilisearch_index_name: "Nome do índice no Meilisearch.",
  ui_primary_color: "Cor primária usada em botões, links e destaques.",
  ui_secondary_color: "Cor secundária usada em cards e backgrounds sutis.",
  ui_accent_color: "Cor de destaque para badges e elementos de chamada.",
  ui_theme: "Tema visual: claro, escuro ou seguindo o sistema.",
  ui_font_heading: "Fonte usada em títulos e headings.",
  ui_font_body: "Fonte usada no corpo do texto.",
  ui_border_radius: "Raio de borda padrão dos componentes (ex: 0.75rem).",
  cover_aspect_ratio: "Proporção das capas de série (ex: 3/4, 2/3).",
  homepage_sections: "Ordem e visibilidade das seções da página inicial (JSON).",
  session_ttl_min: "Tempo de vida da sessão em minutos.",
  max_upload_size_mb: "Tamanho máximo de upload em MB.",
  image_pipeline: "Pipeline de imagens: imgproxy (transformação) ou static (sem transformação) ou direct (proxy direto do backend).",
  settings_cache_ttl_sec: "TTL do cache de configurações em segundos.",
  reading_direction: "Direção de leitura padrão: esquerda-para-direita ou direita-para-esquerda.",
  reader_fit_mode: "Como as páginas se ajustam na tela: largura, altura ou ajuste.",
  preload_pages: "Número de páginas para pré-carregar antecipadamente.",
  vip_trial_days: "Dias de trial gratuito para novos assinantes VIP.",
  vip_early_access_hours: "Horas de antecedência de acesso para capítulos VIP.",
  vip_max_devices: "Número máximo de dispositivos simultâneos por conta VIP.",
  default_series_access: "Acesso padrão ao criar uma nova série.",
  default_chapter_access: "Acesso padrão ao criar um novo capítulo.",
  max_chapters_per_series: "Limite máximo de capítulos por série.",
  ga_measurement_id: "ID de medição do Google Analytics 4.",
  plausible_domain: "Domínio para o Plausible Analytics.",
  password_min_length: "Tamanho mínimo da senha de usuário.",
  mfa_required_for_staff: "Exige MFA para funcionários com permissões de moderação.",
};

// Valores default (seed) para reset por configuracao.
const SETTING_DEFAULTS: Record<string, unknown> = {
  app_name: "MangaShelf",
  site_title: "MangaShelf",
  site_description: "A melhor plataforma de mangás em português",
  site_keywords: "manga, manhwa, manhua, leitura online, português",
  social_image_url: "",
  maintenance_mode: false,
  registration_enabled: true,
  search_engine: "postgres",
  search_provider: "postgres",
  search_min_query_len: 2,
  search_highlight_enabled: true,
  meilisearch_index_name: "mangashelf",
  ui_primary_color: "#3b82f6",
  ui_secondary_color: "#1e293b",
  ui_accent_color: "#f59e0b",
  ui_theme: "light",
  ui_font_heading: "Space Grotesk",
  ui_font_body: "Inter",
  ui_border_radius: "0.75rem",
  cover_aspect_ratio: "3/4",
  homepage_sections: [
    { key: "hero", enabled: true },
    { key: "latest", enabled: true },
    { key: "popular", enabled: true },
    { key: "recommended", enabled: true },
  ],
  session_ttl_min: "120",
  max_upload_size_mb: "50",
  image_pipeline: "imgproxy",
  settings_cache_ttl_sec: 60,
  reading_direction: "ltr",
  reader_fit_mode: "width",
  preload_pages: 3,
  vip_trial_days: 7,
  vip_early_access_hours: 24,
  vip_max_devices: 2,
  default_series_access: "public",
  default_chapter_access: "public",
  max_chapters_per_series: 1000,
  ga_measurement_id: "",
  plausible_domain: "",
  password_min_length: 8,
  mfa_required_for_staff: false,
};

async function fetchSettings(group: Group) {
  const res = await fetch(`${API_URL}/admin/settings?group=${group}`, { credentials: "include" });
  if (!res.ok) throw new Error("Erro ao carregar configurações");
  return res.json() as Promise<{ settings: Setting[]; total: number }>;
}

async function updateSetting(key: string, value: unknown, type: string, group: Group) {
  const res = await fetch(`${API_URL}/admin/settings/${key}`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value, type, setting_group: group }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || "Erro ao salvar");
  }
  // 204 No Content: sem corpo JSON
  if (res.status === 204) return;
  return res.json();
}

async function createSetting(key: string, value: unknown, type: string, group: Group) {
  const res = await fetch(`${API_URL}/admin/settings`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, value, type, setting_group: group }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || "Erro ao criar configuração");
  }
  if (res.status === 204 || res.status === 201) return;
  return res.json();
}

function SettingsPageInner() {
  const searchParams = useSearchParams();
  const urlGroup = searchParams.get("group") as Group | null;
  const [activeGroup, setActiveGroup] = useState<Group>(urlGroup ?? "site");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [savingKeys, setSavingKeys] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const [newType, setNewType] = useState("string");
  const [importing, setImporting] = useState(false);
  const [importText, setImportText] = useState("");
  const { data, isLoading, error } = useSettings(activeGroup);
  const toast = useToast();

  useEffect(() => {
    if (urlGroup && urlGroup !== activeGroup) {
      setActiveGroup(urlGroup);
    }
  }, [urlGroup, activeGroup]);

  const settings: Setting[] = data?.settings ?? [];
  const total = data?.total ?? 0;

  const handleSave = async (key: string, value: string) => {
    const setting = settings.find((s) => s.key === key);
    if (!setting) return;
    const v = validateValue(setting.type, value);
    if (!v.ok) {
      toast.show(v.error ?? "Erro de validação", false);
      return;
    }
    try {
      setSavingKeys((prev) => new Set([...prev, key]));
      await updateSetting(key, v.parsed, setting.type, setting.setting_group as Group);
      toast.show("Configuração salva.");
      setEditingKey(null);
      setEditingValue("");
    } catch (err) {
      toast.show(errMsg(err, "Erro ao salvar configuração"), false);
    } finally {
      setSavingKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const handleCreate = async () => {
    const v = validateValue(newType, newValue);
    if (!v.ok) {
      toast.show(v.error ?? "Erro de validação", false);
      return;
    }
    if (!newKey.trim()) {
      toast.show("Informe a chave da configuração.", false);
      return;
    }
    try {
      setAdding(true);
      await createSetting(newKey.trim(), v.parsed, newType, activeGroup);
      toast.show("Configuração criada.");
      setAdding(false);
      setNewKey("");
      setNewValue("");
      setNewType("string");
      // Re-fetch para incluir a nova chave
      window.location.reload();
    } catch (err) {
      setAdding(false);
      toast.show(errMsg(err, "Erro ao criar configuração"), false);
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `settings-${activeGroup}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.show("Configurações exportadas.");
  };

  const handleImport = async () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(importText);
    } catch {
      toast.show("JSON inválido.", false);
      return;
    }
    const items = Array.isArray(parsed)
      ? (parsed as Array<{ key: string; value: unknown; type: string; setting_group?: string }>)
      : (parsed as { settings?: Array<{ key: string; value: unknown; type: string; setting_group?: string }> })?.settings;
    if (!Array.isArray(items) || items.length === 0) {
      toast.show("Nenhuma configuração válida no JSON.", false);
      return;
    }
    setImporting(true);
    let ok = 0;
    let fail = 0;
    for (const it of items) {
      if (!it || typeof it.key !== "string") { fail++; continue; }
      try {
        await updateSetting(it.key, it.value, it.type || "string", (it.setting_group as Group) || activeGroup);
        ok++;
      } catch {
        fail++;
      }
    }
    setImporting(false);
    setImporting(false);
    toast.show(`${ok} importada(s)${fail ? `, ${fail} falha(s)` : ""}.`, fail === 0);
    setImportText("");
    if (ok > 0) window.location.reload();
  };

  if (isLoading) return <SkeletonTable rows={6} cols={4} />;

  if (error) {
    return (
      <div className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
        {error}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader
          title="Configurações do Sistema"
          subtitle={`Gerencie configurações globais do MangaShelf sem redeploy. Grupo: ${GROUP_LABELS[activeGroup]}.`}
        />
        <div className="flex gap-2">
          <Btn onClick={() => setAdding(true)} disabled={adding}>
            {adding ? "Criando…" : "Adicionar configuração"}
          </Btn>
          <Btn variant="ghost" onClick={handleExport}>Exportar</Btn>
          <Btn variant="ghost" onClick={() => setImporting(true)}>Importar</Btn>
        </div>
      </div>

      {activeGroup === "ui" && settings.length > 0 && <UiPreview settings={settings} />}

      {adding && (
        <Modal
          title="Nova configuração"
          onClose={() => setAdding(false)}
          footer={
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setAdding(false)}>Cancelar</Btn>
              <Btn onClick={handleCreate} disabled={adding}>
                {adding ? "Criando…" : "Criar"}
              </Btn>
            </div>
          }
        >
          <Field label="Chave" hint="Ex: site_keywords, max_chapters_per_series">
            <input
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              placeholder="minha_configuracao"
              className={inputCls}
            />
          </Field>
          <Field label="Valor">
            {SETTING_OPTIONS[newKey]?.length ? (
              <div className="w-56">
                <Select value={newValue || null} onChange={(v) => setNewValue(v ?? "")} options={SETTING_OPTIONS[newKey].map((o) => ({ value: o, label: o }))} />
              </div>
            ) : newType === "boolean" ? (
              <div className="w-56">
                <Select value={newValue || "true"} onChange={(v) => setNewValue(v ?? "true")} options={[{ value: "true", label: "true" }, { value: "false", label: "false" }]} />
              </div>
            ) : newType === "color" ? (
              <input type="color" value={newValue || "#3b82f6"} onChange={(e) => setNewValue(e.target.value)} className={`${inputCls} !w-auto p-0 h-8`} />
            ) : (
              <input
                type={newType === "number" ? "number" : "text"}
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                className={inputCls}
              />
            )}
          </Field>
          <Field label="Tipo">
            <div className="w-56">
              <Select value={newType} onChange={(v) => setNewType(v ?? "string")} options={[
                { value: "string", label: "Texto" },
                { value: "boolean", label: "Booleano" },
                { value: "number", label: "Número" },
                { value: "color", label: "Cor" },
                { value: "json", label: "JSON" },
              ]} />
            </div>
          </Field>
          <Field label="Grupo">
            <div className="w-56">
              <Select value={activeGroup} onChange={() => {}} options={[{ value: activeGroup, label: GROUP_LABELS[activeGroup] }]} />
            </div>
          </Field>
        </Modal>
      )}

      {importing && (
        <Modal
          title="Importar configurações"
          onClose={() => setImporting(false)}
          footer={
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setImporting(false)}>Cancelar</Btn>
              <Btn onClick={handleImport} disabled={importing}>
                {importing ? "Importando…" : "Importar"}
              </Btn>
            </div>
          }
        >
          <Field label="JSON" hint="Cole o JSON exportado ou o array de configurações.">
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={10}
              spellCheck={false}
              placeholder='[{"key":"app_name","value":"MangaShelf","type":"string","setting_group":"site"}]'
              className={`${inputCls} font-mono text-xs`}
            />
          </Field>
        </Modal>
      )}

      <Panel>
        {settings.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02]">
                <tr>
                  <Th>Chave</Th>
                  <Th>Valor</Th>
                  <Th>Tipo</Th>
                  <Th right>Ações</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {settings.map((s) => (
                  <SettingsRow
                    key={s.key}
                    s={s}
                    isEditing={editingKey === s.key}
                    isSaving={savingKeys.has(s.key)}
                    onEdit={(key: string) => setEditingKey(key)}
                    onSave={handleSave}
                    onCancel={() => setEditingKey(null)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            icon="cog"
            title="Nenhuma configuração neste grupo."
            text={`O grupo ${GROUP_LABELS[activeGroup]} não possui configurações cadastradas.`}
          />
        )}
      </Panel>

      {toast.node}
    </div>
  );
}

function SettingsRow({ s, isEditing, isSaving, onEdit, onSave, onCancel }: { s: Setting; isEditing: boolean; isSaving: boolean; onEdit: (key: string) => void; onSave: (key: string, value: string) => void; onCancel: () => void }) {
  const formatInitial = (v: unknown): string => {
    if (typeof v === "string") return v;
    try {
      return JSON.stringify(v, null, 2);
    } catch {
      return String(v ?? "");
    }
  };
  const initialValue = formatInitial(s.value);
  const [localValue, setLocalValue] = useState<string>(initialValue);
  const [localError, setLocalError] = useState("");

  const handleSave = () => {
    const v = validateValue(s.type, localValue);
    if (!v.ok) {
      setLocalError(v.error ?? "Valor inválido");
      return;
    }
    setLocalError("");
    onSave(s.key, localValue);
  };

  return (
    <tr key={s.key} className="transition-colors hover:bg-white/[0.03]">
      <td className="px-5 py-3.5 font-medium text-slate-100 font-mono text-xs truncate max-w-[200px]" title={s.key}>
        {s.key}
        {SETTING_DESCRIPTIONS[s.key] && (
          <span className="mt-1 block text-xs text-slate-500">{SETTING_DESCRIPTIONS[s.key]}</span>
        )}
      </td>
      <td className="px-5 py-3.5">
        {isEditing ? (
          <div className="flex flex-col gap-2 items-start">
            {localError && <span className="text-[10px] text-red-300">{localError}</span>}
            <div className="flex gap-2 items-center w-full">
              {SETTING_OPTIONS[s.key]?.length ? (
                <div className="w-48">
                  <Select
                    value={localValue || null}
                    onChange={(v) => setLocalValue(v ?? "")}
                    options={SETTING_OPTIONS[s.key].map((o) => ({ value: o, label: o }))}
                  />
                </div>
              ) : s.type === "boolean" ? (
                <div className="flex items-center gap-2">
                  <Toggle checked={localValue === "true"} onChange={(v) => setLocalValue(v ? "true" : "false")} />
                  <span className="text-xs text-slate-400 font-mono">{localValue === "true" ? "Ativado" : "Desativado"}</span>
                </div>
              ) : s.type === "color" ? (
                <div className="flex items-center gap-2">
                  <div className="relative h-9 w-9 rounded-lg border border-white/15 overflow-hidden">
                    <div className="absolute inset-0" style={{ backgroundColor: localValue || "#3b82f6" }} />
                    <input
                      type="color"
                      value={localValue || "#3b82f6"}
                      onChange={(e) => setLocalValue(e.target.value)}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </div>
                  <input
                    type="text"
                    value={localValue || ""}
                    onChange={(e) => setLocalValue(e.target.value)}
                    placeholder="#3b82f6"
                    className={`${inputCls} !w-28 font-mono text-xs`}
                  />
                </div>
              ) : s.key === "homepage_sections" ? (
                <HomepageSectionsEditor value={localValue} onChange={setLocalValue} />
              ) : s.type === "json" ? (
                <textarea
                  value={localValue}
                  onChange={(e) => setLocalValue(e.target.value)}
                  rows={Math.min(Math.max(localValue.split("\n").length, 4), 12)}
                  spellCheck={false}
                  className={`${inputCls} !w-auto font-mono text-xs min-w-[320px]`}
                />
              ) : (
                <input
                  type={s.type === "number" ? "number" : "text"}
                  value={localValue}
                  onChange={(e) => setLocalValue(e.target.value)}
                  placeholder={displayValue(s.value)}
                  className={`${inputCls} !w-auto`}
                />
              )}
              <Btn onClick={handleSave} disabled={isSaving}>
                {isSaving ? "Salvando…" : "Salvar"}
              </Btn>
              <Btn variant="ghost" onClick={onCancel}>Cancelar</Btn>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            {s.type === "color" && (
              <div className="w-8 h-8 rounded-full border border-white/10 flex items-center justify-center">
                <div className="w-6 h-6 rounded-full" style={{ backgroundColor: unquote(s.value as string) }} />
              </div>
            )}
            <span className={`font-mono text-sm ${s.type === "color" ? "hidden" : "block"} break-all`} title={displayValue(s.value)}>
              {displayValue(s.value)}
            </span>
            {s.type === "boolean" && (
              <Badge tone={displayValue(s.value) === "true" ? "green" : "gray"}>
                {displayValue(s.value) === "true" ? "Ativado" : "Desativado"}
              </Badge>
            )}
            <Btn variant="ghost" onClick={() => onEdit(s.key)} title="Editar">
              <Icon name="edit" />
            </Btn>
            {s.key in SETTING_DEFAULTS && (
              <Btn
                variant="ghost"
                title="Restaurar padrão"
                disabled={isSaving}
                onClick={() => {
                  const def = SETTING_DEFAULTS[s.key];
                  const formatted = typeof def === "string" ? def : JSON.stringify(def);
                  onSave(s.key, formatted);
                }}
              >
                <Icon name="revert" />
              </Btn>
            )}
          </div>
        )}
      </td>
      <td className="px-5 py-3.5">
        <Badge tone={s.type as Tone}>{TYPE_LABELS[s.type]}</Badge>
      </td>
      <td className="px-5 py-3.5 text-right text-xs text-slate-500 font-mono">
        {fmtDate(s.updated_at)}
      </td>
    </tr>
  );
}

type Setting = {
  key: string;
  value: string;
  type: string;
  setting_group: string;
  options?: string[];
  updated_at: string;
};

function useSettings(group: Group) {
  const [data, setData] = useState<{ settings: Setting[]; total: number } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchSettings(group)
      .then((d) => {
        const settings = (d.settings ?? []).map((s) => ({
          ...s,
          options: SETTING_OPTIONS[s.key] ?? s.options,
        }));
        setData({ ...d, settings });
      })
      .catch((e) => setError(errMsg(e, "Erro ao carregar configurações")))
      .finally(() => setIsLoading(false));
  }, [group]);

  return { data, isLoading, error };
}

function UiPreview({ settings }: { settings: Setting[] }) {
  const get = (key: string, def: string) => {
    const s = settings.find((x) => x.key === key);
    if (!s) return def;
    const v = typeof s.value === "string" ? s.value : JSON.stringify(s.value);
    return v.replace(/^"|"$/g, "") || def;
  };
  const primary = get("ui_primary_color", "#3b82f6");
  const accent = get("ui_accent_color", "#f59e0b");
  const radius = get("ui_border_radius", "0.75rem");
  const heading = get("ui_font_heading", "Space Grotesk");
  const body = get("ui_font_body", "Inter");
  const headingVar = heading.toLowerCase() === "inter" ? "var(--font-body)" : "var(--font-heading)";
  const bodyVar = body.toLowerCase() === "space grotesk" ? "var(--font-heading)" : "var(--font-body)";

  return (
    <Panel className="p-5">
      <p className="mb-3 text-xs font-medium text-slate-400">Preview (valores salvos)</p>
      <div className="flex flex-wrap items-center gap-4" style={{ borderRadius: radius }}>
        <button
          type="button"
          className="px-4 py-2 text-sm font-medium text-white"
          style={{ backgroundColor: primary, borderRadius: radius, fontFamily: bodyVar }}
        >
          Botão primário
        </button>
        <span
          className="px-2.5 py-0.5 text-xs font-semibold text-white"
          style={{ backgroundColor: accent, borderRadius: radius, fontFamily: bodyVar }}
        >
          Badge destaque
        </span>
        <span className="text-lg font-bold text-white" style={{ fontFamily: headingVar }}>
          Título (heading)
        </span>
        <span className="text-sm text-slate-300" style={{ fontFamily: bodyVar }}>
          Corpo de texto (body)
        </span>
      </div>
    </Panel>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div>Carregando...</div>}>
      <SettingsPageInner />
    </Suspense>
  );
}
