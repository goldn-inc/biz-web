"use client";

import { StockLedgerList } from "@/components/gp/StockLedgerList";

/**
 * 반납재고(골드펜 재고관리 > 반납재고) — 대여에서 돌아온 개체, 반납 한 건이 한 줄.
 * @returns 반납재고 화면
 */
export default function GpReturnedStockPage() {
  return <StockLedgerList view="RETURNED" />;
}
