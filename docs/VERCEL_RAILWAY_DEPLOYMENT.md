# Vercel frontend with a Railway API

Vercel's static Vite deployment does not run `server/index.js`. Without a backend, `/api/*` requests return 404 and login, signup, and saved data fail. This deployment keeps API requests on the Vercel origin through the included proxy, preserving the existing secure session cookie.

## Deploy the backend

1. Create a Railway service from this repository. The included `railway.json` builds the existing Dockerfile and checks `/api/health`.
2. Add a Railway volume mounted at `/var/lib/vester`.
3. Set these variables in the Railway service:
   - `NODE_ENV=production`
   - `HOST=0.0.0.0`
   - `APP_URL=https://vester-ai-nine.vercel.app`
   - `DATABASE_PATH=/var/lib/vester/tutor.sqlite`
   - `DOCUMENT_STORAGE_PATH=/var/lib/vester/documents`
   - `JWT_SECRET` to a long, unique random secret
4. Generate a public HTTPS domain for the Railway service. Wait until `https://<railway-domain>/api/health` returns a healthy response.
5. For calls across restrictive firewalls and NATs, configure a publicly reachable coturn-compatible relay in Railway:
   - `CHAT_ICE_TURN_URLS=turn:turn.example.org:3478,turns:turn.example.org:5349`
   - `CHAT_ICE_TURN_SHARED_SECRET` to the relay's REST-auth shared secret
   - Optionally set `CHAT_ICE_STUN_URLS`; by default the app uses Google's public STUN endpoint.

The app issues short-lived TURN credentials to signed-in chat users; the shared secret stays on the backend. STUN alone can connect many networks but cannot relay media when peer-to-peer paths are blocked. Text messages and call signaling use the public Vester API; clients must use the deployed HTTPS app rather than `localhost` to communicate across the internet.

## Connect Vercel

In Vercel project settings, add `BACKEND_URL=https://<railway-domain>` for the Production environment, then redeploy. Do not add a trailing path or `/api` to the URL. Ensure the `api/` functions and `vercel.json` are included in the deployed source; a local-only or untracked file is not included in Git-based Vercel deployments. The catch-all function forwards single-segment API paths, and the explicit `/api/:group/:path*` rewrite routes nested paths through `api/proxy.js` to the same handler. Both routes preserve request bodies, response statuses, and session cookies.

Verify nested routes as well as health: `GET /api/health` should return the backend health JSON, and a credential-free `POST /api/auth/register` with `{}` should return a JSON validation error from the app (not Vercel's plain-text `404 NOT_FOUND`). The frontend uses same-origin `/api/...` URLs, so a preview deployment sends requests to that preview's Vercel domain.

For temporary routing diagnostics, set `API_PROXY_DIAGNOSTICS=true` in the Vercel environment and redeploy. Function logs then record only the HTTP method, URL path (without query parameters), and backend status; they never log request bodies, passwords, cookies, or tokens. Remove the variable and redeploy after troubleshooting.

Keep provider credentials in Railway's environment settings, not Vercel's frontend build variables. Set `RESEND_API_KEY` and a verified `EMAIL_FROM` if account verification and password-reset email delivery are required.

## Database and operations

The current application runtime uses SQLite, so the Railway persistent volume is required and should be backed up. `POSTGRES_URL` alone does not switch the application to PostgreSQL; its data layer is not yet migrated. Keep a single Railway API replica while using SQLite. The repository's local Docker Compose deployment remains an alternative to Railway.
