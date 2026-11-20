"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_ANNIVERSARY_KIND_LABEL,
  GP_APPOINTMENT_STATUS_LABEL,
  kstYmdHm,
  type GpAnniversaryKind,
  type GpCalendar,
} from "@/lib/gp";

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

const KIND_CLASS: Record<GpAnniversaryKind, string> = {
  BIRTHDAY: "bg-amber-50 text-amber-800",
  SPOUSE_BIRTHDAY: "bg-primary/5 text-primary",
  WEDDING: "bg-pink-50 text-pink-800",
};

/**
 * 달을 앞뒤로 옮긴다.
 * @param month YYYY-MM
 * @param delta 옮길 달 수
 * @returns YYYY-MM
 */
function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

/**
 * GP 기념일 — 한 달 달력에 고객 생일·배우자 생일·결혼기념일과 방문 예약을 함께 띄운다.
 * 음력 생일은 저장된 음력 월·일 자리에 (음) 표시만 한다(양력 환산 없음).
 * @returns 기념일 달력 화면
 */
export default function GpAnniversariesPage() {
  const { token } = useBizSession();
  const [today] = useState(() => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10));
  const [month, setMonth] = useState(today.slice(0, 7));
  const [data, setData] = useState<GpCalendar | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void bizApiFetch<GpCalendar>(`/biz/gp/calendar?month=${month}`, { token })
      .then((r) => {
        if (!cancelled) {
          setData(r);
          setLoadError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof BizApiError ? e.message : "달력을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, month]);

  const cells = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const out: Array<string | null> = Array.from({ length: firstDow }, () => null);
    for (let d = 1; d <= last; d += 1) out.push(`${month}-${String(d).padStart(2, "0")}`);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [month]);

  const byDay = useMemo(() => {
    const map = new Map<string, { ann: GpCalendar["anniversaries"]; appt: GpCalendar["appointments"] }>();
    const slot = (d: string) => {
      if (!map.has(d)) map.set(d, { ann: [], appt: [] });
      return map.get(d)!;
    };
    for (const a of data?.anniversaries ?? []) slot(a.date).ann.push(a);
    for (const a of data?.appointments ?? []) slot(kstYmdHm(a.scheduledAt).slice(0, 10)).appt.push(a);
    return map;
  }, [data]);

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 pt-3 pb-2 border-b border-line bg-white">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight">기념일</h1>
          <button type="button" aria-label="이전 달" onClick={() => setMonth((m) => shiftMonth(m, -1))} className="h-8 px-2 rounded-md border border-line hover:bg-surface">
            ◀
          </button>
          <input
            type="month"
            aria-label="달"
            value={month}
            onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="h-8 px-2 rounded-md border border-line bg-white"
          />
          <button type="button" aria-label="다음 달" onClick={() => setMonth((m) => shiftMonth(m, 1))} className="h-8 px-2 rounded-md border border-line hover:bg-surface">
            ▶
          </button>
          <span className="text-caption text-[12px]">
            {data
              ? `기념일 ${data.anniversaries.length}건 · 예약 ${data.appointments.length}건`
              : loadError
                ? ""
                : "불러오는 중…"}
          </span>
          <div className="ml-auto flex items-center gap-2 text-[12px]">
            {(Object.keys(GP_ANNIVERSARY_KIND_LABEL) as GpAnniversaryKind[]).map((k) => (
              <span key={k} className={`px-1.5 py-0.5 rounded ${KIND_CLASS[k]}`}>
                {GP_ANNIVERSARY_KIND_LABEL[k]}
              </span>
            ))}
            <span className="px-1.5 py-0.5 rounded bg-primary/5 text-primary">예약</span>
            <Link href="/gp/customers/appointments" className="text-primary hover:underline">
              예약관리 →
            </Link>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-white p-3">
        {loadError ? (
          <div className="p-6 text-center text-red-600">{loadError}</div>
        ) : (
          <div className="grid grid-cols-7 border-l border-t border-line min-w-[840px]">
            {WEEK.map((w, i) => (
              <div
                key={w}
                className={`px-2 py-1 border-r border-b border-line text-[12px] font-bold bg-surface ${
                  i === 0 ? "text-red-600" : i === 6 ? "text-blue-600" : "text-caption"
                }`}
              >
                {w}
              </div>
            ))}
            {cells.map((day, i) => {
              const items = day ? byDay.get(day) : undefined;
              return (
                <div
                  key={day ?? `blank-${i}`}
                  className={`min-h-[104px] px-1.5 py-1 border-r border-b border-line align-top ${
                    day ? "" : "bg-surface/50"
                  } ${day === today ? "ring-2 ring-inset ring-primary/40" : ""}`}
                >
                  {day ? (
                    <>
                      <div className={`text-[12px] font-bold tabular-nums ${i % 7 === 0 ? "text-red-600" : i % 7 === 6 ? "text-blue-600" : ""}`}>
                        {Number(day.slice(8))}
                      </div>
                      <ul className="mt-0.5 space-y-0.5">
                        {items?.ann.map((a) => (
                          <li
                            key={`${a.customerId}-${a.kind}`}
                            className={`px-1 rounded text-[11px] truncate ${KIND_CLASS[a.kind]}`}
                            title={`${a.customerName} — ${GP_ANNIVERSARY_KIND_LABEL[a.kind]} ${a.originalDate}${a.lunar ? " (음력)" : ""}`}
                          >
                            {a.name} {GP_ANNIVERSARY_KIND_LABEL[a.kind]}
                            {a.lunar ? " (음)" : ""}
                          </li>
                        ))}
                        {items?.appt.map((a) => (
                          <li
                            key={a.id}
                            className={`px-1 rounded text-[11px] truncate ${
                              a.status === "CANCELED" ? "bg-slate-100 text-slate-500 line-through" : "bg-primary/5 text-primary"
                            }`}
                            title={`${kstYmdHm(a.scheduledAt)} ${a.customerName ?? ""} — ${GP_APPOINTMENT_STATUS_LABEL[a.status]}`}
                          >
                            {kstYmdHm(a.scheduledAt).slice(11)} {a.customerName ?? "(삭제된 고객)"}
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
