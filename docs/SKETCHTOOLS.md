# SketchTools로 묶기

SketchNote는 나중에 SketchTools에 넣을 수 있도록 **완전히 정적인 모듈**로도 패키징됩니다.

```bash
npm run build && npm run pack:tool    # → dist-tool/sketchnote/
```

CI(`Desktop and SketchTool` 워크플로)는 이 폴더를 `SketchNote-SketchTool-x.y.z.zip`으로 만들어 아티팩트/릴리스에 올립니다.

## 모듈 내용
`dist-tool/sketchnote/` = 빌드된 웹 앱(`index.html` + `assets/`) + `icon.png` + **`sketchtool.json`**.

`sketchtool.json` 매니페스트: `id`, `name`, `version`, `entry`(`index.html`), `icon`, `theme`(베이지/흰색/오렌지), `embed`(iframe 권장 + sandbox 속성),
사용하는 저장소 키(`indexedDB: sketchnote`), 번들 ID, 지원 플랫폼, 그리고 모든 파일의 `sha256`/크기 목록.

## 끼워 넣는 법 (iframe)
```html
<iframe src="/tools/sketchnote/index.html"
        sandbox="allow-scripts allow-same-origin allow-downloads allow-modals"
        style="border:0;width:100%;height:100%"></iframe>
```
- 모든 자원이 **상대 경로**라 어떤 하위 경로에 서빙해도 동작합니다. 네트워크 요청은 없습니다.
- 데이터는 호스트 사이트와 **같은 출처**의 IndexedDB(`sketchnote`)에 저장됩니다. 출처가 다르면 노트도 따로 보입니다.
- Content-Security-Policy가 `index.html`에 들어 있어(`script-src 'self'` 등) 호스트가 다른 CSP를 강제하면 맞춰야 합니다.
- 코드로 직접 마운트하려면 `src/app.ts`의 `mountSketchNote(rootElement)`를 쓰면 됩니다 (스타일 클래스는 모두 `sn-` 접두어).

SketchTools 저장소는 아직 비어 있어서, 그쪽 구조에 맞춘 연결(`tools/` 폴더 규약, 목록 화면 등)은 하지 않았습니다. 규약이 정해지면 매니페스트 필드를 맞춰 드릴게요.
