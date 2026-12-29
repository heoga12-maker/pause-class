# 멈춤 수업 (Firebase 판)

- 학생: `주소/` (QR이나 주소로 들어와 이름만 적습니다)
- 교사: `주소/host.html` (이메일과 암호로 로그인)
- 선생님만 보는 창: `주소/monitor.html`

## 처음 한 번만 하는 설정
1. Firebase 콘솔에서 Realtime Database를 잠금 모드로 만듭니다.
2. Authentication의 로그인 방법에서 **이메일/비밀번호**와 **익명**을 켜고, 사용자 탭에서 교사 계정을 하나 추가합니다.
3. Realtime Database의 규칙 탭에 `database.rules.json` 내용을 모두 붙여 넣고 게시합니다. 이 단계를 빼면 도구가 작동하지 않습니다.
4. `config.js`에는 이 프로젝트의 firebaseConfig 값이 들어 있습니다. 암호가 아니므로 공개되어도 괜찮습니다.
5. 이 폴더의 파일을 모두 GitHub 공개 저장소에 올리고 Settings > Pages에서 main 브랜치를 고릅니다.
6. 바로 `주소/host.html`에 로그인합니다. **처음 로그인한 교사 계정이 이 수업의 주인이 됩니다.**

## 수업할 때
- 교사 화면을 열어 둔 동안에만 새 학생이 들어올 수 있습니다. 수업 중에는 교사 화면을 닫지 마세요.
- 수업이 끝나면 결과를 내려받고 **학생 이름과 답 모두 지우기**를 누르세요. 누르기 전까지 구글 서버에 남습니다.
- 무료 요금제는 동시에 100대까지 접속할 수 있습니다. 한 번에 한 반씩 쓰세요.

`firebase.js`는 Google Firebase JS SDK(Apache-2.0), `qrcode.js`는 Kazuhiko Arase의 QR 코드 생성기(MIT)입니다.
