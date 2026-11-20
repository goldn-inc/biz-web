"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { gram, krw, type GpRentalStatusRow } from "@/lib/gp";
import { donOf } from "@/lib/wholesaleCalc";

/**
 * 대여현황(골드펜, 11-20 6단계) — 거래처별 지금 빌려 간 수량·순금(g·돈)·공임·최초/최종 대여일.
 * @returns 대여현황 화면
 */
export default function GpRentalStatusPage() {
  const { token } = useBizSession();
  const [rows, setRows] = useState<GpRentalStatusRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    void bizApiFetch<{ rows: GpRentalStatusRow[] }>("/biz/gp/rentals/status", { token })
      .then((r) => {
        if (!alive) return;
        setRows(r.rows);
        setError(null);
      })
      .catch((e) => {
        if (alive) setError(e instanceof BizApiError ? e.message : "대여현황을 불러오지 못했습니다.");
      });
    return () => {
      alive = false;
    };
  }, [token, tick]);

  const columns: Array<GpColumn<GpRentalStatusRow>> = [
    { key: "party", head: "거래처", cell: (r) => <span className="font-semibold">{r.partyName}</span>, text: (r) => r.partyName },
    { key: "phone", head: "전화", cell: (r) => r.phone ?? "" },
    { key: "mgr", head: "담당자", cell: (r) => r.managerName ?? "" },
    { key: "g", head: "g", group: "순금", align: "r", cell: (r) => gram(r.pureGram), text: (r) => r.pureGram, sum: (rs) => gram(rs.reduce((a, r) => a + r.pureGram, 0)) },
    { key: "don", head: "돈", group: "순금", align: "r", cell: (r) => donOf(r.pureGram).toLocaleString("ko-KR"), text: (r) => donOf(r.pureGram), sum: (rs) => donOf(rs.reduce((a, r) => a + r.pureGram, 0)).toLocaleString("ko-KR") },
    { key: "labor", head: "공임", align: "r", cell: (r) => krw(r.laborKrw), text: (r) => r.laborKrw, sum: (rs) => krw(rs.reduce((a, r) => a + r.laborKrw, 0)) },
    { key: "qty", head: "수량", align: "r", cell: (r) => r.count, sum: (rs) => rs.reduce((a, r) => a + r.count, 0) },
    { key: "first", head: "최초대여일", align: "c", cell: (r) => r.firstRentedOn },
    { key: "last", head: "최종대여일", align: "c", cell: (r) => r.lastRentedOn },
  ];

  return (
    <GpListPage
      title="대여현황"
      filters={
        <>
          <Link href="/gp/rentals" className="h-8 px-3 inline-flex items-center rounded-md border border-line hover:bg-surface">
            대여관리 →
          </Link>
          <button type="button" onClick={() => setTick((t) => t + 1)} className="ml-auto h-8 px-3 rounded-md border border-line hover:bg-surface">
            새로고침
          </button>
        </>
      }
      search={<span className="text-[11px] text-caption">지금 빌려 간 개체만 셉니다. 공임은 모델 기본 공임 합입니다.</span>}
      total={rows ? rows.length : null}
      columns={columns}
      rows={rows ?? []}
      rowKey={(r) => r.partyId}
      loading={rows === null && !error}
      error={error}
      empty="빌려 간 거래처가 없습니다."
      xlsName="대여현황"
    />
  );
}
