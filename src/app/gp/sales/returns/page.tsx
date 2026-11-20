"use client";

import { useCallback, useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { CustomerPicker } from "@/components/gp/CustomerPicker";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { krw } from "@/lib/gp";

type SaleLine = { id: string; serial: string | null; name: string; salePrice: number; returned: boolean };
type SaleRow = {
  id: string;
  saleNo: number;
  soldAt: string;
  status: "COMPLETED" | "CANCELED";
  totalAmount: number;
  cashAmount: number;
  transferAmount: number;
  cardAmount: number;
  goldAmount: number;
  etcAmount: number;
  pointAmount: number;
  customerId: string | null;
  lines: SaleLine[];
};

const REFUNDS = [
  ["refundCash", "현금"],
  ["refundTransfer", "이체"],
  ["refundCard", "카드"],
  ["refundGold", "고금"],
  ["refundEtc", "기타"],
  ["refundPoint", "포인트"],
] as const;
type RefundKey = (typeof REFUNDS)[number][0];

/**
 * GP 반품하기(소매) — 고객을 고르면 그 고객의 판매가 나오고, 줄을 골라 반품한다.
 * 환불은 이미 받은 돈 안에서만(판매 때 + 그 판매에 이은 결제). 환불하지 않은 몫은 고객잔금이 줄어드는 것으로 처리된다.
 * 고객 없는 판매의 반품은 판매 내역 화면에서 그대로 한다.
 * @returns 반품하기 화면
 */
export default function GpReturnsPage() {
  const { token } = useBizSession();
  const [customer, setCustomer] = useState<{ id: string; name: string } | null>(null);
  const [sales, setSales] = useState<SaleRow[] | null>(null);
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [picked, setPicked] = useState<SaleRow | null>(null);
  const [lineIds, setLineIds] = useState<Set<string>>(new Set());
  const [refund, setRefund] = useState<Record<RefundKey, string>>({
    refundCash: "",
    refundTransfer: "",
    refundCard: "",
    refundGold: "",
    refundEtc: "",
    refundPoint: "",
  });
  const [memo, setMemo] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!customer) return;
    let cancelled = false;
    const from = new Date(Date.now() + 9 * 3600_000 - 365 * 86_400_000).toISOString().slice(0, 10);
    void bizApiFetch<{ sales: SaleRow[] }>(
      `/biz/gp/sales?status=COMPLETED&from=${from}&customerId=${customer.id}&limit=500`,
      { token },
    )
      .then((r) => {
        if (!cancelled) {
          setSales(r.sales);
          setLoadError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof BizApiError ? e.message : "판매를 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, customer, reload]);

  const choose = (s: SaleRow) => {
    setPicked(s);
    setLineIds(new Set());
    setRefund({ refundCash: "", refundTransfer: "", refundCard: "", refundGold: "", refundEtc: "", refundPoint: "" });
    setMemo("");
    setFlash(null);
  };

  const linesTotal = (picked?.lines ?? []).filter((l) => lineIds.has(l.id)).reduce((a, l) => a + l.salePrice, 0);
  const refundTotal = REFUNDS.reduce((a, [k]) => a + (Number(refund[k]) || 0), 0);

  const submit = useCallback(() => {
    if (!picked || lineIds.size === 0) return;
    if (refundTotal > linesTotal) {
      setFlash("환불 합이 반품 줄 합을 넘습니다.");
      return;
    }
    setSaving(true);
    const body: Record<string, unknown> = { lineIds: [...lineIds], memo: memo.trim() || undefined };
    for (const [k] of REFUNDS) body[k] = Number(refund[k]) || 0;
    void bizApiFetch(`/biz/gp/sales/${picked.id}/return`, { method: "POST", token, body })
      .then(() => {
        setFlash(`판매 #${picked.saleNo} 반품 저장 — 환불 ${krw(refundTotal)}, 잔금 감소 ${krw(linesTotal - refundTotal)}`);
        setPicked(null);
        setReload((n) => n + 1);
      })
      .catch((e) => setFlash(e instanceof BizApiError ? e.message : "반품하지 못했습니다."))
      .finally(() => setSaving(false));
  }, [lineIds, linesTotal, memo, picked, refund, refundTotal, token]);

  const th = "px-2 py-1.5 text-left font-bold text-[12px] text-caption whitespace-nowrap";
  const td = "px-2 py-1.5 whitespace-nowrap";
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 pt-3 pb-2 border-b border-line bg-white">
        <div className="flex items-center gap-2 mb-2">
          <h1 className="text-xl font-bold tracking-tight">반품하기</h1>
          <span className="text-caption text-[12px]">고객 판매(최근 1년)의 줄을 골라 반품합니다. 고객 없는 판매는 판매 내역에서.</span>
        </div>
        <div className="w-96">
          <CustomerPicker
            token={token}
            value={customer}
            onChange={(c) => {
              setCustomer(c);
              setSales(null);
              setPicked(null);
            }}
          />
        </div>
        {flash ? (
          <div className="mt-2 text-[12px] text-primary" role="status">
            {flash}
          </div>
        ) : null}
      </div>

      <div className="flex-1 overflow-auto bg-white">
        {!customer ? (
          <div className="p-10 text-center text-caption">고객을 먼저 고르세요.</div>
        ) : loadError ? (
          <div className="p-6 text-center text-red-600">{loadError}</div>
        ) : sales !== null && sales.length === 0 ? (
          <div className="p-10 text-center text-caption">이 고객의 반품할 수 있는 판매가 없습니다.</div>
        ) : (
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white shadow-[0_1px_0_0_var(--color-line)]">
              <tr>
                <th className={th}>판매</th>
                <th className={th}>일시</th>
                <th className={th}>품목</th>
                <th className={`${th} text-right`}>판매 합</th>
                <th className={`${th} text-right`}>판매 때 받은 돈</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody>
              {(sales ?? []).map((s) => {
                const paid = s.cashAmount + s.transferAmount + s.cardAmount + s.goldAmount + s.etcAmount + s.pointAmount;
                return (
                  <tr key={s.id} className="border-b border-line/70 hover:bg-surface">
                    <td className={`${td} tabular-nums`}>#{s.saleNo}</td>
                    <td className={`${td} tabular-nums`}>
                      {new Date(s.soldAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}
                    </td>
                    <td className={`${td} max-w-[360px] truncate`}>
                      {s.lines.map((l) => `${l.name}${l.returned ? "(반품)" : ""}`).join(", ")}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{krw(s.totalAmount)}</td>
                    <td className={`${td} text-right tabular-nums`}>{krw(paid)}</td>
                    <td className={`${td} text-right`}>
                      <button type="button" onClick={() => choose(s)} className="h-7 px-2 rounded-md border border-line hover:bg-surface">
                        반품
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {picked ? (
        <div className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center" onMouseDown={() => setPicked(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="반품"
            className="w-[620px] max-h-[90vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 className="font-bold text-[14px] mb-2">판매 #{picked.saleNo} 반품</h2>
            <ul className="mb-3 border border-line rounded-md divide-y divide-line">
              {picked.lines.map((l) => (
                <li key={l.id} className="px-2 py-1.5 flex items-center gap-2">
                  <input
                    type="checkbox"
                    aria-label={`${l.name} 반품`}
                    disabled={l.returned}
                    checked={lineIds.has(l.id)}
                    onChange={(e) =>
                      setLineIds((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(l.id);
                        else next.delete(l.id);
                        return next;
                      })
                    }
                    className="accent-primary"
                  />
                  <span className={`flex-1 ${l.returned ? "text-caption line-through" : ""}`}>
                    {l.serial ? <span className="font-mono text-[12px] mr-1">{l.serial}</span> : null}
                    {l.name}
                  </span>
                  <span className="tabular-nums">{krw(l.salePrice)}</span>
                </li>
              ))}
            </ul>
            <div className="text-[12px] font-bold text-caption mb-1">환불(이미 받은 돈 안에서)</div>
            <div className="flex flex-wrap gap-2 mb-2">
              {REFUNDS.map(([k, label]) => (
                <label key={k} className="flex items-center gap-1">
                  <span className="text-[12px] font-semibold">{label}</span>
                  <input
                    inputMode="numeric"
                    value={refund[k]}
                    onChange={(e) => setRefund((r) => ({ ...r, [k]: e.target.value }))}
                    placeholder="0"
                    className="h-8 w-24 px-2 rounded-md border border-line bg-white text-right tabular-nums"
                  />
                </label>
              ))}
            </div>
            <input
              aria-label="반품 사유"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="반품 사유(선택)"
              className="h-8 w-full px-2 rounded-md border border-line bg-white mb-2"
            />
            <div className="text-[12px] tabular-nums">
              반품 줄 합 <b>{krw(linesTotal)}</b> · 환불 <b>{krw(refundTotal)}</b> · 잔금 감소{" "}
              <b className={refundTotal > linesTotal ? "text-red-600" : ""}>{krw(Math.max(0, linesTotal - refundTotal))}</b>
            </div>
            <div className="mt-3 flex justify-end gap-1.5">
              <button type="button" onClick={() => setPicked(null)} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
                취소
              </button>
              <button
                type="button"
                disabled={saving || lineIds.size === 0 || refundTotal > linesTotal}
                onClick={submit}
                className="h-8 px-4 rounded-md bg-red-600 hover:bg-red-500 text-white font-bold disabled:opacity-50"
              >
                {saving ? "저장 중…" : "반품 저장"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
