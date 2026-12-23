# SketchNote ✏️

손글씨 필기 앱 — **Sketch 시리즈**(SketchPDF · SketchScan · SketchDoc · …) 중 하나.
Claude 톤의 **베이지 · 화이트 · 오렌지** 디자인, 쓰기 편한 UI가 최우선이고, 보통 유료인 기능을 **전부 무료**로 풀었습니다.

| 플랫폼 | 결과물 | 만드는 방법 |
|---|---|---|
| iPhone / iPad | TestFlight 앱 | GitHub Actions → `TestFlight` 워크플로 (Expo/EAS 안 씀) |
| Windows | `SketchNote-Setup-x.y.z.exe` | GitHub Actions → `Desktop and SketchTool` 워크플로 |
| macOS | `SketchNote-x.y.z.pkg` (Apple Silicon + Intel 통합) | 같은 워크플로 |
| SketchTools | `SketchNote-SketchTool-x.y.z.zip` | 같은 워크플로 (`sketchtool.json` 매니페스트 포함) |

## 무료로 푼 기능

무제한 노트·페이지 · 펜/연필/마커/형광펜(압력 감지, Apple Pencil 지원) · 12색 + 직접 고르기 · 지우개(획 단위) · **올가미 선택**(이동·확대·복제·색 변경·삭제) · **꾹 눌러 도형 맞추기**(선·원·사각형) · 도형/화살표 · 텍스트 · 사진 넣기 · 5가지 종이(줄/무지/격자/점/코넬) · 실행 취소/다시 실행 · 핀치 줌 · **PDF / PNG / SVG 내보내기** · **한글 문서(HWP·HWPX) 불러와서 위에 필기** · **사진 위에 필기** · **최근 작업**(편집한 노트가 최신순으로 모두 나오고, 마지막에 보던 쪽부터 이어서) · `.sketchnote` 백업/가져오기 · 한국어/English · 광고·구독·로그인 없음, 데이터는 기기 안에만 저장됩니다.

**아직 없는 것** (솔직히): 필기 → 텍스트 변환(OCR), 기존 PDF 위에 필기, 클라우드 동기화. PDF는 [SketchPDF](https://github.com/BraveKoon/SketchPDF)가 맡는 영역이라 일부러 뺐습니다.

## 사용 팁
- **Apple Pencil**: 펜을 한 번 쓰면 손가락은 자동으로 화면 이동/확대가 됩니다 (설정에서 바꿀 수 있음). 손가락 두 개는 언제나 확대/이동.
- **도형 맞추기**: 선·원·사각형을 그리고 펜을 멈추고 있다가 떼면 반듯하게 다듬어집니다.
- **올가미**: 감싸서 선택 → 안쪽을 끌어 이동, 오른쪽 아래 동그라미를 끌어 크기 조절.
- 데스크톱: 휠 = 스크롤, `Ctrl/⌘ + 휠` = 확대, `Space`+드래그 = 이동, `Ctrl/⌘+Z` = 실행 취소.

## 개발

```bash
npm install
npm run dev          # 브라우저에서 개발 서버
npm test             # 단위 테스트 (vitest)
npm run typecheck
npm run build        # dist/ (iOS·데스크톱·SketchTool이 모두 이 결과물을 씀)
npm run desktop      # Electron으로 실행
npm run pack:tool    # dist-tool/sketchnote/ (SketchTools 모듈)
```

구조: `src/` 웹 앱(TypeScript, 프레임워크 없음) · `electron/` 데스크톱 셸 · `ios/` Capacitor가 만든 Xcode 프로젝트 · `.github/workflows/` 빌드 · `docs/` 배포 가이드.

## 배포 가이드
- iOS/TestFlight: [docs/TESTFLIGHT.md](docs/TESTFLIGHT.md)
- Windows/macOS 설치 파일, 서명 안 된 설치 파일 여는 법: [docs/DESKTOP.md](docs/DESKTOP.md)
- SketchTools로 묶기: [docs/SKETCHTOOLS.md](docs/SKETCHTOOLS.md)

## 화면 구성

SketchPDF와 같은 구조입니다. 아래에 떠 있는 탭 네 개로 이동하고, 도구와 필기 화면은 전체 화면으로 열립니다.

- **홈** — 안내 카드, 빠른 실행, 최근 작업
- **파일** — 파일·사진 가져오기, 저장된 노트
- **검색** — 도구와 노트를 한 번에 찾기
- **도구** — 만들기 / 가져오기 / 내보내기 (`src/tools.ts`에 한 줄 추가하면 도구가 늘어납니다)

## 한글 문서(HWP·HWPX)

- 도구의 **한글 문서**나 파일 탭의 **파일에서 가져오기**에서 `.hwp`(HWP 5, 일부 HWP 3)·`.hwpx`를 고르면 쪽마다 노트 한 페이지가 되고, 그 위에 바로 필기할 수 있습니다. 암호 문서도 암호를 입력하면 열립니다.
- 문서는 **그림으로** 들어옵니다. 원래 글자를 고치거나 HWP/HWPX로 다시 저장할 수는 없고, PDF·PNG·SVG로 내보냅니다.
- 문서에 쓰인 글꼴이 기기에 없으면 비슷한 글꼴로 바뀌어 줄바꿈이 원본과 조금 다를 수 있습니다.
- 한 번에 200쪽까지 가져오며, 더 긴 문서는 범위를 고릅니다.
- 변환은 전부 기기 안에서 이뤄집니다. 엔진은 [rhwp](https://github.com/edwardkim/rhwp)(MIT, WebAssembly)이며 앱 용량이 약 12MB 늘어납니다. iPhone·iPad에서는 iOS 16 이상이 필요합니다.
- `@rhwp/core`는 0.8.7로 고정했습니다. 0.9부터는 PDF 엔진이 포함되어 30MB가 넘습니다.
- 본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다. "한글", "HWP", "HWPX"는 (주)한글과컴퓨터의 상표이며, 이 앱은 한글과컴퓨터와 관계가 없습니다. 라이선스: `public/licenses/`.
