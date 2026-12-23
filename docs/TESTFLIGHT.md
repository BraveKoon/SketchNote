# TestFlight 배포 (GitHub Actions)

Expo/EAS 없이, SketchPDF와 같은 방식으로 macOS 러너에서 `xcodebuild archive` → App Store Connect 업로드까지 합니다.
서명(인증서·프로비저닝)은 **App Store Connect API 키**로 Xcode가 자동 관리하므로 인증서 파일을 직접 만들 필요가 없습니다.

앱은 **웹 앱을 Capacitor로 감싼 네이티브 iOS 앱**입니다 (`ios/` 폴더에 Xcode 프로젝트가 커밋돼 있음).

## ⚠️ 1) 먼저 필요한 것 (본인)
- Apple Developer Program 가입 (연 $99)
- App Store Connect에서 앱 레코드 만들기: **앱 → ＋ 신규 앱**, 번들 ID **`com.notdobe.note`**, 이름 SketchNote.
  이미 쓰이는 번들 ID라면 `capacitor.config.json`의 `appId`와 `ios/App/App.xcodeproj/project.pbxproj`의 `PRODUCT_BUNDLE_IDENTIFIER`(2곳)를 같이 바꾸세요. *API 키는 앱 레코드를 대신 만들어 주지 않습니다.*

## ⚠️ 2) GitHub Secrets 4개 (본인)
| Secret | 값 | 얻는 곳 |
|---|---|---|
| `ASC_KEY_ID` | API 키 ID (10자리) | App Store Connect → 사용자 및 액세스 → 통합 → App Store Connect API |
| `ASC_ISSUER_ID` | Issuer ID (UUID) | 같은 페이지 맨 위 |
| `ASC_KEY_P8` | `.p8` 파일 **전체 텍스트** (BEGIN/END 줄 포함) | 같은 페이지에서 키 생성 시 한 번만 다운로드 가능 |
| `APPLE_TEAM_ID` | Team ID (10자리) | developer.apple.com/account → 멤버십 세부 정보 |

API 키 권한은 **관리자(Admin)** 로 하세요(자동 서명이 인증서/프로필을 만들 때 필요). Secret은 저장소 **Settings → Secrets and variables → Actions**에 등록합니다. 이 값들은 채팅·이슈·커밋에 붙여 넣지 마세요.

## 3) 실행
- GitHub → **Actions → TestFlight → Run workflow**, 또는
- 태그 푸시: `git tag v0.1.0 && git push origin v0.1.0`

버전 이름은 `package.json`의 `version`, 빌드 번호는 실행 번호(`github.run_number`)를 써서 업로드마다 자동으로 올라갑니다. 업로드 후 App Store Connect 처리에 10~30분, 이후 TestFlight 테스터 초대는 평소와 같습니다.

## 비용과 주의
- macOS 러너는 분당 요금이 Linux의 10배입니다. 푸시마다가 아니라 **수동 실행/태그**에서만 돌도록 했습니다.
- `macos-26` 러너를 쓰도록 했습니다(Apple이 최신 Xcode 빌드만 받음). 계정에서 이 이름이 안 잡히면 저장소 **Variables**에 `MAC_RUNNER`(예: `macos-15`)를 추가하세요.
- 실패하면 실행 화면의 `xcode-logs` 아티팩트에 로그가 남습니다.
- 카메라/사진 권한 문구(`NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`)와 암호화 신고(`ITSAppUsesNonExemptEncryption=false`)는 `ios/App/App/Info.plist`에 들어 있습니다. 개인정보 보호 질문은 "데이터 수집 안 함"(서버 전송·분석 SDK 없음)으로 답할 수 있는지 최종 확인은 본인이 하세요.

## 이 환경에서 확인하지 못한 것
이 워크플로는 Linux에서 작성돼 **실제로 실행해 보지 못했습니다**(문법은 actionlint로 검사, Xcode 프로젝트는 `cap add ios`로 생성). 첫 실행에서 서명·패키지 해석 단계가 실패할 수 있으니 로그를 알려 주세요. Apple Pencil 압력/손바닥 무시/핀치 동작도 **첫 TestFlight 빌드가 사실상 첫 실기기 테스트**입니다.

키가 모두 들어 있는지만 보려면 **Run workflow**에서 `check_only`를 켜고 실행하세요. 빌드와 업로드 없이, 빠진 키가 있으면 그 이름만 알려 줍니다.
