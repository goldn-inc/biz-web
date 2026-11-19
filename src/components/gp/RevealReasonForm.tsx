"use client";

import { useId, useState } from "react";

/** 원문 보기 사유 예시 — 고금 매입 상세와 같은 목록. */
const REVEAL_REASONS = ["손님 문의 응대", "배송·연락", "장부 대조", "경찰·수사기관 조회"];

/**
 * 개인정보 원문 보기 전에 사유를 받는 줄. 사유는 열람 기록(감사)에 남는다.
 * @param busy 요청 중이면 보기 단추를 막는다
 * @param onSubmit 다듬은 사유로 원문 요청
 * @param onCancel 닫기
 * @returns 입력 칸·예시 목록·보기·닫기 단추
 */
export function RevealReasonForm({
  busy,
  onSubmit,
  onCancel,
}: {
  busy: boolean;
  onSubmit: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const listId = useId();

  const submit = () => {
    const r = reason.trim();
    if (r.length < 2) {
      setError("원문을 보는 사유를 적으세요(열람 기록에 남습니다).");
      return;
    }
    setError(null);
    onSubmit(r);
  };

  return (
    <form
      className="flex flex-wrap items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <input
        aria-label="원문 보기 사유"
        list={listId}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="사유(열람 기록에 남음)"
        maxLength={200}
        autoFocus
        className="h-7 px-2 rounded border border-line bg-white text-[12px] flex-1 min-w-[180px]"
      />
      <datalist id={listId}>
        {REVEAL_REASONS.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      <button type="submit" disabled={busy} className="h-7 px-2 rounded bg-primary text-white text-[12px] font-bold disabled:opacity-50">
        보기
      </button>
      <button type="button" onClick={onCancel} className="h-7 px-2 rounded border border-line text-[12px]">
        닫기
      </button>
      {error ? <div className="basis-full text-red-600 text-[12px]">{error}</div> : null}
    </form>
  );
}
