"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { VoucherField, VoucherHead } from "@/components/gp/frame/VoucherHead";
import { useSearchParams } from "next/navigation";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { CustomerPicker } from "@/components/gp/CustomerPicker";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { gram, krw, type GpItemDetail, type GpMetalType, type GpStaffRow } from "@/lib/gp";
import { useGpView } from "@/lib/gpView";
import { WholesaleSaleForm } from "@/components/gp/WholesaleSaleForm";

const CARD_COMPANIES = ["BC", "KB", "신한", "삼성", "현대", "롯데", "하나", "NH", "기타"];

type SaleLine =
  | {
      kind: "item";
      gpItemId: string;
      serial: string;
      name: string;
      pureGram: number | null;
      acquiredLaborFee: number | null;
      salePrice: string;
      /** 소매: 소비자가(TAG가)·할인% — 넣으면 판매가를 다시 계산한다(판매가는 직접 고칠 수 있음). */
      tagPrice?: string;
      discountPct?: string;
    }
  | {
      kind: "free";
      freeName: string;
      freeMetal: GpMetalType | "";
      freePureGram: string;
      salePrice: string;
      /** 소매: 소비자가(TAG가)·할인% — 넣으면 판매가를 다시 계산한다(판매가는 직접 고칠 수 있음). */
      tagPrice?: string;
      discountPct?: string;
    };

type SaleResult = { id: string; saleNo: number; totalAmount: number };

/**
 * 소비자가에 할인율을 적용한 받을금액(원 단위 반올림). 소비자가가 비면 계산하지 않는다.
 * @param tag 소비자가 입력값
 * @param pct 할인율 입력값(%)
 * @returns 판매가 글자, 계산 못 하면 null
 */
function discounted(tag: string | undefined, pct: string | undefined): string | null {
  const t = Number(tag);
  if (!tag || !Number.isFinite(t) || t <= 0) return null;
  const p = Math.min(100, Math.max(0, Number(pct) || 0));
  return String(Math.round((t * (100 - p)) / 100));
}

/**
 * 소매 줄 칸(소비자가·할인%)을 요청 본문으로 — 비었으면 보내지 않는다.
 * @param l 판매 줄
 * @returns 요청에 덧붙일 칸
 */
function retailLineFields(l: { tagPrice?: string; discountPct?: string }): {
  tagPrice?: number;
  discountPct?: number;
} {
  const t = Number(l.tagPrice);
  const p = Number(l.discountPct);
  return {
    ...(l.tagPrice && Number.isFinite(t) && t > 0 ? { tagPrice: Math.round(t) } : {}),
    ...(l.discountPct && Number.isFinite(p) && p > 0 ? { discountPct: Math.round(p * 100) / 100 } : {}),
  };
}

/**
 * GP 판매 등록(§5.3) — 스캔/시리얼 입력 상주 → 개체 라인 적재, 비개체 라인 보조.
 * 결제 3칸 분할, 라인 합=결제 합 검증, Ctrl+Enter 저장(한 트랜잭션).
 */
/** 판매가 프리필 — 시세연동가 우선, 없으면 고정 TAG가, 둘 다 없으면 빈 칸. */
function tagPriceOf(item: GpItemDetail): string {
  if (item.tagPriceSource === "SPOT" && item.linkedTagPrice != null) {
    return String(item.linkedTagPrice);
  }
  return item.tagPrice != null ? String(item.tagPrice) : "";
}

export default function GpSalesNewPage() {
  return (
    <Suspense fallback={null}>
      <GpSalesNewSwitch />
    </Suspense>
  );
}

/**
 * 도매 화면이면 「도매 판매(거래처) | 현금 판매」 두 갈래, 소매 화면은 지금 판매 등록 그대로(11-20 4단계).
 * 주소의 kind=CASH 또는 customerId(소매 주문·고객 상세에서 옴)면 현금 판매 쪽으로 연다.
 * @returns 판매 등록 화면
 */
function GpSalesNewSwitch() {
  const { token, account } = useBizSession();
  const { view } = useGpView(account.gpMode);
  const sp = useSearchParams();
  const [kind, setKind] = useState<"WHOLESALE" | "CASH">(
    sp.get("kind") === "CASH" || sp.get("customerId") ? "CASH" : "WHOLESALE",
  );
  if (view === "R") return <GpSalesNewInner />;
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 pt-2 flex gap-1 bg-white" role="tablist" aria-label="판매 종류">
        {(
          [
            ["WHOLESALE", "도매 판매(거래처)"],
            ["CASH", "현금 판매(거래처 없이)"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => setKind(k)}
            className={`h-8 px-4 rounded-t-md border border-b-0 text-[13px] ${kind === k ? "border-line bg-white font-bold text-primary" : "border-transparent text-body hover:bg-surface"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {kind === "WHOLESALE" ? (
        <WholesaleSaleForm token={token} presetSupplierId={sp.get("supplierId")} presetSerial={sp.get("serial")} />
      ) : (
        <GpSalesNewInner />
      )}
    </div>
  );
}

/**
 * 판매 등록 본문 — 주소의 customerId(고금 매입 뒤 "이 손님 판매 등록", 주문·고객 상세의 「판매등록」)로 고객을 미리 고르고,
 * serial 이 있으면 그 재고를 한 줄 담는다.
 * @returns 판매 등록 화면
 */
function GpSalesNewInner() {
  const { token, account } = useBizSession();
  const sp = useSearchParams();
  const presetCustomerId = sp.get("customerId");
  const presetSerial = sp.get("serial");
  const { view } = useGpView(account.gpMode);
  // 소매: 고객을 고르면 받은 돈 ≤ 판매 합(차액 = 고객잔금), 고금·기타·포인트·카드사·판매 직원 칸이 열린다.
  const [customer, setCustomer] = useState<{ id: string; name: string } | null>(null);
  const [prevBalance, setPrevBalance] = useState<number | null>(null);
  const [gold, setGold] = useState("");
  const [etc, setEtc] = useState("");
  const [point, setPoint] = useState("");
  const [cardCompany, setCardCompany] = useState("");
  const [sellerStaffId, setSellerStaffId] = useState("");
  const [staff, setStaff] = useState<GpStaffRow[]>([]);
  const retail = customer !== null;
  const presetDone = useRef(false);

  useEffect(() => {
    if (!presetCustomerId || presetDone.current) return;
    presetDone.current = true;
    void bizApiFetch<{ id: string; name: string }>(`/biz/gp/customers/${encodeURIComponent(presetCustomerId)}`, { token })
      .then((c) => setCustomer({ id: c.id, name: c.name }))
      .catch(() => {
        // 못 찾으면 직원이 직접 고른다.
      });
  }, [presetCustomerId, token]);

  useEffect(() => {
    if (view !== "R") return;
    let cancelled = false;
    void bizApiFetch<{ staff: GpStaffRow[] }>("/biz/gp/staff", { token })
      .then((r) => {
        if (!cancelled) setStaff(r.staff);
      })
      .catch(() => {
        // 판매 직원 목록이 비어도 판매는 된다.
      });
    return () => {
      cancelled = true;
    };
  }, [token, view]);

  useEffect(() => {
    if (!customer) return;
    let cancelled = false;
    void bizApiFetch<{ balance: number }>(`/biz/gp/customer-balances/${customer.id}`, { token })
      .then((r) => {
        if (!cancelled) setPrevBalance(r.balance);
      })
      .catch(() => {
        if (!cancelled) setPrevBalance(null);
      });
    return () => {
      cancelled = true;
    };
  }, [token, customer]);

  const [lines, setLines] = useState<SaleLine[]>([]);
  const [scanValue, setScanValue] = useState("");
  const [scanError, setScanError] = useState<string | null>(null);
  const [cash, setCash] = useState("");
  const [transfer, setTransfer] = useState("");
  const [card, setCard] = useState("");
  const [buyerMemo, setBuyerMemo] = useState("");
  const [freeOpen, setFreeOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [lastSale, setLastSale] = useState<SaleResult | null>(null);

  const scanRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    scanRef.current?.focus();
  }, []);

  const linesTotal = lines.reduce((sum, l) => sum + (Number(l.salePrice) || 0), 0);
  const paidTotal =
    (Number(cash) || 0) +
    (Number(transfer) || 0) +
    (Number(card) || 0) +
    (retail ? (Number(gold) || 0) + (Number(etc) || 0) + (Number(point) || 0) : 0);
  // 고객 없는 판매: 결제 합 = 판매 합(기존 규칙). 고객 판매: 결제 합 ≤ 판매 합, 차액은 고객잔금.
  const balanced = linesTotal > 0 && (retail ? paidTotal <= linesTotal : linesTotal === paidTotal);
  const unpaid = retail ? linesTotal - paidTotal : 0;

  const addBySerial = useCallback(
    async (serialRaw: string) => {
      const serial = serialRaw.trim();
      if (!serial) return;
      setScanError(null);
      try {
        const item = await bizApiFetch<GpItemDetail>(
          `/biz/gp/items/${encodeURIComponent(serial)}`,
          { token },
        );
        if (item.status !== "IN_STOCK") {
          setScanError(`${serial} 은 재고 상태가 아닙니다(${item.status}).`);
          return;
        }
        setLines((prev) => {
          if (prev.some((l) => l.kind === "item" && l.gpItemId === item.id)) {
            setScanError(`${serial} 은 이미 담겨 있습니다.`);
            return prev;
          }
          return [
            ...prev,
            {
              kind: "item",
              gpItemId: item.id,
              serial: item.serial,
              name: item.productName,
              pureGram: item.pureGram,
              acquiredLaborFee: item.acquiredLaborFee,
              // §8.4 — 소비자가(TAG가) 프리필(수정 가능). 시세연동가가 서면 그쪽이 우선이고,
              // 중량·공임이 없어 계산이 안 될 때만 고정가로 떨어진다.
              salePrice: tagPriceOf(item),
              tagPrice: tagPriceOf(item),
            },
          ];
        });
      } catch (error) {
        setScanError(
          error instanceof BizApiError ? error.message : "개체를 찾지 못했습니다.",
        );
      } finally {
        setScanValue("");
        scanRef.current?.focus();
      }
    },
    [token],
  );

  const presetSerialDone = useRef(false);
  useEffect(() => {
    if (!presetSerial || presetSerialDone.current) return;
    presetSerialDone.current = true;
    void addBySerial(presetSerial);
  }, [presetSerial, addBySerial]);

  /** 이 화면의 한 번의 「등록」에 대한 멱등 키 — 성공하면 새로 뽑는다. */
  const submitKeyRef = useRef<string>(crypto.randomUUID());

  const submit = useCallback(async () => {
    if (!balanced || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const sale = await bizApiFetch<SaleResult>("/biz/gp/sales", {
        method: "POST",
        token,
        // 더블탭이 판매·현금·금 원장을 각각 두 벌 남긴다 — 개체 라인은 IN_STOCK 조건부
        // UPDATE 가 막지만 비개체 라인에는 그 앵커가 없다. 이 화면에서 한 번 만든 키를
        // 재시도에도 그대로 써서 서버가 같은 요청임을 알아보게 한다.
        idempotencyKey: submitKeyRef.current,
        body: {
          lines: lines.map((l) =>
            l.kind === "item"
              ? { gpItemId: l.gpItemId, salePrice: Number(l.salePrice) || 0, ...retailLineFields(l) }
              : {
                  freeName: l.freeName,
                  ...(l.freeMetal && Number(l.freePureGram) > 0
                    ? { freeMetal: l.freeMetal, freePureGram: Number(l.freePureGram) }
                    : {}),
                  salePrice: Number(l.salePrice) || 0,
                  ...retailLineFields(l),
                },
          ),
          cashAmount: Number(cash) || 0,
          transferAmount: Number(transfer) || 0,
          cardAmount: Number(card) || 0,
          ...(buyerMemo.trim() ? { buyerMemo: buyerMemo.trim() } : {}),
          ...(customer
            ? {
                customerId: customer.id,
                goldAmount: Number(gold) || 0,
                etcAmount: Number(etc) || 0,
                pointAmount: Number(point) || 0,
                ...(cardCompany ? { cardCompany } : {}),
                ...(sellerStaffId ? { sellerStaffId } : {}),
              }
            : {}),
        },
      });
      setLastSale(sale);
      // 다음 판매가 방금 응답으로 replay 되지 않도록 성공 직후 키를 새로 뽑는다.
      submitKeyRef.current = crypto.randomUUID();
      setLines([]);
      setCash("");
      setTransfer("");
      setCard("");
      setBuyerMemo("");
      setGold("");
      setEtc("");
      setPoint("");
      setCardCompany("");
      setCustomer(null);
      setPrevBalance(null);
      scanRef.current?.focus();
    } catch (error) {
      setSubmitError(error instanceof BizApiError ? error.message : "판매 등록에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
  }, [
    balanced,
    submitting,
    lines,
    cash,
    transfer,
    card,
    buyerMemo,
    token,
    customer,
    gold,
    etc,
    point,
    cardCompany,
    sellerStaffId,
  ]);

  /** Ctrl+Enter 저장(§5.3). */
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        void submit();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [submit]);

  const th = "px-2 py-1.5 text-left font-bold text-[12px] text-caption whitespace-nowrap";
  const td = "px-2 py-1.5 whitespace-nowrap";
  const numInput = "h-8 w-32 px-2 rounded-md border border-line bg-white text-right tabular-nums";

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 pt-3 pb-3 border-b border-line bg-white flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight m-0">판매 등록</h1>
          {lastSale ? (
            <span className="text-emerald-700 text-[12px] font-semibold">
              판매 #{lastSale.saleNo} 저장됨 · {krw(lastSale.totalAmount)}
            </span>
          ) : null}
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFreeOpen((v) => !v)}
              className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface"
            >
              비개체 라인 추가
            </button>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!balanced || submitting}
              className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50"
              title="Ctrl+Enter"
            >
              {submitting ? "저장 중…" : "저장 (Ctrl+Enter)"}
            </button>
          </div>
        </div>

        <VoucherHead>
          <VoucherField label="개체 스캔" htmlFor="sale-scan" span="wide">
            <input
              id="sale-scan"
              ref={scanRef}
              value={scanValue}
              onChange={(e) => setScanValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void addBySerial(scanValue);
              }}
              placeholder="라벨 스캔 또는 시리얼 입력 후 Enter"
              className="h-9 w-full max-w-[420px] px-3 rounded border border-primary/50 focus:border-primary bg-white font-mono text-[14px]"
            />
            {scanError ? (
              <span role="alert" className="text-danger text-[12px]">
                {scanError}
              </span>
            ) : null}
          </VoucherField>
          <VoucherField label="판매일">
            <span className="text-[13px] tabular-nums">
              {new Date().toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" })}
              <span className="ml-1.5 text-caption text-[12px]">저장 시각으로 기록</span>
            </span>
          </VoucherField>
          <VoucherField label="판매 라인">
            <span className="text-[13px] tabular-nums">
              {lines.length}줄 · <b>{krw(linesTotal)}</b>
            </span>
          </VoucherField>
          <VoucherField label="고객 메모" htmlFor="sale-memo" span="wide">
            <input
              id="sale-memo"
              value={buyerMemo}
              onChange={(e) => setBuyerMemo(e.target.value)}
              className="h-8 w-full px-2 rounded border border-line bg-white"
              placeholder="선택"
            />
          </VoucherField>
          {view === "R" ? (
            <>
              <VoucherField label="고객" span="wide">
                <div className="w-full max-w-80">
                  <CustomerPicker
                    token={token}
                    value={customer}
                    onChange={(c) => {
                      setCustomer(c);
                      setPrevBalance(null);
                    }}
                  />
                </div>
              </VoucherField>
              <VoucherField label="판매 직원">
                <select
                  value={sellerStaffId}
                  onChange={(e) => setSellerStaffId(e.target.value)}
                  className="h-8 px-2 rounded-md border border-line bg-white"
                  disabled={!retail}
                >
                  <option value="">—</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </VoucherField>
              <VoucherField label="잔금" span="full">
                {retail ? (
                  <div className="text-[12px] tabular-nums">
                    <div>
                      이전잔금 <b>{prevBalance === null ? "…" : krw(prevBalance)}</b>
                    </div>
                    {prevBalance !== null && prevBalance < 0 ? (
                      <div className="text-primary font-semibold max-w-[260px] whitespace-normal">
                        미리 받은 돈 {krw(-prevBalance)}이 있습니다(고금 매입 교환 포함). 잔금에서 저절로 빠지니 고금 칸에 또 적지 마세요.
                      </div>
                    ) : null}
                    <div>
                      최종잔금{" "}
                      <b className={unpaid + (prevBalance ?? 0) > 0 ? "text-red-600" : ""}>
                        {prevBalance === null ? "…" : krw((prevBalance ?? 0) + unpaid)}
                      </b>
                    </div>
                    {prevBalance !== null && prevBalance < 0 && linesTotal > 0 && prevBalance + unpaid < 0 ? (
                      <div className="mt-1 p-1.5 rounded border border-amber-400 bg-amber-50 text-amber-900 font-semibold max-w-[300px] whitespace-normal">
                        이대로 저장하면 미리 받은 돈 {krw(-(prevBalance + unpaid))}이 손님 몫으로 남습니다. 이번에 받을 돈은{" "}
                        {krw(Math.max(0, linesTotal + prevBalance))}입니다.
                        <button
                          type="button"
                          onClick={() => {
                            setCash(String(Math.max(0, linesTotal + prevBalance)));
                            setTransfer("");
                            setCard("");
                            setGold("");
                            setEtc("");
                            setPoint("");
                          }}
                          className="ml-1 h-6 px-2 rounded border border-amber-500 bg-white hover:bg-amber-100 text-[11px]"
                        >
                          받을 돈만 현금으로
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <span className="text-caption text-[12px]">
                    고객을 고르지 않으면 지금처럼 결제 합 = 판매 합으로 저장합니다.
                  </span>
                )}
              </VoucherField>
            </>
          ) : null}
        </VoucherHead>

        {freeOpen ? <FreeLineForm onAdd={(l) => setLines((prev) => [...prev, l])} /> : null}
      </div>

      <div className="flex-1 overflow-auto bg-white">
        {lines.length === 0 ? (
          <div className="p-10 text-center text-caption">
            스캔한 개체가 여기에 쌓입니다. 판매가를 입력하고 결제를 나눠 적은 뒤 저장하세요.
          </div>
        ) : (
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white shadow-[0_1px_0_0_var(--color-line)]">
              <tr>
                <th className={th}>No</th>
                <th className={th}>시리얼/품명</th>
                <th className={`${th} text-right`}>순중량(g)</th>
                <th className={`${th} text-right`}>매입공임(참고)</th>
                {retail ? (
                  <>
                    <th className={`${th} text-right`}>소비자가(TAG)</th>
                    <th className={`${th} text-right`}>할인%</th>
                  </>
                ) : null}
                <th className={`${th} text-right`}>{retail ? "받을금액(원)" : "판매가(원)"}</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, i) => (
                <tr key={i} className="border-b border-line/70">
                  <td className={`${td} text-right tabular-nums`}>{i + 1}</td>
                  <td className={td}>
                    {line.kind === "item" ? (
                      <>
                        <span className="font-mono text-[12px]">{line.serial}</span>{" "}
                        <span className="font-semibold">{line.name}</span>
                      </>
                    ) : (
                      <span className="font-semibold">
                        {line.freeName} <span className="text-caption text-[11px]">(비개체)</span>
                      </span>
                    )}
                  </td>
                  <td className={`${td} text-right tabular-nums`}>
                    {line.kind === "item"
                      ? gram(line.pureGram)
                      : line.freePureGram
                        ? gram(Number(line.freePureGram))
                        : "—"}
                  </td>
                  <td className={`${td} text-right tabular-nums text-caption`}>
                    {line.kind === "item" ? krw(line.acquiredLaborFee) : "—"}
                  </td>
                  {retail ? (
                    <>
                      <td className={`${td} text-right`}>
                        <input
                          type="number"
                          min="0"
                          aria-label={`${i + 1}번 소비자가`}
                          value={line.tagPrice ?? ""}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, j) =>
                                j === i
                                  ? { ...l, tagPrice: e.target.value, salePrice: discounted(e.target.value, l.discountPct) ?? l.salePrice }
                                  : l,
                              ),
                            )
                          }
                          className={numInput}
                          placeholder="0"
                        />
                      </td>
                      <td className={`${td} text-right`}>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          aria-label={`${i + 1}번 할인율`}
                          value={line.discountPct ?? ""}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((l, j) =>
                                j === i
                                  ? { ...l, discountPct: e.target.value, salePrice: discounted(l.tagPrice, e.target.value) ?? l.salePrice }
                                  : l,
                              ),
                            )
                          }
                          className="h-8 w-20 px-2 rounded-md border border-line bg-white text-right tabular-nums"
                          placeholder="0"
                        />
                      </td>
                    </>
                  ) : null}
                  <td className={`${td} text-right`}>
                    <input
                      type="number"
                      min="0"
                      value={line.salePrice}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l, j) => (j === i ? { ...l, salePrice: e.target.value } : l)),
                        )
                      }
                      className={numInput}
                      placeholder="0"
                    />
                  </td>
                  <td className={td}>
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, j) => j !== i))}
                      className="text-caption hover:text-red-600 px-1"
                      title="라인 제거"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {submitError ? (
          <div className="px-4 py-2 text-red-600 text-[12px] font-semibold">{submitError}</div>
        ) : null}
      </div>

      {/* 하단 고정 — 결제 분할 + 합계 검증 */}
      <div className="gp-sumbar shrink-0 px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line bg-surface">
        <label className="flex items-center gap-1.5">
          <span className="text-[12px] font-semibold">현금</span>
          <input type="number" min="0" value={cash} onChange={(e) => setCash(e.target.value)} className={numInput} placeholder="0" />
        </label>
        <label className="flex items-center gap-1.5">
          <span className="text-[12px] font-semibold">이체</span>
          <input type="number" min="0" value={transfer} onChange={(e) => setTransfer(e.target.value)} className={numInput} placeholder="0" />
        </label>
        <label className="flex items-center gap-1.5">
          <span className="text-[12px] font-semibold">카드</span>
          <input type="number" min="0" value={card} onChange={(e) => setCard(e.target.value)} className={numInput} placeholder="0" />
        </label>
        {retail ? (
          <>
            <select
              aria-label="카드사"
              value={cardCompany}
              onChange={(e) => setCardCompany(e.target.value)}
              className="h-8 px-1 rounded-md border border-line bg-white"
            >
              <option value="">카드사</option>
              {CARD_COMPANIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {(
              [
                ["고금", gold, setGold],
                ["기타", etc, setEtc],
                ["포인트", point, setPoint],
              ] as const
            ).map(([label, value, set]) => (
              <label key={label} className="flex items-center gap-1.5">
                <span className="text-[12px] font-semibold">{label}</span>
                <input
                  type="number"
                  min="0"
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  className="h-8 w-24 px-2 rounded-md border border-line bg-white text-right tabular-nums"
                  placeholder="0"
                />
              </label>
            ))}
          </>
        ) : null}
        <div className="ml-auto text-right shrink-0">
          <div className="tabular-nums font-bold text-[14px]">{krw(linesTotal)}</div>
          <div
            className={`text-[11px] font-semibold ${
              linesTotal === 0 ? "text-caption" : balanced ? "text-emerald-700" : "text-red-600"
            }`}
          >
            {linesTotal === 0
              ? "라인 없음"
              : retail
                ? balanced
                  ? unpaid > 0
                    ? `받은 ${krw(paidTotal)} · 잔금 ${krw(unpaid)}`
                    : "전액 받음"
                  : `받은 돈 ${krw(paidTotal)} — 판매 합 초과`
                : balanced
                  ? "결제 합 일치"
                  : `결제 합 ${krw(paidTotal)} — 불일치`}
          </div>
        </div>
      </div>
    </div>
  );
}

/** 비개체 판매 입력(자투리 금·주문제작 등) — 순중량을 적으면 금 원장에 출고로 잡힌다. */
function FreeLineForm({ onAdd }: { onAdd: (line: SaleLine) => void }) {
  const [name, setName] = useState("");
  const [metal, setMetal] = useState<GpMetalType | "">("");
  const [pureGram, setPureGram] = useState("");

  return (
    <div className="mt-2 flex items-center gap-2 text-[13px]">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="품명(예: 자투리 금)"
        className="h-8 w-52 px-2 rounded-md border border-line bg-white"
      />
      <select
        value={metal}
        onChange={(e) => setMetal(e.target.value as GpMetalType | "")}
        className="h-8 px-2 rounded-md border border-line bg-white"
      >
        <option value="">재질 없음</option>
        <option value="GOLD">금</option>
        <option value="SILVER">은</option>
      </select>
      <input
        type="number"
        step="0.001"
        min="0"
        value={pureGram}
        onChange={(e) => setPureGram(e.target.value)}
        placeholder="순중량(g, 선택)"
        className="h-8 w-32 px-2 rounded-md border border-line bg-white text-right tabular-nums"
        disabled={!metal}
      />
      <button
        type="button"
        disabled={!name.trim()}
        onClick={() => {
          onAdd({
            kind: "free",
            freeName: name.trim(),
            freeMetal: metal,
            freePureGram: pureGram,
            salePrice: "",
          });
          setName("");
          setMetal("");
          setPureGram("");
        }}
        className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50"
      >
        라인 추가
      </button>
      <span className="text-caption text-[11px]">순중량을 적으면 금 원장에 출고로 잡힙니다</span>
    </div>
  );
}
