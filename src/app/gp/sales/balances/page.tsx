"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { krw } from "@/lib/gp";

type BalanceRow = {
  customerId: string;
  name: string;
  phoneMasked: string | null;
  managerName: string | null;
  receivable: number;
  received: number;
  balance: number;
  lastTradeAt: string | null;
};

type PaymentKind = "PAYMENT" | "REFUND" | "INITIAL";
type PaymentRow = {
  id: string;
  kind: PaymentKind;
  saleNo: number | null;
  paidOn: string;
  cashAmount: number;
  transferAmount: number;
  cardAmount: number;
  goldAmount: number;
  etcAmount: number;
  pointAmount: number;
  total: number;
  openingAmount: number;
  cardCompany: string | null;
  memo: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  refBuybackId: string | null;
  refBuybackNo: number | null;
};

const KIND_LABEL: Record<PaymentKind, string> = {
  PAYMENT: "받은 돈",
  REFUND: "돌려준 돈",
  INITIAL: "초기 잔액",
};

const METHODS = [
  ["cashAmount", "현금"],
  ["transferAmount", "이체"],
  ["cardAmount", "카드"],
  ["goldAmount", "고금"],
  ["etcAmount", "기타"],
  ["pointAmount", "포인트"],
] as const;
type MethodKey = (typeof METHODS)[number][0];

/**
 * GP 고객잔금 — 잔금 = 받을 돈 − 받은 돈(저장하지 않고 계산). 음수는 돌려줄 돈·선수금.
 * 고객을 누르면 결제 줄을 보고 받은 돈·돌려준 돈·초기 잔액을 넣거나 무효로 한다.
 * @returns 고객잔금 화면
 */
export default function GpBalancesPage() {
  const { token } = useBizSession();
  const [nonZero, setNonZero] = useState(true);
  const [reload, setReload] = useState(0);
  const [rows, setRows] = useState<BalanceRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [open, setOpen] = useState<BalanceRow | null>(null);

  useEffect(() => {
    let cancelled = false;
    void bizApiFetch<{ balances: BalanceRow[] }>(
      `/biz/gp/customer-balances?nonZero=${nonZero ? "true" : "false"}`,
      { token },
    )
      .then((r) => {
        if (!cancelled) {
          setRows(r.balances);
          setLoadError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof BizApiError ? e.message : "잔금을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, nonZero, reload]);

  const sum = (rows ?? []).reduce(
    (acc, r) => ({
      owed: acc.owed + Math.max(0, r.balance),
      back: acc.back + Math.max(0, -r.balance),
    }),
    { owed: 0, back: 0 },
  );
  const th = "px-2 py-1.5 text-left font-bold text-[12px] text-caption whitespace-nowrap";
  const td = "px-2 py-1.5 whitespace-nowrap";

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 pt-3 pb-2 border-b border-line bg-white">
        <div className="flex items-center gap-2 mb-2">
          <h1 className="text-[15px] font-extrabold">고객잔금</h1>
          <span className="text-caption text-[12px]">
            {rows === null ? "불러오는 중…" : `${rows.length}명 · 받을 돈 ${krw(sum.owed)} · 돌려줄 돈 ${krw(sum.back)}`}
          </span>
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            className="ml-auto h-8 px-3 rounded-md border border-line hover:bg-surface"
          >
            새로고침
          </button>
        </div>
        <label className="flex items-center gap-1.5 cursor-pointer select-none w-fit">
          <input type="checkbox" checked={nonZero} onChange={(e) => setNonZero(e.target.checked)} className="accent-primary" />
          <span className="font-semibold">잔금 있는 고객만</span>
        </label>
      </div>

      <div className="flex-1 overflow-auto bg-white">
        {loadError ? (
          <div className="p-6 text-center text-red-600">{loadError}</div>
        ) : rows !== null && rows.length === 0 ? (
          <div className="p-10 text-center text-caption">잔금이 남은 고객이 없습니다.</div>
        ) : (
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white shadow-[0_1px_0_0_var(--color-line)]">
              <tr>
                <th className={th}>No</th>
                <th className={th}>고객</th>
                <th className={th}>연락처</th>
                <th className={th}>담당자</th>
                <th className={`${th} text-right`}>받을 돈</th>
                <th className={`${th} text-right`}>받은 돈</th>
                <th className={`${th} text-right`}>잔금</th>
                <th className={th}>마지막 거래</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((r, i) => (
                <tr key={r.customerId} className="border-b border-line/70 hover:bg-surface">
                  <td className={`${td} text-right tabular-nums`}>{i + 1}</td>
                  <td className={`${td} font-semibold`}>
                    <button type="button" onClick={() => setOpen(r)} className="text-primary hover:underline">
                      {r.name}
                    </button>
                  </td>
                  <td className={`${td} tabular-nums`}>{r.phoneMasked ?? "—"}</td>
                  <td className={td}>{r.managerName ?? "—"}</td>
                  <td className={`${td} text-right tabular-nums`}>{krw(r.receivable)}</td>
                  <td className={`${td} text-right tabular-nums`}>{krw(r.received)}</td>
                  <td className={`${td} text-right tabular-nums font-bold ${r.balance > 0 ? "text-red-600" : r.balance < 0 ? "text-blue-700" : ""}`}>
                    {krw(r.balance)}
                  </td>
                  <td className={`${td} tabular-nums`}>
                    {r.lastTradeAt ? new Date(r.lastTradeAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" }) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {open ? (
        <PaymentsPanel
          token={token}
          customer={open}
          onClose={() => setOpen(null)}
          onChanged={() => setReload((n) => n + 1)}
        />
      ) : null}
    </div>
  );
}

/**
 * 고객 한 명의 결제 줄 — 목록·새 줄(받은 돈·돌려준 돈·초기 잔액)·무효.
 * @param props 토큰·고객·닫기·바뀜 알림
 * @returns 오른쪽 패널
 */
function PaymentsPanel({
  token,
  customer,
  onClose,
  onChanged,
}: {
  token: string;
  customer: BalanceRow;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [rows, setRows] = useState<PaymentRow[] | null>(null);
  const [balance, setBalance] = useState<number>(customer.balance);
  const [reload, setReload] = useState(0);
  const [kind, setKind] = useState<PaymentKind>("PAYMENT");
  const [amounts, setAmounts] = useState<Record<MethodKey, string>>({
    cashAmount: "",
    transferAmount: "",
    cardAmount: "",
    goldAmount: "",
    etcAmount: "",
    pointAmount: "",
  });
  const [opening, setOpening] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const requestId = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      bizApiFetch<{ payments: PaymentRow[] }>(`/biz/gp/customer-payments?customerId=${customer.customerId}`, { token }),
      bizApiFetch<{ balance: number }>(`/biz/gp/customer-balances/${customer.customerId}`, { token }),
    ])
      .then(([p, b]) => {
        if (!cancelled) {
          setRows(p.payments);
          setBalance(b.balance);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof BizApiError ? e.message : "결제 줄을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, customer.customerId, reload]);

  const save = useCallback(() => {
    const body: Record<string, unknown> = {
      clientRequestId: requestId.current,
      customerId: customer.customerId,
      kind,
      memo: memo.trim() || undefined,
    };
    if (kind === "INITIAL") {
      const v = Number(opening);
      if (!opening.trim() || !Number.isInteger(v) || v === 0) {
        setError("초기 잔액을 정수로 넣으세요(+ 고객이 낼 돈, − 미리 받은 돈).");
        return;
      }
      body.openingAmount = v;
    } else {
      let total = 0;
      for (const [k] of METHODS) {
        const v = Number(amounts[k]) || 0;
        if (v < 0) {
          setError("금액은 0 이상입니다.");
          return;
        }
        if (v > 0) body[k] = v;
        total += v;
      }
      if (total <= 0) {
        setError("한 수단 이상 금액을 넣으세요.");
        return;
      }
    }
    setSaving(true);
    setError(null);
    void bizApiFetch("/biz/gp/customer-payments", {
      method: "POST",
      token,
      idempotencyKey: requestId.current,
      body,
    })
      .then(() => {
        requestId.current = crypto.randomUUID();
        setAmounts({ cashAmount: "", transferAmount: "", cardAmount: "", goldAmount: "", etcAmount: "", pointAmount: "" });
        setOpening("");
        setMemo("");
        setReload((n) => n + 1);
        onChanged();
      })
      .catch((e) => setError(e instanceof BizApiError ? e.message : "저장하지 못했습니다."))
      .finally(() => setSaving(false));
  }, [amounts, customer.customerId, kind, memo, onChanged, opening, token]);

  const voidRow = useCallback(
    (p: PaymentRow) => {
      void bizApiFetch(`/biz/gp/customer-payments/${p.id}/void`, {
        method: "POST",
        token,
        body: { reason: "입력 실수" },
      })
        .then(() => {
          setReload((n) => n + 1);
          onChanged();
        })
        .catch((e) => setError(e instanceof BizApiError ? e.message : "무효로 하지 못했습니다."));
    },
    [onChanged, token],
  );

  const th = "px-1.5 py-1 text-left font-bold text-[11px] text-caption whitespace-nowrap";
  const td = "px-1.5 py-1 whitespace-nowrap text-[12px]";
  return (
    <div className="fixed inset-0 z-40 bg-black/20 flex justify-end" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${customer.name} 결제`}
        className="w-[720px] max-w-[96vw] h-full overflow-y-auto bg-white border-l border-line shadow-xl p-4"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 mb-2">
          <h2 className="font-extrabold text-[14px]">{customer.name} 결제</h2>
          <span className={`tabular-nums font-bold ${balance > 0 ? "text-red-600" : balance < 0 ? "text-blue-700" : ""}`}>
            잔금 {krw(balance)}
          </span>
          <button type="button" aria-label="닫기" onClick={onClose} className="ml-auto text-caption hover:text-ink px-1">
            ✕
          </button>
        </div>

        <div className="p-2.5 rounded-md border border-line bg-surface mb-3">
          <div className="flex items-center gap-1.5 mb-2">
            {(Object.keys(KIND_LABEL) as PaymentKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`h-7 px-3 rounded-md border text-[12px] ${kind === k ? "bg-primary text-white border-primary font-bold" : "bg-white border-line hover:bg-white/60"}`}
              >
                {KIND_LABEL[k]}
              </button>
            ))}
            <span className="text-caption text-[11px] ml-1">
              {kind === "PAYMENT"
                ? "판매 뒤 받은 잔금·미리 받은 계약금"
                : kind === "REFUND"
                  ? (rows ?? []).some((r) => r.refBuybackId && !r.voidedAt)
                    ? "돌려줄 돈 안에서. 고금 매입 교환으로 생긴 돈이 들어 있습니다(돈으로 내주면 그 매입 전표는 취소할 수 없게 됩니다)"
                    : "돌려줄 돈(음수 잔금) 안에서"
                  : "프로그램 쓰기 전 남아 있던 잔액"}
            </span>
          </div>
          {kind === "INITIAL" ? (
            <label className="flex items-center gap-1.5">
              <span className="text-[12px] font-semibold">초기 잔액</span>
              <input
                inputMode="numeric"
                value={opening}
                onChange={(e) => setOpening(e.target.value)}
                placeholder="+ 낼 돈 / − 미리 받은 돈"
                className="h-8 w-48 px-2 rounded-md border border-line bg-white text-right tabular-nums"
              />
            </label>
          ) : (
            <div className="flex flex-wrap gap-2">
              {METHODS.map(([k, label]) => (
                <label key={k} className="flex items-center gap-1">
                  <span className="text-[12px] font-semibold">{label}</span>
                  <input
                    inputMode="numeric"
                    value={amounts[k]}
                    onChange={(e) => setAmounts((a) => ({ ...a, [k]: e.target.value }))}
                    placeholder="0"
                    className="h-8 w-24 px-2 rounded-md border border-line bg-white text-right tabular-nums"
                  />
                </label>
              ))}
            </div>
          )}
          <div className="mt-2 flex items-center gap-1.5">
            <input
              aria-label="메모"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="메모(선택)"
              className="h-8 flex-1 px-2 rounded-md border border-line bg-white"
            />
            <button
              type="button"
              disabled={saving}
              onClick={save}
              className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50"
            >
              {saving ? "저장 중…" : "저장"}
            </button>
          </div>
          {error ? <div className="mt-1 text-red-600 text-[12px]">{error}</div> : null}
        </div>

        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b border-line">
              <th className={th}>날짜</th>
              <th className={th}>구분</th>
              <th className={th}>판매</th>
              <th className={`${th} text-right`}>금액</th>
              <th className={th}>수단</th>
              <th className={th}>메모</th>
              <th className={th}></th>
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((p) => (
              <tr key={p.id} className={`border-b border-line/60 ${p.voidedAt ? "text-caption line-through" : ""}`}>
                <td className={`${td} tabular-nums`}>{p.paidOn}</td>
                <td className={td}>{KIND_LABEL[p.kind]}</td>
                <td className={`${td} tabular-nums`}>
                  {p.saleNo ? `#${p.saleNo}` : p.refBuybackId ? (
                    <a href={`/gp/buybacks/${p.refBuybackId}`} className="text-primary hover:underline">
                      고금 매입 #{p.refBuybackNo}
                    </a>
                  ) : "—"}
                </td>
                <td className={`${td} text-right tabular-nums`}>
                  {krw(p.kind === "INITIAL" ? p.openingAmount : p.kind === "REFUND" ? -p.total : p.total)}
                </td>
                <td className={td}>
                  {METHODS.filter(([k]) => p[k] > 0)
                    .map(([k, label]) => `${label} ${p[k].toLocaleString()}`)
                    .join(" · ") || "—"}
                  {p.cardCompany ? ` (${p.cardCompany})` : ""}
                </td>
                <td className={`${td} max-w-[160px] truncate`} title={p.voidReason ? `무효: ${p.voidReason}` : (p.memo ?? undefined)}>
                  {p.voidedAt ? `무효 — ${p.voidReason ?? ""}` : (p.memo ?? "")}
                </td>
                <td className={`${td} text-right`}>
                  {!p.voidedAt && !p.refBuybackId ? (
                    <button type="button" onClick={() => voidRow(p)} className="h-6 px-2 rounded border border-line hover:bg-surface text-[11px]">
                      무효
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows !== null && rows.length === 0 ? (
          <div className="p-4 text-center text-caption text-[12px]">
            결제 줄이 없습니다. 판매 때 받은 돈은 판매 전표에 있고 여기에는 그 뒤에 받은 돈만 적힙니다.
          </div>
        ) : null}
      </div>
    </div>
  );
}
