import { GP_CATEGORY_LABEL } from "@/lib/gp";
import type { GpCatalogExportBaseRow } from "./exportXlsx";

/** 한 번에 뽑는 모델 수 — A4 카드 125쪽. 넘으면 조건을 좁히게 한다. */
export const GP_CATALOG_PRINT_LIMIT = 2000;
const CARDS_PER_PAGE = 16;

/* 인쇄 규칙은 새 창의 문서에만 들어간다 — 카다로그 화면의 CSS 와 섞이지 않는다. */
const CSS = `
@page { size: A4 portrait; margin: 12mm 10mm 14mm; }
* { box-sizing: border-box; } body { margin: 0; font: 9pt/1.35 "Malgun Gothic", "맑은 고딕", sans-serif; color: #1f1f1f; }
.head { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1.5pt solid #1f1f1f; padding-bottom: 3pt; margin-bottom: 6pt; }
.head h1 { font-size: 13pt; margin: 0; } .head span { font-size: 8pt; color: #555; }
.grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5pt; }
.card { border: .6pt solid #c9c9c9; padding: 4pt; break-inside: avoid; display: flex; flex-direction: column; height: 62mm; overflow: hidden; }
.ph { height: 33mm; display: flex; align-items: center; justify-content: center; background: #fafafa; margin-bottom: 3pt; }
.ph img { max-width: 100%; max-height: 100%; object-fit: contain; } .ph i { color: #aaa; font-style: normal; font-size: 8pt; }
.no { font-weight: 700; font-size: 9pt; word-break: break-all; } .sub { color: #555; font-size: 8pt; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.line { display: flex; justify-content: space-between; font-size: 8.5pt; } .line b { font-variant-numeric: tabular-nums; }
.memo { font-size: 7.5pt; color: #555; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; margin-top: auto; white-space: pre-line; }
.page { break-after: page; } .page:last-child { break-after: auto; }
table { width: 100%; border-collapse: collapse; font-size: 8pt; } thead { display: table-header-group; }
th { background: #edebe6; font-weight: 700; } th, td { border: .5pt solid #c9c9c9; padding: 2.5pt 3pt; vertical-align: middle; }
td.n { text-align: right; font-variant-numeric: tabular-nums; } td.c { text-align: center; } td.p { width: 13mm; padding: 1pt; text-align: center; } td.p img { max-width: 11mm; max-height: 14mm; }
tr { break-inside: avoid; } td.m { font-weight: 700; word-break: break-all; }
.wait { padding: 24pt; font-size: 11pt; color: #555; }
@media screen { body { padding: 12mm 10mm; max-width: 210mm; margin: 0 auto; } .page { margin-bottom: 10mm; } }
@media print { .wait { display: none; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`;

const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const won = (v: number | null) =>
  v == null ? "" : Math.round(v).toLocaleString("ko-KR");
const gram = (v: number | null) =>
  v == null ? "" : v.toFixed(3).replace(/\.?0+$/, "");
const today = () =>
  new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const head = (title: string, cond: string) =>
  `<div class="head"><h1>${esc(title)}</h1><span>${esc(cond)} · 뽑은 날 ${today()}</span></div>`;
const img = (r: GpCatalogExportBaseRow) =>
  r.photo ? `<img src="${esc(r.photo)}" alt="" loading="eager">` : "";

const card = (
  r: GpCatalogExportBaseRow,
) => `<div class="card"><div class="ph">${img(r) || "<i>사진 없음</i>"}</div>
<div class="no">${esc(r.code ?? r.name)}</div><div class="sub">${esc([r.code ? r.name : null, r.supplierName, r.makerNo].filter(Boolean).join(" · "))}</div>
<div class="line"><span>${esc([r.purityCode, r.baseColor].filter(Boolean).join(" "))}</span><b>${r.weightGram == null ? "" : `${gram(r.weightGram)}g`}</b></div>
<div class="line"><span>공임 1등급</span><b>${won(r.laborG1)}</b></div>
<div class="memo">${esc(r.memo)}</div></div>`;

/**
 * 인쇄할 문서(HTML) — 카드 4열(한 쪽 16개) 또는 표(쪽마다 머리줄 반복). 견본(12-02)과 같은 모양.
 * @param mode 카드 / 표
 * @param rows 기본정보 줄
 * @param cond 머리에 적는 조건 글(「분류 반지 · 총 120건」)
 * @returns HTML 글
 */
export function gpCatalogPrintHtml(
  mode: "card" | "table",
  rows: GpCatalogExportBaseRow[],
  cond: string,
): string {
  let body: string;
  if (mode === "card") {
    const pages: string[] = [];
    const n = Math.max(1, Math.ceil(rows.length / CARDS_PER_PAGE));
    for (let i = 0; i < rows.length; i += CARDS_PER_PAGE)
      pages.push(
        `<div class="page">${head("상품 카다로그", `${cond} · ${i / CARDS_PER_PAGE + 1}/${n}쪽`)}<div class="grid">${rows
          .slice(i, i + CARDS_PER_PAGE)
          .map(card)
          .join("")}</div></div>`,
      );
    body = pages.join("");
  } else {
    body = `${head("상품 카다로그(목록)", cond)}<table><thead><tr><th>사진</th><th>모델번호</th><th>매입처</th><th>제조번호</th><th>분류</th><th>재질</th><th>중량(g)</th><th>색상</th><th>원가</th><th>1등급</th><th>2등급</th><th>3등급</th><th>4등급</th></tr></thead><tbody>${rows
      .map(
        (r) =>
          `<tr><td class="p">${img(r)}</td><td class="m">${esc(r.code ?? r.name)}</td><td>${esc(r.supplierName)}</td><td>${esc(r.makerNo)}</td><td>${esc(GP_CATEGORY_LABEL[r.category] ?? r.category)}</td><td class="c">${esc(r.purityCode)}</td><td class="n">${gram(r.weightGram)}</td><td class="c">${esc(r.baseColor)}</td><td class="n">${won(r.laborBuy)}</td><td class="n">${won(r.laborG1)}</td><td class="n">${won(r.laborG2)}</td><td class="n">${won(r.laborG3)}</td><td class="n">${won(r.laborG4)}</td></tr>`,
      )
      .join("")}</tbody></table>`;
  }
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>상품 카다로그 ${today()}</title><style>${CSS}</style></head><body>${body}</body></html>`;
}

/**
 * 인쇄 창을 먼저 연다 — 단추를 누른 그 자리에서 열어야 브라우저가 막지 않는다. 줄을 받는 동안 안내를 보인다.
 * @returns 창. 브라우저가 막았으면 null
 */
export function openPrintWindow(): Window | null {
  const w = window.open("", "_blank");
  if (!w) return null;
  w.document.write(
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>상품 카다로그</title><style>${CSS}</style></head><body><p class="wait">인쇄할 내용을 불러오는 중입니다…</p></body></html>`,
  );
  w.document.close();
  return w;
}

/**
 * 연 창에 문서를 그리고, 사진이 다 뜬 뒤(못 뜨거나 15초를 넘긴 사진은 빼고) 인쇄 창을 띄운다.
 * @param w openPrintWindow 가 연 창
 * @param html gpCatalogPrintHtml 결과
 */
export async function printInWindow(w: Window, html: string): Promise<void> {
  w.document.open();
  w.document.write(html);
  w.document.close();
  await Promise.all(
    Array.from(w.document.images).map((im) =>
      im.complete
        ? Promise.resolve()
        : new Promise<void>((done) => {
            // 응답 없이 붙들린 사진 때문에 인쇄가 멈추지 않게
            setTimeout(done, 15000);
            im.addEventListener("load", () => done(), { once: true });
            im.addEventListener("error", () => done(), { once: true });
          }),
    ),
  );
  w.focus();
  w.print();
}
