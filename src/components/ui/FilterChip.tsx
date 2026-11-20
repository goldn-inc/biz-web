"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import { FEEDBACK } from "@/lib/motion";

type FilterChipProps = HTMLMotionProps<"button"> & {
  active?: boolean;
};

/** 눌림만 준다 — 필터 줄은 칩이 여럿 붙어 있어 호버로 들썩이면 줄 자체가 흔들려 보인다. */
export function FilterChip({ active = false, className = "", ...props }: FilterChipProps) {
  return (
    <motion.button
      whileTap={FEEDBACK.tap}
      aria-pressed={active}
      className={`h-8 px-3 rounded-md border text-[12px] transition-colors ${
        active
          ? "border-primary/40 bg-primary/10 text-primary font-semibold"
          : "border-line bg-white text-body hover:bg-surface"
      } ${className}`}
      {...props}
    />
  );
}
