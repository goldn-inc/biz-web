"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import { FEEDBACK } from "@/lib/motion";

type CardProps = HTMLMotionProps<"div"> & {
  /** 클릭·이동이 걸린 카드에만 켠다. 정보 표시용 카드가 마우스에 반응하면 오히려 산만하다. */
  interactive?: boolean;
};

export function Card({ className = "", interactive = false, ...props }: CardProps) {
  return (
    <motion.div
      whileTap={interactive ? FEEDBACK.tap : undefined}
      className={`bg-white border border-line rounded-md p-4 md:p-5 ${className}`}
      {...props}
    />
  );
}
