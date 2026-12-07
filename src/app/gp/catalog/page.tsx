"use client";

/* eslint-disable @next/next/no-img-element -- R2 public 이미지, next/image 최적화 불필요(격자 썸네일) */

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useBizSession } from "@/components/shell/BizSessionProvider";
import { bizApiFetch, bizApiUpload, BizApiError } from "@/lib/api";
import { Pager } from "@/components/gp/frame/Pager";
import { HqCatalogPanel } from "@/components/gp/catalog/HqCatalogPanel";
import { VariantTable } from "@/components/gp/catalog/VariantTable";
import { GpCatalogMultiRegister } from "@/components/gp/catalog/GpCatalogMultiRegister";
import { GpCatalogExportButtons } from "@/components/gp/catalog/GpCatalogExportButtons";
import {
  LaborRowsEditor,
  StoneRowsEditor,
  emptyLaborRows,
  emptyStoneRows,
  laborPayload,
  laborRowsOf,
  stoneRowsOf,
  stonesPayload,
  type LaborRowForm,
  type StoneRowForm,
} from "@/components/gp/catalog/GpCatalogRegisterParts";
import {
  GP_CATEGORY_LABEL,
  GP_METAL_LABEL,
  GP_PURITIES_BY_METAL,
  catalogPhotos,
  displayTagPrice,
  gram,
  krw,
  kstDate,
  type GpCatalogProduct,
  type GpCatalogProductDetail,
  type GpCategory,
  type GpMetalType,
  type GpStoneRow,
  type GpSupplier,
} from "@/lib/gp";

const MAX_IMAGES = 5;
type UploadedImage = { key: string; url: string };

const dd = "h-8 px-2 rounded-md border border-line bg-white text-[13px]";
/** 한 페이지 모델 수 — 카드 21장(넓은 화면 한 줄 7장 × 3줄), 목록 21줄. */
const CARD_PAGE = 21;
const LIST_PAGE = 21;
const NEW_SUPPLIER = "__new__";

/** 스톤 표기 — 이관 카다로그는 사전 이름 없이 알값만 오므로 금액이라도 보여준다. */
function stoneText(p: GpCatalogProduct): string | null {
  const part = (name: string | null, fee: number | null) =>
    name && fee ? `${name} ${krw(fee)}` : (name ?? (fee ? krw(fee) : null));
  const main = part(p.mainStoneName, p.mainStoneFee);
  const sub = part(p.subStoneName, p.subStoneFee);
  if (!main && !sub) return null;
  return `${main ?? "—"} / ${sub ?? "—"}`;
}

type FormState = {
  name: string;
  category: GpCategory;
  metalType: GpMetalType;
  purityCode: string;
  defaultWeightGram: string;
  defaultTagPrice: string;
  /** 모델번호(매장 품번). 비우면 자동 채번. */
  code: string;
  hallmarkFactor: string;
  /** 제조사(매입처). */
  supplierSel: string;
  newSupplierName: string;
  // 골드펜 모델 정보(11-20)
  makerNo: string;
  setNo: string;
  setKind: string;
  priceMode: "WEIGHT" | "UNIT";
  isPublic: boolean;
  registeredOn: string;
  /** 공임 3줄 — 기본 줄 판매 1등급이 기본공임(TAG가·판매 기본값)이 된다. */
  laborRows: LaborRowForm[];
  /** 스톤 10줄 — 메인·보조 스톤 칸은 서버가 이 줄에서 요약한다. */
  stoneRows: StoneRowForm[];
  /** 수정 창에서 스톤 줄을 건드렸나. 안 건드렸으면 저장 때 스톤 줄을 보내지 않는다. */
  stonesTouched: boolean;
  /** 등록 순서(=노출 순서), 첫 장이 대표 사진. */
  images: UploadedImage[];
  memo: string;
  isActive: boolean;
};

const todayKst = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });

function emptyForm(): FormState {
  return {
    name: "",
    category: "RING",
    metalType: "GOLD",
    purityCode: "24K",
    defaultWeightGram: "",
    defaultTagPrice: "",
    code: "",
    hallmarkFactor: "",
    supplierSel: "",
    newSupplierName: "",
    makerNo: "",
    setNo: "",
    setKind: "",
    priceMode: "WEIGHT",
    isPublic: true,
    registeredOn: todayKst(),
    laborRows: emptyLaborRows(),
    stoneRows: emptyStoneRows(),
    stonesTouched: false,
    images: [],
    memo: "",
    isActive: true,
  };
}

function toForm(p: GpCatalogProductDetail): FormState {
  return {
    name: p.name,
    category: p.category,
    metalType: p.metalType,
    purityCode: p.purityCode,
    defaultWeightGram: p.defaultWeightGram != null ? String(p.defaultWeightGram) : "",
    defaultTagPrice: p.defaultTagPrice != null ? String(p.defaultTagPrice) : "",
    code: p.code ?? "",
    hallmarkFactor: p.hallmarkFactor != null ? String(p.hallmarkFactor) : "",
    supplierSel: p.supplierId ?? "",
    newSupplierName: "",
    makerNo: p.makerNo ?? "",
    setNo: p.setNo ?? "",
    setKind: p.setKind ?? "",
    priceMode: p.priceMode ?? "WEIGHT",
    isPublic: p.isPublic ?? true,
    registeredOn: p.registeredOn ?? "",
    laborRows: laborRowsOf(p),
    stoneRows: stoneRowsOf(p),
    stonesTouched: false,
    images: p.imageKeys.map((key, i) => ({ key, url: p.imageUrls[i] })),
    memo: p.memo ?? "",
    isActive: p.isActive,
  };
}

/**
 * GP 카다로그(§8.4·§8.5) — 골드펜 카다로그 대응. 사진 카드 그리드가 기본, 표 보기 토글.
 * 상세 창에서 수정·이 모델로 직접등록. 사진은 백엔드 프록시 업로드(R2 public).
 */
export default function GpCatalogPage() {
  const { token } = useBizSession();

  const [category, setCategory] = useState<GpCategory | "">("");
  const [metal, setMetal] = useState<GpMetalType | "">("");
  const [includeInactive, setIncludeInactive] = useState(false);
  /** 검색 칸에 친 글자(qInput)와 목록을 실제로 부른 검색어(q) — 치는 동안 매번 전체 목록을 다시 받지 않게 나눈다. */
  const [q, setQ] = useState("");
  const [qInput, setQInput] = useState("");
  const [view, setView] = useState<"card" | "table">("card");
  /** 골드펜 상단 줄 — 매입처·정렬. 목록은 매장 모델 전부를 받아 화면에서 거르고 나눈다(매장 모델은 수백 개). */
  const [supplierFilter, setSupplierFilter] = useState("");
  const [sort, setSort] = useState<"" | "code" | "name" | "weight" | "labor" | "stock">("");
  const [desc, setDesc] = useState(false);
  const [page, setPage] = useState(0);
  /** 내 카다로그(매장 모델) | 본사 모델(원장에서 받아 오기). */
  const [source, setSource] = useState<"mine" | "hq">("mine");
  const [reload, setReload] = useState(0);
  /** 스톤 사전의 모델건수 클릭 점프(§9.1) — ?stone=<id> 로 진입하면 필터. */
  const [stoneFilter, setStoneFilter] = useState<string | null>(() =>
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("stone"),
  );

  const [rows, setRows] = useState<GpCatalogProduct[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // null = 조회 실패. 빈 배열(=진짜 0건)과 섞으면 거래처 30곳을 둔 매장이 '아무것도 없는 매장'으로
  // 보이고, 사장이 신규 생성 경로로 몰려 중복 행이 생긴다(서버는 완전 동일 이름만 재사용).
  const [suppliers, setSuppliers] = useState<GpSupplier[] | null>([]);
  const [stones, setStones] = useState<GpStoneRow[] | null>([]);
  const [editing, setEditing] = useState<{ id: string | null; form: FormState } | null>(null);
  /** 골드펜 멀티등록(20줄 격자) 창. */
  const [multiOpen, setMultiOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /** 상세 보기 팝업(§8.5, 골드펜 대응) — 카드 클릭은 여기부터, 수정은 팝업 안 버튼으로. */
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<GpCatalogProductDetail | null>(null);
  const [viewError, setViewError] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);

  /** 상세 팝업 열기 — 이전 모델의 잔상(사진 인덱스·에러) 없이 새로 연다. */
  const openViewing = useCallback((id: string) => {
    setViewing(null);
    setViewError(null);
    setPhotoIndex(0);
    setViewingId(id);
  }, []);

  useEffect(() => {
    if (!viewingId) return;
    let cancelled = false;
    void bizApiFetch<GpCatalogProductDetail>(`/biz/gp/products/${viewingId}`, { token })
      .then((d) => {
        if (!cancelled) setViewing(d);
      })
      .catch((error) => {
        if (!cancelled) {
          setViewError(
            error instanceof BizApiError ? error.message : "모델을 불러오지 못했습니다.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [viewingId, token]);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (metal) params.set("metal", metal);
    if (includeInactive) params.set("includeInactive", "true");
    if (q) params.set("q", q);
    if (stoneFilter) params.set("stoneId", stoneFilter);
    void bizApiFetch<{ products: GpCatalogProduct[] }>(
      `/biz/gp/products?${params.toString()}`,
      { token },
    )
      .then((r) => {
        if (!cancelled) {
          setRows(r.products);
          setLoadError(null);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(
            error instanceof BizApiError ? error.message : "카다로그를 불러오지 못했습니다.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, category, metal, includeInactive, q, stoneFilter, reload]);

  // 치기를 멈추고 0.4초 뒤 검색(Enter·✕ 는 바로).
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(qInput.trim());
      setPage(0);
    }, 400);
    return () => clearTimeout(t);
  }, [qInput]);
  /**
   * 검색어를 바로 적용한다.
   * @param text 적용할 검색어
   */
  const applySearch = (text: string) => {
    setQInput(text);
    setQ(text.trim());
    setPage(0);
  };

  useEffect(() => {
    void bizApiFetch<{ suppliers: GpSupplier[] }>("/biz/gp/suppliers", { token })
      .then((r) => setSuppliers(r.suppliers))
      .catch(() => setSuppliers(null));
    void bizApiFetch<{ stones: GpStoneRow[] }>("/biz/gp/stones", { token })
      .then((r) => setStones(r.stones))
      .catch(() => setStones(null));
  }, [token, reload]);

  const uploadImage = useCallback(
    (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      setUploading(true);
      setSaveError(null);
      void bizApiUpload<UploadedImage>("/biz/gp/products/images", formData, token)
        .then((img) =>
          setEditing((c) => c && { ...c, form: { ...c.form, images: [...c.form.images, img] } }),
        )
        .catch((error) =>
          setSaveError(
            error instanceof BizApiError ? error.message : "이미지 업로드에 실패했습니다.",
          ),
        )
        .finally(() => setUploading(false));
    },
    [token],
  );

  const removeImage = useCallback((key: string) => {
    setEditing(
      (c) => c && { ...c, form: { ...c.form, images: c.form.images.filter((i) => i.key !== key) } },
    );
  }, []);

  const save = useCallback(() => {
    if (!editing) return;
    const f = editing.form;
    if (!f.name.trim()) {
      setSaveError("품명을 입력하세요.");
      return;
    }
    if (!editing.id && (!f.supplierSel || (f.supplierSel === NEW_SUPPLIER && !f.newSupplierName.trim()))) {
      setSaveError("제조사를 고르세요.");
      return;
    }
    if (!editing.id && !f.laborRows[0].buy.trim() && !f.laborRows[0].sale[0].trim()) {
      setSaveError("기본 공임(구매 공임 또는 판매 1등급)을 넣으세요.");
      return;
    }
    const num = (v: string) => (v.trim() ? Number(v) : undefined);
    const body = {
      name: f.name.trim(),
      category: f.category,
      metalType: f.metalType,
      purityCode: f.purityCode,
      defaultWeightGram: num(f.defaultWeightGram),
      defaultTagPrice: num(f.defaultTagPrice),
      ...(f.code.trim() ? { code: f.code.trim() } : {}),
      ...(f.hallmarkFactor.trim() ? { hallmarkFactor: Number(f.hallmarkFactor) } : {}),
      ...(f.supplierSel && f.supplierSel !== NEW_SUPPLIER ? { supplierId: f.supplierSel } : {}),
      ...(f.supplierSel === NEW_SUPPLIER && f.newSupplierName.trim()
        ? { newSupplierName: f.newSupplierName.trim() }
        : {}),
      makerNo: f.makerNo.trim(),
      setNo: f.setNo.trim(),
      setKind: f.setKind.trim(),
      priceMode: f.priceMode,
      isPublic: f.isPublic,
      ...(f.registeredOn ? { registeredOn: f.registeredOn } : {}),
      laborRows: laborPayload(f.laborRows),
      // 스톤 줄을 보내면 서버가 메인·보조 스톤 칸과 스톤 공임을 줄에서 요약한다.
      // 수정은 스톤 줄을 건드렸을 때만 보낸다 — 스톤 이름 없이 금액만 있는 옛(이관) 모델의 공임이 지워지지 않게.
      ...(!editing.id || f.stonesTouched ? { stones: stonesPayload(f.stoneRows) } : {}),
      imageKeys: f.images.map((i) => i.key),
      memo: f.memo.trim() || undefined,
      ...(editing.id ? { isActive: f.isActive } : {}),
    };
    setSaving(true);
    setSaveError(null);
    void (async () => {
      try {
        if (editing.id) {
          await bizApiFetch(`/biz/gp/products/${editing.id}`, { method: "PATCH", body, token });
        } else {
          await bizApiFetch("/biz/gp/products", { method: "POST", body, token });
        }
        setEditing(null);
        setReload((n) => n + 1);
      } catch (error) {
        setSaveError(error instanceof BizApiError ? error.message : "저장에 실패했습니다.");
      } finally {
        setSaving(false);
      }
    })();
  }, [editing, token]);

  const purityOptions = editing ? GP_PURITIES_BY_METAL[editing.form.metalType] : [];
  /** 등록 창 칸 하나를 바꾼다. */
  const setF = (patch: Partial<FormState>) =>
    setEditing((c) => c && { ...c, form: { ...c.form, ...patch } });
  const viewPhotos = viewing ? catalogPhotos(viewing) : [];

  const th = "px-2 py-1.5 text-left font-bold text-[12px] text-caption whitespace-nowrap";
  const filtered = (rows ?? []).filter((p) => !supplierFilter || p.supplierId === supplierFilter);
  const sortKey = (p: GpCatalogProduct): string | number => {
    switch (sort) {
      case "code":
        return p.code ?? "";
      case "name":
        return p.name;
      case "weight":
        return p.defaultWeightGram ?? -1;
      case "labor":
        return p.defaultLaborFeeKrw ?? -1;
      case "stock":
        return p.inStockCount;
      default:
        return 0;
    }
  };
  /** 기본 순서에서 사진 있는 모델을 앞으로 (각 무리 안의 순서는 그대로). */
  const photoFirst = (list: GpCatalogProduct[]): GpCatalogProduct[] => [
    ...list.filter((p) => catalogPhotos(p).length > 0),
    ...list.filter((p) => catalogPhotos(p).length === 0),
  ];
  const shown = sort
    ? [...filtered].sort((a, b) => {
        const x = sortKey(a);
        const y = sortKey(b);
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "ko");
        return desc ? -c : c;
      })
    : photoFirst(desc ? [...filtered].reverse() : filtered);
  const pageSize = view === "card" ? CARD_PAGE : LIST_PAGE;
  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const curPage = Math.min(page, pages - 1);
  const pageRows = shown.slice(curPage * pageSize, (curPage + 1) * pageSize);
  const startNo = curPage * pageSize;

  const td = "px-2 py-1.5 whitespace-nowrap";
  const field = "h-8 px-2 rounded-md border border-line bg-white w-full";
  const label = "text-[12px] font-bold text-caption";

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 pt-2 bg-white flex items-end gap-1 border-b border-line">
        {(
          [
            ["mine", "내 카다로그"],
            ["hq", "본사 모델"],
          ] as const
        ).map(([v, lbl]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={source === v}
            onClick={() => setSource(v)}
            className={`h-8 px-4 -mb-px rounded-t-md border text-[13px] ${
              source === v
                ? "bg-white border-line border-b-white font-bold text-primary"
                : "bg-surface border-transparent text-body hover:text-ink"
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>
      {source === "hq" ? (
        <HqCatalogPanel
          token={token}
          onOpenProduct={(id) => {
            setSource("mine");
            setReload((n) => n + 1);
            openViewing(id);
          }}
        />
      ) : (
        <>
      <div className="px-4 pt-3 pb-2 border-b border-line bg-white flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <h1 className="text-xl font-bold tracking-tight mr-2">카다로그</h1>
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as GpCategory | "");
              setPage(0);
            }}
            className={dd}
            aria-label="분류구분"
          >
            <option value="">분류구분</option>
            {(Object.keys(GP_CATEGORY_LABEL) as GpCategory[]).map((c) => (
              <option key={c} value={c}>
                {GP_CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
          <select
            value={metal}
            onChange={(e) => {
              setMetal(e.target.value as GpMetalType | "");
              setPage(0);
            }}
            className={dd}
            aria-label="표준재질"
          >
            <option value="">표준재질</option>
            <option value="GOLD">금</option>
            <option value="SILVER">은</option>
          </select>
          <select
            value={supplierFilter}
            onChange={(e) => {
              setSupplierFilter(e.target.value);
              setPage(0);
            }}
            className={dd}
            aria-label="매입처구분"
          >
            <option value="">매입처구분</option>
            {(suppliers ?? []).map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.name}
              </option>
            ))}
          </select>
          <select
            value={includeInactive ? "all" : "active"}
            onChange={(e) => {
              setIncludeInactive(e.target.value === "all");
              setPage(0);
            }}
            className={dd}
            aria-label="단종여부"
          >
            <option value="active">정상상품</option>
            <option value="all">단종 포함</option>
          </select>
          {stoneFilter ? (
            <span className="flex items-center gap-1 px-2 h-8 rounded-md bg-warn/10 text-warn text-[12px] font-semibold">
              스톤: {(stones ?? []).find((st) => st.id === stoneFilter)?.name ?? "필터"}
              <button
                type="button"
                onClick={() => setStoneFilter(null)}
                className="ml-1 hover:text-ink"
                aria-label="스톤 필터 해제"
              >
                ✕
              </button>
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as typeof sort);
              setPage(0);
            }}
            className={dd}
            aria-label="정렬필드"
          >
            <option value="">기본(사진 먼저)</option>
            <option value="code">품번</option>
            <option value="name">품명</option>
            <option value="weight">중량</option>
            <option value="labor">공임</option>
            <option value="stock">재고</option>
          </select>
          <button
            type="button"
            onClick={() => {
              setDesc((d) => !d);
              setPage(0);
            }}
            className="h-8 w-8 rounded-md border border-line bg-white text-body hover:bg-surface"
            aria-label={desc ? "내림차순, 누르면 올림차순" : "올림차순, 누르면 내림차순"}
          >
            {desc ? "▼" : "▲"}
          </button>
          <span className="relative">
            <input
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") applySearch(qInput);
                if (e.key === "Escape") applySearch("");
              }}
              placeholder="품명·품번 검색"
              aria-label="품명 검색"
              className="h-8 w-52 pl-2 pr-7 rounded-md border border-line bg-white"
            />
            {qInput ? (
              <button
                type="button"
                onClick={() => applySearch("")}
                className="absolute right-1 top-1/2 -translate-y-1/2 h-6 w-6 rounded text-caption hover:bg-surface"
                aria-label="검색어 지우기"
              >
                ✕
              </button>
            ) : null}
          </span>
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface"
          >
            새로고침
          </button>
          <button
            type="button"
            onClick={() => setEditing({ id: null, form: emptyForm() })}
            className="h-8 px-3 rounded-md bg-primary hover:bg-primary-light text-white font-bold"
          >
            단독등록
          </button>
          <button
            type="button"
            onClick={() => setMultiOpen(true)}
            className="h-8 px-3 rounded-md border border-primary text-primary font-bold hover:bg-primary/5"
          >
            멀티등록
          </button>
          <GpCatalogExportButtons
            token={token}
            filter={{
              category,
              metal,
              includeInactive,
              q,
              stoneId: stoneFilter,
              supplierId: supplierFilter,
            }}
            supplierName={
              (suppliers ?? []).find((sp) => sp.id === supplierFilter)?.name ?? null
            }
            view={view}
            total={rows === null ? null : shown.length}
          />
          <div className="ml-auto flex rounded-md border border-line overflow-hidden">
            {(
              [
                ["card", "카드"],
                ["table", "목록"],
              ] as const
            ).map(([v, lbl]) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => {
                  setView(v);
                  setPage(0);
                }}
                className={`h-8 px-3 text-[13px] ${
                  view === v ? "bg-primary/10 font-semibold text-primary" : "text-body hover:bg-surface"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <p className="m-0 text-center text-[12px] text-caption tabular-nums">
          {rows === null ? "불러오는 중…" : `총 ${shown.length.toLocaleString()} 건 : 총 ${pages.toLocaleString()} 페이지`}
        </p>
        {flash ? (
          <p role="status" className="m-0 text-center text-[12px] text-ok font-semibold">
            {flash}
          </p>
        ) : null}
      </div>

      <div className="flex-1 overflow-auto bg-white p-3">
        {loadError ? (
          <div className="p-6 text-center text-red-600">{loadError}</div>
        ) : rows !== null && rows.length === 0 ? (
          <div className="p-10 text-center text-caption">
            모델이 없습니다. 모델 등록으로 첫 카다로그를 만들거나, 직접등록·도매 입고에서
            만들어진 모델이 여기 쌓입니다.
          </div>
        ) : view === "card" ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 border-l border-t border-line">
            {pageRows.map((p) => (
              <div
                key={p.id}
                className={`border-r border-b border-line overflow-hidden flex flex-col ${
                  p.isActive ? "bg-white" : "bg-surface opacity-70"
                }`}
              >
                <button
                  type="button"
                  onClick={() => openViewing(p.id)}
                  className="relative h-40 bg-surface flex items-center justify-center overflow-hidden"
                  title="클릭하여 상세 보기"
                >
                  {catalogPhotos(p)[0] ? (
                    <img
                      src={catalogPhotos(p)[0]}
                      alt={p.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className={`w-full h-full ${p.imageUrls[0] ? "object-cover" : "object-contain bg-white"}`}
                    />
                  ) : (
                    <span className="text-caption text-[12px]">사진 없음</span>
                  )}
                  {catalogPhotos(p).length > 1 ? (
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/60 text-white text-[11px] font-bold">
                      1/{catalogPhotos(p).length}
                    </span>
                  ) : null}
                  {p.hqModelId ? (
                    <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-primary text-white text-[10px] font-bold">
                      본사
                    </span>
                  ) : null}
                  {p.inStockCount > 0 ? (
                    <span className="absolute top-2 right-2 min-w-6 h-6 px-1.5 rounded-full bg-ink text-white text-[12px] font-bold flex items-center justify-center">
                      {p.inStockCount}
                    </span>
                  ) : null}
                  {!p.isActive ? (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[11px] font-bold">
                      단종
                    </span>
                  ) : null}
                </button>
                <div className="p-2.5 flex flex-col gap-1">
                  {p.code ? (
                    <div className="text-[14px] font-bold text-primary tabular-nums truncate" title={p.code}>
                      {p.code}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => openViewing(p.id)}
                    className="text-left text-[12px] font-medium text-body hover:underline truncate"
                    title={p.name}
                  >
                    {p.name}
                  </button>
                  <div className="text-[12px] text-body">
                    {GP_METAL_LABEL[p.metalType]} {p.purityCode === "UNKNOWN" ? "미상" : p.purityCode}
                    {p.defaultWeightGram != null ? ` · ${gram(p.defaultWeightGram)}g` : ""}
                    {" · "}
                    {GP_CATEGORY_LABEL[p.category]}
                  </div>
                  {/* 알 줄이 없는 카드도 한 줄을 차지해야 옆 카드와 아래 줄·메모 구분선 높이가 맞는다. */}
                  <div className="text-[12px] text-caption truncate" aria-hidden={stoneText(p) ? undefined : true}>
                    {stoneText(p) ?? " "}
                  </div>
                  <div className="text-[12px] text-body flex items-center gap-2">
                    <span>공임 {krw(p.defaultLaborFeeKrw)}</span>
                    {/* 표 보기·재고 목록과 같은 판정 — 카드만 고정가를 찍어 값이 갈리던 자리. */}
                    {(() => {
                      const t = displayTagPrice(p);
                      return (
                        <span className="ml-auto font-semibold text-ink tabular-nums">
                          {t.value != null ? krw(t.value) : <span className="text-caption font-normal">—</span>}
                          {t.badge ? (
                            <span className="ml-1 text-[10px] text-caption font-semibold">{t.badge}</span>
                          ) : null}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="text-[12px] text-caption truncate">
                    {p.supplierName ?? "매입처 미지정"}
                  </div>
                  {p.memo ? (
                    <div className="mt-0.5 pt-1 border-t border-line text-[12px] text-danger line-clamp-2" title={p.memo}>
                      {p.memo}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <table className="w-full border-collapse">
            <thead className="sticky top-0 bg-white shadow-[0_1px_0_0_var(--color-line)]">
              <tr>
                <th className={th}>No</th>
                <th className={th}>품번</th>
                <th className={th}>품명</th>
                <th className={th}>분류</th>
                <th className={th}>재질</th>
                <th className={th}>순도</th>
                <th className={`${th} text-right`}>표준중량(g)</th>
                <th className={th}>스톤(메인/보조)</th>
                <th className={`${th} text-right`}>기본공임</th>
                <th className={`${th} text-right`}>해리</th>
                <th className={`${th} text-right`}>소비자가(TAG)</th>
                <th className={th}>매입처</th>
                <th className={`${th} text-right`}>재고</th>
                <th className={th}>상태</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((p, i) => (
                <tr
                  key={p.id}
                  onDoubleClick={() => openViewing(p.id)}
                  className="border-b border-line/70 cursor-default hover:bg-surface"
                >
                  <td className={`${td} text-right tabular-nums`}>{startNo + i + 1}</td>
                  <td className={`${td} tabular-nums text-caption`}>{p.code ?? "—"}</td>
                  <td className={`${td} font-semibold`}>
                    <button
                      type="button"
                      onClick={() => openViewing(p.id)}
                      className="text-primary hover:underline"
                    >
                      {p.name}
                    </button>
                    {/* 주문 유의사항이 메모에만 있는 모델이 있다 — 목록에서 보이지 않으면 안 읽힌다. */}
                    {p.memo ? (
                      <span
                        title={p.memo}
                        className="ml-1.5 px-1 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 align-middle"
                      >
                        메모
                      </span>
                    ) : null}
                  </td>
                  <td className={td}>{GP_CATEGORY_LABEL[p.category]}</td>
                  <td className={td}>{GP_METAL_LABEL[p.metalType]}</td>
                  <td className={td}>{p.purityCode === "UNKNOWN" ? "미상" : p.purityCode}</td>
                  <td className={`${td} text-right tabular-nums`}>{gram(p.defaultWeightGram)}</td>
                  <td className={td}>{stoneText(p) ?? "—"}</td>
                  <td className={`${td} text-right tabular-nums`}>{krw(p.defaultLaborFeeKrw)}</td>
                  <td className={`${td} text-right tabular-nums`}>
                    {p.effectiveHallmark.toFixed(3)}
                    {p.hallmarkFactor != null ? (
                      <span className="ml-1 text-[10px] text-primary font-semibold">개별</span>
                    ) : null}
                  </td>
                  {/* 시세연동가가 서면 그것이 진짜 TAG가다 — 고정가는 회색으로 같이 보여준다. */}
                  <td className={`${td} text-right tabular-nums font-semibold text-ink`}>
                    {p.tagPriceSource === "SPOT" ? (
                      <>
                        {krw(p.linkedTagPrice)}
                        <span className="ml-1 text-[10px] text-caption font-semibold">시세</span>
                      </>
                    ) : p.tagPriceSource === "FIXED" ? (
                      <>
                        {krw(p.defaultTagPrice)}
                        <span className="ml-1 text-[10px] text-caption font-semibold">고정</span>
                      </>
                    ) : (
                      <span className="text-caption font-normal">—</span>
                    )}
                  </td>
                  <td className={td}>{p.supplierName ?? "—"}</td>
                  <td className={`${td} text-right tabular-nums font-bold`}>{p.inStockCount}</td>
                  <td className={td}>
                    {p.isActive ? (
                      <span className="px-1.5 py-0.5 rounded text-[12px] font-semibold bg-emerald-50 text-emerald-700">
                        활성
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded text-[12px] font-semibold bg-slate-100 text-slate-400">
                        단종
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pager page={curPage} pages={pages} onGo={setPage} />
      </div>
        </>
      )}

      {multiOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center"
          onMouseDown={() => setMultiOpen(false)}
        >
          <div
            className="w-[min(1600px,97vw)] max-h-[92vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="gp-multi-title"
          >
            <div className="flex items-center justify-between mb-2">
              <h2 id="gp-multi-title" className="font-bold text-[15px]">멀티등록</h2>
              <button type="button" aria-label="닫기" onClick={() => setMultiOpen(false)} className="text-caption hover:text-ink px-1">
                ✕
              </button>
            </div>
            <GpCatalogMultiRegister
              token={token}
              suppliers={suppliers}
              onClose={() => setMultiOpen(false)}
              onDone={(n) => {
                setMultiOpen(false);
                setFlash(`모델 ${n.toLocaleString("ko-KR")}개를 등록했습니다.`);
                setReload((x) => x + 1);
              }}
            />
          </div>
        </div>
      ) : null}

      {editing ? (
        <div
          className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center"
          onMouseDown={() => setEditing(null)}
        >
          <div
            className="w-[min(1180px,96vw)] max-h-[92vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl p-4"
            onMouseDown={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="gp-reg-title"
          >
            <div className="flex items-center justify-between mb-2">
              <h2 id="gp-reg-title" className="font-bold text-[15px]">
                {editing.id ? "카다로그 수정" : "카다로그 등록"}
              </h2>
              <button
                type="button"
                aria-label="닫기"
                onClick={() => setEditing(null)}
                className="text-caption hover:text-ink px-1"
              >
                ✕
              </button>
            </div>
            <p className="m-0 mb-2 text-[12px] text-danger">* 표시는 필수입니다.</p>

            <section className="border border-line rounded-md mb-3">
              <h3 className="m-0 px-3 py-1.5 bg-surface border-b border-line text-[12.5px] font-bold text-center">제품 사진</h3>
              <div className="p-3 flex flex-wrap items-center gap-2">
                {editing.form.images.map((img, i) => (
                  <div
                    key={img.key}
                    className="relative w-[120px] h-[90px] rounded-md border border-line bg-surface overflow-hidden"
                  >
                    <img src={img.url} alt="" className="w-full h-full object-cover" />
                    {i === 0 ? (
                      <span className="absolute bottom-0 left-0 right-0 py-0.5 text-center text-[10px] font-bold text-white bg-black/60">
                        대표
                      </span>
                    ) : null}
                    <button
                      type="button"
                      aria-label="사진 삭제"
                      onClick={() => removeImage(img.key)}
                      className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-ink text-white grid place-items-center text-[11px] leading-none"
                    >
                      ✕
                    </button>
                  </div>
                ))}
                {editing.form.images.length < MAX_IMAGES ? (
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                    className="w-[120px] h-[90px] rounded-md border border-dashed border-line bg-surface flex items-center justify-center hover:border-primary disabled:opacity-50"
                  >
                    <span className="text-caption text-[12px]">{uploading ? "올리는 중…" : "+ 사진 추가"}</span>
                  </button>
                ) : null}
                <span className="text-[11.5px] text-caption">
                  {editing.form.images.length}/{MAX_IMAGES}장 · 첫 장이 대표 사진
                </span>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadImage(file);
                    e.target.value = "";
                  }}
                />
              </div>
            </section>

            <section className="border border-line rounded-md mb-3">
              <h3 className="m-0 px-3 py-1.5 bg-surface border-b border-line text-[12.5px] font-bold text-center">모델 정보</h3>
              <div className="p-3 grid grid-cols-2 md:grid-cols-4 gap-x-3 gap-y-2">
                <div>
                  <div className={label}><span className="text-danger">*</span>제조사</div>
                  <select
                    value={editing.form.supplierSel}
                    onChange={(e) => setF({ supplierSel: e.target.value })}
                    className={dd + " w-full"}
                    aria-label="제조사"
                  >
                    <option value="">미지정</option>
                    {(suppliers ?? []).map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.name}
                      </option>
                    ))}
                    {/* 조회 실패 상태에서는 신규 생성 경로를 열지 않는다 — 중복 매입처가 생긴다. */}
                    {suppliers !== null ? <option value={NEW_SUPPLIER}>+ 새 제조사…</option> : null}
                  </select>
                  {editing.form.supplierSel === NEW_SUPPLIER ? (
                    <input
                      value={editing.form.newSupplierName}
                      onChange={(e) => setF({ newSupplierName: e.target.value })}
                      placeholder="새 제조사 이름"
                      aria-label="새 제조사 이름"
                      className={field + " mt-1"}
                    />
                  ) : null}
                </div>
                <div>
                  <div className={label}>제조번호</div>
                  <input value={editing.form.makerNo} onChange={(e) => setF({ makerNo: e.target.value })} className={field} aria-label="제조번호" />
                </div>
                <div>
                  <div className={label} title="비우면 재질·순도로 자동 채번(GD14-0001)">모델번호</div>
                  <input value={editing.form.code} onChange={(e) => setF({ code: e.target.value })} placeholder="비우면 자동 채번" className={field} aria-label="모델번호" />
                </div>
                <div>
                  <div className={label}>세트(관련)번호</div>
                  <input value={editing.form.setNo} onChange={(e) => setF({ setNo: e.target.value })} className={field} aria-label="세트(관련)번호" />
                </div>
                <div className="col-span-2">
                  <div className={label}><span className="text-danger">*</span>품명</div>
                  <input autoFocus value={editing.form.name} onChange={(e) => setF({ name: e.target.value })} className={field} aria-label="품명" />
                </div>
                <div>
                  <div className={label}>세트구분</div>
                  <input value={editing.form.setKind} onChange={(e) => setF({ setKind: e.target.value })} placeholder="NONE" className={field} aria-label="세트구분" />
                </div>
                <div>
                  <div className={label}><span className="text-danger">*</span>분류구분</div>
                  <select
                    value={editing.form.category}
                    onChange={(e) => setF({ category: e.target.value as GpCategory })}
                    className={dd + " w-full"}
                    aria-label="분류구분"
                  >
                    {(Object.keys(GP_CATEGORY_LABEL) as GpCategory[]).map((c) => (
                      <option key={c} value={c}>
                        {GP_CATEGORY_LABEL[c]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className={label}><span className="text-danger">*</span>표준재질</div>
                  <div className="flex gap-1.5">
                    <select
                      value={editing.form.metalType}
                      onChange={(e) => {
                        const nextMetal = e.target.value as GpMetalType;
                        setF({ metalType: nextMetal, purityCode: GP_PURITIES_BY_METAL[nextMetal][0] });
                      }}
                      className={dd + " flex-1"}
                      aria-label="재질"
                    >
                      <option value="GOLD">금</option>
                      <option value="SILVER">은</option>
                    </select>
                    <select
                      value={editing.form.purityCode}
                      onChange={(e) => setF({ purityCode: e.target.value })}
                      className={dd + " flex-1"}
                      aria-label="순도"
                    >
                      {purityOptions.map((pc) => (
                        <option key={pc} value={pc}>
                          {pc === "UNKNOWN" ? "미상" : pc}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <div className={label}>표준중량(g)</div>
                  <input value={editing.form.defaultWeightGram} onChange={(e) => setF({ defaultWeightGram: e.target.value })} inputMode="decimal" className={field} aria-label="표준중량" />
                </div>
                <div>
                  <div className={label}>중량/단가 구분</div>
                  <select value={editing.form.priceMode} onChange={(e) => setF({ priceMode: e.target.value === "UNIT" ? "UNIT" : "WEIGHT" })} className={dd + " w-full"} aria-label="중량/단가 구분">
                    <option value="WEIGHT">N: 중량상품</option>
                    <option value="UNIT">Y: 단가상품</option>
                  </select>
                </div>
                <div>
                  <div className={label}>외부공개 구분</div>
                  <select value={editing.form.isPublic ? "Y" : "N"} onChange={(e) => setF({ isPublic: e.target.value === "Y" })} className={dd + " w-full"} aria-label="외부공개 구분">
                    <option value="Y">Y: 공개</option>
                    <option value="N">N: 비공개</option>
                  </select>
                </div>
                <div>
                  <div className={label}>단종 구분</div>
                  <select value={editing.form.isActive ? "N" : "Y"} onChange={(e) => setF({ isActive: e.target.value !== "Y" })} className={dd + " w-full"} aria-label="단종 구분" disabled={!editing.id}>
                    <option value="N">N: 정상상품</option>
                    <option value="Y">Y: 단종상품</option>
                  </select>
                </div>
                <div>
                  <div className={label}>등록일</div>
                  <input type="date" value={editing.form.registeredOn} onChange={(e) => setF({ registeredOn: e.target.value })} className={field} aria-label="등록일" />
                </div>
                <div>
                  <div className={label} title="중량·공임이 있으면 시세연동가가 우선한다. 이 값은 계산이 안 될 때의 고정가.">소비자가(TAG가) 고정</div>
                  <input value={editing.form.defaultTagPrice} onChange={(e) => setF({ defaultTagPrice: e.target.value })} inputMode="numeric" className={field} aria-label="소비자가 고정" />
                </div>
                <div>
                  <div className={label} title="비우면 재질 기준(설정 화면)을 따른다">상품 해리</div>
                  <input value={editing.form.hallmarkFactor} onChange={(e) => setF({ hallmarkFactor: e.target.value })} placeholder="재질 기준 사용" inputMode="decimal" className={field} aria-label="상품 해리" />
                </div>
              </div>
            </section>

            <section className="border border-line rounded-md mb-3">
              <h3 className="m-0 px-3 py-1.5 bg-surface border-b border-line text-[12.5px] font-bold text-center">공임 정보</h3>
              <div className="p-3 flex flex-col gap-2">
                <p className="m-0 text-[12px] text-danger">
                  추가공임 입력 시에는 기본공임에 추가되는 금액만 입력합니다. 예를 들어 기본공임 10,000원에 500원이 더해지면 500, 빠지면 -500.
                </p>
                <LaborRowsEditor rows={editing.form.laborRows} onChange={(laborRows) => setF({ laborRows })} />
                <p className="m-0 text-[11.5px] text-caption">기본 줄 판매 1등급이 이 모델의 기본공임(소비자가 계산·판매 기본값)이 됩니다.</p>
              </div>
            </section>

            <section className="border border-line rounded-md mb-3">
              <h3 className="m-0 px-3 py-1.5 bg-surface border-b border-line text-[12.5px] font-bold text-center">스톤 정보</h3>
              <div className="p-3">
                <StoneRowsEditor rows={editing.form.stoneRows} stones={stones} onChange={(stoneRows) => setF({ stoneRows, stonesTouched: true })} />
                <p className="m-0 mt-1 text-[11.5px] text-caption">
                  스톤 공임 = 알수 × 판매단가 1등급(공임적용 N 줄은 뺍니다). 메인 Y 줄은 메인 스톤, 나머지는 보조 스톤으로 묶습니다.
                </p>
              </div>
            </section>

            <section className="border border-line rounded-md">
              <h3 className="m-0 px-3 py-1.5 bg-surface border-b border-line text-[12.5px] font-bold text-center">비고</h3>
              <div className="p-3">
                <textarea
                  value={editing.form.memo}
                  onChange={(e) => setF({ memo: e.target.value })}
                  rows={5}
                  aria-label="비고"
                  placeholder="주문 시 유의사항·스톤 스펙·규격 등 (골드펜 비고사항)"
                  className="px-2 py-1.5 rounded-md border border-line bg-white w-full resize-y min-h-[64px] font-mono text-[12px] leading-relaxed"
                />
              </div>
            </section>

            {saveError ? <div role="alert" className="mt-2 text-danger text-[12px]">{saveError}</div> : null}

            <div className="mt-3 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface"
              >
                취소
              </button>
              <button
                type="button"
                disabled={saving || uploading}
                onClick={save}
                className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold disabled:opacity-50"
              >
                {saving ? "저장 중…" : "저장"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {viewingId ? (
        <div
          className="fixed inset-0 z-40 bg-black/20 flex items-center justify-center"
          onMouseDown={() => setViewingId(null)}
        >
          <div role="dialog" aria-modal="true" aria-label="카다로그 상세"
            className="w-[860px] max-h-[90vh] overflow-y-auto bg-white rounded-lg border border-line shadow-xl"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-2.5 bg-primary text-white rounded-t-lg">
              <h2 className="font-bold text-[14px] truncate">
                {viewing ? `${viewing.name}${viewing.code ? `[${viewing.code}]` : ""}` : "상세 보기"}
              </h2>
              <button
                type="button"
                onClick={() => setViewingId(null)}
                className="text-white/80 hover:text-white px-1"
              >
                ✕
              </button>
            </div>

            {viewError ? (
              <div className="p-6 text-center text-red-600 text-[13px]">{viewError}</div>
            ) : !viewing ? (
              <div className="p-10 text-center text-caption text-[13px]">불러오는 중…</div>
            ) : (
              <div className="p-4 flex gap-4">
                {/* 사진 — 여러 장이면 좌우 화살표로 넘긴다 */}
                <div className="w-64 shrink-0">
                  <div className="relative w-64 h-64 rounded-lg border border-line bg-surface overflow-hidden">
                    {viewPhotos.length > 0 ? (
                      <img
                        src={viewPhotos[photoIndex]}
                        alt={viewing.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-caption text-[12px]">
                        사진 없음
                      </div>
                    )}
                    {viewPhotos.length > 1 ? (
                      <>
                        <button
                          type="button"
                          aria-label="이전 사진"
                          onClick={() =>
                            setPhotoIndex(
                              (i) => (i - 1 + viewPhotos.length) % viewPhotos.length,
                            )
                          }
                          className="absolute left-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 border border-line grid place-items-center hover:bg-white"
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          aria-label="다음 사진"
                          onClick={() => setPhotoIndex((i) => (i + 1) % viewPhotos.length)}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 border border-line grid place-items-center hover:bg-white"
                        >
                          →
                        </button>
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/60 text-white text-[11px] font-bold">
                          {photoIndex + 1}/{viewPhotos.length}
                        </span>
                      </>
                    ) : null}
                  </div>
                  {viewPhotos.length > 1 ? (
                    <div className="mt-1.5 flex gap-1.5 flex-wrap">
                      {viewPhotos.map((url, i) => (
                        <button
                          key={url}
                          type="button"
                          onClick={() => setPhotoIndex(i)}
                          className={`w-10 h-10 rounded border overflow-hidden ${
                            i === photoIndex ? "border-primary border-2" : "border-line"
                          }`}
                        >
                          <img src={url} alt="" className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex-1 min-w-0 flex flex-col gap-3 text-[13px]">
                  <DetailGrid
                    rows={[
                      ["품명", viewing.name],
                      ["품번", viewing.code ?? "—"],
                      ["분류구분", GP_CATEGORY_LABEL[viewing.category]],
                      [
                        "표준재질",
                        `${GP_METAL_LABEL[viewing.metalType]} ${
                          viewing.purityCode === "UNKNOWN" ? "미상" : viewing.purityCode
                        }`,
                      ],
                      [
                        "표준중량(g)",
                        viewing.defaultWeightGram != null ? gram(viewing.defaultWeightGram) : "—",
                      ],
                      ["출시일", kstDate(viewing.createdAt)],
                    ]}
                  />
                  <DetailGrid
                    rows={[
                      ["메인스톤", viewing.mainStoneName ?? "—"],
                      ["보조스톤", viewing.subStoneName ?? "—"],
                    ]}
                  />
                  <div>
                    <div className="grid grid-cols-[80px_1fr] border border-line rounded-md overflow-hidden text-[12px]">
                      <div className="col-span-2 px-2 py-1 bg-surface font-bold border-b border-line">
                        매입처 · 공임
                      </div>
                      <div className="px-2 py-1.5 text-caption border-b border-line">매입처</div>
                      <div className="px-2 py-1.5 border-b border-line">
                        {viewing.supplierName ?? "미지정"}
                      </div>
                      <div className="px-2 py-1.5 text-caption border-b border-line">기본</div>
                      <div className="px-2 py-1.5 tabular-nums border-b border-line">
                        {krw(viewing.defaultLaborFeeKrw)}
                      </div>
                      <div className="px-2 py-1.5 text-caption border-b border-line">메인스톤</div>
                      <div className="px-2 py-1.5 tabular-nums border-b border-line">
                        {viewing.mainStoneFee != null ? krw(viewing.mainStoneFee) : "—"}
                      </div>
                      <div className="px-2 py-1.5 text-caption border-b border-line">보조스톤</div>
                      <div className="px-2 py-1.5 tabular-nums border-b border-line">
                        {viewing.subStoneFee != null ? krw(viewing.subStoneFee) : "—"}
                      </div>
                      <div className="px-2 py-1.5 text-caption font-bold">합계</div>
                      <div className="px-2 py-1.5 tabular-nums font-semibold text-ink">
                        {krw(
                          (viewing.defaultLaborFeeKrw ?? 0) +
                            (viewing.mainStoneFee ?? 0) +
                            (viewing.subStoneFee ?? 0),
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    {(
                      [
                        ["재고개수", viewing.inStockCount],
                        ["판매개수", viewing.soldCount],
                        ["대여중", viewing.rentedCount],
                        ["전체개체", viewing.totalItemCount],
                      ] as const
                    ).map(([lbl, v]) => (
                      <div key={lbl} className="rounded-md border border-line py-1.5">
                        <div className="text-[11px] text-caption">{lbl}</div>
                        <div className="font-bold tabular-nums">{v}</div>
                      </div>
                    ))}
                  </div>
                  {viewing.memo ? (
                    <div className="rounded-md border border-line bg-surface p-2 text-[12px] whitespace-pre-wrap leading-relaxed max-h-36 overflow-y-auto">
                      {viewing.memo}
                    </div>
                  ) : null}
                </div>
              </div>
            )}
            {viewing ? (
              <div className="px-4 pb-3">
                <VariantTable key={viewing.id} productId={viewing.id} metalType={viewing.metalType} token={token} />
              </div>
            ) : null}

            <div className="px-4 pb-4 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setViewingId(null)}
                className="h-8 px-3 rounded-md border border-line text-body hover:bg-surface"
              >
                닫기
              </button>
              {viewing ? (
                <Link
                  href={`/gp/inventory?register=${viewing.id}`}
                  className="h-8 px-3 inline-flex items-center rounded-md border border-line text-body hover:bg-surface"
                >
                  이 모델로 직접등록
                </Link>
              ) : null}
              {viewing ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditing({ id: viewing.id, form: toForm(viewing) });
                    setViewingId(null);
                  }}
                  className="h-8 px-4 rounded-md bg-primary hover:bg-primary-light text-white font-bold"
                >
                  수정
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** 2열 라벨/값 표 — 상세 팝업의 필드 그룹 렌더링 공용. */
function DetailGrid({ rows }: { rows: [string, string][] }) {
  return (
    <div className="grid grid-cols-2 border border-line rounded-md overflow-hidden text-[12px]">
      {rows.map(([lbl, v], i) => (
        <div key={lbl} className={`contents`}>
          <div
            className={`px-2 py-1.5 text-caption bg-surface ${
              i < rows.length - 1 ? "border-b border-line" : ""
            }`}
          >
            {lbl}
          </div>
          <div className={`px-2 py-1.5 ${i < rows.length - 1 ? "border-b border-line" : ""}`}>
            {v}
          </div>
        </div>
      ))}
    </div>
  );
}
