import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { BookOpen, ChevronRight, Clock, Crown, Lock } from "lucide-react";
import { SectionHeader, Divider } from "@/components/SectionHeader";
import { SeriesCover } from "@/components/SeriesCover";
import { Countdown } from "@/components/Countdown";
import { btnPrimary, btnOutline } from "@/lib/ui";
import { coverUrl, fetchSeriesBySlug, listChaptersBySeries } from "@/lib/api.server";

type Props = { params: Promise<{ slug: string }> };

const STATUS_LABEL: Record<string, string> = {
  ongoing: "Em curso",
  hiatus: "Hiato",
  completed: "Completo",
  cancelled: "Cancelado",
};

const TYPE_LABEL: Record<string, string> = { manga: "Manga", manhwa: "Manhwa", manhua: "Manhua" };

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const s = await fetchSeriesBySlug(slug);
  if (!s) return { title: "Título não encontrado" };
  return {
    title: s.title,
    description: s.synopsis,
    openGraph: {
      title: s.title,
      description: s.synopsis,
      images: s.cover_storage_key ? [{ url: coverUrl(s.cover_storage_key)! }] : [],
    },
  };
}

export default async function SeriesPage({ params }: Props) {
  const { slug } = await params;
  const s = await fetchSeriesBySlug(slug);
  if (!s) notFound();

  const chapters = [...((await listChaptersBySeries(s.id)) ?? [])].sort((a, b) => b.number - a.number);
  const latest = chapters[0];
  const first = chapters[chapters.length - 1]; // menor número, não assume que existe o Cap. 1
  const cover = s.cover_storage_key ? coverUrl(s.cover_storage_key) ?? null : null;
  const isVip = s.access === "vip_only";
  const status = (s as { status?: string }).status; // só aparece se a API enviar
  const typeLabel = TYPE_LABEL[String(s.type).toLowerCase()] ?? s.type;

  return (
    <>
      {/* ───────── HERO ───────── */}
      <section className="relative w-full overflow-hidden">
        <div className="absolute inset-0" aria-hidden="true">
          {cover && (
            <Image
              src={cover}
              alt=""
              fill
              priority
              sizes="100vw"
              className="scale-125 object-cover opacity-25 blur-3xl"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/30" />
        </div>

        <div className="relative mx-auto max-w-[1400px] px-6 pb-10 pt-10 md:pb-14 md:pt-14">
          <div className="flex flex-col items-center gap-8 md:flex-row md:items-end md:gap-12">
            {/* Capa */}
            <div className="relative shrink-0">
              <div className="relative aspect-[2/3] w-44 overflow-hidden rounded-xl bg-card shadow-2xl shadow-black/50 ring-1 ring-white/10 sm:w-52 md:w-60">
                <SeriesCover
                  src={cover}
                  title={s.title}
                  priority
                  sizes="(max-width: 640px) 176px, (max-width: 768px) 208px, 240px"
                />
              </div>
            </div>

            {/* Informações */}
            <div className="min-w-0 flex-1 text-center md:pb-1 md:text-left">
              <div className="mb-4 flex flex-wrap items-center justify-center gap-2 md:justify-start">
                <span className="rounded-md bg-primary/90 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-white">
                  {typeLabel}
                </span>
                {status && (
                  <span className="rounded-md border border-border bg-card/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                    {STATUS_LABEL[status] ?? status}
                  </span>
                )}
                {isVip && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-white">
                    <Crown className="h-3 w-3" /> VIP
                  </span>
                )}
              </div>

              <h1 className="mb-4 font-heading text-3xl font-black leading-[1.05] text-foreground text-balance md:text-5xl">
                {s.title}
              </h1>

              <ul className="mb-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-muted-foreground md:justify-start">
                <li className="flex items-center gap-1.5">
                  <BookOpen className="h-4 w-4" />
                  {chapters.length} {chapters.length === 1 ? "capítulo" : "capítulos"}
                </li>
                {latest && (
                  <li className="flex items-center gap-1.5">
                    <Clock className="h-4 w-4" />
                    Atualizado em {fmtDate(latest.created_at)}
                  </li>
                )}
              </ul>

              {s.synopsis && (
                <p className="mx-auto mb-7 max-w-2xl text-sm leading-relaxed text-muted-foreground md:mx-0 md:text-base">
                  {s.synopsis}
                </p>
              )}

              <div className="flex flex-wrap justify-center gap-3 md:justify-start">
                {first && latest ? (
                  <>
                    <Link href={`/manga/${s.slug}/capitulos/${first.number}`} className={btnPrimary}>
                      Começar a ler
                    </Link>
                    {latest.number !== first.number && (
                      <Link href={`/manga/${s.slug}/capitulos/${latest.number}`} className={btnOutline}>
                        Último: Cap. {latest.number}
                      </Link>
                    )}
                  </>
                ) : (
                  <span className="text-sm text-muted-foreground">Sem capítulos publicados</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <Divider />

      {/* ───────── CORPO: capítulos + detalhes ───────── */}
      <section className="relative py-8 md:py-12">
        <div className="mx-auto max-w-[1400px] px-6">
          <div className="flex flex-col gap-8 lg:flex-row">
            {/* Lista de capítulos */}
            <div className="min-w-0 flex-1">
              <SectionHeader
                icon={BookOpen}
                tone="accent"
                title="CAPÍTULOS"
                subtitle={`${chapters.length} ${chapters.length === 1 ? "disponível" : "disponíveis"}`}
              />

              {chapters.length > 0 ? (
                <ul className="max-h-[640px] overflow-y-auto overscroll-contain rounded-xl border border-border bg-card">
                  {chapters.map((c, i) => {
                    const early = c.access === "early" && c.public_at;
                    return (
                      <li key={c.id} className="border-b border-border/40 last:border-b-0">
                        <Link
                          href={`/manga/${s.slug}/capitulos/${c.number}`}
                          className="group flex items-center gap-3 px-4 py-3.5 outline-none transition-colors hover:bg-secondary/50 focus-visible:bg-secondary/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/60"
                        >
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${i === 0 ? "bg-accent" : "bg-muted-foreground/30"}`}
                          />
                          <span
                            className={`min-w-0 flex-1 truncate text-sm font-medium ${
                              i === 0 ? "text-foreground" : "text-muted-foreground"
                            } transition-colors group-hover:text-foreground`}
                          >
                            Capítulo {c.number}
                          </span>

                          {early && (
                            <span className="flex items-center gap-1.5">
                              <Lock className="h-3 w-3 text-amber-400" aria-hidden="true" />
                              <Countdown to={c.public_at!} />
                            </span>
                          )}
                          {i === 0 && (
                            <span className="rounded border border-accent/30 bg-accent/15 px-1.5 py-0.5 text-[9px] font-black text-accent">
                              NOVO
                            </span>
                          )}
                          <time
                            dateTime={c.created_at}
                            className="whitespace-nowrap text-xs tabular-nums text-muted-foreground/60"
                          >
                            {fmtDate(c.created_at)}
                          </time>
                          <ChevronRight className="h-4 w-4 text-muted-foreground/40 transition-colors group-hover:text-primary" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="rounded-xl border border-dashed border-border px-6 py-14 text-center text-sm text-muted-foreground">
                  Nenhum capítulo publicado ainda.
                </div>
              )}
            </div>

            {/* Detalhes */}
            <aside className="w-full shrink-0 lg:w-80">
              <div className="rounded-xl border border-border bg-card p-5">
                <h2 className="mb-4 text-xs font-bold uppercase tracking-widest text-muted-foreground">Detalhes</h2>
                <dl className="space-y-3.5 text-sm">
                  <Row label="Tipo" value={typeLabel} />
                  {status && <Row label="Status" value={STATUS_LABEL[status] ?? status} />}
                  <Row label="Acesso" value={isVip ? "VIP" : "Público"} />
                  <Row label="Capítulos" value={String(chapters.length)} />
                  {latest && <Row label="Último lançamento" value={fmtDate(latest.created_at)} />}
                </dl>
              </div>
            </aside>
          </div>
        </div>
      </section>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border/40 pb-3.5 last:border-b-0 last:pb-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium text-foreground">{value}</dd>
    </div>
  );
}