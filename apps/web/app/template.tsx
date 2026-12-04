"use client";

import { motion } from "motion/react";
import { pageEnter } from "@/lib/motion";

export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <motion.div variants={pageEnter} initial="initial" animate="animate">
      {children}
    </motion.div>
  );
}