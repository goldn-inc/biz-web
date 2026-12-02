"use client";

import { useEffect, useRef, useState } from "react";
import { GP_CATEGORY_LABEL, GP_METAL_LABEL } from "@/lib/gp";
import {
  GP_CATALOG_PHOTO_LIMIT,
  downloadGpCatalogXlsx,
  fetchGpCatalogRows,
  type GpCatalogExportFilter,
  type GpCatalogExportPart,
} from "./exportXlsx";
import {
  GP_CATALOG_PRINT_LIMIT,
  gpCatalogPrintHtml,
  openPrintWindow,
  printInWindow,
} from "./printCatalog";

const MENU: Array<{ part: GpCatalogExportPart; label: string; photos?: boolean }> = [
  { part: "all", label: "전체(시트 3장)" },
  { part: "base", label: "기본정보만" },
  { part: "labor", label: "색상별 공임만" },
  { part: "stone", label: "스톤만" },
  { part: "base", label: "기본정보 + 사진", photos: true },
];

const n = (v: number) => v.toLocaleString("ko-KR");
const btn =
  "h-8 px-3 rounded-md border border-line text-body hover:bg-surface disabled:opacity-50 disabled:cursor-not-allowed";

/**
 * 머리에 적는 조건 글 — 무엇을 걸고 뽑았는지 종이에서 알 수 있게.
 * @param filter 화면에 걸린 거르개
 * @param supplierName 고른 매입처 이름
 * @param total 모델 수
 * @returns 「분류 반지 · 정상상품 · 총 120건」
 */
function condText(
  filter: GpCatalogExportFilter,
  supplierName: string | null,
  total: number,
): string {
  return [
    filter.category ? `분류 ${GP_CATEGORY_LABEL[filter.category]}` : "분류 전체",
    filter.metal ? GP_METAL_LABEL[filter.metal] : "",
    supplierName ? `매입처 ${supplierName}` : "",
    filter.includeInactive ? "단종 포함" : "정상상품",
    filter.stoneId ? "스톤 필터" : "",
    filter.q ? `검색 ${filter.q}` : "",
    `총 ${n(total)}건`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * 카다로그 「엑셀」·「출력」 단추 — 지금 걸린 검색·거르개 결과 전부를 내려받거나 인쇄한다(쪽 넘김과 무관).
 * 매장 범위는 서버가 토큰으로 건다.
 * @param props.token 매장 토큰
 * @param props.filter 화면에 걸린 거르개
 * @param props.supplierName 고른 매입처 이름(인쇄 머리에 적는다)
 * @param props.view 카드 보기면 카드 4열, 목록 보기면 표로 뽑는다
 * @param props.total 화면이 아는 모델 수. 아직 모르면 null
 * @returns 단추 둘과 진행·결과 안내
 */
export function GpCatalogExportButtons({
  token,
  filter,
  supplierName,
  view,
  total,
}: {
  token: string | null;
  filter: GpCatalogExportFilter;
  supplierName: string | null;
  view: "card" | "table";
  total: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  /**
   * 실패 안내.
   * @param e 오류
   */
  const fail = (e: unknown) =>
    setNote(e instanceof Error ? e.message : "내려받지 못했습니다. 잠시 뒤 다시 해 주세요.");

  /**
   * 엑셀 받기.
   * @param part 넣을 시트
   * @param photos 사진 열을 넣는다
   */
  const excel = async (part: GpCatalogExportPart, photos: boolean) => {
    setOpen(false);
    setNote(null);
    setBusy("받는 중…");
    try {
      const rows = await fetchGpCatalogRows(token, part, filter, (done, all) =>
        setBusy(`${n(done)} / ${n(all)} 모델 받는 중…`),
      );
      if (!rows.total) {
        setNote("조건에 맞는 모델이 없습니다.");
        return;
      }
      if (photos && rows.base.length > GP_CATALOG_PHOTO_LIMIT) {
        setNote(
          `사진 포함은 모델 ${n(GP_CATALOG_PHOTO_LIMIT)}개까지입니다(지금 ${n(rows.base.length)}개). 검색·거르개로 좁혀 주세요.`,
        );
        return;
      }
      setBusy(photos ? "사진을 넣어 파일 만드는 중…" : "파일 만드는 중…");
      const made = await downloadGpCatalogXlsx(part, rows, photos);
      const withPhoto = rows.base.filter((r) => r.photo).length;
      setNote(
        `${made.file} · 모델 ${n(rows.total)}건` +
          (photos
            ? ` · 사진 ${n(made.photos)}장${made.photos < withPhoto ? `(${n(withPhoto - made.photos)}장은 사진 서버가 읽기를 막아 빠졌습니다)` : ""}`
            : ""),
      );
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  /** 인쇄 창을 열어 지금 조건의 모델을 뽑는다. */
  const print = async () => {
    setNote(null);
    const over = (count: number) =>
      `한 번에 ${n(GP_CATALOG_PRINT_LIMIT)}모델까지 뽑을 수 있습니다(지금 ${n(count)}건). 검색·거르개로 좁혀 주세요.`;
    if (total != null && total > GP_CATALOG_PRINT_LIMIT) {
      setNote(over(total));
      return;
    }
    // 창은 누른 그 자리에서 열어야 브라우저가 막지 않는다
    const w = openPrintWindow();
    if (!w) {
      setNote("브라우저가 새 창을 막았습니다. 주소창 옆의 팝업 차단을 풀고 다시 눌러 주세요.");
      return;
    }
    setBusy("인쇄할 내용 받는 중…");
    try {
      const rows = await fetchGpCatalogRows(token, "base", filter, (done, all) =>
        setBusy(`${n(done)} / ${n(all)} 모델 받는 중…`),
      );
      if (!rows.total || rows.total > GP_CATALOG_PRINT_LIMIT) {
        w.close();
        setNote(rows.total ? over(rows.total) : "조건에 맞는 모델이 없습니다.");
        return;
      }
      setBusy("사진이 뜨기를 기다리는 중…");
      await printInWindow(
        w,
        gpCatalogPrintHtml(view, rows.base, condText(filter, supplierName, rows.total)),
      );
    } catch (e) {
      w.close();
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div ref={box} className="relative inline-flex">
        <button
          type="button"
          className={btn}
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={!!busy}
          onClick={() => setOpen((x) => !x)}
        >
          엑셀
        </button>
        {open ? (
          <div
            role="menu"
            aria-label="엑셀로 받을 내용"
            className="absolute left-0 top-9 z-20 min-w-48 rounded-md border border-line bg-white p-1 shadow-lg flex flex-col"
          >
            {MENU.map((m) => {
              const tooMany = !!m.photos && total != null && total > GP_CATALOG_PHOTO_LIMIT;
              return (
                <button
                  key={m.label}
                  type="button"
                  role="menuitem"
                  disabled={tooMany}
                  title={
                    tooMany
                      ? `사진 포함은 모델 ${n(GP_CATALOG_PHOTO_LIMIT)}개까지입니다. 검색·거르개로 좁혀 주세요.`
                      : undefined
                  }
                  className="h-8 px-2 rounded text-left text-[13px] text-body hover:bg-surface disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                  onClick={() => void excel(m.part, !!m.photos)}
                >
                  {m.label}
                  {m.photos ? (
                    <span className="ml-1.5 text-[11px] text-caption">
                      {n(GP_CATALOG_PHOTO_LIMIT)}개까지
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <button
        type="button"
        className={btn}
        disabled={!!busy}
        onClick={() => void print()}
        title={view === "card" ? "A4 카드 4열로 뽑습니다" : "A4 표로 뽑습니다"}
      >
        출력
      </button>
      {busy || note ? (
        <span role="status" className="text-[12px] text-caption">
          {busy ?? note}
        </span>
      ) : null}
    </>
  );
}
