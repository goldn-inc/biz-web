import { RetailOrdersBoard } from "@/components/gp/RetailOrdersBoard";

/**
 * GP 입고고객 — 물건이 들어와 고객을 기다리는 줄(입고 단계).
 * @returns 화면
 */
export default function Page() {
  return <RetailOrdersBoard view="due-visit" title="입고고객" />;
}
