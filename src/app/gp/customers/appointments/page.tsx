"use client";

import { useCallback, useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { CustomerPicker } from "@/components/gp/CustomerPicker";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_APPOINTMENT_STATUS_LABEL,
  isoToKstLocal,
  kstYmdHm,
  kstLocalToIso,
  type GpAppointmentRow,
  type GpAppointmentStatus,
  type GpStaffRow,
} from "@/lib/gp";

const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";

type Form = {
  customer: { id: string; name: string } | null;
  scheduledAt: string;
  staffId: string;
  content: string;
  status: GpAppointmentStatus;
};

/**
 * 달의 첫날·마지막 날.
 * @param month YYYY-MM
 * @returns [첫날, 마지막 날] YYYY-MM-DD
 */
function monthRange(month: string): [string, string] {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, "0")}`];
}

/**
 * 달을 앞뒤로 옮긴다.
 * @param month YYYY-MM
 * @param delta 옮길 달 수
 * @returns YYYY-MM
 */
function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

const STATUS_CLASS: Record<GpAppointmentStatus, string> = {
  SCHEDULED: "bg-primary/5 text-primary",
  DONE: "bg-emerald-50 text-emerald-700",
  CANCELED: "bg-slate-100 text-slate-500",
  NO_SHOW: "bg-red-50 text-red-700",
};

/**
 * GP 예약관리 — 달별 방문 예약 목록, 등록·수정, 상태(완료·취소·노쇼) 변경. 삭제 없이 취소로 남긴다.
 * @returns 예약관리 화면
 */
export default function GpAppointmentsPage() {
  const { token } = useBizSession();
  const [month, setMonth] = useState(() => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 7));
  const [status, setStatus] = useState<"" | GpAppointmentStatus>("");
  const [reload, setReload] = useState(0);
  const [rows, setRows] = useState<GpAppointmentRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [staff, setStaff] = useState<GpStaffRow[]>([]);
  const [editing, setEditing] = useState<{ id: string | null; form: Form } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void bizApiFetch<{ staff: GpStaffRow[] }>("/biz/gp/staff", { token })
      .then((r) => {
        if (!cancelled) setStaff(r.staff);
      })
      .catch(() => {
        // 담당자 목록이 비어도 예약은 볼 수 있다.
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    const [from, to] = monthRange(month);
    const params = new URLSearchParams({ from, to });
    if (status) params.set("status", status);
    void bizApiFetch<{ appointments: GpAppointmentRow[] }>(`/biz/gp/appointments?${params.toString()}`, { token })
      .then((r) => {
        if (!cancelled) {
          setRows(r.appointments);
          setLoadError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof BizApiError ? e.message : "예약을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, month, status, reload]);

  const openNew = () => {
    setSaveError(null);
    setEditing({
      id: null,
      form: { customer: null, scheduledAt: "", staffId: "", content: "", status: "SCHEDULED" },
    });
  };

  const openEdit = (a: GpAppointmentRow) => {
    setSaveError(null);
    setEditing({
      id: a.id,
      form: {
        customer: { id: a.customerId, name: a.customerName ?? "(삭제된 고객)" },
        scheduledAt: isoToKstLocal(a.scheduledAt),
        staffId: a.staffId ?? "",
        content: a.content ?? "",
        status: a.status,
      },
    });
  };

  const save = useCallback(() => {
    if (!editing) return;
    const f = editing.form;
    if (!f.customer) {
      setSaveError("고객을 고르세요.");
      return;
    }
    if (!f.scheduledAt) {
      setSaveError("예약 일시를 넣으세요.");
      return;
    }
    const body = {
      customerId: f.customer.id,
      scheduledAt: kstLocalToIso(f.scheduledAt),
      staffId: f.staffId,
      content: f.content.trim(),
      ...(editing.id ? { status: f.status } : {}),
    };
    setSaving(true);
    setSaveError(null);
    void (async () => {
      try {
        if (editing.id) await bizApiFetch(`/biz/gp/appointments/${editing.id}`, { method: "PATCH", body, token });
        else await bizApiFetch("/biz/gp/appointments", { method: "POST", body, token });
        setEditing(null);
        setReload((n) => n + 1);
      } catch (e) {
        setSaveError(e instanceof BizApiError ? e.message : "저장에 실패했습니다.");
      } finally {
        setSaving(false);
      }
    })();
  }, [editing, token]);

  const th = "px-2 py-1.5 text-left font-bold text-[12px] text-caption whitespace-nowrap";
  const td = "px-2 py-1.5 whitespace-nowrap";
  const field = "h-8 px-2 rounded-md border border-line bg-white w-full";
  const label = "text-[12px] font-bold text-caption";

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 pt-3 pb-2 border-b border-line bg-white">
        <div className="flex items-center gap-2 mb-2">
          <h1 className="text-xl font-bold tracking-tight">예약관리</h1>
          <span className="text-caption text-[12px]">{rows === null ? "불러오는 중…" : `${rows.length}건`}</span>
          <button type="button" onClick={openNew} className="ml-auto h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold">
            예약 등록
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" aria-label="이전 달" onClick={() => setMonth((m) => shiftMonth(m, -1))} className="h-8 px-2 rounded-md border border-line hover:bg-surface">
            ◀
          </button>
          <input type="month" aria-label="달" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className={dd} />
          <button type="button" aria-label="다음 달" onClick={() => setMonth((m) => shiftMonth(m, 1))} className="h-8 px-2 rounded-md border border-line hover:bg-surface">
            ▶
          </button>
          <select aria-label="상태" value={status} onChange={(e) => setStatus(e.target.value as "" | GpAppointmentStatus)} className={dd}>
            <option value="">상태 전체</option>
            {(Object.keys(GP_APPOINTMENT_STATUS_LABEL) as GpAppointmentStatus[]).map((s) => (
              <option key={s} value={s}>
                {GP_APPOINTMENT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-white">
        {loadError ? (
          <div className="p-6 text-center text-red-600">{loadError}</div>
        ) : rows !== null && rows.length === 0 ? (
          <div className="p-10 text-center text-caption">이 달에 예약이 없습니다.</div>
        ) : (
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white shadow-[0_1px_0_0_var(--color-line)]">
              <tr>
                <th className={th}>No</th>
                <th className={th}>예약일시</th>
                <th className={th}>상태</th>
                <th className={th}>고객</th>
                <th className={th}>담당자</th>
                <th className={th}>내용</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((a, i) => (
                <tr key={a.id} onDoubleClick={() => openEdit(a)} className="border-b border-line/70 cursor-default hover:bg-surface">
                  <td className={`${td} text-right tabular-nums`}>{i + 1}</td>
                  <td className={`${td} tabular-nums`}>
                    <button type="button" onClick={() => openEdit(a)} className="text-primary hover:underline">
                      {kstYmdHm(a.scheduledAt)}
                    </button>
                  </td>
                  <td className={td}>
                    <span className={`px-1.5 py-0.5 rounded text-[12px] font-semibold ${STATUS_CLASS[a.status]}`}>
                      {GP_APPOINTMENT_STATUS_LABEL[a.status]}
                    </span>
                  </td>
                  <td className={`${td} font-semibold`}>{a.customerName ?? "(삭제된 고객)"}</td>
                  <td className={td}>{a.staffName ?? "—"}</td>
                  <td className={`${td} max-w-[420px] truncate`} title={a.content ?? undefined}>
                    {a.content ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editing ? (
        <div className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center" onMouseDown={() => setEditing(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editing.id ? "예약 수정" : "예약 등록"}
            className="w-[520px] max-h-[90vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 className="font-bold text-[14px] mb-3">{editing.id ? "예약 수정" : "예약 등록"}</h2>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <div className="col-span-2">
                <div className={label}>고객 *</div>
                <CustomerPicker
                  token={token}
                  value={editing.form.customer}
                  onChange={(v) => setEditing((c) => c && { ...c, form: { ...c.form, customer: v } })}
                />
              </div>
              <label className="block">
                <div className={label}>예약일시 *</div>
                <input
                  type="datetime-local"
                  value={editing.form.scheduledAt}
                  onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, scheduledAt: e.target.value } })}
                  className={field}
                />
              </label>
              <label className="block">
                <div className={label}>담당자</div>
                <select
                  value={editing.form.staffId}
                  onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, staffId: e.target.value } })}
                  className={`${dd} w-full`}
                >
                  <option value="">—</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              {editing.id ? (
                <label className="block">
                  <div className={label}>상태</div>
                  <select
                    value={editing.form.status}
                    onChange={(e) =>
                      setEditing((c) => c && { ...c, form: { ...c.form, status: e.target.value as GpAppointmentStatus } })
                    }
                    className={`${dd} w-full`}
                  >
                    {(Object.keys(GP_APPOINTMENT_STATUS_LABEL) as GpAppointmentStatus[]).map((s) => (
                      <option key={s} value={s}>
                        {GP_APPOINTMENT_STATUS_LABEL[s]}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="col-span-2 block">
                <div className={label}>내용</div>
                <textarea
                  value={editing.form.content}
                  onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, content: e.target.value } })}
                  rows={3}
                  className="px-2 py-1.5 rounded-md border border-line bg-white w-full resize-none"
                />
              </label>
            </div>
            {saveError ? <div className="mt-2 text-red-600 text-[12px]">{saveError}</div> : null}
            <div className="mt-3 flex justify-end gap-1.5">
              <button type="button" onClick={() => setEditing(null)} className="h-8 px-3 rounded-md border border-line hover:bg-surface">
                취소
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={save}
                className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50"
              >
                {saving ? "저장 중…" : "저장"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
