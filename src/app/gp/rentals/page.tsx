"use client";

import { RentalsList } from "@/components/gp/RentalsList";

/**
 * 대여관리(골드펜) — 지금 빌려 간 개체, 대여 등록·체크 반납.
 * @returns 대여관리 화면
 */
export default function GpRentalsPage() {
  return <RentalsList view="OPEN" />;
}
