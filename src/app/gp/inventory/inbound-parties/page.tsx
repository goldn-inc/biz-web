"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { bizApiFetch, BizApiError } from "@/lib/api";
import type { GpInboundPartyRow } from "@/lib/gp";

const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";

/**
 * 입고거래처(골드펜 재고관리 > 입고거래처, 화면 제목 「출고예정 주문/수리 재고」, 11-20 5단계) — 도매 주문·수리 가운데 입고됐는데
 * 아직 내보내지 않은 줄을 주문별로. 골드펜의 「담당자에게 문자전송」은 문자 연동이 없어 넣지 않았다(계획 D12).
 * @returns 입고거래처 화면
 */
export default function GpInboundPartiesPage() {
  const { token } = useBizSession();
  const [rows, setRows] = useState<GpInboundPartyRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void bizApiFetch<{ rows: GpInboundPartyRow[] }>("/biz/gp/wholesale-orders/inbound-parties", { token })
      .then((r) => {
        if (!alive) return;
        setRows(r.rows);
        setError(null);
      })
      .catch((e) => {
        if (alive) setError(e instanceof BizApiError ? e.message : "입고거래처를 불러오지 못했습니다.");
      });
    return () => {
      alive = false;
    };
  }, [token, tick]);

  const shown = (rows ?? []).filter((r) => !kind || r.kind === kind);
  const columns: Array<GpColumn<GpInboundPartyRow>> = [
    { key: "kind", head: "구분", align: "c", cell: (r) => (r.kind === "ORDER" ? "주문" : "수리") },
    {
      key: "no",
      head: "번호",
      align: "c",
      cell: (r) => (
        <Link href={r.kind === "ORDER" ? "/gp/wholesale-orders" : "/gp/repairs"} className="text-primary hover:underline tabular-nums">
          {r.orderNo}
        </Link>
      ),
      text: (r) => r.orderNo,
    },
    { key: "in", head: "입고일", align: "c", cell: (r) => r.arrivedOn ?? "" },
    { key: "qty", head: "입고수량", align: "r", cell: (r) => r.qty, sum: (rs) => rs.reduce((a, r) => a + r.qty, 0) },
    { key: "party", head: "거래처", cell: (r) => <span className="font-semibold">{r.partyName}</span>, text: (r) => r.partyName },
    { key: "mn", head: "이름", group: "담당자", cell: (r) => r.managerName ?? "" },
    { key: "mp", head: "연락처", group: "담당자", cell: (r) => r.managerPhone ?? "" },
    { key: "ceo", head: "대표자", cell: (r) => r.ceoName ?? "" },
    { key: "phone", head: "전화번호", cell: (r) => r.phone ?? "" },
  ];

  return (
    <GpListPage
      title="출고예정 주문/수리 재고"
      filters={
        <>
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="구분" className={dd}>
            <option value="">구분: 전체</option>
            <option value="ORDER">주문</option>
            <option value="REPAIR">수리</option>
          </select>
          <button type="button" onClick={() => setTick((t) => t + 1)} className="ml-auto h-8 px-3 rounded-md border border-line hover:bg-surface">
            새로고침
          </button>
        </>
      }
      search={<span className="text-[11px] text-caption">입고됐는데 아직 내보내지 않은 도매 주문·수리입니다. 담당자 문자 보내기는 문자 연동이 없어 없습니다.</span>}
      total={rows ? shown.length : null}
      columns={columns}
      rows={shown}
      rowKey={(r) => r.orderId}
      loading={rows === null && !error}
      error={error}
      empty="거래처에 내보낼 차례인 주문·수리가 없습니다."
      xlsName="입고거래처"
    />
  );
}
