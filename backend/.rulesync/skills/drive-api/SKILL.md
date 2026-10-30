---
name: drive-api
description: Drive the NestJS API through its HTTP surface and capture responses.
---

Instructions and workflow for interacting with the NestJS API via its HTTP endpoints.

## 1. Authentication (JWT Token Generation)

To call authenticated endpoints, generate a short-lived local access token for an existing test user using the script helper:

```bash
pnpm jwt:generate 00000000-0000-7000-8000-000000000000
```

Use the output token in the `Authorization` HTTP request header:

```
Authorization: Bearer <TOKEN>
```

*(Note: Replace `00000000-0000-7000-8000-000000000000` with another valid user UUID if testing as a specific user).*

## 2. Making Requests

- Determine the server URL (typically `http://localhost:<PORT>`, default port configured in `.env` / `src/main.ts`).
- API routes use URI versioning (e.g., `/v1/...`).
- Send requests using HTTP clients or `curl`.
- Include appropriate headers:
  - `Content-Type: application/json` for payload data
  - `Authorization: Bearer <TOKEN>` for authenticated routes

## 3. Capturing and Inspecting Responses

- Capture response status code, headers, and body.
- Verify status codes (e.g., `200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `422 Unprocessable Entity`).
- Inspect response body details for validation errors or response payload formatting.
