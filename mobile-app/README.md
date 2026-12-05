# PaintERP Android app

This is the existing React Native CLI project in `mobile-app` (not Expo).

## Run locally

Prerequisites: Node.js 22.11+, JDK 17, Android Studio/SDK, and an Android
emulator or device.

1. Start the backend and confirm `http://localhost:5000/api/v1/health` responds.
2. From this folder, run `npm start`.
3. In another terminal, run `npm run android`. Its `preandroid` step runs
   `adb reverse tcp:5000 tcp:5000`, letting a USB-connected Android device or
   emulator reach the PC backend at `http://127.0.0.1:5000/api/v1`.

If you are not using ADB reverse, use `http://10.0.2.2:5000/api/v1` for the
Android emulator, or set `API_HOST` in `src/config/api.js` to the Windows
computer's LAN IP for a physical device on the same Wi-Fi network. Android
debug builds allow cleartext HTTP for local development; release builds
disable it.

## Phase 1

Implemented:

- React Navigation authentication stack and dashboard/profile tabs.
- Five-step Distributor/Dealer registration with business details, conditional
  GSTIN collection, document selection/validation, review, upload progress, and
  pending-approval confirmation. No password is collected during registration.
- Registration requests use `POST /auth/registration-requests`; the app reads
  document requirements from `GET /auth/registration-policy`.
- Login (`POST /auth/login`) and restored sessions are limited in the mobile app
  to Distributor and Dealer accounts. Company Admins continue to use Web Admin.
- Login, session restore (`GET /auth/me`), and logout.
- JWT stored with Android Keychain; non-secret profile cache in AsyncStorage.
- Authenticated dashboard summary from `GET /reports/dashboard`.
- API error messages, loading states, and a password-help page that explains
  password reset is not implemented by the backend.

Registration documents are stored outside the public web root in
`backend/private-storage/registration-documents` by default. Set
`REGISTRATION_DOCUMENTS_DIR` to a persistent private volume in deployment.
Files are limited to 5 MB and checked by content signature; private document
retrieval requires a Super Admin token. Registration policy can be changed
through `PATCH /api/v1/auth/registration-policy` by a Super Admin. The Web Admin
configuration and approval screens are planned for Phase 2.

The existing Web Admin `/auth/register-seller` behavior is preserved until its
Phase 2 migration; the mobile app does not call that legacy endpoint. Password
reset and approval emails are not implemented by the backend yet. Seller IDs
are not supplied by the client for normal seller requests.

## Checks

Run `npm run lint`, `npm test -- --runInBand`, `npm run test:registration`
from `backend`, and from `android`, run `.\gradlew.bat assembleDebug`.

## Remaining phases

Business profile editing, product/party management, purchases, inventory,
invoices, payments, ledgers, reports beyond the dashboard, PDF sharing,
notifications, and broader role/permission screens are not yet implemented.
