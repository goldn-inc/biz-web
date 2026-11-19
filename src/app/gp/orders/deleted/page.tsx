import { RetailOrdersBoard } from "@/components/gp/RetailOrdersBoard";

/**
 * GP 삭제주문 — 지운 주문, 되살리기.
 * @returns 화면
 */
export default function Page() {
  return <RetailOrdersBoard view="deleted" title="삭제주문" />;
}
