# PawsStore

Интернет-магазин товаров для животных.

- [Витрина PawsStore](https://petgoods-1.onrender.com/)
- [Публичный API и Swagger](https://petgoods.onrender.com/docs)

## Структура

```
frontend/   клиентское приложение (React + Vite), см. frontend/README.md
backend/    серверная часть и REST API (FastAPI + PostgreSQL)
```

## Запуск через Docker Compose

Включите Docker Desktop. При первом запуске скопируйте примеры настроек из корня проекта.

```powershell
Copy-Item .env.example .env
Copy-Item backend/.env.example backend/.env
```

Задайте `JWT_SECRET` в `backend/.env` по инструкции в разделе «Регистрация и вход» и запустите сервисы.

```powershell
docker compose up --build -d --wait
```

Compose запускает PostgreSQL, Redis, FastAPI и Vite. Магазин доступен на
[`127.0.0.1:5173`](http://127.0.0.1:5173). Vite перенаправляет запросы к
`/api` и `/media` в FastAPI по внутренней сети Docker.

Сервис `app` ждёт готовности PostgreSQL и Redis, применяет миграции
Alembic и запускает FastAPI. Swagger открывается на
[`127.0.0.1:8000/docs`](http://127.0.0.1:8000/docs).
Порты магазина и Swagger задаются через `FRONTEND_PORT` и `APP_PORT`
в корневом `.env`.
PostgreSQL доступен с хоста на `127.0.0.1:5433`, Redis — на
`127.0.0.1:6379`. PostgreSQL сохраняет данные в томе `postgres_data`.

Compose передаёт в `app` настройки из `backend/.env` и задаёт подключение к
контейнерной PostgreSQL по адресу `postgres:5432`. После изменения
`backend/.env` пересоздайте `app` командой
`docker compose up -d --force-recreate --wait app`.

После изменения кода фронтенда пересоберите его контейнер через
`docker compose up --build -d --wait frontend`.

## Переменные окружения

| Где задаётся | Переменные | Назначение |
| --- | --- | --- |
| Корневой `.env` | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Имя БД и учётные данные локального PostgreSQL. Compose передаёт их приложению как `PGDATABASE`, `PGUSER`, `PGPASSWORD`. |
| Корневой `.env` | `POSTGRES_PORT`, `REDIS_PORT`, `APP_PORT`, `FRONTEND_PORT` | Порты на компьютере. По умолчанию `5433`, `6379`, `8000` и `5173` соответственно. |
| `backend/.env` или Render Web Service | `DATABASE_URL`, `REDIS_URL` | Адреса PostgreSQL и Redis. В Compose используются внутренние имена `postgres` и `redis`. В облаке — Supabase Session pooler и Upstash по TLS. |
| `backend/.env` или Render Web Service | `DB_ECHO`, `CORS_ALLOWED_ORIGINS` | Логирование SQL (по умолчанию выключено) и JSON-массив разрешённых адресов фронтенда. |
| `backend/.env` или Render Web Service | `JWT_SECRET`, `JWT_ACCESS_TOKEN_MINUTES` | Секрет подписи JWT и срок действия токена. По умолчанию 30 минут. |
| `backend/.env` | `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_CUSTOMER_EMAIL`, `SEED_CUSTOMER_PASSWORD` | Учётные данные для начального наполнения. Пароли задаются перед запуском seed, адреса можно переопределить. |
| `frontend/.env` или Render Static Site | `VITE_API_URL` | Базовый URL FastAPI без `/api`. Vite читает эту переменную при сборке. |
| `docker-compose.yml` | `API_PROXY_TARGET` | Адрес прокси Vite в локальной сети Docker. Для Compose это `http://app:8000`. |
| Render Web Service | `PORT` | Внутренний HTTP-порт сервиса. Dockerfile запускает FastAPI на `8000`. |
| Терминал для тестов бэкенда | `TEST_DATABASE_URL`, `TEST_REDIS_URL` | Адреса отдельных тестовых PostgreSQL и Redis. `AUTH_TEST_DATABASE_URL` поддерживается как запасной параметр для PostgreSQL. |

Примеры локальных настроек лежат в [`.env.example`](.env.example),
[`backend/.env.example`](backend/.env.example) и [`frontend/.env.example`](frontend/.env.example).

## Облачный деплой

Render запускает FastAPI из `backend/Dockerfile` и отдельно публикует сборку React из `frontend/dist`.
PostgreSQL и изображения находятся в Supabase, кэш каталога — в Upstash.

- Для статического сайта укажите `VITE_API_URL=https://petgoods.onrender.com`.
- Для API задайте `CORS_ALLOWED_ORIGINS` со значением `["https://petgoods-1.onrender.com"]`.
- Правило **Rewrite** с `/*` на `/index.html` позволяет React Router открывать прямые ссылки на страницы магазина.

## Запуск фронтенда на хосте

При запущенном FastAPI выполните команды из корня проекта.

```powershell
docker compose stop frontend
Set-Location frontend
npm ci
npm run dev -- --strictPort
```

Магазин открывается на [`localhost:5173`](http://localhost:5173).
По умолчанию он обращается к `http://127.0.0.1:8000`. Для другого адреса
скопируйте `frontend/.env.example` в `frontend/.env` и задайте `VITE_API_URL`
с адресом FastAPI без пути `/api`. Перезапустите Vite после изменения.

FastAPI разрешает запросы от `http://localhost:5173` и `http://127.0.0.1:5173`.
Для другого адреса фронтенда задайте `CORS_ALLOWED_ORIGINS` в `backend/.env`
как JSON-массив адресов с протоколом и портом и пересоздайте сервис `app`.

## Запуск FastAPI на хосте

Для разработки с автоматической перезагрузкой оставьте PostgreSQL и Redis
в Compose, затем запустите FastAPI из папки `backend`.

```powershell
docker compose stop frontend app
docker compose up -d --wait postgres redis
Set-Location backend
uv sync --locked
$env:DATABASE_URL = 'postgresql+asyncpg://pawsstore:pawsstore@127.0.0.1:5433/pawsstore'
uv run alembic upgrade head
uv run fastapi dev
```

Если вы меняли параметры PostgreSQL в корневом `.env`, подставьте их в
`DATABASE_URL`. Значение из команды действует в текущем терминале PowerShell.

Проверка API доступна на [`/api/health`](http://127.0.0.1:8000/api/health)
и [`/api/health/db`](http://127.0.0.1:8000/api/health/db).

## Начальные данные для разработки

После применения миграций добавьте в `backend/.env` пароли в
`SEED_ADMIN_PASSWORD` и `SEED_CUSTOMER_PASSWORD`. Для каждого пароля
нужно минимум 12 символов. При необходимости укажите свои адреса в
`SEED_ADMIN_EMAIL` и `SEED_CUSTOMER_EMAIL`.

Из корня проекта запустите seed в контейнере. Если вы добавили пароли после
запуска Compose, сначала пересоздайте сервис `app`.

```powershell
docker compose exec app python -m src.seed
```

При запуске FastAPI на хосте выполните `uv run python -m src.seed` из папки
`backend` в терминале с заданным `DATABASE_URL`.

Команда добавляет администратора `admin@example.com`, покупателя
`customer@example.com` и промокод `SAVE10` со скидкой 10%.
Повторный запуск сохраняет существующие пароли, роли и параметры промокода.

Чтобы заполнить каталог шестью товарами вместе с пользователями и промокодом,
добавьте флаг `--with-products`.

```powershell
docker compose exec app python -m src.seed --with-products
```

Скрипт читает JSON из `backend/seed_data/products` и добавляет отсутствующие
товары. Для новых демотоваров без заданного `stock_quantity` он ставит остаток
10, чтобы можно было проверить корзину. Повторный запуск сохраняет изменения
существующих товаров и историю мягкого удаления.

## Регистрация и вход

В `backend/.env` задайте `JWT_SECRET`. Сгенерируйте уникальное значение
командой `uv run python -c "import secrets; print(secrets.token_urlsafe(32))"`.
Параметр `JWT_ACCESS_TOKEN_MINUTES` задаёт срок действия токена в минутах,
по умолчанию 30.

В магазине нажмите **Log in** в шапке. Ссылка **Create an account** открывает
регистрацию покупателя. После входа вкладка сохраняет сессию при обновлении,
а раздел **Account** показывает email, роль и кнопку **Log out**.

В [Swagger](http://127.0.0.1:8000/docs) отправьте email и пароль через
`POST /api/auth/register`, чтобы создать покупателя. В
`POST /api/auth/login` можно использовать новый аккаунт или локальные
учётные записи из seed. Скопируйте `access_token`, нажмите **Authorize**
и вставьте токен в поле **Value**. Запрос `GET /api/auth/me` покажет
ID, email и роль текущего пользователя.

Для интеграционных тестов укажите `TEST_DATABASE_URL` с адресом
отдельной PostgreSQL, на которую применены миграции. Из папки `backend`
выполните `uv run python -m pytest`. Тестовые транзакции откатываются в конце
каждого сценария.
Для тестов кэша также задайте `TEST_REDIS_URL` с адресом отдельной тестовой Redis.

## Каталог

`GET /api/products` возвращает `items` и `meta` с номером страницы,
размером страницы и общим количеством товаров и страниц. По умолчанию
выдаётся первая страница из 12 товаров с сортировкой по названию.
Можно передать `search`, `category`, `min_price`, `max_price`, `min_rating`,
`sort_by` (`price` или `title`) и `order` (`asc` или `desc`).

Ответ списка хранится в Redis 60 секунд. В Swagger повторите один запрос к
`GET /api/products` и посмотрите `X-Cache` в заголовках ответа. `MISS` означает
чтение из PostgreSQL, `HIT` — чтение готовой страницы из Redis. После создания,
редактирования или удаления товара следующий запрос получает свежие данные.
При недоступности Redis каталог продолжает отвечать через PostgreSQL.

В Compose адрес Redis для FastAPI — `redis://redis:6379/0`. При запуске
FastAPI на хосте адрес задаётся в `REDIS_URL` и по умолчанию указывает на
`redis://127.0.0.1:6379/0`.

В Swagger войдите под администратором и через `POST /api/products`
создайте товар с названием, описанием, ценой и хотя бы тремя URL изображений.
Товар появится в публичном каталоге и будет доступен по
`GET /api/products/{product_id}`. `PATCH` меняет указанные поля, а
`DELETE` скрывает товар из каталога и возвращает `204`.
`GET /api/products/{product_id}/related` возвращает до четырёх похожих товаров.

Те же операции доступны в витрине через **Account → Manage products** после входа под администратором.
В форме товара для каждой фотографии указывается публичная ссылка.

### Начальное наполнение каталога

JSON для команды `python -m src.seed --with-products` лежат в
[`backend/seed_data/products`](backend/seed_data/products/).
Для ручного наполнения можно отправить каждый JSON через `POST /api/products`
в Swagger под администратором. Цены, названия и описания взяты из `products.js`.
Прежние ID, связи, характеристики и дополнительные сведения сохранены в
`specs`. Остаток можно указать через `stock_quantity`, по умолчанию он равен нулю.

Поле `images` в готовых JSON содержит публичные ссылки на три фотографии
каждого товара из бакета `product-images` в Supabase Storage. В бакете папка
с фотографиями миски называется `stainless-stell-bowl`.

Для локальной проверки без доступа к Supabase можно использовать копии JPG
из `backend/media/products`. FastAPI отдаёт их по адресу
`http://127.0.0.1:8000/media/products/<товар>/<кадр>.jpg`. Подставьте свой
`APP_PORT`, если поменяли порт FastAPI.

## Корзина и промокод

Войдите покупателем в магазине и добавьте товар из каталога или его карточки.
Позиции и количество сохраняются в PostgreSQL для этого аккаунта. В корзине
введите `SAVE10`, чтобы получить суммы со скидкой от FastAPI. При изменении
количества сервер пересчитывает скидку. Браузер хранит применённый код в
текущей вкладке и запрашивает свежий расчёт после обновления страницы.

Гостевая корзина хранится в браузере. После входа открывается корзина
аккаунта. Промокоды доступны покупателям после входа.

В Swagger войдите покупателем и добавьте токен через **Authorize**.
`GET /api/cart` возвращает корзину пользователя и создаёт её при первом обращении.

- `POST /api/cart/items` принимает `{"product_id": 1, "quantity": 2}`.
  Если товар уже в корзине, количество увеличивается.
- `PATCH /api/cart/items/{item_id}` принимает `{"quantity": 3}`.
  Используйте `id` позиции из `items`, а ID товара передавайте при добавлении.
- `DELETE /api/cart/items/{item_id}` удаляет позицию и возвращает `204`.
- `POST /api/cart/apply-promo` принимает `{"code": "SAVE10"}` и возвращает
  `subtotal`, `discount` и `total` для текущей корзины. Денежные поля в JSON
  передаются строками с десятичными значениями.

После `POST /api/cart/items` и `PATCH` API возвращает обновлённую корзину.

Товар с нулевым остатком нельзя добавить. Для ручной проверки выставьте
`stock_quantity` под администратором через `PATCH /api/products/{product_id}`.
При нехватке товара сервер возвращает `409`. Если товар удалили из каталога
или остаток стал меньше выбранного количества, позиция помечается как
`available: false` и исключается из суммы. Её можно удалить из корзины.
