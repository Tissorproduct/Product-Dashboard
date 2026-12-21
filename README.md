# LEKA Product Management Dashboard

Website: https://tissorproduct.github.io/Product-Dashboard/

- `index.html` — the dashboard page (Home, Tracking Kerjaan, module pages).
- `config.js` — the two connection values: the Apps Script Web app URL and the Google OAuth Client ID. Both are safe to be public.
- `apps-script/` — a copy of the Google Apps Script code that reads the Google Sheets. The live copy runs in Apps Script, not here.

No business data is stored in this repository. All data stays in Google Sheets and is only returned to people who sign in with a Google account that is listed in **LEKA Dashboard — Database › Users** (Active = TRUE).
