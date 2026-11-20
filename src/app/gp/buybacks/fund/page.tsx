"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { krw } from "@/lib/gp";

type FundEntry = {
  id: string;
  entryType: "DEPOSIT" | "WITHDRAW" | "BUYBACK" | "BUYBACK_CANCEL";
  amount: number;
  refBuybackId: string | null;
  refBuybackNo: number | null;
  memo: string | null;
  entryDate: string;
  createdAt: string;
  runningBalance: number;
};
type FundLedger = { balance: number; entries: FundEntry[] };

const TYPE_LABEL: Record<FundEntry["entryType"], string> = {
  DEPOSIT: "넣음",
  WITHDRAW: "뺌",
  BUYBACK: "이체 매입",
  BUYBACK_CANCEL: "매입 취소",
};

/**
 * 고금 매입 이체 자금 — 회사가 매입에 쓰라고 넣은 돈. 넣은 만큼만 이체로 매입할 수 있다(현금은 시재가 막는다).
 * 줄은 고치거나 지우지 않고, 틀리면 반대로 한 줄 더 적는다.
 * @returns 매입 자금 화면
 */
export default function GpBuybackFundPage() {
  const { token } = useBizSession();
  const [data, setData] = useState<FundLedger | null>(null);
  const [kind, setKind] = useState<"DEPOSIT" | "WITHDRAW">("DEPOSIT");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const requestId = useRef<string>(crypto.randomUUID());

  useEffect(() => {
    let cancelled = false;
    void bizApiFetch<FundLedger>("/biz/gp/buybacks/fund", { token })
      .then((r) => {
        if (!cancelled) setData(r);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof BizApiError ? e.message : "매입 자금을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, reload]);

  const submit = () => {
    setError(null);
    setNotice(null);
    const v = Number(amount);
    if (!Number.isInteger(v) || v <= 0) return setError("금액을 원 단위 양수로 넣으세요.");
    if (kind === "WITHDRAW" && !memo.trim()) return setError("빼는 사유를 적으세요.");
    setBusy(true);
    void bizApiFetch<FundLedger>("/biz/gp/buybacks/fund", {
      method: "POST",
      token,
      idempotencyKey: requestId.current,
      body: { clientRequestId: requestId.current, entryType: kind, amount: v, memo: memo.trim() || undefined },
    })
      .then((r) => {
        setData(r);
        setNotice(`${kind === "DEPOSIT" ? "넣었습니다" : "뺐습니다"}: ${krw(v)}`);
        setAmount("");
        setMemo("");
        requestId.current = crypto.randomUUID();
        setReload((n) => n + 1);
      })
      .catch((e) => setError(e instanceof BizApiError ? e.message : "저장하지 못했습니다. 목록에 이미 들어갔는지 먼저 보세요."))
      .finally(() => setBusy(false));
  };

  const input = "h-8 px-2 rounded-md border border-line bg-white";
  const th = "px-2 py-1.5 text-left font-bold text-[12px] text-caption whitespace-nowrap";
  const td = "px-2 py-1.5 whitespace-nowrap";

  return (
    <div className="flex-1 overflow-auto bg-surface">
      <div className="max-w-[1180px] mx-auto p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Link href="/gp/buybacks" className="text-primary text-[12px] hover:underline">
            ← 고금 매입
          </Link>
          <h1 className="text-xl font-bold tracking-tight">매입 자금(이체)</h1>
        </div>
        <p className="text-caption text-[12px]">
          회사가 고금 매입에 쓰라고 넣은 돈입니다. 넣은 만큼만 이체로 매입할 수 있고, 이체 매입을 하면 여기서 빠지고 취소하면 돌아옵니다.
          현금 매입은 시재 잔액까지만 됩니다. 통장 입출금과 맞춰 볼 수 있게 메모에 은행 거래 내용을 적어 두세요.
        </p>

        <section className="rounded-md border border-line bg-white p-3 flex flex-wrap items-end gap-3">
          <div>
            <div className="text-[12px] text-caption font-bold">매입 자금 잔액</div>
            <div className="text-[20px] font-bold tabular-nums">{data ? krw(data.balance) : "…"}</div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <select aria-label="넣기·빼기" value={kind} onChange={(e) => setKind(e.target.value as "DEPOSIT" | "WITHDRAW")} className={input}>
              <option value="DEPOSIT">넣기</option>
              <option value="WITHDRAW">빼기</option>
            </select>
            <input aria-label="금액" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))} placeholder="금액(원)" className={`${input} w-36 text-right tabular-nums`} />
            <input aria-label="메모" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={kind === "WITHDRAW" ? "빼는 사유(필수)" : "메모(은행 거래 등)"} maxLength={300} className={`${input} w-64`} />
            <button type="button" disabled={busy} onClick={submit} className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
              {kind === "DEPOSIT" ? "넣기" : "빼기"}
            </button>
          </div>
        </section>
        {error ? <div className="text-red-600 font-semibold">{error}</div> : null}
        {notice ? <div className="text-emerald-700 font-semibold">{notice}</div> : null}

        <section className="rounded-md border border-line bg-white overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-line">
                <th className={th}>장부일</th>
                <th className={th}>구분</th>
                <th className={th}>내용</th>
                <th className={`${th} text-right`}>금액</th>
                <th className={`${th} text-right`}>잔액</th>
              </tr>
            </thead>
            <tbody>
              {data === null ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-caption">불러오는 중…</td>
                </tr>
              ) : data.entries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-caption">아직 넣은 매입 자금이 없습니다. 넣어야 이체로 매입할 수 있습니다.</td>
                </tr>
              ) : (
                data.entries.map((e) => (
                  <tr key={e.id} className="border-b border-line/60">
                    <td className={`${td} tabular-nums`}>{e.entryDate}</td>
                    <td className={td}>{TYPE_LABEL[e.entryType] ?? e.entryType}</td>
                    <td className={`${td} whitespace-normal`}>
                      {e.refBuybackId ? (
                        <Link href={`/gp/buybacks/${e.refBuybackId}`} className="text-primary hover:underline">
                          고금 매입 #{e.refBuybackNo}
                        </Link>
                      ) : (
                        (e.memo ?? "")
                      )}
                    </td>
                    <td className={`${td} text-right tabular-nums ${e.amount < 0 ? "text-red-600" : "text-emerald-700"}`}>
                      {e.amount > 0 ? "+" : ""}
                      {e.amount.toLocaleString()}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>{e.runningBalance.toLocaleString()}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
