"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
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

  const th = "px-2 py-1.5 text-left font-bold text-[12px] text-caption whitespace-nowrap";
  const td = "px-2 py-1.5 whitespace-nowrap";
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 pt-3 pb-2 border-b border-line bg-white">
        <div className="flex items-center gap-2 mb-2">
          <h1 className="text-xl font-bold tracking-tight">고금 매입</h1>
          <span className="text-caption text-[12px]">
            {data === null
              ? "불러오는 중…"
              : `${data.total}건 · 매입 합계(취소 제외) ${krw(data.sumTotal)}${
                  data.sums
                    ? ` · 현금 ${krw(data.sums.cash)} · 이체 ${krw(data.sums.transfer)} · 교환 ${krw(data.sums.exchange)}${
                        data.sums.goldNetG ? ` · 금 ${data.sums.goldNetG}g` : ""
                      }${data.sums.silverNetG ? ` · 은 ${data.sums.silverNetG}g` : ""}`
                    : ""
                }`}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <Link href="/gp/buybacks/fund" className="h-8 px-3 inline-flex items-center rounded-md border border-line hover:bg-surface">
              매입 자금
            </Link>
            <Link href="/gp/buybacks/ledger" className="h-8 px-3 inline-flex items-center rounded-md border border-line hover:bg-surface">
              매입 장부
            </Link>
            <Link
              href="/gp/buybacks/new"
              className="h-8 px-3 inline-flex items-center rounded-md bg-primary hover:bg-primary-light text-white font-bold"
            >
              매입 등록
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-white">
        {error ? (
          <div className="p-6 text-center text-red-600">{error}</div>
        ) : data !== null && data.buybacks.length === 0 ? (
          <div className="p-10 text-center text-caption">이 기간에 매입 전표가 없습니다.</div>
        ) : (
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white shadow-[0_1px_0_0_var(--color-line)]">
              <tr>
                <th className={th}>번호</th>
                <th className={th}>매입일</th>
                <th className={th}>판 사람</th>
                <th className={th}>연락처</th>
                <th className={th}>품목</th>
                <th className={`${th} text-right`}>매입 총액</th>
                <th className={`${th} text-right`}>현금</th>
                <th className={`${th} text-right`}>이체</th>
                <th className={`${th} text-right`}>교환</th>
                <th className={th}>확인 직원</th>
                <th className={th}>상태</th>
              </tr>
            </thead>
            <tbody>
              {(data?.buybacks ?? []).map((b) => (
                <tr key={b.id} className={`border-b border-line/70 hover:bg-surface ${b.status === "VOIDED" ? "text-caption" : ""}`}>
                  <td className={`${td} tabular-nums`}>
                    <Link href={`/gp/buybacks/${b.id}`} className="text-primary font-semibold hover:underline">
                      #{b.buybackNo}
                    </Link>
                  </td>
                  <td className={`${td} tabular-nums`}>{b.boughtOn}</td>
                  <td className={`${td} font-semibold`}>
                    {b.sellerName}
                    {b.minorFlag ? <span className="ml-1 text-[11px] text-red-600">미성년</span> : null}
                    {b.suspiciousFlag ? <span className="ml-1 text-[11px] text-amber-700">의심</span> : null}
                  </td>
                  <td className={`${td} tabular-nums`}>{b.sellerPhoneMasked ?? "—"}</td>
                  <td className={`${td} max-w-[220px] truncate`} title={b.itemsSummary}>{b.itemsSummary}</td>
                  <td className={`${td} text-right tabular-nums font-bold`}>{krw(b.totalAmount)}</td>
                  <td className={`${td} text-right tabular-nums`}>{b.cashAmount ? krw(b.cashAmount) : "—"}</td>
                  <td className={`${td} text-right tabular-nums`}>{b.transferAmount ? krw(b.transferAmount) : "—"}</td>
                  <td className={`${td} text-right tabular-nums`}>{b.exchangeAmount ? krw(b.exchangeAmount) : "—"}</td>
                  <td className={td}>{b.idCheckedStaffName ?? "—"}</td>
                  <td className={td}>{b.status === "VOIDED" ? "취소" : "완료"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {pages > 1 ? (
        <div className="px-4 py-2 border-t border-line bg-white flex items-center gap-2 justify-end">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="h-7 px-2 rounded border border-line disabled:opacity-40">
            이전
          </button>
          <span className="tabular-nums text-[12px]">
            {page} / {pages}
          </span>
          <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="h-7 px-2 rounded border border-line disabled:opacity-40">
            다음
          </button>
        </div>
      ) : null}
    </div>
  );
}
