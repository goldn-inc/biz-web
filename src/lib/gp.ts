/**
 * GP 매장 프로그램 공용 타입·라벨·헬퍼.
 * 백엔드 back_end/src/modules/gp/dto/gp-inventory.dto.ts 와 필드명을 맞춘다
 * (공유 패키지가 없어 도메인별 중복 정의 — 모노레포 관례).
 */

export type GpItemStatus = "IN_STOCK" | "RENTED" | "SOLD" | "ADJUSTED_OUT" | "VOID";
export type GpItemSource = "WHOLESALE" | "DIRECT" | "IMPORT";
export type GpMetalType = "GOLD" | "SILVER";
export type GpCategory =
  | "RING"
  | "NECKLACE"
  | "BRACELET"
  | "EARRING"
  | "PENDANT"
  | "ANKLET"
  | "GOLD_BAR"
  | "MATERIAL"
  | "ETC";

export const GP_STATUS_LABEL: Record<GpItemStatus, string> = {
  IN_STOCK: "재고",
  RENTED: "대여중",
  SOLD: "판매됨",
  ADJUSTED_OUT: "조정출고",
  VOID: "무효",
};

export const GP_SOURCE_LABEL: Record<GpItemSource, string> = {
  WHOLESALE: "도매입고",
  DIRECT: "직접등록",
  IMPORT: "이관",
};

export const GP_CATEGORY_LABEL: Record<GpCategory, string> = {
  RING: "반지",
  NECKLACE: "목걸이",
  BRACELET: "팔찌",
  EARRING: "귀걸이",
  PENDANT: "펜던트",
  ANKLET: "발찌",
  GOLD_BAR: "골드바",
  MATERIAL: "자재",
  ETC: "기타",
};

export const GP_METAL_LABEL: Record<GpMetalType, string> = {
  GOLD: "금",
  SILVER: "은",
};

export const GP_PURITY_CODES = [
  "24K",
  "22K",
  "18K",
  "14K",
  "10K",
  "999",
  "925",
  "900",
  "UNKNOWN",
] as const;

/** 재질별 선택 가능한 순도(백엔드 assertMetalPurity 와 동일 조합). */
export const GP_PURITIES_BY_METAL: Record<GpMetalType, string[]> = {
  GOLD: ["24K", "22K", "18K", "14K", "10K", "UNKNOWN"],
  SILVER: ["999", "925", "900", "UNKNOWN"],
};

/** TAG가 출처 — 시세연동가가 서면 SPOT, 못 서면 고정가(FIXED), 둘 다 없으면 NONE. */
export type GpTagPriceSource = "SPOT" | "FIXED" | "NONE";

/** 재질(순도) 기준 한 줄 — 해리 설정의 SSOT. */
export type GpMaterialStandard = {
  purityCode: string;
  /** 가격 계수(읽기 전용 상수). */
  pricingFactor: number;
  hallmarkFactor: number;
  applyHallmark: boolean;
  /** 매장이 저장한 값인지 — false 면 코드 기본값을 보고 있는 것. */
  isCustom: boolean;
};

/** 골드펜 매입관리 「구분」 6종(서버 gp-purchase-kind.util 과 같은 값·순서). */
export type GpPurchaseLineKind = "PURCHASE" | "BUY_PAID" | "PAYMENT" | "TRANSFER" | "RETURN" | "DC";

export const GP_PURCHASE_KIND_LABEL: Record<GpPurchaseLineKind, string> = {
  PURCHASE: "매입",
  BUY_PAID: "매입후결제",
  PAYMENT: "결제",
  TRANSFER: "결통",
  RETURN: "반품",
  DC: "DC",
};

/** 「매입 합계」 쪽 구분(매입·매입후결제). 나머지는 「결제&반품&DC 합계」 쪽. */
export const isPurchaseBuyKind = (k: GpPurchaseLineKind): boolean => k === "PURCHASE" || k === "BUY_PAID";
/** 헤더 기본세율이 자동으로 붙는지 — 결제·결통은 이미 세금이 든 돈이라 안 붙는다(서버 takesDefaultTax). */
export const purchaseTakesDefaultTax = (k: GpPurchaseLineKind): boolean => k !== "PAYMENT" && k !== "TRANSFER";
/** 재고를 만들 수 있는 구분(서버 createsStock). */
export const purchaseCreatesStock = (k: GpPurchaseLineKind): boolean => isPurchaseBuyKind(k);

/** 요약 한 칸 — 순금중량과 금액을 같이 본다. */
export type GpPurchaseAmount = { pureGram: number; amount: number };

export type GpPurchaseSummary = {
  before: GpPurchaseAmount;
  /** 매입·매입후결제. */
  purchase: GpPurchaseAmount;
  /** 그 가운데 매입후결제 — 산 날 갚아 미결에 남지 않는 몫. */
  paidOnPurchase: GpPurchaseAmount;
  /** 결제·결통·반품·DC. */
  settled: GpPurchaseAmount;
  after: GpPurchaseAmount;
};

/** 매입관리 줄 목록 한 줄(GET /biz/gp/purchases/lines). */
export type GpPurchaseLineListRow = {
  lineId: string;
  purchaseId: string;
  purchaseNo: string;
  purchaseDate: string;
  supplierId: string;
  supplierName: string | null;
  lineNo: number;
  kind: GpPurchaseLineKind;
  note: string | null;
  purityCode: string | null;
  actualWeightG: number | null;
  hallmarkFactor: number | null;
  pureGram: number | null;
  quantity: number;
  unitPrice: number | null;
  supplyAmount: number;
  taxAmount: number;
  totalAmount: number;
};

export type GpPurchaseLineList = {
  rows: GpPurchaseLineListRow[];
  total: number;
  page: number;
  pageSize: number;
  sums: { purchase: GpPurchaseAmount; settled: GpPurchaseAmount; net: GpPurchaseAmount };
  /** 총 미결(to 까지, 매입처 거르개만 따름). 매입후결제는 0. */
  outstanding: GpPurchaseAmount;
};

export type GpPurchaseLine = {
  id: string;
  lineNo: number;
  kind: GpPurchaseLineKind;
  note: string | null;
  purityCode: string | null;
  purityCoefficient: number | null;
  actualWeightG: number | null;
  hallmarkFactor: number | null;
  pureGram: number | null;
  quantity: number;
  unitPrice: number | null;
  supplyAmount: number;
  taxRate: number | null;
  taxAmount: number;
  totalAmount: number;
  /** 이 라인에서 만들어진 재고 개체 수(0=아직 안 만듦). */
  itemCount: number;
};

export type GpPurchaseRow = {
  id: string;
  purchaseNo: string;
  purchaseDate: string;
  supplierId: string;
  supplierName: string | null;
  materialGroup: string | null;
  defaultHallmark: number | null;
  defaultTaxRate: number | null;
  memo: string | null;
  purchaseAmount: number;
  settledAmount: number;
  createdAt: string;
};

export type GpPurchaseDetail = GpPurchaseRow & {
  lines: GpPurchaseLine[];
  summary: GpPurchaseSummary;
};

export type GpPurchaseOutstanding = {
  supplierId: string;
  supplierName: string | null;
  outstanding: GpPurchaseAmount;
};

export type GpItem = {
  id: string;
  serial: string;
  externalBarcode: string | null;
  productName: string;
  gpProductId: string;
  category: GpCategory;
  metalType: GpMetalType;
  purityCode: string;
  weightG: number | null;
  pureGram: number | null;
  acquiredUnitCost: number | null;
  acquiredLaborFee: number | null;
  /** 모델의 소비자가(TAG가, §8.4) — 판매가 프리필. */
  tagPrice: number | null;
  /** 시세연동 TAG가 — 개체 실측 중량 기준. 중량·공임이 없으면 null. */
  linkedTagPrice: number | null;
  /** 화면이 실제로 보여줄 TAG가의 출처. */
  tagPriceSource: GpTagPriceSource;
  /** 계산에 쓰인 해리 — 상품값 ?? 재질기준. */
  effectiveHallmark: number;
  /** 매입구분(§9.3) — 사입/고금매입. NULL=구분 없음(도매 유래·과거). */
  acquireType: GpAcquireType | null;
  /** 모델 파생 스톤명(§9.1). */
  mainStoneName: string | null;
  subStoneName: string | null;
  supplierName: string | null;
  source: GpItemSource;
  status: GpItemStatus;
  receivedAt: string | null;
  soldAt: string | null;
  /** 매대(코드표 SHELF 코드), 미지정 null. */
  shelfCode: string | null;
};

export type GpItemGroup = {
  gpProductId: string;
  productName: string;
  category: GpCategory;
  metalType: GpMetalType;
  purityCode: string;
  count: number;
  weightSum: number;
  pureGramSum: number;
};

export type GpInventorySummary = {
  inStockCount: number;
  rentedCount: number;
  soldThisMonthCount: number;
  goldPureGramSum: number;
  silverPureGramSum: number;
  unconvertibleCount: number;
  /** 보유 금속가치 = 순금(순은) 총량 × 시세. 해리·공임·알값이 빠진 "갖고 있는 금속의 값". */
  goldValueKrw: number | null;
  silverValueKrw: number | null;
  metalValueKrw: number | null;
  goldSpotKrwPerGram: number | null;
  silverSpotKrwPerGram: number | null;
  spotAsOf: string | null;
};

export type GpItemListResponse = {
  items: GpItem[];
  groups: GpItemGroup[];
  /** 필터에 걸린 전체 개체 수 — 페이지 크기와 무관. */
  total: number;
  hasMore: boolean;
  summary: GpInventorySummary;
};

// ── 초기 재고 이관(CSV) ────────────────────────────────────────────

export type GpImportRowError = {
  /** CSV 행 번호(헤더=1) — 엑셀 행 번호와 같아서 매장이 바로 찾아간다. */
  line: number;
  column: string;
  message: string;
};

export type GpImportRowPreview = {
  line: number;
  productName: string;
  category: GpCategory;
  metalType: GpMetalType;
  purityCode: string;
  weightG: number | null;
  pureGram: number | null;
  acquiredUnitCost: number | null;
  acquiredLaborFee: number | null;
  tagPrice: number | null;
  supplierName: string | null;
  externalBarcode: string | null;
};

export type GpImportSummary = {
  newProducts: number;
  newSuppliers: number;
  goldPureGram: number;
  silverPureGram: number;
  unconvertibleCount: number;
  acquiredCostTotal: number;
};

export type GpImportResult = {
  fileName: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  errors: GpImportRowError[];
  preview: GpImportRowPreview[];
  summary: GpImportSummary;
  notices: string[];
  committed: boolean;
  importId: string | null;
  reportUrl: string | null;
};

/** 카다로그 xlsx 이관(골드펜 기본정보) 결과. */
export type GpCatalogImportRowError = {
  line: number;
  column: string;
  message: string;
};

export type GpCatalogImportRowPreview = {
  line: number;
  code: string | null;
  name: string;
  category: string;
  metalType: GpMetalType;
  purityCode: string;
  weightGram: number | null;
  laborFee: number | null;
  mainStoneFee: number | null;
  subStoneFee: number | null;
  supplierName: string | null;
  hasMemo: boolean;
};

export type GpCatalogImportSummary = {
  newProducts: number;
  newSuppliers: number;
  withMemo: number;
  withoutWeight: number;
  byPurity: Record<string, number>;
};

export type GpCatalogImportResult = {
  fileName: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  errors: GpCatalogImportRowError[];
  preview: GpCatalogImportRowPreview[];
  summary: GpCatalogImportSummary;
  notices: string[];
  committed: boolean;
  importId: string | null;
  reportUrl: string | null;
};

export type GpImportHistoryRow = {
  id: string;
  fileName: string;
  totalRows: number;
  createdItems: number;
  createdAt: string;
};

export type GpItemEvent = {
  eventType: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};

export type GpItemDetail = GpItem & { events: GpItemEvent[] };

export type GpProductLite = {
  id: string;
  name: string;
  category: GpCategory;
  metalType: GpMetalType;
  purityCode: string;
  defaultWeightGram: number | null;
};

export type GpSupplier = {
  id: string;
  name: string;
  type: "PURCHASE" | "REFERRER" | "ETC";
};

// ── 3차(§9) — 스톤·통계·고금 매입 ─────────────────────────────────

export type GpAcquireType = "NEW" | "USED_BUY";

export const GP_ACQUIRE_LABEL: Record<GpAcquireType, string> = {
  NEW: "사입",
  USED_BUY: "고금매입",
};

/** 스톤 사전 행(§9.1) — 골드펜 스톤관리 대응. */
export type GpStoneRow = {
  id: string;
  name: string;
  memo: string | null;
  isActive: boolean;
  productCount: number;
  /** 골드펜 스톤관리 칸 — 모델 스톤 줄에서 고르면 복사된다(11-20). */
  weightEachGram?: number | null;
  buyUnitPrice?: number | null;
  salePrices?: Array<number | null>;
};

/** 기간×차원 판매 집계 행(§9.2) — 반품 제외, COMPLETED 만. */
export type GpStatsSalesRow = {
  key: string;
  lineCount: number;
  pureGramSum: number;
  salesTotal: number;
  costTotal: number;
  marginTotal: number;
};

export type GpStatsSalesResponse = {
  saleCount: number;
  salesTotal: number;
  costTotal: number;
  marginTotal: number;
  purchaseTotal: number;
  rows: GpStatsSalesRow[];
};

export type GpStatsStaleItem = {
  serial: string;
  productName: string;
  metalType: GpMetalType;
  purityCode: string;
  weightG: number | null;
  pureGram: number | null;
  acquiredCost: number | null;
  receivedAt: string | null;
  daysInStock: number;
};

export type GpStatsStaleResponse = {
  days: number;
  items: GpStatsStaleItem[];
  /** 상한(500) 없는 전체 건수 — items 가 잘렸는지 화면이 알기 위함. 구 서버는 미제공. */
  total?: number;
  subtotals: {
    metalType: GpMetalType;
    purityCode: string;
    count: number;
    pureGramSum: number;
    costSum: number;
  }[];
};

// ── 2차(§8) — 카다로그·거래처·판매 내역·반품·재고조사 통계 ─────────────

export type GpSupplierType = "PURCHASE" | "SALES" | "REFERRER" | "ETC";

export const GP_SUPPLIER_TYPE_LABEL: Record<GpSupplierType, string> = {
  PURCHASE: "매입처",
  SALES: "판매처",
  REFERRER: "소개처",
  ETC: "기타",
};

/** 거래처 전체 행(§8.6) — 골드펜 등록 폼에서 추린 실무 필드. */
export type GpSupplierRow = {
  id: string;
  name: string;
  type: GpSupplierType;
  phone: string | null;
  fax: string | null;
  email: string | null;
  address: string | null;
  businessName: string | null;
  businessNo: string | null;
  ceoName: string | null;
  managerName: string | null;
  managerPhone: string | null;
  hallmarkFactor: number | null;
  orderLeadDays: number | null;
  memo: string | null;
  isActive: boolean;
  /** 골드펜 거래처 칸(4단계) — 도매 판매 전표 머리 기본값. */
  bizType: string | null;
  bizItem: string | null;
  dealType: "WEIGHT" | "PRICE" | null;
  laborGrade: number | null;
  vatRate: number | null;
  payLimitDays: number | null;
  defaultMaterial: string | null;
  applyPastSale: boolean;
};

/** 카다로그 목록 행(§8.4) — 카드 그리드의 축. */
export type GpCatalogProduct = {
  id: string;
  name: string;
  category: GpCategory;
  metalType: GpMetalType;
  purityCode: string;
  defaultWeightGram: number | null;
  defaultLaborFeeKrw: number | null;
  defaultTagPrice: number | null;
  /** 매장 품번(GD14-0001…). */
  code: string | null;
  /** 상품 단위 해리 덮어쓰기(비면 재질 기준). */
  hallmarkFactor: number | null;
  effectiveHallmark: number;
  linkedTagPrice: number | null;
  tagPriceSource: GpTagPriceSource;
  supplierId: string | null;
  supplierName: string | null;
  mainStoneId: string | null;
  mainStoneName: string | null;
  mainStoneFee: number | null;
  subStoneId: string | null;
  subStoneName: string | null;
  subStoneFee: number | null;
  /** 등록 순서(=노출 순서), 첫 장이 대표 사진. */
  imageKeys: string[];
  imageUrls: string[];
  /** 받아 쓴 본사 모델(없으면 매장만의 모델). */
  hqModelId: string | null;
  /** 본사 원장 사진 — 매장 사진 뒤에 붙여 보여 준다. */
  hqPhotoUrls: string[];
  memo: string | null;
  isActive: boolean;
  inStockCount: number;
};

/**
 * 카드·상세에 보여 줄 사진 — 매장이 올린 사진이 앞, 본사 사진이 뒤.
 * @param p 카다로그 모델
 * @returns 사진 URL 목록
 */
export function catalogPhotos(p: Pick<GpCatalogProduct, "imageUrls" | "hqPhotoUrls">): string[] {
  return [...p.imageUrls, ...(p.hqPhotoUrls ?? [])];
}

/** 순도·색상 줄(본사 사본). 공임은 매장 등급 값 하나만 온다(등급 없으면 null). */
export type GpVariant = {
  id: string;
  purityCode: string;
  color: string | null;
  weightGram: number | null;
  weightMinGram: number | null;
  weightMaxGram: number | null;
  laborFeeKrw: number | null;
};

/** 매장 모델의 순도·색상 줄. overridden = 매장이 고친 칸(본사 동기가 건드리지 않음). */
export type GpProductVariant = GpVariant & {
  hqVariantId: string | null;
  tagPrice: number | null;
  memo: string | null;
  isActive: boolean;
  overridden: Array<"weightGram" | "laborFeeKrw" | "tagPrice" | "memo">;
  inStockCount: number;
};

/** 본사 모델 목록 한 줄. */
export type GpHqModel = {
  hqModelId: string;
  modelNo: string;
  name: string;
  category: GpCategory | null;
  photoUrls: string[];
  variants: GpVariant[];
  adoptedProductId: string | null;
};

export type GpHqModelPage = {
  total: number;
  page: number;
  pageSize: number;
  rows: GpHqModel[];
  laborGradeSet: boolean;
};

/**
 * 줄 이름(「14K 옐로우골드」).
 * @param v 줄
 * @returns 화면 글자
 */
export function variantLabel(v: Pick<GpVariant, "purityCode" | "color">): string {
  return v.color ? `${v.purityCode} ${v.color}` : v.purityCode;
}

export type GpCatalogProductDetail = GpCatalogProduct & {
  rentedCount: number;
  soldCount: number;
  totalItemCount: number;
  createdAt: string;
  /** 골드펜 등록 칸(11-20). */
  makerNo?: string | null;
  setNo?: string | null;
  setKind?: string | null;
  priceMode?: "WEIGHT" | "UNIT";
  isPublic?: boolean;
  registeredOn?: string | null;
  laborRows?: GpLaborRow[];
  stones?: GpProductStone[];
};

/** 공임 줄(골드펜 기본·추가1·추가2). 추가 줄은 기본에 더하는 금액. */
export type GpLaborRow = {
  kind: "기본" | "추가1" | "추가2";
  color: string | null;
  buy: number | null;
  sale: Array<number | null>;
  note: string | null;
};

/** 모델 스톤 줄. legacy 면 줄 표가 비어 메인·보조 칸에서 만든 줄(옛 모델). */
export type GpProductStone = {
  stoneId: string;
  stoneName: string;
  isMain: boolean;
  countApplies: boolean;
  stoneCount: number;
  deduct: boolean;
  weightEachGram: number | null;
  buyUnitPrice: number | null;
  laborApplies: boolean;
  salePrices: Array<number | null>;
  note: string | null;
  legacy: boolean;
};

export type GpSaleLine = {
  id: string;
  gpItemId: string | null;
  serial: string | null;
  name: string;
  pureGram: number | null;
  salePrice: number;
  metalType: GpMetalType | null;
  purityCode: string | null;
  weightG: number | null;
  acquiredCost: number | null;
  returned: boolean;
  /** 도매 줄 값(4단계) — 소매 줄은 null. */
  wholesale?: GpWholesaleLineValues | null;
};

export type GpSaleReturn = {
  id: string;
  returnedAt: string;
  refundCash: number;
  refundTransfer: number;
  refundCard: number;
  memo: string | null;
};

export type GpSale = {
  id: string;
  saleNo: number;
  soldAt: string;
  status: "COMPLETED" | "CANCELED";
  totalAmount: number;
  cashAmount: number;
  transferAmount: number;
  cardAmount: number;
  buyerMemo: string | null;
  memo: string | null;
  /** 도매(4단계) — 소매·현금 판매는 RETAIL. */
  saleKind?: "RETAIL" | "WHOLESALE";
  supplierId?: string | null;
  supplierName?: string | null;
  tradedOn?: string | null;
  dealType?: "WEIGHT" | "PRICE" | null;
  haeri?: number | null;
  vatRate?: number | null;
  lines: GpSaleLine[];
  returns: GpSaleReturn[];
};

/** 기간 합계(§8.2) — COMPLETED 기준, 반품 라인 제외, 결제 합은 환불 차감 후. */
export type GpSalesPeriodSummary = {
  count: number;
  lineCount: number;
  salesTotal: number;
  cashTotal: number;
  transferTotal: number;
  cardTotal: number;
  costTotal: number;
  marginTotal: number;
};

export type GpSaleListResponse = {
  sales: GpSale[];
  /** 기간 전체 기준 — 목록이 페이지로 잘려도 이 숫자는 흔들리지 않는다. */
  summary: GpSalesPeriodSummary;
  total: number;
  hasMore: boolean;
};

/** 재질(순도)별 통계 한 줄 — 골드펜 재고조사 통계 2표 대응(§8.0 #4). */
export type GpStocktakeMaterialStat = {
  metalType: GpMetalType;
  purityCode: string;
  count: number;
  weightSum: number;
  pureGramSum: number;
  costSum: number;
};

/**
 * 화면에 찍을 TAG가 — 시세연동가가 서면 그것이 진짜 TAG가다.
 *
 * 카다로그 카드가 `defaultTagPrice` 만 읽어서, 시세연동으로만 값이 서는 모델은 가격 칸이 비고
 * 옛 고정가가 남은 모델은 시세가 움직여도 옛 값을 확정 가격처럼 보여줬다 — 같은 페이지의
 * 「표 보기」·재고 목록·판매 등록 프리필과 값이 갈렸다. 세 화면이 같은 판정을 쓰도록 한 곳에 모은다.
 */
export function displayTagPrice(p: {
  tagPriceSource?: "SPOT" | "FIXED" | "NONE" | null;
  linkedTagPrice?: number | null;
  defaultTagPrice?: number | null;
}): { value: number | null; badge: "시세" | "고정" | null } {
  if (p.tagPriceSource === "SPOT") return { value: p.linkedTagPrice ?? null, badge: "시세" };
  if (p.tagPriceSource === "FIXED") return { value: p.defaultTagPrice ?? null, badge: "고정" };
  return { value: null, badge: null };
}

export const GP_EVENT_LABEL: Record<string, string> = {
  RECEIVED: "도매 입고",
  DIRECT_REGISTERED: "직접등록",
  SOLD: "판매",
  SALE_CANCELED: "판매취소",
  RENTED: "대여",
  RENT_RETURNED: "대여반납",
  ADJUSTED_OUT: "조정출고",
  READJUSTED_IN: "재발견 입고",
  VOIDED: "무효처리",
  UPDATED: "정보 수정",
  LABEL_QUEUED: "라벨 인쇄",
  // 서버 GpItemEventType 과 짝을 맞춘다 — 라벨이 없으면 이력에 영문 코드가 그대로 찍힌다.
  IMPORTED: "이관 등록",
  PURCHASE_REGISTERED: "매입 전표 등록",
};

export const GP_CASH_TYPE_LABEL: Record<string, string> = {
  OPENING: "개시",
  SALE: "판매",
  SALE_CANCEL: "판매취소",
  MANUAL_IN: "수동입금",
  MANUAL_OUT: "수동출금",
  ADJUSTMENT: "조정",
  CUST_PAY: "고객수납",
  CUST_PAY_CANCEL: "고객환불",
  BUYBACK: "고금매입",
  BUYBACK_CANCEL: "고금매입취소",
};

export const GP_METAL_TYPE_ENTRY_LABEL: Record<string, string> = {
  OPENING: "개시",
  RECEIVE_WHOLESALE: "도매입고",
  RECEIVE_DIRECT: "직접입고",
  SALE_OUT: "판매출고",
  SALE_CANCEL_IN: "판매취소",
  STOCKTAKE_ADJUST: "재고조사 조정",
  MANUAL: "수동",
};

export function krw(value: number | null): string {
  if (value === null) return "—";
  return `${value.toLocaleString("ko-KR")}원`;
}

export function gram(value: number | null): string {
  if (value === null) return "—";
  return value.toLocaleString("ko-KR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}

/**
 * ISO 시각을 KST 「YYYY-MM-DD」 로. 날짜만 있는 칸(접수일·대여일)과 같은 모양으로 맞춘다.
 * @param iso ISO 시각 또는 null
 * @returns KST 날짜 글자, 값이 없으면 「—」
 */
export function kstDate(iso: string | null): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  return new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
}

/**
 * ISO 시각을 KST 「YYYY-MM-DD HH:mm」 으로.
 * @param iso ISO 시각 또는 null
 * @returns KST 표시 글자, 값이 없으면 「—」
 */
export function kstDateTime(iso: string | null): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const d = new Date(t + 9 * 3600_000).toISOString();
  return `${d.slice(0, 10)} ${d.slice(11, 16)}`;
}

/** 매장 직원(소매 1차) — 로그인 없는 이름표. 고객 담당자·판매자 드롭다운의 원천. */
export type GpStaffRow = {
  id: string;
  name: string;
  position: string | null;
  phone: string | null;
  memo: string | null;
  sortOrder: number;
  isActive: boolean;
};

/** 소매 고객 계약구분. */
export type GpContractType = "CONTRACT" | "PRE_CONTRACT" | "RESERVED" | "CANCELED";

export const GP_CONTRACT_TYPE_LABEL: Record<GpContractType, string> = {
  CONTRACT: "계약",
  PRE_CONTRACT: "가계약",
  RESERVED: "예약",
  CANCELED: "취소",
};

export type GpGender = "M" | "F";

/** 소매 고객 행 — 연락처는 가린 값만. 원문은 reveal API(감사 기록). */
export type GpCustomerRow = {
  id: string;
  registeredOn: string;
  contractType: GpContractType;
  consultPlace: string | null;
  visitRoute: string | null;
  grade: string | null;
  managerStaffId: string | null;
  managerName: string | null;
  subManagerStaffId: string | null;
  subManagerName: string | null;
  referrerId: string | null;
  referrerName: string | null;
  name: string;
  gender: GpGender | null;
  phoneMasked: string | null;
  birthday: string | null;
  birthdayLunar: boolean;
  hasEmail: boolean;
  spouseName: string | null;
  spouseGender: GpGender | null;
  spousePhoneMasked: string | null;
  spouseBirthday: string | null;
  spouseBirthdayLunar: boolean;
  spouseHasEmail: boolean;
  weddingAnniversary: string | null;
  hasAddress: boolean;
  memo: string | null;
  consentCollectAt: string;
  marketingConsent: boolean;
  deleteRequestedAt: string | null;
};

export type GpCustomerReveal = {
  phone: string | null;
  email: string | null;
  spousePhone: string | null;
  spouseEmail: string | null;
  address: string | null;
};

/** 소개자 행 — 소개건수는 고객 수로 계산된 값. */
export type GpReferrerRow = {
  id: string;
  code: string | null;
  name: string;
  gender: GpGender | null;
  phoneMasked: string | null;
  hasEmail: boolean;
  company: string | null;
  hasAddress: boolean;
  memo: string | null;
  isActive: boolean;
  referralCount: number;
};

export type GpReferrerReveal = {
  phone: string | null;
  email: string | null;
  address: string | null;
};

export type GpConsultMethod = "VISIT" | "PHONE" | "MESSAGE" | "ETC";

export const GP_CONSULT_METHOD_LABEL: Record<GpConsultMethod, string> = {
  VISIT: "방문",
  PHONE: "전화",
  MESSAGE: "문자·메신저",
  ETC: "기타",
};

export type GpConsultRow = {
  id: string;
  consultedAt: string;
  method: GpConsultMethod;
  place: string | null;
  item: string | null;
  customerId: string;
  customerName: string | null;
  staffId: string | null;
  staffName: string | null;
  content: string | null;
};

export type GpAppointmentStatus = "SCHEDULED" | "DONE" | "CANCELED" | "NO_SHOW";

export const GP_APPOINTMENT_STATUS_LABEL: Record<GpAppointmentStatus, string> = {
  SCHEDULED: "예약",
  DONE: "방문 완료",
  CANCELED: "취소",
  NO_SHOW: "노쇼",
};

export type GpAppointmentRow = {
  id: string;
  scheduledAt: string;
  status: GpAppointmentStatus;
  customerId: string;
  customerName: string | null;
  staffId: string | null;
  staffName: string | null;
  content: string | null;
};

export type GpAnniversaryKind = "BIRTHDAY" | "SPOUSE_BIRTHDAY" | "WEDDING";

export const GP_ANNIVERSARY_KIND_LABEL: Record<GpAnniversaryKind, string> = {
  BIRTHDAY: "생일",
  SPOUSE_BIRTHDAY: "배우자 생일",
  WEDDING: "결혼기념일",
};

export type GpAnniversary = {
  customerId: string;
  customerName: string;
  name: string;
  kind: GpAnniversaryKind;
  date: string;
  originalDate: string;
  lunar: boolean;
};

export type GpCalendar = {
  month: string;
  anniversaries: GpAnniversary[];
  appointments: GpAppointmentRow[];
};

/**
 * ISO 시각을 KST 「YYYY-MM-DD HH:mm」 으로.
 * @param iso ISO 시각
 * @returns KST 표시 글자
 */
export function kstYmdHm(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString();
  return `${d.slice(0, 10)} ${d.slice(11, 16)}`;
}

/**
 * datetime-local 입력값(KST 로 본다)을 +09:00 ISO 로.
 * @param local YYYY-MM-DDTHH:mm
 * @returns ISO 시각
 */
export function kstLocalToIso(local: string): string {
  return `${local}:00+09:00`;
}

/**
 * ISO 시각을 datetime-local 입력값(KST)으로.
 * @param iso ISO 시각
 * @returns YYYY-MM-DDTHH:mm
 */
export function isoToKstLocal(iso: string): string {
  return new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 16);
}

export type GpRetailStage = "RECEIVED" | "ORDERED" | "ARRIVED" | "DELIVERED" | "CANCELED";

/** 단계 이름은 11-18 추정(쥬얼리츠 캡처 글자 미확인) — 실제와 다르면 여기 글자만 고친다. */
export const GP_RETAIL_STAGE_LABEL: Record<GpRetailStage, string> = {
  RECEIVED: "접수",
  ORDERED: "발주",
  ARRIVED: "입고",
  DELIVERED: "출고",
  CANCELED: "취소",
};

export type GpRetailView = "all" | "due-order" | "due-in" | "due-visit" | "deleted";

export type GpRetailOrderLine = {
  lineId: string;
  orderId: string;
  orderNo: number;
  lineNo: number;
  stage: GpRetailStage;
  receivedOn: string;
  dueOrderOn: string | null;
  customerId: string;
  customerName: string | null;
  staffName: string | null;
  gpProductId: string | null;
  modelName: string | null;
  category: string | null;
  material: string | null;
  color: string | null;
  qty: number;
  stoneMain: string | null;
  stoneSub: string | null;
  size: string | null;
  memo: string | null;
  supplierId: string | null;
  supplierName: string | null;
  orderedOn: string | null;
  dueInOn: string | null;
  arrivedOn: string | null;
  visitOn: string | null;
  gpItemId: string | null;
  itemSerial: string | null;
  itemStatus: string | null;
  /** 모델 첫 사진(공개 주소) — 모델을 안 고른 줄은 null. */
  photoUrl: string | null;
  deletedAt: string | null;
  deleteReason: string | null;
  /** 주문 | 수리(5단계). */
  kind?: "ORDER" | "REPAIR";
};

/** 고금 매입 — 신분증 종류. 주민등록증은 번호를 받지 않고 발급일만. */
export type GpIdDocType = "RESIDENT_CARD" | "DRIVER_LICENSE" | "PASSPORT" | "ALIEN_CARD" | "ETC";
export const GP_ID_DOC_LABEL: Record<GpIdDocType, string> = {
  RESIDENT_CARD: "주민등록증",
  DRIVER_LICENSE: "운전면허증",
  PASSPORT: "여권",
  ALIEN_CARD: "외국인등록증",
  ETC: "기타",
};

export type GpAssayMethod = "STAMP" | "TOUCHSTONE" | "XRF" | "DENSITY" | "ETC";
export const GP_ASSAY_LABEL: Record<GpAssayMethod, string> = {
  STAMP: "각인",
  TOUCHSTONE: "시금석",
  XRF: "XRF",
  DENSITY: "비중",
  ETC: "기타",
};

/** 매입에 쓰는 순도(순도 미상은 값을 매길 수 없어 뺀다). */
export const GP_BUYBACK_PURITIES: Record<GpMetalType, string[]> = {
  GOLD: ["24K", "22K", "18K", "14K", "10K"],
  SILVER: ["999", "925", "900"],
};

export type GpBuybackLineRow = {
  lineNo: number;
  itemName: string;
  category: GpCategory;
  metal: GpMetalType;
  purityCode: string;
  weightG: number;
  netWeightG: number;
  assayMethod: GpAssayMethod;
  spotKrwPerGram: number;
  spotSource: "LIVE" | "MANUAL";
  purityFactor: number;
  deductPct: number;
  calcPrice: number;
  buyPrice: number;
  gpItemId: string;
  serial: string | null;
  itemStatus: GpItemStatus | null;
  memo: string | null;
};

/** 고금 매입 전표 한 장(가린 값). */
export type GpBuybackRow = {
  id: string;
  buybackNo: number;
  boughtOn: string;
  boughtAt: string;
  status: "COMPLETED" | "VOIDED";
  customerId: string | null;
  sellerName: string;
  sellerBirthDate: string | null;
  sellerPhoneMasked: string | null;
  hasAddress: boolean;
  idDocType: GpIdDocType;
  hasIdDocTail: boolean;
  idDocIssuedOn: string | null;
  idCheckedStaffId: string;
  idCheckedStaffName: string | null;
  noticeAckAt: string;
  minorFlag: boolean;
  guardianNote: string | null;
  suspiciousFlag: boolean;
  suspiciousMemo: string | null;
  totalAmount: number;
  cashAmount: number;
  transferAmount: number;
  exchangeAmount: number;
  taxMemo: string | null;
  memo: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  piiMaskedAt: string | null;
  lineCount: number;
  itemsSummary: string;
  lines?: GpBuybackLineRow[];
};

export type GpBuybackReveal = { phone: string | null; address: string | null; idDocTail: string | null };
export type GpBuybackLedgerRow = GpBuybackRow & GpBuybackReveal;

export type GpBuybackSpot = {
  goldKrwPerGram: number | null;
  silverKrwPerGram: number | null;
  asOf: string | null;
  factors: Record<string, number>;
};

/**
 * 매입가 계산값 — 서버(gp-buyback.util buybackCalcPrice)와 같은 식을 정수로: 순중량 × 계수 × 시세 × (1 − 공제율/100), 10원 미만 버림.
 * @returns 원, 재료가 모자라면 null
 */
export function buybackCalcPrice(netWeightG: number, factor: number | undefined, spot: number, deductPct: number): number | null {
  if (!factor || !(netWeightG > 0) || !(spot > 0) || deductPct < 0 || deductPct >= 100) return null;
  const mg = BigInt(Math.round(netWeightG * 1000));
  const f = BigInt(Math.round(factor * 10000));
  const keep = BigInt(10000 - Math.round(deductPct * 100));
  const won = (mg * f * BigInt(Math.round(spot)) * keep) / BigInt(100_000_000_000);
  return Number((won / BigInt(10)) * BigInt(10));
}

/** 기준일에 만 몇 살인지(서버 ageOn 과 같음). */
export function ageOn(birthDate: string, onDate: string): number {
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [y, m, d] = onDate.split("-").map(Number);
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) age -= 1;
  return age;
}

/** 오늘(KST) YYYY-MM-DD. */
export function kstToday(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}

/** 재고 하위 보기 한 줄(누적·삭제·반납, 3단계). 반납재고는 반납 이력마다 한 줄이라 rowKey 로 구분. */
export type GpStockLedgerRow = GpItem & { rowKey: string; eventAt: string | null; rentedAt: string | null };
export type GpStockLedgerResponse = {
  items: GpStockLedgerRow[];
  total: number;
  page: number;
  pageSize: number;
  byPurity: Array<{ purityCode: string; count: number; weightG: number; pureGram: number }>;
};

/** 매장 시세관리 한 줄(골드펜) — 금 g당 원, 앞시세 VAT 별도. */
export type GpSpotNotice = {
  id: string;
  notedOn: string;
  frontKrwPerGram: number;
  backKrwPerGram: number | null;
  memo: string | null;
  writerName: string;
  createdAt: string;
};

/** 도매 판매 줄 저장값(4단계) — 소매 줄은 null. */
export type GpWholesaleLineValues = {
  qty: number;
  purityPct: number | null;
  totalGram: number | null;
  stoneGram: number | null;
  goldGram: number | null;
  haeriApplied: number | null;
  pureGram: number;
  duePureGram: number;
  isUnitPriced: boolean;
  laborBase: number;
  laborExtra: number;
  laborCenter: number;
  laborSub: number;
  goldPricePerG: number | null;
  laborKrw: number;
  goldKrw: number;
  supplyKrw: number;
  vatKrw: number;
};

/** 미수현황 한 줄(거래처별, 저장 안 함 — 판매 − 결제·DC + 환불). */
export type GpReceivableRow = {
  supplierId: string;
  supplierName: string;
  managerName: string | null;
  phone: string | null;
  salePureGram: number;
  saleKrw: number;
  paidPureGram: number;
  paidKrw: number;
  refundPureGram: number;
  refundKrw: number;
  duePureGram: number;
  dueKrw: number;
  lastSaleOn: string | null;
  payLimitDays: number | null;
  overdue: boolean;
};

export type GpPartyPaymentKind = "PAYMENT" | "DC" | "REFUND";
export const GP_PARTY_PAYMENT_LABEL: Record<GpPartyPaymentKind, string> = { PAYMENT: "결제", DC: "DC", REFUND: "환불" };

/** 거래처 결제·DC·환불 한 줄. */
export type GpPartyPayment = {
  id: string;
  supplierId: string;
  supplierName: string;
  paidOn: string;
  kind: GpPartyPaymentKind;
  pureGram: number;
  krw: number;
  memo: string | null;
  saleId: string | null;
  canceledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
};

/** 도매 주문·수리 줄(5단계, 골드펜 주문관리·수리관리). */
export type GpOrderStage = "RECEIVED" | "ORDERED" | "ARRIVED" | "DELIVERED" | "CANCELED";
export const GP_ORDER_STAGE_LABEL: Record<GpOrderStage, string> = {
  RECEIVED: "접수",
  ORDERED: "발주",
  ARRIVED: "입고",
  DELIVERED: "출고",
  CANCELED: "취소",
};
export type GpOrderLine = {
  lineId: string;
  orderId: string;
  orderNo: number;
  lineNo: number;
  kind: "ORDER" | "REPAIR";
  stage: GpOrderStage;
  receivedOn: string;
  dueOutOn: string | null;
  grade: string | null;
  partyId: string;
  partyName: string;
  makerId: string | null;
  makerName: string | null;
  makerNo: string | null;
  gpProductId: string | null;
  modelName: string | null;
  photoUrl: string | null;
  material: string | null;
  color: string | null;
  stoneMain: string | null;
  stoneSub: string | null;
  size: string | null;
  qty: number;
  itemText: string | null;
  symptom: string | null;
  memo: string | null;
  orderedOn: string | null;
  arrivedOn: string | null;
  shippedOn: string | null;
  weightG: number | null;
  costKrw: number | null;
  gpItemId: string | null;
  itemSerial: string | null;
  itemStatus: string | null;
  readyMade: boolean;
  saleLineId: string | null;
  deletedAt: string | null;
  deleteReason: string | null;
};
export type GpInboundPartyRow = {
  kind: "ORDER" | "REPAIR";
  orderId: string;
  orderNo: number;
  arrivedOn: string | null;
  qty: number;
  partyId: string;
  partyName: string;
  managerName: string | null;
  managerPhone: string | null;
  ceoName: string | null;
  phone: string | null;
};

/** 대여 줄(6단계, 골드펜 대여관리). */
export type GpRentalLine = {
  lineId: string;
  rentalId: string;
  rentalNo: number;
  lineNo: number;
  rentedOn: string;
  partyId: string;
  partyName: string;
  itemId: string;
  serial: string;
  modelName: string;
  metalType: string;
  purityCode: string;
  weightG: number | null;
  pureGram: number | null;
  laborKrw: number | null;
  returnedOn: string | null;
  memo: string | null;
};
export type GpRentalStatusRow = {
  partyId: string;
  partyName: string;
  managerName: string | null;
  phone: string | null;
  count: number;
  pureGram: number;
  laborKrw: number;
  firstRentedOn: string;
  lastRentedOn: string;
};
