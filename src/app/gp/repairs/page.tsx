"use client";

import { useBizSession } from "@/components/shell/BizSessionProvider";
import { RetailOrdersBoard } from "@/components/gp/RetailOrdersBoard";
import { WholesaleOrdersBoard } from "@/components/gp/WholesaleOrdersBoard";
import { useGpView } from "@/lib/gpView";

/**
 * 수리관리 — 도매 화면은 거래처 수리(도매 주문 표 kind=REPAIR), 소매 화면은 손님 수리(소매 주문 표 kind=REPAIR, 쥬얼리츠).
 * @returns 수리관리 화면
 */
export default function GpRepairsPage() {
  const { account } = useBizSession();
  const { view } = useGpView(account.gpMode);
  return view === "R" ? <RetailOrdersBoard view="all" kind="REPAIR" title="수리관리" /> : <WholesaleOrdersBoard view="all" kind="REPAIR" title="수리관리" />;
}
