"use client";

import { WholesaleOrdersBoard } from "@/components/gp/WholesaleOrdersBoard";

/**
 * 주문관리(골드펜, 도매) — 거래처 주문 줄 격자, 체크 일괄, 재고등록·기성대체·판매등록.
 * @returns 주문관리 화면
 */
export default function GpWholesaleOrdersPage() {
  return <WholesaleOrdersBoard view="all" kind="ORDER" title="주문관리" />;
}
