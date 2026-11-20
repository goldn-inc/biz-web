"use client";

import { WholesaleOrdersBoard } from "@/components/gp/WholesaleOrdersBoard";

/**
 * 삭제관리(골드펜) — 삭제한 주문·수리, 되살리기.
 * @returns 삭제관리 화면
 */
export default function GpWholesaleDeletedPage() {
  return <WholesaleOrdersBoard view="deleted" title="삭제관리" />;
}
