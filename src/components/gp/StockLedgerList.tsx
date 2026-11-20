"use client";

/*
 * 출처: margin/src/app/(sn)/stock/StockLedgerList.tsx(11-17, 본사 누적·삭제재고)와 stock/returned/page.tsx 를
 * 매장 GP(biz-web)로 옮김(11-20 3단계, 계획 D13·D16). 데이터는 GET /biz/gp/stock-ledger.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_CATEGORY_LABEL,
  GP_METAL_LABEL,
  GP_PURITY_CODES,
  GP_STATUS_LABEL,
  gram,
  krw,
  kstDate,
  kstToday,
  type GpStockLedgerResponse,
  type GpStockLedgerRow,
} from "@/lib/gp";

export type StockLedgerView = "ALL" | "DELETED" | "RETURNED";

const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";
const TITLE: Record<StockLedgerView, string> = { ALL: "누적재고", DELETED: "삭제재고", RETURNED: "반납재고" };
const DATE_LABEL: Record<StockLedgerView, string> = { ALL: "등록일", DELETED: "삭제일", RETURNED: "반납일" };
const EMPTY: Record<StockLedgerView, string> = {
  ALL: "이 기간에 들어온 개체가 없습니다.",
  DELETED: "이 기간에 폐기·재고조사 차감된 개체가 없습니다.",
  RETURNED: "이 기간에 대여에서 돌아온 개체가 없습니다.",
};
const PAGE_SIZE = 100;

/** 한 달 전(KST) YYYY-MM-DD. */
const monthAgo = (): string => new Date(Date.now() + 9 * 3600_000 - 30 * 86_400_000).toISOString().slice(0, 10);

/**
 * 골드펜 재고관리 하위 목록 — 누적재고(상태 무관 들어온 모든 개체)·삭제재고(폐기 + 재고조사 차감)·반납재고(대여 반납 한 건이 한 줄).
 * 기간 필수(최대 1년)·쪽 나눔. 되돌리기 같은 쓰기는 재고 상세 화면에서 한다.
 * @param props view 로 보기를 고른다
 * @returns 골드펜 모양 재고 이력 목록
 */
export function StockLedgerList({ view }: { view: StockLedgerView }) {
  const { token } = useBizSession();
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(kstToday);
  const [purity, setPurity] = useState("");
  const [qInput, setQInput] = useState("");
  const [query, setQuery] = useState({ from: monthAgo(), to: kstToday(), purity: "", q: "" });
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: GpStockLedgerResponse; error?: string } | null>(null);

  const key = JSON.stringify([view, query, page, tick]);
  useEffect(() => {
    let alive = true;
    const qs = new URLSearchParams({ view, from: query.from, to: query.to, page: String(page), pageSize: String(PAGE_SIZE) });
    if (query.purity) qs.set("purity", query.purity);
    if (query.q) qs.set("q", query.q);
    void bizApiFetch<GpStockLedgerResponse>(`/biz/gp/stock-ledger?${qs.toString()}`, { token })
      .then((data) => {
        if (alive) setResult({ key, data });
      })
      .catch((e) => {
        if (alive) setResult({ key, error: e instanceof BizApiError ? e.message : `${TITLE[view]}를 불러오지 못했습니다.` });
      });
    return () => {
      alive = false;
    };
  }, [token, view, query, page, key]);

  const loading = result?.key !== key;
  const data = loading ? undefined : result?.data;
  const rows = data?.items ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const find = () => {
    setPage(1);
    setQuery({ from, to, purity, q: qInput.trim() });
  };
  const g3 = (v: number | null) => (v == null ? "" : gram(v));
  const sumOf = (rs: GpStockLedgerRow[], f: (r: GpStockLedgerRow) => number | null) => g3(rs.reduce((a, r) => a + (f(r) ?? 0), 0));

  const columns: Array<GpColumn<GpStockLedgerRow>> = [
    {
      key: "serial",
      head: "시리얼",
      cell: (r) => (
        <Link href={`/gp/inventory/${encodeURIComponent(r.serial)}`} className="font-mono text-[12px] text-primary hover:underline">
          {r.serial}
        </Link>
      ),
      text: (r) => r.serial,
    },
    ...(view === "ALL"
      ? []
      : [{ key: "event", head: DATE_LABEL[view], align: "c" as const, cell: (r: GpStockLedgerRow) => <span className="text-red-600">{r.eventAt ? kstDate(r.eventAt) : ""}</span>, text: (r: GpStockLedgerRow) => (r.eventAt ? kstDate(r.eventAt) : "") }]),
    ...(view === "RETURNED"
      ? [{ key: "rent", head: "대여일", align: "c" as const, cell: (r: GpStockLedgerRow) => (r.rentedAt ? kstDate(r.rentedAt) : "") }]
      : []),
    { key: "recv", head: "등록일", align: "c", cell: (r) => (r.receivedAt ? kstDate(r.receivedAt) : "") },
    {
      key: "status",
      head: "재고구분",
      align: "c",
      cell: (r) => <span className={r.status === "IN_STOCK" ? "" : "text-red-600"}>{GP_STATUS_LABEL[r.status]}</span>,
      text: (r) => GP_STATUS_LABEL[r.status],
    },
    { key: "name", head: "모델", cell: (r) => <span className="font-semibold">{r.productName}</span>, text: (r) => r.productName },
    { key: "cat", head: "분류", cell: (r) => GP_CATEGORY_LABEL[r.category] },
    { key: "metal", head: "재질", align: "c", cell: (r) => `${GP_METAL_LABEL[r.metalType]} ${r.purityCode === "UNKNOWN" ? "미상" : r.purityCode}` },
    { key: "stone", head: "메인/보조", group: "스톤", cell: (r) => [r.mainStoneName, r.subStoneName].filter(Boolean).join(" / ") },
    { key: "qty", head: "수량", align: "r", cell: () => 1, text: () => 1, sum: (rs) => rs.length.toLocaleString("ko-KR") },
    { key: "w", head: "금", group: "총중량(g)", align: "r", cell: (r) => g3(r.weightG), text: (r) => r.weightG, sum: (rs) => sumOf(rs, (r) => r.weightG) },
    { key: "p", head: "순금", group: "총중량(g)", align: "r", cell: (r) => g3(r.pureGram), text: (r) => r.pureGram, sum: (rs) => sumOf(rs, (r) => r.pureGram) },
    { key: "labor", head: "공임", group: "매입(원)", align: "r", cell: (r) => (r.acquiredLaborFee == null ? "" : krw(r.acquiredLaborFee)), text: (r) => r.acquiredLaborFee },
    { key: "cost", head: "매입가", group: "매입(원)", align: "r", cell: (r) => (r.acquiredUnitCost == null ? "" : krw(r.acquiredUnitCost)), text: (r) => r.acquiredUnitCost },
    { key: "sup", head: "매입처", cell: (r) => r.supplierName ?? (r.source === "WHOLESALE" ? "본사(도매)" : "") },
  ];

  const byPurity = data?.byPurity ?? [];
  const purityTable = byPurity.length ? (
    <table className="mt-3 border-collapse text-[13px]">
      <thead>
        <tr>
          {["재질", "수량", "중량(g)", view === "RETURNED" ? "예상 순금환산(g)" : "순금(g)"].map((h) => (
            <th key={h} className="px-3 py-1.5 border border-line bg-surface text-[12px] text-caption font-semibold">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {byPurity.map((b) => (
          <tr key={b.purityCode}>
            <td className="px-3 py-1.5 border border-line text-center">{b.purityCode === "UNKNOWN" ? "미상" : b.purityCode}</td>
            <td className="px-3 py-1.5 border border-line text-right tabular-nums">{b.count.toLocaleString("ko-KR")}</td>
            <td className="px-3 py-1.5 border border-line text-right tabular-nums">{gram(b.weightG)}</td>
            <td className="px-3 py-1.5 border border-line text-right tabular-nums">{gram(b.pureGram)}</td>
          </tr>
        ))}
        <tr className="bg-warn/10 font-semibold">
          <td className="px-3 py-1.5 border border-line text-center">기간 합계</td>
          <td className="px-3 py-1.5 border border-line text-right tabular-nums">{byPurity.reduce((a, b) => a + b.count, 0).toLocaleString("ko-KR")}</td>
          <td className="px-3 py-1.5 border border-line text-right tabular-nums">{gram(byPurity.reduce((a, b) => a + b.weightG, 0))}</td>
          <td className="px-3 py-1.5 border border-line text-right tabular-nums">{gram(byPurity.reduce((a, b) => a + b.pureGram, 0))}</td>
        </tr>
      </tbody>
    </table>
  ) : null;

  return (
    <GpListPage
      title={TITLE[view]}
      filters={
        <>
          <select value={purity} onChange={(e) => setPurity(e.target.value)} aria-label="재질구분" className={dd}>
            <option value="">재질구분</option>
            {GP_PURITY_CODES.map((p) => (
              <option key={p} value={p}>
                {p === "UNKNOWN" ? "미상" : p}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => setTick((t) => t + 1)} className="ml-auto h-8 px-3 rounded-md border border-line hover:bg-surface">
            새로고침
          </button>
        </>
      }
      search={
        <>
          <span className="text-[12px] font-bold text-caption">{DATE_LABEL[view]}</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={`${DATE_LABEL[view]} 시작`} className={dd} />
          <span className="text-caption">~</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label={`${DATE_LABEL[view]} 끝`} className={dd} />
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && find()}
            placeholder="시리얼·모델"
            aria-label="검색어"
            className="h-8 w-48 px-2 rounded-md border border-line bg-white"
          />
          <button type="button" onClick={find} className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold">
            검색
          </button>
          <span className="text-caption text-[12px]">기간은 1년까지</span>
        </>
      }
      total={data?.total ?? null}
      columns={columns}
      rows={rows}
      rowKey={(r) => r.rowKey}
      loading={loading}
      error={!loading ? result?.error : null}
      empty={EMPTY[view]}
      sumLabel={pages > 1 ? "이 쪽 합계" : "합계"}
      xlsName={TITLE[view]}
      below={purityTable}
      page={page - 1}
      pages={pages}
      onPage={(n) => setPage(n + 1)}
      startNo={data ? (data.page - 1) * data.pageSize + 1 : 1}
    />
  );
}
