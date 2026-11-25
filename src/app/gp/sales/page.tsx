"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useGpView } from "@/lib/gpView";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_METAL_LABEL,
  gram,
  krw,
  kstDateTime,
  type GpSale,
  type GpSaleLine,
  type GpSaleListResponse,
  type GpSalesPeriodSummary,
} from "@/lib/gp";

/** 판매 내역 격자 한 줄 — 품목 줄 또는 판매 소계 줄. */
type SaleGridRow =
  | { kind: "line"; key: string; sale: GpSale; line: GpSaleLine; first: boolean }
  | { kind: "sub"; key: string; sale: GpSale };

const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";

/** 한 번에 받는 판매 수 — 서버 기본값과 같게 둔다(백엔드 DEFAULT_SALE_PAGE_SIZE). */
const PAGE_SIZE = 100;

/** KST 기준 날짜 문자열(YYYY-MM-DD). offsetDays 만큼 이동. */
function kstDateStr(base: Date, offsetDays = 0): string {
  const kst = new Date(base.getTime() + 9 * 3600 * 1000 + offsetDays * 86400 * 1000);
  return kst.toISOString().slice(0, 10);
}

/** KST 이달 1일. */
function kstMonthStartStr(): string {
  const kst = new Date(Date.now() + 9 * 3600 * 1000);
  return `${kst.toISOString().slice(0, 8)}01`;
}

type ReturnDraft = {
  sale: GpSale;
  checked: Record<string, boolean>;
  refundCash: string;
  refundTransfer: string;
  refundCard: string;
  memo: string;
  submitting: boolean;
  error: string | null;
};

/**
 * GP 판매 내역(§8.2) — 골드펜 판매관리의 독법대로 라인(품목) 단위 행 + 판매별 소계.
 * 반품(§8.3)은 별도 화면 없이 이 화면의 모달(골드펜과 같게), 거래명세서는 print CSS.
 * 하단 합계: 골드펜 「거래구분별 금액 합계」 대응(매출·결제수단·원가·마진).
 */
export default function GpSalesHistoryPage() {
  return (
    <Suspense fallback={null}>
      <GpSalesHistoryInner />
    </Suspense>
  );
}

/**
 * 판매 내역 본문 — 도매 화면이면 도매 판매(거래처), 소매 화면이면 소매·현금 판매. 주소의 supplierId 로 거래처 하나만.
 * @returns 판매 내역 화면
 */
function GpSalesHistoryInner() {
  const { token, account } = useBizSession();
  const { view } = useGpView(account.gpMode);
  const params = useSearchParams();
  const [kind, setKind] = useState<"RETAIL" | "WHOLESALE">(() =>
    params.get("saleKind") === "WHOLESALE" || (params.get("saleKind") !== "RETAIL" && view === "W") ? "WHOLESALE" : "RETAIL",
  );
  const [supplierId, setSupplierId] = useState(() => params.get("supplierId") ?? "");
  const ws = kind === "WHOLESALE";

  const [from, setFrom] = useState(kstMonthStartStr);
  const [to, setTo] = useState(() => kstDateStr(new Date()));
  const [showCanceled, setShowCanceled] = useState(false);
  const [q, setQ] = useState("");
  const [reload, setReload] = useState(0);

  /**
   * 판매는 팔수록 쌓이기만 한다 — 기간을 넓게 잡으면 수백·수천 건이 된다.
   * 서버 기본 100건을 받고 「더 보기」로 이어 붙인다. 필터 축을 키로 달아 두면
   * 기간·취소표시가 바뀔 때 누적이 저절로 버려진다(재고 화면과 같은 방식).
   */
  const [data, setData] = useState<{ key: string; res: GpSaleListResponse } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** 「더 보기」 실패 — 이미 그려진 행은 그대로 두고 이 문구만 띄운다. */
  const [moreError, setMoreError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const [returnDraft, setReturnDraft] = useState<ReturnDraft | null>(null);
  const [statement, setStatement] = useState<GpSale | null>(null);

  /** 필터 축만 모은 키 — 이게 바뀌면 누적을 버리고 처음부터 다시 받는다. */
  const filterKey = [from, to, showCanceled ? "ALL" : "COMPLETED", kind, supplierId, reload].join("|");

  const buildParams = useCallback(
    (offset: number) => {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      params.set("status", showCanceled ? "ALL" : "COMPLETED");
      params.set("saleKind", kind);
      if (ws && supplierId) params.set("supplierId", supplierId);
      params.set("limit", String(PAGE_SIZE));
      if (offset > 0) params.set("offset", String(offset));
      return params;
    },
    [from, to, showCanceled, kind, ws, supplierId],
  );

  useEffect(() => {
    let cancelled = false;
    const key = filterKey;
    setMoreError(null);
    void bizApiFetch<GpSaleListResponse>(`/biz/gp/sales?${buildParams(0).toString()}`, { token })
      .then((r) => {
        if (!cancelled) {
          setData({ key, res: r });
          setLoadError(null);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(
            error instanceof BizApiError ? error.message : "판매 내역을 불러오지 못했습니다.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, filterKey, buildParams]);

  /** 로드된 응답 — 필터가 막 바뀐 순간에는 옛 응답을 쓰지 않는다. */
  const loaded = data?.key === filterKey ? data.res : null;

  const loadMore = useCallback(() => {
    if (!loaded?.hasMore || loadingMore) return;
    const key = filterKey;
    const offset = loaded.sales.length;
    setLoadingMore(true);
    setMoreError(null);
    void bizApiFetch<GpSaleListResponse>(`/biz/gp/sales?${buildParams(offset).toString()}`, {
      token,
    })
      .then((r) => {
        // 이어 붙이는 동안 필터가 바뀌었으면 버린다 — 다른 기간의 행이 섞이면 안 된다.
        setData((cur) =>
          cur?.key === key ? { key, res: { ...r, sales: [...cur.res.sales, ...r.sales] } } : cur,
        );
      })
      .catch((error) => {
        setMoreError(
          error instanceof BizApiError ? error.message : "더 불러오지 못했습니다.",
        );
      })
      .finally(() => setLoadingMore(false));
  }, [loaded, loadingMore, filterKey, buildParams, token]);

  const sales = useMemo(() => {
    const all = loaded?.sales ?? [];
    if (!q.trim()) return all;
    const needle = q.trim().toLowerCase();
    return all.filter(
      (s) =>
        String(s.saleNo).includes(needle) ||
        (s.buyerMemo ?? "").toLowerCase().includes(needle) ||
        (s.memo ?? "").toLowerCase().includes(needle) ||
        s.lines.some(
          (l) =>
            (l.serial ?? "").toLowerCase().includes(needle) ||
            l.name.toLowerCase().includes(needle),
        ),
    );
  }, [loaded, q]);

  const summary: GpSalesPeriodSummary | undefined = loaded?.summary;

  /** 체크 상태가 바뀔 때마다 환불 3칸을 현금→이체→카드 순으로 다시 프리필. */
  const refillRefund = useCallback((draft: ReturnDraft, checked: Record<string, boolean>) => {
    const sale = draft.sale;
    // 도매는 판매 때 받은 돈이 없다 — 반품은 미수에서 빠지기만 하고 환불은 미수현황의 환불 줄로.
    if (sale.saleKind === "WHOLESALE") return { ...draft, checked, refundCash: "0", refundTransfer: "0", refundCard: "0" };
    const total = sale.lines
      .filter((l) => checked[l.id])
      .reduce((sum, l) => sum + l.salePrice, 0);
    const refunded = sale.returns.reduce(
      (acc, r) => ({
        cash: acc.cash + r.refundCash,
        transfer: acc.transfer + r.refundTransfer,
        card: acc.card + r.refundCard,
      }),
      { cash: 0, transfer: 0, card: 0 },
    );
    const remainCash = sale.cashAmount - refunded.cash;
    const remainTransfer = sale.transferAmount - refunded.transfer;
    const cash = Math.min(total, Math.max(remainCash, 0));
    const transfer = Math.min(total - cash, Math.max(remainTransfer, 0));
    const card = total - cash - transfer;
    return {
      ...draft,
      checked,
      refundCash: String(cash),
      refundTransfer: String(transfer),
      refundCard: String(card),
    };
  }, []);

  /**
   * 반품 모달 열기 — 환불 프리필은 현금 우선(§8.3: 실무에서 환불은 현금이 기본).
   *
   * 초안을 만든 뒤 곧바로 refillRefund 를 통과시킨다. 프리필을 체크박스 onChange 에서만
   * 돌리면 단일 품목 판매(자동 체크)에서는 프리필 경로에 한 번도 닿지 않아, 환불 3칸이 빈 채로
   * 「반품 확정」이 나가고 서버가 환불 합 불일치로 400 을 돌려준다.
   */
  const openReturn = useCallback(
    (sale: GpSale) => {
      const returnable = sale.lines.filter((l) => !l.returned);
      const checked: Record<string, boolean> = {};
      for (const l of returnable) checked[l.id] = returnable.length === 1;
      setReturnDraft(
        refillRefund(
          {
            sale,
            checked,
            refundCash: "",
            refundTransfer: "",
            refundCard: "",
            memo: "",
            submitting: false,
            error: null,
          },
          checked,
        ),
      );
    },
    [refillRefund],
  );

  const submitReturn = useCallback(() => {
    if (!returnDraft) return;
    const lineIds = Object.entries(returnDraft.checked)
      .filter(([, v]) => v)
      .map(([k]) => k);
    if (lineIds.length === 0) {
      setReturnDraft((c) => c && { ...c, error: "반품할 품목을 선택하세요." });
      return;
    }
    const body = {
      lineIds,
      refundCash: Number(returnDraft.refundCash) || 0,
      refundTransfer: Number(returnDraft.refundTransfer) || 0,
      refundCard: Number(returnDraft.refundCard) || 0,
      memo: returnDraft.memo.trim() || undefined,
    };
    setReturnDraft((c) => c && { ...c, submitting: true, error: null });
    void (async () => {
      try {
        await bizApiFetch(`/biz/gp/sales/${returnDraft.sale.id}/return`, {
          method: "POST",
          body,
          token,
        });
        setReturnDraft(null);
        setReload((n) => n + 1);
      } catch (error) {
        setReturnDraft(
          (c) =>
            c && {
              ...c,
              submitting: false,
              error: error instanceof BizApiError ? error.message : "반품에 실패했습니다.",
            },
        );
      }
    })();
  }, [returnDraft, token]);

  const lineMaterial = (l: GpSaleLine) =>
    l.metalType
      ? `${GP_METAL_LABEL[l.metalType]}${l.purityCode ? ` ${l.purityCode === "UNKNOWN" ? "미상" : l.purityCode}` : ""}`
      : "—";

  /* 골드펜 판매관리 독법 — 품목 줄들 뒤에 판매 소계 줄. 틀은 한 모양 줄만 받으므로 두 종류를 한 목록으로 편다. */
  const gridRows: SaleGridRow[] = sales.flatMap((sale) => [
    ...sale.lines.map((line, i): SaleGridRow => ({ kind: "line", key: line.id, sale, line, first: i === 0 })),
    { kind: "sub", key: `${sale.id}-sub`, sale },
  ]);
  const isSub = (r: SaleGridRow): r is Extract<SaleGridRow, { kind: "sub" }> => r.kind === "sub";
  const lineOf = (r: SaleGridRow) => (r.kind === "line" ? r.line : null);
  const subPrice = (sale: GpSale) => (ws ? sale.lines.reduce((a, l) => a + (l.returned ? 0 : l.salePrice), 0) : sale.totalAmount);
  const baseColumns: Array<GpColumn<SaleGridRow>> = [
    {
      key: "no",
      head: "판매번호",
      cell: (r) =>
        isSub(r) ? (
          <span className="text-[12px] text-caption">
            소계 · {r.sale.lines.length}품목
            {r.sale.status === "CANCELED" ? <b className="ml-2 text-red-600">취소됨</b> : null}
          </span>
        ) : r.first ? (
          <span className="font-mono text-[12px]">#{r.sale.saleNo}</span>
        ) : (
          ""
        ),
      text: (r) => (isSub(r) ? "소계" : r.sale.saleNo),
    },
    { key: "at", head: "거래일시", cell: (r) => (r.kind === "line" && r.first ? kstDateTime(r.sale.soldAt) : ""), text: (r) => kstDateTime(r.sale.soldAt) },
    { key: "serial", head: "시리얼", cell: (r) => (lineOf(r) ? <span className="font-mono text-[12px]">{lineOf(r)?.serial ?? "—"}</span> : "") },
    {
      key: "name",
      head: "품명",
      cell: (r) => {
        const l = lineOf(r);
        if (!l) return "";
        return (
          <span className={`font-semibold ${l.returned ? "line-through text-caption" : ""}`}>
            {l.name}
            {l.returned ? <span className="ml-1 text-red-600 text-[11px] no-underline">반품</span> : null}
          </span>
        );
      },
      text: (r) => lineOf(r)?.name ?? "",
    },
    { key: "mat", head: "재질", cell: (r) => (lineOf(r) ? lineMaterial(lineOf(r) as GpSaleLine) : "") },
    {
      key: "pure",
      head: "순중량(g)",
      align: "r",
      cell: (r) => (lineOf(r) ? gram(lineOf(r)?.wholesale?.pureGram ?? lineOf(r)?.pureGram ?? null) : ""),
      text: (r) => lineOf(r)?.wholesale?.pureGram ?? lineOf(r)?.pureGram ?? "",
    },
    {
      key: "cost",
      head: "매입원가",
      align: "r",
      cell: (r) => (lineOf(r) ? krw(lineOf(r)?.acquiredCost ?? null) : ""),
      text: (r) => lineOf(r)?.acquiredCost ?? "",
      sum: (rs) => (ws ? krw(rs.reduce((a, r) => a + (lineOf(r)?.returned ? 0 : (lineOf(r)?.acquiredCost ?? 0)), 0)) : summary ? krw(summary.costTotal) : ""),
    },
    {
      key: "price",
      head: "판매가",
      align: "r",
      // 도매 소계는 반품 줄을 뺀 남은 줄 합(옆 공임·금값·부가세 소계와 같은 기준). 소매는 판매 총액 그대로.
      cell: (r) => (isSub(r) ? <b>{krw(subPrice(r.sale))}</b> : <span className="font-semibold">{krw(lineOf(r)?.salePrice ?? null)}</span>),
      text: (r) => (isSub(r) ? subPrice(r.sale) : (lineOf(r)?.salePrice ?? "")),
      sum: (rs) => (ws ? <b>{krw(rs.reduce((a, r) => a + (isSub(r) ? 0 : lineOf(r)?.returned ? 0 : (lineOf(r)?.salePrice ?? 0)), 0))}</b> : summary ? <b>{krw(summary.salesTotal)}</b> : ""),
    },
  ];
  const retailMoney: Array<GpColumn<SaleGridRow>> = [
    { key: "cash", head: "현금", group: "받은 돈", align: "r", cell: (r) => (isSub(r) ? krw(r.sale.cashAmount) : ""), text: (r) => (isSub(r) ? r.sale.cashAmount : ""), sum: () => (summary ? krw(summary.cashTotal) : "") },
    { key: "transfer", head: "이체", group: "받은 돈", align: "r", cell: (r) => (isSub(r) ? krw(r.sale.transferAmount) : ""), text: (r) => (isSub(r) ? r.sale.transferAmount : ""), sum: () => (summary ? krw(summary.transferTotal) : "") },
    { key: "card", head: "카드", group: "받은 돈", align: "r", cell: (r) => (isSub(r) ? krw(r.sale.cardAmount) : ""), text: (r) => (isSub(r) ? r.sale.cardAmount : ""), sum: () => (summary ? krw(summary.cardTotal) : "") },
  ];
  /** 도매 줄 돈 칸 — 줄은 그 줄 값, 소계 줄은 그 판매의 남은 줄 합. 반품 줄은 합에서 뺀다. */
  const wsOf = (r: SaleGridRow, f: (w: NonNullable<GpSaleLine["wholesale"]>) => number): number | null => {
    if (isSub(r)) return r.sale.lines.reduce((a, l) => a + (l.returned || !l.wholesale ? 0 : f(l.wholesale)), 0);
    const w = lineOf(r)?.wholesale;
    return w ? f(w) : null;
  };
  const wsMoney: Array<GpColumn<SaleGridRow>> = (
    [
      ["labor", "공임", (w) => w.laborKrw],
      ["goldKrw", "금값", (w) => w.goldKrw],
      ["vat", "부가세", (w) => w.vatKrw],
    ] as Array<[string, string, (w: NonNullable<GpSaleLine["wholesale"]>) => number]>
  ).map(([key, head, f]) => ({
    key,
    head,
    group: "도매",
    align: "r" as const,
    cell: (r: SaleGridRow) => {
      const v = wsOf(r, f);
      return v == null ? "" : isSub(r) ? <b>{krw(v)}</b> : krw(v);
    },
    text: (r: SaleGridRow) => wsOf(r, f) ?? "",
    sum: (rs: SaleGridRow[]) => krw(rs.reduce((a, r) => a + (isSub(r) ? (wsOf(r, f) ?? 0) : 0), 0)),
  }));
  const memoColumn: GpColumn<SaleGridRow> = {
      key: "memo",
      head: "비고",
      cell: (r) => {
        if (!isSub(r)) return "";
        const sale = r.sale;
        const returnable = sale.lines.some((l) => !l.returned) && sale.status !== "CANCELED";
        return (
          <span className="flex items-center gap-1">
            {sale.supplierName ? <span className="text-[12px] font-semibold mr-1">{sale.supplierName}</span> : null}
            {sale.buyerMemo ? <span className="text-[12px] text-caption mr-1">고객: {sale.buyerMemo}</span> : null}
            {returnable ? (
              <button
                type="button"
                onClick={() => openReturn(sale)}
                className="h-6 px-2 rounded border border-red-200 text-red-600 text-[12px] font-semibold hover:bg-red-50"
              >
                반품
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setStatement(sale)}
              className="h-6 px-2 rounded border border-line text-body text-[12px] hover:bg-surface"
            >
              명세서
            </button>
          </span>
        );
      },
      // 고객 메모는 손님 이름이 들어갈 수 있어 엑셀로 내보내지 않는다. 도매는 거래처 이름만.
      text: (r) => (isSub(r) ? (r.sale.supplierName ?? "") : ""),
  };
  const columns: Array<GpColumn<SaleGridRow>> = [...baseColumns, ...(ws ? wsMoney : retailMoney), memoColumn];

  const periodSummary = summary ? (
    <div className="gp-sumbar mt-2 min-h-9 px-3 py-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-line bg-surface text-[12px]">
      <b className="text-caption">기간 전체</b>
      <span>
        판매 <b className="tabular-nums">{summary.count.toLocaleString()}</b>건
      </span>
      <span>
        품목 <b className="tabular-nums">{summary.lineCount.toLocaleString()}</b>
      </span>
      <span className="ml-auto text-caption">
        원가 <b className="tabular-nums text-ink">{krw(summary.costTotal)}</b>
      </span>
      <span>
        마진 <b className={`tabular-nums ${summary.marginTotal >= 0 ? "text-emerald-700" : "text-red-600"}`}>{krw(summary.marginTotal)}</b>
      </span>
    </div>
  ) : null;
  const moreBar =
    loaded && (loaded.hasMore || moreError) ? (
      <div className="mt-2 flex items-center justify-center gap-2 text-[12px]">
        <span className="text-caption tabular-nums">
          {loaded.sales.length.toLocaleString()} / {loaded.total.toLocaleString()} 표시
        </span>
        <button
          type="button"
          onClick={loadMore}
          disabled={loadingMore}
          className="h-7 px-3 rounded-md border border-line bg-white font-semibold hover:bg-surface disabled:opacity-50"
        >
          {loadingMore ? "불러오는 중…" : "더 보기"}
        </button>
        {moreError ? <span className="text-red-600">{moreError}</span> : null}
      </div>
    ) : null;

  return (
    <>
      <GpListPage
        title="판매 내역"
        filters={
          <>
            <input type="date" aria-label="시작일" value={from} onChange={(e) => setFrom(e.target.value)} className={dd} />
            <span className="text-caption">~</span>
            <input type="date" aria-label="종료일" value={to} onChange={(e) => setTo(e.target.value)} className={dd} />
            <div className="flex items-center gap-1 ml-1">
              {(
                [
                  ["오늘", 0],
                  ["1주", 7],
                  ["1달", 30],
                ] as const
              ).map(([lbl, days]) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => {
                    setFrom(kstDateStr(new Date(), -days));
                    setTo(kstDateStr(new Date()));
                  }}
                  className="h-8 px-2 rounded-md border border-line text-[12px] text-body hover:bg-surface"
                >
                  {lbl}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input type="checkbox" checked={showCanceled} onChange={(e) => setShowCanceled(e.target.checked)} className="accent-primary" />
              <span className="font-semibold">취소·반품 포함</span>
            </label>
            {account.gpMode !== "RETAIL" ? (
              <select
                aria-label="판매 종류"
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as "RETAIL" | "WHOLESALE");
                  setSupplierId("");
                }}
                className={dd}
              >
                <option value="WHOLESALE">도매 판매(거래처)</option>
                <option value="RETAIL">현금·소매 판매</option>
              </select>
            ) : null}
            {ws && supplierId ? (
              <button type="button" onClick={() => setSupplierId("")} className="h-8 px-2 rounded-md border border-primary/40 text-primary text-[12px]">
                거래처 하나만 보는 중 ✕
              </button>
            ) : null}
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setReload((n) => n + 1)}
                className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface"
              >
                새로고침
              </button>
            </div>
          </>
        }
        search={
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="시리얼·품명·메모 검색"
            aria-label="판매 검색"
            className="h-8 w-52 px-2 rounded-md border border-line bg-white"
          />
        }
        total={loaded?.total ?? null}
        columns={columns}
        rows={gridRows}
        rowKey={(r) => r.key}
        rowClass={(r) => `${isSub(r) ? "bg-amber-50/60" : ""} ${r.sale.status === "CANCELED" ? "opacity-50" : ""}`}
        loading={loaded === null && !loadError}
        error={loadError}
        empty={
          q.trim() && loaded && loaded.sales.length > 0
            ? `불러온 ${loaded.sales.length.toLocaleString()}건 안에는 없습니다.${loaded.hasMore ? " 「더 보기」로 더 불러오면 나올 수 있습니다." : ""}`
            : "기간 내 판매가 없습니다. 판매 등록에서 첫 판매를 올리세요."
        }
        sumLabel={ws ? "불러온 도매 판매 합계(반품 줄 제외)" : q.trim() ? "기간 합계(검색과 무관)" : "기간 합계"}
        xlsName="판매내역"
        below={
          <>
            {moreBar}
            {ws ? null : periodSummary}
          </>
        }
      />

      {/* 반품 모달(§8.3) */}
      {returnDraft ? (
        <div
          className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center"
          onMouseDown={() => setReturnDraft(null)}
        >
          <div role="dialog" aria-modal="true"
            className="w-[520px] max-h-[90vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-bold text-[14px]">반품 — 판매 #{returnDraft.sale.saleNo}</h2>
              <button
                type="button"
                onClick={() => setReturnDraft(null)}
                className="text-caption hover:text-ink px-1"
              >
                ✕
              </button>
            </div>
            <p className="text-[12px] text-caption mb-2">
              반품할 품목을 선택하세요. 개체는 재고로 복귀하고 금·현금 원장에 반대 기입됩니다.
            </p>

            <div className="border border-line rounded-md divide-y divide-line/70 mb-3">
              {returnDraft.sale.lines.map((l) => (
                <label
                  key={l.id}
                  className={`flex items-center gap-2 px-2 py-1.5 ${
                    l.returned ? "opacity-45 cursor-default" : "cursor-pointer hover:bg-surface"
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={l.returned}
                    checked={!!returnDraft.checked[l.id]}
                    onChange={(e) =>
                      setReturnDraft(
                        (c) =>
                          c && refillRefund(c, { ...c.checked, [l.id]: e.target.checked }),
                      )
                    }
                    className="accent-primary"
                  />
                  <span className="font-mono text-[12px] w-32 truncate">{l.serial ?? "비개체"}</span>
                  <span className="font-semibold flex-1 truncate">{l.name}</span>
                  {l.returned ? (
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                      반품됨
                    </span>
                  ) : null}
                  <span className="tabular-nums">{krw(l.salePrice)}</span>
                </label>
              ))}
            </div>

            {returnDraft.sale.saleKind === "WHOLESALE" ? (
              <p className="mb-2 text-[12px] text-caption">
                도매 반품은 환불을 받지 않습니다. 고른 줄의 순금·금액이 이 거래처 미수에서 빠지고, 돌려줄 돈·금은 미수현황에서 환불 줄로 적습니다.
              </p>
            ) : (
            <div className="grid grid-cols-3 gap-2 mb-2">
              {(
                [
                  ["현금 환불", "refundCash"],
                  ["이체 환불", "refundTransfer"],
                  ["카드 환불", "refundCard"],
                ] as const
              ).map(([lbl, key]) => (
                <div key={key}>
                  <div className="text-[12px] font-bold text-caption">{lbl}</div>
                  <input
                    value={returnDraft[key]}
                    onChange={(e) =>
                      setReturnDraft((c) => c && { ...c, [key]: e.target.value })
                    }
                    inputMode="numeric"
                    className="h-8 px-2 rounded-md border border-line bg-white w-full text-right tabular-nums"
                  />
                </div>
              ))}
            </div>
            )}
            <div className="mb-2">
              <div className="text-[12px] font-bold text-caption">사유</div>
              <input
                value={returnDraft.memo}
                onChange={(e) => setReturnDraft((c) => c && { ...c, memo: e.target.value })}
                className="h-8 px-2 rounded-md border border-line bg-white w-full"
                placeholder="선택 입력"
              />
            </div>

            {returnDraft.error ? (
              <div className="mb-2 text-red-600 text-[12px]">{returnDraft.error}</div>
            ) : null}

            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setReturnDraft(null)}
                className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface"
              >
                취소
              </button>
              <button
                type="button"
                disabled={returnDraft.submitting}
                onClick={submitReturn}
                className="h-8 px-4 rounded-md bg-red-600 hover:bg-red-500 text-white font-bold disabled:opacity-50"
              >
                {returnDraft.submitting ? "처리 중…" : "반품 확정"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* 거래명세서(§8.2) — 골드펜 명세서 구조. 잔금 3칸은 외상 미지원이라 없음(§8.0 #6) */}
      {statement ? (
        <div
          className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center"
          onMouseDown={() => setStatement(null)}
        >
          <style>{`@media print {
            body * { visibility: hidden !important; }
            #gp-statement-print, #gp-statement-print * { visibility: visible !important; }
            #gp-statement-print { position: fixed; inset: 0; overflow: visible; }
          }`}</style>
          <div role="dialog" aria-modal="true" aria-label="거래명세서"
            className="w-[640px] max-h-[90vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-2 border-b border-line print:hidden">
              <h2 className="font-bold text-[14px]">거래명세서</h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold"
                >
                  인쇄
                </button>
                <button
                  type="button"
                  onClick={() => setStatement(null)}
                  className="text-caption hover:text-ink px-1"
                >
                  ✕
                </button>
              </div>
            </div>

            <div id="gp-statement-print" className="p-6 bg-white text-[13px]">
              <h3 className="text-center text-[18px] font-bold mb-4">거 래 명 세 서</h3>
              <div className="flex justify-between mb-3 text-[12px]">
                <div>
                  <div>
                    거래일: <b>{kstDateTime(statement.soldAt)}</b>
                  </div>
                  <div>
                    출력일: <b>{kstDateTime(new Date().toISOString())}</b>
                  </div>
                  <div>
                    고객: <b>{statement.buyerMemo ?? "일반"}</b>
                  </div>
                </div>
                <div className="text-right">
                  <div>
                    공급자: <b>{account.storeName}</b>
                  </div>
                  <div>
                    판매번호: <b>#{statement.saleNo}</b>
                  </div>
                  {statement.status === "CANCELED" ? (
                    <div className="text-red-600 font-bold">(취소된 판매)</div>
                  ) : null}
                </div>
              </div>

              <table className="w-full border-collapse mb-3">
                <thead>
                  <tr className="border-y border-ink">
                    <th className="px-1.5 py-1 text-left text-[12px]">No</th>
                    <th className="px-1.5 py-1 text-left text-[12px]">품명 (시리얼)</th>
                    <th className="px-1.5 py-1 text-left text-[12px]">함량</th>
                    <th className="px-1.5 py-1 text-right text-[12px]">중량(g)</th>
                    <th className="px-1.5 py-1 text-right text-[12px]">수량</th>
                    <th className="px-1.5 py-1 text-right text-[12px]">금액</th>
                  </tr>
                </thead>
                <tbody>
                  {statement.lines.map((l, i) => (
                    <tr key={l.id} className="border-b border-line">
                      <td className="px-1.5 py-1 tabular-nums">{i + 1}</td>
                      <td className="px-1.5 py-1">
                        <b>{l.name}</b>
                        {l.serial ? (
                          <span className="text-[11px] text-caption"> ({l.serial})</span>
                        ) : null}
                        {l.returned ? <span className="text-red-600 text-[11px]"> [반품]</span> : null}
                      </td>
                      <td className="px-1.5 py-1">{lineMaterial(l)}</td>
                      <td className="px-1.5 py-1 text-right tabular-nums">
                        {l.weightG != null ? gram(l.weightG) : l.pureGram != null ? gram(l.pureGram) : "—"}
                      </td>
                      <td className="px-1.5 py-1 text-right tabular-nums">1</td>
                      <td className="px-1.5 py-1 text-right tabular-nums">{krw(l.salePrice)}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-ink font-bold">
                    <td className="px-1.5 py-1" colSpan={5}>
                      합계
                    </td>
                    <td className="px-1.5 py-1 text-right tabular-nums">
                      {krw(statement.totalAmount)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <table className="w-full border-collapse text-[12px]">
                <thead>
                  <tr className="border-y border-ink">
                    <th className="px-1.5 py-1 text-right">현금</th>
                    <th className="px-1.5 py-1 text-right">이체</th>
                    <th className="px-1.5 py-1 text-right">카드</th>
                    <th className="px-1.5 py-1 text-right">받은금액 합계</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="px-1.5 py-1 text-right tabular-nums">
                      {krw(statement.cashAmount)}
                    </td>
                    <td className="px-1.5 py-1 text-right tabular-nums">
                      {krw(statement.transferAmount)}
                    </td>
                    <td className="px-1.5 py-1 text-right tabular-nums">
                      {krw(statement.cardAmount)}
                    </td>
                    <td className="px-1.5 py-1 text-right tabular-nums font-bold">
                      {krw(statement.totalAmount)}
                    </td>
                  </tr>
                </tbody>
              </table>

              {statement.returns.length > 0 ? (
                <div className="mt-2 text-[12px] text-red-600">
                  반품{" "}
                  {statement.returns
                    .map(
                      (r) =>
                        `${kstDateTime(r.returnedAt)} ${krw(
                          r.refundCash + r.refundTransfer + r.refundCard,
                        )}`,
                    )
                    .join(" · ")}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
