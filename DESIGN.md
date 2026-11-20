---
name: biz-web 매장 프로그램
description: 골드펜을 대신하는 금은방 매장 프로그램. 칸 선이 보이는 격자 표와 서식형 등록 창으로 일한다.
colors:
  primary: "#2257d6"
  primary-light: "#3a6fe0"
  ground: "#f4f6f9"
  surface: "#f6f8fb"
  white: "#ffffff"
  line: "#e1e5eb"
  line-strong: "#c9d0da"
  grid-head: "#f1f4f8"
  grid-head-ink: "#3f4a5a"
  grid-cell-line: "#e9edf2"
  row-hover: "#f3f7ff"
  ink: "#111827"
  body: "#374151"
  caption: "#5f6b7a"
  ok: "#0f7b3c"
  warn: "#9a5a00"
  danger: "#c4302b"
typography:
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Apple SD Gothic Neo, Noto Sans KR, Malgun Gothic, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "-0.025em"
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Apple SD Gothic Neo, Noto Sans KR, Malgun Gothic, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Apple SD Gothic Neo, Noto Sans KR, Malgun Gothic, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Apple SD Gothic Neo, Noto Sans KR, Malgun Gothic, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.4
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Apple SD Gothic Neo, Noto Sans KR, Malgun Gothic, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  sm: "0.225rem"
  md: "0.3rem"
  lg: "0.375rem"
spacing:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.white}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.primary-light}"
  button-secondary:
    backgroundColor: "{colors.white}"
    textColor: "{colors.body}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "{colors.surface}"
  button-row:
    height: "32px"
    padding: "0 12px"
    rounded: "{rounded.md}"
  filter-chip:
    backgroundColor: "{colors.white}"
    textColor: "{colors.body}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "32px"
  filter-chip-active:
    textColor: "{colors.primary}"
  nav-item:
    textColor: "{colors.body}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "32px"
  nav-item-active:
    textColor: "{colors.primary}"
  input:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 8px"
    height: "32px"
  voucher-label:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.caption}"
    width: "92px"
    padding: "8px 12px"
  panel:
    backgroundColor: "{colors.white}"
    rounded: "{rounded.md}"
  panel-head:
    backgroundColor: "{colors.surface}"
    typography: "{typography.title}"
    height: "44px"
    padding: "0 16px"
  grid-head-cell:
    backgroundColor: "{colors.grid-head}"
    textColor: "{colors.grid-head-ink}"
    typography: "{typography.label}"
    padding: "6px 8px"
  sumbar:
    backgroundColor: "{colors.surface}"
    typography: "{typography.label}"
    padding: "6px 16px"
  shell-header:
    backgroundColor: "{colors.white}"
    height: "52px"
  shell-sidebar:
    backgroundColor: "{colors.white}"
    width: "224px"
---

# Design System: biz-web 매장 프로그램

## Overview

**Creative North Star: "줄 친 장부(The Ruled Ledger)"**

이 시스템은 화면이 아니라 칸으로 일한다. 매장 카운터 PC 에 하루 종일 켜 두는 업무 도구라서, 뼈대는 둥근 카드 더미가 아니라 1px 칸 선이 보이는 격자 표와 거래명세서처럼 생긴 등록 창이다. 흰 작업면이 아주 옅은 회청 바탕 위에 놓이고, 글자는 진한 먹색, 강조는 파랑 하나뿐이다. 업계 표준 관리 화면(Shopify 관리자, 토스플레이스, Odoo 수준)을 제대로 만든 것에 골드펜의 칸 격자를 더한 형태다.

밀도는 높다. 본문 글자 13px, 칸 높이 32px, 표 칸 안쪽 여백 6px·8px 로, 1366×768 구형 PC 에서도 넓은 재고 표가 읽혀야 한다. 화면 구조는 늘 같다: 위에 화면 제목과 건수·주 버튼, 그 아래 거르개 한 줄, 그 아래 남은 높이를 채우는 칸 격자 표, 바닥에 붙은 합계 줄. 정보 구조(메뉴 이름·순서·격자 칸)는 골드펜과 같게 두고 모양만 새로 만든다.

꾸밈은 적다. 그림자는 거의 없고 깊이는 선과 바탕 단차로 나타낸다. 페이지 이동에 전환 연출이 없고 누르면 바로 바뀐다. 움직임은 눌림 피드백(살짝 작아짐)과 색 전환뿐이다. 대시보드 카드 모음이라는 업계 기본 배치는 거부한다.

**Key Characteristics:**
- 칸 선이 보이는 격자 표가 모든 목록의 뼈대, 머리는 옅은 회청 바탕
- 강조색 파랑 하나(선택·주 버튼·현재 메뉴·포커스)
- 상태 색은 뜻 고정: 초록 정상, 호박 주의, 빨강 위험
- 숫자는 고정폭 숫자, 오른쪽 정렬
- 모서리 작게(약 4~6px), 그림자 거의 없음
- 13px 본문의 촘촘한 밀도, 구형 PC 와 휴대폰 폭에서 숫자가 잘리지 않음

## Colors

흰 작업면과 회청 바탕 두 겹 위에 먹색 글자, 그리고 파랑 하나. 나머지 색은 모두 뜻을 나르는 상태 색이다.

### Primary
- **장부 파랑(Ledger Blue)** (`primary`): 주 버튼 바탕, 현재 메뉴와 고른 거르개·단계·탭의 글자색, 포커스 테(2px), 입력 커서. 고른 상태의 바탕은 이 색을 10% 로 깐다(`primary/10`), 강조 테두리는 25~50%. 선택 글자 바탕은 18%.
- **밝은 장부 파랑** (`primary-light`): 주 버튼의 마우스 올림 상태에만.

### Neutral
- **회청 바탕(Ground)** (`ground`): 앱 전체 뒤 바탕. 흰 작업면이 이 위에 놓인다.
- **옅은 칸 바탕(Surface)** (`surface`): 칸 이름 칸(등록 창 머리), 판 머리줄, 합계 줄, 보조 버튼·메뉴의 마우스 올림.
- **흰 작업면(White)** (`white`): 머리줄, 메뉴, 표, 판, 입력, 보조 버튼.
- **칸 선(Line)** (`line`): 모든 1px 테두리와 구분선, 표 머리 칸 선, 합계 줄 위 선.
- **진한 칸 선(Line Strong)** (`line-strong`): 단계 표시줄의 꺾쇠처럼 선보다 한 단 진해야 할 때.
- **표 머리 바탕 / 표 머리 글자** (`grid-head`, `grid-head-ink`): 모든 표의 머리와 바닥 합계 칸.
- **표 칸 선** (`grid-cell-line`): 표 본문 칸 선. 머리 선보다 한 단 옅다.
- **줄 올림 바탕** (`row-hover`): 표 줄에 마우스를 올렸을 때 그 줄 칸 전체.
- **먹(Ink)** (`ink`): 제목, 숫자, 주요 값.
- **본문 먹(Body)** (`body`): 메뉴 항목, 보조 버튼 글자, 일반 본문.
- **설명 회색(Caption)** (`caption`): 칸 이름, 건수, 메뉴 묶음 이름, 단위, 보조 설명.

### Status
- **정상 초록** (`ok`), **주의 호박** (`warn`), **위험 빨강** (`danger`): 숫자 강조(예약 대기 수는 호박, 확정 수는 초록), 받음 표시, 오류 문구. 뜻이 있을 때만 쓴다.

### Named Rules
**The One Blue Rule.** 강조색은 파랑 하나다. 선택·주 버튼·현재 메뉴·포커스에만 쓰고, 두 번째 강조색(예전 주황 #ea580c 같은)이나 다른 파랑을 들이지 않는다.

**The Fixed Meaning Rule.** 초록은 정상, 호박은 주의, 빨강은 위험이다. 상태 색을 장식이나 구분용 색으로 쓰지 않는다.

## Typography

**Body Font:** 시스템 한글 글꼴 묶음(-apple-system, Segoe UI, Apple SD Gothic Neo, Noto Sans KR, Malgun Gothic)
**Label/Mono Font:** 시리얼·개체 스캔 칸만 시스템 고정폭 글꼴

**Character:** 운영체제 기본 한글 글꼴 하나로 모든 층을 만든다. 구형 매장 PC 에서 바로 뜨고, 위계는 크기와 굵기 두 가지로만 나눈다.

### Hierarchy
- **Headline** (700, 20px, 자간 -0.025em): 화면 제목 하나. 제목 옆에 건수·기준(설명 회색 12~13px), 오른쪽 끝에 주 버튼.
- **Title** (600, 14px): 판 머리줄 제목, 상세 창 제목.
- **Body** (400, 13px): 셸 전체 기본 크기. 메뉴 항목, 표 본문, 입력, 버튼 글자.
- **Label** (600, 12px): 표 머리, 칸 이름(등록 창 머리는 500), 거르개·단계 버튼, 합계 줄, 머리줄 시세.
- **Caption** (600, 11px): 메뉴 묶음 이름, 뱃지.

### Named Rules
**The Tabular Figures Rule.** 표 안의 모든 칸은 고정폭 숫자다. 금액·중량·수량 칸은 오른쪽 정렬하고, 머리줄 시세와 건수도 고정폭 숫자로 쓴다.

**The Two Weights Rule.** 굵기는 400·500·600·700 까지만 쓴다. 제목은 700, 강조 칸과 고른 상태는 600. 800(extrabold)은 쓰지 않는다.

## Layout

화면은 셸 한 틀 안에서 열린다. 위 52px 흰 머리줄(매장명·도매/소매 전환·오늘 시세·로그아웃), 왼쪽 224px 흰 메뉴(골드펜 묶음 순서, 묶음 이름 아래 32px 항목), 나머지가 본문이다. 셸은 화면 높이 전체(`100dvh`)를 쓰고, 본문은 바깥이 아니라 안쪽 표 영역이 스크롤한다.

목록 화면의 세로 순서는 고정이다: 흰 머리 띠(안쪽 여백 16px, 제목 줄 아래 8px 띄워 거르개 한 줄) → 남은 높이를 채우는 표(머리 줄은 위에 붙어 따라오고, 줄 구분은 1px 선) → 바닥에 붙은 합계 줄(옅은 칸 바탕, 위 1px 선). 등록 창은 머리 칸 상자(칸 이름 92px + 값) 아래 여러 줄 전표 표, 바닥에 결제 줄이다.

간격 리듬은 4·6·8·12·16px 다. 버튼 사이 6px, 칸 안쪽 8px, 판 사이 16px.

반응: 1024px 이상에서 메뉴가 늘 보이고, 그 아래에서는 머리줄 왼쪽 메뉴 버튼으로 여는 서랍(폭 18rem, 최대 85vw)이 된다. 768px 아래에서 머리줄 시세가 숨는다. 등록 창 머리 칸은 1열 → 768px 에서 2열 → 1280px 에서 3열. 표가 화면보다 넓으면 옆으로 스크롤하고, 남은 쪽 가장자리에 옅은 그림자가 떠서 옆에 더 있음을 알린다. 합계·결제 줄은 좁으면 줄을 바꿔 넘기되 칸 하나는 끊지 않는다.

### Named Rules
**The Fill-the-Height Rule.** 표가 남은 높이를 채우고 합계 줄은 바닥에 붙는다. 페이지 전체가 스크롤하지 않고 표 영역만 스크롤한다.

**The Unbroken Number Rule.** 좁은 화면에서도 숫자 칸은 끊기지 않는다. 줄을 바꾸거나 옆으로 스크롤하게 하지, 숫자를 자르거나 줄이지 않는다.

## Elevation & Depth

평평한 시스템이다. 깊이는 1px 칸 선과 두 겹 바탕(회청 바탕 위 흰 작업면, 머리 칸은 옅은 칸 바탕)으로 나타낸다. 그림자는 위에 떠서 움직이는 층과 정보를 알리는 곳에만 있다.

### Shadow Vocabulary
- **서랍 그림자** (`box-shadow: 4px 0 16px rgb(17 24 39 / 0.12)`): 좁은 화면의 메뉴 서랍. 뒤는 먹 20% 덮개.
- **머리 줄 선** (`box-shadow: 0 1px 0 0 var(--color-line)`): 표 머리가 위에 붙어 따라올 때 아래 선을 잃지 않게.
- **스크롤 가장자리** (12px 방사 그림자, 먹 16%): 넓은 표의 남은 쪽 가장자리. 끝까지 밀면 사라진다.

### Named Rules
**The Hairline Depth Rule.** 쉬는 상태의 판·표·버튼에는 그림자가 없다. 깊이가 필요하면 1px 선이나 바탕 단차를 먼저 쓴다.

## Shapes

모서리는 작다. 버튼·입력·거르개·메뉴 항목·판·등록 창 머리 상자는 4.8px(`rounded.md`), 뱃지와 작은 꼬리표는 약 3.6px(`rounded.sm`), 카다로그 사진 카드는 6px(`rounded.lg`)이다. 등록 창 머리 상자와 단계 표시줄은 겉 테두리 하나에 안쪽을 1px 선으로 나눈 붙은 칸 덩어리다. 머리줄 도매/소매 전환은 흰 테두리 틀 안에 작은 칸이 들어간 분절 단추다.

### Named Rules
**The Small Corner Rule.** 모서리는 6px 를 넘지 않는다. 알약 모양 단추나 크게 둥근 카드는 쓰지 않는다.

## Components

### Buttons
일하는 단추. 꾸밈 없이 납작하고, 눌릴 때 살짝 작아진다(97%, 0.14초).
- **Shape:** 작은 모서리(4.8px)
- **Primary:** 장부 파랑 바탕, 흰 글자 13px 600. 기본 높이 36px·좌우 16px, 목록 머리 띠처럼 촘촘한 줄 안에서는 32px·좌우 12px.
- **Hover / Focus:** 마우스 올림은 밝은 장부 파랑, 포커스는 파랑 2px 테(1px 띄움). 비활성은 회색 바탕·회색 글자.
- **Secondary:** 흰 바탕, 1px 칸 선, 본문 먹 글자. 마우스 올림은 옅은 칸 바탕. 새로고침·로그아웃·보조 동작.

### Chips (거르개)
- **Style:** 32px 높이, 흰 바탕, 1px 칸 선, 12px 글자. 거르개 줄에는 선택 상자도 같은 32px·흰 바탕·칸 선으로 나란히 선다.
- **State:** 고르면 파랑 10% 바탕·파랑 글자 600·파랑 40% 테두리. 마우스 올림으로 들썩이지 않는다(줄 전체가 흔들려 보이므로 눌림만).

### Cards / Containers (판)
- **Corner Style:** 4.8px
- **Background:** 흰 작업면, 머리줄(44px)은 옅은 칸 바탕에 14px 600 제목, 옆에 설명 회색 숫자, 오른쪽 끝 파랑 "전체보기".
- **Shadow Strategy:** 없음(Elevation 참조)
- **Border:** 1px 칸 선, 줄 목록은 줄마다 위 1px 선
- **Internal Padding:** 줄 안쪽 16px·10px. 판은 업무 목록을 대신하지 않는다. 앱 현황처럼 여러 출처를 한 화면에 모을 때만 쓴다.

### Inputs / Fields
- **Style:** 32px 높이, 흰 바탕, 1px 칸 선, 4.8px 모서리, 좌우 8px. 숫자 입력은 오른쪽 정렬·고정폭 숫자.
- **Focus:** 파랑 2px 테(0 띄움), 커서도 파랑. 개체 스캔 칸처럼 화면의 첫 입력은 36px·파랑 50% 테두리·고정폭 14px 로 미리 드러낸다.

### Navigation
- **Style:** 224px 흰 메뉴, 오른쪽 1px 칸 선. 묶음 이름 11px 600 설명 회색, 항목은 32px 높이·13px 본문 먹·좌우 12px·4.8px 모서리.
- **States:** 현재 항목은 파랑 10% 바탕·파랑 글자 600, 마우스 올림은 옅은 칸 바탕·먹 글자. 가장 긴 주소가 맞는 항목 하나만 켜진다. 준비 중 항목은 설명 회색에 작은 테두리 꼬리표.
- **Mobile:** 1024px 아래에서 서랍으로 접힌다(Layout 참조).

### 칸 격자 표 (Signature)
모든 업무 목록과 전표의 뼈대. 본문 안의 모든 표가 한 규칙을 공유하고 화면마다 따로 칠하지 않는다. 칸이 겹쳐 붙고(collapse), 머리 칸은 표 머리 바탕·표 머리 글자 12px 600·1px 칸 선, 본문 칸은 표 칸 선, 칸 안쪽 6px·8px, 숫자 칸 오른쪽 정렬. 줄에 마우스를 올리면 줄 올림 바탕, 고른 줄은 파랑 5% 바탕. 바닥 합계 칸은 머리와 같은 바탕에 700.

### 등록 창 머리 칸 상자 (Signature)
거래명세서 머리처럼, 칸 이름(92px, 옅은 칸 바탕, 12px 500 설명 회색, 오른쪽 1px 선)과 값이 짝을 이룬 칸들을 1px 틈으로 붙인 상자. 칸은 한 칸·두 칸·한 줄 전체 폭을 고를 수 있다. 그 아래 여러 줄 전표 표, 바닥에 결제 줄이 붙는다.

### 단계 표시줄 (Signature)
주문 흐름(접수 › 발주 › 입고 › 출고)을 한 테두리 안에 꺾쇠(진한 칸 선)로 이어 그린 32px 단추 줄. 맨 앞 "전체"는 오른쪽 1px 선으로 떨어지고, 흐름 밖 단계(취소 등)는 따로 떨어진 테두리 단추다. 고른 단계는 파랑 10% 바탕·파랑 글자.

### 합계 줄 (Signature)
목록과 등록 창의 바닥에 붙는 줄. 옅은 칸 바탕, 위 1px 칸 선, 12px, 칸 사이 16px. 좁으면 줄을 바꿔 넘기고 칸 하나는 끊지 않는다. 오른쪽 끝에 가장 중요한 합계(금액)를 먹 굵게.

### 카다로그 사진 카드
사진이 주인공인 본사 모델 목록에서만 쓰는 썸네일 격자(최소 220px 칸, 12px 간격). 6px 모서리·1px 칸 선, 176px 사진 칸(옅은 칸 바탕, 사진은 잘리지 않게 맞춤), 아래에 품번·품명·순도/색 줄(고정폭 숫자). 받은 모델은 사진 왼쪽 위에 정상 초록 꼬리표.

## Do's and Don'ts

### Do:
- **Do** 목록은 칸 선이 보이는 격자 표로 만들고, 표 모양은 공용 규칙에 맡긴다(화면에서 표 머리·칸 선 색을 따로 칠하지 않는다).
- **Do** 목록 화면을 제목 줄(제목·건수·주 버튼) → 거르개 한 줄 → 남은 높이를 채우는 표 → 바닥 합계 줄 순서로 짓는다.
- **Do** 등록 화면은 머리 칸 상자 + 여러 줄 전표 + 바닥 결제 줄로 짓는다.
- **Do** 금액·중량·수량은 고정폭 숫자로 오른쪽 정렬한다.
- **Do** 고른 상태는 파랑 10% 바탕 + 파랑 글자 600 한 가지 표현으로 통일한다(메뉴·거르개·단계·탭).
- **Do** 촘촘한 줄 안의 조작 요소는 32px 높이로 맞춘다.

### Don't:
- **Don't** 업무 데이터를 둥근 카드 더미나 대시보드 카드 모음으로 깔지 않는다. 사진이 주인공인 카다로그만 썸네일 격자를 쓴다.
- **Don't** 두 번째 강조색을 들이지 않는다. 예전 주황(#ea580c)은 묶인 값이 아니다.
- **Don't** 상태 색(초록·호박·빨강)을 장식에 쓰지 않는다.
- **Don't** 800 굵기나 15px 굵은 화면 제목처럼 위계 밖 크기·굵기를 새로 만들지 않는다.
- **Don't** 페이지 이동에 전환 연출을 넣지 않는다. 누르면 바로 바뀐다.
- **Don't** 거르개 칩에 마우스 올림 들썩임을 넣지 않는다.
- **Don't** 쉬는 상태의 판·표·버튼에 그림자를 주지 않는다.
