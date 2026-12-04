"use client";

import { BookOpen, BarChart3, CheckCheck, Clock, Star } from "lucide-react";
import Image from "next/image";
import { useReadingStats } from "@/lib/api";
import { SectionHeader } from "@/components/SectionHeader";
import { StarRating } from "@/components/StarRating";

function StatCard({
  icon: Icon,
  value,
  label,
  subtitle,
}: {
  icon: any;
  value: React.ReactNode;
  label: string;
  subtitle: string;
}) {
  return (
    <div className="bg-card border border-border rounded-xl p-5">
      <div className="flex items-center justify-center w-10 h-10 rounded-xl border bg-primary/10 border-primary/20 text-primary mb-4">
        <Icon className="w-5 h-5" />
      </div>
      <p className="font-heading text-2xl font-bold text-foreground">{value}</p>
      <p className="text-sm font-semibold text-foreground mt-1">{label}</p>
      <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
    </div>
  );
}

export default function ReadingStats() {
  const { data: stats, isLoading } = useReadingStats();

  const chaptersRead = stats?.chaptersRead ?? 0;
  const seriesCompleted = stats?.seriesCompleted ?? 0;
  const seriesStarted = stats?.seriesStarted ?? 0;
  const minutesRead = stats?.minutesRead ?? 0;
  const favorite = stats?.favoriteSeries;

  const progress = seriesStarted > 0 ? Math.round((seriesCompleted / seriesStarted) * 100) : 0;

  return (
    <section className="relative py-8 md:py-12">
      <div className="max-w-[1400px] mx-auto px-6">
        <SectionHeader
          icon={BarChart3}
          tone="primary"
          title="Minhas estatísticas de leitura"
          subtitle="Resumo do seu progresso no MangaShelf, recalculado a cada consulta."
        />

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-card border border-border rounded-xl p-5 animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              <StatCard icon={BookOpen} value={chaptersRead} label="Capitulos lidos" subtitle="Capitulos terminados" />
              <StatCard
                icon={CheckCheck}
                value={seriesCompleted}
                label="Series concluidas"
                subtitle={`de ${seriesStarted} iniciadas`}
              />
              <StatCard icon={Clock} value={minutesRead} label="Tempo lido" subtitle="estimado (minutos)" />
              <StatCard
                icon={Star}
                value={favorite ? favorite.title : "—"}
                label="Serie favorita por rating"
                subtitle={favorite ? `nota ${favorite.rating} de 5` : "sem avaliacao"}
              />
            </div>

            <div className="bg-card border border-border rounded-xl p-6">
              <div className="flex items-center justify-between mb-2">
                <p className="text-sm font-semibold text-foreground">Progresso geral</p>
                <p className="text-sm text-muted-foreground">{seriesCompleted} de {seriesStarted} series concluidas</p>
              </div>
              <div className="w-full bg-secondary/30 rounded-full h-2.5 overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-700"
                  style={{ width: `${Math.min(progress, 100)}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Concluiu {progress}% das series que iniciou.
              </p>
            </div>

            {favorite ? (
              <div className="mt-8 bg-card border border-border rounded-xl p-6 flex items-center gap-4">
                <div className="relative w-20 h-28 rounded-xl overflow-hidden bg-secondary flex-shrink-0">
                  {favorite.coverUrl ? (
                    <Image src={favorite.coverUrl} alt={favorite.title} fill className="object-cover" sizes="(max-width: 640px) 100vw, 200px" />
                  ) : null}
                </div>
                <div>
                  <p className="font-heading text-lg font-bold text-foreground">{favorite.title}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <StarRating value={favorite.rating} max={5} size="sm" readonly ariaLabel="Sua avaliacao" showValue />
                    <span className="text-xs text-muted-foreground">· media {favorite.ratingAvg.toFixed(1)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">Sua serie melhor avaliada.</p>
                </div>
              </div>
            ) : (
              <div className="mt-8 bg-card border border-border rounded-xl p-6 flex items-center justify-between gap-4">
                <div>
                  <h3 className="font-heading text-lg font-bold text-foreground">Serie favorita por rating</h3>
                  <p className="text-sm text-muted-foreground mt-1">
                    Avalie series (1 a 5 estrelas) para ver sua favorita aqui.
                  </p>
                </div>
                <StarRating value={0} max={5} size="md" readonly ariaLabel="Avaliacao" />
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
