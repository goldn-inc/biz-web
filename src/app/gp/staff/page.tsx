"use client";

import { useCallback, useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, BizApiError } from "@/lib/api";
import type { GpStaffRow } from "@/lib/gp";

type FormState = {
  name: string;
  position: string;
  phone: string;
  memo: string;
  sortOrder: string;
  isActive: boolean;
};

const EMPTY_FORM: FormState = {
  name: "",
  position: "",
  phone: "",
  memo: "",
  sortOrder: "0",
  isActive: true,
};

/**
 * 폼 상태로 바꾼다.
 * @param s 직원 행
 * @returns 수정 모달 폼 값
 */
function toForm(s: GpStaffRow): FormState {
  return {
    name: s.name,
    position: s.position ?? "",
    phone: s.phone ?? "",
    memo: s.memo ?? "",
    sortOrder: String(s.sortOrder),
    isActive: s.isActive,
  };
}

/**
 * GP 매장 직원(소매 1차) — 고객 담당자·판매자·상담자로 고를 이름표.
 * 로그인은 없다(2차). 삭제 없이 퇴사 처리만 — 지난 고객·판매가 이 직원을 가리킨다.
 * @returns 직원 목록과 등록·수정 모달
 */
export default function GpStaffPage() {
  const { token } = useBizSession();

  const [includeInactive, setIncludeInactive] = useState(false);
  const [reload, setReload] = useState(0);
  const [rows, setRows] = useState<GpStaffRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editing, setEditing] = useState<{ id: string | null; form: FormState } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const params = includeInactive ? "?includeInactive=true" : "";
    void bizApiFetch<{ staff: GpStaffRow[] }>(`/biz/gp/staff${params}`, { token })
      .then((r) => {
        if (!cancelled) {
          setRows(r.staff);
          setLoadError(null);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(
            error instanceof BizApiError ? error.message : "직원 목록을 불러오지 못했습니다.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, includeInactive, reload]);

  const save = useCallback(() => {
    if (!editing) return;
    const f = editing.form;
    if (!f.name.trim()) {
      setSaveError("이름을 입력하세요.");
      return;
    }
    const sortOrder = f.sortOrder.trim() ? Number(f.sortOrder) : 0;
    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 9999) {
      setSaveError("순서는 0~9999 사이 정수여야 합니다.");
      return;
    }
    const body = {
      name: f.name.trim(),
      position: f.position.trim(),
      phone: f.phone.trim(),
      memo: f.memo.trim(),
      sortOrder,
      ...(editing.id ? { isActive: f.isActive } : {}),
    };
    setSaving(true);
    setSaveError(null);
    void (async () => {
      try {
        if (editing.id) {
          await bizApiFetch(`/biz/gp/staff/${editing.id}`, { method: "PATCH", body, token });
        } else {
          await bizApiFetch("/biz/gp/staff", { method: "POST", body, token });
        }
        setEditing(null);
        setReload((n) => n + 1);
      } catch (error) {
        setSaveError(error instanceof BizApiError ? error.message : "저장에 실패했습니다.");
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
          <h1 className="text-xl font-bold tracking-tight">매장 직원</h1>
          <span className="text-caption text-[12px]">
            {rows === null ? "불러오는 중…" : `${rows.length.toLocaleString()}명`}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setReload((n) => n + 1)}
              className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface"
            >
              새로고침
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveError(null);
                setEditing({ id: null, form: EMPTY_FORM });
              }}
              className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold"
            >
              직원 등록
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="accent-primary"
            />
            <span className="font-semibold">퇴사 포함</span>
          </label>
          <span className="text-caption text-[12px] ml-2">
            고객 담당자·판매자·상담자를 고를 때 이 목록이 나옵니다. 직원별 로그인은 아직 없습니다.
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-white">
        {loadError ? (
          <div className="p-6 text-center text-red-600">{loadError}</div>
        ) : rows !== null && rows.length === 0 ? (
          <div className="p-10 text-center text-caption">
            등록된 직원이 없습니다. 직원 등록으로 첫 직원을 올리세요.
          </div>
        ) : (
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white shadow-[0_1px_0_0_var(--color-line)]">
              <tr>
                <th className={th}>No</th>
                <th className={th}>이름</th>
                <th className={th}>직위</th>
                <th className={th}>연락처</th>
                <th className={th}>비고</th>
                <th className={`${th} text-right`}>순서</th>
                <th className={th}>상태</th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((s, i) => (
                <tr
                  key={s.id}
                  onDoubleClick={() => setEditing({ id: s.id, form: toForm(s) })}
                  className="border-b border-line/70 cursor-default hover:bg-surface"
                >
                  <td className={`${td} text-right tabular-nums`}>{i + 1}</td>
                  <td className={`${td} font-semibold`}>
                    <button
                      type="button"
                      onClick={() => {
                        setSaveError(null);
                        setEditing({ id: s.id, form: toForm(s) });
                      }}
                      className="text-primary hover:underline"
                    >
                      {s.name}
                    </button>
                  </td>
                  <td className={td}>{s.position ?? "—"}</td>
                  <td className={td}>{s.phone ?? "—"}</td>
                  <td className={`${td} max-w-[320px] truncate`}>{s.memo ?? "—"}</td>
                  <td className={`${td} text-right tabular-nums`}>{s.sortOrder}</td>
                  <td className={td}>
                    {s.isActive ? (
                      <span className="px-1.5 py-0.5 rounded text-[12px] font-semibold bg-emerald-50 text-emerald-700">
                        근무
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded text-[12px] font-semibold bg-slate-100 text-slate-500">
                        퇴사
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editing ? (
        <div
          className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center"
          onMouseDown={() => setEditing(null)}
        >
          <div role="dialog" aria-modal="true"
            className="w-[480px] max-h-[90vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-[14px]">
                {editing.id ? "직원 수정" : "직원 등록"}
              </h2>
              <button
                type="button"
                aria-label="닫기"
                onClick={() => setEditing(null)}
                className="text-caption hover:text-ink px-1"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              {(
                [
                  ["이름 *", "name"],
                  ["직위", "position"],
                  ["연락처", "phone"],
                  ["순서", "sortOrder"],
                ] as const
              ).map(([lbl, key]) => (
                <label key={key} className="block">
                  <div className={label}>{lbl}</div>
                  <input
                    autoFocus={key === "name"}
                    value={editing.form[key]}
                    inputMode={key === "sortOrder" ? "numeric" : undefined}
                    onChange={(e) =>
                      setEditing((c) => c && { ...c, form: { ...c.form, [key]: e.target.value } })
                    }
                    className={field}
                  />
                </label>
              ))}
              <label className="col-span-2 block">
                <div className={label}>비고</div>
                <textarea
                  value={editing.form.memo}
                  onChange={(e) =>
                    setEditing((c) => c && { ...c, form: { ...c.form, memo: e.target.value } })
                  }
                  rows={2}
                  className="px-2 py-1.5 rounded-md border border-line bg-white w-full resize-none"
                />
              </label>
              {editing.id ? (
                <label className="col-span-2 flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={editing.form.isActive}
                    onChange={(e) =>
                      setEditing(
                        (c) => c && { ...c, form: { ...c.form, isActive: e.target.checked } },
                      )
                    }
                    className="accent-primary"
                  />
                  <span className="font-semibold">근무 중 (해제 = 퇴사 처리, 삭제 없음)</span>
                </label>
              ) : null}
            </div>

            {saveError ? <div className="mt-2 text-red-600 text-[12px]">{saveError}</div> : null}

            <div className="mt-3 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface"
              >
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
