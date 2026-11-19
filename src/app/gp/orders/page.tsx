import { RetailOrdersBoard } from "@/components/gp/RetailOrdersBoard";

/**
 * GP 주문 목록 — 소매 주문 줄 전체, 등록·일괄·재고등록.
 * @returns 화면
 */
export default function Page() {
  return <RetailOrdersBoard view="all" title="주문 목록" />;
}
