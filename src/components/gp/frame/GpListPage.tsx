"use client";

/*
 * 출처: margin/src/app/(sn)/gp/GpListPage.tsx(11-17, 본사 골드펜 목록 틀)를 복사해 biz-web 디자인 토큰으로 고침(11-20, 계획 D16).
 * 구조(제목 띠·거르개 줄·검색 줄·총 N 건·xls·두 줄 머리 격자·합계 줄·체크 일괄 줄)는 골드펜과 같게, 색과 모양은 biz-web DESIGN.md.
 */
import { Fragment, isValidElement, type ReactNode } from "react";
import { Pager } from "./Pager";

/** 목록 칸 하나. group 이 같은 이웃 칸은 머리 두 줄로 묶인다(총중량 > 금·스톤). */
export interface GpColumn<T> {
  key: string;
  head: ReactNode;
  group?: string;
  align?: "l" | "r" | "c";
  cell: (row: T, index: number) => ReactNode;
  /** 합계 줄에 낼 값 — 없으면 빈 칸. */
  sum?: (rows: T[]) => ReactNode;
  /** 엑셀 저장 글자 — 없으면 칸이 그린 글자. */
  text?: (row: T) => string | number | null | undefined;
}

/** 체크한 줄 일괄 단추. */
export interface GpBulkAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}

interface Props<T> {
  title: ReactNode;
  /** 첫 줄 거르개들(구분·재질·거래처…). */
  filters?: ReactNode;
  /** 둘째 줄 기간·정렬·검색·단추들. */
  search?: ReactNode;
  /** 총 건수 — 서버가 준 전체 건수(쪽 나눔이면 이 쪽 줄 수와 다르다). */
  total?: number | null;
  columns: Array<GpColumn<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  rowClass?: (row: T, index: number) => string;
  /** 줄 누름·두 번 누름(상세 열기 등). 줄에는 data-row-index 가 붙어 키보드 선택 스크롤에 쓴다. */
  onRowClick?: (row: T, index: number) => void;
  onRowDoubleClick?: (row: T, index: number) => void;
  loading?: boolean;
  error?: ReactNode;
  empty?: ReactNode;
  /** 체크 칸 — 고른 열쇠 모음과 바꾸는 함수. */
  checked?: Set<string>;
  onChecked?: (next: Set<string>) => void;
  sumLabel?: ReactNode;
  /** 합계 줄 아래 덧붙는 줄(입고-출고 등). */
  extraSumRows?: ReactNode;
  bulk?: GpBulkAction[];
  /** 표 아래 요약 표 자리. */
  below?: ReactNode;
  /** xls 단추 — 주면 보이는 줄을 엑셀(CSV, BOM)로 내려받는다. 이름에 날짜가 붙는다. */
  xlsName?: string;
  flash?: ReactNode;
  /** 쪽 나눔 — 0부터. 주면 표 아래 페이지 번호. */
  page?: number;
  pages?: number;
  onPage?: (n: number) => void;
  /** 줄 번호 시작(쪽 나눔이면 앞 쪽 줄 수 + 1). */
  startNo?: number;
}

/** 칸 하나를 엑셀 글자로 — 따옴표·쉼표·줄바꿈이면 감싼다. 수식으로 읽히는 첫 글자(=+-@)는 앞에 작은따옴표. */
const csvCell = (v: unknown): string => {
  if (v == null) return "";
  let t = String(v);
  if (/^[=+\-@]/.test(t) && !/^-?\d/.test(t)) t = `'${t}`;
  return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

/** 그린 칸에서 글자만 꺼낸다 — 단추·입력은 빈 칸. */
const nodeText = (v: ReactNode): string => {
  if (v == null || typeof v === "boolean") return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v)) return v.map(nodeText).join("");
  if (isValidElement(v)) {
    if (typeof v.type === "string" && ["button", "input", "select", "textarea"].includes(v.type)) return "";
    return nodeText((v.props as { children?: ReactNode }).children);
  }
  return "";
};

/**
 * 보이는 줄을 CSV 글자로. 칸의 text 가 있으면 그 값, 없으면 그린 칸의 글자.
 * @param columns 칸
 * @param rows 줄
 * @returns BOM 없는 CSV 본문(머리 줄 포함)
 */
export function rowsToCsv<T>(columns: Array<GpColumn<T>>, rows: T[]): string {
  const name = (c: GpColumn<T>) => (typeof c.head === "string" ? c.head : c.key);
  const head = columns.map((c) => csvCell(c.group ? `${c.group} ${name(c)}` : name(c)));
  const body = rows.map((r, i) => columns.map((c) => csvCell(c.text ? c.text(r) : nodeText(c.cell(r, i)))).join(","));
  return [head.join(","), ...body].join("\r\n");
}

/**
 * 값이 빈 칸은 「—」 로 그린다(목록마다 공백과 「—」 가 섞이지 않게). 머리글 없는 단추 칸은 그대로 둔다.
 * @param node 칸 내용
 * @param head 칸 머리글
 * @returns 그릴 내용
 */
const shownCell = (node: ReactNode, head: ReactNode): ReactNode => {
  if (!head) return node;
  return node === "" || node === null || node === undefined ? <span className="text-caption">—</span> : node;
};

const alignClass = (a?: "l" | "r" | "c") => (a === "r" ? "text-right tabular-nums" : a === "c" ? "text-center" : "text-left");
const th = "px-2 py-1.5 font-semibold text-[12px] text-caption bg-surface border border-line whitespace-nowrap";
const td = "px-2 py-1.5 border border-line whitespace-nowrap";

/**
 * 골드펜 목록 화면 틀 — 제목 띠, 거르개 줄, 검색 줄, 총 N 건과 xls, 머리 두 줄 격자, 합계 줄, 체크 일괄 줄, 페이지 번호.
 * 매장 새 화면은 전부 이 틀로 그린다(계획 D16).
 * @param props 제목·거르개·칸·줄·체크·일괄 단추·쪽 나눔
 * @returns 골드펜 모양 목록 한 덩어리
 */
export function GpListPage<T>(props: Props<T>) {
  const { columns, rows, rowKey, checked, onChecked } = props;
  const checkable = !!checked && !!onChecked;
  const grouped = columns.some((c) => c.group);
  const top: Array<{ label: string | null; span: number; col: GpColumn<T> }> = [];
  for (const c of columns) {
    const last = top[top.length - 1];
    if (c.group && last && last.label === c.group) last.span += 1;
    else top.push({ label: c.group ?? null, span: 1, col: c });
  }
  const allOn = checkable && rows.length > 0 && rows.every((r) => checked?.has(rowKey(r)) === true);
  const toggleAll = () => onChecked?.(allOn ? new Set() : new Set(rows.map(rowKey)));
  const toggle = (k: string) => {
    if (!checked || !onChecked) return;
    const next = new Set(checked);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    onChecked(next);
  };
  const hasSum = columns.some((c) => c.sum);
  const lead = 1 + (checkable ? 1 : 0);
  const firstSum = Math.max(columns.findIndex((c) => c.sum), 0);
  const startNo = props.startNo ?? 1;

  const downloadXls = () => {
    const blob = new Blob(["﻿", rowsToCsv(columns, rows)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${props.xlsName}_${new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      <div className="px-4 pt-3 pb-2 border-b border-line flex flex-col gap-1.5">
        <h1 className="m-0 text-xl font-bold tracking-tight">{props.title}</h1>
        {props.filters ? <div className="flex flex-wrap items-center gap-1.5">{props.filters}</div> : null}
        {props.search ? <div className="flex flex-wrap items-center gap-1.5">{props.search}</div> : null}
        {props.total != null || props.xlsName ? (
          <div className="flex items-center justify-center gap-2 text-[12px] text-caption tabular-nums">
            {props.total != null ? <span>총 {props.total.toLocaleString("ko-KR")} 건</span> : null}
            {props.xlsName ? (
              <button
                type="button"
                disabled={rows.length === 0}
                onClick={downloadXls}
                className="h-7 px-2 rounded-md border border-ok/40 text-ok font-semibold hover:bg-ok/5 disabled:opacity-40"
              >
                xls
              </button>
            ) : null}
          </div>
        ) : null}
        {props.flash ? (
          <p role="status" className="m-0 text-center text-[12px] text-ok font-semibold">
            {props.flash}
          </p>
        ) : null}
      </div>
      <div className="flex-1 overflow-auto p-3">
        {props.error ? (
          <div role="alert" className="p-6 text-center text-danger">
            {props.error}
          </div>
        ) : (
          <table className="w-full border-collapse text-[13px]">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className={th} rowSpan={grouped ? 2 : 1}>
                  No
                </th>
                {checkable ? (
                  <th className={th} rowSpan={grouped ? 2 : 1}>
                    <input type="checkbox" checked={allOn} onChange={toggleAll} aria-label="모두 고르기" className="accent-primary" />
                  </th>
                ) : null}
                {top.map((t) =>
                  t.label ? (
                    <th key={`g-${t.col.key}`} className={th} colSpan={t.span}>
                      {t.label}
                    </th>
                  ) : (
                    <th key={t.col.key} className={th} rowSpan={grouped ? 2 : 1}>
                      {t.col.head}
                    </th>
                  ),
                )}
              </tr>
              {grouped ? (
                <tr>
                  {columns
                    .filter((c) => c.group)
                    .map((c) => (
                      <th key={c.key} className={th}>
                        {c.head}
                      </th>
                    ))}
                </tr>
              ) : null}
            </thead>
            <tbody>
              {props.loading ? (
                <tr>
                  <td colSpan={columns.length + lead} className={`${td} text-center text-caption py-6`}>
                    불러오는 중…
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + lead} className={`${td} text-center text-caption py-6`}>
                    {props.empty ?? "자료가 없습니다."}
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => {
                  const k = rowKey(r);
                  return (
                    <tr
                      key={k}
                      data-row-index={i}
                      onClick={props.onRowClick ? () => props.onRowClick?.(r, i) : undefined}
                      onDoubleClick={props.onRowDoubleClick ? () => props.onRowDoubleClick?.(r, i) : undefined}
                      className={`hover:bg-primary/5 ${props.rowClass?.(r, i) ?? ""}`}
                    >
                      <td className={`${td} text-center text-caption tabular-nums`}>{startNo + i}</td>
                      {checkable ? (
                        <td className={`${td} text-center`}>
                          <input
                            type="checkbox"
                            checked={checked?.has(k) === true}
                            onChange={() => toggle(k)}
                            aria-label={`${startNo + i}번 고르기`}
                            className="accent-primary"
                          />
                        </td>
                      ) : null}
                      {columns.map((c) => (
                        <td key={c.key} className={`${td} ${alignClass(c.align)}`}>
                          {shownCell(c.cell(r, i), c.head)}
                        </td>
                      ))}
                    </tr>
                  );
                })
              )}
              {hasSum && !props.loading && rows.length > 0 ? (
                <tr className="bg-warn/10 font-semibold">
                  <td colSpan={lead + firstSum} className={`${td} text-right`}>
                    {props.sumLabel ?? "합계"}
                  </td>
                  {columns.slice(firstSum).map((c) => (
                    <td key={c.key} className={`${td} ${alignClass(c.align)}`}>
                      {c.sum ? c.sum(rows) : null}
                    </td>
                  ))}
                </tr>
              ) : null}
              {props.extraSumRows ? <Fragment>{props.extraSumRows}</Fragment> : null}
            </tbody>
          </table>
        )}
        {props.bulk?.length ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
            <b>체크된 것</b>
            {props.bulk.map((b) => (
              <button
                key={b.label}
                type="button"
                onClick={b.onClick}
                disabled={b.disabled || !checked?.size}
                className="h-7 px-2 rounded-md border border-line text-primary font-semibold hover:bg-primary/5 disabled:opacity-40"
              >
                {b.label}
              </button>
            ))}
          </div>
        ) : null}
        {props.below}
        {props.onPage && props.pages ? <Pager page={props.page ?? 0} pages={props.pages} onGo={props.onPage} /> : null}
      </div>
    </div>
  );
}
