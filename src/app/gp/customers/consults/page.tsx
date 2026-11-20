"use client";

import { useCallback, useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { CustomerPicker } from "@/components/gp/CustomerPicker";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_CONSULT_METHOD_LABEL,
  isoToKstLocal,
  kstYmdHm,
  kstLocalToIso,
  type GpConsultMethod,
  type GpConsultRow,
  type GpStaffRow,
} from "@/lib/gp";

const PAGE_SIZE = 50;
const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";

type ListResponse = { consults: GpConsultRow[]; total: number; page: number; pageSize: number };
type Form = {
  customer: { id: string; name: string } | null;
  consultedAt: string;
  method: GpConsultMethod;
  place: string;
  item: string;
  staffId: string;
  content: string;
};

/**
 * 오늘(KST) YYYY-MM-DD.
 * @param offsetDays 오늘에서 더할 날 수
 * @returns 날짜 글자
 */
function kstDay(offsetDays = 0): string {
  return new Date(Date.now() + 9 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/**
 * GP 상담관리 — 고객 상담 기록 목록(기간·상담자)과 등록·수정·삭제.
 * @returns 상담관리 화면
 */
export default function GpConsultsPage() {
  const { token } = useBizSession();
  const [from, setFrom] = useState(kstDay(-30));
  const [to, setTo] = useState(kstDay());
  const [staffId, setStaffId] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<ListResponse | null>(null);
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
        // 상담자 목록이 비어도 상담 목록은 볼 수 있다.
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (staffId) params.set("staffId", staffId);
    void bizApiFetch<ListResponse>(`/biz/gp/consults?${params.toString()}`, { token })
      .then((r) => {
        if (!cancelled) {
          setData(r);
          setLoadError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof BizApiError ? e.message : "상담 목록을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, from, to, staffId, page, reload]);

  const openNew = () => {
    setSaveError(null);
    setEditing({
      id: null,
      form: {
        customer: null,
        consultedAt: isoToKstLocal(new Date().toISOString()),
        method: "VISIT",
        place: "",
        item: "",
        staffId: "",
        content: "",
      },
    });
  };

  const openEdit = (c: GpConsultRow) => {
    setSaveError(null);
    setEditing({
      id: c.id,
      form: {
        customer: { id: c.customerId, name: c.customerName ?? "(삭제된 고객)" },
        consultedAt: isoToKstLocal(c.consultedAt),
        method: c.method,
        place: c.place ?? "",
        item: c.item ?? "",
        staffId: c.staffId ?? "",
        content: c.content ?? "",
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
    if (!f.consultedAt) {
      setSaveError("상담 일시를 넣으세요.");
      return;
    }
    const body = {
      customerId: f.customer.id,
      consultedAt: kstLocalToIso(f.consultedAt),
      method: f.method,
      place: f.place.trim(),
      item: f.item.trim(),
      staffId: f.staffId,
      content: f.content.trim(),
    };
    setSaving(true);
    setSaveError(null);
    void (async () => {
      try {
        if (editing.id) await bizApiFetch(`/biz/gp/consults/${editing.id}`, { method: "PATCH", body, token });
        else await bizApiFetch("/biz/gp/consults", { method: "POST", body, token });
        setEditing(null);
        setReload((n) => n + 1);
      } catch (e) {
        setSaveError(e instanceof BizApiError ? e.message : "저장에 실패했습니다.");
      } finally {
        setSaving(false);
      }
    })();
  }, [editing, token]);

  const remove = useCallback(() => {
    if (!editing?.id) return;
    setSaving(true);
    void bizApiFetch(`/biz/gp/consults/${editing.id}`, { method: "DELETE", token })
      .then(() => {
        setEditing(null);
        setReload((n) => n + 1);
      })
      .catch((e) => setSaveError(e instanceof BizApiError ? e.message : "삭제에 실패했습니다."))
      .finally(() => setSaving(false));
  }, [editing, token]);

  const rows = data?.consults ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const th = "px-2 py-1.5 text-left font-bold text-[12px] text-caption whitespace-nowrap";
  const td = "px-2 py-1.5 whitespace-nowrap";
  const field = "h-8 px-2 rounded-md border border-line bg-white w-full";
  const label = "text-[12px] font-bold text-caption";

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 pt-3 pb-2 border-b border-line bg-white">
        <div className="flex items-center gap-2 mb-2">
          <h1 className="text-xl font-bold tracking-tight">상담관리</h1>
          <span className="text-caption text-[12px]">
            {data === null ? "불러오는 중…" : `총 ${data.total.toLocaleString()}건`}
          </span>
          <button
            type="button"
            onClick={openNew}
            className="ml-auto h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold"
          >
            상담 등록
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <input type="date" aria-label="시작일" value={from} onChange={(e) => { setPage(1); setFrom(e.target.value); }} className={dd} />
          <span className="text-caption">~</span>
          <input type="date" aria-label="종료일" value={to} onChange={(e) => { setPage(1); setTo(e.target.value); }} className={dd} />
          <select aria-label="상담자" value={staffId} onChange={(e) => { setPage(1); setStaffId(e.target.value); }} className={dd}>
            <option value="">상담자 전체</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-white">
        {loadError ? (
          <div className="p-6 text-center text-red-600">{loadError}</div>
        ) : data !== null && rows.length === 0 ? (
          <div className="p-10 text-center text-caption">이 기간에 상담 기록이 없습니다.</div>
        ) : (
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white shadow-[0_1px_0_0_var(--color-line)]">
              <tr>
                <th className={th}>No</th>
                <th className={th}>상담일시</th>
                <th className={th}>방법</th>
                <th className={th}>장소</th>
                <th className={th}>품목</th>
                <th className={th}>고객</th>
                <th className={th}>상담자</th>
                <th className={th}>내역</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => (
                <tr key={c.id} onDoubleClick={() => openEdit(c)} className="border-b border-line/70 cursor-default hover:bg-surface">
                  <td className={`${td} text-right tabular-nums`}>{(page - 1) * PAGE_SIZE + i + 1}</td>
                  <td className={`${td} tabular-nums`}>
                    <button type="button" onClick={() => openEdit(c)} className="text-primary hover:underline">
                      {kstYmdHm(c.consultedAt)}
                    </button>
                  </td>
                  <td className={td}>{GP_CONSULT_METHOD_LABEL[c.method]}</td>
                  <td className={td}>{c.place ?? "—"}</td>
                  <td className={td}>{c.item ?? "—"}</td>
                  <td className={`${td} font-semibold`}>{c.customerName ?? "(삭제된 고객)"}</td>
                  <td className={td}>{c.staffName ?? "—"}</td>
                  <td className={`${td} max-w-[420px] truncate`} title={c.content ?? undefined}>
                    {c.content ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="h-11 shrink-0 px-4 flex items-center gap-2 border-t border-line bg-white">
        <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="h-8 px-3 rounded-md border border-line hover:bg-surface disabled:opacity-40">
          이전
        </button>
        <span className="tabular-nums text-[12px]">
          {page} / {totalPages}
        </span>
        <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="h-8 px-3 rounded-md border border-line hover:bg-surface disabled:opacity-40">
          다음
        </button>
      </div>

      {editing ? (
        <div className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center" onMouseDown={() => setEditing(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editing.id ? "상담 수정" : "상담 등록"}
            className="w-[560px] max-h-[90vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 className="font-bold text-[14px] mb-3">{editing.id ? "상담 수정" : "상담 등록"}</h2>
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
                <div className={label}>상담일시 *</div>
                <input
                  type="datetime-local"
                  value={editing.form.consultedAt}
                  onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, consultedAt: e.target.value } })}
                  className={field}
                />
              </label>
              <label className="block">
                <div className={label}>방법</div>
                <select
                  value={editing.form.method}
                  onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, method: e.target.value as GpConsultMethod } })}
                  className={`${dd} w-full`}
                >
                  {(Object.keys(GP_CONSULT_METHOD_LABEL) as GpConsultMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {GP_CONSULT_METHOD_LABEL[m]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <div className={label}>장소</div>
                <input value={editing.form.place} onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, place: e.target.value } })} className={field} />
              </label>
              <label className="block">
                <div className={label}>품목</div>
                <input value={editing.form.item} onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, item: e.target.value } })} className={field} />
              </label>
              <label className="block">
                <div className={label}>상담자</div>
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
              <label className="col-span-2 block">
                <div className={label}>상담 내역</div>
                <textarea
                  value={editing.form.content}
                  onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, content: e.target.value } })}
                  rows={4}
                  placeholder="연락처·주소는 여기 적지 마세요(고객 정보 칸에 넣으면 가려서 보관됩니다)."
                  className="px-2 py-1.5 rounded-md border border-line bg-white w-full resize-none"
                />
              </label>
            </div>
            {saveError ? <div className="mt-2 text-red-600 text-[12px]">{saveError}</div> : null}
            <div className="mt-3 flex items-center gap-1.5">
              {editing.id ? (
                <button type="button" disabled={saving} onClick={remove} className="h-8 px-3 rounded-md border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-50">
                  삭제
                </button>
              ) : null}
              <button type="button" onClick={() => setEditing(null)} className="ml-auto h-8 px-3 rounded-md border border-line hover:bg-surface">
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
