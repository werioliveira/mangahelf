"use client";

import { useState, useRef, useEffect } from "react";

export function TooltipBox({ children, content, side = "top", delayMs = 300 }: {
  children: React.ReactNode;
  content: string;
  side?: "top" | "bottom" | "left" | "right";
  delayMs?: number;
}) {
  const [visible, setVisible] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = (e: React.MouseEvent) => {
    const el = e.currentTarget as HTMLElement | null;
    if (!el) return;
    timer.current = setTimeout(() => {
      const rect = el.getBoundingClientRect();
      setPosition({ x: rect.left + rect.width / 2, y: rect.top - 8 });
      setVisible(true);
    }, delayMs);
  };

  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    setVisible(false);
  };

  useEffect(() => {
    if (!visible) return;
    const sideOffsets: Record<string, { x: number; y: number }> = {
      top: { x: 0, y: -8 },
      bottom: { x: 0, y: 8 },
      left: { x: -8, y: 0 },
      right: { x: 8, y: 0 },
    };
    const off = sideOffsets[side];
    // Reposition based on child element rect via ref would need a ref; keep simple center top.
  }, [visible, side]);

  const sideClasses: Record<string, string> = {
    top: "translate-x-1/2 -translate-y-full mb-1",
    bottom: "translate-x-1/2 translate-y-full mt-1",
    left: "-translate-x-full -translate-y-1/2 mr-1",
    right: "translate-x-full -translate-y-1/2 ml-1",
  };

  return (
    <span
      onMouseEnter={show}
      onMouseLeave={hide}
      className="relative inline-flex"
    >
      {children}
      {visible && (
        <span
          className={`absolute z-50 px-2 py-1.5 rounded shadow-2xl shadow-black/60 text-xs text-slate-300 bg-[#0b1424] border border-[#17263b] whitespace-nowrap ${sideClasses[side]}`}
          style={{ left: position.x, top: position.y }}
        >
          {content}
        </span>
      )}
    </span>
  );
}
