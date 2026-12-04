"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { MessageCircle, Send, Bold, Italic, EyeOff, Image as ImageIcon, Star, Reply, Pencil, Trash2, Pin } from "lucide-react";
import { fetchChapterComments, postChapterComment, editChapterComment, deleteChapterComment, toggleCommentLike, type ChapterComment } from "@/lib/api";
import { ReportButton } from "./ReportButton";

export default function ChapterComments({ chapterId }: { chapterId: string }) {
  const [items, setItems] = useState<ChapterComment[]>([]);
  const [cursor, setCursor] = useState("");
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<"recent" | "top">("recent");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");

  const wrap = (tag: string) => {
    const el = document.getElementById("comment-input") as HTMLInputElement;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const text = body.slice(start, end) || "texto";
    setBody(body.slice(0, start) + `[${tag}]${text}[/${tag}]` + body.slice(end));
  };

  const renderBody = (text: string) => {
    const parts: ReactNode[] = [];
    const regex = /\[(b|i|spoiler|img)\]([\s\S]*?)\[\/\1\]/g;
    let last = 0;
    let m;
    while ((m = regex.exec(text)) !== null) {
      if (m.index > last) parts.push(text.slice(last, m.index));
      const tag = m[1];
      const content = m[2];
      if (tag === "b") parts.push(<strong key={m.index}>{content}</strong>);
      else if (tag === "i") parts.push(<em key={m.index}>{content}</em>);
      else if (tag === "spoiler") parts.push(<span key={m.index} className="spoiler">{content}</span>);
      else if (tag === "img") parts.push(<img key={m.index} src={content} alt="" className="max-w-full rounded-lg mt-2" />);
      last = regex.lastIndex;
    }
    if (last < text.length) parts.push(text.slice(last));
    return <div className="text-sm leading-relaxed text-foreground/90">{parts}</div>;
  };

  const load = async (c = "", s = sort) => {
    setLoading(true);
    try {
      const res = await fetchChapterComments(chapterId, c, 20, s);
      setItems((prev) => (c ? [...prev, ...res.items] : res.items));
      setCursor(res.next_cursor);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setItems([]);
    setCursor("");
    load("", sort);
  }, [chapterId, sort]);

  const submit = async () => {
    if (!body.trim()) return;
    try {
      const c = await postChapterComment(chapterId, body.trim());
      setItems((prev) => [c, ...prev]);
      setBody("");
    } catch {}
  };

  const remove = async (id: string) => {
    try {
      await deleteChapterComment(id);
      setItems((prev) => prev.filter((c) => c.id !== id));
    } catch {}
  };

  const like = async (id: string) => {
    try {
      const count = await toggleCommentLike(id);
      setItems((prev) => prev.map((c) => (c.id === id ? { ...c, like_count: count } : c)));
    } catch {}
  };

  const submitReply = async (parentId: string) => {
    if (!replyBody.trim()) return;
    try {
      const c = await postChapterComment(chapterId, replyBody.trim(), parentId);
      setItems((prev) => [c, ...prev]);
      setReplyBody("");
      setReplyTo(null);
    } catch {}
  };

  const submitEdit = async (id: string) => {
    if (!editBody.trim()) return;
    try {
      await editChapterComment(id, editBody.trim());
      setItems((prev) => prev.map((c) => (c.id === id ? { ...c, body: editBody.trim(), edited_at: new Date().toISOString() } : c)));
      setEditId(null);
      setEditBody("");
    } catch {}
  };

  return (
    <section className="mt-12 border-t border-border pt-8">
      <style>{`.spoiler{background:#0a0a0a;color:transparent;border-radius:6px;padding:0 4px;cursor:pointer;transition:background .15s}.spoiler:hover{background:#262626;color:inherit}`}</style>

      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <MessageCircle className="w-5 h-5 text-primary" />
          <h2 className="font-heading text-xl font-bold">Comentários</h2>
          <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-muted-foreground">{items.length}</span>
        </div>
        <div className="flex gap-1 bg-secondary/50 rounded-lg p-1 text-xs">
          <button onClick={() => setSort("recent")} className={`px-3 py-1 rounded-md transition ${sort === "recent" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>Recentes</button>
          <button onClick={() => setSort("top")} className={`px-3 py-1 rounded-md transition ${sort === "top" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>Populares</button>
        </div>
      </div>

      <div className="bg-card border border-border rounded-2xl p-4 mb-6 shadow-sm">
        <textarea
          id="comment-input"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Escreva um comentário..."
          rows={3}
          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-ring"
        />
        <div className="flex items-center justify-between mt-3">
          <div className="flex gap-1">
            <button onClick={() => wrap("b")} title="Negrito" className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground"><Bold className="w-4 h-4" /></button>
            <button onClick={() => wrap("i")} title="Itálico" className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground"><Italic className="w-4 h-4" /></button>
            <button onClick={() => wrap("spoiler")} title="Spoiler" className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground"><EyeOff className="w-4 h-4" /></button>
            <button onClick={() => wrap("img")} title="Imagem" className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground"><ImageIcon className="w-4 h-4" /></button>
          </div>
          <button onClick={submit} className="inline-flex items-center gap-1 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
            <Send className="w-4 h-4" /> Enviar
          </button>
        </div>
      </div>

      {loading && items.length === 0 ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-24 rounded-xl bg-secondary/40 animate-pulse" />)}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-card border border-border rounded-2xl p-10 text-center">
          <p className="text-sm text-muted-foreground">Nenhum comentário ainda. Seja o primeiro!</p>
        </div>
      ) : (
        <ul className="space-y-4">
          {items.map((c) => (
            <li key={c.id} className="bg-card border border-border rounded-2xl p-4 hover:border-primary/30 transition-colors">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0">
                  <span className="text-sm font-bold text-primary">{(c.username || "U")[0].toUpperCase()}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-semibold truncate">{c.pinned ? <Pin className="w-3.5 h-3.5 inline text-primary mr-1" /> : null}{c.username || "Usuário"}</span>
                    {c.edited_at ? <span className="text-[10px] text-muted-foreground">(editado)</span> : null}
                  </div>
                  {renderBody(c.body)}
                  <div className="flex items-center gap-3 mt-3 text-xs">
                    <button onClick={() => like(c.id)} className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary"><Star className="w-3.5 h-3.5" /> {c.like_count}</button>
                    <button onClick={() => { setReplyTo(c.id); setReplyBody(""); }} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"><Reply className="w-3.5 h-3.5" /> Responder</button>
                    <button onClick={() => { setEditId(c.id); setEditBody(c.body); }} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground ml-auto"><Pencil className="w-3.5 h-3.5" /></button>
                    <ReportButton targetType="comment" targetId={c.id} compact label="Denunciar comentário" className="!h-7 !w-7" />
                    <button onClick={() => remove(c.id)} className="inline-flex items-center gap-1 text-muted-foreground hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                  {replyTo === c.id && (
                    <div className="mt-3 flex gap-2">
                      <input value={replyBody} onChange={(e) => setReplyBody(e.target.value)} placeholder="Sua resposta..." className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm" />
                      <button onClick={() => submitReply(c.id)} className="rounded-lg bg-primary px-3 py-1.5 text-sm text-primary-foreground">Enviar</button>
                    </div>
                  )}
                  {editId === c.id && (
                    <div className="mt-3 flex gap-2">
                      <input value={editBody} onChange={(e) => setEditBody(e.target.value)} className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm" />
                      <button onClick={() => submitEdit(c.id)} className="rounded-lg bg-primary px-3 py-1.5 text-sm text-primary-foreground">Salvar</button>
                    </div>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {cursor && (
        <div className="mt-6 text-center">
          <button onClick={() => load(cursor)} disabled={loading} className="px-5 py-2 rounded-xl border border-border text-sm hover:bg-secondary disabled:opacity-50">
            {loading ? "Carregando..." : "Carregar mais"}
          </button>
        </div>
      )}
    </section>
  );
}