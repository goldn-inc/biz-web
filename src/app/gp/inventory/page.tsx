"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiDownload, bizApiFetch, BizApiError } from "@/lib/api";
import { DirectRegisterModal } from "@/components/gp/DirectRegisterModal";
import { GpListPage, type GpColumn } from "@/components/gp/frame/GpListPage";
import {
  GP_ACQUIRE_LABEL,
  GP_CATEGORY_LABEL,
  GP_EVENT_LABEL,
  GP_METAL_LABEL,
  GP_PURITY_CODES,
  GP_SOURCE_LABEL,
  GP_STATUS_LABEL,
  gram,
  krw,
  kstDate,
  kstDateTime,
  type GpCategory,
  type GpItem,
  type GpItemDetail,
  type GpItemListResponse,
  type GpAcquireType,
  type GpItemStatus,
  type GpMetalType,
  type GpProductLite,
  type GpSupplier,
} from "@/lib/gp";

const STATUS_OPTIONS: (GpItemStatus | "ALL")[] = [
  "IN_STOCK",
  "RENTED",
  "SOLD",
  "ADJUSTED_OUT",
  "VOID",
  "ALL",
];

/** 드롭다운 공통 스타일 — 조회줄(흰 헤더, 세로선 없음)의 부품. */
const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";

/** 한 번에 받는 개체 수 — 서버 기본값과 같게 둔다(백엔드 DEFAULT_ITEM_PAGE_SIZE). */
const PAGE_SIZE = 200;

/**
 * GP 재고 목록(§5.1 — 확정 시안 그대로).
 * 조회줄 드롭다운 5 + 검색 + 모델 묶어보기 토글, 격자는 가로선만,
 * 하단 고정 합계줄. 키보드: / 검색 · ↑↓ 행 · Enter 상세 · Esc 닫기 · N 직접등록 · M 묶기.
 */
export default function GpInventoryPage() {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { token } = useBizSession();

  const [status, setStatus] = useState<GpItemStatus | "ALL">("IN_STOCK");
  const [metal, setMetal] = useState<GpMetalType | "">("");
  const [purity, setPurity] = useState("");
  const [category, setCategory] = useState<GpCategory | "">("");
  const [acquireType, setAcquireType] = useState<GpAcquireType | "">("");
  const [supplierId, setSupplierId] = useState("");
  const [shelf, setShelf] = useState("");
  /** 매대 코드표(SHELF, 사용 중) — 거르개와 일괄 변경에 쓴다. */
  const [shelves, setShelves] = useState<string[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [bulkShelf, setBulkShelf] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMsg, setBulkMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [groupByModel, setGroupByModel] = useState(false);
  const [reloadCount, setReloadCount] = useState(0);
  /**
   * 개체는 판매돼도 SOLD 로 남아 계속 쌓인다 — 「전체」 조회는 재고 수백 개인 매장에서도
   * 몇 년이면 만 단위가 된다. 서버 기본 200행을 받고 「더 보기」로 **뒤를 이어 붙인다.**
   * (예전에는 limit 을 200씩 키워 전체를 다시 받았는데, 세 번째 클릭이 서버 상한 500 을
   * 넘겨 400 으로 떨어지면서 이미 그려진 행까지 사라졌다.)
   */
  const [result, setResult] = useState<{
    key: string;
    data?: GpItemListResponse;
    error?: string;
  } | null>(null);
  /** 「더 보기」 실패 — 이미 그려진 행은 그대로 두고 이 문구만 띄운다. */
  const [moreErrorState, setMoreErrorState] = useState<{ key: string; message: string } | null>(
    null,
  );
  const [loadingMore, setLoadingMore] = useState(false);

  // null = 조회 실패. 빈 배열(=진짜 0건)과 섞으면 모델이 있는 매장에 「기존 모델」을 잠근다.
  const [suppliers, setSuppliers] = useState<GpSupplier[] | null>([]);
  const [products, setProducts] = useState<GpProductLite[] | null>([]);
  const [registerOpen, setRegisterOpen] = useState(false);
  /** 카다로그 「이 모델로 직접등록」(§8.4) — ?register=<gpProductId> 로 진입하면 프리셀렉트 오픈. */
  const [urlRegisterProductId, setUrlRegisterProductId] = useState<string | null>(null);
  const pendingRegisterRef = useRef<string | null>(
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("register"),
  );
  const [detail, setDetail] = useState<{ serial: string; data?: GpItemDetail; error?: string } | null>(
    null,
  );
  /** 선택 행 — 요청 키가 바뀌면(필터 변경 등) 자동으로 0 으로 돌아가는 파생 상태. */
  const [selection, setSelection] = useState<{ key: string; index: number }>({ key: "", index: 0 });
  const [highlightSerial, setHighlightSerial] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);

  /** 필터 축만 모은 키 — 필터가 바뀌면 「더 보기」로 이어 붙인 것을 버리고 처음부터 받는다. */
  const filterKey = [status, metal, purity, category, acquireType, supplierId, shelf, q, groupByModel].join(
    "|",
  );

  /**
   * 요청 키에 페이지를 넣지 않는다 — 「더 보기」는 뒤를 이어 붙일 뿐 다른 요청이 아니다.
   * 넣으면 더 볼 때마다 선택 행이 첫 줄로 튄다.
   */
  const requestKey = [filterKey, reloadCount].join("|");

  /**
   * 필터를 쿼리스트링으로. 묶어보기는 행이 개체 수가 아니라 **모델 수**라 SOLD 가 쌓여도
   * 늘지 않는다 — 그래서 묶어보기에만 페이지가 없다(여기만 limit 을 안 붙이는 이유).
   */
  const buildParams = useCallback(
    (offset: number) => {
      const params = new URLSearchParams();
      params.set("status", status);
      if (metal) params.set("metal", metal);
      if (purity) params.set("purity", purity);
      if (category) params.set("category", category);
      if (acquireType) params.set("acquireType", acquireType);
      if (supplierId) params.set("supplierId", supplierId);
      if (shelf) params.set("shelf", shelf);
      if (q) params.set("q", q);
      if (groupByModel) {
        params.set("groupByModel", "true");
      } else {
        params.set("limit", String(PAGE_SIZE));
        if (offset > 0) params.set("offset", String(offset));
      }
      return params;
    },
    [status, metal, purity, category, acquireType, supplierId, shelf, q, groupByModel],
  );
  const loading = result?.key !== requestKey;
  const data = !loading ? result?.data : undefined;
  const loadError = !loading ? (result?.error ?? null) : null;
  const moreError = moreErrorState?.key === requestKey ? moreErrorState.message : null;
  const rows: GpItem[] = useMemo(() => data?.items ?? [], [data]);
  const groups = useMemo(() => data?.groups ?? [], [data]);
  const summary = data?.summary;
  const rowCount = groupByModel ? groups.length : rows.length;

  /** 「더 보기」 — 전체를 다시 받지 않고 offset 뒤만 이어 붙인다. 실패해도 기존 행은 남긴다. */
  const showMore = useCallback(() => {
    if (!data?.hasMore || loadingMore) return;
    const key = requestKey;
    const offset = rows.length;
    setLoadingMore(true);
    setMoreErrorState(null);
    void (async () => {
      try {
        const res = await bizApiFetch<GpItemListResponse>(
          `/biz/gp/items?${buildParams(offset).toString()}`,
          { token },
        );
        // 이어 붙이는 동안 필터가 바뀌었으면 버린다 — 다른 필터의 개체가 섞이면 안 된다.
        setResult((cur) =>
          cur?.key === key && cur.data
            ? { key, data: { ...res, items: [...cur.data.items, ...res.items] } }
            : cur,
        );
      } catch (error) {
        setMoreErrorState({
          key,
          message: error instanceof BizApiError ? error.message : "더 불러오지 못했습니다.",
        });
      } finally {
        setLoadingMore(false);
      }
    })();
  }, [data, loadingMore, requestKey, rows.length, buildParams, token]);

  const selectedIndex = selection.key === requestKey ? selection.index : 0;
  const setSelectedIndex = useCallback(
    (next: number | ((i: number) => number)) => {
      setSelection((cur) => {
        const curIndex = cur.key === requestKey ? cur.index : 0;
        return { key: requestKey, index: typeof next === "function" ? next(curIndex) : next };
      });
    },
    [requestKey],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await bizApiFetch<GpItemListResponse>(
          `/biz/gp/items?${buildParams(0).toString()}`,
          { token },
        );
        if (!cancelled) setResult({ key: requestKey, data: res });
      } catch (error) {
        if (!cancelled) {
          setResult({
            key: requestKey,
            error: error instanceof BizApiError ? error.message : "재고를 불러오지 못했습니다.",
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [buildParams, requestKey, token]);

  /** 폼 드롭다운 데이터 — 화면 진입·등록 후에만 갱신하면 충분하다. */
  const loadFormData = useCallback(() => {
    void bizApiFetch<{ kinds: Array<{ kind: string; rows: Array<{ code: string; isActive: boolean }> }> }>("/biz/gp/codes", { token })
      .then((r) => setShelves((r.kinds.find((k) => k.kind === "SHELF")?.rows ?? []).filter((x) => x.isActive).map((x) => x.code)))
      .catch(() => setShelves([]));
    void bizApiFetch<{ suppliers: GpSupplier[] }>("/biz/gp/suppliers", { token })
      .then((r) => setSuppliers(r.suppliers))
      .catch(() => setSuppliers(null));
    void bizApiFetch<{ products: GpProductLite[] }>("/biz/gp/products", { token })
      .then((r) => {
        setProducts(r.products);
        // URL 프리셀렉트는 모델 목록이 온 뒤에 열어야 프리필이 성립한다(§8.4)
        if (pendingRegisterRef.current) {
          setUrlRegisterProductId(pendingRegisterRef.current);
          pendingRegisterRef.current = null;
          setRegisterOpen(true);
        }
      })
      .catch(() => setProducts(null));
  }, [token]);
  useEffect(loadFormData, [loadFormData]);

  const refresh = useCallback(() => setReloadCount((n) => n + 1), []);

  const openDetail = useCallback(
    (serial: string) => {
      setDetail({ serial });
      void bizApiFetch<GpItemDetail>(`/biz/gp/items/${encodeURIComponent(serial)}`, { token })
        .then((d) => setDetail((cur) => (cur?.serial === serial ? { serial, data: d } : cur)))
        .catch((error) =>
          setDetail((cur) =>
            cur?.serial === serial
              ? {
                  serial,
                  error:
                    error instanceof BizApiError ? error.message : "상세를 불러오지 못했습니다.",
                }
              : cur,
          ),
        );
    },
    [token],
  );

  /** 키보드 동선(§5 공통) — 입력 중에는 목록 단축키를 먹지 않는다. */
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (e.key === "Escape") {
        if (registerOpen) setRegisterOpen(false);
        else if (detail) setDetail(null);
        else if (typing) target.blur();
        return;
      }
      if (typing || registerOpen) return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(i + 1, Math.max(rowCount - 1, 0)));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter") {
        if (!groupByModel && rows[selectedIndex]) openDetail(rows[selectedIndex].serial);
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        setRegisterOpen(true);
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        setGroupByModel((v) => !v);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [rows, rowCount, selectedIndex, setSelectedIndex, groupByModel, registerOpen, detail, openDetail]);

  /** 선택 행이 화면 밖이면 따라 스크롤. */
  useEffect(() => {
    tableRef.current
      ?.querySelector(`[data-row-index="${selectedIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  /**
   * 묶어보기 CSV — groups 는 이미 필터 전체를 GROUP BY 로 집계한 값이라(§listGroups)
   * 페이지 상한과 무관하게 완전하다. 그대로 클라이언트에서 만든다.
   * 개체별 CSV는 화면에 로드된 rows(최대 500)만으로는 불완전해서, 서버가 필터 전체를
   * 상한 없이 뽑는 GET /biz/gp/export 를 호출한다.
   */
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const exportCsv = useCallback(() => {
    if (groupByModel) {
      const esc = (v: string | number | null) => {
        const s = v === null ? "" : String(v);
        return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
      };
      const lines = [
        ["품명", "분류", "재질", "순도", "수량", "중량합(g)", "순중량합(g)"].join(","),
        ...groups.map((g) =>
          [
            esc(g.productName),
            GP_CATEGORY_LABEL[g.category],
            GP_METAL_LABEL[g.metalType],
            g.purityCode,
            g.count,
            g.weightSum,
            g.pureGramSum,
          ].join(","),
        ),
      ];
      const kst = new Date(Date.now() + 9 * 3600 * 1000);
      const stamp = kst.toISOString().slice(0, 10).replaceAll("-", "");
      const blob = new Blob([`﻿${lines.join("\n")}`], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `gp-재고-모델별-${stamp}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const params = new URLSearchParams();
    params.set("status", status);
    if (metal) params.set("metal", metal);
    if (purity) params.set("purity", purity);
    if (category) params.set("category", category);
    if (acquireType) params.set("acquireType", acquireType);
    if (supplierId) params.set("supplierId", supplierId);
    if (shelf) params.set("shelf", shelf);
    if (q) params.set("q", q);
    const kst = new Date(Date.now() + 9 * 3600 * 1000);
    const stamp = kst.toISOString().slice(0, 10).replaceAll("-", "");
    setExporting(true);
    setExportError(null);
    void bizApiDownload(`/biz/gp/export?${params.toString()}`, `gp-재고-${stamp}.csv`, token)
      .catch((error) =>
        setExportError(error instanceof BizApiError ? error.message : "CSV를 내려받지 못했습니다."),
      )
      .finally(() => setExporting(false));
  }, [groupByModel, groups, status, metal, purity, category, acquireType, supplierId, shelf, q, token]);

  const statusChip = useMemo(
    () => ({
      IN_STOCK: "bg-emerald-50 text-emerald-700",
      RENTED: "bg-amber-50 text-amber-700",
      SOLD: "bg-slate-100 text-slate-500",
      ADJUSTED_OUT: "bg-red-50 text-red-600",
      VOID: "bg-slate-100 text-slate-400 line-through",
    }),
    [],
  );

  const gramSum = <R,>(rs: R[], f: (r: R) => number | null) => gram(rs.reduce((a, r) => a + (f(r) ?? 0), 0));
  const itemColumns: Array<GpColumn<GpItem>> = [
    { key: "serial", head: "시리얼", cell: (r) => <span className="font-mono text-[12px]">{r.serial}</span>, text: (r) => r.serial },
    { key: "name", head: "품명", cell: (r) => <span className="font-semibold">{r.productName}</span>, text: (r) => r.productName },
    { key: "cat", head: "분류", cell: (r) => GP_CATEGORY_LABEL[r.category] },
    { key: "metal", head: "재질", cell: (r) => GP_METAL_LABEL[r.metalType] },
    { key: "purity", head: "순도", cell: (r) => (r.purityCode === "UNKNOWN" ? "미상" : r.purityCode) },
    { key: "shelf", head: "매대", align: "c", cell: (r) => r.shelfCode ?? "" },
    { key: "stone", head: "메인/보조", group: "스톤", cell: (r) => [r.mainStoneName, r.subStoneName].filter(Boolean).join(" / ") || "—" },
    { key: "w", head: "실중량", group: "중량(g)", align: "r", cell: (r) => gram(r.weightG), text: (r) => r.weightG, sum: (rs) => gramSum(rs, (r) => r.weightG) },
    { key: "pure", head: "순중량", group: "중량(g)", align: "r", cell: (r) => gram(r.pureGram), text: (r) => r.pureGram, sum: (rs) => gramSum(rs, (r) => r.pureGram) },
    { key: "labor", head: "매입공임", group: "원가(원)", align: "r", cell: (r) => krw(r.acquiredLaborFee), text: (r) => r.acquiredLaborFee },
    { key: "cost", head: "공임 제외", group: "원가(원)", align: "r", cell: (r) => krw(r.acquiredUnitCost), text: (r) => r.acquiredUnitCost },
    {
      key: "tag",
      head: "소비자가(TAG)",
      align: "r",
      cell: (r) => (
        <span className="font-semibold text-ink">
          {r.tagPriceSource === "SPOT" ? krw(r.linkedTagPrice) : r.tagPriceSource === "FIXED" ? krw(r.tagPrice) : "—"}
          {r.tagPriceSource === "SPOT" ? <span className="ml-1 text-[10px] text-caption font-semibold">시세</span> : null}
        </span>
      ),
      text: (r) => (r.tagPriceSource === "SPOT" ? r.linkedTagPrice : r.tagPriceSource === "FIXED" ? r.tagPrice : ""),
    },
    { key: "acq", head: "매입구분", cell: (r) => (r.acquireType ? GP_ACQUIRE_LABEL[r.acquireType] : "—") },
    { key: "sup", head: "입고처", cell: (r) => r.supplierName ?? (r.source === "WHOLESALE" ? "본사(도매)" : "—") },
    { key: "on", head: "입고일", cell: (r) => kstDate(r.receivedAt) },
    {
      key: "status",
      head: "상태",
      align: "c",
      cell: (r) => <span className={`px-1.5 py-0.5 rounded text-[12px] font-semibold ${statusChip[r.status]}`}>{GP_STATUS_LABEL[r.status]}</span>,
      text: (r) => GP_STATUS_LABEL[r.status],
    },
  ];
  const groupColumns: Array<GpColumn<(typeof groups)[number]>> = [
    { key: "name", head: "품명", cell: (g) => <span className="font-semibold">{g.productName}</span>, text: (g) => g.productName },
    { key: "cat", head: "분류", cell: (g) => GP_CATEGORY_LABEL[g.category] },
    { key: "metal", head: "재질", cell: (g) => GP_METAL_LABEL[g.metalType] },
    { key: "purity", head: "순도", cell: (g) => g.purityCode },
    { key: "count", head: "수량", align: "r", cell: (g) => <b>{g.count}</b>, text: (g) => g.count, sum: (gs) => gs.reduce((a, g) => a + g.count, 0) },
    { key: "w", head: "중량합", group: "중량(g)", align: "r", cell: (g) => gram(g.weightSum), text: (g) => g.weightSum, sum: (gs) => gramSum(gs, (g) => g.weightSum) },
    { key: "pure", head: "순중량합", group: "중량(g)", align: "r", cell: (g) => gram(g.pureGramSum), text: (g) => g.pureGramSum, sum: (gs) => gramSum(gs, (g) => g.pureGramSum) },
  ];

  const rowTone = (i: number, serial?: string) =>
    serial && serial === highlightSerial ? "bg-emerald-50" : i === selectedIndex ? "bg-primary/5" : "";

  const filtersNode = (
    <>
      {/* 휴대폰 폭에서는 거르개를 접어 첫 화면에 표가 보이게 한다. sm 이상은 늘 펼친다. */}
      <button
        type="button"
        onClick={() => setFiltersOpen((o) => !o)}
        aria-expanded={filtersOpen}
        className="sm:hidden h-8 px-3 rounded-md border border-line bg-white text-[13px]"
      >
        거르개 {filtersOpen ? "접기" : "펼치기"}
      </button>
      <div className={`${filtersOpen ? "flex" : "hidden"} sm:contents flex-wrap items-center gap-1.5 w-full`}>
        <select aria-label="상태" value={status} onChange={(e) => setStatus(e.target.value as GpItemStatus | "ALL")} className={dd}>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s === "ALL" ? "상태: 전체" : `상태: ${GP_STATUS_LABEL[s]}`}
            </option>
          ))}
        </select>
        <select aria-label="재질" value={metal} onChange={(e) => setMetal(e.target.value as GpMetalType | "")} className={dd}>
          <option value="">재질: 전체</option>
          <option value="GOLD">재질: 금</option>
          <option value="SILVER">재질: 은</option>
        </select>
        <select aria-label="순도" value={purity} onChange={(e) => setPurity(e.target.value)} className={dd}>
          <option value="">순도: 전체</option>
          {GP_PURITY_CODES.map((p) => (
            <option key={p} value={p}>
              순도: {p === "UNKNOWN" ? "미상" : p}
            </option>
          ))}
        </select>
        <select aria-label="분류" value={category} onChange={(e) => setCategory(e.target.value as GpCategory | "")} className={dd}>
          <option value="">분류: 전체</option>
          {(Object.keys(GP_CATEGORY_LABEL) as GpCategory[]).map((c) => (
            <option key={c} value={c}>
              분류: {GP_CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
        <select aria-label="매입구분" value={acquireType} onChange={(e) => setAcquireType(e.target.value as GpAcquireType | "")} className={dd}>
          <option value="">매입구분: 전체</option>
          <option value="NEW">매입구분: 사입</option>
          <option value="USED_BUY">매입구분: 고금매입</option>
        </select>
        <select aria-label="입고처" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className={dd}>
          <option value="">입고처: 전체</option>
          {(suppliers ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              입고처: {s.name}
            </option>
          ))}
        </select>
        <select aria-label="매대" value={shelf} onChange={(e) => setShelf(e.target.value)} className={dd}>
          <option value="">매대: 전체</option>
          <option value="-">매대: 미지정</option>
          {shelves.map((c) => (
            <option key={c} value={c}>
              매대: {c}
            </option>
          ))}
        </select>
      </div>
      <div className="ml-auto flex items-center gap-1.5">
        <button type="button" onClick={refresh} className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface">
          새로고침
        </button>
        <button
          type="button"
          onClick={() => setRegisterOpen(true)}
          className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold"
          title="단축키 N"
        >
          직접등록
        </button>
        <button
          type="button"
          onClick={exportCsv}
          disabled={exporting}
          title={groupByModel ? undefined : "현재 필터에 걸린 전체 재고를 내려받습니다"}
          className="h-8 px-3 rounded-md border border-ok/40 text-ok font-semibold hover:bg-ok/5 disabled:opacity-50"
        >
          {exporting ? "내려받는 중…" : "xls"}
        </button>
        {exportError ? <span className="text-[12px] text-red-600">{exportError}</span> : null}
      </div>
    </>
  );
  const searchNode = (
    <>
      <input
        ref={searchRef}
        value={qInput}
        onChange={(e) => setQInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") setQ(qInput.trim());
        }}
        placeholder="시리얼·품명 검색  ( / )"
        aria-label="재고 검색"
        className="h-8 w-44 sm:w-52 px-2 rounded-md border border-line bg-white"
      />
      <button type="button" onClick={() => setQ(qInput.trim())} className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold">
        검색
      </button>
      <label className="ml-auto flex items-center gap-1.5 cursor-pointer select-none" title="단축키 M">
        <input type="checkbox" checked={groupByModel} onChange={(e) => setGroupByModel(e.target.checked)} className="accent-primary" />
        <span className="font-semibold">모델 묶어보기</span>
      </label>
    </>
  );
  /* 매장 전체 합계 — 거르개와 무관. 표 아래 줄. */
  const storeSummary = (
    <div className="gp-sumbar mt-2 min-h-9 px-3 py-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-line bg-surface text-[12px]">
      {summary ? (
        <>
          <b className="text-caption">매장 전체</b>
          <span>
            재고 <b className="tabular-nums">{summary.inStockCount.toLocaleString()}</b>
          </span>
          <span>
            대여 <b className="tabular-nums">{summary.rentedCount.toLocaleString()}</b>
          </span>
          <span>
            이달 판매 <b className="tabular-nums">{summary.soldThisMonthCount.toLocaleString()}</b>
          </span>
          <span className="ml-auto">
            금 순중량 <b className="tabular-nums">{gram(summary.goldPureGramSum)}g</b>
          </span>
          <span>
            은 순중량 <b className="tabular-nums">{gram(summary.silverPureGramSum)}g</b>
          </span>
          {/* 보유 금속가치 — 순금 총량 × 시세. 파는 값이 아니라 갖고 있는 금속의 값이다. */}
          {summary.metalValueKrw !== null ? (
            <span
              title={
                `금 ${gram(summary.goldPureGramSum)}g × ${krw(summary.goldSpotKrwPerGram)}` +
                (summary.silverSpotKrwPerGram ? ` + 은 ${gram(summary.silverPureGramSum)}g × ${krw(summary.silverSpotKrwPerGram)}` : "") +
                (summary.spotAsOf ? ` · ${summary.spotAsOf} 시세` : "")
              }
              className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold"
            >
              금속가치 <b className="tabular-nums">{krw(summary.metalValueKrw)}</b>
            </span>
          ) : null}
          {summary.unconvertibleCount > 0 ? (
            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 font-semibold">환산 불가 {summary.unconvertibleCount}건</span>
          ) : null}
        </>
      ) : (
        <span className="text-caption">합계 계산 중…</span>
      )}
    </div>
  );
  const moreBar =
    !groupByModel && data && (data.hasMore || moreError) ? (
      <div className="mt-2 flex items-center justify-center gap-2 text-[12px]">
        <span className="text-caption tabular-nums">
          {rows.length.toLocaleString()} / {(data.total ?? 0).toLocaleString()} 표시
        </span>
        <button
          type="button"
          onClick={showMore}
          disabled={loadingMore}
          className="h-7 px-3 rounded-md border border-line bg-white font-semibold hover:bg-surface disabled:opacity-50"
        >
          {loadingMore ? "불러오는 중…" : "더 보기"}
        </button>
        {moreError ? <span className="text-red-600">{moreError}</span> : null}
      </div>
    ) : null;
  /** 체크한 개체 매대 한 번에 바꾸기 — 빈 값이면 매대 비움. */
  const applyShelf = () => {
    const serials = rows.filter((r) => checked.has(r.id)).map((r) => r.serial);
    if (!serials.length) return;
    setBulkBusy(true);
    setBulkMsg(null);
    void bizApiFetch<{ updated: number }>("/biz/gp/items/shelf", { method: "POST", token, body: { serials, shelfCode: bulkShelf || null } })
      .then((r) => {
        setBulkMsg({ ok: true, text: `${r.updated}개 매대를 ${bulkShelf || "미지정"}(으)로 바꿨습니다.` });
        setChecked(new Set());
        refresh();
      })
      .catch((e) => setBulkMsg({ ok: false, text: e instanceof BizApiError ? e.message : "매대를 바꾸지 못했습니다." }))
      .finally(() => setBulkBusy(false));
  };
  /* 거르개가 바뀌어 화면에서 사라진 줄은 세지 않는다 — 보이는 줄 가운데 체크한 것만 바꾼다. */
  const checkedVisible = rows.filter((r) => checked.has(r.id)).length;
  const bulkBar = (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
      <b>체크된 {checkedVisible}개</b>
      <select aria-label="바꿀 매대" value={bulkShelf} onChange={(e) => setBulkShelf(e.target.value)} className={dd}>
        <option value="">(매대 비움)</option>
        {shelves.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={bulkBusy || checkedVisible === 0}
        onClick={applyShelf}
        className="h-8 px-3 rounded-md border border-line text-primary font-semibold hover:bg-primary/5 disabled:opacity-40"
      >
        매대 변경
      </button>
      {bulkMsg ? <span className={bulkMsg.ok ? "text-emerald-700" : "text-red-600"}>{bulkMsg.text}</span> : null}
    </div>
  );
  const emptyText = "조건에 맞는 재고가 없습니다. 직접등록(N)으로 첫 개체를 올리거나 발주·입고에서 도매 물건을 스캔하세요.";
  /* 헤더 건수는 필터에 걸린 전체 수 기준 — 불러온 줄 수(200)가 아니다. */
  const totalCount = loading ? null : groupByModel ? groups.length : (data?.total ?? rows.length);

  return (
    <>
      <div ref={tableRef} className="flex-1 flex flex-col min-h-0">
        {groupByModel ? (
          <GpListPage
            title="재고 목록"
            filters={filtersNode}
            search={searchNode}
            total={totalCount}
            columns={groupColumns}
            rows={groups}
            rowKey={(g) => g.gpProductId}
            rowClass={(_, i) => rowTone(i)}
            onRowClick={(_, i) => setSelectedIndex(i)}
            loading={loading}
            error={loadError}
            empty={emptyText}
            sumLabel="모델 합계"
            below={storeSummary}
          />
        ) : (
          <GpListPage
            title="재고 목록"
            filters={filtersNode}
            search={searchNode}
            total={totalCount}
            columns={itemColumns}
            rows={rows}
            rowKey={(r) => r.id}
            rowClass={(r, i) => rowTone(i, r.serial)}
            onRowClick={(_, i) => setSelectedIndex(i)}
            onRowDoubleClick={(r) => openDetail(r.serial)}
            checked={checked}
            onChecked={setChecked}
            loading={loading}
            error={loadError}
            empty={emptyText}
            sumLabel={data?.hasMore ? "표시한 줄 합계" : "합계"}
            below={
              <>
                {bulkBar}
                {moreBar}
                {storeSummary}
              </>
            }
          />
        )}
      </div>

      {registerOpen ? (
        <DirectRegisterModal
          token={token}
          products={products}
          suppliers={suppliers}
          initialProductId={urlRegisterProductId ?? undefined}
          onClose={() => {
            setRegisterOpen(false);
            setUrlRegisterProductId(null);
          }}
          onRegistered={(item) => {
            setRegisterOpen(false);
            setUrlRegisterProductId(null);
            setHighlightSerial(item.serial);
            loadFormData();
            refresh();
          }}
        />
      ) : null}

      {detail ? (
        <div className="fixed inset-0 z-40" onMouseDown={() => setDetail(null)}>
          <aside role="dialog" aria-modal="true"
            className="absolute right-0 top-0 h-full w-[360px] bg-white border-l border-line shadow-xl p-4 overflow-y-auto"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-[14px] font-mono">{detail.serial}</h2>
              <div className="flex items-center gap-2">
                <a
                  href={`/gp/inventory/${encodeURIComponent(detail.serial)}`}
                  className="text-[12px] text-primary font-semibold hover:underline"
                  title="액션(라벨·대여·수정·VOID)과 전체 이력은 상세 페이지에서"
                >
                  전체 상세 →
                </a>
                <button type="button" onClick={() => setDetail(null)} className="text-caption hover:text-ink px-1">
                  ✕ <span className="text-[11px]">Esc</span>
                </button>
              </div>
            </div>
            {detail.error ? (
              <div className="text-red-600">{detail.error}</div>
            ) : !detail.data ? (
              <div className="text-caption">불러오는 중…</div>
            ) : (
              <div className="flex flex-col gap-3">
                <dl className="grid grid-cols-[88px_1fr] gap-y-1.5 text-[13px]">
                  {(
                    [
                      ["품명", detail.data.productName],
                      ["분류", GP_CATEGORY_LABEL[detail.data.category]],
                      ["재질", GP_METAL_LABEL[detail.data.metalType]],
                      ["순도", detail.data.purityCode === "UNKNOWN" ? "미상" : detail.data.purityCode],
                      ["실중량", `${gram(detail.data.weightG)}g`],
                      ["순중량", `${gram(detail.data.pureGram)}g`],
                      ["매입원가(공임 제외)", krw(detail.data.acquiredUnitCost)],
                      ["매입공임", krw(detail.data.acquiredLaborFee)],
                      [
                        "총 취득원가",
                        krw(
                          detail.data.acquiredUnitCost === null && detail.data.acquiredLaborFee === null
                            ? null
                            : (detail.data.acquiredUnitCost ?? 0) + (detail.data.acquiredLaborFee ?? 0),
                        ),
                      ],
                      ["적용 해리", detail.data.effectiveHallmark.toFixed(3)],
                      ["입고 경로", GP_SOURCE_LABEL[detail.data.source]],
                      ["입고처", detail.data.supplierName ?? (detail.data.source === "WHOLESALE" ? "본사(도매)" : "—")],
                      ["입고일", kstDateTime(detail.data.receivedAt)],
                      ["상태", GP_STATUS_LABEL[detail.data.status]],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="text-caption">{k}</dt>
                      <dd className="font-semibold">{v}</dd>
                    </div>
                  ))}
                </dl>
                <div>
                  <div className="text-[12px] font-bold text-caption mb-1">이력</div>
                  <ul className="flex flex-col gap-1">
                    {detail.data.events.map((ev, i) => (
                      <li key={i} className="flex items-center gap-2 border-b border-line/60 pb-1">
                        <span className="font-semibold">{GP_EVENT_LABEL[ev.eventType] ?? ev.eventType}</span>
                        <span className="ml-auto text-caption tabular-nums">{kstDateTime(ev.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </aside>
        </div>
      ) : null}
    </>
  );
}
