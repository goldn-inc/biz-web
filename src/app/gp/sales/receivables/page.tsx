"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_PARTY_PAYMENT_LABEL,
  gram,
  krw,
  kstDateTime,
  kstToday,
  type GpPartyPayment,
  type GpPartyPaymentKind,
  type GpReceivableRow,
} from "@/lib/gp";
import { donOf } from "@/lib/wholesaleCalc";

const field = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";
const th = "px-2 py-1.5 border border-line bg-surface text-[12px] font-semibold text-caption whitespace-nowrap";
const td = "px-2 py-1.5 border border-line text-[13px] whitespace-nowrap";
const signed = (v: number, f: (x: number) => string) => <span className={v < 0 ? "text-red-600" : ""}>{f(v)}</span>;

/**
 * 미수현황(골드펜 판매관리 > 미수현황, 11-20 4단계) — 거래처별 미수 순금·금액(저장 안 함, 판매 − 결제·DC + 환불).
 * 거래처를 누르면 아래에 결제 줄 목록과 결제·DC·환불 적기. 결제는 금&현금 시재에 자동으로 안 들어간다.
 * @returns 미수현황 화면
 */
export default function GpReceivablesPage() {
  const { token } = useBizSession();
  const [asOf, setAsOf] = useState(kstToday);
  const [qInput, setQInput] = useState("");
  const [query, setQuery] = useState({ asOf: kstToday(), q: "", all: false });
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<{ asOf: string; rows: GpReceivableRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<GpReceivableRow | null>(null);
  const [payments, setPayments] = useState<GpPartyPayment[] | null>(null);
  const [form, setForm] = useState<{ kind: GpPartyPaymentKind; paidOn: string; pureGram: string; krw: string; memo: string }>({
    kind: "PAYMENT",
    paidOn: kstToday(),
    pureGram: "",
    krw: "",
    memo: "",
  });
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const requestId = useRef<string>(crypto.randomUUID());
  /** 취소할 결제 줄 — 그 줄 안에서 사유를 적고 확인한다(막는 대화상자 대신). */
  const [cancelFor, setCancelFor] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  useEffect(() => {
    let alive = true;
    const qs = new URLSearchParams({ asOf: query.asOf });
    if (query.q) qs.set("q", query.q);
    if (query.all) qs.set("all", "true");
    void bizApiFetch<{ asOf: string; rows: GpReceivableRow[] }>(`/biz/gp/receivables?${qs.toString()}`, { token })
      .then((r) => {
        if (!alive) return;
        setData(r);
        setError(null);
      })
      .catch((e) => {
        if (alive) setError(e instanceof BizApiError ? e.message : "미수현황을 불러오지 못했습니다.");
      });
    return () => {
      alive = false;
    };
  }, [token, query, tick]);

  const pickedId = picked?.supplierId ?? null;
  useEffect(() => {
    if (!pickedId) return;
    let alive = true;
    void bizApiFetch<{ payments: GpPartyPayment[] }>(`/biz/gp/party-payments?supplierId=${pickedId}`, { token })
      .then((r) => {
        if (alive) setPayments(r.payments);
      })
      .catch(() => {
        if (alive) setPayments([]);
      });
    return () => {
      alive = false;
    };
  }, [token, pickedId, tick]);

  const save = async () => {
    if (!picked) return;
    const pure = Number(form.pureGram) || 0;
    const won = Number(form.krw) || 0;
    if (pure <= 0 && won <= 0) {
      setFormError("금(g)이나 돈을 넣으세요.");
      return;
    }
    setBusy(true);
    setFormError(null);
    setFlash(null);
    try {
      await bizApiFetch("/biz/gp/party-payments", {
        method: "POST",
        token,
        body: {
          clientRequestId: requestId.current,
          supplierId: picked.supplierId,
          paidOn: form.paidOn,
          kind: form.kind,
          ...(pure > 0 ? { pureGram: pure } : {}),
          ...(won > 0 ? { krw: won } : {}),
          ...(form.memo.trim() ? { memo: form.memo.trim() } : {}),
        },
      });
      requestId.current = crypto.randomUUID();
      setFlash(`${picked.supplierName} ${GP_PARTY_PAYMENT_LABEL[form.kind]}을(를) 적었습니다.`);
      setForm({ ...form, pureGram: "", krw: "", memo: "" });
      setTick((t) => t + 1);
    } catch (e) {
      setFormError(e instanceof BizApiError ? e.message : "적지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (p: GpPartyPayment) => {
    const reason = cancelReason.trim();
    if (!reason) {
      setFormError("취소 사유를 적으세요.");
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await bizApiFetch(`/biz/gp/party-payments/${p.id}/cancel`, { method: "POST", token, body: { reason } });
      setFlash("결제 줄을 취소했습니다.");
      setCancelFor(null);
      setCancelReason("");
      setTick((t) => t + 1);
    } catch (e) {
      setFormError(e instanceof BizApiError ? e.message : "취소하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const rows = data?.rows ?? [];
  const sumPure = (rs: GpReceivableRow[], f: (r: GpReceivableRow) => number) => Math.round(rs.reduce((a, r) => a + f(r), 0) * 1000) / 1000;
  const columns: Array<GpColumn<GpReceivableRow>> = [
    {
      key: "name",
      head: "거래처",
      cell: (r) => (
        <button type="button" onClick={() => setPicked(r)} className="text-primary font-semibold hover:underline">
          {r.supplierName}
        </button>
      ),
      text: (r) => r.supplierName,
    },
    { key: "mgr", head: "담당자", cell: (r) => r.managerName ?? "" },
    { key: "sp", head: "판매", group: "순금(g)", align: "r", cell: (r) => gram(r.salePureGram), text: (r) => r.salePureGram, sum: (rs) => gram(sumPure(rs, (r) => r.salePureGram)) },
    { key: "pp", head: "결제·DC", group: "순금(g)", align: "r", cell: (r) => gram(r.paidPureGram), text: (r) => r.paidPureGram, sum: (rs) => gram(sumPure(rs, (r) => r.paidPureGram)) },
    { key: "rp", head: "환불", group: "순금(g)", align: "r", cell: (r) => (r.refundPureGram ? gram(r.refundPureGram) : ""), text: (r) => r.refundPureGram },
    {
      key: "dp",
      head: "미수",
      group: "순금(g)",
      align: "r",
      cell: (r) => <b>{signed(r.duePureGram, gram)}</b>,
      text: (r) => r.duePureGram,
      sum: (rs) => <b>{gram(sumPure(rs, (r) => r.duePureGram))}</b>,
    },
    { key: "dd", head: "미수 돈", group: "순금(g)", align: "r", cell: (r) => donOf(r.duePureGram).toLocaleString("ko-KR"), text: (r) => donOf(r.duePureGram) },
    { key: "sk", head: "판매", group: "금액(원)", align: "r", cell: (r) => krw(r.saleKrw), text: (r) => r.saleKrw, sum: (rs) => krw(rs.reduce((a, r) => a + r.saleKrw, 0)) },
    { key: "pk", head: "결제·DC", group: "금액(원)", align: "r", cell: (r) => krw(r.paidKrw), text: (r) => r.paidKrw, sum: (rs) => krw(rs.reduce((a, r) => a + r.paidKrw, 0)) },
    { key: "rk", head: "환불", group: "금액(원)", align: "r", cell: (r) => (r.refundKrw ? krw(r.refundKrw) : ""), text: (r) => r.refundKrw },
    {
      key: "dk",
      head: "미수",
      group: "금액(원)",
      align: "r",
      cell: (r) => <b>{signed(r.dueKrw, krw)}</b>,
      text: (r) => r.dueKrw,
      sum: (rs) => <b>{krw(rs.reduce((a, r) => a + r.dueKrw, 0))}</b>,
    },
    { key: "last", head: "마지막 판매", align: "c", cell: (r) => r.lastSaleOn ?? "" },
    {
      key: "limit",
      head: "결제제한",
      align: "c",
      cell: (r) => (r.payLimitDays == null ? "" : <span className={r.overdue ? "text-red-600 font-semibold" : ""}>{r.payLimitDays}일{r.overdue ? " 지남" : ""}</span>),
      text: (r) => (r.payLimitDays == null ? "" : `${r.payLimitDays}일${r.overdue ? " 지남" : ""}`),
    },
  ];

  const detail = picked ? (
    <section className="mt-4 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <h2 className="m-0 text-[15px] font-bold">{picked.supplierName}</h2>
        <span className="text-[12px] text-caption tabular-nums">
          미수 {gram(picked.duePureGram)}g · {krw(picked.dueKrw)}
        </span>
        <Link href={`/gp/sales?saleKind=WHOLESALE&supplierId=${picked.supplierId}`} className="text-[12px] text-primary hover:underline">
          이 거래처 판매 내역 →
        </Link>
        <button type="button" onClick={() => setPicked(null)} className="ml-auto text-caption hover:text-ink text-[12px]">
          닫기
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 mb-2">
        <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as GpPartyPaymentKind })} aria-label="구분" className={field}>
          <option value="PAYMENT">결제</option>
          <option value="DC">DC</option>
          <option value="REFUND">환불(돌려줌)</option>
        </select>
        <input type="date" value={form.paidOn} onChange={(e) => setForm({ ...form, paidOn: e.target.value })} aria-label="날짜" className={field} />
        <input value={form.pureGram} onChange={(e) => setForm({ ...form, pureGram: e.target.value })} inputMode="decimal" placeholder="금(순금 g)" aria-label="금 순금 g" className={`${field} w-32 text-right`} />
        <input value={form.krw} onChange={(e) => setForm({ ...form, krw: e.target.value.replace(/[^\d]/g, "") })} inputMode="numeric" placeholder="돈(원)" aria-label="돈 원" className={`${field} w-36 text-right`} />
        <input value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })} placeholder="메모" aria-label="메모" maxLength={200} className={`${field} w-48`} />
        <button type="button" disabled={busy} onClick={() => void save()} className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
          적기
        </button>
        <span className="text-[11px] text-caption">결제는 금&현금 시재에 자동으로 안 들어갑니다. 환불은 돌려줄 잔액(음수 미수)까지만.</span>
        {formError ? (
          <span role="alert" className="text-[12px] text-red-600 font-semibold">
            {formError}
          </span>
        ) : null}
      </div>
      <table className="border-collapse">
        <thead>
          <tr>
            {["날짜", "구분", "순금(g)", "금액(원)", "메모", "적은 시각", ""].map((h) => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(payments ?? []).length === 0 ? (
            <tr>
              <td className={`${td} text-center text-caption`} colSpan={7}>
                {payments === null ? "불러오는 중…" : "결제 줄이 없습니다."}
              </td>
            </tr>
          ) : (
            (payments ?? []).map((p) => (
              <tr key={p.id} className={p.canceledAt ? "text-caption line-through" : ""}>
                <td className={td}>{p.paidOn}</td>
                <td className={td}>{GP_PARTY_PAYMENT_LABEL[p.kind]}{p.saleId ? " (판매 창)" : ""}</td>
                <td className={`${td} text-right tabular-nums`}>{p.pureGram ? gram(p.pureGram) : ""}</td>
                <td className={`${td} text-right tabular-nums`}>{p.krw ? krw(p.krw) : ""}</td>
                <td className={td}>{p.canceledAt ? `취소: ${p.cancelReason ?? ""}` : (p.memo ?? "")}</td>
                <td className={`${td} text-caption`}>{kstDateTime(p.createdAt)}</td>
                <td className={td}>
                  {p.canceledAt ? null : cancelFor === p.id ? (
                    <span className="flex items-center gap-1">
                      <input autoFocus value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="취소 사유" aria-label="취소 사유" maxLength={200} className="h-7 w-40 px-2 rounded-md border border-line text-[12px]" />
                      <button type="button" disabled={busy} onClick={() => void cancel(p)} className="h-7 px-2 rounded-md bg-red-600 text-white text-[12px] font-semibold disabled:opacity-40">
                        취소 확인
                      </button>
                      <button type="button" onClick={() => setCancelFor(null)} className="h-7 px-2 rounded-md border border-line text-[12px]">
                        그만
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setCancelFor(p.id);
                        setCancelReason("");
                      }}
                      className="h-7 px-2 rounded-md border border-line text-[12px] text-red-700 hover:bg-red-50 disabled:opacity-40"
                    >
                      취소
                    </button>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </section>
  ) : null;

  return (
    <GpListPage
      title="미수현황"
      filters={
        <>
          <span className="text-[12px] font-bold text-caption">기준일</span>
          <input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} aria-label="기준일" className={field} />
          <input
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && setQuery({ ...query, asOf, q: qInput.trim() })}
            placeholder="거래처 이름"
            aria-label="거래처 검색"
            className={`${field} w-48`}
          />
          <button type="button" onClick={() => setQuery({ ...query, asOf, q: qInput.trim() })} className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold">
            검색
          </button>
          <label className="flex items-center gap-1.5 text-[13px] select-none">
            <input type="checkbox" checked={query.all} onChange={(e) => setQuery({ ...query, all: e.target.checked })} className="accent-primary" />
            미수 0 인 거래처도
          </label>
          <Link href="/gp/sales/new" className="ml-auto h-8 px-3 inline-flex items-center rounded-md border border-line hover:bg-surface">
            도매 판매 등록
          </Link>
        </>
      }
      search={<span className="text-[11px] text-caption">미수 = 판매(반품 줄 제외) − 결제·DC + 환불. 순금은 금으로, 금액은 돈으로 따로 갚습니다. 빨간 숫자는 매장이 돌려줄 것.</span>}
      total={data ? rows.length : null}
      columns={columns}
      rows={rows}
      rowKey={(r) => r.supplierId}
      rowClass={(r) => (r.supplierId === pickedId ? "bg-primary/10" : "")}
      loading={data === null && !error}
      error={error}
      empty="미수가 남은 거래처가 없습니다."
      sumLabel={`${data?.asOf ?? ""} 기준 합계`}
      xlsName="미수현황"
      flash={flash}
      below={detail}
    />
  );
}
