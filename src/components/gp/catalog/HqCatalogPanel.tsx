"use client";

/* eslint-disable @next/next/no-img-element -- 본사 사진은 사방넷 이미지 서버 주소, next/image 최적화 불필요(격자 썸네일) */

import { useEffect, useState } from "react";
import { bizApiFetch, BizApiError } from "@/lib/api";
import {
  GP_CATEGORY_LABEL,
  gram,
  krw,
  variantLabel,
  type GpCatalogProductDetail,
  type GpCategory,
  type GpHqModel,
  type GpHqModelPage,
} from "@/lib/gp";

const PURITIES = ["14K", "18K", "24K", "10K", "925"] as const;
const PAGE_SIZE = 48;
const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";

/**
 * 본사 원장 모델 목록(골드펜 카다로그 카드 모양). 매장은 여기서 모델을 받아 자기 카다로그로 가져간다.
 * 사진·품명·순도/색상 줄은 본사 원장에서 온다. 공임은 매장 등급 값 하나만 보인다(등급이 없으면 비어 있음).
 * @param token biz 토큰
 * @param onOpenProduct 받은 모델(매장 모델 id)을 열 때
 * @returns 거르개 줄 + 카드 격자 + 쪽 넘김
 */
export function HqCatalogPanel({
  token,
  onOpenProduct,
}: {
  token: string;
  onOpenProduct: (productId: string) => void;
}) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<GpCategory | "">("");
  const [purity, setPurity] = useState<string>("");
  const [notAdopted, setNotAdopted] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<GpHqModelPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  /** 거르개·쪽을 바꾼 뒤 새 결과가 올 때까지 이전 목록을 흐리게 둔다. */
  const [loadedKey, setLoadedKey] = useState("");

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (query) params.set("q", query);
    if (category) params.set("category", category);
    if (purity) params.set("purity", purity);
    if (notAdopted) params.set("notAdopted", "true");
    const key = `${params.toString()}#${reload}`;
    void bizApiFetch<GpHqModelPage>(`/biz/gp/products/hq?${params.toString()}`, { token })
      .then((r) => {
        if (!cancelled) {
          setData(r);
          setError(null);
          setLoadedKey(key);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof BizApiError ? e.message : "본사 모델을 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, query, category, purity, notAdopted, page, reload]);

  /**
   * 본사 모델을 내 카다로그로 받는다(두 번 눌러도 하나).
   * @param m 본사 모델
   */
  const adopt = (m: GpHqModel) => {
    setBusyId(m.hqModelId);
    setActionError(null);
    void bizApiFetch<GpCatalogProductDetail>("/biz/gp/products/adopt", {
      method: "POST",
      body: { hqModelId: m.hqModelId },
      token,
    })
      .then((p) => {
        setReload((n) => n + 1);
        onOpenProduct(p.id);
      })
      .catch((e) => setActionError(e instanceof BizApiError ? e.message : "받지 못했습니다."))
      .finally(() => setBusyId(null));
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const currentKey = (() => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (query) params.set("q", query);
    if (category) params.set("category", category);
    if (purity) params.set("purity", purity);
    if (notAdopted) params.set("notAdopted", "true");
    return `${params.toString()}#${reload}`;
  })();
  const stale = data !== null && loadedKey !== currentKey && !error;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 py-2 border-b border-line bg-white flex flex-wrap items-center gap-1.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setQuery(q.trim());
          }}
          className="flex items-center gap-1.5"
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="모델번호·품명"
            aria-label="본사 모델 검색"
            className="h-8 w-56 px-2 rounded-md border border-line bg-white"
          />
          <button type="submit" className="h-8 px-3 rounded-md bg-primary text-white font-bold">
            검색
          </button>
        </form>
        <select
          value={category}
          onChange={(e) => {
            setPage(1);
            setCategory(e.target.value as GpCategory | "");
          }}
          className={dd}
          aria-label="분류"
        >
          <option value="">분류: 전체</option>
          {(Object.keys(GP_CATEGORY_LABEL) as GpCategory[]).map((c) => (
            <option key={c} value={c}>
              분류: {GP_CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
        <select
          value={purity}
          onChange={(e) => {
            setPage(1);
            setPurity(e.target.value);
          }}
          className={dd}
          aria-label="순도"
        >
          <option value="">순도: 전체</option>
          {PURITIES.map((p) => (
            <option key={p} value={p}>
              순도: {p}
            </option>
          ))}
        </select>
        <label className="ml-1 flex items-center gap-1.5 cursor-pointer select-none text-[13px]">
          <input
            type="checkbox"
            checked={notAdopted}
            onChange={(e) => {
              setPage(1);
              setNotAdopted(e.target.checked);
            }}
            className="accent-primary"
          />
          <span className="font-semibold">안 받은 것만</span>
        </label>
        <span className="ml-auto text-[12px] text-caption">
          {data ? `총 ${data.total.toLocaleString()} 건 : ${data.page} / ${pages} 쪽` : "불러오는 중…"}
        </span>
      </div>

      {data && data.rows.every((m) => m.variants.every((v) => v.laborFeeKrw === null)) ? (
        <div className="px-4 py-1.5 text-[12px] bg-amber-50 text-amber-800 border-b border-amber-100">
          {data.laborGradeSet
            ? "본사 공임이 아직 내려오지 않아 비어 있습니다."
            : "본사 공임 등급이 아직 정해지지 않아 공임은 비어 있습니다."}{" "}
          받은 뒤 줄마다 직접 넣을 수 있습니다.
        </div>
      ) : null}
      {actionError ? (
        <div role="alert" className="px-4 py-1.5 text-[12px] bg-red-50 text-red-700 border-b border-red-100">
          {actionError}
        </div>
      ) : null}

      <div className="flex-1 overflow-auto bg-white p-3">
        {error ? (
          <div className="p-6 text-center text-red-600">
            {error}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setReload((n) => n + 1);
              }}
              className="ml-2 h-7 px-3 rounded-md border border-line text-body"
            >
              다시 불러오기
            </button>
          </div>
        ) : data && data.rows.length === 0 ? (
          <div className="p-10 text-center text-caption">조건에 맞는 본사 모델이 없습니다.</div>
        ) : (
          <div
            aria-busy={stale}
            className={`grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3 transition-opacity ${stale ? "opacity-50" : ""}`}
          >
            {(data?.rows ?? []).map((m) => (
              <div key={m.hqModelId} className="rounded-lg border border-line overflow-hidden flex flex-col bg-white">
                <div className="relative h-44 bg-surface flex items-center justify-center overflow-hidden">
                  {m.photoUrls[0] ? (
                    <img
                      src={m.photoUrls[0]}
                      alt={m.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain bg-white"
                    />
                  ) : (
                    <span className="text-caption text-[12px]">사진 없음</span>
                  )}
                  {m.adoptedProductId ? (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-ok text-white text-[11px] font-bold">
                      받음
                    </span>
                  ) : null}
                </div>
                <div className="p-2.5 flex flex-col gap-1 text-[12px]">
                  <div className="font-bold text-primary tabular-nums truncate" title={m.modelNo}>
                    {m.modelNo}
                  </div>
                  <div className="font-bold text-[13px] text-ink truncate" title={m.name}>
                    {m.name}
                  </div>
                  <div className="text-caption">{m.category ? GP_CATEGORY_LABEL[m.category] : "기타"}</div>
                  <ul className="flex flex-col gap-0.5">
                    {m.variants.slice(0, 4).map((v) => (
                      <li key={v.id} className="flex items-center gap-1.5 tabular-nums">
                        <span className="font-semibold text-body">{variantLabel(v)}</span>
                        <span className="text-caption">{v.weightGram != null ? `${gram(v.weightGram)}g` : "—"}</span>
                        {v.laborFeeKrw != null ? (
                          <span className="ml-auto font-semibold text-ink tabular-nums">{krw(v.laborFeeKrw)}</span>
                        ) : null}
                      </li>
                    ))}
                    {m.variants.length > 4 ? (
                      <li className="text-caption">외 {m.variants.length - 4}줄</li>
                    ) : null}
                  </ul>
                  <div className="mt-1">
                    {m.adoptedProductId ? (
                      <button
                        type="button"
                        onClick={() => onOpenProduct(m.adoptedProductId as string)}
                        className="h-7 px-2 rounded-md border border-line text-body hover:bg-surface"
                      >
                        내 모델 보기
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId !== null}
                        onClick={() => adopt(m)}
                        className="h-7 px-2 rounded-md bg-primary hover:bg-primary-light disabled:opacity-50 text-white font-bold"
                      >
                        {busyId === m.hqModelId ? "받는 중…" : "내 카다로그로 받기"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="h-11 shrink-0 border-t border-line bg-white flex items-center justify-center gap-2 text-[13px]">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => setPage((p) => p - 1)}
          className="h-7 px-3 rounded-md border border-line disabled:opacity-40"
        >
          이전
        </button>
        <span className="tabular-nums">
          {page} / {pages}
        </span>
        <button
          type="button"
          disabled={page >= pages}
          onClick={() => setPage((p) => p + 1)}
          className="h-7 px-3 rounded-md border border-line disabled:opacity-40"
        >
          다음
        </button>
      </div>
    </div>
  );
}
