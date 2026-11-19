import { RetailOrdersBoard } from "@/components/gp/RetailOrdersBoard";

/**
 * GP 발주예정 — 접수 단계 줄을 발주예정일로.
 * @returns 화면
 */
export default function Page() {
  return <RetailOrdersBoard view="due-order" title="발주예정" />;
}
