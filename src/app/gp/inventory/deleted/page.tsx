"use client";

import { StockLedgerList } from "@/components/gp/StockLedgerList";

/**
 * 삭제재고(골드펜 재고관리 > 삭제재고) — 폐기 + 재고조사 차감.
 * @returns 삭제재고 화면
 */
export default function GpDeletedStockPage() {
  return <StockLedgerList view="DELETED" />;
}
