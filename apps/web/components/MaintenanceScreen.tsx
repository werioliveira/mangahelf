const INK = "#18181b";

export function MaintenanceScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-5 py-10 text-center text-foreground">
      <style>{`
        @keyframes mx-scribble { from { transform: translateX(-14px); } to { transform: translateX(14px); } }
        @keyframes mx-nod { 0%,100% { transform: rotate(-2deg); } 45% { transform: rotate(5deg); } 55% { transform: rotate(5deg); } }
        @keyframes mx-fly { 0% { opacity:0; transform: translate(0,0) rotate(0deg); } 12% { opacity:1; } 100% { opacity:0; transform: translate(var(--tx),var(--ty)) rotate(var(--rot)); } }
        @keyframes mx-steam { 0% { opacity:0; transform: translateY(4px); } 40% { opacity:.9; } 100% { opacity:0; transform: translateY(-12px); } }
        @keyframes mx-zzz { 0% { opacity:0; transform: translate(0,0) scale(.6); } 25% { opacity:1; } 100% { opacity:0; transform: translate(14px,-34px) scale(1.2); } }
        @keyframes mx-page { 0%,6% { opacity:.18; } 14%,70% { opacity:1; } 80%,100% { opacity:.18; } }
        .mx-a { animation-timing-function: ease-in-out; animation-iteration-count: infinite; }
        .mx-dots { background-image: radial-gradient(currentColor 1.2px, transparent 1.5px); background-size: 9px 9px; }
        .mx-page { opacity: .18; animation: mx-page 6s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .mx-a, .mx-page { animation: none !important; }
          .mx-page { opacity: .5; }
        }
      `}</style>

      <main className="w-full max-w-lg" role="status" aria-live="polite">
        {/* Quadro principal */}
        <div className="relative overflow-hidden rounded-sm border-4 border-foreground bg-card shadow-[7px_7px_0_0_var(--foreground,#000)]">
          <div aria-hidden className="mx-dots absolute inset-0 text-indigo-500/25 [mask-image:radial-gradient(circle_at_85%_10%,black,transparent_60%)]" />


          <svg viewBox="0 0 400 260" className="relative block w-full" role="img" aria-label="Mangaká de cabeça baixa, sonolento, desenhando o capítulo contra o prazo">
            {/* mesa */}
            <rect x="0" y="205" width="400" height="55" fill="#4338ca" />
            <line x1="0" y1="205" x2="400" y2="205" stroke={INK} strokeWidth="4" />

            {/* folha */}
            <path d="M120 205 L142 186 L268 186 L290 205 Z" fill="#fff" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
            <path d="M160 194 h40 M160 199 h26 M214 194 h34" stroke="#a1a1aa" strokeWidth="2" strokeLinecap="round" />

            {/* ombros */}
            <path d="M146 205 Q146 170 200 170 Q254 170 254 205 Z" fill="#6366f1" stroke={INK} strokeWidth="4" strokeLinejoin="round" />

            {/* cabeça com soneca */}
            <g className="mx-a" style={{ transformOrigin: "200px 176px", animation: "mx-nod 3.2s infinite" }}>
              <circle cx="200" cy="125" r="50" fill="#fff" stroke={INK} strokeWidth="4" />
              <path d="M156 100 L148 58 L176 80 L190 46 L206 78 L228 48 L236 82 L262 62 L246 100 L236 112 L224 98 L210 112 L196 98 L182 112 L168 98 L156 108 Z" fill={INK} />
              <rect x="152" y="110" width="96" height="17" fill="#e11d48" stroke={INK} strokeWidth="3" />
              <text x="200" y="123" textAnchor="middle" fontSize="12" fontWeight="900" fill="#fff">締切</text>
              {/* olhos pesados + olheiras */}
              <path d="M168 142 q10 7 20 0 M212 142 q10 7 20 0" stroke={INK} strokeWidth="4" strokeLinecap="round" fill="none" />
              <path d="M171 150 q7 4 14 0 M215 150 q7 4 14 0" stroke="#6366f1" strokeWidth="2.5" strokeLinecap="round" fill="none" />
              <path d="M188 164 q4 -4 8 0 t8 0 t8 0" stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none" />
              <circle cx="166" cy="158" r="5" fill="#f9a8d4" opacity=".8" />
              <circle cx="234" cy="158" r="5" fill="#f9a8d4" opacity=".8" />
              <path d="M254 96 q-7 12 0 16 q7 -4 0 -16z" fill="#7dd3fc" stroke="#0ea5e9" strokeWidth="2" />
            </g>

            {/* mão rabiscando */}
            <g className="mx-a" style={{ animation: "mx-scribble .32s infinite alternate" }}>
              <path d="M246 214 L212 192" stroke={INK} strokeWidth="19" strokeLinecap="round" />
              <path d="M246 214 L212 192" stroke="#6366f1" strokeWidth="13" strokeLinecap="round" />
              <circle cx="208" cy="190" r="9" fill="#fff" stroke={INK} strokeWidth="3" />
              <path d="M208 190 L198 203" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
            </g>

            {/* páginas voando */}
            {[
              { d: "0s", tx: "90px", ty: "-70px", rot: "35deg" },
              { d: "1s", tx: "110px", ty: "-30px", rot: "-25deg" },
              { d: "2s", tx: "60px", ty: "-100px", rot: "50deg" },
            ].map((p) => (
              <g
                key={p.d}
                className="mx-a"
                style={{ opacity: 0, animation: "mx-fly 3s infinite", animationDelay: p.d, ["--tx" as string]: p.tx, ["--ty" as string]: p.ty, ["--rot" as string]: p.rot }}
              >
                <rect x="262" y="172" width="22" height="28" fill="#fff" stroke={INK} strokeWidth="2.5" />
                <path d="M267 180 h12 M267 186 h8" stroke="#a1a1aa" strokeWidth="2" strokeLinecap="round" />
              </g>
            ))}

            {/* caneca de café */}
            <path d="M333 188 q12 0 12 9 q0 9 -12 9" stroke={INK} strokeWidth="3.5" fill="none" />
            <rect x="308" y="180" width="26" height="25" rx="4" fill="#fff" stroke={INK} strokeWidth="3.5" />
            {[315, 326].map((x, k) => (
              <path
                key={x}
                className="mx-a"
                d={`M${x} 172 q-5 -7 0 -13`}
                stroke="#a1a1aa"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
                style={{ opacity: 0, animation: "mx-steam 2s infinite", animationDelay: `${k * 0.8}s` }}
              />
            ))}

            {/* Zzz */}
            {["Z", "z", "Z"].map((z, k) => (
              <text
                key={k}
                className="mx-a"
                x="262"
                y="78"
                fontSize={20 - k * 3}
                fontWeight="900"
                fill={INK}
                style={{ opacity: 0, animation: "mx-zzz 3.2s infinite", animationDelay: `${k * 1.05}s` }}
              >
                {z}
              </text>
            ))}
          </svg>
        </div>

        <h1 className="mt-8 text-2xl font-black sm:text-3xl">Site em manutenção</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
          Nosso mangaká está virando a noite pra terminar tudo. Voltamos em breve, só não conta pro editor.
        </p>

        {/* Páginas do capítulo */}
        <div aria-hidden className="mt-6 flex items-center justify-center gap-1.5">
          {Array.from({ length: 10 }).map((_, i) => (
            <span
              key={i}
              className="mx-page h-6 w-4 rounded-[2px] border-2 border-foreground bg-indigo-500"
              style={{ animationDelay: `${i * 0.45}s` }}
            />
          ))}
        </div>
      </main>
    </div>
  );
}