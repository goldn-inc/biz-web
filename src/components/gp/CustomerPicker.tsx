"use client";

import { useState } from "react";
import { bizApiFetch, BizApiError } from "@/lib/api";
import type { GpCustomerRow } from "@/lib/gp";

type Picked = { id: string; name: string };

type Props = {
  token: string;
  value: Picked | null;
  onChange: (next: Picked | null) => void;
};

/**
 * 고객 고르기 — 이름·전화번호·뒷 4자리로 찾아 하나를 고른다. 검색어는 POST 본문으로 보낸다(URL 에 안 실음).
 * @param props 토큰·고른 고객·바꾸는 함수
 * @returns 고객 고르기 칸
 */
export function CustomerPicker({ token, value, onChange }: Props) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<GpCustomerRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const search = () => {
    const needle = q.trim();
    if (!needle) return;
    setBusy(true);
    setError(null);
    void bizApiFetch<{ customers: GpCustomerRow[] }>("/biz/gp/customers/search", {
      method: "POST",
      token,
      body: { q: needle, pageSize: 20 },
    })
      .then((r) => setResults(r.customers))
      .catch((e) => setError(e instanceof BizApiError ? e.message : "고객을 찾지 못했습니다."))
      .finally(() => setBusy(false));
  };

  if (value) {
    return (
      <div className="flex items-center gap-1.5">
        <span className="flex-1 h-8 px-2 inline-flex items-center rounded-md border border-line bg-surface font-semibold">
          {value.name}
        </span>
        <button
          type="button"
          onClick={() => {
            onChange(null);
            setResults(null);
          }}
          className="h-8 px-2 rounded-md border border-line hover:bg-surface"
        >
          바꾸기
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-1.5">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              search();
            }
          }}
          placeholder="이름 · 전화번호 · 뒷 4자리"
          aria-label="고객 찾기"
          className="flex-1 h-8 px-2 rounded-md border border-line bg-white"
        />
        <button
          type="button"
          disabled={busy}
          onClick={search}
          className="h-8 px-3 rounded-md border border-line hover:bg-surface disabled:opacity-50"
        >
          {busy ? "찾는 중…" : "찾기"}
        </button>
      </div>
      {error ? <div className="mt-1 text-red-600 text-[12px]">{error}</div> : null}
      {results ? (
        results.length === 0 ? (
          <div className="mt-1 text-caption text-[12px]">맞는 고객이 없습니다. 고객 목록에서 먼저 등록하세요.</div>
        ) : (
          <ul className="mt-1 max-h-40 overflow-y-auto border border-line rounded-md divide-y divide-line">
            {results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onChange({ id: c.id, name: c.name })}
                  className="w-full text-left px-2 py-1.5 hover:bg-surface"
                >
                  <span className="font-semibold">{c.name}</span>
                  <span className="ml-2 text-caption tabular-nums">{c.phoneMasked ?? ""}</span>
                  {c.spouseName ? <span className="ml-2 text-caption">배우자 {c.spouseName}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}
