import type { Transition, Variants } from "motion/react";

export const ease = [0.22, 1, 0.36, 1] as const;

export const duration = {
  fast: 0.15,
  base: 0.3,
  slow: 0.5,
} as const;

export const spring: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 32,
  mass: 0.8,
};

// Transicoes prontas (apenas transform/opacity).
export const t = {
  fast: { duration: duration.fast, ease },
  base: { duration: duration.base, ease },
  slow: { duration: duration.slow, ease },
  spring,
} satisfies Record<string, Transition>;

// Entrada de pagina (template): fade + subida 8px.
export const pageEnter: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: t.slow },
};

// Item de cascata (stagger). Use com containerVariants.
export const staggerItem: Variants = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: t.base },
  exit: { opacity: 0, y: 8, transition: { duration: duration.fast, ease } },
};

// Container que orquestra o stagger dos filhos (50ms).
export const staggerContainer = (stagger = 0.05, delayChildren = 0): Variants => ({
  initial: {},
  animate: { transition: { staggerChildren: stagger, delayChildren } },
});

// Revelar ao entrar na tela (whileInView, once).
export const revealUp: Variants = {
  initial: { opacity: 0, y: 12 },
  whileInView: { opacity: 1, y: 0, transition: t.base },
};

// Overlay de modal/dropdown/popover (AnimatePresence).
export const overlayVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: t.base },
  exit: { opacity: 0, transition: { duration: duration.base * 0.7, ease } },
};

// Painel que aparece (scale 0.97->1, y 6->0).
export const popVariants: Variants = {
  initial: { opacity: 0, scale: 0.97, y: 6 },
  animate: { opacity: 1, scale: 1, y: 0, transition: t.base },
  exit: { opacity: 0, scale: 0.98, y: 4, transition: { duration: duration.base * 0.7, ease } },
};

// Toast (entra de baixo, sai rapido).
export const toastVariants: Variants = {
  initial: { opacity: 0, y: 12, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1, transition: t.spring },
  exit: { opacity: 0, y: 8, scale: 0.98, transition: { duration: duration.fast, ease } },
};

// Hover/press para cards e botoes clicaveis.
export const hoverLift = { whileHover: { y: -2 }, whileTap: { scale: 0.98 } } as const;