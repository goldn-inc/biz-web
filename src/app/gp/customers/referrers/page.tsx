"use client";

import { useCallback, useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { RevealReasonForm } from "@/components/gp/RevealReasonForm";
import { bizApiFetch, BizApiError } from "@/lib/api";
import type { GpGender, GpReferrerReveal, GpReferrerRow } from "@/lib/gp";

type FormState = {
  code: string;
  name: string;
  gender: "" | GpGender;
  phone: string;
  email: string;
  company: string;
  address: string;
  memo: string;
  isActive: boolean;
};

const EMPTY: FormState = {
  code: "",
  name: "",
  gender: "",
  phone: "",
  email: "",
  company: "",
  address: "",
  memo: "",
  isActive: true,
};

/**
 * 소개자 행을 폼으로. 연락처·이메일·주소는 원문을 채우지 않는다(바꿀 때만 입력).
 * @param r 소개자 행
 * @returns 폼 값
 */
function toForm(r: GpReferrerRow): FormState {
  return {
    ...EMPTY,
    code: r.code ?? "",
    name: r.name,
    gender: r.gender ?? "",
    company: r.company ?? "",
    memo: r.memo ?? "",
    isActive: r.isActive,
  };
}

/**
 * GP 소개자 — 고객을 소개한 사람. 소개건수는 이 소개자를 고른 고객 수다.
 * 업체 소개처는 거래처(구분 소개처)에 따로 있다.
 * @returns 소개자 목록 화면
 */
export default function GpReferrersPage() {
  const { token } = useBizSession();
  const [includeInactive, setIncludeInactive] = useState(false);
  const [reload, setReload] = useState(0);
  const [rows, setRows] = useState<GpReferrerRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ row: GpReferrerRow | null; form: FormState } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<{ row: GpReferrerRow; data: GpReferrerReveal } | null>(null);
  const [asking, setAsking] = useState<GpReferrerRow | null>(null);
  const [revealBusy, setRevealBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const params = includeInactive ? "?includeInactive=true" : "";
    void bizApiFetch<{ referrers: GpReferrerRow[] }>(`/biz/gp/referrers${params}`, { token })
      .then((r) => {
        if (!cancelled) {
          setRows(r.referrers);
          setLoadError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof BizApiError ? e.message : "소개자를 불러오지 못했습니다.");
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
    const isNew = editing.row === null;
    const body = {
      code: isNew ? f.code.trim() || undefined : f.code.trim(),
      name: f.name.trim(),
      gender: f.gender || undefined,
      phone: f.phone.trim() || undefined,
      email: f.email.trim() || undefined,
      address: f.address.trim() || undefined,
      company: isNew ? f.company.trim() || undefined : f.company.trim(),
      memo: isNew ? f.memo.trim() || undefined : f.memo.trim(),
      ...(isNew ? {} : { isActive: f.isActive }),
    };
    setSaving(true);
    setSaveError(null);
    void (async () => {
      try {
        if (isNew) await bizApiFetch("/biz/gp/referrers", { method: "POST", body, token });
        else await bizApiFetch(`/biz/gp/referrers/${editing.row!.id}`, { method: "PATCH", body, token });
        setEditing(null);
        setReload((n) => n + 1);
      } catch (e) {
        setSaveError(e instanceof BizApiError ? e.message : "저장에 실패했습니다.");
      } finally {
        setSaving(false);
      }
    })();
  }, [editing, token]);

  const reveal = useCallback(
    (row: GpReferrerRow, reason: string) => {
      setRevealBusy(true);
      void bizApiFetch<GpReferrerReveal>(`/biz/gp/referrers/${row.id}/reveal`, { method: "POST", token, body: { reason } })
        .then((d) => {
          setRevealed({ row, data: d });
          setAsking(null);
        })
        .catch((e) => setFlash(e instanceof BizApiError ? e.message : "연락처를 열지 못했습니다."))
        .finally(() => setRevealBusy(false));
    },
    [token],
  );

  const th = "px-2 py-1.5 text-left font-bold text-[12px] text-caption whitespace-nowrap";
  const td = "px-2 py-1.5 whitespace-nowrap";
  const field = "h-8 px-2 rounded-md border border-line bg-white w-full";
  const label = "text-[12px] font-bold text-caption";

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 pt-3 pb-2 border-b border-line bg-white">
        <div className="flex items-center gap-2 mb-2">
          <h1 className="text-[15px] font-extrabold">소개자</h1>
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
                setEditing({ row: null, form: EMPTY });
              }}
              className="h-8 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-bold"
            >
              소개자 등록
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="accent-primary"
            />
            <span className="font-semibold">비활성 포함</span>
          </label>
          {flash ? (
            <span className="text-[12px] text-primary" role="status">
              {flash}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex-1 overflow-auto bg-white">
        {loadError ? (
          <div className="p-6 text-center text-red-600">{loadError}</div>
        ) : rows !== null && rows.length === 0 ? (
          <div className="p-10 text-center text-caption">
            등록된 소개자가 없습니다. 업체 소개처는 거래처 화면(구분: 소개처)에 있습니다.
          </div>
        ) : (
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white shadow-[0_1px_0_0_var(--color-line)]">
              <tr>
                <th className={th}>No</th>
                <th className={th}>코드</th>
                <th className={th}>이름</th>
                <th className={th}>성별</th>
                <th className={th}>연락처</th>
                <th className={th}>소속업체</th>
                <th className={`${th} text-right`}>소개건수</th>
                <th className={th}>비고</th>
                <th className={th}>상태</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody>
              {(rows ?? []).map((r, i) => (
                <tr
                  key={r.id}
                  onDoubleClick={() => setEditing({ row: r, form: toForm(r) })}
                  className="border-b border-line/70 cursor-default hover:bg-surface"
                >
                  <td className={`${td} text-right tabular-nums`}>{i + 1}</td>
                  <td className={td}>{r.code ?? "—"}</td>
                  <td className={`${td} font-semibold`}>
                    <button
                      type="button"
                      onClick={() => {
                        setSaveError(null);
                        setEditing({ row: r, form: toForm(r) });
                      }}
                      className="text-primary hover:underline"
                    >
                      {r.name}
                    </button>
                  </td>
                  <td className={td}>{r.gender === "M" ? "남" : r.gender === "F" ? "여" : "—"}</td>
                  <td className={`${td} tabular-nums`}>{r.phoneMasked ?? "—"}</td>
                  <td className={td}>{r.company ?? "—"}</td>
                  <td className={`${td} text-right tabular-nums`}>{r.referralCount}</td>
                  <td className={`${td} max-w-[280px] truncate`}>{r.memo ?? "—"}</td>
                  <td className={td}>{r.isActive ? "활성" : "비활성"}</td>
                  <td className={`${td} text-right`}>
                    <button
                      type="button"
                      onClick={() => setAsking(r)}
                      className="h-7 px-2 rounded-md border border-line hover:bg-surface text-[12px]"
                      title="연락처 원문 보기 — 열람 기록이 남습니다"
                    >
                      연락처 보기
                    </button>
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
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editing.row ? "소개자 수정" : "소개자 등록"}
            className="w-[520px] max-h-[90vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 className="font-extrabold text-[14px] mb-3">{editing.row ? "소개자 수정" : "소개자 등록"}</h2>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              {(
                [
                  ["이름 *", "name"],
                  ["코드", "code"],
                  ["소속업체", "company"],
                ] as const
              ).map(([lbl, key]) => (
                <label key={key} className="block">
                  <div className={label}>{lbl}</div>
                  <input
                    value={editing.form[key]}
                    onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, [key]: e.target.value } })}
                    className={field}
                  />
                </label>
              ))}
              <label className="block">
                <div className={label}>성별</div>
                <select
                  value={editing.form.gender}
                  onChange={(e) =>
                    setEditing((c) => c && { ...c, form: { ...c.form, gender: e.target.value as "" | GpGender } })
                  }
                  className="h-8 px-2 rounded-md border border-line bg-white w-full"
                >
                  <option value="">—</option>
                  <option value="M">남</option>
                  <option value="F">여</option>
                </select>
              </label>
              {(
                [
                  ["연락처", "phone", editing.row?.phoneMasked],
                  ["이메일", "email", editing.row?.hasEmail ? "있음(가림)" : null],
                  ["주소", "address", editing.row?.hasAddress ? "있음(가림)" : null],
                ] as const
              ).map(([lbl, key, current]) => (
                <label key={key} className={`block ${key === "address" ? "col-span-2" : ""}`}>
                  <div className={label}>{lbl}</div>
                  <input
                    value={editing.form[key]}
                    placeholder={editing.row ? `바꿀 때만 입력${current ? ` (지금 ${current})` : ""}` : ""}
                    onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, [key]: e.target.value } })}
                    className={field}
                  />
                </label>
              ))}
              <label className="col-span-2 block">
                <div className={label}>비고</div>
                <textarea
                  value={editing.form.memo}
                  onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, memo: e.target.value } })}
                  rows={2}
                  className="px-2 py-1.5 rounded-md border border-line bg-white w-full resize-none"
                />
              </label>
              {editing.row ? (
                <label className="col-span-2 flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={editing.form.isActive}
                    onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, isActive: e.target.checked } })}
                    className="accent-primary"
                  />
                  <span className="font-semibold">활성 (해제 = 비활성, 삭제 없음)</span>
                </label>
              ) : null}
            </div>
            {saveError ? <div className="mt-2 text-red-600 text-[12px]">{saveError}</div> : null}
            <div className="mt-3 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="h-8 px-3 rounded-md border border-line hover:bg-surface"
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

      {asking ? (
        <div
          className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center"
          onMouseDown={() => setAsking(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="연락처 원문 보기 사유"
            className="w-[420px] bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 className="font-extrabold text-[14px] mb-1">{asking.name} 연락처 보기</h2>
            <p className="text-caption text-[12px] mb-2">소개자 개인정보 원문을 엽니다. 사유와 계정이 열람 기록에 남습니다.</p>
            <RevealReasonForm busy={revealBusy} onSubmit={(reason) => reveal(asking, reason)} onCancel={() => setAsking(null)} />
          </div>
        </div>
      ) : null}

      {revealed ? (
        <div
          className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center"
          onMouseDown={() => setRevealed(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="소개자 연락처 원문"
            className="w-[400px] bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 className="font-extrabold text-[14px] mb-2">{revealed.row.name} 연락처</h2>
            <dl className="grid grid-cols-[72px_1fr] gap-y-1.5">
              <dt className="text-caption">연락처</dt>
              <dd className="tabular-nums">{revealed.data.phone ?? "—"}</dd>
              <dt className="text-caption">이메일</dt>
              <dd>{revealed.data.email ?? "—"}</dd>
              <dt className="text-caption">주소</dt>
              <dd>{revealed.data.address ?? "—"}</dd>
            </dl>
            <div className="mt-2 text-caption text-[12px]">이 열람은 기록되었습니다.</div>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                autoFocus
                onClick={() => setRevealed(null)}
                className="h-8 px-4 rounded-md border border-line hover:bg-surface"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
