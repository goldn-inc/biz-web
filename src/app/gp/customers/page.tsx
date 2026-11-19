"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { RevealReasonForm } from "@/components/gp/RevealReasonForm";
import { CustomerFormModal } from "@/components/gp/CustomerFormModal";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_CONTRACT_TYPE_LABEL,
  type GpContractType,
  type GpCustomerReveal,
  type GpCustomerRow,
  type GpReferrerRow,
  type GpStaffRow,
} from "@/lib/gp";

const PAGE_SIZE = 50;
const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";

type ListResponse = { customers: GpCustomerRow[]; total: number; page: number; pageSize: number };
type BulkField = "contractType" | "grade" | "consultPlace" | "visitRoute" | "managerStaffId";

const BULK_LABEL: Record<BulkField, string> = {
  contractType: "계약구분",
  grade: "등급",
  consultPlace: "상담장소",
  visitRoute: "방문경로",
  managerStaffId: "담당자",
};

/**
 * 생일 표시 — 음력이면 (음) 을 붙인다(음력 환산은 하지 않는다).
 * @param d YYYY-MM-DD
 * @param lunar 음력 여부
 * @returns 표시 글자
 */
function dayLabel(d: string | null, lunar = false): string {
  if (!d) return "—";
  return `${d}${lunar ? " (음)" : ""}`;
}

/**
 * GP 소매 고객 목록 — 골드펜 고객관리 대응. 쪽 나눔, 가린 연락처, 체크 일괄 변경, 원문 펼쳐 보기(감사 기록),
 * 삭제는 요청만(본사 처리).
 * @returns 고객 목록 화면
 */
export default function GpCustomersPage() {
  const { token } = useBizSession();

  const [q, setQ] = useState("");
  const [appliedQ, setAppliedQ] = useState("");
  const [contractType, setContractType] = useState<"" | GpContractType>("");
  const [managerStaffId, setManagerStaffId] = useState("");
  const [deleteRequested, setDeleteRequested] = useState(false);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);

  const [data, setData] = useState<ListResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [staff, setStaff] = useState<GpStaffRow[]>([]);
  const [referrers, setReferrers] = useState<GpReferrerRow[]>([]);

  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [bulkField, setBulkField] = useState<BulkField>("contractType");
  const [bulkValue, setBulkValue] = useState("");
  const [flash, setFlash] = useState<string | null>(null);

  const [editing, setEditing] = useState<{ customer: GpCustomerRow | null } | null>(null);
  const [revealed, setRevealed] = useState<{ row: GpCustomerRow; data: GpCustomerReveal } | null>(null);
  const [asking, setAsking] = useState<GpCustomerRow | null>(null);
  const [revealBusy, setRevealBusy] = useState(false);
  const [deleting, setDeleting] = useState<GpCustomerRow | null>(null);
  const [deleteReason, setDeleteReason] = useState("");

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      bizApiFetch<{ staff: GpStaffRow[] }>("/biz/gp/staff", { token }),
      bizApiFetch<{ referrers: GpReferrerRow[] }>("/biz/gp/referrers", { token }),
    ])
      .then(([s, r]) => {
        if (!cancelled) {
          setStaff(s.staff);
          setReferrers(r.referrers);
        }
      })
      .catch(() => {
        // 드롭다운 원천 실패는 목록을 막지 않는다 — 폼에서 고를 항목만 비어 보인다.
      });
    return () => {
      cancelled = true;
    };
  }, [token, reload]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (contractType) params.set("contractType", contractType);
    if (managerStaffId) params.set("managerStaffId", managerStaffId);
    if (deleteRequested) params.set("deleteRequested", "true");
    // 검색어(이름·전화번호)는 URL 에 싣지 않는다 — 접근 로그·오류 경보에 남는다. 검색은 POST 본문으로.
    const request = appliedQ
      ? bizApiFetch<ListResponse>("/biz/gp/customers/search", {
          method: "POST",
          token,
          body: {
            page,
            pageSize: PAGE_SIZE,
            q: appliedQ,
            ...(contractType ? { contractType } : {}),
            ...(managerStaffId ? { managerStaffId } : {}),
            ...(deleteRequested ? { deleteRequested: true } : {}),
          },
        })
      : bizApiFetch<ListResponse>(`/biz/gp/customers?${params.toString()}`, { token });
    void request
      .then((r) => {
        if (!cancelled) {
          setData(r);
          setLoadError(null);
          setChecked(new Set());
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setLoadError(e instanceof BizApiError ? e.message : "고객 목록을 불러오지 못했습니다.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, page, appliedQ, contractType, managerStaffId, deleteRequested, reload]);

  const rows = data?.customers ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const allChecked = rows.length > 0 && rows.every((r) => checked.has(r.id));

  const applyBulk = useCallback(() => {
    if (checked.size === 0) return;
    const body: Record<string, unknown> = { ids: [...checked], [bulkField]: bulkValue };
    if (bulkField === "contractType" && !bulkValue) {
      setFlash("계약구분을 고르세요.");
      return;
    }
    void bizApiFetch<{ updated: number }>("/biz/gp/customers/bulk", { method: "PATCH", body, token })
      .then((r) => {
        setFlash(`${r.updated}명의 ${BULK_LABEL[bulkField]}을(를) 바꿨습니다.`);
        setReload((n) => n + 1);
      })
      .catch((e) => setFlash(e instanceof BizApiError ? e.message : "일괄 변경에 실패했습니다."));
  }, [checked, bulkField, bulkValue, token]);

  const reveal = useCallback(
    (row: GpCustomerRow, reason: string) => {
      setRevealBusy(true);
      void bizApiFetch<GpCustomerReveal>(`/biz/gp/customers/${row.id}/reveal`, { method: "POST", token, body: { reason } })
        .then((d) => {
          setRevealed({ row, data: d });
          setAsking(null);
        })
        .catch((e) => setFlash(e instanceof BizApiError ? e.message : "연락처를 열지 못했습니다."))
        .finally(() => setRevealBusy(false));
    },
    [token],
  );

  const submitDeleteRequest = useCallback(() => {
    if (!deleting || !deleteReason.trim()) return;
    void bizApiFetch(`/biz/gp/customers/${deleting.id}/delete-request`, {
      method: "POST",
      body: { reason: deleteReason.trim() },
      token,
    })
      .then(() => {
        setDeleting(null);
        setDeleteReason("");
        setFlash("삭제를 요청했습니다. 본사가 처리하면 목록에서 사라집니다.");
        setReload((n) => n + 1);
      })
      .catch((e) => setFlash(e instanceof BizApiError ? e.message : "삭제 요청에 실패했습니다."));
  }, [deleting, deleteReason, token]);

  const cancelDeleteRequest = useCallback(
    (row: GpCustomerRow) => {
      void bizApiFetch(`/biz/gp/customers/${row.id}/delete-request`, { method: "DELETE", token })
        .then(() => {
          setFlash("삭제 요청을 취소했습니다.");
          setReload((n) => n + 1);
        })
        .catch((e) => setFlash(e instanceof BizApiError ? e.message : "취소에 실패했습니다."));
    },
    [token],
  );

  const th = "px-2 py-1.5 text-left font-bold text-[12px] text-caption whitespace-nowrap";
  const td = "px-2 py-1.5 whitespace-nowrap";

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 pt-3 pb-2 border-b border-line bg-white">
        <div className="flex items-center gap-2 mb-2">
          <h1 className="text-[15px] font-extrabold">고객 목록</h1>
          <span className="text-caption text-[12px]">
            {data === null ? "불러오는 중…" : `총 ${data.total.toLocaleString()}명`}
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
              onClick={() => setEditing({ customer: null })}
              className="h-8 px-3 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-bold"
            >
              고객 등록
            </button>
          </div>
        </div>
        <form
          className="flex flex-wrap items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setAppliedQ(q.trim());
          }}
        >
          <select
            aria-label="계약구분"
            value={contractType}
            onChange={(e) => {
              setPage(1);
              setContractType(e.target.value as "" | GpContractType);
            }}
            className={dd}
          >
            <option value="">계약구분 전체</option>
            {(Object.keys(GP_CONTRACT_TYPE_LABEL) as GpContractType[]).map((t) => (
              <option key={t} value={t}>
                {GP_CONTRACT_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
          <select
            aria-label="담당자"
            value={managerStaffId}
            onChange={(e) => {
              setPage(1);
              setManagerStaffId(e.target.value);
            }}
            className={dd}
          >
            <option value="">담당자 전체</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="이름 · 전화번호 전체 · 뒷 4자리"
            className="h-8 w-60 px-2 rounded-md border border-line bg-white"
          />
          <button type="submit" className="h-8 px-3 rounded-md border border-line hover:bg-surface">
            검색
          </button>
          <label className="ml-2 flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={deleteRequested}
              onChange={(e) => {
                setPage(1);
                setDeleteRequested(e.target.checked);
              }}
              className="accent-primary"
            />
            <span className="font-semibold">삭제 요청한 고객만</span>
          </label>
        </form>
        {checked.size > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
            <span className="font-bold text-primary">체크한 {checked.size}명</span>
            <select
              aria-label="바꿀 칸"
              value={bulkField}
              onChange={(e) => {
                setBulkField(e.target.value as BulkField);
                setBulkValue("");
              }}
              className={dd}
            >
              {(Object.keys(BULK_LABEL) as BulkField[]).map((f) => (
                <option key={f} value={f}>
                  {BULK_LABEL[f]}
                </option>
              ))}
            </select>
            {bulkField === "contractType" ? (
              <select aria-label="새 값" value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className={dd}>
                <option value="">고르세요</option>
                {(Object.keys(GP_CONTRACT_TYPE_LABEL) as GpContractType[]).map((t) => (
                  <option key={t} value={t}>
                    {GP_CONTRACT_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            ) : bulkField === "managerStaffId" ? (
              <select aria-label="새 값" value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} className={dd}>
                <option value="">(비움)</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                aria-label="새 값"
                value={bulkValue}
                onChange={(e) => setBulkValue(e.target.value)}
                placeholder="빈 칸 = 비움"
                className="h-8 w-40 px-2 rounded-md border border-line bg-white"
              />
            )}
            <button
              type="button"
              onClick={applyBulk}
              className="h-8 px-3 rounded-md bg-primary text-white font-bold hover:bg-primary-light"
            >
              바꾸기
            </button>
          </div>
        ) : null}
        {flash ? (
          <div className="mt-2 text-[12px] text-primary" role="status">
            {flash}
          </div>
        ) : null}
      </div>

      <div className="flex-1 overflow-auto bg-white">
        {loadError ? (
          <div className="p-6 text-center text-red-600">{loadError}</div>
        ) : data !== null && rows.length === 0 ? (
          <div className="p-10 text-center text-caption">
            {appliedQ || contractType || managerStaffId || deleteRequested
              ? "조건에 맞는 고객이 없습니다."
              : "등록된 고객이 없습니다. 고객 등록으로 첫 고객을 올리세요."}
          </div>
        ) : (
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white shadow-[0_1px_0_0_var(--color-line)]">
              <tr>
                <th className={th}>
                  <input
                    type="checkbox"
                    aria-label="이 쪽 전체 선택"
                    checked={allChecked}
                    onChange={(e) =>
                      setChecked(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())
                    }
                    className="accent-primary"
                  />
                </th>
                <th className={th}>No</th>
                <th className={th}>등록일</th>
                <th className={th}>계약구분</th>
                <th className={th}>계약자</th>
                <th className={th}>연락처</th>
                <th className={th}>생일</th>
                <th className={th}>배우자</th>
                <th className={th}>배우자 연락처</th>
                <th className={th}>결혼기념일</th>
                <th className={th}>담당자</th>
                <th className={th}>등급</th>
                <th className={th}>상담장소</th>
                <th className={th}>방문경로</th>
                <th className={th}>소개자</th>
                <th className={th}>광고</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => (
                <tr
                  key={c.id}
                  onDoubleClick={() => setEditing({ customer: c })}
                  className={`border-b border-line/70 cursor-default hover:bg-surface ${
                    c.deleteRequestedAt ? "text-caption" : ""
                  }`}
                >
                  <td className={td}>
                    <input
                      type="checkbox"
                      aria-label={`${c.name} 선택`}
                      checked={checked.has(c.id)}
                      onChange={(e) =>
                        setChecked((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(c.id);
                          else next.delete(c.id);
                          return next;
                        })
                      }
                      className="accent-primary"
                    />
                  </td>
                  <td className={`${td} text-right tabular-nums`}>{(page - 1) * PAGE_SIZE + i + 1}</td>
                  <td className={`${td} tabular-nums`}>{c.registeredOn}</td>
                  <td className={td}>{GP_CONTRACT_TYPE_LABEL[c.contractType]}</td>
                  <td className={`${td} font-semibold`}>
                    <Link href={`/gp/customers/${c.id}`} className="text-primary hover:underline">
                      {c.name}
                    </Link>
                    {c.deleteRequestedAt ? (
                      <span className="ml-1 text-[11px] px-1 rounded bg-red-50 text-red-700">삭제 요청</span>
                    ) : null}
                  </td>
                  <td className={`${td} tabular-nums`}>{c.phoneMasked ?? "—"}</td>
                  <td className={`${td} tabular-nums`}>{dayLabel(c.birthday, c.birthdayLunar)}</td>
                  <td className={td}>{c.spouseName ?? "—"}</td>
                  <td className={`${td} tabular-nums`}>{c.spousePhoneMasked ?? "—"}</td>
                  <td className={`${td} tabular-nums`}>{dayLabel(c.weddingAnniversary)}</td>
                  <td className={td}>{c.managerName ?? "—"}</td>
                  <td className={td}>{c.grade ?? "—"}</td>
                  <td className={td}>{c.consultPlace ?? "—"}</td>
                  <td className={td}>{c.visitRoute ?? "—"}</td>
                  <td className={td}>{c.referrerName ?? "—"}</td>
                  <td className={td}>{c.marketingConsent ? "동의" : "—"}</td>
                  <td className={`${td} text-right`}>
                    <button
                      type="button"
                      onClick={() => setAsking(c)}
                      className="h-7 px-2 rounded-md border border-line hover:bg-surface text-[12px]"
                      title="연락처 원문 보기 — 열람 기록이 남습니다"
                    >
                      연락처 보기
                    </button>
                    {c.deleteRequestedAt ? (
                      <button
                        type="button"
                        onClick={() => cancelDeleteRequest(c)}
                        className="ml-1 h-7 px-2 rounded-md border border-line hover:bg-surface text-[12px]"
                      >
                        요청 취소
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteReason("");
                          setDeleting(c);
                        }}
                        className="ml-1 h-7 px-2 rounded-md border border-line hover:bg-surface text-[12px] text-red-700"
                      >
                        삭제 요청
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="h-11 shrink-0 px-4 flex items-center gap-2 border-t border-line bg-white">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => setPage((p) => p - 1)}
          className="h-8 px-3 rounded-md border border-line hover:bg-surface disabled:opacity-40"
        >
          이전
        </button>
        <span className="tabular-nums text-[12px]">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => setPage((p) => p + 1)}
          className="h-8 px-3 rounded-md border border-line hover:bg-surface disabled:opacity-40"
        >
          다음
        </button>
        <span className="ml-auto text-caption text-[12px]">
          연락처는 가려서 보입니다. 원문을 열면 누가 언제 봤는지 기록됩니다.
        </span>
      </div>

      {editing ? (
        <CustomerFormModal
          token={token}
          customer={editing.customer}
          staff={staff}
          referrers={referrers}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setReload((n) => n + 1);
          }}
        />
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
            <p className="text-caption text-[12px] mb-2">손님 개인정보 원문을 엽니다. 사유와 계정이 열람 기록에 남습니다.</p>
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
            aria-label="연락처 원문"
            className="w-[420px] bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 className="font-extrabold text-[14px] mb-2">{revealed.row.name} 연락처</h2>
            <dl className="grid grid-cols-[96px_1fr] gap-y-1.5 text-[13px]">
              <dt className="text-caption">연락처</dt>
              <dd className="tabular-nums">{revealed.data.phone ?? "—"}</dd>
              <dt className="text-caption">이메일</dt>
              <dd>{revealed.data.email ?? "—"}</dd>
              <dt className="text-caption">배우자 연락처</dt>
              <dd className="tabular-nums">{revealed.data.spousePhone ?? "—"}</dd>
              <dt className="text-caption">배우자 이메일</dt>
              <dd>{revealed.data.spouseEmail ?? "—"}</dd>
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

      {deleting ? (
        <div
          className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center"
          onMouseDown={() => setDeleting(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="고객 삭제 요청"
            className="w-[420px] bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 className="font-extrabold text-[14px] mb-1">{deleting.name} 삭제 요청</h2>
            <p className="text-caption text-[12px] mb-2">
              본사가 확인한 뒤 이름·연락처·주소를 지웁니다. 판매 금액 기록은 세법 보관 때문에 남습니다.
            </p>
            <label className="block">
              <div className="text-[12px] font-bold text-caption">사유 *</div>
              <input
                autoFocus
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="예: 고객 본인 요청"
                className="h-8 px-2 rounded-md border border-line bg-white w-full"
              />
            </label>
            <div className="mt-3 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                className="h-8 px-3 rounded-md border border-line hover:bg-surface"
              >
                취소
              </button>
              <button
                type="button"
                disabled={!deleteReason.trim()}
                onClick={submitDeleteRequest}
                className="h-8 px-4 rounded-md bg-red-600 hover:bg-red-500 text-white font-bold disabled:opacity-50"
              >
                삭제 요청
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
