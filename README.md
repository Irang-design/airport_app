# 차근차근 공항

## 로컬 실행

프로젝트 루트의 기존 `.env`에서 `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_EMBEDDING_MODEL`, `DATABASE_URL`, `DATA_GO_KR_SERVICE_KEY`를 읽습니다. 마이그레이션은 `DATABASE_URL`이 가리키는 DB에 적용됩니다.

```powershell
npm.cmd install
npm.cmd run migrate
npm.cmd run index-guides
npm.cmd start
```

Windows PowerShell에서는 `npm.cmd`로 실행합니다. 기본 포트는 3000이며 `PORT`로 바꿀 수 있습니다. 서버를 켠 뒤 다른 터미널에서 확인합니다.

```powershell
Invoke-RestMethod http://localhost:3000/api/health
```

브라우저에서 `http://localhost:3000/`을 열면 앱 제목이 표시됩니다. 상태 응답의 `ok`는 서버 응답 여부이며, `db`는 DB 질의 성공 여부입니다.

## 마이그레이션 순서

1. `001_trips.sql`에서 여행과 운항 정보 캐시 테이블을 만듭니다.
2. `002_helpers.sql`에서 도우미와 도움 요청 테이블을 만듭니다.
3. `003_guide_documents.sql`에서 `vector` 확장을 활성화하고 공식 문서 테이블을 만듭니다.

적용 내역은 `schema_migrations`에 기록됩니다. 같은 명령을 다시 실행하면 기록된 파일을 건너뜁니다.

## AI 질문용 안내 문서

`npm.cmd run index-guides`는 `server/data/guides/`의 Markdown 파일을 읽습니다. 이 폴더가 없으면 프로젝트 루트의 안내 문서 다섯 개를 사용합니다. 문서 앞부분의 YAML에서 제목, 출처 기관과 URL, 확인 날짜를 읽고 본문은 `##` 제목 단위로 나눕니다.

모든 임베딩을 만든 뒤 DB 색인을 한 번에 교체합니다. 안내 문서가 바뀌면 이 명령을 다시 실행하세요.
