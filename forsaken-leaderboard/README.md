# FORSAKEN 레벨 리더보드

여러 명이 포세이큰 캐릭터 레벨을 기록하면 종합/캐릭터별 순위가 나오는 리더보드입니다.

- 접속: https://forsaken-level-board.netlify.app
- 구조
  - `src/` 원본 코드 (수정은 여기서)
  - `public/` 난독화된 배포본 (`npm run build`로 생성)
  - `netlify/functions/board.mjs` 기록 저장 서버 (Netlify Functions + Blobs)
- 캐릭터 목록 수정: `src/app.js` 맨 위 `CHARACTERS`
- 배포: `npm install && npm run build && npx netlify deploy --prod --site forsaken-level-board --dir public --functions netlify/functions`
- GitHub Pages에 `public/`만 올려도 Netlify 서버(API)에 연결되어 동작합니다.
