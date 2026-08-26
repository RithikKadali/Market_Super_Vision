# BSE / NSE 52-Week High Viewer

React (Vite) app + tiny Express proxy that fetches the **52-week high** stock list
from the official **NSE** and **BSE** endpoints and lets you export to **Excel (.xlsx)**.

> A proxy is required because both exchanges block direct browser calls
> (CORS + bot protection). The proxy adds the cookies / headers / referer
> that NSE and BSE expect.

## Endpoints used

- **NSE**: `https://www.nseindia.com/api/live-analysis-data-52WeekHighStock`
  (warmed up via `https://www.nseindia.com/market-data/52-week-high-equity-market`)
- **BSE**: `https://api.bseindia.com/BseIndiaAPI/api/HighLow_NewAPI/w?HLflag=H&IndxGrpCode=99&period=52W`

## Run

```powershell
# one-time install
npm run install:all

# start proxy (:5174) + react dev server (:5173)
npm run dev
```

Open http://localhost:5173

## Telegram bot

Create a bot with [@BotFather](https://t.me/BotFather), then set the token in the same PowerShell session before starting the app:

```powershell
$env:TELEGRAM_BOT_TOKEN = 'your-bot-token'
npm run dev
```

Open your bot in Telegram and send `/start`. Then use `/ipo mainboard` or `/ipo sme` to receive the Live / Ongoing IPO table data. The bot replies to the chat that sent the command, so no hard-coded chat ID is required.

## Features

- Switch between NSE / BSE tabs
- Refresh individual exchange or both
- Live filter by symbol / name
- Download current tab as `.xlsx`, or both exchanges as a single workbook
  with one sheet per exchange

## Notes

- The exchanges may rate-limit; the proxy auto re-warms NSE cookies every 5 min.
- Field names returned by BSE/NSE occasionally change — `normalize()` in
  `client/src/App.jsx` is the single place to adjust.
- For **personal / educational use**. Respect each exchange's terms of use.
