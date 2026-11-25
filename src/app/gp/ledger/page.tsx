"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { GP_CASH_TYPE_LABEL, GP_METAL_TYPE_ENTRY_LABEL, gram, krw, kstDateTime } from "@/lib/gp";

type CashEntry = {
  id: string;
  entryType: string;
  amount: number;
  memo: string | null;
  createdAt: string;
  runningBalance: number;
};
type CashLedger = { balance: number; hasOpening: boolean; entries: CashEntry[] };
type MetalEntry = {
  id: string;
  entryType: string;
  pureGram: number;
  memo: string | null;
  createdAt: string;
  runningBalance: number;
};
type MetalLedger = {
  metal: "GOLD" | "SILVER";
  balance: number;
  itemSum: number;
  /** 대여중(RENTED) 개체 합. 원장은 대여를 자산으로 계속 들고 있어 대조에 포함된다. */
  rentedPureGram?: number;
  difference: number;
  hasOpening: boolean;
  unconvertibleCount: number;
  entries: MetalEntry[];
};

type Tab = "CASH" | "GOLD" | "SILVER";

/** 금·은 카드 — 원장 잔액(SSOT) 옆에 개체 합 대조를 상시 병기한다(§4.1 정합성 장치). */
function MetalCard({ label, data }: { label: string; data: MetalLedger | null }) {
  const ok = data && Math.abs(data.difference) < 0.0005;
  return (
    <div className="flex-1 border border-line rounded-lg p-3">
      <div className="text-[12px] text-caption font-bold mb-1">{label} 순중량 잔액</div>
      <div className="text-[18px] font-bold tabular-nums">
        {data ? `${gram(data.balance)}g` : "—"}
      </div>
      {data ? (
        <div className="mt-1 flex items-center gap-1.5 text-[11px]">
          <span className="text-caption tabular-nums">개체 합 {gram(data.itemSum)}g</span>
          {data.rentedPureGram ? (
            <span className="text-caption tabular-nums">
              (대여중 {gram(data.rentedPureGram)}g 포함)
            </span>
          ) : null}
          {ok ? (
            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">
              일치
            </span>
          ) : (
            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 font-semibold">
              {data.difference > 0 ? "+" : ""}
              {gram(data.difference)}g · 재고조사 권장
            </span>
          )}
          {data.unconvertibleCount > 0 ? (
            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">
              환산 불가 {data.unconvertibleCount}건
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * GP 금·현금 시재(§5.4) — 상단 카드 3장(현금·금·은), 금·은 카드에 개체 합 대조 병기.
 * 행 수정·삭제 버튼 없음(반대 기입 안내). 원 단위/g 단위 표는 탭으로 분리.
 */
export default function GpLedgerPage() {
  const { token } = useBizSession();
  const [tab, setTab] = useState<Tab>("CASH");
  const [reload, setReload] = useState(0);
  const [cashData, setCashData] = useState<CashLedger | null>(null);
  const [goldData, setGoldData] = useState<MetalLedger | null>(null);
  const [silverData, setSilverData] = useState<MetalLedger | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState<"IN" | "OUT" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [cash, gold, silver] = await Promise.all([
          bizApiFetch<CashLedger>("/biz/gp/ledger/cash", { token }),
          bizApiFetch<MetalLedger>("/biz/gp/ledger/metal?metal=GOLD", { token }),
          bizApiFetch<MetalLedger>("/biz/gp/ledger/metal?metal=SILVER", { token }),
        ]);
        if (!cancelled) {
          setCashData(cash);
          setGoldData(gold);
          setSilverData(silver);
          setError(null);
        }
      } catch (e) {
        if (!cancelled)
          setError(e instanceof BizApiError ? e.message : "시재를 불러오지 못했습니다.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, reload]);

  const hasAnyOpening =
    (cashData?.hasOpening || goldData?.hasOpening || silverData?.hasOpening) ?? false;
  const loaded = cashData && goldData && silverData;

  const isCash = tab === "CASH";
  const fmt = (v: number) => (isCash ? v.toLocaleString("ko-KR") : gram(v));
  const unit = isCash ? "(원)" : "(g)";
  const valueOf = (e: CashEntry | MetalEntry) => ("amount" in e ? e.amount : e.pureGram);
  const activeEntries: (CashEntry | MetalEntry)[] =
    tab === "CASH"
      ? (cashData?.entries ?? [])
      : ((tab === "GOLD" ? goldData : silverData)?.entries ?? []);
  const sumIn = (rows: (CashEntry | MetalEntry)[]) => rows.reduce((a, e) => a + Math.max(valueOf(e), 0), 0);
  const sumOut = (rows: (CashEntry | MetalEntry)[]) => rows.reduce((a, e) => a + Math.max(-valueOf(e), 0), 0);
  const columns: Array<GpColumn<CashEntry | MetalEntry>> = [
    { key: "at", head: "일시", cell: (e) => <span className="tabular-nums text-caption">{kstDateTime(e.createdAt)}</span>, text: (e) => kstDateTime(e.createdAt) },
    {
      key: "type",
      head: "유형",
      cell: (e) => (
        <span className="font-semibold">
          {isCash ? (GP_CASH_TYPE_LABEL[e.entryType] ?? e.entryType) : (GP_METAL_TYPE_ENTRY_LABEL[e.entryType] ?? e.entryType)}
        </span>
      ),
    },
    { key: "memo", head: "적요", cell: (e) => e.memo ?? "—", text: (e) => e.memo ?? "" },
    {
      key: "in",
      head: `입고${unit}`,
      align: "r",
      cell: (e) => (valueOf(e) > 0 ? <span className="text-emerald-700 font-semibold">{fmt(valueOf(e))}</span> : ""),
      text: (e) => (valueOf(e) > 0 ? valueOf(e) : ""),
      sum: (rows) => <span className="text-emerald-700">{fmt(sumIn(rows))}</span>,
    },
    {
      key: "out",
      head: `출고${unit}`,
      align: "r",
      cell: (e) => (valueOf(e) < 0 ? <span className="text-red-600 font-semibold">{fmt(-valueOf(e))}</span> : ""),
      text: (e) => (valueOf(e) < 0 ? -valueOf(e) : ""),
      sum: (rows) => <span className="text-red-600">{fmt(sumOut(rows))}</span>,
    },
    { key: "bal", head: `잔액${unit}`, align: "r", cell: (e) => fmt(e.runningBalance), text: (e) => e.runningBalance, sum: (rows) => fmt(sumIn(rows) - sumOut(rows)) },
  ];

  return (
    <>
      <GpListPage
        title="금·현금 시재"
        filters={
          <>
            {(
              [
                ["CASH", "현금"],
                ["GOLD", "금"],
                ["SILVER", "은"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                aria-pressed={tab === key}
                className={`h-8 px-4 rounded-md border ${
                  tab === key ? "border-primary bg-primary/5 font-bold text-primary" : "border-line text-body hover:bg-surface"
                }`}
              >
                {label} 원장
              </button>
            ))}
            <span className="text-[11px] text-caption">행 수정·삭제 없음 — 틀리면 반대 기입으로 바로잡습니다</span>
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setManualOpen("IN")}
                className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold"
              >
                수동 입금
              </button>
              <button
                type="button"
                onClick={() => setManualOpen("OUT")}
                className="h-8 px-3 rounded-md bg-red-600 hover:bg-red-500 text-white font-bold"
              >
                수동 출금
              </button>
            </div>
          </>
        }
        search={
          <div className="flex-1 flex flex-col gap-2">
            {!hasAnyOpening && loaded ? (
              <div className="px-3 py-2 rounded-md bg-amber-50 text-amber-800 text-[12px]">
                개시 잔액이 아직 없습니다.{" "}
                <Link href="/gp/settings" className="font-bold underline">
                  기초 설정에서 개시 잔액을 입력
                </Link>
                하면 시재가 실제 장부와 맞기 시작합니다.
              </div>
            ) : null}
            <div className="flex gap-3">
              <div className="flex-1 border border-line rounded-lg p-3">
                <div className="text-[12px] text-caption font-bold mb-1">현금 잔액</div>
                <div className="text-[18px] font-bold tabular-nums">{cashData ? krw(cashData.balance) : "—"}</div>
              </div>
              <MetalCard label="금" data={goldData} />
              <MetalCard label="은" data={silverData} />
            </div>
          </div>
        }
        total={loaded ? activeEntries.length : null}
        columns={columns}
        rows={activeEntries}
        rowKey={(e) => e.id}
        loading={!loaded && !error}
        error={error}
        empty="기입된 행이 없습니다."
        sumLabel="입고·출고 합계"
        xlsName={`시재_${tab === "CASH" ? "현금" : tab === "GOLD" ? "금" : "은"}`}
      />

      {manualOpen ? (
        <ManualEntryModal
          token={token}
          direction={manualOpen}
          tab={tab}
          onClose={() => setManualOpen(null)}
          onDone={() => {
            setManualOpen(null);
            setReload((n) => n + 1);
          }}
        />
      ) : null}
    </>
  );
}

/** 수동 입출 — 현금 탭이면 원 단위(MANUAL_IN/OUT), 금·은 탭이면 g 단위(MANUAL). */
function ManualEntryModal({
  token,
  direction,
  tab,
  onClose,
  onDone,
}: {
  token: string;
  direction: "IN" | "OUT";
  tab: Tab;
  onClose: () => void;
  onDone: () => void;
}) {
  const [target, setTarget] = useState<Tab>(tab);
  const [value, setValue] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit() {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) {
      setError("금액/중량을 입력해 주세요.");
      return;
    }
    if (!memo.trim()) {
      setError("적요를 입력해 주세요 — 원장은 사유가 남아야 합니다.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (target === "CASH") {
        await bizApiFetch("/biz/gp/ledger/cash", {
          method: "POST",
          token,
          body: {
            entryType: direction === "IN" ? "MANUAL_IN" : "MANUAL_OUT",
            amount: Math.round(num),
            memo: memo.trim(),
          },
        });
      } else {
        await bizApiFetch("/biz/gp/ledger/metal", {
          method: "POST",
          token,
          body: { metal: target, pureGram: num, direction, memo: memo.trim() },
        });
      }
      onDone();
    } catch (e) {
      setError(e instanceof BizApiError ? e.message : "기입에 실패했습니다.");
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/30 grid place-items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" className="w-[360px] rounded-lg bg-white border border-line shadow-xl p-4 text-[13px]">
        <h2 className="font-bold text-[14px] mb-3">
          수동 {direction === "IN" ? "입금(입고)" : "출금(출고)"}
        </h2>
        <div className="flex flex-col gap-2.5">
          <div>
            <div className="text-[12px] font-semibold text-body">대상</div>
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value as Tab)}
              className="h-8 px-2 rounded-md border border-line bg-white w-full"
            >
              <option value="CASH">현금(원)</option>
              <option value="GOLD">금 순중량(g)</option>
              <option value="SILVER">은 순중량(g)</option>
            </select>
          </div>
          <div>
            <div className="text-[12px] font-semibold text-body">
              {target === "CASH" ? "금액(원)" : "순중량(g)"}
            </div>
            <input
              type="number"
              min="0"
              step={target === "CASH" ? "1" : "0.001"}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="h-8 px-2 rounded-md border border-line bg-white w-full text-right tabular-nums"
              autoFocus
            />
          </div>
          <div>
            <div className="text-[12px] font-semibold text-body">적요(필수)</div>
            <input
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="예: 자투리 금 매입"
              className="h-8 px-2 rounded-md border border-line bg-white w-full"
            />
          </div>
          {error ? <div className="text-red-600 text-[12px] font-semibold">{error}</div> : null}
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy}
              className={`h-8 px-4 rounded-md text-white font-bold disabled:opacity-50 ${
                direction === "IN"
                  ? "bg-emerald-600 hover:bg-emerald-500"
                  : "bg-red-600 hover:bg-red-500"
              }`}
            >
              {busy ? "기입 중…" : "기입"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
