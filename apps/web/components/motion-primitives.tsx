"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { staggerContainer, staggerItem, hoverLift, t } from "@/lib/motion";

// Revela ao entrar na tela, uma vez (whileInView, once).
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      className={className}
      initial="initial"
      whileInView="whileInView"
      viewport={{ once: true, amount: 0.15 }}
      variants={{
        initial: { opacity: 0, y: 12 },
        whileInView: { opacity: 1, y: 0, transition: { ...t.base, delay } },
      }}
    >
      {children}
    </motion.div>
  );
}

// Container em cascata (stagger 50ms) para grids/listas na primeira renderizacao.
export function Stagger({
  children,
  className,
  stagger = 0.05,
  animateOnce = true,
}: {
  children: React.ReactNode;
  className?: string;
  stagger?: number;
  animateOnce?: boolean;
}) {
  const [hasAnimated, setHasAnimated] = useState(false);
  const shouldAnimate = animateOnce && !hasAnimated;

  if (!shouldAnimate) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      variants={staggerContainer(stagger)}
      initial="initial"
      animate="animate"
      onAnimationComplete={() => setHasAnimated(true)}
    >
      {children}
    </motion.div>
  );
}

// Item de cascata. Combine com <Stagger>.
export function StaggerItem({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div variants={staggerItem} className={className}>
      {children}
    </motion.div>
  );
}

// Card clicavel com hover lift + press (spring).
export function MotionCard({
  children,
  className,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <motion.div
      className={className}
      onClick={onClick}
      whileHover={hoverLift.whileHover}
      whileTap={hoverLift.whileTap}
      transition={{ type: "spring", stiffness: 380, damping: 32, mass: 0.8 }}
    >
      {children}
    </motion.div>
  );
}