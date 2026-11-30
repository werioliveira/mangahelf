"use client";

import { useEffect, useState } from "react";
import { Lock } from "lucide-react";

export function Countdown({ to }: { to: string }) {
  const [remaining, setRemaining] = useState("");

  useEffect(() => {
    const target = new Date(to).getTime();
    const tick = () => {
      const diff = target - Date.now();
      if (diff <= 0) {
        setRemaining("");
        return;
      }
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      if (h > 0) setRemaining(`${h}h ${m}m`);
      else if (m > 0) setRemaining(`${m}m ${s}s`);
      else setRemaining(`${s}s`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [to]);

  if (!remaining) return null;
  return (
    <span className="flex items-center gap-1.5">
      <Lock className="h-3 w-3 text-amber-400" aria-hidden="true" />
      <span className="text-[10px] text-amber-300">{remaining}</span>
    </span>
  );
}