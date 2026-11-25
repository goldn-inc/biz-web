"use client";

import { useCallback, useEffect, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, BizApiError } from "@/lib/api";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import {
  GP_SUPPLIER_TYPE_LABEL,
  type GpSupplierRow,
  type GpSupplierType,
} from "@/lib/gp";

const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";

type FormState = {
  name: string;
  type: GpSupplierType;
  phone: string;
  fax: string;
  email: string;
  address: string;
  businessName: string;
  businessNo: string;
  ceoName: string;
  managerName: string;
  managerPhone: string;
  hallmarkFactor: string;
  orderLeadDays: string;
  memo: string;
  isActive: boolean;
  bizType: string;
  bizItem: string;
  dealType: "" | "WEIGHT" | "PRICE";
  laborGrade: string;
  vatRate: string;
  payLimitDays: string;
  defaultMaterial: string;
  applyPastSale: boolean;
};

const EMPTY_FORM: FormState = {
  name: "",
  type: "PURCHASE",
  phone: "",
  fax: "",
  email: "",
  address: "",
  businessName: "",
  businessNo: "",
  ceoName: "",
  managerName: "",
  managerPhone: "",
  hallmarkFactor: "",
  orderLeadDays: "",
  memo: "",
  isActive: true,
  bizType: "",
  bizItem: "",
  dealType: "",
  laborGrade: "",
  vatRate: "",
  payLimitDays: "",
  defaultMaterial: "",
  applyPastSale: false,
};

function toForm(s: GpSupplierRow): FormState {
  return {
    name: s.name,
    type: s.type,
    phone: s.phone ?? "",
    fax: s.fax ?? "",
    email: s.email ?? "",
    address: s.address ?? "",
    businessName: s.businessName ?? "",
    businessNo: s.businessNo ?? "",
    ceoName: s.ceoName ?? "",
    managerName: s.managerName ?? "",
    managerPhone: s.managerPhone ?? "",
    hallmarkFactor: s.hallmarkFactor != null ? String(s.hallmarkFactor) : "",
    orderLeadDays: s.orderLeadDays != null ? String(s.orderLeadDays) : "",
    memo: s.memo ?? "",
    isActive: s.isActive,
    bizType: s.bizType ?? "",
    bizItem: s.bizItem ?? "",
    dealType: s.dealType ?? "",
    laborGrade: s.laborGrade != null ? String(s.laborGrade) : "",
    vatRate: s.vatRate != null ? String(s.vatRate) : "",
    payLimitDays: s.payLimitDays != null ? String(s.payLimitDays) : "",
    defaultMaterial: s.defaultMaterial ?? "",
    applyPastSale: s.applyPastSale,
  };
}

/**
 * GP 거래처(§8.6) — 골드펜 거래처 화면 대응. 목록 + 등록/수정 모달.
 * 삭제는 없다(비활성 처리) — 개체·모델이 참조하는 마스터라 행이 사라지면 이력이 끊긴다.
 */
export default function GpSuppliersPage() {
  const { token } = useBizSession();

  const [includeInactive, setIncludeInactive] = useState(false);
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState<GpSupplierType | "">("");
  const [reload, setReload] = useState(0);
  const [rows, setRows] = useState<GpSupplierRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editing, setEditing] = useState<{ id: string | null; form: FormState } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const params = includeInactive ? "?includeInactive=true" : "";
    void bizApiFetch<{ suppliers: GpSupplierRow[] }>(`/biz/gp/suppliers${params}`, { token })
      .then((r) => {
        if (!cancelled) {
          setRows(r.suppliers);
          setLoadError(null);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(
            error instanceof BizApiError ? error.message : "거래처를 불러오지 못했습니다.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, includeInactive, reload]);

  const filtered = (rows ?? []).filter((s) => {
    if (!q) return true;
    const needle = q.toLowerCase();
    return [s.name, s.businessName, s.phone, s.managerName, s.managerPhone]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(needle));
  });

  const save = useCallback(() => {
    if (!editing) return;
    const f = editing.form;
    if (!f.name.trim()) {
      setSaveError("거래처명을 입력하세요.");
      return;
    }
    const hallmark = f.hallmarkFactor.trim() ? Number(f.hallmarkFactor) : undefined;
    if (hallmark !== undefined && (!Number.isFinite(hallmark) || hallmark < 0.5 || hallmark > 2)) {
      setSaveError("매입해리는 0.5~2.0 사이 숫자여야 합니다.");
      return;
    }
    const leadDays = f.orderLeadDays.trim() ? Number(f.orderLeadDays) : undefined;
    const body = {
      name: f.name.trim(),
      type: f.type,
      phone: f.phone.trim() || undefined,
      fax: f.fax.trim() || undefined,
      email: f.email.trim() || undefined,
      address: f.address.trim() || undefined,
      businessName: f.businessName.trim() || undefined,
      businessNo: f.businessNo.trim() || undefined,
      ceoName: f.ceoName.trim() || undefined,
      managerName: f.managerName.trim() || undefined,
      managerPhone: f.managerPhone.trim() || undefined,
      hallmarkFactor: hallmark,
      orderLeadDays: leadDays,
      bizType: f.bizType.trim() || undefined,
      bizItem: f.bizItem.trim() || undefined,
      dealType: f.dealType || undefined,
      laborGrade: f.laborGrade ? Number(f.laborGrade) : undefined,
      vatRate: f.vatRate.trim() ? Number(f.vatRate) : undefined,
      payLimitDays: f.payLimitDays.trim() ? Number(f.payLimitDays) : undefined,
      defaultMaterial: f.defaultMaterial || undefined,
      applyPastSale: f.applyPastSale,
      memo: f.memo.trim() || undefined,
      ...(editing.id ? { isActive: f.isActive } : {}),
    };
    setSaving(true);
    setSaveError(null);
    void (async () => {
      try {
        if (editing.id) {
          await bizApiFetch(`/biz/gp/suppliers/${editing.id}`, {
            method: "PATCH",
            body,
            token,
          });
        } else {
          await bizApiFetch("/biz/gp/suppliers", { method: "POST", body, token });
        }
        setEditing(null);
        setReload((n) => n + 1);
      } catch (error) {
        setSaveError(
          error instanceof BizApiError ? error.message : "저장에 실패했습니다.",
        );
      } finally {
        setSaving(false);
      }
    })();
  }, [editing, token]);

  const field = "h-8 px-2 rounded-md border border-line bg-white w-full";
  const label = "text-[12px] font-bold text-caption";
  const shown = typeFilter ? filtered.filter((s) => s.type === typeFilter) : filtered;
  const open = (s: GpSupplierRow) => setEditing({ id: s.id, form: toForm(s) });
  const columns: Array<GpColumn<GpSupplierRow>> = [
    { key: "type", head: "구분", cell: (s) => GP_SUPPLIER_TYPE_LABEL[s.type] },
    {
      key: "name",
      head: "거래처명",
      cell: (s) => (
        <button type="button" onClick={() => open(s)} className="text-primary font-semibold hover:underline">
          {s.name}
        </button>
      ),
      text: (s) => s.name,
    },
    { key: "biz", head: "사업자명", cell: (s) => s.businessName ?? "—" },
    { key: "ceo", head: "대표자", cell: (s) => s.ceoName ?? "—" },
    { key: "phone", head: "전화번호", cell: (s) => s.phone ?? "—" },
    { key: "mgr", head: "담당자", group: "담당", cell: (s) => s.managerName ?? "—" },
    { key: "mgrPhone", head: "연락처", group: "담당", cell: (s) => s.managerPhone ?? "—" },
    { key: "hm", head: "매입해리", align: "r", cell: (s) => (s.hallmarkFactor != null ? s.hallmarkFactor.toFixed(2) : "—") },
    { key: "lead", head: "주문소요일", align: "r", cell: (s) => (s.orderLeadDays != null ? `${s.orderLeadDays}일` : "—") },
    { key: "deal", head: "거래형태", align: "c", cell: (s) => (s.dealType === "WEIGHT" ? "중량" : s.dealType === "PRICE" ? "시세" : "—") },
    { key: "vat", head: "VAT", align: "r", cell: (s) => (s.vatRate != null ? `${s.vatRate}%` : "—") },
    { key: "limit", head: "결제제한", align: "r", cell: (s) => (s.payLimitDays != null ? `${s.payLimitDays}일` : "—") },
    {
      key: "state",
      head: "상태",
      align: "c",
      cell: (s) =>
        s.isActive ? (
          <span className="px-1.5 py-0.5 rounded text-[12px] font-semibold bg-emerald-50 text-emerald-700">활성</span>
        ) : (
          <span className="px-1.5 py-0.5 rounded text-[12px] font-semibold bg-slate-100 text-slate-400">비활성</span>
        ),
      text: (s) => (s.isActive ? "활성" : "비활성"),
    },
  ];

  return (
    <>
      <GpListPage
        title="거래처"
        filters={
          <>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as GpSupplierType | "")} className={dd} aria-label="구분">
              <option value="">구분 전체</option>
              {(Object.keys(GP_SUPPLIER_TYPE_LABEL) as GpSupplierType[]).map((t) => (
                <option key={t} value={t}>
                  {GP_SUPPLIER_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => setIncludeInactive(e.target.checked)}
                className="accent-primary"
              />
              <span className="font-semibold">비활성 포함</span>
            </label>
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
                onClick={() => setEditing({ id: null, form: EMPTY_FORM })}
                className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold"
              >
                거래처 등록
              </button>
            </div>
          </>
        }
        search={
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="이름·사업자명·전화 검색"
            aria-label="거래처 검색"
            className="h-8 w-56 px-2 rounded-md border border-line bg-white"
          />
        }
        total={rows === null ? null : shown.length}
        columns={columns}
        rows={shown}
        rowKey={(s) => s.id}
        loading={rows === null && !loadError}
        error={loadError}
        empty="거래처가 없습니다. 거래처 등록으로 첫 매입처를 올리세요 — 직접등록 입고 폼에서 인라인으로 만든 거래처도 여기 나타납니다."
        xlsName="거래처"
      />

      {editing ? (
        <div
          className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center"
          onMouseDown={() => setEditing(null)}
        >
          <div role="dialog" aria-modal="true"
            className="w-[560px] max-h-[90vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-[14px]">
                {editing.id ? "거래처 수정" : "거래처 등록"}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-caption hover:text-ink px-1"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <div>
                <div className={label}>거래처명 *</div>
                <input
                  autoFocus
                  value={editing.form.name}
                  onChange={(e) =>
                    setEditing((c) => c && { ...c, form: { ...c.form, name: e.target.value } })
                  }
                  className={field}
                />
              </div>
              <div>
                <div className={label}>구분</div>
                <select
                  value={editing.form.type}
                  onChange={(e) =>
                    setEditing(
                      (c) =>
                        c && { ...c, form: { ...c.form, type: e.target.value as GpSupplierType } },
                    )
                  }
                  className={dd + " w-full"}
                >
                  {(Object.keys(GP_SUPPLIER_TYPE_LABEL) as GpSupplierType[]).map((t) => (
                    <option key={t} value={t}>
                      {GP_SUPPLIER_TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
              </div>
              {(
                [
                  ["사업자명", "businessName"],
                  ["사업자번호", "businessNo"],
                  ["대표자", "ceoName"],
                  ["전화번호", "phone"],
                  ["팩스번호", "fax"],
                  ["담당자", "managerName"],
                  ["담당연락처", "managerPhone"],
                  ["이메일", "email"],
                ] as const
              ).map(([lbl, key]) => (
                <div key={key}>
                  <div className={label}>{lbl}</div>
                  <input
                    value={editing.form[key]}
                    onChange={(e) =>
                      setEditing((c) => c && { ...c, form: { ...c.form, [key]: e.target.value } })
                    }
                    className={field}
                  />
                </div>
              ))}
              <div className="col-span-2">
                <div className={label}>주소</div>
                <input
                  value={editing.form.address}
                  onChange={(e) =>
                    setEditing((c) => c && { ...c, form: { ...c.form, address: e.target.value } })
                  }
                  className={field}
                />
              </div>
              <div>
                <div className={label} title="직접등록 입고 폼의 순환산 프리필로 연결">
                  매입해리 (예 1.10)
                </div>
                <input
                  value={editing.form.hallmarkFactor}
                  onChange={(e) =>
                    setEditing(
                      (c) => c && { ...c, form: { ...c.form, hallmarkFactor: e.target.value } },
                    )
                  }
                  inputMode="decimal"
                  className={field}
                />
              </div>
              <div>
                <div className={label}>주문 소요일</div>
                <input
                  value={editing.form.orderLeadDays}
                  onChange={(e) =>
                    setEditing(
                      (c) => c && { ...c, form: { ...c.form, orderLeadDays: e.target.value } },
                    )
                  }
                  inputMode="numeric"
                  className={field}
                />
              </div>
              <div className="col-span-2 mt-1 pt-2 border-t border-line text-[12px] font-bold text-caption">
                도매 판매 기본값(판매 등록 창 머리에 미리 채워짐)
              </div>
              {(
                [
                  ["업태", "bizType", "text"],
                  ["종목", "bizItem", "text"],
                  ["부가세율(%)", "vatRate", "decimal"],
                  ["결제제한일(마지막 판매 뒤 며칠)", "payLimitDays", "numeric"],
                ] as const
              ).map(([lbl, key, mode]) => (
                <div key={key}>
                  <div className={label}>{lbl}</div>
                  <input
                    value={editing.form[key]}
                    onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, [key]: e.target.value } })}
                    inputMode={mode}
                    className={field}
                  />
                </div>
              ))}
              <div>
                <div className={label}>거래형태</div>
                <select
                  value={editing.form.dealType}
                  onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, dealType: e.target.value as FormState["dealType"] } })}
                  className={field}
                >
                  <option value="">—</option>
                  <option value="WEIGHT">중량 거래(순금은 금으로)</option>
                  <option value="PRICE">시세 거래</option>
                </select>
              </div>
              <div>
                <div className={label}>공임 등급</div>
                <select
                  value={editing.form.laborGrade}
                  onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, laborGrade: e.target.value } })}
                  className={field}
                >
                  <option value="">—</option>
                  {[1, 2, 3, 4].map((g) => (
                    <option key={g} value={g}>
                      {g}등급
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className={label}>주문 재질</div>
                <select
                  value={editing.form.defaultMaterial}
                  onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, defaultMaterial: e.target.value } })}
                  className={field}
                >
                  <option value="">—</option>
                  {["24K", "18K", "14K", "10K", "925"].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-1.5 cursor-pointer select-none self-end h-8">
                <input
                  type="checkbox"
                  checked={editing.form.applyPastSale}
                  onChange={(e) => setEditing((c) => c && { ...c, form: { ...c.form, applyPastSale: e.target.checked } })}
                  className="accent-primary"
                />
                <span className="font-semibold text-[13px]">과거 판매 내역 적용</span>
              </label>
              <div className="col-span-2">
                <div className={label}>비고</div>
                <textarea
                  value={editing.form.memo}
                  onChange={(e) =>
                    setEditing((c) => c && { ...c, form: { ...c.form, memo: e.target.value } })
                  }
                  rows={2}
                  className="px-2 py-1.5 rounded-md border border-line bg-white w-full resize-none"
                />
              </div>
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
                  <span className="font-semibold">활성 (해제 = 비활성 처리, 삭제 없음)</span>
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
    </>
  );
}
