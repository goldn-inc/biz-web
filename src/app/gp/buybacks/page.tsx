"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { krw, kstToday, type GpBuybackRow } from "@/lib/gp";

type ListResponse = {
  buybacks: GpBuybackRow[];
  total: number;
  page: number;
  pageSize: number;
  sumTotal: number;
  sums?: { count: number; cash: number; transfer: number; exchange: number; goldNetG: number; silverNetG: number };
};

/** 30일 전(KST) YYYY-MM-DD. */
function daysAgo(days: number): string {
  return new Date(Date.now() + 9 * 3600_000 - days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * 고금 매입 목록 — 손님에게서 금·은을 산 전표. 기간으로 보고, 연락처는 뒤 4자리만.
 * @returns 고금 매입 목록 화면
 */
export default function GpBuybacksPage() {
  const { token } = useBizSession();
  const [from, setFrom] = useState(() => daysAgo(30));
  const [to, setTo] = useState(() => kstToday());
  const [status, setStatus] = useState<"" | "COMPLETED" | "VOIDED">("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ from, to, page: String(page), pageSize: "50" });
    if (status) qs.set("status", status);
    void bizApiFetch<ListResponse>(`/biz/gp/buybacks?${qs.toString()}`, { token })
      .then((r) => {
        if (!cancelled) {
          setData(r);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof BizApiError ? e.message : "매입 전표를 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, from, to, status, page]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const money = (n: number) => (n ? krw(n) : "—");
  const columns: Array<GpColumn<GpBuybackRow>> = [
    {
      key: "no",
      head: "번호",
      cell: (b) => (
        <Link href={`/gp/buybacks/${b.id}`} className="text-primary font-semibold hover:underline tabular-nums">
          #{b.buybackNo}
        </Link>
      ),
      text: (b) => b.buybackNo,
    },
    { key: "on", head: "매입일", cell: (b) => b.boughtOn },
    {
      key: "seller",
      head: "판 사람",
      cell: (b) => (
        <span className="font-semibold">
          {b.sellerName}
          {b.minorFlag ? <span className="ml-1 text-[11px] text-red-600">미성년</span> : null}
          {b.suspiciousFlag ? <span className="ml-1 text-[11px] text-amber-700">의심</span> : null}
        </span>
      ),
      text: (b) => b.sellerName,
    },
    { key: "phone", head: "연락처", cell: (b) => b.sellerPhoneMasked ?? "—" },
    {
      key: "items",
      head: "품목",
      cell: (b) => (
        <span className="block max-w-[220px] truncate" title={b.itemsSummary}>
          {b.itemsSummary}
        </span>
      ),
      text: (b) => b.itemsSummary,
    },
    {
      key: "total",
      head: "매입 총액",
      group: "금액",
      align: "r",
      cell: (b) => <b>{krw(b.totalAmount)}</b>,
      text: (b) => b.totalAmount,
      sum: () => <b>{krw(data?.sumTotal ?? 0)}</b>,
    },
    { key: "cash", head: "현금", group: "금액", align: "r", cell: (b) => money(b.cashAmount), text: (b) => b.cashAmount, sum: () => krw(data?.sums?.cash ?? 0) },
    {
      key: "transfer",
      head: "이체",
      group: "금액",
      align: "r",
      cell: (b) => money(b.transferAmount),
      text: (b) => b.transferAmount,
      sum: () => krw(data?.sums?.transfer ?? 0),
    },
    {
      key: "exchange",
      head: "교환",
      group: "금액",
      align: "r",
      cell: (b) => money(b.exchangeAmount),
      text: (b) => b.exchangeAmount,
      sum: () => krw(data?.sums?.exchange ?? 0),
    },
    { key: "staff", head: "확인 직원", cell: (b) => b.idCheckedStaffName ?? "—" },
    { key: "status", head: "상태", align: "c", cell: (b) => (b.status === "VOIDED" ? "취소" : "완료") },
  ];
  const linkBtn = "h-8 px-3 inline-flex items-center rounded-md border border-line hover:bg-surface";

  return (
    <GpListPage
      title="고금 매입"
      filters={
        <>
          <label className="flex items-center gap-1">
            <span className="font-semibold">기간</span>
            <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="h-8 px-2 rounded-md border border-line" />
            <span>~</span>
            <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="h-8 px-2 rounded-md border border-line" />
          </label>
          <select
            aria-label="상태"
            value={status}
            onChange={(e) => { setStatus(e.target.value as typeof status); setPage(1); }}
            className="h-8 px-2 rounded-md border border-line bg-white"
          >
            <option value="">전체</option>
            <option value="COMPLETED">완료</option>
            <option value="VOIDED">취소</option>
          </select>
          {data?.sums && (data.sums.goldNetG || data.sums.silverNetG) ? (
            <span className="text-caption text-[12px] tabular-nums">
              {data.sums.goldNetG ? `금 ${data.sums.goldNetG}g` : ""}
              {data.sums.goldNetG && data.sums.silverNetG ? " · " : ""}
              {data.sums.silverNetG ? `은 ${data.sums.silverNetG}g` : ""}
            </span>
          ) : null}
          <div className="ml-auto flex items-center gap-1.5">
            <Link href="/gp/buybacks/fund" className={linkBtn}>
              매입 자금
            </Link>
            <Link href="/gp/buybacks/ledger" className={linkBtn}>
              매입 장부
            </Link>
            <Link href="/gp/buybacks/new" className="h-8 px-3 inline-flex items-center rounded-md bg-primary hover:bg-primary-light text-white font-bold">
              매입 등록
            </Link>
          </div>
        </>
      }
      total={data?.total ?? null}
      columns={columns}
      rows={data?.buybacks ?? []}
      rowKey={(b) => b.id}
      rowClass={(b) => (b.status === "VOIDED" ? "text-caption" : "")}
      loading={data === null && !error}
      error={error}
      empty="이 기간에 매입 전표가 없습니다."
      sumLabel="기간 합계(취소 제외)"
      page={page - 1}
      pages={pages}
      onPage={(n) => setPage(n + 1)}
      startNo={data ? (data.page - 1) * data.pageSize + 1 : 1}
    />
  );
}
