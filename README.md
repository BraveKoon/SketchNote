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

무제한 노트·페이지 · 펜/연필/마커/형광펜(압력 감지, Apple Pencil 지원) · 12색 + 직접 고르기 · 지우개(획 단위) · **올가미 선택**(이동·확대·복제·색 변경·삭제) · **꾹 눌러 도형 맞추기**(선·원·사각형) · 도형/화살표 · 텍스트 · 사진 넣기 · 5가지 종이(줄/무지/격자/점/코넬) · 실행 취소/다시 실행 · 핀치 줌 · **PDF / PNG / SVG 내보내기** · `.sketchnote` 백업/가져오기 · 한국어/English · 광고·구독·로그인 없음, 데이터는 기기 안에만 저장됩니다.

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
