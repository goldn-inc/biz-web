import type { Workbook } from "exceljs";
import { bizApiFetch } from "@/lib/api";
import { GP_CATEGORY_LABEL, type GpCategory, type GpMetalType } from "@/lib/gp";

/** 서버에 한 번에 청하는 모델 수. */
const FETCH_SIZE = 1000;
/** 사진을 넣어 받을 수 있는 모델 수 — 사진마다 파일이 커져서 묶어 둔다. */
export const GP_CATALOG_PHOTO_LIMIT = 200;

export type GpCatalogExportPart = "all" | "base" | "labor" | "stone";

/** 화면에 걸린 거르개 — 목록 API 와 같은 이름. */
export interface GpCatalogExportFilter {
  category?: GpCategory | "";
  metal?: GpMetalType | "";
  includeInactive?: boolean;
  q?: string;
  stoneId?: string | null;
  supplierId?: string;
}

/** 기본정보 줄. laborBuy = 구매 공임(원가). */
export interface GpCatalogExportBaseRow {
  code: string | null;
  name: string;
  photo: string | null;
  registeredOn: string | null;
  supplierName: string | null;
  makerNo: string | null;
  setKind: string | null;
  category: GpCategory;
  metalType: GpMetalType;
  purityCode: string;
  weightGram: number | null;
  isPublic: boolean;
  discontinued: boolean;
  unitPriced: boolean;
  memo: string | null;
  baseColor: string | null;
  laborBuy: number | null;
  laborG1: number | null;
  laborG2: number | null;
  laborG3: number | null;
  laborG4: number | null;
}

/** 색상별 공임 줄. */
export interface GpCatalogExportLaborRow {
  code: string | null;
  name: string;
  seq: number;
  kind: string;
  color: string | null;
  buy: number | null;
  g1: number | null;
  g2: number | null;
  g3: number | null;
  g4: number | null;
  note: string | null;
}

/** 스톤 줄. buyUnitPrice = 원단가(원가). */
export interface GpCatalogExportStoneRow {
  code: string | null;
  name: string;
  seq: number;
  isMain: boolean;
  stoneName: string;
  countApplies: boolean;
  stoneCount: number;
  deduct: boolean;
  weightEachGram: number | null;
  buyUnitPrice: number | null;
  laborApplies: boolean;
  g1: number | null;
  g2: number | null;
  g3: number | null;
  g4: number | null;
  note: string | null;
}

interface ExportPage {
  total: number;
  page: number;
  size: number;
  base?: GpCatalogExportBaseRow[];
  labor?: GpCatalogExportLaborRow[];
  stone?: GpCatalogExportStoneRow[];
}

export interface GpCatalogRows {
  total: number;
  base: GpCatalogExportBaseRow[];
  labor: GpCatalogExportLaborRow[];
  stone: GpCatalogExportStoneRow[];
}

/**
 * 조건에 맞는 카다로그 줄을 쪽 단위로 끝까지 받는다. 매장 범위는 서버가 토큰으로 건다.
 * @param token 매장 토큰
 * @param part 받을 묶음
 * @param filter 화면에 걸린 거르개
 * @param onProgress 받은 모델 수·전체 모델 수
 * @returns 기본정보·공임·스톤 줄
 */
export async function fetchGpCatalogRows(
  token: string | null,
  part: GpCatalogExportPart,
  filter: GpCatalogExportFilter,
  onProgress?: (done: number, total: number) => void,
): Promise<GpCatalogRows> {
  const out: GpCatalogRows = { total: 0, base: [], labor: [], stone: [] };
  for (let page = 0; ; page++) {
    const params = new URLSearchParams({
      part,
      page: String(page),
      size: String(FETCH_SIZE),
    });
    if (filter.category) params.set("category", filter.category);
    if (filter.metal) params.set("metal", filter.metal);
    if (filter.includeInactive) params.set("includeInactive", "true");
    if (filter.q) params.set("q", filter.q);
    if (filter.stoneId) params.set("stoneId", filter.stoneId);
    if (filter.supplierId) params.set("supplierId", filter.supplierId);
    const r = await bizApiFetch<ExportPage>(
      `/biz/gp/products/export?${params.toString()}`,
      {
        token,
      },
    );
    out.total = r.total;
    out.base.push(...(r.base ?? []));
    out.labor.push(...(r.labor ?? []));
    out.stone.push(...(r.stone ?? []));
    const done = Math.min((page + 1) * FETCH_SIZE, r.total);
    onProgress?.(done, r.total);
    if (done >= r.total) return out;
  }
}

const KRW = '#,##0;[Red]-#,##0;""';
const G3 = '0.000;-0.000;""';
const yn = (v: boolean | null | undefined) =>
  v == null ? "" : v ? "예" : "아니오";
const date = (v: string | null) =>
  v && /^\d{4}-\d{2}-\d{2}/.test(v)
    ? new Date(`${v.slice(0, 10)}T00:00:00Z`)
    : null;
const setKind = (v: string | null) => (!v || v === "NONE" ? "" : v);

type Cell = string | number | Date | null;
/** 열 하나 — 머리, 너비, 값 꺼내기, 숫자 모양, 묶음 머리. */
interface Col<T> {
  head: string;
  width: number;
  get: (row: T, index: number) => Cell;
  fmt?: string;
  group?: string;
}

const CENTER =
  /^(No|순서|공개|단종|단가제|메인|색상|재질|구분|알 개수 적용|중량 차감|공임 적용|세트구분|등록일)$/;

const BASE_COLS: Col<GpCatalogExportBaseRow>[] = [
  { head: "No", width: 6, get: (_r, i) => i + 1 },
  {
    head: "등록일",
    width: 12,
    get: (r) => date(r.registeredOn),
    fmt: "yyyy-mm-dd",
  },
  { head: "모델번호", width: 26, get: (r) => r.code },
  { head: "품명", width: 26, get: (r) => r.name },
  { head: "매입처", width: 16, get: (r) => r.supplierName },
  { head: "제조번호", width: 20, get: (r) => r.makerNo },
  { head: "세트구분", width: 10, get: (r) => setKind(r.setKind) },
  {
    head: "모델분류",
    width: 12,
    get: (r) => GP_CATEGORY_LABEL[r.category] ?? r.category,
  },
  { head: "재질", width: 8, get: (r) => r.purityCode },
  { head: "중량(g)", width: 10, get: (r) => r.weightGram, fmt: G3 },
  { head: "공개", width: 7, get: (r) => yn(r.isPublic) },
  { head: "단종", width: 7, get: (r) => yn(r.discontinued) },
  { head: "단가제", width: 8, get: (r) => yn(r.unitPriced) },
  { head: "색상", width: 7, get: (r) => r.baseColor },
  {
    head: "원가",
    width: 11,
    get: (r) => r.laborBuy,
    fmt: KRW,
    group: "기본 공임(원)",
  },
  {
    head: "1등급",
    width: 11,
    get: (r) => r.laborG1,
    fmt: KRW,
    group: "기본 공임(원)",
  },
  {
    head: "2등급",
    width: 11,
    get: (r) => r.laborG2,
    fmt: KRW,
    group: "기본 공임(원)",
  },
  {
    head: "3등급",
    width: 11,
    get: (r) => r.laborG3,
    fmt: KRW,
    group: "기본 공임(원)",
  },
  {
    head: "4등급",
    width: 11,
    get: (r) => r.laborG4,
    fmt: KRW,
    group: "기본 공임(원)",
  },
  { head: "비고", width: 48, get: (r) => r.memo },
];

const LABOR_COLS: Col<GpCatalogExportLaborRow>[] = [
  { head: "순서", width: 6, get: (r) => r.seq },
  { head: "모델번호", width: 26, get: (r) => r.code },
  { head: "품명", width: 26, get: (r) => r.name },
  { head: "구분", width: 9, get: (r) => r.kind },
  { head: "색상", width: 8, get: (r) => r.color },
  { head: "원가", width: 11, get: (r) => r.buy, fmt: KRW, group: "공임(원)" },
  { head: "1등급", width: 11, get: (r) => r.g1, fmt: KRW, group: "공임(원)" },
  { head: "2등급", width: 11, get: (r) => r.g2, fmt: KRW, group: "공임(원)" },
  { head: "3등급", width: 11, get: (r) => r.g3, fmt: KRW, group: "공임(원)" },
  { head: "4등급", width: 11, get: (r) => r.g4, fmt: KRW, group: "공임(원)" },
  { head: "비고", width: 36, get: (r) => r.note },
];

const STONE_COLS: Col<GpCatalogExportStoneRow>[] = [
  { head: "순서", width: 6, get: (r) => r.seq },
  { head: "모델번호", width: 26, get: (r) => r.code },
  { head: "품명", width: 26, get: (r) => r.name },
  { head: "메인", width: 7, get: (r) => yn(r.isMain) },
  { head: "스톤 종류", width: 20, get: (r) => r.stoneName },
  { head: "알 개수 적용", width: 11, get: (r) => yn(r.countApplies) },
  { head: "알 개수", width: 8, get: (r) => r.stoneCount },
  { head: "중량 차감", width: 10, get: (r) => yn(r.deduct) },
  { head: "개당 중량(g)", width: 11, get: (r) => r.weightEachGram, fmt: G3 },
  { head: "원단가", width: 11, get: (r) => r.buyUnitPrice, fmt: KRW },
  { head: "공임 적용", width: 10, get: (r) => yn(r.laborApplies) },
  {
    head: "1등급",
    width: 11,
    get: (r) => r.g1,
    fmt: KRW,
    group: "스톤 공임(원)",
  },
  {
    head: "2등급",
    width: 11,
    get: (r) => r.g2,
    fmt: KRW,
    group: "스톤 공임(원)",
  },
  {
    head: "3등급",
    width: 11,
    get: (r) => r.g3,
    fmt: KRW,
    group: "스톤 공임(원)",
  },
  {
    head: "4등급",
    width: 11,
    get: (r) => r.g4,
    fmt: KRW,
    group: "스톤 공임(원)",
  },
  { head: "비고", width: 36, get: (r) => r.note },
];

const thin = { style: "thin" as const, color: { argb: "FFD9D9D9" } };
const border = { top: thin, left: thin, bottom: thin, right: thin };
const HEAD_FILL = "FFEDEBE6";
const today = () =>
  new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

/**
 * 시트 한 장 — 머리줄 고정·묶음 머리·자동 필터·줄무늬·인쇄 설정(견본 A, 마진 웹과 같은 서식).
 * @param wb 통합 문서
 * @param name 시트 이름
 * @param cols 열 정의
 * @param rows 줄
 * @param photoRows 사진을 놓을 만큼 줄을 높인다
 * @returns 데이터 첫 줄 번호
 */
function addSheet<T>(
  wb: Workbook,
  name: string,
  cols: Col<T>[],
  rows: T[],
  photoRows: boolean,
): number {
  const grouped = cols.some((c) => c.group);
  const headRows = grouped ? 2 : 1;
  const ws = wb.addWorksheet(name, {
    views: [
      {
        state: "frozen",
        xSplit: cols.findIndex((c) => c.head === "모델번호") + 1,
        ySplit: headRows,
      },
    ],
    pageSetup: {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 9,
    },
  });
  ws.pageSetup.printTitlesRow = `1:${headRows}`;
  ws.headerFooter.oddFooter = `&L${name}&C&P / &N&R뽑은 날 ${today()}`;
  cols.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.width;
  });
  if (grouped) {
    cols.forEach((c, i) => {
      ws.getCell(1, i + 1).value = c.group ?? c.head;
      ws.getCell(2, i + 1).value = c.head;
    });
    let i = 0;
    while (i < cols.length) {
      if (cols[i].group) {
        let j = i;
        while (j + 1 < cols.length && cols[j + 1].group === cols[i].group) j++;
        ws.mergeCells(1, i + 1, 1, j + 1);
        i = j + 1;
      } else {
        ws.mergeCells(1, i + 1, 2, i + 1);
        i++;
      }
    }
  } else
    cols.forEach((c, i) => {
      ws.getCell(1, i + 1).value = c.head;
    });
  for (let r = 1; r <= headRows; r++) {
    const row = ws.getRow(r);
    row.height = 20;
    for (let i = 1; i <= cols.length; i++) {
      const cell = row.getCell(i);
      cell.font = { bold: true, size: 10, color: { argb: "FF1F1F1F" } };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: HEAD_FILL },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: "center",
        wrapText: true,
      };
      cell.border = border;
    }
  }
  rows.forEach((src, idx) => {
    const row = ws.getRow(headRows + 1 + idx);
    cols.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      const v = c.get(src, idx);
      cell.value = v === "" ? null : v;
      if (c.fmt) cell.numFmt = c.fmt;
      cell.border = border;
      cell.font = { size: 10 };
      cell.alignment = {
        vertical: "middle",
        wrapText: /비고|설명/.test(c.head),
        horizontal:
          typeof v === "number"
            ? "right"
            : CENTER.test(c.head)
              ? "center"
              : "left",
      };
      if (idx % 2 === 1)
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF7F7F5" },
        };
      if (c.head === "모델번호") cell.font = { size: 10, bold: true };
      if (c.head === "단종" && v === "예")
        cell.font = { size: 10, color: { argb: "FFB42318" } };
    });
    if (photoRows) row.height = 72;
  });
  ws.autoFilter = {
    from: { row: headRows, column: 1 },
    to: { row: headRows + rows.length, column: cols.length },
  };
  return headRows + 1;
}

/**
 * 사진 하나를 작은 JPEG 로 바꾼다. 그림 태그로 읽어(CSP img-src) 캔버스에 그린다.
 * 사진 서버가 다른 사이트의 읽기를 허락하지 않으면(CORS 머리 없음) null.
 * @param src 사진 주소
 * @returns JPEG 바이트
 */
function photoBytes(src: string): Promise<ArrayBuffer | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => resolve(null);
    img.onload = () => {
      // 칸 크기(66×88)의 3배까지만 — 파일이 커지지 않게
      const k = Math.min(1, 198 / img.naturalWidth, 264 / img.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve(null);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      try {
        canvas.toBlob(
          (blob) =>
            blob ? void blob.arrayBuffer().then(resolve) : resolve(null),
          "image/jpeg",
          0.85,
        );
      } catch {
        resolve(null);
      }
    };
    img.src = src;
  });
}

/**
 * 사진을 기본정보 시트 첫 열에 놓는다. 못 읽은 사진은 빈칸으로 둔다.
 * @param wb 통합 문서
 * @param rows 기본정보 줄
 * @param firstRow 데이터 첫 줄 번호
 * @returns 넣은 사진 수
 */
async function addPhotos(
  wb: Workbook,
  rows: GpCatalogExportBaseRow[],
  firstRow: number,
): Promise<number> {
  const ws = wb.getWorksheet("기본정보");
  if (!ws) return 0;
  let placed = 0;
  for (const [idx, r] of rows.entries()) {
    if (!r.photo) continue;
    const buffer = await photoBytes(r.photo);
    if (!buffer) continue;
    const id = wb.addImage({ buffer, extension: "jpeg" });
    ws.addImage(id, {
      tl: { col: 0.12, row: firstRow - 1 + idx + 0.06 },
      ext: { width: 66, height: 88 },
      editAs: "oneCell",
    });
    placed++;
  }
  return placed;
}

/**
 * 카다로그 엑셀(.xlsx)을 만들어 내려받는다. exceljs 는 여기서만 불러온다(단추를 누를 때).
 * @param part 넣을 시트
 * @param rows 줄 데이터
 * @param photos 기본정보에 사진 열을 넣는다
 * @returns 파일 이름과 넣은 사진 수
 */
export async function downloadGpCatalogXlsx(
  part: GpCatalogExportPart,
  rows: GpCatalogRows,
  photos: boolean,
): Promise<{ file: string; photos: number }> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "GOLDN";
  wb.created = new Date();
  let placed = 0;
  if (part === "all" || part === "base") {
    const cols: Col<GpCatalogExportBaseRow>[] = photos
      ? [{ head: "사진", width: 13, get: () => null }, ...BASE_COLS]
      : BASE_COLS;
    const first = addSheet(wb, "기본정보", cols, rows.base, photos);
    if (photos) placed = await addPhotos(wb, rows.base, first);
  }
  if (part === "all" || part === "labor")
    addSheet(wb, "색상별 공임", LABOR_COLS, rows.labor, false);
  if (part === "all" || part === "stone")
    addSheet(wb, "스톤", STONE_COLS, rows.stone, false);
  const partName = {
    all: "전체",
    base: "기본정보",
    labor: "색상별공임",
    stone: "스톤",
  }[part];
  const file = `카다로그_${partName}${photos ? "_사진" : ""}_${today()}.xlsx`;
  const blob = new Blob([await wb.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { file, photos: placed };
}
