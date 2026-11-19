"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiDownload, bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_ID_DOC_LABEL,
  GP_METAL_LABEL,
  gram,
  krw,
  kstToday,
  type GpBuybackLedgerRow,
  type GpBuybackRow,
} from "@/lib/gp";

const PRINT_CSS = `
@media print {
  body * { visibility: hidden !important; }
  .buyback-ledger, .buyback-ledger * { visibility: visible !important; }
  .buyback-ledger { position: absolute; left: 0; top: 0; width: 100%; padding: 8mm; }
  .buyback-ledger .no-print { display: none !important; }
  @page { size: A4 landscape; margin: 0; }
}`;

/** 이번 달 1일(KST). */
function monthStart(): string {
  return `${kstToday().slice(0, 8)}01`;
}

/**
 * 매입 장부 — 기간을 고르면 가린 목록이 먼저, "출력용 원문 불러오기"를 눌러야 원문(열람 기록이 남음). A4 인쇄·CSV.
 * @returns 매입 장부 화면
 */
export default function GpBuybackLedgerPage() {
  const { token, account } = useBizSession();
  const [from, setFrom] = useState(() => monthStart());
  const [to, setTo] = useState(() => kstToday());
  const [masked, setMasked] = useState<GpBuybackRow[] | null>(null);
  const [full, setFull] = useState<GpBuybackLedgerRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ from, to, pageSize: "100" });
    void bizApiFetch<{ buybacks: GpBuybackRow[]; total: number }>(`/biz/gp/buybacks?${qs.toString()}`, { token })
      .then((r) => {
        if (cancelled) return;
        setMasked(r.buybacks);
        setFull(null);
        setError(r.total > r.buybacks.length ? `이 기간 ${r.total}건 중 ${r.buybacks.length}건만 미리 봅니다. 원문 장부에는 전부 나옵니다.` : null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof BizApiError ? e.message : "장부를 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, from, to]);

  const loadFull = () => {
    setBusy(true);
    setError(null);
    void bizApiFetch<{ rows: GpBuybackLedgerRow[] }>("/biz/gp/buybacks/ledger/export", {
      method: "POST",
      token,
      body: { from, to, format: "json" },
    })
      .then((r) => setFull(r.rows))
      .catch((e) => setError(e instanceof BizApiError ? e.message : "원문 장부를 불러오지 못했습니다."))
      .finally(() => setBusy(false));
  };

  const downloadCsv = () => {
    setBusy(true);
    setError(null);
    void bizApiDownload("/biz/gp/buybacks/ledger/export", `고금매입장부-${from}-${to}.csv`, token, {
      body: { from, to, format: "csv" },
    })
      .catch((e) => setError(e instanceof BizApiError ? e.message : "내려받지 못했습니다."))
      .finally(() => setBusy(false));
  };

  const rows: Array<GpBuybackRow | GpBuybackLedgerRow> = full ?? masked ?? [];
  const th = "border border-line px-1.5 py-1 text-left font-bold text-[11px] whitespace-nowrap";
  const td = "border border-line px-1.5 py-1 text-[12px] align-top";

  return (
    <div className="flex-1 overflow-auto bg-white">
      <style>{PRINT_CSS}</style>
      <div className="buyback-ledger p-4">
        <div className="no-print flex flex-wrap items-center gap-2 mb-3">
          <Link href="/gp/buybacks" className="text-primary text-[12px] hover:underline">
            ← 고금 매입
          </Link>
          <h1 className="text-[15px] font-extrabold">매입 장부</h1>
          <label className="flex items-center gap-1 ml-2">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 px-2 rounded-md border border-line" />
            <span>~</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-8 px-2 rounded-md border border-line" />
          </label>
          <div className="ml-auto flex items-center gap-1.5">
            {full === null ? (
              <button type="button" disabled={busy} onClick={loadFull} className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
                출력용 원문 불러오기
              </button>
            ) : (
              <button type="button" onClick={() => window.print()} className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold">
                인쇄
              </button>
            )}
            <button type="button" disabled={busy} onClick={downloadCsv} className="h-8 px-3 rounded-md border border-line hover:bg-surface disabled:opacity-50">
              CSV 내려받기
            </button>
          </div>
        </div>
        <p className="no-print text-caption text-[12px] mb-2">
          원문(연락처·주소·신분증 번호 일부)을 불러오거나 내려받으면 누가 언제 어느 기간을 봤는지 기록이 남습니다. 기간은 최대 1년입니다.
        </p>
        {error ? <div className="no-print text-red-600 font-semibold mb-2">{error}</div> : null}

        <h2 className="hidden print:block text-[14pt] font-bold mb-1">
          고금 매입 장부 · {account.storeName} · {from} ~ {to}
        </h2>
        {rows.length === 0 ? (
          <div className="p-10 text-center text-caption">{masked === null ? "불러오는 중…" : "이 기간에 매입 전표가 없습니다."}</div>
        ) : (
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>번호</th>
                <th className={th}>매입일</th>
                <th className={th}>판 사람</th>
                <th className={th}>연락처</th>
                <th className={th}>주소</th>
                <th className={th}>신분 확인</th>
                <th className={th}>품목·재질·순도·중량</th>
                <th className={`${th} text-right`}>매입가</th>
                <th className={th}>지급</th>
                <th className={th}>상태</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const raw = "phone" in r ? r : null;
                return (
                  <tr key={r.id} className={r.status === "VOIDED" ? "text-caption" : ""}>
                    <td className={`${td} tabular-nums`}>#{r.buybackNo}</td>
                    <td className={`${td} tabular-nums whitespace-nowrap`}>{r.boughtOn}</td>
                    <td className={td}>
                      {r.sellerName}
                      <div className="text-caption tabular-nums">{r.sellerBirthDate ?? ""}</div>
                    </td>
                    <td className={`${td} tabular-nums whitespace-nowrap`}>{raw ? (raw.phone ?? "—") : (r.sellerPhoneMasked ?? "—")}</td>
                    <td className={td}>{raw ? (raw.address ?? "—") : r.hasAddress ? "(가림)" : "—"}</td>
                    <td className={td}>
                      {GP_ID_DOC_LABEL[r.idDocType]}
                      {raw?.idDocTail ? ` 끝 ${raw.idDocTail}` : ""}
                      {r.idDocIssuedOn ? ` 발급 ${r.idDocIssuedOn}` : ""}
                      <div className="text-caption">확인 {r.idCheckedStaffName ?? ""}</div>
                    </td>
                    <td className={td}>
                      {r.lines
                        ? r.lines.map((l) => (
                            <div key={l.lineNo} className="whitespace-nowrap">
                              {l.itemName} · {GP_METAL_LABEL[l.metal]} {l.purityCode} · {gram(l.netWeightG)}g
                            </div>
                          ))
                        : r.itemsSummary}
                    </td>
                    <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{krw(r.totalAmount)}</td>
                    <td className={`${td} whitespace-nowrap`}>
                      {[r.cashAmount ? `현금 ${r.cashAmount.toLocaleString()}` : "", r.transferAmount ? `이체 ${r.transferAmount.toLocaleString()}` : "", r.exchangeAmount ? `교환 ${r.exchangeAmount.toLocaleString()}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </td>
                    <td className={td}>{r.status === "VOIDED" ? `취소(${r.voidReason ?? ""})` : "완료"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
