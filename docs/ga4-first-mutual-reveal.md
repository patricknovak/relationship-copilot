# GA4 north star: `first_mutual_reveal_completed`

**Property:** `G-3HE7V5FTSR`  
**GTM container (marketing pages):** `GTM-NT4DZRHK`  
**Exact event:** `first_mutual_reveal_completed`

## Funnel (invite → join → reveal)

| Step | Event name | Key event? | Claim RPC | When |
|---|---|---|---|---|
| Invite left the product | `invite_sent` | No | `claim_funnel_step(..., 'invite_sent')` | Successful `sendEmailInvite`, or Text/WhatsApp/Copy/Share via `markInviteShared` — **not** on connection create alone |
| Partner accepted | `partner_joined` | No | `claim_funnel_step(..., 'partner_joined')` | After successful `accept_invite` (covers AutoAcceptInvite) |
| First mutual reveal | `first_mutual_reveal_completed` | **Yes** | `claim_first_mutual_reveal_ga4` | First revealed instance on the connection |

Claims live in `connection_funnel_steps` (0018) and `connection_first_reveal_ga4` (0017). Each step fires **at most once** per connection. GA4 MP payloads stay anonymous (no user, connection, or invite IDs). Claim/RPC failures log `[ga4]` and never break invite, join, or reveal.

Migration **0018** must be applied on prod before `invite_sent` / `partner_joined` claims succeed (same rollout pattern as 0017).

## What fires (north star)

When a connection’s **first** mutual reveal completes (both members have shared;
`prompt_instances.status` flips to `revealed` and it is that connection’s only
revealed instance), the server sends this event once via the GA4 Measurement
Protocol. The send is scheduled with Next.js `after()` so it survives the
serverless response, and a DB claim (`claim_first_mutual_reveal_ga4`) ensures
concurrent final submits produce **at most one** event per connection.

Funnel siblings `invite_sent` and `partner_joined` are measured the same way
(MP + `after()` + once-only claim) but are **not** key events.

It does **not** fire the north-star for:

- landing / marketing pageviews
- invite sent alone (`invite_sent` is a separate funnel event)
- partner joined before reveal (`partner_joined` is a separate funnel event)
- Premium checkout (separate secondary funnel — not this north star)
- Rel activation drip email opens/clicks (**drip = NO SEND / drafts only**)

## Why Measurement Protocol (not a GTM tag on `/connections`)

GTM loads only on the public marketing surface (`web/lib/analytics.ts`).
Authenticated routes (`/connections`, `/account`, `/onboarding`, `/auth`,
`/invite`) never load the container; if it was loaded on a public page first,
the property's own off switch (`ga-disable-…`) is set while on them.

Every page address the tag is given, including the page before and moves within
the site, comes from `analyticsAddress` (`web/lib/analyticsAddress.ts`): IDs and
codes in the path become `[id]`, and the query keeps only `utm_*` and Google
click IDs. So sign-in is always reported as `/login`, never with its `next=`.

The north-star conversion (and funnel siblings) therefore land in the **same
GA4 property** (`G-3HE7V5FTSR`) from the server, with an anonymous `client_id`
and **no** user, connection, or invite identifiers.

Marketing traffic still arrives through GTM `GTM-NT4DZRHK`.

## Production env

Set in Vercel (Production):

```bash
GA4_MEASUREMENT_ID=G-3HE7V5FTSR
GA4_API_SECRET=...   # Admin → Data streams → Web stream → Measurement Protocol API secrets
GA4_CLIENT_ID_SALT=...  # HMAC salt for stable pseudonymous client_id (Worker secret)
NEXT_PUBLIC_GTM_ID=GTM-NT4DZRHK
```

Unset Measurement Protocol secrets ⇒ tracking no-ops (correct for local/preview).
Missing `GA4_CLIENT_ID_SALT` also fails closed (no MP send).

Generate and set the salt on the Worker (from `web/`):

```bash
openssl rand -hex 32
npx wrangler secret put GA4_CLIENT_ID_SALT --name relationship-copilot
```

Funnel MP events fire only when the acting user's analytics consent cookie is
`granted` (mirrors the banner localStorage choice). Denied or unknown → no send.
Cron / other-partner paths have no consent record → no send.

## Admin: mark as Key event ON

After a real (or DebugView) completion lands the event:

1. Open GA4 property **G-3HE7V5FTSR**.
2. **Admin → Data display → Events** (or **Configure → Events**).
3. Find the exact name `first_mutual_reveal_completed`.
4. Turn **Key event** **ON** for that row only.
5. Do **not** promote funnel siblings (`invite_sent`, `partner_joined`,
   `premium_checkout_started`) or any email/drip activity as this north star.

Until Key event is ON and Brand QA has a labeled pull, digests should say
**not measured** for mutual-reveal completions.

## Rel activation drip

**NO SEND.** Drafts only — do not send Rel activation drip mail, and do not
count draft opens/clicks as conversions or digest rows.

## Brand QA checklist

- [ ] Event fires **once** when the first mutual reveal completes.
- [ ] No north-star fire on landing, invite alone, partner join alone, Premium checkout, or drip drafts.
- [ ] Funnel events `invite_sent` / `partner_joined` fire once each when those steps happen (not key events).
- [ ] Event name is exactly `first_mutual_reveal_completed`.
- [ ] Property `G-3HE7V5FTSR` (marketing via GTM `GTM-NT4DZRHK`).
- [ ] Admin Key event ON; labeled [GA4] counts only after that.
