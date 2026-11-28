import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SectionHeader, Divider } from "@/components/SectionHeader";
import {
  lookupChapterPages,
  lookupChapter,
  fetchSeriesBySlug,
  type Chapter,
  type Page,
} from "@/lib/api.server";

type Props = { params: Promise<{ slug: string; n: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, n } = await params;
  const data = await fetchSeriesBySlug(slug);
  return {
    title: data ? `Capítulo ${n} · ${data.title}` : "Capítulo",
    robots: { index: false },
  };
}

const navBtn =
  "p-2 rounded-lg bg-secondary hover:bg-secondary/70 text-muted-foreground hover:text-foreground transition-all disabled:opacity-30 disabled:pointer-events-none";

export default async function ChapterPage({ params }: Props) {
  const { slug, n } = await params;
  const num = Number(n);

  if (!Number.isInteger(num) || num < 1) notFound();

  const data = await lookupChapterPages(slug, num, "full").catch(() => null);
  if (!data) {
    // Try to get chapter info to distinguish VIP vs early access
    const ch = await lookupChapter(slug, num).catch(() => null);
    if (ch?.access === "early" && ch?.public_at && new Date(ch.public_at) > new Date()) {
      return (
        <div className="max-w-3xl mx-auto px-4 py-12 text-center">
          <h1 className="text-2xl font-bold text-foreground mb-3">Acesso Antecipado</h1>
          <p className="text-muted-foreground mb-6">
            Este capítulo estará disponível para todos em breve. Assinantes VIP podem ler agora.
          </p>
          <Link href="/vip" className="inline-block px-6 py-2 bg-primary text-white rounded-lg font-medium">
            Ver planos VIP
          </Link>
        </div>
      );
    }
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center">
        <h1 className="text-2xl font-bold text-foreground mb-3">Conteúdo VIP</h1>
        <p className="text-muted-foreground mb-6">
          Este capítulo é exclusivo para assinantes VIP. Adquira um plano para continuar lendo.
        </p>
        <Link href="/vip" className="inline-block px-6 py-2 bg-primary text-white rounded-lg font-medium">
          Ver planos VIP
        </Link>
      </div>
    );
  }

  const { chapter, pages } = data!;

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <div className="sticky top-16 z-40 flex items-center justify-between gap-3 bg-background/90 backdrop-blur-xl border border-border rounded-xl px-3 py-2 mb-6">
        <Link href={`/manga/${slug}`} className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-all">
          <ChevronLeft className="w-4 h-4" />
          <span className="line-clamp-1">{chapter.title}</span>
        </Link>
        <span className="text-sm font-semibold text-foreground whitespace-nowrap">Capítulo {chapter.number}</span>
        <div className="flex gap-1.5">
          {num > 1 ? (
            <Link aria-label="Capítulo anterior" href={`../${num - 1}`} className={navBtn}>
              <ChevronLeft className="w-4 h-4" />
            </Link>
          ) : (
            <span aria-disabled className={`${navBtn} opacity-30 pointer-events-none`}>
              <ChevronLeft className="w-4 h-4" />
            </span>
          )}
          <Link aria-label="Voltar à série" href={`..`} className={navBtn}>
            Série
          </Link>
        </div>
      </div>

      <div className="space-y-4">
        {pages.map((p: Page) => (
          <div
            key={p.number}
            className="relative w-full rounded-xl overflow-hidden ring-1 ring-white/5 bg-card"
            style={{ aspectRatio: p.width && p.height ? p.width / p.height : 2 / 3 }}
          >
            <Image
              src={p.url}
              alt={`Página ${p.number}`}
              fill
              sizes="(max-width: 768px) 100vw, 768px"
              className="object-cover"
              loading={p.number === 1 ? "eager" : "lazy"}
            />
            <span className="absolute bottom-2 right-2 px-2 py-0.5 text-[10px] font-bold text-white bg-black/60 backdrop-blur-sm rounded-md">
              Página {p.number}
            </span>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between mt-8">
        {num > 1 ? (
          <Link href={`../${num - 1}`} className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
            <ChevronLeft className="w-4 h-4" />
            Capítulo {num - 1}
          </Link>
        ) : (
          <span />
        )}
        <span className="text-xs text-muted-foreground">Você está no capítulo {chapter.number}</span>
      </div>
    </div>
  );
}
