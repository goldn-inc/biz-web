"use client";

import { useCallback, useEffect, useState } from "react";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_PURITIES_BY_METAL,
  gram,
  krw,
  variantLabel,
  type GpMetalType,
  type GpProductVariant,
} from "@/lib/gp";

type Draft = { weightGram: string; laborFeeKrw: string; tagPrice: string; memo: string };
const toDraft = (v: GpProductVariant): Draft => ({
  weightGram: v.weightGram != null ? String(v.weightGram) : "",
  laborFeeKrw: v.laborFeeKrw != null ? String(v.laborFeeKrw) : "",
  tagPrice: v.tagPrice != null ? String(v.tagPrice) : "",
  memo: v.memo ?? "",
});
const numOrNull = (s: string): number | null => (s.trim() ? Number(s.replace(/,/g, "")) : null);
/** 빈 칸은 괜찮고, 숫자가 아니거나 음수면 잘못된 입력. */
const badNumber = (s: string): boolean => {
  const n = numOrNull(s);
  return n !== null && (!Number.isFinite(n) || n < 0);
};
const cell = "px-2 py-1.5 whitespace-nowrap";
const input = "h-7 px-1.5 rounded border border-line bg-white w-full text-[12px]";

/**
 * 모델의 순도·색상 줄 표(14K 옐로우골드, 18K 로즈골드 …). 줄마다 중량·공임·TAG가·메모를 고치고,
 * 본사에서 받은 줄은 고친 칸을 본사 값으로 되돌릴 수 있다. 매장이 고친 칸은 본사 동기가 건드리지 않는다.
 * @param productId 매장 모델 id
 * @param metalType 모델 재질(더할 수 있는 순도를 정한다)
 * @param token biz 토큰
 * @returns 줄 표
 */
export function VariantTable({
  productId,
  metalType,
  token,
}: {
  productId: string;
  metalType: GpMetalType;
  token: string;
}) {
  const [rows, setRows] = useState<GpProductVariant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<{ purityCode: string; color: string; weightGram: string; laborFeeKrw: string } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    void bizApiFetch<{ variants: GpProductVariant[] }>(`/biz/gp/products/${productId}/variants`, { token })
      .then((r) => {
        if (!cancelled) setRows(r.variants);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof BizApiError ? e.message : "줄을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [productId, token]);

  /**
   * 줄 고치기·되돌리기·더하기 공용 호출. 성공하면 서버가 준 줄 목록으로 바꾼다.
   * @param path 호출 주소
   * @param method POST | PATCH
   * @param body 본문
   * @param done 성공 뒤 할 일
   */
  const send = useCallback(
    (path: string, method: "POST" | "PATCH", body: unknown, done: () => void) => {
      setBusy(true);
      setError(null);
      void bizApiFetch<{ variants: GpProductVariant[] }>(path, { method, body, token })
        .then((r) => {
          setRows(r.variants);
          done();
        })
        .catch((e) => setError(e instanceof BizApiError ? e.message : "저장하지 못했습니다."))
        .finally(() => setBusy(false));
    },
    [token],
  );

  const saveEdit = (v: GpProductVariant) => {
    if (!draft) return;
    if (badNumber(draft.weightGram) || badNumber(draft.laborFeeKrw) || badNumber(draft.tagPrice)) {
      setError("중량·공임·TAG가에는 0 이상의 숫자만 넣을 수 있습니다.");
      return;
    }
    const before = toDraft(v);
    const body: Record<string, unknown> = {};
    if (draft.weightGram !== before.weightGram) body.weightGram = numOrNull(draft.weightGram);
    if (draft.laborFeeKrw !== before.laborFeeKrw) body.laborFeeKrw = numOrNull(draft.laborFeeKrw);
    if (draft.tagPrice !== before.tagPrice) body.tagPrice = numOrNull(draft.tagPrice);
    if (draft.memo !== before.memo) body.memo = draft.memo.trim() || null;
    if (!Object.keys(body).length) {
      setEditId(null);
      return;
    }
    send(`/biz/gp/products/${productId}/variants/${v.id}`, "PATCH", body, () => setEditId(null));
  };

  const purities = GP_PURITIES_BY_METAL[metalType].filter((p) => p !== "UNKNOWN");

  return (
    <div className="border border-line rounded-md overflow-hidden text-[12px]">
      <div className="px-2 py-1 bg-surface font-bold border-b border-line flex items-center">
        순도·색상 줄
        <span className="ml-1.5 font-normal text-caption">본사 줄의 고친 칸은 동기가 덮어쓰지 않습니다</span>
        {adding ? null : (
          <button
            type="button"
            onClick={() => setAdding({ purityCode: purities[0] ?? "", color: "", weightGram: "", laborFeeKrw: "" })}
            className="ml-auto h-6 px-2 rounded border border-line bg-white hover:bg-surface font-semibold"
          >
            줄 더하기
          </button>
        )}
      </div>
      {error ? (
        <div role="alert" className="px-2 py-1.5 text-red-700 bg-red-50">
          {error}
        </div>
      ) : null}
      {rows === null && !error ? (
        <div className="px-2 py-3 text-caption">불러오는 중…</div>
      ) : (
        <table className="w-full border-collapse">
          <thead>
            <tr className="text-caption text-left border-b border-line">
              <th className={cell}>순도·색</th>
              <th className={`${cell} text-right`}>중량(g)</th>
              <th className={`${cell} text-right`}>공임</th>
              <th className={`${cell} text-right`}>TAG가</th>
              <th className={cell}>메모</th>
              <th className={`${cell} text-right`}>재고</th>
              <th className={cell} />
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((v) => {
              const mark = (k: GpProductVariant["overridden"][number]) =>
                v.hqVariantId && v.overridden.includes(k) ? (
                  <span className="ml-1 px-1 rounded bg-amber-50 text-amber-700 text-[10px] font-bold">고침</span>
                ) : null;
              if (editId === v.id && draft) {
                return (
                  <tr key={v.id} className="border-b border-line/70 bg-primary/5/40">
                    <td className={`${cell} font-semibold`}>{variantLabel(v)}</td>
                    <td className={cell}>
                      <input aria-label="중량" className={`${input} text-right`} value={draft.weightGram} onChange={(e) => setDraft({ ...draft, weightGram: e.target.value })} />
                    </td>
                    <td className={cell}>
                      <input aria-label="공임" className={`${input} text-right`} value={draft.laborFeeKrw} onChange={(e) => setDraft({ ...draft, laborFeeKrw: e.target.value })} />
                    </td>
                    <td className={cell}>
                      <input aria-label="TAG가" className={`${input} text-right`} value={draft.tagPrice} onChange={(e) => setDraft({ ...draft, tagPrice: e.target.value })} />
                    </td>
                    <td className={cell}>
                      <input aria-label="메모" className={input} value={draft.memo} onChange={(e) => setDraft({ ...draft, memo: e.target.value })} />
                    </td>
                    <td className={`${cell} text-right tabular-nums`}>{v.inStockCount}</td>
                    <td className={`${cell} text-right`}>
                      <button type="button" disabled={busy} onClick={() => saveEdit(v)} className="h-6 px-2 rounded bg-primary text-white font-bold disabled:opacity-50">
                        저장
                      </button>
                      <button type="button" onClick={() => setEditId(null)} className="ml-1 h-6 px-2 rounded border border-line">
                        취소
                      </button>
                    </td>
                  </tr>
                );
              }
              return (
                <tr key={v.id} className={`border-b border-line/70 ${v.isActive ? "" : "opacity-50"}`}>
                  <td className={`${cell} font-semibold`}>
                    {variantLabel(v)}
                    {v.hqVariantId ? (
                      <span className="ml-1 px-1 rounded bg-primary/5 text-primary text-[10px] font-bold">본사</span>
                    ) : null}
                  </td>
                  <td className={`${cell} text-right tabular-nums`}>
                    {gram(v.weightGram)}
                    {mark("weightGram")}
                    {v.weightMinGram != null && v.weightMaxGram != null && v.weightMinGram !== v.weightMaxGram ? (
                      <div className="text-[10px] text-caption">
                        {gram(v.weightMinGram)}~{gram(v.weightMaxGram)}
                      </div>
                    ) : null}
                  </td>
                  <td className={`${cell} text-right tabular-nums`}>
                    {v.laborFeeKrw != null ? krw(v.laborFeeKrw) : "—"}
                    {mark("laborFeeKrw")}
                  </td>
                  <td className={`${cell} text-right tabular-nums text-ink font-semibold`}>
                    {v.tagPrice != null ? krw(v.tagPrice) : <span className="text-caption font-normal">—</span>}
                  </td>
                  <td className={`${cell} max-w-40 truncate`} title={v.memo ?? undefined}>
                    {v.memo ?? ""}
                  </td>
                  <td className={`${cell} text-right tabular-nums`}>{v.inStockCount}</td>
                  <td className={`${cell} text-right`}>
                    <button
                      type="button"
                      onClick={() => {
                        setEditId(v.id);
                        setDraft(toDraft(v));
                      }}
                      className="h-6 px-2 rounded border border-line hover:bg-surface"
                      aria-label={`${variantLabel(v)} 줄 고치기`}
                    >
                      고치기
                    </button>
                    {v.hqVariantId && (v.overridden.includes("weightGram") || v.overridden.includes("laborFeeKrw")) ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          send(
                            `/biz/gp/products/${productId}/variants/${v.id}`,
                            "PATCH",
                            { resetToHq: v.overridden.filter((k) => k === "weightGram" || k === "laborFeeKrw") },
                            () => undefined,
                          )
                        }
                        className="ml-1 h-6 px-2 rounded border border-line hover:bg-surface disabled:opacity-50"
                        title="고친 중량·공임을 본사 값으로 되돌립니다"
                      >
                        본사 값으로
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            {adding ? (
              <tr className="bg-surface/60">
                <td className={cell}>
                  <div className="flex gap-1">
                    <select aria-label="순도" className={`${input} w-20`} value={adding.purityCode} onChange={(e) => setAdding({ ...adding, purityCode: e.target.value })}>
                      {purities.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                    <input aria-label="색" placeholder="색(예: 로즈골드)" className={`${input} w-28`} value={adding.color} onChange={(e) => setAdding({ ...adding, color: e.target.value })} />
                  </div>
                </td>
                <td className={cell}>
                  <input aria-label="새 줄 중량" className={`${input} text-right`} value={adding.weightGram} onChange={(e) => setAdding({ ...adding, weightGram: e.target.value })} />
                </td>
                <td className={cell}>
                  <input aria-label="새 줄 공임" className={`${input} text-right`} value={adding.laborFeeKrw} onChange={(e) => setAdding({ ...adding, laborFeeKrw: e.target.value })} />
                </td>
                <td className={cell} colSpan={3} />
                <td className={`${cell} text-right`}>
                  <button
                    type="button"
                    disabled={busy || !adding.purityCode}
                    onClick={() => {
                      if (badNumber(adding.weightGram) || badNumber(adding.laborFeeKrw)) {
                        setError("중량·공임에는 0 이상의 숫자만 넣을 수 있습니다.");
                        return;
                      }
                      send(
                        `/biz/gp/products/${productId}/variants`,
                        "POST",
                        {
                          purityCode: adding.purityCode,
                          ...(adding.color.trim() ? { color: adding.color.trim() } : {}),
                          ...(numOrNull(adding.weightGram) != null ? { weightGram: numOrNull(adding.weightGram) } : {}),
                          ...(numOrNull(adding.laborFeeKrw) != null ? { laborFeeKrw: numOrNull(adding.laborFeeKrw) } : {}),
                        },
                        () => setAdding(null),
                      );
                    }}
                    className="h-6 px-2 rounded bg-primary text-white font-bold disabled:opacity-50"
                  >
                    더하기
                  </button>
                  <button type="button" onClick={() => setAdding(null)} className="ml-1 h-6 px-2 rounded border border-line">
                    취소
                  </button>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      )}
    </div>
  );
}
