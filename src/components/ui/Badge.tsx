import { ReactNode } from "react";

export type BadgeTone = "amber" | "green" | "red" | "violet" | "blue" | "slate" | "primary";

const TONE_CLASS: Record<BadgeTone, string> = {
  amber: "text-warn bg-warn/10 border-warn/25",
  green: "text-ok bg-ok/10 border-ok/25",
  red: "text-danger bg-danger/10 border-danger/25",
  violet: "text-body bg-surface border-line-strong",
  blue: "text-primary bg-primary/5 border-primary/25",
  slate: "text-caption bg-surface border-line",
  primary: "text-primary bg-primary/5 border-primary/25",
};

type BadgeProps = {
  tone: BadgeTone;
  children: ReactNode;
  className?: string;
};

/**
 * 상태 뱃지 — tone 매핑: amber(대기/경고) green(성공/완료) red(에러/노쇼)
 * violet(대기목록/재방문) blue(정보/특금법/확인됨) slate(중립/대기중) primary(등급/강조)
 */
export function Badge({ tone, children, className = "" }: BadgeProps) {
  return (
    <span
      className={`inline-block text-[11px] font-semibold rounded px-2 py-0.5 border whitespace-nowrap ${TONE_CLASS[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
