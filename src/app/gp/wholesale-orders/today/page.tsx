"use client";

import { WholesaleOrdersBoard } from "@/components/gp/WholesaleOrdersBoard";

/**
 * 출고예정(골드펜) — 기준일까지 출고예정일이 된 주문·수리 줄(출고·취소 전).
 * @returns 출고예정 화면
 */
export default function GpWholesaleDuePage() {
  return <WholesaleOrdersBoard view="today" title="출고예정" />;
}
