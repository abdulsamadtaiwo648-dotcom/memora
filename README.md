# MEMORA

MEMORA is a personal memory assistant. You speak or type an instruction, MEMORA shows what it understood, you confirm or correct it, and it keeps the memory and schedules a reminder.

This folder contains two apps:

| Folder | What it is |
| --- | --- |
| `mobile/` | Expo (React Native, TypeScript strict) Android-first app. Captures, understands, stores and notifies on the device. Works offline. |
| `backend/` | FastAPI service that stores captured memories and answers keyword searches over them. SQLite locally, PostgreSQL-ready. |

The portfolio website in the rest of this repository is unrelated and unchanged.

## What works in this milestone

- **Capture:** voice (on-device speech via `expo-speech-recognition`, requires a development build) and typed input.
- **Understanding:** offline rules extract the action, due time, category and hazard flag. Times are never guessed; when no exact time is given the reminder is marked "needs time".
- **Confirmation:** every capture is shown with editable action, time and category before it is saved.
- **Reminders:** Android notifications via `expo-notifications`, with Done and Snooze 10 min buttons. Reminders are re-synchronised every time the app starts.
- **Memory:** history with complete, snooze and delete; search that returns only stored memories.
- **Settings:** notification permission, voice availability, privacy notes, clear-all, and the safety disclaimer.

## Limits you should know

- MEMORA is a memory aid, not a safety system. Reminders can be late or missed when Android defers them. Keep direct supervision of cooking, heat, water, children and medication.
- Reboot recovery depends on Android and `expo-notifications` keeping scheduled notifications. MEMORA re-creates any missing ones on next launch, but this has not been tested on a rebooted device.
- Done/Snooze pressed while the app is closed are applied the next time the app opens.
- Voice needs a development build. Expo Go cannot load the speech engine; the app then falls back to typed capture.
- Mobile-to-backend sync is not wired yet. Memories are stored on the device in this version.

## Mobile app

Requirements: Node 22, Java 17+ and, for native builds, the Android SDK (`ANDROID_HOME`).

```bash
cd mobile
npm install --legacy-peer-deps   # see note below
npm test                          # Jest: interpretation, store, reminder planning, search
npm run typecheck                 # tsc --noEmit (strict)
npx eslint .                      # Expo lint rules
npx expo start                    # Metro dev server
```

Note on `--legacy-peer-deps`: `expo-router` and `@expo/metro-runtime` resolve `react-dom@19.3.1` while the SDK pins `react@19.3.0`. The peer conflict is cosmetic for this app, but it blocks plain `npm install` in this repository.

Native build (generated, not committed):

```bash
cd mobile
npx expo prebuild --platform android
cd android && ./gradlew :app:assembleDebug
```

Expo CLI commands that reach `api.expo.dev` or `reactnative.directory` need network access to those hosts.

## Backend

```bash
cd backend
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements-dev.txt
pytest
uvicorn app.main:create_app --factory --reload
```

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `MEMORA_DATABASE_URL` | `sqlite:///./memora.db` | SQLAlchemy URL. Use `postgresql+psycopg://...` in production. |
| `MEMORA_MAX_LIST_LIMIT` | `200` | Upper bound for list sizes. |

Copy `backend/.env.example` to `backend/.env` for local values. Do not commit real credentials.

### Endpoints

- `GET /health`
- `POST /v1/memories` — validated: text 1–2000 characters, timezone-aware datetimes, known category and source, no unknown fields.
- `GET /v1/memories?limit=50`
- `GET /v1/memories/search?q=...` — returns stored matches only.
- `DELETE /v1/memories/{id}`

Authentication is not implemented yet. Do not expose this service to the internet until it is added.

## Design

Dark charcoal surfaces with a single warm orange accent, following the approved reference interface. The brief's blue/violet accents were replaced by that reference's orange. Tokens live in `mobile/src/theme/tokens.ts`.

## Backend on Supabase

The backend stores memories in any Postgres database. Supabase works directly.

1. Create a Supabase project and copy its **pooler** connection string (Project Settings → Database → Connection string → Transaction pooler, port 6543).
2. Use the SQLAlchemy form with the psycopg driver and SSL:
   `postgresql+psycopg://<user>:<password>@<host>:6543/postgres?sslmode=require`
3. On the server running the backend, set these environment variables (do not commit them):
   - `MEMORA_DATABASE_URL` — the URL from step 2
   - `MEMORA_HF_TOKEN` — a Hugging Face access token (optional, enables `/v1/chat`)
   - `MEMORA_HF_MODEL` — optional, defaults to `meta-llama/Llama-3.1-8B-Instruct`
4. Start the backend: `uvicorn app.main:create_app --factory --host 0.0.0.0 --port 8000`. Tables are created on startup.

The mobile app never receives the database URL or the Hugging Face token.

## Mobile app on Supabase (direct)

The app stores and syncs memories in Supabase, protected by row-level security.

1. In Supabase, open **SQL Editor**, paste `supabase/schema.sql`, and run it.
2. Under **Authentication → Sign In / Providers**, keep **Email** enabled. Turn off **Confirm email** if you want to sign in straight after creating an account.
3. Put the public values in your build:
   - Locally: copy `mobile/.env.example` to `mobile/.env.local` and fill it in.
   - On GitHub: in the `memora` repo, go to Settings → Secrets and variables → Actions → **Variables**, and add `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
4. Rebuild the APK. In the app, open Settings → **Cloud account** and sign in.

The publishable key is safe in the app because row-level security limits each user to their own rows. Never add the service-role key to the app.

Limits: signing out keeps the phone's copy. Changes made on another phone appear only after you sign in again. Hugging Face chat is not yet wired through Supabase, so chat answers still come from the rules on the phone.
