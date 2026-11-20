"use client";

import { Fragment, useState } from "react";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_CATEGORY_LABEL,
  GP_PURITIES_BY_METAL,
  type GpCategory,
  type GpMetalType,
  type GpSupplier,
} from "@/lib/gp";

const ROWS = 20;
const NEW_SUPPLIER = "__new__";

type Cell = {
  supplierSel: string;
  newSupplier: string;
  makerNo: string;
  code: string;
  name: string;
  setNo: string;
  setKind: string;
  category: GpCategory | "";
  unit: boolean;
  /** "GOLD:14K" 꼴 — 재질과 순도를 한 칸에서 고른다. */
  material: string;
  weight: string;
  color: string;
  buy: string;
  sale: [string, string, string, string];
};

const empty = (): Cell => ({
  supplierSel: "",
  newSupplier: "",
  makerNo: "",
  code: "",
  name: "",
  setNo: "",
  setKind: "",
  category: "",
  unit: false,
  material: "",
  weight: "",
  color: "",
  buy: "",
  sale: ["", "", "", ""],
});

const isBlank = (c: Cell) =>
  !c.supplierSel && !c.newSupplier.trim() && !c.makerNo.trim() && !c.code.trim() && !c.name.trim() && !c.setNo.trim() &&
  !c.setKind.trim() && !c.category && !c.material && !c.weight.trim() && !c.color.trim() && !c.buy.trim() && c.sale.every((x) => !x.trim());

const num = (v: string): number | undefined => {
  const t = v.replace(/,/g, "").trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
};

/** 표준재질 고르기 목록 — 금·은 × 매장 순도. */
const MATERIAL_OPTIONS: Array<[string, string]> = (["GOLD", "SILVER"] as GpMetalType[]).flatMap((m) =>
  GP_PURITIES_BY_METAL[m]
    .filter((p) => p !== "UNKNOWN")
    .map((p): [string, string] => [`${m}:${p}`, `${m === "GOLD" ? "금" : "은"} ${p}`]),
);

type BulkResult = { saved: boolean; rows: Array<{ rowNo: number; ok: boolean; id?: string; field?: string; message?: string }> };

/**
 * 매장 카다로그 멀티등록 — 골드펜 멀티등록처럼 20줄 격자로 모델을 한 번에 만든다.
 * 한 줄이라도 틀리면 아무것도 저장하지 않고(서버가 전부 아니면 전무) 그 줄 아래에 까닭을 보인다.
 * 기본색상·구매공임·판매공임 1~4등급은 그 모델 공임의 「기본」 줄이 되고, 판매 1등급이 기본공임이 된다.
 * @param token 매장 세션 토큰
 * @param suppliers 매장 제조사(매입처) 목록, null 이면 조회 실패(새 제조사 만들기를 막는다)
 * @param onDone 저장이 끝났을 때(만든 모델 수)
 * @param onClose 닫기
 * @returns 멀티등록 창 본문
 */
export function GpCatalogMultiRegister({
  token,
  suppliers,
  onDone,
  onClose,
}: {
  token: string;
  suppliers: GpSupplier[] | null;
  onDone: (n: number) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState<Cell[]>(() => Array.from({ length: ROWS }, empty));
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const set = (i: number, patch: Partial<Cell>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const submit = async () => {
    const filled = rows.map((c, i) => ({ c, i })).filter(({ c }) => !isBlank(c));
    if (!filled.length) {
      setNote("넣은 줄이 없습니다.");
      return;
    }
    const body = {
      rows: filled.map(({ c, i }) => {
        const [metalType, purityCode] = c.material ? c.material.split(":") : [undefined, undefined];
        return {
          rowNo: i + 1,
          ...(c.supplierSel && c.supplierSel !== NEW_SUPPLIER ? { supplierId: c.supplierSel } : {}),
          ...(c.supplierSel === NEW_SUPPLIER && c.newSupplier.trim() ? { newSupplierName: c.newSupplier.trim() } : {}),
          makerNo: c.makerNo.trim() || undefined,
          code: c.code.trim() || undefined,
          name: c.name.trim() || undefined,
          setNo: c.setNo.trim() || undefined,
          setKind: c.setKind.trim() || undefined,
          category: c.category || undefined,
          priceMode: c.unit ? "UNIT" : "WEIGHT",
          metalType,
          purityCode,
          defaultWeightGram: num(c.weight),
          baseColor: c.color.trim() || undefined,
          buy: num(c.buy),
          sale: c.sale.map((x) => num(x) ?? null),
        };
      }),
    };
    setBusy(true);
    setNote(null);
    try {
      const res = await bizApiFetch<BulkResult>("/biz/gp/products/bulk", { method: "POST", body, token });
      const errs: Record<number, string> = {};
      for (const r of res.rows) if (!r.ok) errs[r.rowNo - 1] = r.message ?? "확인이 필요합니다.";
      setErrors(errs);
      if (res.saved) {
        setRows(Array.from({ length: ROWS }, empty));
        onDone(res.rows.length);
      } else {
        setNote(`${Object.keys(errs).length}줄에 문제가 있어 아무것도 저장하지 않았습니다. 빨간 줄을 고치고 다시 등록하세요.`);
      }
    } catch (error) {
      setNote(error instanceof BizApiError ? error.message : "등록에 실패했습니다.");
    } finally {
      setBusy(false);
    }
  };

  const th = "px-1.5 py-1 font-semibold text-[11.5px] text-caption bg-surface border border-line whitespace-nowrap";
  const td = "px-1 py-0.5 border border-line";
  const inp = "h-7 w-full px-1.5 rounded border border-line bg-white text-[12px]";
  const req = <span className="text-danger">*</span>;

  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-[12px] text-danger">
        * 표시는 필수입니다. 표준중량은 g 입니다. 품명을 비우면 모델번호가 품명이 되고, 모델번호를 비우면 자동 채번합니다. 한 줄이라도 틀리면 아무것도 저장하지 않습니다.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1500px] border-collapse text-[12px]">
          <thead>
            <tr>
              <th className={th} rowSpan={2}>No</th>
              <th className={th} rowSpan={2}>{req}제조사</th>
              <th className={th} rowSpan={2}>제조번호</th>
              <th className={th} rowSpan={2}>모델번호</th>
              <th className={th} rowSpan={2}>품명</th>
              <th className={th} rowSpan={2}>세트번호</th>
              <th className={th} rowSpan={2}>세트구분</th>
              <th className={th} rowSpan={2}>{req}분류구분</th>
              <th className={th} rowSpan={2}>단가상품</th>
              <th className={th} rowSpan={2}>{req}표준재질</th>
              <th className={th} rowSpan={2}>표준중량</th>
              <th className={th} rowSpan={2}>기본색상</th>
              <th className={th} rowSpan={2}>구매공임</th>
              <th className={th} colSpan={4}>판매공임단가</th>
            </tr>
            <tr>
              {[1, 2, 3, 4].map((g) => (
                <th key={g} className={th}>{g}등급</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((c, i) => (
              <Fragment key={i}>
                <tr className={errors[i] ? "bg-danger/5" : undefined}>
                  <td className={`${td} text-center text-caption`}>{i + 1}</td>
                  <td className={`${td} min-w-[140px]`}>
                    <select className={inp} value={c.supplierSel} onChange={(e) => set(i, { supplierSel: e.target.value })} aria-label={`${i + 1}줄 제조사`}>
                      <option value=""></option>
                      {(suppliers ?? []).map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          {sp.name}
                        </option>
                      ))}
                      {suppliers !== null ? <option value={NEW_SUPPLIER}>+ 새 제조사…</option> : null}
                    </select>
                    {c.supplierSel === NEW_SUPPLIER ? (
                      <input className={`${inp} mt-0.5`} value={c.newSupplier} onChange={(e) => set(i, { newSupplier: e.target.value })} placeholder="새 제조사 이름" aria-label={`${i + 1}줄 새 제조사`} />
                    ) : null}
                  </td>
                  <td className={td}><input className={inp} value={c.makerNo} onChange={(e) => set(i, { makerNo: e.target.value })} aria-label={`${i + 1}줄 제조번호`} /></td>
                  <td className={td}><input className={inp} value={c.code} onChange={(e) => set(i, { code: e.target.value })} placeholder="자동" aria-label={`${i + 1}줄 모델번호`} /></td>
                  <td className={`${td} min-w-[150px]`}><input className={inp} value={c.name} onChange={(e) => set(i, { name: e.target.value })} aria-label={`${i + 1}줄 품명`} /></td>
                  <td className={td}><input className={inp} value={c.setNo} onChange={(e) => set(i, { setNo: e.target.value })} aria-label={`${i + 1}줄 세트번호`} /></td>
                  <td className={td}><input className={inp} value={c.setKind} onChange={(e) => set(i, { setKind: e.target.value })} aria-label={`${i + 1}줄 세트구분`} /></td>
                  <td className={td}>
                    <select className={inp} value={c.category} onChange={(e) => set(i, { category: e.target.value as GpCategory | "" })} aria-label={`${i + 1}줄 분류구분`}>
                      <option value=""></option>
                      {(Object.keys(GP_CATEGORY_LABEL) as GpCategory[]).map((k) => (
                        <option key={k} value={k}>
                          {GP_CATEGORY_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={td}>
                    <select className={inp} value={c.unit ? "Y" : "N"} onChange={(e) => set(i, { unit: e.target.value === "Y" })} aria-label={`${i + 1}줄 단가상품`}>
                      <option value="N">N</option>
                      <option value="Y">Y</option>
                    </select>
                  </td>
                  <td className={td}>
                    <select className={inp} value={c.material} onChange={(e) => set(i, { material: e.target.value })} aria-label={`${i + 1}줄 표준재질`}>
                      <option value=""></option>
                      {MATERIAL_OPTIONS.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={td}><input className={`${inp} text-right`} inputMode="decimal" value={c.weight} onChange={(e) => set(i, { weight: e.target.value })} aria-label={`${i + 1}줄 표준중량`} /></td>
                  <td className={td}><input className={inp} value={c.color} onChange={(e) => set(i, { color: e.target.value })} aria-label={`${i + 1}줄 기본색상`} /></td>
                  <td className={td}><input className={`${inp} text-right`} inputMode="numeric" value={c.buy} onChange={(e) => set(i, { buy: e.target.value })} aria-label={`${i + 1}줄 구매공임`} /></td>
                  {[0, 1, 2, 3].map((g) => (
                    <td key={g} className={td}>
                      <input
                        className={`${inp} text-right`}
                        inputMode="numeric"
                        value={c.sale[g]}
                        onChange={(e) => set(i, { sale: c.sale.map((x, k) => (k === g ? e.target.value : x)) as Cell["sale"] })}
                        aria-label={`${i + 1}줄 판매공임 ${g + 1}등급`}
                      />
                    </td>
                  ))}
                </tr>
                {errors[i] ? (
                  <tr>
                    <td className={td} />
                    <td className={`${td} text-danger`} colSpan={16}>
                      {errors[i]}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {note ? (
        <div role="status" className="text-[12px] text-danger">
          {note}
        </div>
      ) : null}
      <div className="flex justify-center gap-1.5">
        <button type="button" disabled={busy} onClick={() => void submit()} className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50">
          {busy ? "등록하는 중…" : "등록"}
        </button>
        <button type="button" disabled={busy} onClick={onClose} className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface">
          닫기
        </button>
      </div>
    </div>
  );
}
