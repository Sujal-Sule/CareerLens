# CareerLens Deployment Environment Checklist

Target architecture:
- **Frontend (`frontend/`)**: Vercel
- **Database**: MongoDB Atlas (M0)
- **Backends + Redis + HTTPS Proxy**: Azure Ubuntu VM via root `docker-compose.yml` + `Caddyfile`

---

## 1. Root `.env` on Azure VM (next to `docker-compose.yml`)

Docker Compose reads this file for variable substitution in `docker-compose.yml` and `Caddyfile`.

| Variable | Example Value | Required | Notes |
| --- | --- | --- | --- |
| `API_DOMAIN` | `api.yourdomain.com` | Yes | DNS `A` record must point to the Azure VM public IP before starting Caddy so Let's Encrypt TLS succeeds. |

---

## 2. `backend-api/.env` on Azure VM

> `docker-compose.yml` sets `NODE_ENV=production`, `PORT=3000`, `ML_SERVICE_URL=http://backend-ml:8000`, and `REDIS_URL=redis://redis:6379` automatically inside containers.

### Core Database, Auth & Origins
| Variable | Required | Example / Notes |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB Atlas M0 connection string (`mongodb+srv://...`) |
| `JWT_SECRET` | Yes | Strong random secret used to sign JWTs, Socket.IO auth, Gemini Live WS tokens, and OTP hashes |
| `FRONTEND_URL` | Yes | `https://your-app.vercel.app` (allowed in Socket.IO CORS & OAuth redirects; no trailing slash) |
| `BACKEND_URL` | Yes | `https://api.yourdomain.com` (base URL used to construct default OAuth callback URLs) |
| `CORS_ORIGINS` | Optional | Comma-separated extra allowed origins for Socket.IO (e.g., `https://www.yourdomain.com,https://preview.vercel.app`) |

### Google OAuth & Gmail Connector
| Variable | Required | Notes |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | If Google Sign-In enabled | Google Cloud OAuth 2.0 Client ID |
| `GOOGLE_CLIENT_SECRET` | If Google Sign-In enabled | Google Cloud OAuth 2.0 Client Secret |
| `GOOGLE_AUTH_CALLBACK_URL` | Optional | Defaults to `${BACKEND_URL}/api/auth/google/callback` |
| `GOOGLE_EMAIL_CLIENT_ID` | If Gmail sync uses separate OAuth client | Dedicated Gmail OAuth Client ID (falls back to `GOOGLE_CLIENT_ID`) |
| `GOOGLE_EMAIL_CLIENT_SECRET` | If Gmail sync uses separate OAuth client | Dedicated Gmail OAuth Client Secret (falls back to `GOOGLE_CLIENT_SECRET`) |
| `GOOGLE_EMAIL_CALLBACK_URL` | Optional | Defaults to `${BACKEND_URL}/api/email/gmail/callback` |

### GitHub OAuth & Sync
| Variable | Required | Notes |
| --- | --- | --- |
| `GITHUB_CLIENT_ID` | If GitHub connector enabled | GitHub OAuth App Client ID |
| `GITHUB_CLIENT_SECRET` | If GitHub connector enabled | GitHub OAuth App Client Secret |
| `GITHUB_CALLBACK_URL` | Recommended | Must match GitHub OAuth App callback: `https://api.yourdomain.com/api/github/callback` |
| `GITHUB_TOKEN_ENCRYPTION_KEY` | Recommended | Secret used for AES-256-GCM encryption of stored GitHub tokens (falls back to `JWT_SECRET` if unset) |
| `GITHUB_OAUTH_SCOPE` | Optional | Defaults to `read:user public_repo` |
| `GITHUB_WEBHOOK_PUBLIC_URL` | Optional | Public webhook URL (e.g., `https://api.yourdomain.com/api/github/webhook`) |
| `GITHUB_WEBHOOK_SECRET` | Optional | Webhook HMAC verification secret |

### Email OTP (SMTP)
| Variable | Required | Notes |
| --- | --- | --- |
| `SMTP_HOST` | Yes (for real OTP emails) | Defaults to `smtp.gmail.com` |
| `SMTP_PORT` | Yes (for real OTP emails) | Defaults to `465` |
| `SMTP_SECURE` | Optional | Defaults to `true` when `SMTP_PORT=465` |
| `SMTP_USER` | Yes (for real OTP emails) | SMTP username (if `SMTP_USER` or `SMTP_PASS` is unset, OTP logs to stdout only) |
| `SMTP_PASS` | Yes (for real OTP emails) | SMTP password / App Password |
| `SMTP_FROM` | Optional | Defaults to `SMTP_USER` |

### Outlook / Microsoft Connector (Optional)
| Variable | Required | Notes |
| --- | --- | --- |
| `OUTLOOK_CLIENT_ID` (or `MICROSOFT_CLIENT_ID`) | If Outlook sync enabled | Azure App Registration Application (client) ID |
| `OUTLOOK_CLIENT_SECRET` (or `MICROSOFT_CLIENT_SECRET`) | If Outlook sync enabled | Azure App Registration Client Secret |
| `OUTLOOK_TENANT_ID` | Optional | Defaults to `common` |
| `OUTLOOK_CALLBACK_URL` | Optional | Defaults to `${BACKEND_URL}/api/email/outlook/callback` |

### Inbound Email Forwarding Webhook (Optional)
| Variable | Required | Notes |
| --- | --- | --- |
| `EMAIL_INGEST_DOMAIN` | Optional | Defaults to `ingest.careerlens.app` |
| `EMAIL_INBOUND_SECRET` | If inbound email webhook used | Shared secret header check for `/api/email/inbound` |

### Gemini Live Voice Interviews
| Variable | Required | Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | If live voice interviews enabled | Google AI / Gemini API key for `/ws/interview-live` |

---

## 3. Vercel Environment Variables

### `frontend/` Project (Main Web App)
| Variable | Value | Notes |
| --- | --- | --- |
| `VITE_API_URL` | `https://api.yourdomain.com` | Used by `API_BASE`, Socket.IO client, and `/ws/interview-live` (`https://` auto-converts to `wss://`) |

### `landingPage/` Project (If deployed separately)
| Variable | Value | Notes |
| --- | --- | --- |
| `VITE_APP_URL` | `https://your-app.vercel.app` | Target URL for launch links from landing page to the main app |

---

## 4. OAuth Provider Callbacks to Update

Update authorized origins / redirect URIs after assigning your domains:

1. **Google Cloud Console (OAuth 2.0 Credentials):**
   - **Authorized JavaScript origins:**
     - `https://your-app.vercel.app`
     - `https://api.yourdomain.com`
   - **Authorized redirect URIs:**
     - `https://api.yourdomain.com/api/auth/google/callback`
     - `https://api.yourdomain.com/api/email/gmail/callback`

2. **GitHub OAuth App (Developer Settings):**
   - **Homepage URL:** `https://your-app.vercel.app`
   - **Authorization callback URL:** `https://api.yourdomain.com/api/github/callback`

3. **Microsoft Entra / Azure App Registration (if using Outlook sync):**
   - **Redirect URI (Web):** `https://api.yourdomain.com/api/email/outlook/callback`

---

## 5. Azure VM & MongoDB Atlas Checklist

- **Azure Network Security Group (NSG):** Allow inbound TCP ports `80` (HTTP/ACME) and `443` (HTTPS/WSS), plus `22` (SSH from your IP). Do **not** expose `3000`, `8000`, or `6379`.
- **MongoDB Atlas M0 Network Access:** Add the Azure VM's static public IPv4 address to the Atlas IP Access List.
- **Chrome Extension (if connecting to production):** Update `manifest.json` `host_permissions` for `https://api.yourdomain.com/*` and `https://your-app.vercel.app/*`, or set the API/Web URLs in the extension popup settings.
