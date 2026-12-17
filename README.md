# 주차 예약

지하 1층 A·B 구역 40면을 날짜와 시간으로 예약하는 사내 앱입니다. React(Vite) + Express + SQLite. Node 22.12 이상.

## GitHub Pages 시연 버전

`npm run build:pages` 는 서버 없이 동작하는 정적 버전을 만듭니다(`main` 에 푸시하면 Actions 가 자동 배포). 계정과 예약은 브라우저 localStorage 에만 저장되고, 처음 쓰는 사번은 입력한 비밀번호(8자 이상)로 등록됩니다. '말로 예약'(OpenAI)은 꺼져 있습니다. 실제 사내 운영용이 아니라 시연용입니다.

## Docker Compose 로 실행

```bash
docker compose up -d --build     # http://localhost:3080
docker compose down              # 내리기 (DB 볼륨은 남습니다)
```

`.env` 에 `SESSION_SECRET` 을 넣어 두세요(`.env.example` 참고). 없으면 임시 값을 써서 다시 시작할 때마다 로그아웃됩니다. `.env` 를 고친 뒤에는 `docker compose up -d` 로 다시 적용합니다.

직원 등록과 이력 조회는 컨테이너 안에서 합니다.

```bash
docker compose cp 직원.csv app:/tmp/employees.csv
docker compose exec app npm run employees -- /tmp/employees.csv
docker compose exec -u root app rm /tmp/employees.csv
docker compose exec app npm run audit
```

- DB 는 `parking_db` 볼륨의 `/data/parking.db` 입니다. `npm run` 으로 쓰던 `data/parking.db` 와는 별개입니다.
- `docker compose down -v` 는 볼륨까지 지워 예약과 이력이 모두 사라집니다.
- 백업: `docker compose stop` 뒤 `docker compose cp app:/data ./backup`, 그리고 `docker compose start`.
- 기본은 이 PC 에서만 열립니다. 다른 PC 에 열려면 `BIND_ADDRESS=0.0.0.0` 이며, 그 전에 HTTPS 를 앞에 두세요.

## Docker 없이 실행

```bash
npm install
cp .env.example .env            # 말로 예약을 쓰려면 OPENAI_API_KEY 를 채웁니다
npm run employees -- 직원.csv    # 열: 사번,이름,초기비밀번호
npm run build
npm start                        # http://localhost:3000
```

직원은 첫 로그인 때 비밀번호를 8자 이상으로 바꿉니다.

## 개발

터미널 두 개에서 `npm run dev:server`, `npm run dev:client` 를 실행합니다. 테스트는 `npm test` (실제 API 를 부르지 않습니다).

## 운영

| 할 일 | 방법 |
|---|---|
| 직원 추가·이름 변경 | `npm run employees -- 직원.csv` |
| 비밀번호 초기화 | 해당 직원만 담은 CSV 로 `npm run employees -- 직원.csv --reset` |
| 예약·취소 이력 | `npm run audit` 또는 `npm run audit -- 사번` |
| 백업 (Docker 없이) | 서버를 멈추고 `data/parking.db*` 파일을 복사 |

- 사내 서버에 올릴 때는 HTTPS 를 적용하고 `.env` 에 `COOKIE_SECURE=true` 를 넣으세요. 그러지 않으면 비밀번호가 평문으로 오갑니다.
- 로그인을 5번 틀리면 그 사번은 5분간 잠깁니다.
- 말로 예약을 켜면 입력한 문장과 현재 시각이 OpenAI API 로 전송됩니다. 사번·이름·차량번호는 따로 붙이지 않습니다.
- 주차면은 `data/주차면.csv` 에서 처음 한 번씩 읽습니다. 이미 들어간 자리의 값을 고치거나 지우려면 DB 를 직접 수정해야 합니다.
