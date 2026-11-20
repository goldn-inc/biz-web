"use client";

import { StockLedgerList } from "@/components/gp/StockLedgerList";

/**
 * 누적재고(골드펜 재고관리 > 누적재고) — 상태와 상관없이 들어온 모든 개체.
 * @returns 누적재고 화면
 */
export default function GpSumStockPage() {
  return <StockLedgerList view="ALL" />;
}
