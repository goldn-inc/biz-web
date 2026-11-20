"use client";

import type { GpCatalogProductDetail, GpLaborRow, GpStoneRow } from "@/lib/gp";

/*
 * 카다로그 등록 창의 골드펜 칸 묶음(11-20) — 공임 3줄(기본·추가1·추가2)과 스톤 10줄.
 * 등록·수정 창(app/gp/catalog/page.tsx)이 같이 쓴다. 입력 중에는 글자로 들고 있다가 저장할 때 숫자로 바꾼다.
 */

export const LABOR_KINDS = ["기본", "추가1", "추가2"] as const;
export const STONE_ROWS = 10;
/** 스톤 칸에서 「+ 새 스톤」을 고른 표시. */
export const NEW_STONE_ROW = "__new__";

export type LaborRowForm = {
  kind: (typeof LABOR_KINDS)[number];
  color: string;
  buy: string;
  sale: [string, string, string, string];
  note: string;
};

export type StoneRowForm = {
  sel: string;
  newName: string;
  isMain: boolean;
  countApplies: boolean;
  count: string;
  deduct: boolean;
  weightEach: string;
  buy: string;
  laborApplies: boolean;
  sale: [string, string, string, string];
  note: string;
};

const str = (v: number | null | undefined) => (v == null ? "" : String(v));
const num = (v: string): number | null => {
  const t = v.replace(/,/g, "").trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

export function emptyLaborRows(): LaborRowForm[] {
  return LABOR_KINDS.map((kind) => ({ kind, color: "", buy: "", sale: ["", "", "", ""], note: "" }));
}

export function emptyStoneRow(): StoneRowForm {
  return {
    sel: "",
    newName: "",
    isMain: false,
    countApplies: true,
    count: "",
    deduct: true,
    weightEach: "",
    buy: "",
    laborApplies: true,
    sale: ["", "", "", ""],
    note: "",
  };
}

/** 새 등록의 빈 스톤 10줄 — 첫 줄은 메인 Y 로 미리 골라 둔다(골드펜처럼 첫 스톤이 보통 메인). */
export function emptyStoneRows(): StoneRowForm[] {
  return Array.from({ length: STONE_ROWS }, (_, i) => ({ ...emptyStoneRow(), isMain: i === 0 }));
}

/**
 * 상세 → 공임 3줄. 줄이 없는 옛 모델은 기본공임을 기본 줄 판매 1등급으로 보여 준다(저장하면 그때 줄이 생긴다).
 * @param d 상세(또는 목록 행)
 * @returns 공임 3줄 폼
 */
export function laborRowsOf(d: Pick<GpCatalogProductDetail, "laborRows" | "defaultLaborFeeKrw">): LaborRowForm[] {
  const rows = emptyLaborRows();
  const saved = d.laborRows ?? [];
  if (!saved.length && d.defaultLaborFeeKrw != null) rows[0].sale[0] = String(d.defaultLaborFeeKrw);
  for (const r of saved) {
    const i = LABOR_KINDS.indexOf(r.kind);
    if (i < 0) continue;
    rows[i] = {
      kind: r.kind,
      color: r.color ?? "",
      buy: str(r.buy),
      sale: [0, 1, 2, 3].map((k) => str(r.sale?.[k])) as LaborRowForm["sale"],
      note: r.note ?? "",
    };
  }
  return rows;
}

/**
 * 상세 → 스톤 10줄(옛 모델은 서버가 메인·보조를 두 줄로 준다).
 * @param d 상세
 * @returns 스톤 10줄 폼
 */
export function stoneRowsOf(d: Pick<GpCatalogProductDetail, "stones">): StoneRowForm[] {
  const rows = Array.from({ length: STONE_ROWS }, emptyStoneRow);
  (d.stones ?? []).slice(0, STONE_ROWS).forEach((s, i) => {
    rows[i] = {
      sel: s.stoneId,
      newName: "",
      isMain: s.isMain,
      countApplies: s.countApplies,
      count: String(s.stoneCount),
      deduct: s.deduct,
      weightEach: str(s.weightEachGram),
      buy: str(s.buyUnitPrice),
      laborApplies: s.laborApplies,
      sale: [0, 1, 2, 3].map((k) => str(s.salePrices?.[k])) as StoneRowForm["sale"],
      note: s.note ?? "",
    };
  });
  return rows;
}

/** 저장 본문의 공임 줄 — 기본 줄은 늘, 추가 줄은 값이 있을 때만. */
export function laborPayload(rows: LaborRowForm[]): GpLaborRow[] {
  return rows
    .filter((r) => r.kind === "기본" || r.color.trim() || r.buy.trim() || r.sale.some((v) => v.trim()) || r.note.trim())
    .map((r) => ({
      kind: r.kind,
      color: r.color.trim() || null,
      buy: num(r.buy),
      sale: r.sale.map(num),
      note: r.note.trim() || null,
    }));
}

/** 저장 본문의 스톤 줄 — 스톤을 고른 줄만. */
export function stonesPayload(rows: StoneRowForm[]) {
  return rows
    .filter((r) => r.sel && (r.sel !== NEW_STONE_ROW || r.newName.trim()))
    .map((r) => ({
      ...(r.sel === NEW_STONE_ROW ? { newStoneName: r.newName.trim() } : { stoneId: r.sel }),
      isMain: r.isMain,
      countApplies: r.countApplies,
      stoneCount: Math.max(0, Math.trunc(num(r.count) ?? 0)),
      deduct: r.deduct,
      weightEachGram: num(r.weightEach),
      buyUnitPrice: num(r.buy),
      laborApplies: r.laborApplies,
      salePrices: r.sale.map(num),
      note: r.note.trim() || null,
    }));
}

/**
 * 추가 줄 색상의 총 공임 — 골드펜 문구대로 기본 + 추가(추가는 더하는 금액, 음수면 빠진다).
 * @param base 기본 줄 값
 * @param extra 추가 줄 값
 * @returns 총 공임, 셀 수 없으면 null
 */
export function extraTotal(base: number | null, extra: number | null): number | null {
  if (base == null) return null;
  return base + (extra ?? 0);
}

const cell = "h-7 w-full px-1.5 rounded border border-line bg-white text-[12px] tabular-nums";
const yn = "h-7 px-1 rounded border border-line bg-white text-[12px]";
const th = "px-1.5 py-1 font-semibold text-[11.5px] text-caption bg-surface border border-line whitespace-nowrap";
const td = "px-1 py-0.5 border border-line";

/**
 * 공임 정보 — 기본(필수)·추가1·추가2 × 색상·구매 공임·판매 공임 1~4등급·비고. 오른쪽 끝에 그 색상 총 공임(판매 1등급).
 * @param rows 공임 3줄
 * @param onChange 바뀐 줄 전체
 * @returns 공임 표
 */
export function LaborRowsEditor({ rows, onChange }: { rows: LaborRowForm[]; onChange: (rows: LaborRowForm[]) => void }) {
  const set = (i: number, patch: Partial<LaborRowForm>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const baseSale = num(rows[0]?.sale[0] ?? "");
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr>
            <th className={th} rowSpan={2}>구분</th>
            <th className={th} rowSpan={2}>색상</th>
            <th className={th} rowSpan={2}>구매 공임</th>
            <th className={th} colSpan={4}>판매 공임</th>
            <th className={th} rowSpan={2}>비고</th>
            <th className={th} rowSpan={2}>판매 1등급 총액</th>
          </tr>
          <tr>
            {[1, 2, 3, 4].map((g) => (
              <th key={g} className={th}>{g}등급</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.kind}>
              <td className={`${td} text-center font-semibold whitespace-nowrap`}>
                {r.kind === "기본" ? <span className="text-danger">*</span> : null}
                {r.kind}
              </td>
              <td className={td}>
                <input className={cell} value={r.color} onChange={(e) => set(i, { color: e.target.value })} placeholder="G" aria-label={`${r.kind} 색상`} />
              </td>
              <td className={td}>
                <input className={`${cell} text-right`} inputMode="numeric" value={r.buy} onChange={(e) => set(i, { buy: e.target.value })} aria-label={`${r.kind} 구매 공임`} />
              </td>
              {[0, 1, 2, 3].map((g) => (
                <td key={g} className={td}>
                  <input
                    className={`${cell} text-right`}
                    inputMode="numeric"
                    value={r.sale[g]}
                    onChange={(e) => set(i, { sale: r.sale.map((x, k) => (k === g ? e.target.value : x)) as LaborRowForm["sale"] })}
                    aria-label={`${r.kind} 판매 ${g + 1}등급`}
                  />
                </td>
              ))}
              <td className={td}>
                <input className={cell} value={r.note} onChange={(e) => set(i, { note: e.target.value })} aria-label={`${r.kind} 비고`} />
              </td>
              <td className={`${td} text-right tabular-nums whitespace-nowrap px-2`}>
                {(() => {
                  const v = r.kind === "기본" ? baseSale : num(r.sale[0]) == null ? null : extraTotal(baseSale, num(r.sale[0]));
                  return v == null ? "—" : `${v.toLocaleString("ko-KR")}원`;
                })()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * 스톤 정보 10줄 — 메인구분·스톤명(사전에서 고르면 개당중량·단가가 채워짐)·알수적용·알수·중량차감·개당중량·구매단가·공임적용·등급별 판매단가·비고.
 * @param rows 스톤 10줄
 * @param stones 매장 스톤 사전(null 이면 조회 실패 — 새 스톤 만들기를 막는다)
 * @param onChange 바뀐 줄 전체
 * @returns 스톤 표
 */
export function StoneRowsEditor({
  rows,
  stones,
  onChange,
}: {
  rows: StoneRowForm[];
  stones: GpStoneRow[] | null;
  onChange: (rows: StoneRowForm[]) => void;
}) {
  const set = (i: number, patch: Partial<StoneRowForm>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const pick = (i: number, sel: string) => {
    const s = (stones ?? []).find((x) => x.id === sel);
    set(i, {
      sel,
      ...(s
        ? {
            weightEach: str(s.weightEachGram),
            buy: str(s.buyUnitPrice),
            sale: [0, 1, 2, 3].map((k) => str(s.salePrices?.[k])) as StoneRowForm["sale"],
          }
        : {}),
    });
  };
  const ynSel = (v: boolean, on: (b: boolean) => void, aria: string) => (
    <select className={yn} value={v ? "Y" : "N"} onChange={(e) => on(e.target.value === "Y")} aria-label={aria}>
      <option value="Y">Y</option>
      <option value="N">N</option>
    </select>
  );
  const total = rows.reduce(
    (a, r) => {
      if (!r.sel) return a;
      const c = num(r.count) ?? 0;
      return {
        count: a.count + c,
        gram: a.gram + c * (num(r.weightEach) ?? 0),
        fee: a.fee + (r.laborApplies ? c * (num(r.sale[0]) ?? 0) : 0),
      };
    },
    { count: 0, gram: 0, fee: 0 },
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr>
            <th className={th} rowSpan={2}>No</th>
            <th className={th} rowSpan={2}>메인</th>
            <th className={th} rowSpan={2}>스톤명</th>
            <th className={th} rowSpan={2}>알수적용</th>
            <th className={th} rowSpan={2}>알수</th>
            <th className={th} rowSpan={2}>중량차감</th>
            <th className={th} rowSpan={2}>개당중량</th>
            <th className={th} rowSpan={2}>구매단가</th>
            <th className={th} rowSpan={2}>공임적용</th>
            <th className={th} colSpan={4}>등급별 판매단가</th>
            <th className={th} rowSpan={2}>비고</th>
          </tr>
          <tr>
            {[1, 2, 3, 4].map((g) => (
              <th key={g} className={th}>{g}등급</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className={`${td} text-center text-caption`}>{i + 1}</td>
              <td className={td}>{ynSel(r.isMain, (b) => set(i, { isMain: b }), `${i + 1}줄 메인`)}</td>
              <td className={`${td} min-w-[180px]`}>
                <select className={`${cell}`} value={r.sel} onChange={(e) => pick(i, e.target.value)} aria-label={`${i + 1}줄 스톤명`}>
                  <option value=""></option>
                  {(stones ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  {stones !== null ? <option value={NEW_STONE_ROW}>+ 새 스톤…</option> : null}
                </select>
                {r.sel === NEW_STONE_ROW ? (
                  <input
                    className={`${cell} mt-0.5`}
                    value={r.newName}
                    onChange={(e) => set(i, { newName: e.target.value })}
                    placeholder="예: 랩다이아/조각/3.0"
                    aria-label={`${i + 1}줄 새 스톤 이름`}
                  />
                ) : null}
              </td>
              <td className={td}>{ynSel(r.countApplies, (b) => set(i, { countApplies: b }), `${i + 1}줄 알수적용`)}</td>
              <td className={td}>
                <input className={`${cell} text-right w-14`} inputMode="numeric" value={r.count} onChange={(e) => set(i, { count: e.target.value })} aria-label={`${i + 1}줄 알수`} />
              </td>
              <td className={td}>{ynSel(r.deduct, (b) => set(i, { deduct: b }), `${i + 1}줄 중량차감`)}</td>
              <td className={td}>
                <input className={`${cell} text-right w-20`} inputMode="decimal" value={r.weightEach} onChange={(e) => set(i, { weightEach: e.target.value })} aria-label={`${i + 1}줄 개당중량`} />
              </td>
              <td className={td}>
                <input className={`${cell} text-right w-20`} inputMode="numeric" value={r.buy} onChange={(e) => set(i, { buy: e.target.value })} aria-label={`${i + 1}줄 구매단가`} />
              </td>
              <td className={td}>{ynSel(r.laborApplies, (b) => set(i, { laborApplies: b }), `${i + 1}줄 공임적용`)}</td>
              {[0, 1, 2, 3].map((g) => (
                <td key={g} className={td}>
                  <input
                    className={`${cell} text-right w-20`}
                    inputMode="numeric"
                    value={r.sale[g]}
                    onChange={(e) => set(i, { sale: r.sale.map((x, k) => (k === g ? e.target.value : x)) as StoneRowForm["sale"] })}
                    aria-label={`${i + 1}줄 판매 ${g + 1}등급`}
                  />
                </td>
              ))}
              <td className={td}>
                <input className={cell} value={r.note} onChange={(e) => set(i, { note: e.target.value })} aria-label={`${i + 1}줄 비고`} />
              </td>
            </tr>
          ))}
          <tr className="bg-warn/5 font-semibold">
            <td className={`${td} text-center`} colSpan={4}>합계</td>
            <td className={`${td} text-right tabular-nums px-2`}>{total.count || ""}</td>
            <td className={td} />
            <td className={`${td} text-right tabular-nums px-2`}>{total.gram ? total.gram.toFixed(4) : ""}</td>
            <td className={td} colSpan={2} />
            <td className={`${td} text-right tabular-nums px-2`}>{total.fee ? total.fee.toLocaleString("ko-KR") : ""}</td>
            <td className={td} colSpan={4} />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
