# Sahayak AI – frontend

React 19 · Vite · React Router · Framer Motion · Recharts · Lucide · Socket.IO client. Plain CSS design system (`src/styles`).

```bash
npm install
npm run dev      # http://localhost:5173  (proxies /api and /socket.io to http:localhost:5000/api/v1)
npm run build
npm run lint
```

Auth is an httpOnly cookie set by the backend – no token is stored in JS. In production set `VITE_API_URL` (e.g. `https://api.example.com/api/v1`) and `VITE_SOCKET_URL`, and make sure the backend's `CLIENT_URL` contains the site's origin.

```
src/
  components/ ui · layout · charts · ai · complaints · forms · dashboard · common
  context/    AuthProvider, NotificationProvider (Socket.IO)
  hooks/      useQuery, useAuth, useNotifications, …
  pages/      auth · citizen · officer · worker · admin · shared
  routes/     AppRoutes (lazy, role-guarded), guards, navigation
  services/   http.js (fetch wrapper), api.js (all endpoints), socket.js
  styles/     tokens · base · components · layout · pages
  utils/      constants (mirror backend), status, format, validators
```
Roles → home: citizen `/citizen/dashboard`, officer `/officer/dashboard`, worker `/worker/dashboard`, admin `/admin/dashboard`.
