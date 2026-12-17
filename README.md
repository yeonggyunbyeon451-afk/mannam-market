# 우리 동네 아파트 실거래가 · 뉴스 · 모바일 명함 만들기

이 저장소를 복사하면 내 사무소 이름이 들어간 **페이지 3개**가 생기고, 매일 새벽 자동으로 새로워져요.

| 페이지 | 주소 | 내용 |
|---|---|---|
| 실거래가 | `https://내아이디.github.io/저장소이름/` | 우리 지역 아파트 실거래가·신고가, 지도, 단지별 시세 그래프 |
| 뉴스 | `…/news.html` | 우리 지역 재건축·분양·시세 뉴스 |
| 모바일 명함 | `…/card.html` | 오늘의 신고가가 매일 바뀌는 뒤집히는 명함 (전화·문자·카톡·연락처 저장) |

비용은 들지 않아요 (GitHub 무료 + 공공데이터포털 무료 키).

---

## 준비물 (처음 한 번)

1. **GitHub 아이디** — github.com 에서 가입
2. **공공데이터포털 인증키** — data.go.kr 로그인 → `국토교통부_아파트 매매 실거래가 상세 자료` 검색 → **활용신청** → 마이페이지에서 **일반 인증키(Decoding)** 복사
3. (선택) 로고 그림, 대표 사진

---

## 만드는 순서 (4단계)

### ① 내 저장소 만들기
👉 **[여기를 눌러 내 저장소 만들기](https://github.com/eprworks/market-template/generate)** (GitHub 로그인 필요)
또는 이 페이지 오른쪽 위 초록 **Code** 버튼 왼쪽의 **Use this template → Create a new repository**
- Repository name: 영어로 (예: `hong-market`)
- **Public** 선택 → **Create repository**

> 📷 캡처 자리: Use this template 버튼 / Public 선택 화면

### ② 설정 두 가지: 인증키 넣기 + Pages 켜기 (둘 다 꼭!)
내 저장소 위쪽 **Settings** 탭에서
1. **인증키 넣기**: 왼쪽 **Secrets and variables → Actions → New repository secret**
   - Name: `SERVICE_KEY` (그대로)
   - Secret: 공공데이터포털 인증키 붙여넣기 → **Add secret**
2. **Pages 켜기**: 왼쪽 **Pages** → Build and deployment 아래 **Source**를 **GitHub Actions** 로 바꾸기 (저장 버튼은 없어요. 그 아래 Configure 버튼은 누르지 않아요)
   - 이걸 빼먹으면 Actions에 빨간 ✕와 함께 `Get Pages site failed` 가 나와요

> 📷 캡처 자리: Secrets 화면 / Pages Source 화면

### ③ 설정 도우미로 config.json 만들기
**설정 도우미**: 강사님이 알려 준 주소를 열어요.
- 사무소 정보, 휴대폰, 카톡 오픈채팅 주소, 로고·사진, 색, 지역을 채우고
- 맨 아래 **config.json 받기**

### ④ 파일 올리기
내 저장소 첫 화면 → **Add file → Upload files**
- 받은 `config.json` 과 ③에서 고른 **로고·사진 파일**을 한꺼번에 끌어다 놓기
- 아래 **Commit changes**

끝! 로봇이 자동으로 시작해요. **처음에는 5~10분** 걸려요 (20년치 자료를 받아요).
**Actions** 탭에서 초록 ✔가 뜨면 위 주소 3개를 열어 보세요.

---

## 상가 전문이라면 (선택)
아파트 대신 상가·사무실·건물 매매 실거래가 페이지(…/shop.html)도 만들 수 있어요.
1. 공공데이터포털에서 **국토교통부_상업업무용 부동산 매매 실거래가 자료**도 활용신청 (인증키는 같은 키)
2. 설정 도우미 5번 아래 **상가 실거래가 페이지도 만들기**에 체크 → config.json 다시 받아 올리기
3. 다음 실행부터 상가 페이지가 생기고, 실거래가·뉴스·명함에 상가 바로가기가 붙어요

## 고치고 싶을 때
- 전화번호·색·지역을 바꾸려면: `내주소/setup.html` 을 열면 지금 설정이 채워진 채로 나와요 → 고치고 config.json 받기 → ④처럼 다시 올리기
- 예시가 궁금하면: `config.example.json` (반포·잠원 예시)을 보세요
- 사진만 바꾸려면: 같은 이름의 사진 파일을 다시 올리기
- 카톡 미리보기 그림을 직접 만든 것으로 쓰려면: `og.png`(실거래가), `og-news.png`(뉴스), `og-card.png`(명함), 1200×630 크기로 올리기
- 카톡에 예전 미리보기가 계속 보이면: 주소 끝에 `?v=2` 를 붙여서 보내기

## 잘 안 될 때
| 보이는 것 | 고치는 법 |
|---|---|
| Actions에 빨간 ✕, "SERVICE_KEY 가 없어요" | ②-1 다시 확인 (이름이 정확히 `SERVICE_KEY`) |
| "인증키가 등록되지 않았어요" | 활용신청 뒤 1~2시간 기다리기, Decoding 키인지 확인 |
| "최근 3년 거래가 0건" | 설정 도우미에서 지역을 다시 고르기 |
| Actions에 빨간 ✕, "Get Pages site failed" / "Not Found" | ②-2 Pages 켜기 → Actions 탭에서 실패한 실행 클릭 → **Re-run jobs** |
| 주소를 열면 404 | ②-2 Pages Source가 GitHub Actions 인지 확인 → Actions 탭에서 **Run workflow** |
| 바꾼 내용이 안 보임 | 1~2분 뒤 새로고침. 그래도 같으면 Actions 탭 → 실거래가·뉴스·명함 갱신 → **Run workflow** |

---

<sub>자료: 국토교통부 실거래가 공개시스템 · 구글 뉴스 · 지도 © OpenStreetMap · © 담백한경제이프로 All rights reserved.</sub>
