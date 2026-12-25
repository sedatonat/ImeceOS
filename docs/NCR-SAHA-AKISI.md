# NCR site flow (M6)

Design: the "SOPS008XA · NCR Site Flow v1" canvas. Flow: **start with QR → (optional) pin on the floor plan → Chat → Detail → General**.

## Setup
1. Run `supabase/migrations/0013_ncr_saha_akisi.sql` in the Supabase SQL editor (adds columns to the existing `ncr` table, deletes no data).
2. Storage: the existing `attachments` bucket is used. NCR media goes under `ncr/<ncr_id>/…`, floor plans under `plans/<project_id>/…`, uploaded directly from the browser (no server action size limit).
3. `/app/site/ncr/locations` → pick a project, add Block › Floor › Room, attach the floor plan (PNG/JPG) to the floor, print QR labels.

## Screens
| Path | What it does |
|---|---|
| `/app/site/ncr` | List: assigned to me, my teams, open, overdue, draft |
| `/app/site/ncr/scan` | Scan a QR (in the app if the browser supports it; otherwise the phone camera). Without a QR, search or type it |
| `/app/site/ncr/loc/<qr>` | The page a QR opens: location recognised, open NCRs, mark on plan, open an NCR |
| `/app/site/ncr/plan` | Pin by tapping the floor plan (0–1 relative, stored with the plan revision) |
| `/app/site/ncr/<id>?sekme=sohbet` (chat) | Photo / video / voice recording / file / note. Commands: `/assign` (responsible; `/assign onay …` approver, `/assign takip …` follower) `@Name` (mention, sends a notification) `/po` `/meeting` `/task` `/wps` `/cost` `/severity` `/due` `/title`. Turkish spellings are also accepted. Write commands at the end of the line. |
| `/app/site/ncr/<id>?sekme=detay` (detail) | Summary of the chat: location+pin, title, severity, evidence, notes, multiple links, responsible parties, back-charge |
| `/app/site/ncr/<id>?sekme=genel` (general) | Life cycle, what is expected at this stage, close-out evidence, cost (estimated / actual) |

## Rules
- Draft → Open: title and at least one responsible party (team, person or company).
- Open → Corrective action: root cause.
- Corrective action → Verification: corrective action + at least one piece of close-out evidence.
- Verification → Close-out approval: verification note. Close-out approval → Closed: approver (consultant / client).
- When an order is linked, the WPS and cost codes on its lines are added as **suggestions**; they are confirmed in Detail.

## M7 · Teams, notifications, room QR, all platforms
Setup: run `supabase/migrations/0014_ekip_bildirim_qr.sql`. Vercel environment variables: `CRON_SECRET` (long random string), `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `NEXT_PUBLIC_SITE_URL`. Reminders, escalation and the 24-hour rule run in the database (`nc_remind`, pg_cron, 08:30 Turkey time) and need none of these; the variables are only for e-mail and phone notices. `vercel.json` calls the job for those once a day at 08:35 (the free Vercel plan allows nothing more frequent); keep it between 08:00 and 08:59, otherwise the summary does not go out. To send held e-mails every hour call `/api/cron/ncr` from an external scheduler (header: `Authorization: Bearer <CRON_SECRET>`; the key is not accepted in the URL).

| Path | What it does |
|---|---|
| `/app/teams` | Teams (head office / project), members (lead / member / deputy), automatic membership rule, assignment routing (everyone · lead first · round robin) |
| `/app/notifications` | Notification centre (all, waiting on me, mentions, unread) |
| `/app/account/notifications` | Personal preferences: category × e-mail / push, quiet hours, daily digest |
| `/admin/notifications` | Event × channel rules, escalation levels, environment check |
| `/app/site/ncr/qr` | Room QR codes: pick a floor, tick, 50×50 / 70×100 / A4 labels, renew QR, add rooms in bulk |
| `/q/<code>` | The short address in the QR. Counts the scan and goes to the location page; without a session, returns there after sign-in |
| `/.well-known/*` | When `IOS_APP_IDS` / `ANDROID_*` are set, the QR opens in the app on phones that have it installed |
| `nc_remind()` | One line a morning per person: due within 2 days, overdue, raised (+1 lead, +3 project quality, +7 project manager + head office quality; half the time for critical); lead-first 24-hour rule |
| `/api/cron/ncr` | E-mails and phone notices held during quiet hours, daily digest |

Screen layout: phone (<768) top bar + menu drawer, NCR in tabs; tablet (≥1024) NCR list on the left; desktop (≥1280) list + chat + General / Detail on the right. The site can be added to the home screen (manifest).

## M8 · Push notifications and e-mail replies
Migration: `0033_push_eposta_yanit.sql` (`push_subscriptions`, `notifications.push_wanted/pushed_at`, duplicate protection for e-mail entries).

**Push notifications (web push, no native app needed)**
- Setup: `npx web-push generate-vapid-keys` → add `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (mailto:…) to Vercel. Redeploy.
- User: Account › My notification preferences › "Turn on for this device". Each device (phone, desktop, tablet) registers separately; it can be removed from the list and checked with a test notification.
- Platforms: directly in browsers on Android (Chrome/Edge/Firefox/Samsung), Windows, Mac, Linux. iPhone/iPad: iOS 16.4+, Safari › Share › Add to Home Screen, then open from the home screen icon and turn on.
- Rule: sent if the event rule's "Instant" column (Admin › Notification rules) AND the person's "Push" preference are on. A critical NCR assignment is always sent. During quiet hours it is held; the cron (hourly) sends what has been waiting within the last 24 hours, unless it has been read in the app meanwhile.
- Clicking marks the notification as read and opens the NCR (`public/sw.js` → `/app/notifications/open/<id>`). Expired subscriptions (404/410) are deleted automatically.

**E-mail reply → NCR chat (Resend Inbound)**
- Setup: in Resend › Domains enable receiving for a subdomain (e.g. `reply.example.com`) and add the MX record to DNS. Resend › Webhooks › `https://<site>/api/inbound/email`, event `email.received`; enter the signing secret as `RESEND_WEBHOOK_SECRET` and the domain as `INBOUND_EMAIL_DOMAIN` in Vercel.
- The Reply-To of NCR notification e-mails becomes `ncr+<ncr-id>.<signature>@INBOUND_EMAIL_DOMAIN`; a note below the e-mail says you can write to the chat by replying.
- Incoming reply: Svix signature verified → address signature verified → sender address matched to an active user with NCR edit permission → quoted old message, signature and "Sent from my iPhone" removed → added to the chat in that user's name, labelled "by email". Attachments (at most 10, up to 25 MB; small inline signature images excluded) are added as evidence files. The responsible parties and followers get a batched notification every 15 minutes.
- `/commands` and `@mentions` in e-mail are not executed; they go in as plain text (security: an e-mail sender can be spoofed; commands only from a signed-in user).
- If `INBOUND_SECRET` (or, without it, `RESEND_WEBHOOK_SECRET`) changes, reply addresses in old e-mails become invalid.

## Next steps
- Native iOS/Android app (not yet; QR and notification links are ready).
- Checking the SPF/DKIM result for sender verification of reply e-mails (if Resend provides it in the headers).
