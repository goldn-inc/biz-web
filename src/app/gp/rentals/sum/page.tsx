"use client";

import { RentalsList } from "@/components/gp/RentalsList";

/**
 * 누적대여(골드펜) — 기간 안의 모든 대여 줄(반납 포함).
 * @returns 누적대여 화면
 */
export default function GpRentalsSumPage() {
  return <RentalsList view="ALL" />;
}
