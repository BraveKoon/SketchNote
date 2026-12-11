# Windows `.exe` / macOS `.pkg`

데스크톱 앱은 같은 웹 앱을 Electron으로 감싼 것입니다. 빌드는 모두 GitHub Actions에서 합니다 (`.github/workflows/desktop.yml`).

## 받는 법
1. GitHub → **Actions → Desktop and SketchTool → Run workflow** → 끝나면 실행 화면 아래 **Artifacts**에서
   `SketchNote-Windows`(`.exe`), `SketchNote-macOS`(`.pkg`), `SketchNote-SketchTool`(`.zip`)을 받습니다.
2. 또는 태그를 푸시하면(`git tag v0.1.0 && git push origin v0.1.0`) 같은 파일이 **Releases**에 자동으로 붙습니다.

내 컴퓨터에서 직접 만들려면: Windows에서 `npm run dist:win`, macOS에서 `npm run dist:mac` → `release/` 폴더.

## ⚠️ 서명되지 않은 설치 파일입니다
코드 서명 인증서(Windows)와 Apple Developer ID(macOS)가 없어서 **서명 없이** 빌드됩니다. 앱 자체는 정상이지만 OS가 경고를 띄웁니다.
- **Windows**: SmartScreen "Windows의 PC 보호" → **추가 정보 → 실행**.
- **macOS**: `.pkg`를 더블클릭하면 막힙니다 → **시스템 설정 → 개인정보 보호 및 보안** 아래쪽 "그래도 열기"(또는 `.pkg`를 우클릭 → 열기).
  설치 위치는 `/Applications/SketchNote.app`.

서명까지 하려면 Windows 인증서와 Apple "Developer ID Installer/Application" 인증서를 Secrets로 넣고 `CSC_LINK`/`CSC_KEY_PASSWORD`(+ 공증용 `APPLE_ID` 등)를 워크플로에 추가하면 됩니다. 필요해지면 말해 주세요.

## 이 환경에서 확인한 것 / 못 한 것
- ✅ Electron 셸을 Linux에서 실제로 실행해 UI 로드·그리기·저장·경로 탈출 차단(403)을 확인했습니다.
- ✅ electron-builder 설정으로 Linux 디렉터리 패키징이 되는 것(`dist/`+`electron/`만 포함)을 확인했습니다.
- ❌ 실제 NSIS `.exe`와 universal `.pkg`는 각각 Windows/macOS 러너에서만 만들 수 있어 **여기서는 만들어 보지 못했습니다.** 첫 실행 로그를 알려 주세요.
