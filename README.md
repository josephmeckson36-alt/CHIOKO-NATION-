# CHIOKO NATION — Full-stack website

A Node.js + SQLite music-label website with public music, audio streaming and MP3 downloads, artist profiles, artist news, WhatsApp contact, protected uploads and royalty records.

## Run locally

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env`.
3. Set a strong unique `ADMIN_PASSWORD` and a long random `SESSION_SECRET`.
4. Run `npm install`, then `npm start`.
5. Open `http://localhost:3000`.
6. Sign in with `ADMIN_USERNAME` and `ADMIN_PASSWORD`.

## Production

Use HTTPS, persistent disk storage for `data/` and `uploads/`, and a managed database/object storage for scale. Keep `.env` private.
