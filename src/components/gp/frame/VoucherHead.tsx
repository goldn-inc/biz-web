"use client";

import type { ReactNode } from "react";

/**
 * 등록 창 머리 칸 상자(거래명세서의 머리처럼). 칸마다 왼쪽에 칸 이름, 오른쪽에 값.
 * 칸 사이 선은 1px 틈으로 그려 칸이 몇 개든 같은 격자에 맞는다. 좁은 화면에서는 칸이 한 줄에 하나씩 쌓인다.
 * @param children VoucherField 들
 * @param className 바깥 여백 등
 * @returns 머리 칸 상자
 */
export function VoucherHead({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-px bg-line border border-line rounded-md overflow-hidden ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * 머리 칸 하나.
 * @param label 칸 이름(입력과 이어지도록 htmlFor 를 줄 수 있다)
 * @param htmlFor 입력 id
 * @param span "wide" 면 두 칸, "full" 이면 한 줄 전체
 * @param children 값·입력
 * @returns 칸
 */
export function VoucherField({
  label,
  htmlFor,
  span,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  span?: "wide" | "full";
  children: ReactNode;
}) {
  const spanClass = span === "full" ? "md:col-span-2 xl:col-span-3" : span === "wide" ? "md:col-span-2" : "";
  return (
    <div className={`grid grid-cols-[92px_1fr] bg-white min-w-0 ${spanClass}`}>
      <label
        htmlFor={htmlFor}
        className="px-3 py-2 bg-surface text-[12px] font-medium text-caption flex items-center border-r border-line"
      >
        {label}
      </label>
      <div className="px-2 py-1.5 flex flex-wrap items-center gap-2 min-w-0">{children}</div>
    </div>
  );
}
