"use client";

import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import Link from "next/link";

type Notif = { id: string; title: string; message: string; cover?: string; mangaId?: string; read: boolean };

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const unread = notifs.filter((n) => !n.read).length;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Notificações"
        className="relative p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-xl transition-all"
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute top-1 right-1 w-4 h-4 bg-accent text-[9px] font-black text-white rounded-full flex items-center justify-center">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      <div
        className={`absolute right-0 top-full mt-2 w-80 bg-card border border-border rounded-2xl shadow-2xl shadow-black/40 overflow-hidden z-50 transition-all duration-150 origin-top-right ${
          open ? "opacity-100 scale-100 translate-y-0" : "opacity-0 scale-97 -translate-y-2 pointer-events-none"
        }`}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/60">
          <p className="text-sm font-black text-foreground">Notificações</p>
        </div>
        {notifs.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <Bell className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">Nenhuma notificação</p>
            <p className="text-xs text-muted-foreground/60 mt-1">Favorite séries para receber atualizações</p>
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto divide-y divide-border/60">
            {notifs.map((n) => (
              <Link
                key={n.id}
                href={n.mangaId ? `/manga/${n.mangaId}` : "#"}
                onClick={() => setOpen(false)}
                className={`w-full flex items-start gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors text-left ${!n.read ? "bg-primary/5" : ""}`}
              >
                {n.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={n.cover} alt="" className="w-9 h-12 rounded-lg object-cover flex-shrink-0 ring-1 ring-white/5" />
                ) : (
                  <div className="w-9 h-12 rounded-lg bg-secondary flex items-center justify-center flex-shrink-0">
                    <Bell className="w-4 h-4 text-muted-foreground" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-foreground line-clamp-1">{n.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.message}</p>
                </div>
                {!n.read && <div className="w-2 h-2 rounded-full bg-accent flex-shrink-0 mt-1" />}
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
