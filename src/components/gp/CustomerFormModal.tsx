"use client";

import { useState } from "react";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_CONTRACT_TYPE_LABEL,
  type GpContractType,
  type GpCustomerRow,
  type GpGender,
  type GpReferrerRow,
  type GpStaffRow,
} from "@/lib/gp";

/** 연락처 칸 — 수정 때 원문을 미리 채우지 않는다(펼쳐 보기만 감사 기록). 그대로/새 값/비움 셋 중 하나. */
type Secret = { mode: "keep" | "set" | "clear"; value: string };
const KEEP: Secret = { mode: "keep", value: "" };

type Form = {
  registeredOn: string;
  contractType: GpContractType;
  managerStaffId: string;
  subManagerStaffId: string;
  consultPlace: string;
  visitRoute: string;
  grade: string;
  referrerId: string;
  name: string;
  gender: "" | GpGender;
  birthday: string;
  birthdayLunar: boolean;
  spouseName: string;
  spouseGender: "" | GpGender;
  spouseBirthday: string;
  spouseBirthdayLunar: boolean;
  weddingAnniversary: string;
  memo: string;
  phone: Secret;
  email: Secret;
  spousePhone: Secret;
  spouseEmail: Secret;
  address: Secret;
  consentCollect: boolean;
  consentMarketing: boolean;
};

/**
 * 고객 행을 폼 값으로.
 * @param c 고객 행(없으면 새 등록)
 * @returns 폼 초기값
 */
function initialForm(c: GpCustomerRow | null): Form {
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  return {
    registeredOn: c?.registeredOn ?? today,
    contractType: c?.contractType ?? "CONTRACT",
    managerStaffId: c?.managerStaffId ?? "",
    subManagerStaffId: c?.subManagerStaffId ?? "",
    consultPlace: c?.consultPlace ?? "",
    visitRoute: c?.visitRoute ?? "",
    grade: c?.grade ?? "",
    referrerId: c?.referrerId ?? "",
    name: c?.name ?? "",
    gender: c?.gender ?? "",
    birthday: c?.birthday ?? "",
    birthdayLunar: c?.birthdayLunar ?? false,
    spouseName: c?.spouseName ?? "",
    spouseGender: c?.spouseGender ?? "",
    spouseBirthday: c?.spouseBirthday ?? "",
    spouseBirthdayLunar: c?.spouseBirthdayLunar ?? false,
    weddingAnniversary: c?.weddingAnniversary ?? "",
    memo: c?.memo ?? "",
    phone: KEEP,
    email: KEEP,
    spousePhone: KEEP,
    spouseEmail: KEEP,
    address: KEEP,
    consentCollect: c !== null,
    consentMarketing: c?.marketingConsent ?? false,
  };
}

/**
 * 연락처 칸을 요청 값으로. 지우는 것은 「비우기」를 눌렀을 때뿐이다 —
 * 「바꾸기」를 누르고 아무것도 안 쓴 채 저장하면 그대로 둔다(실수로 지워지면 되살릴 수 없다).
 * @param s 칸 상태
 * @param isNew 새 등록 여부
 * @returns 보낼 값(undefined = 칸 생략)
 */
function secretValue(s: Secret, isNew: boolean): string | undefined {
  if (s.mode === "clear") return isNew ? undefined : "";
  if (s.mode === "set") return s.value.trim() || undefined;
  return undefined;
}

type Props = {
  token: string;
  customer: GpCustomerRow | null;
  staff: GpStaffRow[];
  referrers: GpReferrerRow[];
  onClose: () => void;
  onSaved: () => void;
};

/**
 * 고객 등록·수정 모달. 수집·이용 동의(필수)와 광고 수신 동의(선택)를 따로 받는다.
 * @param props 토큰·대상 고객(null = 새 등록)·직원·소개자 목록·닫기/저장 콜백
 * @returns 모달
 */
export function CustomerFormModal({ token, customer, staff, referrers, onClose, onSaved }: Props) {
  const isNew = customer === null;
  const [form, setForm] = useState<Form>(() => initialForm(customer));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = () => {
    if (!form.name.trim()) {
      setError("계약자 이름을 입력하세요.");
      return;
    }
    if (isNew && !form.consentCollect) {
      setError("개인정보 수집·이용 동의를 받아야 등록할 수 있습니다.");
      return;
    }
    const opt = (v: string) => (isNew ? v.trim() || undefined : v.trim());
    const body: Record<string, unknown> = {
      registeredOn: form.registeredOn || undefined,
      contractType: form.contractType,
      managerStaffId: opt(form.managerStaffId),
      subManagerStaffId: opt(form.subManagerStaffId),
      consultPlace: opt(form.consultPlace),
      visitRoute: opt(form.visitRoute),
      grade: opt(form.grade),
      referrerId: opt(form.referrerId),
      name: form.name.trim(),
      gender: form.gender || undefined,
      birthday: opt(form.birthday),
      birthdayLunar: form.birthdayLunar,
      spouseName: opt(form.spouseName),
      spouseGender: form.spouseGender || undefined,
      spouseBirthday: opt(form.spouseBirthday),
      spouseBirthdayLunar: form.spouseBirthdayLunar,
      weddingAnniversary: opt(form.weddingAnniversary),
      memo: opt(form.memo),
      phone: secretValue(form.phone, isNew),
      email: secretValue(form.email, isNew),
      spousePhone: secretValue(form.spousePhone, isNew),
      spouseEmail: secretValue(form.spouseEmail, isNew),
      address: secretValue(form.address, isNew),
      consentMarketing: form.consentMarketing,
      ...(isNew ? { consentCollect: true } : {}),
    };
    setSaving(true);
    setError(null);
    void (async () => {
      try {
        if (isNew) {
          await bizApiFetch("/biz/gp/customers", { method: "POST", body, token });
        } else {
          await bizApiFetch(`/biz/gp/customers/${customer.id}`, { method: "PATCH", body, token });
        }
        onSaved();
      } catch (e) {
        setError(e instanceof BizApiError ? e.message : "저장에 실패했습니다.");
      } finally {
        setSaving(false);
      }
    })();
  };

  const field = "h-8 px-2 rounded-md border border-line bg-white w-full";
  const label = "text-[12px] font-bold text-caption";
  const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px] w-full";

  const secretInput = (key: "phone" | "email" | "spousePhone" | "spouseEmail" | "address", has: string | null) => {
    const s = form[key];
    if (!isNew && s.mode === "keep") {
      return (
        <div className="flex items-center gap-1.5">
          <span className="flex-1 h-8 px-2 inline-flex items-center rounded-md border border-line bg-surface text-caption">
            {has ?? "없음"}
          </span>
          <button
            type="button"
            onClick={() => set(key, { mode: "set", value: "" })}
            className="h-8 px-2 rounded-md border border-line hover:bg-surface"
          >
            바꾸기
          </button>
          {has ? (
            <button
              type="button"
              onClick={() => set(key, { mode: "clear", value: "" })}
              className="h-8 px-2 rounded-md border border-line hover:bg-surface"
            >
              비우기
            </button>
          ) : null}
        </div>
      );
    }
    if (s.mode === "clear") {
      return (
        <div className="flex items-center gap-1.5">
          <span className="flex-1 h-8 px-2 inline-flex items-center rounded-md border border-red-200 bg-red-50 text-red-700">
            저장하면 지워집니다
          </span>
          <button
            type="button"
            onClick={() => set(key, KEEP)}
            className="h-8 px-2 rounded-md border border-line hover:bg-surface"
          >
            되돌리기
          </button>
        </div>
      );
    }
    const input = (
      <input
        value={s.value}
        onChange={(e) => set(key, { mode: "set", value: e.target.value })}
        className={field}
        autoFocus={!isNew}
        placeholder={isNew ? undefined : "새 값 (비워 두면 그대로)"}
        inputMode={key.toLowerCase().includes("phone") ? "tel" : undefined}
      />
    );
    if (isNew) return input;
    return (
      <div className="flex items-center gap-1.5">
        {input}
        <button
          type="button"
          onClick={() => set(key, KEEP)}
          className="h-8 px-2 shrink-0 rounded-md border border-line hover:bg-surface"
        >
          되돌리기
        </button>
      </div>
    );
  };

  const c = customer;
  return (
    <div
      className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? "고객 등록" : "고객 수정"}
        className="w-[760px] max-h-[92vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl p-4"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-extrabold text-[14px]">{isNew ? "고객 등록" : "고객 수정"}</h2>
          <button type="button" aria-label="닫기" onClick={onClose} className="text-caption hover:text-ink px-1">
            ✕
          </button>
        </div>

        <div className="text-[12px] font-extrabold mb-1">관리</div>
        <div className="grid grid-cols-4 gap-x-3 gap-y-2 mb-3">
          <label className="block">
            <div className={label}>등록일</div>
            <input type="date" value={form.registeredOn} onChange={(e) => set("registeredOn", e.target.value)} className={field} />
          </label>
          <label className="block">
            <div className={label}>계약구분</div>
            <select value={form.contractType} onChange={(e) => set("contractType", e.target.value as GpContractType)} className={dd}>
              {(Object.keys(GP_CONTRACT_TYPE_LABEL) as GpContractType[]).map((t) => (
                <option key={t} value={t}>
                  {GP_CONTRACT_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <div className={label}>담당자</div>
            <select value={form.managerStaffId} onChange={(e) => set("managerStaffId", e.target.value)} className={dd}>
              <option value="">—</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.position ? ` (${s.position})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <div className={label}>보조담당자</div>
            <select value={form.subManagerStaffId} onChange={(e) => set("subManagerStaffId", e.target.value)} className={dd}>
              <option value="">—</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <div className={label}>상담장소</div>
            <input value={form.consultPlace} onChange={(e) => set("consultPlace", e.target.value)} className={field} />
          </label>
          <label className="block">
            <div className={label}>방문경로</div>
            <input value={form.visitRoute} onChange={(e) => set("visitRoute", e.target.value)} className={field} />
          </label>
          <label className="block">
            <div className={label}>등급</div>
            <input value={form.grade} onChange={(e) => set("grade", e.target.value)} className={field} />
          </label>
          <label className="block">
            <div className={label}>소개자</div>
            <select value={form.referrerId} onChange={(e) => set("referrerId", e.target.value)} className={dd}>
              <option value="">—</option>
              {referrers.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.code ? ` [${r.code}]` : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-x-4">
          <div>
            <div className="text-[12px] font-extrabold mb-1">계약자</div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <label className="block">
                <div className={label}>이름 *</div>
                <input autoFocus={isNew} value={form.name} onChange={(e) => set("name", e.target.value)} className={field} />
              </label>
              <label className="block">
                <div className={label}>성별</div>
                <select value={form.gender} onChange={(e) => set("gender", e.target.value as "" | GpGender)} className={dd}>
                  <option value="">—</option>
                  <option value="M">남</option>
                  <option value="F">여</option>
                </select>
              </label>
              <div className="col-span-2">
                <div className={label}>연락처</div>
                {secretInput("phone", c?.phoneMasked ?? null)}
              </div>
              <label className="block">
                <div className={label}>생일</div>
                <input type="date" value={form.birthday} onChange={(e) => set("birthday", e.target.value)} className={field} />
              </label>
              <label className="flex items-end gap-1.5 pb-1.5 cursor-pointer select-none">
                <input type="checkbox" checked={form.birthdayLunar} onChange={(e) => set("birthdayLunar", e.target.checked)} className="accent-primary" />
                <span>음력</span>
              </label>
              <div className="col-span-2">
                <div className={label}>이메일</div>
                {secretInput("email", c?.hasEmail ? "있음(가림)" : null)}
              </div>
            </div>
          </div>
          <div>
            <div className="text-[12px] font-extrabold mb-1">
              배우자 <span className="font-normal text-caption">(선택)</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <label className="block">
                <div className={label}>이름</div>
                <input value={form.spouseName} onChange={(e) => set("spouseName", e.target.value)} className={field} />
              </label>
              <label className="block">
                <div className={label}>성별</div>
                <select value={form.spouseGender} onChange={(e) => set("spouseGender", e.target.value as "" | GpGender)} className={dd}>
                  <option value="">—</option>
                  <option value="M">남</option>
                  <option value="F">여</option>
                </select>
              </label>
              <div className="col-span-2">
                <div className={label}>연락처</div>
                {secretInput("spousePhone", c?.spousePhoneMasked ?? null)}
              </div>
              <label className="block">
                <div className={label}>생일</div>
                <input type="date" value={form.spouseBirthday} onChange={(e) => set("spouseBirthday", e.target.value)} className={field} />
              </label>
              <label className="flex items-end gap-1.5 pb-1.5 cursor-pointer select-none">
                <input type="checkbox" checked={form.spouseBirthdayLunar} onChange={(e) => set("spouseBirthdayLunar", e.target.checked)} className="accent-primary" />
                <span>음력</span>
              </label>
              <div className="col-span-2">
                <div className={label}>이메일</div>
                {secretInput("spouseEmail", c?.spouseHasEmail ? "있음(가림)" : null)}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-x-3 gap-y-2 mt-3">
          <label className="block">
            <div className={label}>결혼기념일 (선택)</div>
            <input type="date" value={form.weddingAnniversary} onChange={(e) => set("weddingAnniversary", e.target.value)} className={field} />
          </label>
          <div className="col-span-3">
            <div className={label}>주소 (선택)</div>
            {secretInput("address", c?.hasAddress ? "있음(가림)" : null)}
          </div>
          <label className="col-span-4 block">
            <div className={label}>비고</div>
            <textarea value={form.memo} onChange={(e) => set("memo", e.target.value)} rows={2} className="px-2 py-1.5 rounded-md border border-line bg-white w-full resize-none" />
          </label>
        </div>

        <div className="mt-3 p-2.5 rounded-md border border-line bg-surface space-y-1.5">
          {isNew ? (
            <label className="flex items-start gap-1.5 cursor-pointer select-none">
              <input type="checkbox" checked={form.consentCollect} onChange={(e) => set("consentCollect", e.target.checked)} className="accent-primary mt-0.5" />
              <span>
                <b>[필수] 개인정보 수집·이용 동의를 받았습니다.</b>{" "}
                <span className="text-caption">
                  수집 항목: 이름·연락처·생일·기념일·주소·이메일 / 목적: 주문·판매·사후관리 / 보관: 마지막 거래 후 5년
                </span>
              </span>
            </label>
          ) : (
            <div className="text-caption text-[12px]">
              수집·이용 동의: {new Date(c!.consentCollectAt).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}
            </div>
          )}
          <label className="flex items-start gap-1.5 cursor-pointer select-none">
            <input type="checkbox" checked={form.consentMarketing} onChange={(e) => set("consentMarketing", e.target.checked)} className="accent-primary mt-0.5" />
            <span>
              [선택] 광고성 정보(문자) 수신에 동의했습니다.{" "}
              <span className="text-caption">동의하지 않아도 등록·주문·판매에는 영향이 없습니다. 해제하면 철회로 기록됩니다.</span>
            </span>
          </label>
        </div>

        {error ? <div className="mt-2 text-red-600 text-[12px]">{error}</div> : null}

        <div className="mt-3 flex justify-end gap-1.5">
          <button type="button" onClick={onClose} className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface">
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
  );
}
