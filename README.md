# Schulte Arena

Клиент-серверное приложение на Next.js с общей игровой доской Шульте.

## Стек

- TypeScript
- Next.js App Router
- PostgreSQL
- Drizzle ORM
- tRPC
- Better Auth
- Server-Sent Events
- Vitest

## Запуск

```powershell
npm install
copy .env.example .env.local
docker compose up -d
npm run db:migrate
npm run dev
```

Приложение будет доступно по адресу `http://localhost:3000`.

Docker Desktop должен быть запущен до выполнения `docker compose up -d`.

## Окружение

Создайте файл `.env` или `.env.local` на основе `.env.example` и замените значения.

Для генерации безопасного секрета используйте команду:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

```env
DATABASE_URL=postgres://shulte:shulte@127.0.0.1:5433/shulte
BETTER_AUTH_SECRET=replace-with-a-long-random-secret
BETTER_AUTH_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Файл `.env.example` используется только как шаблон и не загружает переменные сам по себе.

## Проверки

```bash
npm run lint
npm run test
npm run build
```

## Тесты

Сценарии покрывают ключевую серверную логику игры: генерацию поля, правила хода, фиксацию ошибок и порядок завершения.

Запуск тестов выполняется командой:

```bash
npm run test
```

### Как запускать тесты локально

Запускаются два набора тестов: модульные тесты (Vitest) и e2e тесты (Playwright).

- Модульные тесты (Vitest):

```bash
npm run test
```

- E2E тесты (Playwright). Перед запуском убедитесь, что зависимости установлены и браузеры скачаны:

```bash
npm install
npx playwright install
```

Запуск Playwright (он автоматически поднимет dev-сервер):

```bash
npm run test:e2e
```

Если хотите запустить dev-сервер вручную перед e2e тестами, используйте:

```bash
npm run dev
# в другом окне
npm run test:e2e
```

## Реализовано

- регистрация и авторизация через Better Auth;
- создание игровых сессий и подключение по коду;
- хранение данных в PostgreSQL;
- серверная генерация игрового поля;
- поддержка 2–4 игроков;
- общий захват ячеек;
- индивидуальная последовательность игрока;
- фиксация попыток, ошибок, времени и результата;
- история матчей и общий рейтинг;
- бот с задержкой реакции и случайной ошибкой;
- обновление поля в реальном времени через SSE;
- тесты ключевой серверной логики.

## База данных

Схема описана в `src/server/db/schema.ts`, миграции расположены в `drizzle/`.

Подключение по умолчанию:

```env
DATABASE_URL=postgres://shulte:shulte@127.0.0.1:5433/shulte
```
