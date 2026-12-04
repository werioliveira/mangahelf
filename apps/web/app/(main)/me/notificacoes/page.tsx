import type { Metadata } from "next";
import { Bell, BookOpen, ExternalLink, AlertCircle, CheckCheck } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { coverUrl, fetchNotifications } from "@/lib/api.server";
import type { NotificationItem } from "@/lib/api-types";
import { markNotificationRead, markAllNotificationsRead } from "@/lib/server-actions";

export const metadata: Metadata = {
  title: "Notificações",
  description: "Novos capítulos das séries que você segue",
};

export default async function NotificacoesPage() {
  let notifs: NotificationItem[] = [];
  let error: string | null = null;
  
  try {
    notifs = await fetchNotifications();
  } catch (err) {
    error = "Falha ao carregar notificações";
    console.error("Notifications page error:", err);
  }

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-12">
      <header className="mb-8">
        <h1 className="font-heading text-3xl md:text-4xl font-black text-foreground flex items-center gap-3">
          <Bell className="w-7 h-7 text-primary" />
          Notificações
        </h1>
        <p className="text-muted-foreground mt-2">
          Novos capítulos das séries que você segue
        </p>
      </header>

      {notifs.length > 0 && (
        <form action={markAllNotificationsRead} className="mb-6">
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary/10 text-primary rounded-xl font-medium hover:bg-primary/20 transition-colors"
          >
            <CheckCheck className="w-4 h-4" />
            Marcar todas como lidas
          </button>
        </form>
      )}

      {error ? (
        <div className="bg-card border border-border rounded-2xl p-12 text-center">
          <AlertCircle className="w-16 h-16 text-destructive mx-auto mb-4" />
          <h2 className="font-heading text-xl font-bold text-foreground mb-2">Erro ao carregar</h2>
          <p className="text-muted-foreground mb-6 max-w-md mx-auto">
            {error}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-xl font-medium hover:bg-primary/90 transition-colors"
          >
            Tentar novamente
          </button>
        </div>
      ) : notifs.length === 0 ? (
        <div className="bg-card border border-border rounded-2xl p-12 text-center">
          <Bell className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
          <h2 className="font-heading text-xl font-bold text-foreground mb-2">Nenhuma notificação</h2>
          <p className="text-muted-foreground mb-6 max-w-md mx-auto">
            Você não tem novos capítulos das séries seguidas. Comece a seguir séries para receber atualizações aqui.
          </p>
          <Link
            href="/library"
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-xl font-medium hover:bg-primary/90 transition-colors"
          >
            <BookOpen className="w-4 h-4" />
            Explorar séries
          </Link>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-2xl overflow-hidden divide-y divide-border/60">
          {notifs.map((n: NotificationItem) => (
            <Link
              key={n.id}
              href={`/manga/${n.seriesSlug}/capitulos/${n.chapterNumber}`}
              className={`w-full flex items-start gap-4 px-5 py-4 hover:bg-secondary/50 transition-colors ${!n.read ? "bg-primary/5" : ""}`}
            >
              {n.cover ? (
                <Image
                  src={n.cover}
                  alt={n.seriesTitle}
                  width={64}
                  height={96}
                  className="rounded-lg object-cover flex-shrink-0 ring-1 ring-white/5"
                  sizes="64px"
                />
              ) : (
                <div className="w-16 h-24 rounded-lg bg-secondary flex items-center justify-center flex-shrink-0">
                  <Bell className="w-6 h-6 text-muted-foreground" />
                </div>
              )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-foreground line-clamp-1">{n.seriesTitle}</p>
                        <p className="text-sm text-muted-foreground mt-0.5">
                          Capítulo {n.chapterNumber}: {n.chapterTitle}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {!n.read && <span className="w-2 h-2 rounded-full bg-accent flex-shrink-0 mt-2" />}
                        {!n.read && (
                          <form action={markNotificationRead.bind(null, n.id)}>
                            <button
                              type="submit"
                              className="text-xs px-3 py-1 bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-colors"
                            >
                              Marcar como lida
                            </button>
                          </form>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground mt-2">
                      {new Date(n.createdAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
              <ExternalLink className="w-5 h-5 text-muted-foreground hover:text-foreground flex-shrink-0 mt-1" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}