"use client";

/**
 * 페이지 번호 줄 — 이전 · 1 · … · 지금 앞뒤 2쪽 · … · 마지막 · 다음(골드펜 목록 아래 줄).
 * @param page 지금 페이지(0부터)
 * @param pages 전체 페이지 수
 * @param onGo 페이지를 고를 때
 * @returns 번호 줄, 한 쪽뿐이면 null
 */
export function Pager({ page, pages, onGo }: { page: number; pages: number; onGo: (n: number) => void }) {
  if (pages <= 1) return null;
  const nums: Array<number | "gap"> = [0];
  const from = Math.max(1, page - 2);
  const to = Math.min(pages - 2, page + 2);
  if (from > 1) nums.push("gap");
  for (let i = from; i <= to; i++) nums.push(i);
  if (to < pages - 2) nums.push("gap");
  nums.push(pages - 1);
  const btn = "h-8 min-w-8 px-2 rounded-md border text-[13px] tabular-nums";
  return (
    <nav aria-label="페이지" className="flex flex-wrap items-center justify-center gap-1 py-3">
      <button
        type="button"
        disabled={page === 0}
        onClick={() => onGo(page - 1)}
        className={`${btn} border-line bg-white text-body hover:bg-surface disabled:opacity-40`}
      >
        이전
      </button>
      {nums.map((n, i) =>
        n === "gap" ? (
          <span key={`g${i}`} className="px-1 text-caption">
            …
          </span>
        ) : (
          <button
            key={n}
            type="button"
            aria-current={n === page ? "page" : undefined}
            onClick={() => onGo(n)}
            className={`${btn} ${
              n === page ? "border-primary bg-primary text-white font-semibold" : "border-line bg-white text-body hover:bg-surface"
            }`}
          >
            {(n + 1).toLocaleString("ko-KR")}
          </button>
        ),
      )}
      <button
        type="button"
        disabled={page >= pages - 1}
        onClick={() => onGo(page + 1)}
        className={`${btn} border-line bg-white text-body hover:bg-surface disabled:opacity-40`}
      >
        다음
      </button>
    </nav>
  );
}
