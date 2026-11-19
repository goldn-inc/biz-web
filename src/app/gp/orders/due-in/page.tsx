import { RetailOrdersBoard } from "@/components/gp/RetailOrdersBoard";

/**
 * GP 입고예정 — 발주 단계 줄을 입고예정일로.
 * @returns 화면
 */
export default function Page() {
  return <RetailOrdersBoard view="due-in" title="입고예정" />;
}
