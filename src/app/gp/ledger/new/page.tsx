"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { GP_PURITY_CODES, gram, type GpSupplier } from "@/lib/gp";

type Io = "IN" | "OUT";
type Line = {
  io: Io;
  accountCode: string;
  bankCode: string;
  supplierId: string;
  memo: string;
  materialCode: string;
  gram: string;
  qty: string;
  unitPrice: string;
  supplyKrw: string;
  vatRate: "0" | "10";
};
type CodeRow = { code: string; label: string | null };
type CodeKinds = { kinds: Array<{ kind: string; rows: CodeRow[] }> };

const LINE_COUNT = 20;
const MATERIALS = GP_PURITY_CODES.filter((c) => c !== "UNKNOWN");
/** 금속 원장·개체와 같은 순도계수(24K 0.999) — 서버 pureGramOf 와 같은 값이어야 미리보기가 맞는다. */
const PURE_FACTOR: Record<string, number> = {
  "24K": 0.999,
  "22K": 0.916,
  "18K": 0.75,
  "14K": 0.585,
  "10K": 0.4167,
  "999": 0.999,
  "925": 0.925,
  "900": 0.9,
};

const blank = (): Line => ({
  io: "IN",
  accountCode: "",
  bankCode: "시재",
  supplierId: "",
  memo: "",
  materialCode: "",
  gram: "",
  qty: "",
  unitPrice: "",
  supplyKrw: "",
  vatRate: "0",
});

/**
 * KST 오늘(YYYY-MM-DD).
 * @returns 날짜 글자
 */
function kstToday(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}

/**
 * 숫자 칸 글자를 숫자로 — 쉼표는 지운다. 비었거나 숫자가 아니면 null.
 * @param v 입력 글자
 * @returns 숫자 또는 null
 */
function num(v: string): number | null {
  const t = v.replace(/,/g, "").trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * 줄에 무언가 적혔는지 — 구분·통장·세율 기본값만 있는 줄은 빈 줄로 보고 보내지 않는다.
 * @param l 줄
 * @returns 적힌 줄이면 true
 */
function isUsed(l: Line): boolean {
  return !!(l.accountCode || l.supplierId || l.memo.trim() || l.materialCode || l.gram || l.qty || l.unitPrice || l.supplyKrw);
}

/**
 * 한 줄 계산(서버 gp-ledger-entry.util planLedgerLine 과 같은 식). 공급가를 비우면 단가 × (중량 있으면 g, 없으면 수량).
 * @param l 줄
 * @returns 공급가·세액·합계·순금(g, 부호 없음)과 막을 까닭
 */
function calc(l: Line): { supply: number; vat: number; total: number; pure: number | null; problem: string | null } {
  const g = num(l.gram);
  const qty = num(l.qty) ?? 1;
  const base = g !== null && g > 0 ? g : qty;
  const unit = num(l.unitPrice);
  const supplyIn = num(l.supplyKrw);
  const supply = supplyIn ?? (unit === null ? 0 : Math.round(unit * base));
  const vat = Math.round((supply * Number(l.vatRate)) / 100);
  const factor = l.materialCode ? PURE_FACTOR[l.materialCode] : undefined;
  const pure = g !== null && g > 0 && factor ? Math.round(g * factor * 1000) / 1000 : null;
  const qtyIn = num(l.qty);
  let problem: string | null = null;
  // 서버 DTO 검사(정수·상한·소수 3자리)를 화면에서 먼저 — 서버 검증 문구는 영어 원문이라 그대로 보이면 안 된다.
  if ([l.gram, l.qty, l.unitPrice, l.supplyKrw].some((v) => v.trim() !== "" && num(v) === null)) problem = "숫자만 넣어 주세요.";
  else if (g !== null && g > 0 && !l.materialCode) problem = "중량을 넣은 줄은 재질을 골라 주세요.";
  else if ([g, qtyIn, unit, supplyIn].some((x) => x !== null && x < 0)) problem = "음수는 넣을 수 없습니다.";
  else if (g !== null && (g > 99999 || !/^\d+(\.\d{1,3})?$/.test(l.gram.replace(/,/g, "").trim()))) problem = "중량은 99,999g 까지, 소수 셋째 자리까지 넣어 주세요.";
  else if (qtyIn !== null && (!Number.isInteger(qtyIn) || qtyIn < 1 || qtyIn > 100000)) problem = "수량은 1~100,000 사이 정수로 넣어 주세요.";
  else if ([unit, supplyIn].some((x) => x !== null && (!Number.isInteger(x) || x > 10_000_000_000))) problem = "단가·공급가는 원 단위 정수(100억 원까지)로 넣어 주세요.";
  else if (supply + vat <= 0 && pure === null) problem = "금액이나 중량을 넣어 주세요.";
  return { supply, vat, total: supply + vat, pure, problem };
}

/**
 * 금&현금 등록 창(골드펜 금&현금 등록, 계획 7-5) — 등록일 하나에 줄 20개. 저장하면 줄마다 돈은 현금 원장,
 * 재질·중량은 금속 원장(순금)에 들어가고 목록으로 돌아간다. 원장은 고치지 않으므로 틀리면 목록에서 줄 취소.
 * @returns 등록 화면
 */
export default function GpLedgerNewPage() {
  const router = useRouter();
  const { token } = useBizSession();
  const today = kstToday();
  const [bookedOn, setBookedOn] = useState(today);
  const [lines, setLines] = useState<Line[]>(() => Array.from({ length: LINE_COUNT }, blank));
  const [codes, setCodes] = useState<CodeKinds["kinds"]>([]);
  const [suppliers, setSuppliers] = useState<GpSupplier[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const requestId = useRef<string>(crypto.randomUUID());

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

  const used = useMemo(() => lines.map(isUsed), [lines]);
  const calcs = useMemo(() => lines.map(calc), [lines]);
  const dirty = used.some(Boolean);

  useEffect(() => {
    if (!dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);

  const rowsOf = (kind: string) => codes.find((k) => k.kind === kind)?.rows ?? [];
  const banks = rowsOf("BANK");
  const accountsFor = (io: Io) => rowsOf(io === "IN" ? "INCOME_ACCT" : "EXPENSE_ACCT");
  const setLine = (i: number, patch: Partial<Line>) => {
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
    setConfirming(false);
  };

  const sumOf = (io: Io) =>
    lines.reduce(
      (acc, l, i) => {
        if (!used[i] || l.io !== io) return acc;
        return { krw: acc.krw + calcs[i].total, pure: Math.round((acc.pure + (calcs[i].pure ?? 0)) * 1000) / 1000, n: acc.n + 1 };
      },
      { krw: 0, pure: 0, n: 0 },
    );
  const inSum = sumOf("IN");
  const outSum = sumOf("OUT");

  /** 저장 전 확인 — 빈 줄은 건너뛰고, 적힌 줄에 막을 까닭이 있으면 그 줄 번호로 알린다. */
  const review = () => {
    if (!dirty) {
      setError("적힌 줄이 없습니다.");
      return;
    }
    if (!bookedOn) {
      setError("등록일을 넣어 주세요.");
      return;
    }
    if (bookedOn > today) {
      setError("오늘 뒤 날짜로는 등록할 수 없습니다.");
      return;
    }
    const bad = lines.findIndex((_, i) => used[i] && calcs[i].problem);
    if (bad >= 0) {
      setError(`${bad + 1}번 줄: ${calcs[bad].problem}`);
      return;
    }
    setError(null);
    setConfirming(true);
  };

  const save = async () => {
    const sent = lines.map((l, i) => ({ l, row: i + 1 })).filter((_, i) => used[i]);
    setSaving(true);
    setError(null);
    try {
      await bizApiFetch("/biz/gp/ledger/entries", {
        method: "POST",
        token,
        body: {
          clientRequestId: requestId.current,
          bookedOn,
          lines: sent.map(({ l }) => ({
            io: l.io,
            accountCode: l.accountCode || undefined,
            bankCode: l.bankCode || undefined,
            supplierId: l.supplierId || undefined,
            memo: l.memo.trim() || undefined,
            materialCode: l.materialCode || undefined,
            gram: num(l.gram) ?? undefined,
            qty: num(l.qty) ?? undefined,
            unitPrice: num(l.unitPrice) ?? undefined,
            supplyKrw: num(l.supplyKrw) ?? undefined,
            vatRate: Number(l.vatRate),
          })),
        },
      });
      router.replace("/gp/ledger");
    } catch (e) {
      // 서버가 거절(4xx)했으면 아무것도 저장되지 않았다 — 고쳐 다시 보낼 때 새 열쇠를 써야 고친 내용이 「이미 저장됨」으로 버려지지 않는다.
      // 연결이 끊긴 경우는 첫 요청이 저장됐을 수 있으니 같은 열쇠로 다시 보내 두 번 들어가지 않게 둔다.
      if (e instanceof BizApiError && e.status >= 400 && e.status < 500) requestId.current = crypto.randomUUID();
      // 서버의 「N번 줄」은 보낸 줄 순서라 화면 줄 번호로 바꿔 보인다.
      const msg = e instanceof BizApiError ? e.message : "저장하지 못했습니다.";
      setError(msg.replace(/^(\d+)번 줄/, (_, n: string) => `${sent[Number(n) - 1]?.row ?? n}번 줄`));
      setConfirming(false);
      setSaving(false);
    }
  };

  const money = (v: number) => v.toLocaleString("ko-KR");
  const label = "text-[12px] font-semibold text-caption";
  const input = "h-8 px-2 rounded border border-line bg-white";
  const th = "px-1.5 py-1 font-bold text-[11px] text-caption whitespace-nowrap bg-surface border border-line";
  const cell = "h-7 px-1.5 rounded border border-line bg-white text-[12px]";

  return (
    <div className="flex-1 overflow-auto bg-ground">
      <div className="max-w-[1640px] mx-auto p-4 flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold tracking-tight m-0">금&현금 등록</h1>
          <span className="text-caption text-[12px]">
            돈은 현금 시재에, 재질과 중량은 금·은 시재에 순금으로 들어갑니다. 원장은 고치지 않으니 틀리면 목록에서 줄 취소로 바로잡습니다.
          </span>
          <label className="ml-auto flex items-center gap-1.5">
            <span className={label}>등록일</span>
            <input type="date" aria-label="등록일" value={bookedOn} max={today} onChange={(e) => setBookedOn(e.target.value)} className={input} />
          </label>
        </div>

        <section className="rounded-md border border-line bg-white p-2 overflow-x-auto">
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr>
                <th className={th}>No</th>
                <th className={th}>구분</th>
                <th className={th} title="입고 줄은 수입계정, 출고 줄은 지출계정. 기초관리 코드표에서 넣습니다.">계정</th>
                <th className={th}>통장구분</th>
                <th className={th}>거래처</th>
                <th className={th}>내역</th>
                <th className={th}>재질</th>
                <th className={th}>중량(g)</th>
                <th className={th}>수량</th>
                <th className={th}>단가</th>
                <th className={th}>공급가</th>
                <th className={th}>세율</th>
                <th className={th}>세액</th>
                <th className={th}>합계금액</th>
                <th className={th}>순금(g)</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const c = calcs[i];
                const show = used[i];
                const accounts = accountsFor(l.io);
                return (
                  <tr key={i} className={show && c.problem ? "bg-red-50" : ""}>
                    <td className="px-1.5 border border-line text-center text-caption tabular-nums">{i + 1}</td>
                    <td className="p-1 border border-line">
                      <select aria-label={`${i + 1}번 줄 구분`} value={l.io} onChange={(e) => setLine(i, { io: e.target.value as Io, accountCode: "" })} className={`${cell} ${l.io === "IN" ? "text-emerald-700" : "text-red-600"} font-semibold`}>
                        <option value="IN">입고</option>
                        <option value="OUT">출고</option>
                      </select>
                    </td>
                    <td className="p-1 border border-line">
                      <select aria-label={`${i + 1}번 줄 계정`} value={l.accountCode} onChange={(e) => setLine(i, { accountCode: e.target.value })} className={`${cell} w-28`}>
                        <option value="">{accounts.length ? "선택" : "계정 없음"}</option>
                        {accounts.map((a) => (
                          <option key={a.code} value={a.code}>
                            {a.label ?? a.code}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-1 border border-line">
                      <select aria-label={`${i + 1}번 줄 통장구분`} value={l.bankCode} onChange={(e) => setLine(i, { bankCode: e.target.value })} className={`${cell} w-24`}>
                        <option value="시재">시재</option>
                        {banks
                          .filter((b) => b.code !== "시재")
                          .map((b) => (
                            <option key={b.code} value={b.code}>
                              {b.label ?? b.code}
                            </option>
                          ))}
                      </select>
                    </td>
                    <td className="p-1 border border-line">
                      <select aria-label={`${i + 1}번 줄 거래처`} value={l.supplierId} onChange={(e) => setLine(i, { supplierId: e.target.value })} className={`${cell} w-36`}>
                        <option value="">—</option>
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-1 border border-line">
                      <input aria-label={`${i + 1}번 줄 내역`} value={l.memo} maxLength={300} onChange={(e) => setLine(i, { memo: e.target.value })} className={`${cell} w-full min-w-[180px]`} />
                    </td>
                    <td className="p-1 border border-line">
                      <select aria-label={`${i + 1}번 줄 재질`} value={l.materialCode} onChange={(e) => setLine(i, { materialCode: e.target.value })} className={`${cell} w-20`}>
                        <option value="">—</option>
                        {MATERIALS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </td>
                    {(
                      [
                        ["gram", "중량", "decimal", "w-20"],
                        ["qty", "수량", "numeric", "w-14"],
                        ["unitPrice", "단가", "numeric", "w-24"],
                      ] as const
                    ).map(([k, name, mode, w]) => (
                      <td key={k} className="p-1 border border-line">
                        <input aria-label={`${i + 1}번 줄 ${name}`} inputMode={mode} value={l[k]} onChange={(e) => setLine(i, { [k]: e.target.value })} placeholder={k === "qty" && show ? "1" : ""} className={`${cell} ${w} text-right tabular-nums`} />
                      </td>
                    ))}
                    <td className="p-1 border border-line">
                      <input aria-label={`${i + 1}번 줄 공급가`} inputMode="numeric" value={l.supplyKrw} onChange={(e) => setLine(i, { supplyKrw: e.target.value })} placeholder={show && !l.supplyKrw && c.supply ? money(c.supply) : ""} className={`${cell} w-28 text-right tabular-nums`} />
                    </td>
                    <td className="p-1 border border-line">
                      <select aria-label={`${i + 1}번 줄 세율`} value={l.vatRate} onChange={(e) => setLine(i, { vatRate: e.target.value as "0" | "10" })} className={`${cell} w-16`}>
                        <option value="0">0%</option>
                        <option value="10">10%</option>
                      </select>
                    </td>
                    <td className="px-1.5 border border-line text-right tabular-nums">{show ? money(c.vat) : ""}</td>
                    <td className="px-1.5 border border-line text-right tabular-nums font-semibold">{show ? money(c.total) : ""}</td>
                    <td className="px-1.5 border border-line text-right tabular-nums">{show && c.pure !== null ? gram(c.pure) : ""}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="font-semibold bg-emerald-50 text-emerald-800">
                <td colSpan={13} className="px-2 py-1.5 border border-line text-right">
                  입고 합계 {inSum.n}줄
                </td>
                <td className="px-1.5 border border-line text-right tabular-nums">{money(inSum.krw)}</td>
                <td className="px-1.5 border border-line text-right tabular-nums">{gram(inSum.pure)}</td>
              </tr>
              <tr className="font-semibold bg-red-50 text-red-700">
                <td colSpan={13} className="px-2 py-1.5 border border-line text-right">
                  출고 합계 {outSum.n}줄
                </td>
                <td className="px-1.5 border border-line text-right tabular-nums">{money(outSum.krw)}</td>
                <td className="px-1.5 border border-line text-right tabular-nums">{gram(outSum.pure)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="m-0 mt-1.5 text-[11px] text-caption">
            공급가를 비우면 단가 × 중량(g, 없으면 수량)으로 계산합니다. 세액은 공급가 × 세율을 원 단위로 반올림합니다. 순금은 실중량 × 순도계수(24K 0.999·18K 0.75·14K 0.585·925 0.925 등)입니다.
            {codes.length && !rowsOf("INCOME_ACCT").length && !rowsOf("EXPENSE_ACCT").length ? " 계정은 기초관리 코드표(수입계정·지출계정)에 넣으면 고를 수 있습니다." : ""}
          </p>
        </section>

        {error ? (
          <div role="alert" className="text-danger font-semibold">
            {error}
          </div>
        ) : null}
        {confirming ? (
          <section role="alertdialog" aria-label="저장 전 확인" className="rounded-md border-2 border-primary bg-white p-3">
            <h2 className="m-0 font-semibold text-[13px]">저장하면 바로 시재에 들어갑니다. 지울 수 없고, 틀리면 목록에서 줄 취소(반대 기입)로 바로잡습니다.</h2>
            <dl className="m-0 mt-2 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2 tabular-nums">
              <div>
                <dt className={label}>등록일</dt>
                <dd className={`m-0 font-bold ${bookedOn !== today ? "text-red-700" : ""}`}>{bookedOn !== today ? `${bookedOn}(지난 날짜)` : bookedOn}</dd>
              </div>
              <div>
                <dt className={label}>줄 수</dt>
                <dd className="m-0 font-bold">{inSum.n + outSum.n}줄</dd>
              </div>
              <div>
                <dt className={label}>입고 금액</dt>
                <dd className="m-0 font-bold text-emerald-700">{money(inSum.krw)}원</dd>
              </div>
              <div>
                <dt className={label}>출고 금액</dt>
                <dd className="m-0 font-bold text-red-600">{money(outSum.krw)}원</dd>
              </div>
              <div>
                <dt className={label}>순금 입고·출고</dt>
                <dd className="m-0 font-bold">
                  {gram(inSum.pure)}g · {gram(outSum.pure)}g
                </dd>
              </div>
            </dl>
          </section>
        ) : null}
        {leaving ? (
          <section role="alertdialog" aria-label="나가기 확인" className="rounded-md border-2 border-amber-500 bg-white p-3 flex items-center gap-2">
            <span className="font-semibold text-[13px]">적은 줄이 저장되지 않았습니다. 버리고 목록으로 갈까요?</span>
            <button type="button" onClick={() => setLeaving(false)} className="ml-auto h-8 px-3 rounded-md border border-line bg-white hover:bg-surface">
              계속 적기
            </button>
            <button type="button" onClick={() => router.replace("/gp/ledger")} className="h-8 px-3 rounded-md bg-red-600 hover:bg-red-500 text-white font-bold">
              버리고 나가기
            </button>
          </section>
        ) : null}
        <div className="flex justify-end gap-2">
          {confirming ? (
            <>
              <button type="button" disabled={saving} onClick={() => setConfirming(false)} className="h-9 px-4 rounded-md border border-line bg-white hover:bg-surface">
                고치기
              </button>
              <button type="button" disabled={saving} onClick={() => void save()} className="h-9 px-6 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
                {saving ? "저장 중…" : "확인하고 저장"}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => (dirty ? setLeaving(true) : router.replace("/gp/ledger"))} className="h-9 px-4 rounded-md border border-line bg-white hover:bg-surface">
                닫기
              </button>
              <button type="button" onClick={review} className="h-9 px-6 rounded-md bg-primary hover:bg-primary-light text-white font-bold">
                저장
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
