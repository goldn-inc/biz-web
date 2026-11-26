"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { GP_CASH_TYPE_LABEL, GP_METAL_TYPE_ENTRY_LABEL, GP_PURITY_CODES, gram, krw, type GpSupplier } from "@/lib/gp";

type Tab = "CASH" | "GOLD" | "SILVER";
type CashLedger = { balance: number; hasOpening: boolean };
type MetalLedger = {
  metal: "GOLD" | "SILVER";
  balance: number;
  itemSum: number;
  /** 대여중(RENTED) 개체 합. 원장은 대여를 자산으로 계속 들고 있어 대조에 포함된다. */
  rentedPureGram?: number;
  difference: number;
  hasOpening: boolean;
  unconvertibleCount: number;
};

/** 금&현금 목록 한 줄(GET /biz/gp/ledger/entries). 분류 없는 자동 줄은 tagId 가 null, 통장은 시재. */
type LedgerRow = {
  key: string;
  tagId: string | null;
  cashEntryId: string | null;
  metalEntryId: string | null;
  bookedOn: string;
  io: "IN" | "OUT";
  entryType: string;
  bankCode: string;
  accountCode: string | null;
  supplierName: string | null;
  memo: string | null;
  metal: "GOLD" | "SILVER" | null;
  materialCode: string | null;
  gram: number | null;
  pureGram: number;
  qty: number | null;
  unitPrice: number | null;
  supplyKrw: number;
  vatKrw: number;
  amountKrw: number;
  canceled: boolean;
  /** 금&현금 등록 창으로 넣은 줄만 취소할 수 있다(자동 줄은 원래 화면에서). */
  cancelable: boolean;
};
type LedgerSum = { krw: number; pureGram: number };
type LedgerPage = {
  rows: LedgerRow[];
  total: number;
  page: number;
  pageSize: number;
  sums: { in: LedgerSum; out: LedgerSum; net: LedgerSum };
};
type BoardRow = {
  kind: "CASH" | "METAL";
  bankCode: string | null;
  metal: "GOLD" | "SILVER" | null;
  materialCode: string | null;
  prev: number;
  in: number;
  out: number;
  today: number;
};
type CodeKinds = { kinds: Array<{ kind: string; rows: Array<{ code: string; label: string | null; isActive: boolean }> }> };

const PAGE_SIZE = 50;

type BulkField = "bookedOn" | "supplierId" | "bankCode" | "incomeAccount" | "expenseAccount";
/** 일괄 변경 창 문장의 목적어(조사 포함). */
const BULK_OBJECT: Record<BulkField, string> = {
  bookedOn: "등록일을",
  supplierId: "거래처를",
  bankCode: "통장을",
  incomeAccount: "입고계정을",
  expenseAccount: "출고계정을",
};
/** 일괄 변경 다섯(계획 7-6). 원장(돈·중량)은 그대로, 분류만 바뀐다. */
const BULK_FIELDS: ReadonlyArray<readonly [BulkField, string]> = [
  ["bookedOn", "등록일 변경"],
  ["supplierId", "거래처 변경"],
  ["bankCode", "통장 변경"],
  ["incomeAccount", "입고계정 변경"],
  ["expenseAccount", "출고계정 변경"],
];
const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";
const td = "px-2 py-1.5 border border-line whitespace-nowrap";

/**
 * KST 날짜 글자(YYYY-MM-DD).
 * @param offsetDays 오늘에서 더할 날 수(음수면 앞날)
 * @returns KST 날짜
 */
function kstDay(offsetDays = 0): string {
  return new Date(Date.now() + 9 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/**
 * 원장 종류의 한글 이름 — 계정이 비어 있는 자동 줄의 계정 칸에 쓴다.
 * @param row 목록 줄
 * @returns 한글 이름
 */
function typeLabel(row: LedgerRow): string {
  return row.cashEntryId
    ? (GP_CASH_TYPE_LABEL[row.entryType] ?? row.entryType)
    : (GP_METAL_TYPE_ENTRY_LABEL[row.entryType] ?? row.entryType);
}

/**
 * 재질 칸 글자. 금속 줄인데 재질을 모르면 「금 미지정」·「은 미지정」.
 * @param materialCode 재질 코드
 * @param metal 금속
 * @returns 표시 글자(현금만 있는 줄은 빈 글자)
 */
function materialLabel(materialCode: string | null, metal: "GOLD" | "SILVER" | null): string {
  if (materialCode) return materialCode;
  if (!metal) return "";
  return metal === "GOLD" ? "금 미지정" : "은 미지정";
}

/** 금·은 카드 — 원장 잔액(SSOT) 옆에 개체 합 대조를 상시 병기한다(§4.1 정합성 장치). */
function MetalCard({ label, data }: { label: string; data: MetalLedger | null }) {
  const ok = data && Math.abs(data.difference) < 0.0005;
  return (
    <div className="flex-1 border border-line rounded-lg px-3 py-2">
      <div className="text-[12px] text-caption font-bold">{label} 순중량 잔액</div>
      <div className="text-[16px] font-bold tabular-nums">{data ? `${gram(data.balance)}g` : "—"}</div>
      {data ? (
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
          <span className="text-caption tabular-nums">개체 합 {gram(data.itemSum)}g</span>
          {data.rentedPureGram ? (
            <span className="text-caption tabular-nums">(대여중 {gram(data.rentedPureGram)}g 포함)</span>
          ) : null}
          {ok ? (
            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">일치</span>
          ) : (
            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 font-semibold">
              {data.difference > 0 ? "+" : ""}
              {gram(data.difference)}g · 재고조사 권장
            </span>
          )}
          {data.unconvertibleCount > 0 ? (
            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">환산 불가 {data.unconvertibleCount}건</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * 시재 표(계획 D21) — 통장별 원, 재질별 순금 g 의 전일·당일 입고·당일 출고·당일 잔액.
 * @param props 기준일·표 줄·기준일 바꾸기
 * @returns 목록 아래 요약 표
 */
function LedgerBoard({ day, rows, onDay }: { day: string; rows: BoardRow[] | null; onDay: (d: string) => void }) {
  const fmt = (r: BoardRow, v: number) => (r.kind === "CASH" ? v.toLocaleString("ko-KR") : gram(v));
  return (
    <section className="mt-4" aria-label="시재 표">
      <div className="flex items-center gap-2 mb-1.5">
        <h2 className="m-0 text-[14px] font-bold">시재</h2>
        <input type="date" aria-label="시재 기준일" value={day} onChange={(e) => onDay(e.target.value)} className={dd} />
        <span className="text-[11px] text-caption">
          현금은 원, 금속은 순금 g. 금&현금으로 넣은 금은 개체가 없어 위 카드의 개체 합 차이에 그대로 남습니다.
        </span>
      </div>
      <table className="border-collapse text-[13px] min-w-[720px]">
        <thead>
          <tr>
            {["통장 및 재질 구분", "전일", "당일 입고", "당일 출고", "당일 잔액"].map((h) => (
              <th key={h} className="px-2 py-1.5 font-semibold text-[12px] text-caption bg-surface border border-line whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows === null ? (
            <tr>
              <td colSpan={5} className={`${td} text-center text-caption py-4`}>
                불러오는 중…
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={5} className={`${td} text-center text-caption py-4`}>
                기입된 줄이 없습니다.
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr key={`${r.kind}-${r.bankCode ?? ""}-${r.metal ?? ""}-${r.materialCode ?? ""}`}>
                <td className={`${td} font-semibold`}>
                  {r.kind === "CASH" ? `통장 ${r.bankCode}` : `${r.metal === "GOLD" ? "금" : "은"} ${r.materialCode ?? "미지정"}`}
                </td>
                <td className={`${td} text-right tabular-nums`}>{fmt(r, r.prev)}</td>
                <td className={`${td} text-right tabular-nums text-emerald-700`}>{fmt(r, r.in)}</td>
                <td className={`${td} text-right tabular-nums text-red-600`}>{fmt(r, r.out)}</td>
                <td className={`${td} text-right tabular-nums font-bold`}>{fmt(r, r.today)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </section>
  );
}

/**
 * GP 금&현금(골드펜 금&현금) — 현금·금속 원장을 한 목록으로, 거르개·합계 3줄(입고·출고·입고−출고)·시재 표.
 * 원장은 고치지 않는다(틀리면 반대 기입). 위 카드는 원장 잔액과 개체 합 대조.
 * @returns 금&현금 화면
 */
export default function GpLedgerPage() {
  const { token } = useBizSession();
  const [reload, setReload] = useState(0);
  const [from, setFrom] = useState(() => kstDay(-30));
  const [to, setTo] = useState(() => kstDay());
  const [io, setIo] = useState<"" | "IN" | "OUT">("");
  const [bank, setBank] = useState("");
  const [account, setAccount] = useState("");
  const [material, setMaterial] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<LedgerPage | null>(null);
  const [day, setDay] = useState(() => kstDay());
  const [board, setBoard] = useState<BoardRow[] | null>(null);
  const [codes, setCodes] = useState<CodeKinds["kinds"]>([]);
  const [cashData, setCashData] = useState<CashLedger | null>(null);
  const [goldData, setGoldData] = useState<MetalLedger | null>(null);
  const [silverData, setSilverData] = useState<MetalLedger | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState<"IN" | "OUT" | null>(null);
  const [cancelTarget, setCancelTarget] = useState<LedgerRow | null>(null);
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const [bulkField, setBulkField] = useState<BulkField | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<GpSupplier[]>([]);

  useEffect(() => {
    let cancelled = false;
    void bizApiFetch<CodeKinds>("/biz/gp/codes", { token })
      .then((r) => {
        if (!cancelled) setCodes(r.kinds);
      })
      .catch(() => undefined);
    void bizApiFetch<{ suppliers: GpSupplier[] }>("/biz/gp/suppliers", { token })
      .then((r) => {
        if (!cancelled) setSuppliers(r.suppliers);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      bizApiFetch<CashLedger>("/biz/gp/ledger/cash?from=2100-01-01&to=2100-01-01", { token }),
      bizApiFetch<MetalLedger>("/biz/gp/ledger/metal?metal=GOLD&from=2100-01-01&to=2100-01-01", { token }),
      bizApiFetch<MetalLedger>("/biz/gp/ledger/metal?metal=SILVER&from=2100-01-01&to=2100-01-01", { token }),
    ])
      .then(([cash, gold, silver]) => {
        if (cancelled) return;
        setCashData(cash);
        setGoldData(gold);
        setSilverData(silver);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [token, reload]);

  useEffect(() => {
    let cancelled = false;
    const q = new URLSearchParams({ page: String(page + 1), pageSize: String(PAGE_SIZE) });
    if (from) q.set("from", from);
    if (to) q.set("to", to);
    if (io) q.set("io", io);
    if (bank) q.set("bankCode", bank);
    if (account) q.set("accountCode", account);
    if (material) q.set("material", material);
    void bizApiFetch<LedgerPage>(`/biz/gp/ledger/entries?${q.toString()}`, { token })
      .then((r) => {
        if (cancelled) return;
        setData(r);
        setChecked(new Set());
        setError(null);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof BizApiError ? e.message : "금&현금 목록을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, reload, from, to, io, bank, account, material, page]);

  useEffect(() => {
    let cancelled = false;
    void bizApiFetch<{ day: string; rows: BoardRow[] }>(`/biz/gp/ledger/board?day=${day}`, { token })
      .then((r) => {
        if (!cancelled) setBoard(r.rows);
      })
      .catch(() => {
        if (!cancelled) setBoard([]);
      });
    return () => {
      cancelled = true;
    };
  }, [token, reload, day]);

  const codeRows = (kind: string) => codes.find((k) => k.kind === kind)?.rows ?? [];
  const accountOptions = useMemo(
    () => [
      ...codes.find((k) => k.kind === "INCOME_ACCT")?.rows.map((r) => ({ code: r.code, label: `입고 ${r.label ?? r.code}` })) ?? [],
      ...codes.find((k) => k.kind === "EXPENSE_ACCT")?.rows.map((r) => ({ code: r.code, label: `출고 ${r.label ?? r.code}` })) ?? [],
    ],
    [codes],
  );
  const hasAnyOpening = (cashData?.hasOpening || goldData?.hasOpening || silverData?.hasOpening) ?? false;
  const resetPage = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(0);
  };

  const money = (v: number) => v.toLocaleString("ko-KR");
  const columns: Array<GpColumn<LedgerRow>> = [
    { key: "day", head: "등록일", cell: (r) => <span className="tabular-nums">{r.bookedOn}</span>, text: (r) => r.bookedOn },
    {
      key: "io",
      head: "구분",
      align: "c",
      cell: (r) => (
        <span className={`font-semibold ${r.io === "IN" ? "text-emerald-700" : "text-red-600"}`}>
          {r.io === "IN" ? "입고" : "출고"}
          {r.canceled ? " (취소)" : ""}
        </span>
      ),
    },
    { key: "bank", head: "통장구분", cell: (r) => r.bankCode },
    { key: "acct", head: "계정구분", cell: (r) => r.accountCode ?? <span className="text-caption">{typeLabel(r)}</span>, text: (r) => r.accountCode ?? typeLabel(r) },
    { key: "party", head: "거래처", cell: (r) => r.supplierName ?? "" },
    { key: "memo", head: "내역", cell: (r) => <span className="inline-block max-w-[260px] truncate align-bottom">{r.memo ?? ""}</span>, text: (r) => r.memo ?? "" },
    { key: "mat", head: "재질", align: "c", cell: (r) => materialLabel(r.materialCode, r.metal) },
    { key: "gram", head: "실중량", group: "중량(g)", align: "r", cell: (r) => (r.gram === null ? "" : gram(r.gram)), text: (r) => r.gram ?? "" },
    { key: "pure", head: "순금", group: "중량(g)", align: "r", cell: (r) => (r.metalEntryId ? gram(r.pureGram) : ""), text: (r) => (r.metalEntryId ? r.pureGram : "") },
    { key: "qty", head: "수량", align: "r", cell: (r) => (r.qty === null ? "" : money(r.qty)), text: (r) => r.qty ?? "" },
    { key: "unit", head: "단가", align: "r", cell: (r) => (r.unitPrice === null ? "" : money(r.unitPrice)), text: (r) => r.unitPrice ?? "" },
    { key: "supply", head: "공급가", align: "r", cell: (r) => (r.cashEntryId || r.supplyKrw ? money(r.supplyKrw) : ""), text: (r) => r.supplyKrw },
    { key: "vat", head: "세액", align: "r", cell: (r) => (r.cashEntryId || r.vatKrw ? money(r.vatKrw) : ""), text: (r) => r.vatKrw },
    {
      key: "act",
      head: "",
      align: "c",
      cell: (r) =>
        r.cancelable ? (
          <button
            type="button"
            onClick={() => setCancelTarget(r)}
            className="h-6 px-2 rounded border border-line text-[11px] text-red-600 hover:bg-red-50 no-underline"
          >
            줄 취소
          </button>
        ) : null,
    },
  ];

  const sums = data?.sums;
  const sumRow = (label: string, s: LedgerSum, tone: string) => (
    <tr key={label} className={`font-semibold ${tone}`}>
      <td colSpan={10} className={`${td} text-right`}>
        {label}
      </td>
      <td className={`${td} text-right tabular-nums`}>{gram(s.pureGram)}</td>
      <td colSpan={2} className={`${td} text-right text-[12px] text-caption`}>
        금액
      </td>
      <td colSpan={2} className={`${td} text-right tabular-nums`}>
        {money(s.krw)}
      </td>
      <td className={td} />
    </tr>
  );

  return (
    <>
      <GpListPage
        title="금&현금"
        filters={
          <>
            <select aria-label="입출구분" value={io} onChange={(e) => resetPage(setIo)(e.target.value as "" | "IN" | "OUT")} className={dd}>
              <option value="">입출구분 전체</option>
              <option value="IN">입고</option>
              <option value="OUT">출고</option>
            </select>
            <select aria-label="통장구분" value={bank} onChange={(e) => resetPage(setBank)(e.target.value)} className={dd}>
              <option value="">통장구분 전체</option>
              {codeRows("BANK").map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label ?? r.code}
                </option>
              ))}
            </select>
            <select aria-label="계정구분" value={account} onChange={(e) => resetPage(setAccount)(e.target.value)} className={dd}>
              <option value="">계정구분 전체</option>
              {accountOptions.map((o) => (
                <option key={o.label} value={o.code}>
                  {o.label}
                </option>
              ))}
            </select>
            <select aria-label="재질구분" value={material} onChange={(e) => resetPage(setMaterial)(e.target.value)} className={dd}>
              <option value="">재질구분 전체</option>
              {GP_PURITY_CODES.filter((c) => c !== "UNKNOWN").map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="NONE">재질 미지정</option>
            </select>
            <span className="text-[11px] text-caption">원장은 고치지 않습니다. 틀리면 반대 기입으로 바로잡습니다.</span>
            <div className="ml-auto flex items-center gap-1.5">
              <Link
                href="/gp/ledger/new"
                className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold inline-flex items-center"
              >
                금&현금 등록
              </Link>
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
            <div className="flex items-center gap-1.5">
              <input type="date" aria-label="시작일" value={from} onChange={(e) => resetPage(setFrom)(e.target.value)} className={dd} />
              <span className="text-caption">~</span>
              <input type="date" aria-label="종료일" value={to} onChange={(e) => resetPage(setTo)(e.target.value)} className={dd} />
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
                    setFrom(kstDay(-days));
                    setTo(kstDay());
                    setPage(0);
                  }}
                  className="h-8 px-2 rounded-md border border-line text-[12px] text-body hover:bg-surface"
                >
                  {lbl}
                </button>
              ))}
            </div>
            {!hasAnyOpening && cashData ? (
              <div className="px-3 py-2 rounded-md bg-amber-50 text-amber-800 text-[12px]">
                개시 잔액이 아직 없습니다.{" "}
                <Link href="/gp/settings" className="font-bold underline">
                  기초 설정에서 개시 잔액을 입력
                </Link>
                하면 시재가 실제 장부와 맞기 시작합니다.
              </div>
            ) : null}
            <div className="flex gap-3">
              <div className="flex-1 border border-line rounded-lg px-3 py-2">
                <div className="text-[12px] text-caption font-bold">현금 잔액</div>
                <div className="text-[16px] font-bold tabular-nums">{cashData ? krw(cashData.balance) : "—"}</div>
              </div>
              <MetalCard label="금" data={goldData} />
              <MetalCard label="은" data={silverData} />
            </div>
          </div>
        }
        total={data?.total ?? null}
        columns={columns}
        rows={data?.rows ?? []}
        rowKey={(r) => r.key}
        rowClass={(r) => (r.canceled ? "line-through text-caption" : "")}
        checked={checked}
        onChecked={setChecked}
        bulk={BULK_FIELDS.map(([field, label]) => ({ label, onClick: () => setBulkField(field) }))}
        flash={flash}
        loading={!data && !error}
        error={error}
        empty="기간 안에 기입된 줄이 없습니다."
        extraSumRows={
          sums && (data?.rows.length ?? 0) > 0 ? (
            <>
              {sumRow("입고 리스트 합계", sums.in, "bg-emerald-50 text-emerald-800")}
              {sumRow("출고 리스트 합계", sums.out, "bg-red-50 text-red-700")}
              {sumRow("입고-출고 리스트 합계", sums.net, "bg-warn/10")}
            </>
          ) : null
        }
        xlsName="금현금"
        page={page}
        pages={data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 0}
        onPage={setPage}
        startNo={page * PAGE_SIZE + 1}
        below={<LedgerBoard day={day} rows={board} onDay={setDay} />}
      />

      {manualOpen ? (
        <ManualEntryModal
          token={token}
          direction={manualOpen}
          tab="CASH"
          onClose={() => setManualOpen(null)}
          onDone={() => {
            setManualOpen(null);
            setReload((n) => n + 1);
          }}
        />
      ) : null}
      {bulkField ? (
        <BulkModal
          token={token}
          field={bulkField}
          keys={[...checked]}
          codes={codes}
          suppliers={suppliers}
          onClose={() => setBulkField(null)}
          onDone={(msg) => {
            setBulkField(null);
            setFlash(msg);
            setReload((n) => n + 1);
          }}
        />
      ) : null}
      {cancelTarget ? (
        <CancelEntryModal
          token={token}
          row={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onDone={() => {
            setCancelTarget(null);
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

/**
 * 금&현금 줄 취소 확인 — 같은 크기 반대 기입을 넣고 줄에 취소 표시(원장은 고치지 않음). 사유는 선택.
 * @param props 토큰·취소할 줄·닫기·끝난 뒤
 * @returns 확인 창
 */
function CancelEntryModal({
  token,
  row,
  onClose,
  onDone,
}: {
  token: string;
  row: LedgerRow;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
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
    if (!row.tagId) return;
    setBusy(true);
    setError(null);
    try {
      await bizApiFetch(`/biz/gp/ledger/entries/${row.tagId}/cancel`, {
        method: "POST",
        token,
        body: { reason: reason.trim() || undefined },
      });
      onDone();
    } catch (e) {
      setError(e instanceof BizApiError ? e.message : "취소하지 못했습니다.");
      setBusy(false);
    }
  }

  const what = [
    row.amountKrw ? `${row.amountKrw.toLocaleString("ko-KR")}원` : null,
    row.metalEntryId ? `순금 ${gram(row.pureGram)}g` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div
      className="fixed inset-0 z-50 bg-black/30 grid place-items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="줄 취소" className="w-[380px] rounded-lg bg-white border border-line shadow-xl p-4 text-[13px]">
        <h2 className="font-bold text-[14px] m-0 mb-2">줄 취소</h2>
        <p className="m-0 mb-3 text-body">
          {row.bookedOn} {row.io === "IN" ? "입고" : "출고"} {what}
          {row.memo ? ` (${row.memo})` : ""}. 같은 크기로 반대 기입하고 줄을 취소로 표시합니다. 되돌릴 수 없습니다.
        </p>
        <div className="text-[12px] font-semibold text-body">사유(선택)</div>
        <input
          aria-label="취소 사유"
          value={reason}
          maxLength={300}
          onChange={(e) => setReason(e.target.value)}
          className="h-8 px-2 rounded-md border border-line bg-white w-full"
          autoFocus
        />
        {error ? <div className="mt-2 text-red-600 text-[12px] font-semibold">{error}</div> : null}
        <div className="mt-3 flex justify-end gap-1.5">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface">
            닫기
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy}
            className="h-8 px-4 rounded-md bg-red-600 hover:bg-red-500 text-white font-bold disabled:opacity-50"
          >
            {busy ? "취소 중…" : "줄 취소"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * 일괄 변경 창(계획 7-6) — 체크한 줄의 분류 하나를 바꾼다. 돈·중량·재질은 바뀌지 않는다.
 * 입고계정은 입고 줄에만, 출고계정은 출고 줄에만 걸리고, 취소된 줄은 건너뛴다(건너뛴 수를 알린다).
 * @param props 토큰·바꿀 칸·고른 줄 열쇠·코드표·거래처·닫기·끝난 뒤(결과 문구)
 * @returns 확인 창
 */
function BulkModal({
  token,
  field,
  keys,
  codes,
  suppliers,
  onClose,
  onDone,
}: {
  token: string;
  field: BulkField;
  keys: string[];
  codes: CodeKinds["kinds"];
  suppliers: GpSupplier[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [value, setValue] = useState(field === "bankCode" ? "시재" : field === "bookedOn" ? kstDay() : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = BULK_FIELDS.find(([f]) => f === field)?.[1] ?? "일괄 변경";
  const rowsOf = (kind: string) => codes.find((k) => k.kind === kind)?.rows ?? [];

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = await bizApiFetch<{ changed: number; skipped: number; created: number }>("/biz/gp/ledger/entries/bulk", {
        method: "POST",
        token,
        body: { keys, field, value: value || null },
      });
      onDone(`${label}: ${r.changed}줄 바꿈${r.skipped ? `, ${r.skipped}줄 건너뜀(취소된 줄·다른 구분)` : ""}`);
    } catch (e) {
      setError(e instanceof BizApiError ? e.message : "바꾸지 못했습니다.");
      setBusy(false);
    }
  }

  const ctl = "h-8 px-2 rounded-md border border-line bg-white w-full";
  const options = (kind: string) =>
    rowsOf(kind).map((r) => (
      <option key={r.code} value={r.code}>
        {r.label ?? r.code}
      </option>
    ));
  return (
    <div
      className="fixed inset-0 z-50 bg-black/30 grid place-items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={label} className="w-[380px] rounded-lg bg-white border border-line shadow-xl p-4 text-[13px]">
        <h2 className="font-bold text-[14px] m-0 mb-2">{label}</h2>
        <p className="m-0 mb-3 text-body">
          고른 {keys.length}줄의 {BULK_OBJECT[field]} 바꿉니다. 금액·중량은 그대로입니다.
          {field === "incomeAccount" ? " 입고 줄에만 걸립니다." : field === "expenseAccount" ? " 출고 줄에만 걸립니다." : ""}
          {field === "bookedOn" ? " 시재 표에서도 이 날짜로 옮겨 셉니다(잔액 합은 그대로)." : ""}
        </p>
        {field === "bookedOn" ? (
          <input type="date" aria-label="새 등록일" value={value} max={kstDay()} onChange={(e) => setValue(e.target.value)} className={ctl} />
        ) : field === "supplierId" ? (
          <select aria-label="새 거래처" value={value} onChange={(e) => setValue(e.target.value)} className={ctl}>
            <option value="">거래처 비우기</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : field === "bankCode" ? (
          <select aria-label="새 통장" value={value} onChange={(e) => setValue(e.target.value)} className={ctl}>
            <option value="시재">시재</option>
            {rowsOf("BANK")
              .filter((r) => r.code !== "시재")
              .map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label ?? r.code}
                </option>
              ))}
          </select>
        ) : (
          <select aria-label="새 계정" value={value} onChange={(e) => setValue(e.target.value)} className={ctl}>
            <option value="">계정 비우기</option>
            {options(field === "incomeAccount" ? "INCOME_ACCT" : "EXPENSE_ACCT")}
          </select>
        )}
        {field === "bookedOn" ? <p className="m-0 mt-1 text-[11px] text-caption">날짜를 지우고 바꾸면 원장 날짜로 되돌립니다.</p> : null}
        {error ? <div className="mt-2 text-red-600 text-[12px] font-semibold">{error}</div> : null}
        <div className="mt-3 flex justify-end gap-1.5">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface">
            닫기
          </button>
          <button type="button" onClick={() => void submit()} disabled={busy} className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
            {busy ? "바꾸는 중…" : "바꾸기"}
          </button>
        </div>
      </div>
    </div>
  );
}
