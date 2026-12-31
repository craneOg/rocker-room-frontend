# rockerroom 프론트엔드

밴드 동아리의 선곡 투표, 팀 편성, 합주 시간 조율, 공연 순서를 한곳에서 하는 서비스입니다.

- 서비스: https://www.rockerroom.kro.kr
- 백엔드: [craneOg/rocker-room-backend](https://github.com/craneOg/rocker-room-backend)
- 상태: 3인 팀에서 개발하고 있습니다.

## 주요 기능

- **동아리**: 가입 코드, 동아리 검색, 임원의 직접 추가로 가입하고 멤버와 파트를 관리합니다.
- **선곡**: 후보곡을 제안하고, 투표와 연주 가능 여부를 모아 곡을 정합니다.
- **팀과 세트리스트**: 팀 신청과 심사, 연주자 배정, 공연 순서를 정리합니다.
- **합주 일정**: 각자 가능한 시간을 입력하면 함께 모일 수 있는 시간을 보여 줍니다.
- **오디션**: 오디션을 열고 결과를 관리합니다.
- **서비스 관리**: 운영자가 동아리, 사용자, 감사 기록을 확인합니다.

## 기술 스택

React 19, TypeScript, Vite, React Router, TanStack Query, Vitest

UI는 [Montage](https://github.com/wanteddev/montage-web) 디자인 시스템을 사용합니다.

## 실행

Node.js 26 이상이 필요합니다.

```bash
npm ci
npm run dev
```

`/api` 요청은 `http://localhost:8080`의 백엔드로 전달됩니다.

백엔드 없이 화면을 보려면 모의 API로 실행합니다. 데이터는 메모리에만 저장되며, 아직 모의 API로 열리지 않는 화면이 있습니다.

```bash
npm run dev:mock
```

## 검사

CI와 같은 순서입니다.

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

## 폴더 구조

| 경로           | 내용                                                      |
| -------------- | --------------------------------------------------------- |
| `src/app`      | 라우팅, 공통 레이아웃, 접근 권한 확인                     |
| `src/features` | 기능별 화면과 API 호출                                    |
| `src/shared`   | 공통 API 클라이언트, 인증, UI, 스타일                     |
| `dev`          | 개발 서버용 모의 API                                      |
| `functions`    | `/api` 요청을 백엔드로 전달하는 Cloudflare Pages Function |

## 배포 구조

Cloudflare Pages에 배포합니다. 브라우저가 한 출처와만 통신하도록 `/api` 요청은 Pages Function을 거쳐 백엔드로 전달됩니다. Function에는 백엔드 주소를 담은 `API_ORIGIN` 변수가 필요합니다.
