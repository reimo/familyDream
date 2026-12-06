# @familydream/app

One Expo (SDK 58) app for **web, iOS and Android** — see the root [README](../../README.md) for how to run it.

- Routes: `src/app/` (expo-router). `(auth)` sign-in, `(app)` signed-in tabs: `real/` + `family/` (parents), `play/`, `chores/`, `learn/`, `trophies/` (everyone).
- Shared client: `src/lib/` (typed API client, auth/session, token storage).
- Components: `src/components/` (shell + real money), `src/features/` (game, lessons, explainer charts).
- API URL: `EXPO_PUBLIC_API_URL` (default `http://localhost:4300`, Android emulator `http://10.0.2.2:4300`).
