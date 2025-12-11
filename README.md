# AI 채팅 로그 아카이버 (for Obsidian)

ChatGPT와 Gemini와의 대화 내용을 자동으로 캡처하고, AI가 핵심만 요약해서 **Obsidian(옵시디언)** 데일리 노트로 내보내주는 크롬 확장 프로그램입니다.

## ✨ 주요 기능
- **오토 캡처 (Auto-Capture)**: 현재 보고 있는 채팅창의 대화 내용을 버튼 하나로 긁어옵니다.
- **AI 3줄 요약 (사실 3줄보다 훠~얼씬 자세함)**: OpenAI(GPT-4o-mini)를 사용해 대화의 핵심, 흐름, 배운 점, 코드 스니펫 등을 **깔끔한 한국어 마크다운 리포트**로 요약해줍니다.
- **Obsidian 바로 연동**: 버튼을 누르면 그날의 '일일 업무 로그(Daily Log)'가 내 옵시디언 볼트에 자동으로 생성됩니다.
- **모던한 UI**: 보기 편한 디자인과 로딩 상태 표시, 개별 삭제 기능 등 편리한 UX를 제공합니다.
- **개인정보 보호**: API 키와 저장된 데이터는 서버로 전송되지 않고, 오직 본인 브라우저(`chrome.storage.local`)에만 저장됩니다.

## 🛠️ 사용 기술 (Tech Stack)
- **프론트엔드**: React, TypeScript, Vite
- **스타일링**: Vanilla CSS (모던 디자인 시스템 적용)
- **익스텐션 코어**: Chrome Manifest V3, `scripting`, `tabs` API
- **AI 모델**: OpenAI API (`gpt-4o-mini`)
- **연동 프로토콜**: Obsidian URI Scheme (`obsidian://new`)

## 🚀 설치 방법 (개발자 모드)
1. **다운로드 및 빌드**:
   ```bash
   git clone <레포지토리 주소>
   npm install
   npm run build
   ```
   (빌드가 끝나면 `dist` 폴더가 생깁니다.)

2. **크롬에 올리기**:
   - 주소창에 `chrome://extensions` 입력 후 이동.
   - 우측 상단 **"개발자 모드"** 스위치 켜기.
   - 좌측 상단 **"압축해제된 확장 프로그램을 로드합니다"** 버튼 클릭.
   - 방금 빌드된 `dist` 폴더를 선택하면 설치 끝!

## 📝 사용 방법
1. **설정 (최초 1회)**:
   - 확장 프로그램 아이콘을 누르고 **Settings** 탭으로 이동하세요.
   - **Obsidian Vault Name**: 본인의 옵시디언 볼트 이름을 정확히 적어주세요 (예: `MyNotes`).
   - **OpenAI API Key**: 사용 중인 API 키(`sk-...`)를 입력하고 **Save**를 누르세요.

2. **캡처 (Capture)**:
   - ChatGPT나 Gemini 대화창을 띄우세요.
   - 확장 프로그램을 열고 **"✨ Capture Current Chat"** 버튼을 클릭하세요.
   - "Processing..." 스피너가 돌다가 "✅ Done!"이 뜨면 완료된 것입니다.

3. **내보내기 (Export)**:
   - 하루 동안 모은 대화 요약들을 한 번에 정리하고 싶을 때 **"📅 Export Daily Log to Obsidian"** 버튼을 누르세요.
   - 옵시디언이 자동으로 실행되면서 멋진 일일 로그가 생성됩니다.

## ⚠️ 자주 묻는 질문 (Troubleshooting)
- **Obsidian이 안 열려요!**: 브라우저가 "Obsidian을 여시겠습니까?"라고 물어볼 때 **"허용"**을 눌러줘야 합니다. (체크박스 체크하면 다음부턴 자동으로 열림)
- **"내용이 너무 길다"고 떠요**: 옵시디언 연동 방식(URI)의 기술적 한계로, 한 번에 보낼 수 있는 글자 수 제한(약 2000자)이 있습니다.
  - 이 경우, AI 요약이 너무 길게 캡처되지 않도록 **대화를 짧게 끊어서 캡처**하거나, 긴 대화는 프롬프트로 미리 요약해달라고 요청하는 것이 좋습니다.
  - 프로그램은 이 오류를 방지하기 위해 캡처 단계에서 미리 길이를 검사하고 알려줍니다.

## 📂 프로젝트 구조
- `src/App.tsx`: 핵심 UI 및 AI 요약 로직이 들어있습니다.
- `src/App.css`: 예쁜 디자인은 여기서 담당합니다.
- `src/content/index.ts`: 웹페이지에서 텍스트를 긁어오는 스크립트입니다.
- `manifest.json`: 크롬 확장 프로그램의 신분증 같은 파일입니다.


## Development

- Run `npm run dev` for hot-reload (Popup only).
- Run `npm run build` to rebuild the extension.
