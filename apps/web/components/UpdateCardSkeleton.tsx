"use client";

export function UpdateCardSkeleton() {
  return (
    <article className="group/card flex h-full flex-col overflow-hidden rounded-lg border border-[#17263b] bg-[#080d16] animate-pulse">
      {/* ---------- Capa ---------- */}
      <div className="relative aspect-cover w-full overflow-hidden bg-[#0b1424]">
        <div className="absolute inset-0 bg-secondary" />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(to top, #080d16 0%, rgba(8,13,22,0.72) 38%, transparent 75%)",
          }}
        />
        <div className="absolute left-2 top-2 rounded-md bg-primary/30 px-1.5 py-0.5">
          <div className="w-8 h-[9px] bg-primary/50 rounded" />
        </div>
        <div className="absolute right-2 top-2 rounded-md bg-accent/30 px-1.5 py-0.5">
          <div className="w-6 h-[9px] bg-accent/50 rounded" />
        </div>
        <div className="absolute bottom-2 left-2 flex items-center gap-1 rounded-md border border-primary/20 bg-[rgba(8,13,22,0.85)] px-1.5 py-0.5">
          <div className="w-3 h-3 bg-amber-400/50 rounded" />
          <div className="w-8 h-[11px] bg-primary/50 rounded" />
        </div>
      </div>

      {/* ---------- Título ---------- */}
      <div className="px-4 pb-3 pt-4">
        <div className="h-[20px] w-3/4 bg-secondary rounded" />
        <div className="mt-1 h-[20px] w-1/2 bg-secondary rounded" />
      </div>

      {/* ---------- Capítulos (3 itens) ---------- */}
      <ul className="mt-auto flex flex-col gap-1.5 px-4 pb-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <li key={i}>
            <div className={[
              "group/chap flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5",
              i === 0
                ? "border-primary/35 bg-[rgba(30,64,175,0.28)]"
                : "border-transparent bg-secondary/50",
            ].join(" ")}>
              <span className="shrink-0 whitespace-nowrap text-[13px]">
                <div className="w-14 h-[13px] bg-secondary rounded" />
              </span>

              <span className="flex min-w-0 items-center gap-0.5">
                <span className="min-w-0 truncate text-right text-[12px]">
                  <div className="w-20 h-[12px] bg-secondary rounded" />
                </span>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </article>
  );
}