"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { RevealReasonForm } from "@/components/gp/RevealReasonForm";
import { CustomerFormModal } from "@/components/gp/CustomerFormModal";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_APPOINTMENT_STATUS_LABEL,
  GP_CONSULT_METHOD_LABEL,
  GP_CONTRACT_TYPE_LABEL,
  GP_RETAIL_STAGE_LABEL,
  krw,
  kstYmdHm,
  type GpAppointmentRow,
  type GpConsultRow,
  type GpCustomerReveal,
  type GpCustomerRow,
  type GpReferrerRow,
  type GpRetailOrderLine,
  type GpStaffRow,
  type GpBuybackRow,
} from "@/lib/gp";

type Balance = { receivable: number; received: number; balance: number };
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
  lines: Array<{ id: string; name: string; salePrice: number; returned: boolean }>;
};
type PaymentRow = {
  id: string;
  kind: "PAYMENT" | "REFUND" | "INITIAL";
  saleNo: number | null;
  paidOn: string;
  total: number;
  openingAmount: number;
  memo: string | null;
  voidedAt: string | null;
};

type CardData = {
  customer: GpCustomerRow;
  balance: Balance | null;
  orders: GpRetailOrderLine[];
  sales: SaleRow[];
  payments: PaymentRow[];
  consults: GpConsultRow[];
  appointments: GpAppointmentRow[];
  buybacks: GpBuybackRow[];
};

const PAY_LABEL = { PAYMENT: "받은 돈", REFUND: "돌려준 돈", INITIAL: "초기 잔액" } as const;

/**
 * KST 기준 오늘에서 며칠 옮긴 날짜.
 * @param days 더할 날 수
 * @returns YYYY-MM-DD
 */
function kstDay(days: number): string {
  return new Date(Date.now() + 9 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * GP 고객 카드 — 한 손님의 주문·판매·잔금·결제·상담·예약을 한 화면에. 새 API 없이 기존 목록 API 를 고객으로 걸러 모은다.
 * 연락처는 가린 값, 원문은 「연락처 보기」(열람 기록).
 * @returns 고객 카드 화면
 */
export default function GpCustomerCardPage() {
  const { token } = useBizSession();
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [data, setData] = useState<CardData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState(false);
  const [staff, setStaff] = useState<GpStaffRow[]>([]);
  const [referrers, setReferrers] = useState<GpReferrerRow[]>([]);
  const [revealed, setRevealed] = useState<GpCustomerReveal | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [askReveal, setAskReveal] = useState(false);
  const [revealBusy, setRevealBusy] = useState(false);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    const q = encodeURIComponent(id);
    void Promise.all([
      bizApiFetch<GpCustomerRow>(`/biz/gp/customers/${q}`, { token }),
      bizApiFetch<Balance>(`/biz/gp/customer-balances/${q}`, { token }).catch(() => null),
      bizApiFetch<{ lines: GpRetailOrderLine[] }>(`/biz/gp/orders?customerId=${q}&kind=ALL&pageSize=200`, { token }),
      bizApiFetch<{ sales: SaleRow[] }>(`/biz/gp/sales?customerId=${q}&status=ALL&limit=200`, { token }),
      bizApiFetch<{ payments: PaymentRow[] }>(`/biz/gp/customer-payments?customerId=${q}`, { token }),
      bizApiFetch<{ consults: GpConsultRow[] }>(`/biz/gp/consults?customerId=${q}&pageSize=100`, { token }),
      bizApiFetch<{ appointments: GpAppointmentRow[] }>(
        `/biz/gp/appointments?customerId=${q}&from=${kstDay(-365)}&to=${kstDay(365)}`,
        { token },
      ),
      bizApiFetch<{ buybacks: GpBuybackRow[] }>(
        `/biz/gp/buybacks?customerId=${q}&from=${kstDay(-3650)}&to=${kstDay(0)}&pageSize=100`,
        { token },
      ),
    ])
      .then(([customer, balance, orders, sales, payments, consults, appts, buybacks]) => {
        if (!cancelled) {
          setData({
            customer,
            balance,
            orders: orders.lines,
            sales: sales.sales,
            payments: payments.payments,
            consults: consults.consults,
            appointments: appts.appointments,
            buybacks: buybacks.buybacks,
          });
          setLoadError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof BizApiError ? e.message : "고객 카드를 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, id, reload]);

  const openEdit = useCallback(() => {
    void Promise.all([
      bizApiFetch<{ staff: GpStaffRow[] }>("/biz/gp/staff", { token }),
      bizApiFetch<{ referrers: GpReferrerRow[] }>("/biz/gp/referrers", { token }),
    ])
      .then(([s, r]) => {
        setStaff(s.staff);
        setReferrers(r.referrers);
      })
      .catch(() => {
        // 드롭다운 원천이 비어도 수정 창은 연다.
      })
      .finally(() => setEditing(true));
  }, [token]);

  const reveal = useCallback(
    (reason: string) => {
      setRevealError(null);
      setRevealBusy(true);
      void bizApiFetch<GpCustomerReveal>(`/biz/gp/customers/${encodeURIComponent(id)}/reveal`, {
        method: "POST",
        token,
        body: { reason },
      })
        .then((r) => {
          setRevealed(r);
          setAskReveal(false);
        })
        .catch((e) => setRevealError(e instanceof BizApiError ? e.message : "연락처를 열지 못했습니다."))
        .finally(() => setRevealBusy(false));
    },
    [id, token],
  );

  if (loadError) return <div className="p-6 text-center text-red-600">{loadError}</div>;
  if (!data) return <div className="p-6 text-center text-caption">불러오는 중…</div>;
  const c = data.customer;
  const openOrders = data.orders.filter((o) => o.stage !== "DELIVERED" && o.stage !== "CANCELED");
  const nextAppt = data.appointments
    .filter((a) => a.status === "SCHEDULED" && new Date(a.scheduledAt).getTime() >= now - 3600_000)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0];

  const box = "rounded-lg border border-line bg-white";
  const head = "px-3 py-2 border-b border-line flex items-center gap-2";
  const th = "px-2 py-1 text-left font-bold text-[11px] text-caption whitespace-nowrap";
  const td = "px-2 py-1 whitespace-nowrap text-[12px]";
  const dl = "grid grid-cols-[88px_1fr] gap-y-1 text-[12px]";

  return (
    <div className="flex-1 overflow-auto bg-surface/40">
      <div className="px-4 pt-3 pb-2 bg-white border-b border-line flex flex-wrap items-center gap-2">
        <Link href="/gp/customers" className="text-caption hover:text-ink text-[12px]">
          ← 고객 목록
        </Link>
        <h1 className="text-[16px] font-bold">{c.name}</h1>
        <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-surface">{GP_CONTRACT_TYPE_LABEL[c.contractType]}</span>
        {c.grade ? <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-800">{c.grade}</span> : null}
        {c.deleteRequestedAt ? (
          <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-red-50 text-red-700">삭제 요청됨</span>
        ) : null}
        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={() => setReload((n) => n + 1)} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
            새로고침
          </button>
          <Link href="/gp/orders" className="h-8 px-3 inline-flex items-center rounded-md border border-line hover:bg-surface">
            주문 등록
          </Link>
          <Link href={`/gp/sales/new?kind=CASH&customerId=${encodeURIComponent(id)}`} className="h-8 px-3 inline-flex items-center rounded-md border border-line hover:bg-surface">
            판매 등록
          </Link>
          <button type="button" onClick={openEdit} className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold">
            고객 수정
          </button>
        </div>
      </div>

      <div className="p-4 grid grid-cols-[380px_1fr] gap-4 items-start">
        {/* 왼쪽: 손님 정보·잔금 */}
        <div className="space-y-4">
          <section className={box}>
            <div className={head}>
              <h2 className="font-bold text-[13px]">잔금</h2>
              <Link href="/gp/sales/balances" className="ml-auto text-primary text-[12px] hover:underline">
                고객잔금 →
              </Link>
            </div>
            <div className="p-3">
              <div
                className={`text-[22px] font-bold tabular-nums ${
                  (data.balance?.balance ?? 0) > 0 ? "text-red-600" : (data.balance?.balance ?? 0) < 0 ? "text-primary" : ""
                }`}
              >
                {data.balance ? krw(data.balance.balance) : "—"}
              </div>
              <div className="text-caption text-[12px] tabular-nums">
                받을 돈 {krw(data.balance?.receivable ?? 0)} · 받은 돈 {krw(data.balance?.received ?? 0)}
                {(data.balance?.balance ?? 0) < 0 ? " · 음수 = 돌려줄 돈·선수금" : ""}
              </div>
            </div>
          </section>

          <section className={box}>
            <div className={head}>
              <h2 className="font-bold text-[13px]">손님 정보</h2>
              {!revealed && !askReveal ? (
                <button type="button" onClick={() => setAskReveal(true)} className="ml-auto h-7 px-2 rounded-md border border-line hover:bg-surface text-[12px]" title="원문 보기 — 열람 기록이 남습니다">
                  연락처 보기
                </button>
              ) : null}
            </div>
            <div className="p-3 space-y-3">
              {askReveal && !revealed ? (
                <RevealReasonForm busy={revealBusy} onSubmit={reveal} onCancel={() => setAskReveal(false)} />
              ) : null}
              <dl className={dl}>
                <dt className="text-caption">연락처</dt>
                <dd className="tabular-nums">{revealed?.phone ?? c.phoneMasked ?? "—"}</dd>
                <dt className="text-caption">생일</dt>
                <dd className="tabular-nums">{c.birthday ? `${c.birthday}${c.birthdayLunar ? " (음)" : ""}` : "—"}</dd>
                <dt className="text-caption">이메일</dt>
                <dd>{revealed?.email ?? (c.hasEmail ? "있음(가림)" : "—")}</dd>
                <dt className="text-caption">배우자</dt>
                <dd>
                  {c.spouseName ?? "—"}
                  {c.spouseName ? <span className="ml-1 tabular-nums text-caption">{revealed?.spousePhone ?? c.spousePhoneMasked ?? ""}</span> : null}
                </dd>
                <dt className="text-caption">배우자 생일</dt>
                <dd className="tabular-nums">{c.spouseBirthday ? `${c.spouseBirthday}${c.spouseBirthdayLunar ? " (음)" : ""}` : "—"}</dd>
                <dt className="text-caption">결혼기념일</dt>
                <dd className="tabular-nums">{c.weddingAnniversary ?? "—"}</dd>
                <dt className="text-caption">주소</dt>
                <dd>{revealed?.address ?? (c.hasAddress ? "있음(가림)" : "—")}</dd>
              </dl>
              {revealed ? <div className="text-caption text-[11px]">원문을 열었습니다 — 열람이 기록되었습니다.</div> : null}
              {revealError ? <div className="text-red-600 text-[12px]">{revealError}</div> : null}
              <dl className={dl}>
                <dt className="text-caption">등록일</dt>
                <dd className="tabular-nums">{c.registeredOn}</dd>
                <dt className="text-caption">담당자</dt>
                <dd>
                  {c.managerName ?? "—"}
                  {c.subManagerName ? ` · 보조 ${c.subManagerName}` : ""}
                </dd>
                <dt className="text-caption">상담장소</dt>
                <dd>{c.consultPlace ?? "—"}</dd>
                <dt className="text-caption">방문경로</dt>
                <dd>{c.visitRoute ?? "—"}</dd>
                <dt className="text-caption">소개자</dt>
                <dd>{c.referrerName ?? "—"}</dd>
                <dt className="text-caption">광고 문자</dt>
                <dd>{c.marketingConsent ? "수신 동의" : "동의 안 함"}</dd>
                <dt className="text-caption">비고</dt>
                <dd className="whitespace-pre-wrap">{c.memo ?? "—"}</dd>
              </dl>
            </div>
          </section>

          <section className={box}>
            <div className={head}>
              <h2 className="font-bold text-[13px]">다음 예약</h2>
              <Link href="/gp/customers/appointments" className="ml-auto text-primary text-[12px] hover:underline">
                예약관리 →
              </Link>
            </div>
            <div className="p-3 text-[12px]">
              {nextAppt ? (
                <>
                  <div className="font-bold tabular-nums">{kstYmdHm(nextAppt.scheduledAt)}</div>
                  <div className="text-caption">
                    {nextAppt.staffName ?? "담당 없음"} · {nextAppt.content ?? ""}
                  </div>
                </>
              ) : (
                <span className="text-caption">잡힌 예약이 없습니다.</span>
              )}
            </div>
          </section>
        </div>

        {/* 오른쪽: 거래 이력 */}
        <div className="space-y-4 min-w-0">
          <section className={box}>
            <div className={head}>
              <h2 className="font-bold text-[13px]">주문</h2>
              <span className="text-caption text-[12px]">
                진행 중 {openOrders.length} · 전체 {data.orders.length}줄
              </span>
            </div>
            {data.orders.length === 0 ? (
              <div className="p-3 text-caption text-[12px]">주문이 없습니다.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={th}>주문</th>
                      <th className={th}>단계</th>
                      <th className={th}>접수일</th>
                      <th className={th}>모델</th>
                      <th className={th}>재질</th>
                      <th className={th}>사이즈</th>
                      <th className={th}>입고예정</th>
                      <th className={th}>방문일</th>
                      <th className={th}>재고</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.map((o) => (
                      <tr key={o.lineId} className="border-t border-line/60">
                        <td className={`${td} tabular-nums`}>
                          {o.orderNo}-{o.lineNo}
                        </td>
                        <td className={td}>{GP_RETAIL_STAGE_LABEL[o.stage]}</td>
                        <td className={`${td} tabular-nums`}>{o.receivedOn}</td>
                        <td className={td}>{o.modelName ?? "—"}</td>
                        <td className={td}>{o.material ?? "—"}</td>
                        <td className={td}>{o.size ?? "—"}</td>
                        <td className={`${td} tabular-nums`}>{o.dueInOn ?? "—"}</td>
                        <td className={`${td} tabular-nums`}>{o.visitOn ?? "—"}</td>
                        <td className={`${td} tabular-nums`}>{o.itemSerial ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className={box}>
            <div className={head}>
              <h2 className="font-bold text-[13px]">판매</h2>
              <span className="text-caption text-[12px]">{data.sales.length}건</span>
              <Link href="/gp/sales/returns" className="ml-auto text-primary text-[12px] hover:underline">
                반품하기 →
              </Link>
            </div>
            {data.sales.length === 0 ? (
              <div className="p-3 text-caption text-[12px]">판매가 없습니다.</div>
            ) : (
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={th}>판매</th>
                    <th className={th}>일시</th>
                    <th className={th}>품목</th>
                    <th className={`${th} text-right`}>판매 합</th>
                    <th className={`${th} text-right`}>판매 때 받은 돈</th>
                    <th className={th}>상태</th>
                  </tr>
                </thead>
                <tbody>
                  {data.sales.map((s) => (
                    <tr key={s.id} className="border-t border-line/60">
                      <td className={`${td} tabular-nums`}>#{s.saleNo}</td>
                      <td className={`${td} tabular-nums`}>{kstYmdHm(s.soldAt)}</td>
                      <td className={`${td} max-w-[320px] truncate`}>
                        {s.lines.map((l) => `${l.name}${l.returned ? "(반품)" : ""}`).join(", ")}
                      </td>
                      <td className={`${td} text-right tabular-nums`}>{krw(s.totalAmount)}</td>
                      <td className={`${td} text-right tabular-nums`}>
                        {krw(s.cashAmount + s.transferAmount + s.cardAmount + s.goldAmount + s.etcAmount + s.pointAmount)}
                      </td>
                      <td className={td}>{s.status === "COMPLETED" ? "완료" : "취소"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className={box}>
            <div className={head}>
              <h2 className="font-bold text-[13px]">고금 매입</h2>
              <span className="text-caption text-[12px]">{data.buybacks.length}건</span>
              <Link href={`/gp/buybacks/new?customerId=${encodeURIComponent(data.customer.id)}`} className="ml-auto text-primary text-[12px] hover:underline">
                매입 등록 →
              </Link>
            </div>
            {data.buybacks.length === 0 ? (
              <div className="p-3 text-caption text-[12px]">이 손님에게서 산 것이 없습니다.</div>
            ) : (
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={th}>전표</th>
                    <th className={th}>매입일</th>
                    <th className={th}>품목</th>
                    <th className={`${th} text-right`}>매입 총액</th>
                    <th className={th}>상태</th>
                  </tr>
                </thead>
                <tbody>
                  {data.buybacks.map((b) => (
                    <tr key={b.id} className="border-t border-line/60">
                      <td className={`${td} tabular-nums`}>
                        <Link href={`/gp/buybacks/${b.id}`} className="text-primary hover:underline">
                          #{b.buybackNo}
                        </Link>
                      </td>
                      <td className={`${td} tabular-nums`}>{b.boughtOn}</td>
                      <td className={`${td} max-w-[320px] truncate`}>{b.itemsSummary}</td>
                      <td className={`${td} text-right tabular-nums`}>{krw(b.totalAmount)}</td>
                      <td className={td}>{b.status === "COMPLETED" ? "완료" : "취소"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <div className="grid grid-cols-2 gap-4">
            <section className={box}>
              <div className={head}>
                <h2 className="font-bold text-[13px]">결제 줄</h2>
                <span className="text-caption text-[12px]">판매 뒤 받은·돌려준 돈</span>
              </div>
              {data.payments.length === 0 ? (
                <div className="p-3 text-caption text-[12px]">결제 줄이 없습니다.</div>
              ) : (
                <ul className="divide-y divide-line/60">
                  {data.payments.slice(0, 12).map((p) => (
                    <li key={p.id} className={`px-3 py-1.5 text-[12px] flex gap-2 ${p.voidedAt ? "text-caption line-through" : ""}`}>
                      <span className="tabular-nums">{p.paidOn}</span>
                      <span>{PAY_LABEL[p.kind]}</span>
                      {p.saleNo ? <span className="text-caption">#{p.saleNo}</span> : null}
                      <span className="ml-auto tabular-nums font-semibold">
                        {krw(p.kind === "INITIAL" ? p.openingAmount : p.kind === "REFUND" ? -p.total : p.total)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={box}>
              <div className={head}>
                <h2 className="font-bold text-[13px]">상담·예약</h2>
                <Link href="/gp/customers/consults" className="ml-auto text-primary text-[12px] hover:underline">
                  상담관리 →
                </Link>
              </div>
              {data.consults.length + data.appointments.length === 0 ? (
                <div className="p-3 text-caption text-[12px]">상담·예약 기록이 없습니다.</div>
              ) : (
                <ul className="divide-y divide-line/60">
                  {[
                    ...data.consults.map((x) => ({
                      at: x.consultedAt,
                      key: `c-${x.id}`,
                      label: `상담 · ${GP_CONSULT_METHOD_LABEL[x.method]}`,
                      text: [x.item, x.content].filter(Boolean).join(" — "),
                    })),
                    ...data.appointments.map((x) => ({
                      at: x.scheduledAt,
                      key: `a-${x.id}`,
                      label: `예약 · ${GP_APPOINTMENT_STATUS_LABEL[x.status]}`,
                      text: x.content ?? "",
                    })),
                  ]
                    .sort((a, b) => b.at.localeCompare(a.at))
                    .slice(0, 12)
                    .map((x) => (
                      <li key={x.key} className="px-3 py-1.5 text-[12px]">
                        <span className="tabular-nums mr-2">{kstYmdHm(x.at)}</span>
                        <span className="font-semibold mr-2">{x.label}</span>
                        <span className="text-caption">{x.text}</span>
                      </li>
                    ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </div>

      {editing ? (
        <CustomerFormModal
          token={token}
          customer={c}
          staff={staff}
          referrers={referrers}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setReload((n) => n + 1);
          }}
        />
      ) : null}
    </div>
  );
}
