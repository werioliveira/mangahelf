import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  lookupChapterPages,
  lookupChapter,
  fetchSeriesBySlug,
  listChaptersBySeries,
} from "@/lib/api.server";
import Reader from "./reader";

type Props = { params: Promise<{ slug: string; n: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, n } = await params;
  const data = await fetchSeriesBySlug(slug);
  return {
    title: data ? `Capítulo ${n} · ${data.title}` : "Capítulo",
    robots: { index: false },
  };
}

export default async function ChapterPage({ params }: Props) {
  const { slug, n } = await params;
  const num = Number(n);

  if (!Number.isFinite(num) || num <= 0) notFound();

  const series = await fetchSeriesBySlug(slug);
  if (!series) notFound();

  const data = await lookupChapterPages(slug, num, "full").catch(() => null);
  if (!data) {
    // Try to get chapter info to distinguish VIP vs early access
    const ch = await lookupChapter(slug, num).catch(() => null);
    if (ch?.access === "early" && ch?.public_at && new Date(ch.public_at) > new Date()) {
      return (
        <div className="mx-auto max-w-3xl px-4 py-12 text-center">
          <h1 className="mb-3 text-2xl font-bold text-foreground">Acesso Antecipado</h1>
          <p className="mb-6 text-muted-foreground">
            Este capítulo estará disponível para todos em breve. Assinantes VIP podem ler agora.
          </p>
          <Link href="/vip" className="inline-block rounded-lg bg-primary px-6 py-2 font-medium text-white">
            Ver planos VIP
          </Link>
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <h1 className="mb-3 text-2xl font-bold text-foreground">Conteúdo VIP</h1>
        <p className="mb-6 text-muted-foreground">
          Este capítulo é exclusivo para assinantes VIP. Adquira um plano para continuar lendo.
        </p>
        <Link href="/vip" className="inline-block rounded-lg bg-primary px-6 py-2 font-medium text-white">
          Ver planos VIP
        </Link>
      </div>
    );
  }

  const { chapter, pages } = data;

  const chapters = ((await listChaptersBySeries(series.id).catch(() => [])) ?? []).map((c) => ({
    number: c.number,
    title: c.title ?? "",
  }));

  return (
    <Reader
      slug={slug}
      seriesId={series.id}
      chapterId={chapter.id}
      seriesTitle={series.title}
      chapters={chapters}
      chapter={{ number: chapter.number, title: chapter.title ?? "" }}
      pages={pages.map((p) => ({
        number: p.number,
        url: p.url,
        width: p.width,
        height: p.height,
      }))}
    />
  );
}