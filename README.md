# TransLogix — ERP Autotrasporti Tincu Sergiu

Aplicație pentru gestionarea flotei, a scadențelor, a arhivei de documente și un asistent AI.

- **Interfață:** React + Vite (`src/`)
- **API:** Netlify Server cu Hono (`netlify/server/index.ts`, rute `/api/*`)
- **Date:** Netlify Database (Postgres + Drizzle, schema în `db/schema.ts`)
- **Fișiere:** Netlify Blobs (store `documents`)
- **Autentificare:** Netlify Identity; doar `OWNER_EMAIL` și persoanele din „Echipă” au acces
- **AI:** Claude prin Netlify AI Gateway

Schimbări de schemă: editează `db/schema.ts`, apoi `npx drizzle-kit generate --name <descriere>`.
