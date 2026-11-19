import { RetailOrdersBoard } from "@/components/gp/RetailOrdersBoard";

/**
 * GP 고객방문예정 — 입고 단계 줄을 고객방문일로.
 * @returns 화면
 */
export default function Page() {
  return <RetailOrdersBoard view="due-visit" title="고객방문예정" />;
}
