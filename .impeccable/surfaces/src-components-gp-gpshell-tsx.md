---
version: 1
slug: "src-components-gp-gpshell-tsx"
primary_target: "src/components/gp/GpShell.tsx"
related_targets: []
---

# biz-web 매장 프로그램 셸과 업무 화면

Scope: biz-web 전체(로그인 뒤 GpShell 안의 모든 화면: GP 업무 화면 + 본사 도매·금은마켓 앱 화면). Mode: Operate.
Audience: 판매점 사장·직원, 카운터 PC 하루 종일 + 사장 휴대폰 가끔. Task: 재고·판매·매입·시재·고객·주문 처리, 본사 주문.
Constraints: 골드펜 메뉴 이름·순서·격자 칸 유지, 구형 PC(1366×768)·휴대폰 폭에서 숫자 안 잘림, 개인정보 기본 가림.

## Direction contract

THESIS: 화면이 아니라 칸으로 일한다. 업계 표준 관리 화면을 제대로 만들되, 둥근 카드 더미 대신 칸 선이 보이는 격자 표와 서식형 등록 창이 화면의 뼈대다. 대시보드 카드 모음이라는 업계 기본 배치는 거부한다.
OWN-WORLD: 흰 작업면과 아주 옅은 회청 바탕, 진한 먹 글자, 강조색은 파랑 하나(선택·주 버튼·현재 메뉴). 상태 색은 뜻 고정(초록 정상, 호박 주의, 빨강 위험). 모서리 작게(4~6px), 그림자 거의 없음, 1px 칸 선. 숫자는 고정폭 숫자, 오른쪽 정렬.
STORY: 매장 직원은 로그인하자마자 오늘 할 목록(재고·주문)을 보고, 거르고, 줄을 골라 처리한다. 본사 주문·앱 예약은 같은 메뉴의 방으로 찾는다.
FIRST VIEWPORT: 왼쪽 224px 흰 메뉴(골드펜 묶음 순서, 현재 항목 파랑 바탕), 위 52px 머리줄(매장명·도매/소매 전환·오늘 시세·로그아웃), 본문 맨 위 화면 제목과 건수·주 버튼, 그 아래 거르개 한 줄, 그 아래 칸 격자 표가 남은 높이를 채우고 합계 줄이 바닥에 붙는다. 휴대폰 폭에서는 메뉴가 서랍으로 접힌다.
FORM: canon(사용자가 고른 업계 표준, 두 번째 굴림 뒤), seed:662dc6e286ccb53f
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
