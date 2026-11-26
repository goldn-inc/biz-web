"use client";

import Link from "next/link";
import { VoucherField, VoucherHead } from "@/components/gp/frame/VoucherHead";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_PURCHASE_KIND_LABEL,
  GP_PURITY_CODES,
  gram,
  isPurchaseBuyKind,
  krw,
  purchaseTakesDefaultTax,
  type GpMaterialStandard,
  type GpPurchaseDetail,
  type GpPurchaseLineKind,
  type GpPurchaseLineList,
  type GpPurchaseLineListRow,
  type GpPurchaseOutstanding,
  type GpSupplierRow,
} from "@/lib/gp";

/** 골드펜 발주 그리드는 20행으로 열린다 — 빈 행은 저장에서 걸러낸다. */
const GRID_ROWS = 20;

type LineDraft = {
  kind: GpPurchaseLineKind;
  note: string;
  purityCode: string;
  actualWeightG: string;
  hallmarkFactor: string;
  quantity: string;
  unitPrice: string;
  taxRate: string;
};

function emptyLine(): LineDraft {
  return {
    kind: "PURCHASE",
    note: "",
    purityCode: "",
    actualWeightG: "",
    hallmarkFactor: "",
    quantity: "1",
    unitPrice: "",
    taxRate: "",
  };
}

/** 오늘(KST) — 매입일 기본값. */
function todayKst(): string {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

const th = "px-2 py-1.5 text-[12px] font-semibold text-caption text-left whitespace-nowrap";
const thNum = `${th} text-right`;
const cell = "h-8 w-full px-1.5 rounded border border-line bg-white text-[13px]";
const cellNum = `${cell} text-right tabular-nums`;
const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";
const sumTd = "px-2 py-1.5 border border-line whitespace-nowrap";
const LIST_PAGE_SIZE = 50;
/** 1돈 = 3.75g. */
const DON_GRAM = 3.75;

/**
 * KST 날짜 글자(YYYY-MM-DD).
 * @param offsetDays 오늘에서 더할 날 수
 * @returns 날짜 글자
 */
function kstDay(offsetDays = 0): string {
  return new Date(Date.now() + 9 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/**
 * 매입 등록(골드펜 발주) — 거래처 원장.
 *
 * 재고는 여기서 만들어지지 않는다(재고 등록은 직접등록/이관 화면). 이 화면은 거래처에 얼마가
 * 밀려 있는지(미수)를 관리한다. 금액·순금환산은 저장 시 서버가 계산하며, 아래 미리보기는
 * 같은 산식을 화면에서 한 번 더 돌린 것이다.
 */
export default function GpPurchasesPage() {
  const { token } = useBizSession();

  const [suppliers, setSuppliers] = useState<GpSupplierRow[]>([]);
  const [lineList, setLineList] = useState<GpPurchaseLineList | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [listKind, setListKind] = useState<"" | GpPurchaseLineKind>("");
  const [listFrom, setListFrom] = useState(() => kstDay(-30));
  const [listTo, setListTo] = useState(() => kstDay());
  const [listPage, setListPage] = useState(0);
  const [listReload, setListReload] = useState(0);
  const [detail, setDetail] = useState<GpPurchaseDetail | null>(null);
  const [fetchedOutstanding, setFetchedOutstanding] = useState<GpPurchaseOutstanding | null>(
    null,
  );

  const [purchaseDate, setPurchaseDate] = useState(todayKst());
  const [supplierId, setSupplierId] = useState("");
  const [materialGroup, setMaterialGroup] = useState("");
  const [defaultHallmark, setDefaultHallmark] = useState("");
  const [defaultTaxRate, setDefaultTaxRate] = useState("");
  const [memo, setMemo] = useState("");
  const [lines, setLines] = useState<LineDraft[]>(() =>
    Array.from({ length: GRID_ROWS }, () => emptyLine()),
  );

  const [busy, setBusy] = useState(false);
  const [listSupplier, setListSupplier] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  /** 매장 재질 기준(순도별 해리). 미리보기 해리 폴백이 서버와 같은 값을 쓰게 하는 소스. */
  const [materialStandards, setMaterialStandards] = useState<GpMaterialStandard[] | null>(null);
  /** 미수 조회 실패 — 0원으로 그리면 사장이 그 0을 사실로 읽는다. */
  const [outstandingError, setOutstandingError] = useState(false);
  const [outstandingReload, setOutstandingReload] = useState(0);

  useEffect(() => {
    void bizApiFetch<{ suppliers: GpSupplierRow[] }>("/biz/gp/suppliers", { token })
      .then((res) => setSuppliers(res.suppliers))
      .catch(() => setMessage({ ok: false, text: "거래처를 불러오지 못했습니다." }));
    // 미리보기 해리 폴백이 서버(재질 기준)와 같은 값을 쓰도록 표를 먼저 받아 둔다.
    void bizApiFetch<{ standards: GpMaterialStandard[] }>("/biz/gp/materials", { token })
      .then((res) => setMaterialStandards(res.standards))
      .catch(() => setMessage({ ok: false, text: "재질 기준을 불러오지 못했습니다." }));
  }, [token]);

  /* 매입관리 줄 목록(골드펜 매입관리) — 거르개·쪽이 바뀌거나 저장하면 다시 받는다. */
  useEffect(() => {
    let cancelled = false;
    const q = new URLSearchParams({ page: String(listPage + 1), pageSize: String(LIST_PAGE_SIZE) });
    if (listFrom) q.set("from", listFrom);
    if (listTo) q.set("to", listTo);
    if (listSupplier) q.set("supplierId", listSupplier);
    if (listKind) q.set("kind", listKind);
    void bizApiFetch<GpPurchaseLineList>(`/biz/gp/purchases/lines?${q.toString()}`, { token })
      .then((res) => {
        if (cancelled) return;
        setLineList(res);
        setListError(null);
      })
      .catch((e: unknown) => {
        if (!cancelled) setListError(e instanceof BizApiError ? e.message : "매입 목록을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, listSupplier, listKind, listFrom, listTo, listPage, listReload]);

  /* 거래처를 고르면 그 거래처의 지금 미수를 불러온다(골드펜 「매입 전 미수」). */
  useEffect(() => {
    if (!supplierId) return;
    let cancelled = false;
    void bizApiFetch<GpPurchaseOutstanding>(
      `/biz/gp/purchases/outstanding?supplierId=${supplierId}`,
      { token },
    )
      .then((res) => {
        if (cancelled) return;
        setFetchedOutstanding(res);
        setOutstandingError(false);
      })
      .catch(() => {
        if (cancelled) return;
        setFetchedOutstanding(null);
        setOutstandingError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [supplierId, token, outstandingReload]);

  /** 거래처를 바꾸면 이전 거래처의 미수가 잠깐 남아 보이지 않도록 id 로 한 번 더 맞춘다. */
  const outstanding =
    supplierId && fetchedOutstanding?.supplierId === supplierId ? fetchedOutstanding : null;

  /** 매입처 변경 — 기본해리 프리필은 이벤트에서 한다(effect 에서 하면 연쇄 렌더가 된다). */
  function selectSupplier(nextId: string) {
    setSupplierId(nextId);
    const supplier = suppliers.find((s) => s.id === nextId);
    if (supplier?.hallmarkFactor != null) setDefaultHallmark(String(supplier.hallmarkFactor));
  }

  function setLine(index: number, patch: Partial<LineDraft>) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  /** 값이 하나라도 들어간 행만 진짜 라인으로 본다. */
  const filledLines = useMemo(
    () =>
      lines
        .map((line, index) => ({ line, index }))
        .filter(
          ({ line }) =>
            line.note.trim() !== "" ||
            line.purityCode !== "" ||
            line.actualWeightG !== "" ||
            line.unitPrice !== "",
        ),
    [lines],
  );

  /**
   * 순도 → 매장 기준 해리. 서버 effectiveHallmark 와 같은 규칙(applyHallmark=false 면 1).
   * 표를 아직 못 읽었으면 null — 그 상태에서 1 로 단정하면 순금환산이 서버와 10% 갈린다.
   */
  const standardHallmarkOf = useCallback(
    (purityCode: string): number | null => {
      if (!materialStandards) return null;
      const std = materialStandards.find((m) => m.purityCode === purityCode);
      if (!std) return 1;
      return std.applyHallmark ? std.hallmarkFactor : 1;
    },
    [materialStandards],
  );

  /* 화면 미리보기 — 서버 산식과 같은 순서로 계산한다(저장 후 숫자가 달라 보이면 안 된다). */
  const preview = useMemo(() => {
    let purchaseAmount = 0;
    let settledAmount = 0;
    let purchaseGram = 0;
    let settledGram = 0;
    let paidAmount = 0;
    let paidGram = 0;

    for (const { line } of filledLines) {
      const quantity = Number(line.quantity || "1");
      const unitPrice = line.unitPrice === "" ? null : Number(line.unitPrice);
      const supply = unitPrice != null ? unitPrice * quantity : 0;
      /*
       * 헤더 기본세율은 매입·반품에만 걸린다(서버 computeLine 과 같은 분기). 결제 라인에도
       * 얹으면 미리보기의 「매입 후 미수」가 실제 저장값보다 세액만큼 적게 나온다.
       */
      const rate =
        line.taxRate !== ""
          ? Number(line.taxRate)
          : purchaseTakesDefaultTax(line.kind)
            ? Number(defaultTaxRate || "0")
            : 0;
      const total = supply + (rate ? Math.round((supply * rate) / 100) : 0);

      const weight = line.actualWeightG === "" ? null : Number(line.actualWeightG);
      /*
       * 해리 폴백은 하드코딩 1 이 아니라 매장 재질 기준이다 — 서버는 라인 → 헤더 → 재질 기준
       * 순으로 고르므로, 여기서 1 로 떨어뜨리면 18K·14K(기준 1.1)에서 순금환산이 10% 갈린다.
       */
      const standard = line.purityCode ? standardHallmarkOf(line.purityCode) : null;
      const hallmark =
        line.hallmarkFactor !== ""
          ? Number(line.hallmarkFactor)
          : defaultHallmark !== ""
            ? Number(defaultHallmark)
            : (standard ?? 1);
      const coefficient = PRICING_FACTOR[line.purityCode] ?? null;
      const pureGram = weight != null && coefficient != null ? weight * coefficient * hallmark : 0;

      if (isPurchaseBuyKind(line.kind)) {
        purchaseAmount += total;
        purchaseGram += pureGram;
        // 매입후결제는 「매입」에 보이지만 산 날 갚아 미결에는 남지 않는다(서버 purchaseOweSign 0).
        if (line.kind === "BUY_PAID") {
          paidAmount += total;
          paidGram += pureGram;
        }
      } else {
        settledAmount += total;
        settledGram += pureGram;
      }
    }

    const before = outstanding?.outstanding ?? { amount: 0, pureGram: 0 };
    return {
      before,
      purchase: { amount: purchaseAmount, pureGram: purchaseGram },
      paid: { amount: paidAmount, pureGram: paidGram },
      settled: { amount: settledAmount, pureGram: settledGram },
      after: {
        amount: before.amount + purchaseAmount - paidAmount - settledAmount,
        pureGram: before.pureGram + purchaseGram - paidGram - settledGram,
      },
    };
  }, [filledLines, defaultHallmark, defaultTaxRate, outstanding, standardHallmarkOf]);

  async function submit() {
    if (!supplierId) {
      setMessage({ ok: false, text: "매입처를 선택해 주세요." });
      return;
    }
    if (filledLines.length === 0) {
      setMessage({ ok: false, text: "라인을 한 줄 이상 입력해 주세요." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const created = await bizApiFetch<GpPurchaseDetail>("/biz/gp/purchases", {
        method: "POST",
        token,
        body: {
          purchaseDate,
          supplierId,
          ...(materialGroup ? { materialGroup } : {}),
          ...(defaultHallmark !== "" ? { defaultHallmark: Number(defaultHallmark) } : {}),
          ...(defaultTaxRate !== "" ? { defaultTaxRate: Number(defaultTaxRate) } : {}),
          ...(memo.trim() ? { memo: memo.trim() } : {}),
          lines: filledLines.map(({ line }) => ({
            kind: line.kind,
            ...(line.note.trim() ? { note: line.note.trim() } : {}),
            ...(line.purityCode ? { purityCode: line.purityCode } : {}),
            ...(line.actualWeightG !== "" ? { actualWeightG: Number(line.actualWeightG) } : {}),
            ...(line.hallmarkFactor !== ""
              ? { hallmarkFactor: Number(line.hallmarkFactor) }
              : {}),
            ...(line.quantity !== "" ? { quantity: Math.round(Number(line.quantity)) } : {}),
            ...(line.unitPrice !== "" ? { unitPrice: Math.round(Number(line.unitPrice)) } : {}),
            ...(line.taxRate !== "" ? { taxRate: Number(line.taxRate) } : {}),
          })),
        },
      });
      setDetail(created);
      setLines(Array.from({ length: GRID_ROWS }, () => emptyLine()));
      setMemo("");
      setListReload((n) => n + 1);
      setMessage({ ok: true, text: `저장됐습니다 — 거래번호 ${created.purchaseNo}` });
    } catch (e) {
      setMessage({
        ok: false,
        text: e instanceof BizApiError ? e.message : "저장에 실패했습니다.",
      });
    } finally {
      setBusy(false);
    }
  }

  const money = (v: number | null) => (v === null ? "" : v.toLocaleString("ko-KR"));
  const listColumns: Array<GpColumn<GpPurchaseLineListRow>> = [
    { key: "on", head: "등록일", cell: (r) => <span className="tabular-nums">{r.purchaseDate}</span>, text: (r) => r.purchaseDate },
    {
      key: "no",
      head: "거래번호",
      cell: (r) => (
        <Link href={`/gp/purchases/${r.purchaseId}`} className="text-primary font-semibold hover:underline tabular-nums">
          {r.purchaseNo}
        </Link>
      ),
      text: (r) => r.purchaseNo,
    },
    { key: "sup", head: "매입처", cell: (r) => r.supplierName ?? "" },
    {
      key: "kind",
      head: "구분",
      align: "c",
      cell: (r) => (
        <span className={`font-semibold ${isPurchaseBuyKind(r.kind) ? "text-emerald-700" : "text-red-600"}`}>
          {GP_PURCHASE_KIND_LABEL[r.kind]}
        </span>
      ),
      text: (r) => GP_PURCHASE_KIND_LABEL[r.kind],
    },
    { key: "note", head: "비고", cell: (r) => <span className="inline-block max-w-[220px] truncate align-bottom">{r.note ?? ""}</span>, text: (r) => r.note ?? "" },
    { key: "mat", head: "재질", group: "중량", align: "c", cell: (r) => r.purityCode ?? "" },
    { key: "wt", head: "실중량", group: "중량", align: "r", cell: (r) => (r.actualWeightG === null ? "" : gram(r.actualWeightG)), text: (r) => r.actualWeightG ?? "" },
    { key: "hm", head: "함량", group: "중량", align: "r", cell: (r) => (r.hallmarkFactor === null ? "" : r.hallmarkFactor.toFixed(2)), text: (r) => r.hallmarkFactor ?? "" },
    { key: "pure", head: "순금", group: "중량", align: "r", cell: (r) => (r.pureGram === null ? "" : gram(r.pureGram)), text: (r) => r.pureGram ?? "" },
    { key: "qty", head: "수량", align: "r", cell: (r) => money(r.quantity), text: (r) => r.quantity },
    { key: "unit", head: "단가", align: "r", cell: (r) => money(r.unitPrice), text: (r) => r.unitPrice ?? "" },
    { key: "supply", head: "공급가", align: "r", cell: (r) => money(r.supplyAmount), text: (r) => r.supplyAmount },
    { key: "tax", head: "세액", align: "r", cell: (r) => money(r.taxAmount), text: (r) => r.taxAmount },
    { key: "total", head: "합계금액", align: "r", cell: (r) => <b>{money(r.totalAmount)}</b>, text: (r) => r.totalAmount },
  ];
  const sums = lineList?.sums;
  /** 합계 줄 — 칸: No + 등록일~함량(8) | 순금 | 수량~세액(4) | 합계금액. 체크 칸 없음. */
  const listSumRow = (label: string, v: { amount: number; pureGram: number }, tone: string) => (
    <tr key={label} className={`font-semibold ${tone}`}>
      <td colSpan={9} className={`${sumTd} text-right`}>
        {label}
      </td>
      <td className={`${sumTd} text-right tabular-nums`}>{gram(v.pureGram)}</td>
      <td colSpan={4} className={`${sumTd} text-right text-[12px] text-caption`}>
        금액
      </td>
      <td className={`${sumTd} text-right tabular-nums`}>{money(v.amount)}</td>
    </tr>
  );

  return (
    <div className="flex-1 overflow-auto bg-ground">
      <div className="px-4 md:px-6 py-5">
        <h1 className="text-xl font-bold tracking-tight mb-1">매입 등록</h1>
        <p className="text-caption text-[12px] mb-4 leading-relaxed">
          거래처 원장입니다 — 여기서 <b>재고는 만들어지지 않습니다</b>(재고 등록은 직접등록·이관
          화면). 미수는 매입 줄에서 결제·결통·반품·DC 줄을 뺀 값입니다. 매입후결제는 산 날 갚은 매입이라 미수에 남지 않습니다.
        </p>

        {/* 머리 칸 상자 */}
        <VoucherHead>
          <VoucherField label="매입일" htmlFor="pur-date">
            <input
              id="pur-date"
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="h-8 px-2 rounded border border-line bg-white text-[13px]"
            />
          </VoucherField>
          <VoucherField label="매입처" htmlFor="pur-supplier">
            <select
              id="pur-supplier"
              value={supplierId}
              onChange={(e) => selectSupplier(e.target.value)}
              className="h-8 w-full max-w-64 px-2 rounded border border-line bg-white text-[13px]"
            >
              <option value="">선택</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </VoucherField>
          <VoucherField label="재질그룹" htmlFor="pur-group">
            <select
              id="pur-group"
              value={materialGroup}
              onChange={(e) => setMaterialGroup(e.target.value)}
              className="h-8 w-28 px-2 rounded border border-line bg-white text-[13px]"
            >
              <option value="">전체</option>
              {GP_PURITY_CODES.filter((c) => c !== "UNKNOWN").map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </VoucherField>
          <VoucherField label="기본해리" htmlFor="pur-hallmark">
            <input
              id="pur-hallmark"
              value={defaultHallmark}
              onChange={(e) => setDefaultHallmark(e.target.value)}
              inputMode="decimal"
              placeholder="예 1.100"
              className="h-8 w-24 px-2 rounded border border-line bg-white text-[13px] text-right tabular-nums"
            />
          </VoucherField>
          <VoucherField label="기본세율(%)" htmlFor="pur-tax">
            <input
              id="pur-tax"
              value={defaultTaxRate}
              onChange={(e) => setDefaultTaxRate(e.target.value)}
              inputMode="decimal"
              placeholder="예 10"
              className="h-8 w-24 px-2 rounded border border-line bg-white text-[13px] text-right tabular-nums"
            />
          </VoucherField>
          <VoucherField label="메모" htmlFor="pur-memo">
            <input
              id="pur-memo"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="h-8 w-full px-2 rounded border border-line bg-white text-[13px]"
            />
          </VoucherField>
        </VoucherHead>

        <div className="flex gap-5 mt-4">
          {/* 그리드 */}
          <div className="flex-1 min-w-0 overflow-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-line">
                  <th className={th}>구분</th>
                  <th className={th}>비고사항</th>
                  <th className={th}>재질</th>
                  <th className={thNum}>실중량(g)</th>
                  <th className={thNum}>해리</th>
                  <th className={thNum}>수량</th>
                  <th className={thNum}>단가</th>
                  <th className={thNum}>세율(%)</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line, index) => (
                  <tr key={index} className="border-b border-line/50">
                    <td className="px-1 py-0.5 w-24">
                      <select
                        value={line.kind}
                        onChange={(e) =>
                          setLine(index, { kind: e.target.value as GpPurchaseLineKind })
                        }
                        className={cell}
                      >
                        {(Object.keys(GP_PURCHASE_KIND_LABEL) as GpPurchaseLineKind[]).map((k) => (
                          <option key={k} value={k}>
                            {GP_PURCHASE_KIND_LABEL[k]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-1 py-0.5 min-w-[180px]">
                      <input
                        value={line.note}
                        onChange={(e) => setLine(index, { note: e.target.value })}
                        className={cell}
                      />
                    </td>
                    <td className="px-1 py-0.5 w-24">
                      <select
                        value={line.purityCode}
                        onChange={(e) => setLine(index, { purityCode: e.target.value })}
                        className={cell}
                      >
                        <option value="">—</option>
                        {GP_PURITY_CODES.filter((c) => c !== "UNKNOWN").map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-1 py-0.5 w-28">
                      <input
                        value={line.actualWeightG}
                        onChange={(e) => setLine(index, { actualWeightG: e.target.value })}
                        inputMode="decimal"
                        className={cellNum}
                      />
                    </td>
                    <td className="px-1 py-0.5 w-24">
                      <input
                        value={line.hallmarkFactor}
                        onChange={(e) => setLine(index, { hallmarkFactor: e.target.value })}
                        inputMode="decimal"
                        placeholder={defaultHallmark || "기본"}
                        className={cellNum}
                      />
                    </td>
                    <td className="px-1 py-0.5 w-20">
                      <input
                        value={line.quantity}
                        onChange={(e) => setLine(index, { quantity: e.target.value })}
                        inputMode="numeric"
                        className={cellNum}
                      />
                    </td>
                    <td className="px-1 py-0.5 w-32">
                      <input
                        value={line.unitPrice}
                        onChange={(e) => setLine(index, { unitPrice: e.target.value })}
                        inputMode="numeric"
                        className={cellNum}
                      />
                    </td>
                    <td className="px-1 py-0.5 w-24">
                      <input
                        value={line.taxRate}
                        onChange={(e) => setLine(index, { taxRate: e.target.value })}
                        inputMode="decimal"
                        placeholder={defaultTaxRate || "기본"}
                        className={cellNum}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 우측 요약 */}
          <aside className="w-72 shrink-0">
            <div className="rounded-lg border border-line p-3">
              <div className="text-[13px] font-bold mb-2">
                {/* 미수 조회가 실패해도 고른 매입처 이름은 유지한다 — 「매입처를 선택하세요」로
                    되돌리면 고른 적이 없는 것처럼 읽힌다. */}
                {outstanding?.supplierName ??
                  suppliers.find((sp) => sp.id === supplierId)?.name ??
                  "매입처를 선택하세요"}
              </div>

              {outstandingError ? (
                <div className="mb-2 flex flex-col items-start gap-1.5 rounded-md bg-red-50 px-2 py-1.5">
                  <span className="text-[12px] font-semibold text-red-600">
                    미수를 불러오지 못했습니다 — 아래 미수 값은 계산할 수 없습니다.
                  </span>
                  <button
                    type="button"
                    onClick={() => setOutstandingReload((n) => n + 1)}
                    className="h-7 rounded-md border border-line bg-white px-2 text-[12px] font-semibold"
                  >
                    다시 시도
                  </button>
                </div>
              ) : null}
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-caption">
                    <th className="text-left font-semibold py-1"> </th>
                    <th className="text-right font-semibold py-1">순금(g)</th>
                    <th className="text-right font-semibold py-1">금액(원)</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["매입 전 미수", preview.before, true],
                      ["매입", preview.purchase, false],
                      ...(preview.paid.amount || preview.paid.pureGram
                        ? ([["그 가운데 매입후결제", preview.paid, false]] as const)
                        : []),
                      ["결제·결통·반품·DC", preview.settled, false],
                      ["매입 후 미수", preview.after, true],
                    ] as const
                  ).map(([label, value, owedRow]) => (
                    <tr
                      key={label}
                      className={label === "매입 후 미수" ? "border-t border-line font-bold" : "border-t border-line/50"}
                    >
                      <td className="py-1.5">{label}</td>
                      {/* 미수를 못 읽었으면 미수가 섞인 두 행(전·후)은 숫자로 단정하지 않는다. */}
                      {outstandingError && owedRow ? (
                        <>
                          <td className="py-1.5 text-right tabular-nums text-caption">—</td>
                          <td className="py-1.5 text-right tabular-nums text-caption">—</td>
                        </>
                      ) : (
                        <>
                          <td className="py-1.5 text-right tabular-nums">{gram(value.pureGram)}</td>
                          <td className="py-1.5 text-right tabular-nums">{krw(value.amount)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>

              {message ? (
                <div
                  className={`mt-3 text-[12px] font-semibold ${message.ok ? "text-emerald-700" : "text-red-600"}`}
                >
                  {message.text}
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => void submit()}
                disabled={busy}
                className="mt-3 h-9 w-full rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50"
              >
                {busy ? "저장 중…" : "매입 등록"}
              </button>
            </div>

            {detail ? (
              <div className="mt-3 rounded-lg border border-line p-3 text-[12px]">
                <div className="font-bold mb-1">방금 저장 — {detail.purchaseNo}</div>
                <div className="text-caption">
                  매입 {krw(detail.summary.purchase.amount)} · 결제·결통·반품·DC{" "}
                  {krw(detail.summary.settled.amount)}
                </div>
                <div className="font-bold mt-1">
                  매입 후 미수 {krw(detail.summary.after.amount)} ·{" "}
                  {gram(detail.summary.after.pureGram)}g
                </div>
              </div>
            ) : null}
          </aside>
        </div>

        {/* 매입관리 목록(골드펜 매입관리) */}
        <section className="mt-8 flex flex-col rounded-lg border border-line overflow-hidden">
          <GpListPage
            title={<span className="text-[15px]">매입관리</span>}
            filters={
              <>
                <select value={listSupplier} onChange={(e) => { setListSupplier(e.target.value); setListPage(0); }} className={dd} aria-label="목록 매입처">
                  <option value="">매입처 전체</option>
                  {suppliers.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name}
                    </option>
                  ))}
                </select>
                <select value={listKind} onChange={(e) => { setListKind(e.target.value as "" | GpPurchaseLineKind); setListPage(0); }} className={dd} aria-label="목록 구분">
                  <option value="">구분 전체</option>
                  {(Object.keys(GP_PURCHASE_KIND_LABEL) as GpPurchaseLineKind[]).map((k) => (
                    <option key={k} value={k}>
                      {GP_PURCHASE_KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
              </>
            }
            search={
              <>
                <input type="date" aria-label="목록 시작일" value={listFrom} onChange={(e) => { setListFrom(e.target.value); setListPage(0); }} className={dd} />
                <span className="text-caption">~</span>
                <input type="date" aria-label="목록 종료일" value={listTo} onChange={(e) => { setListTo(e.target.value); setListPage(0); }} className={dd} />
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
                      setListFrom(kstDay(-days));
                      setListTo(kstDay());
                      setListPage(0);
                    }}
                    className="h-8 px-2 rounded-md border border-line text-[12px] text-body hover:bg-surface"
                  >
                    {lbl}
                  </button>
                ))}
              </>
            }
            total={lineList?.total ?? null}
            columns={listColumns}
            rows={lineList?.rows ?? []}
            rowKey={(r) => r.lineId}
            loading={!lineList && !listError}
            error={listError}
            empty="기간 안에 매입 줄이 없습니다."
            extraSumRows={
              sums && (lineList?.rows.length ?? 0) > 0 ? (
                <>
                  {listSumRow("매입 합계", sums.purchase, "bg-emerald-50 text-emerald-800")}
                  {listSumRow("결제&반품&DC 합계", sums.settled, "bg-red-50 text-red-700")}
                  {listSumRow("매입-결제 합계", sums.net, "bg-warn/10")}
                </>
              ) : null
            }
            xlsName="매입관리"
            page={listPage}
            pages={lineList ? Math.max(1, Math.ceil(lineList.total / LIST_PAGE_SIZE)) : 0}
            onPage={setListPage}
            startNo={listPage * LIST_PAGE_SIZE + 1}
            below={
              lineList ? (
                <section className="mt-4" aria-label="총 미결">
                  <h2 className="m-0 mb-1.5 text-[14px] font-bold">
                    총 미결{" "}
                    <span className="text-[12px] font-normal text-caption">
                      {listTo ? `${listTo}까지` : "전체"} · {listSupplier ? suppliers.find((sp) => sp.id === listSupplier)?.name ?? "" : "매입처 전체"} · 매입후결제는 산 날 갚아 0
                    </span>
                  </h2>
                  <table className="border-collapse text-[13px] min-w-[480px]">
                    <thead>
                      <tr>
                        {["순금량(g)", "순금(돈)", "금액(원)"].map((h) => (
                          <th key={h} className="px-2 py-1.5 font-semibold text-[12px] text-caption bg-surface border border-line whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="font-bold">
                        <td className={`${sumTd} text-right tabular-nums`}>{gram(lineList.outstanding.pureGram)}</td>
                        <td className={`${sumTd} text-right tabular-nums`}>{(lineList.outstanding.pureGram / DON_GRAM).toFixed(2)}</td>
                        <td className={`${sumTd} text-right tabular-nums`}>{money(lineList.outstanding.amount)}</td>
                      </tr>
                    </tbody>
                  </table>
                </section>
              ) : null
            }
          />
        </section>
      </div>
    </div>
  );
}

/** 미리보기용 가격 계수 — 서버 GP_PRICING_FACTOR 와 같은 값(24K=1.0). */
const PRICING_FACTOR: Record<string, number> = {
  "24K": 1.0,
  "22K": 0.916,
  "18K": 0.75,
  "14K": 0.585,
  "10K": 0.4167,
  "999": 1.0,
  "925": 0.925,
  "900": 0.9,
};
