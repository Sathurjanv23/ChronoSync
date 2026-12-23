# ChronoSync API Documentation

## Authentication Overview

- **Mechanism:** Signed JWT (`HS256`) stored in an `HttpOnly`, `SameSite=Lax` (configurable) cookie (`chronosync_token`). Tokens are never returned in JSON response bodies or stored in `localStorage`.
- **Claims:** `sub` (employee UUID), `iss` (`chronosync-api`), `aud` (`chronosync-web`), `iat`, `exp` (`8h` default, aligned with cookie `maxAge`).
- **Fresh Authorization Resolution:** Every authenticated request verifies the JWT and queries PostgreSQL for the employee's current `role` and `teamId`.
- **Logout Behavior:** `POST /auth/logout` clears the browser cookie with matching attributes (`httpOnly`, `secure`, `sameSite`, `path: '/'`). Because JWTs are stateless, no server-side token revocation list is maintained.
- **Rate Limiting:** `POST /auth/login` is rate-limited per IP (default `10` requests per `60s`, returning `429 Too Many Requests` with `Retry-After`).
- **Swagger UI:** Available at `http://localhost:4000/api/docs` when `SWAGGER_ENABLED=true` (disabled in `production` by default).

## Endpoints (Implemented in Stage 01–03)

### `GET /health` (Public)
- **Response `200`:** `{"status":"ok","service":"chronosync-api"}`

### `POST /auth/login` (Public, Rate-Limited)
- **Request Body:**
```json
{
  "email": "kasun.emp@chronosync.demo",
  "password": "DemoPass123!"
}
```
- **Response `200`** (sets `Set-Cookie: chronosync_token=...; HttpOnly; SameSite=Lax; Path=/`):
```json
{
  "user": {
    "id": "7b7f5a3e-9a4e-4b3c-8f1d-1b2c3d4e5f6a",
    "email": "kasun.emp@chronosync.demo",
    "name": "Kasun Silva",
    "role": "EMPLOYEE",
    "teamId": "3e2f1a0b-5c4d-4e6f-9a8b-7c6d5e4f3a2b",
    "teamName": "Engineering"
  }
}
```
- **Response `400`** (validation error / unexpected fields): `{"statusCode":400,"message":["email must be an email"],"error":"Bad Request"}`
- **Response `401`** (wrong password or unknown email): `{"statusCode":401,"message":"Invalid email or password","error":"Unauthorized"}`
- **Response `429`** (rate limit exceeded): `{"statusCode":429,"message":"Too many login attempts. Please try again later.","retryAfterSeconds":60}`

### `POST /auth/logout` (Public)
- **Response `200`** (clears cookie): `{"message":"Logged out"}`

### `GET /auth/me` (Authenticated)
- **Response `200`:** Same `user` profile object as `POST /auth/login` (never includes `passwordHash`).
- **Response `401`:** Missing, invalid, or expired authentication cookie.

## Testing Cookie-Authenticated Endpoints Locally

```powershell
# 1. Login and save cookie jar
curl.exe -i -c cookies.txt -X POST http://localhost:4000/auth/login `
  -H "Content-Type: application/json" `
  -H "Origin: http://localhost:3000" `
  -d "{\"email\":\"kasun.emp@chronosync.demo\",\"password\":\"DemoPass123!\"}"

# 2. Call authenticated endpoint with cookie jar
curl.exe -i -b cookies.txt http://localhost:4000/auth/me

# 3. Logout and clear cookie (cookie-authenticated mutations require trusted Origin/Referer)
curl.exe -i -b cookies.txt -c cookies.txt -X POST http://localhost:4000/auth/logout `
  -H "Origin: http://localhost:3000"
```

## Planned Endpoints (Deferred to Stage 04–06)

The following routes are not yet implemented; their authorization policies are prepared in [authorization.policy.ts](../apps/api/src/auth/authorization.policy.ts):
- **Stage 04 (Attendance):** `GET /attendance/active`, `POST /attendance/clock-in`, `POST /attendance/break-start`, `POST /attendance/break-end`, `POST /attendance/clock-out`, `GET /attendance/history`
- **Stage 05 (Corrections):** `POST /corrections`, `GET /corrections`, `POST /corrections/:id/approve`, `POST /corrections/:id/reject`, `GET /attendance/:id/audit`
- **Stage 06 (Reporting):** `GET /attendance/team`, `GET /attendance/export`
