# Starting the worker

`/api/cron` is what sends reminders, alerts, broadcasts and the morning
briefing. Nothing goes out unless something calls it.

## Why nothing has ever been sent

`vercel.json` asks Vercel to call it once a day. Vercel only runs crons on a
**production** deployment, and this app is deployed from `mvp-rebuild` as a
preview, so the call never comes. On 29 Dec 2026 the outbox held 24 rows,
every one with `attempts = 0`. They had not failed. Nobody had tried. All 24 are
alerts to the owner about test bookings; none is to a customer.

Setting `CRON_SECRET` did not change that. It lets the route accept a call; it
does not make one.

A production deployment would not be enough either. The free plan allows one run
a day, at 08:00 UTC, which is 16:00 in Kuala Lumpur. The morning briefing is only
queued between 08:00 and 12:00 local time, so it would never go out.

## Before you switch it on

Do these in order. Email comes first, because a failed message is tried three
times and then marked `failed`: without a working domain the first real
reminders are used up on failures.

1. **Connect the sending mailbox.** On `/master`, in the Email section, connect
   an `automology.ai` Google mailbox. That needs no DNS changes. The other way is
   to verify `automology.ai` in Resend and set `EMAIL_FROM`; a connected mailbox
   is used first. Never use `automology.com`: it belongs to somebody else.

2. **See one email arrive.** Make a test booking on a business's page with your
   own address. The confirmation should reach you, and:

   ```sql
   select created_at, kind, status, error from email_log order by created_at desc limit 5;
   ```

   With Resend, this also turns on the sign-in codes at `/my/<business>`: until an
   email has got through, that page says codes can't be sent.

3. **Clear the old queue.** Run `db/0068_expire_old_queue.sql`. It shows what is
   waiting, then cancels what is more than an hour old. Nothing is deleted.

4. **Run `db/0068_outreach.sql`.** Until it has run, the worker answers
   `run_0068_first` and sends nothing. The older functions would send months-old
   messages, and offers nobody could unsubscribe from.

5. **Look at which rules are on.** Four were already switched on by 29 December,
   and they start working as soon as the worker does.

   ```sql
   select t.slug, a.kind from automations a join tenants t on t.id = a.tenant_id
    where a.is_on order by 1, 2;
   ```

6. **Check the address can be reached without signing in to Vercel.** Open
   `https://<your-app>/api/health` in a private browser window.

   - You see JSON: carry on.
   - You see a Vercel sign-in page: Deployment Protection is on, and it blocks
     both options below. It also blocks your customers, because every link in
     every email (`/b/…`, `/review/…`, `/u/…`) lands on that same page. Change it
     in Vercel → the project → Settings → Deployment Protection.

7. **Use the address customers should see.** Links in the emails are built from
   whatever address the scheduler calls. Use the real site's address, not one
   with a random code in it, which stays on an old version.

Use **one** of the options below. Both at once is harmless but pointless.

---

## Option A: Supabase calls it (recommended)

Free, and the secret stays in your own database. Uses `pg_cron` (the clock),
`pg_net` (the web request) and Vault (where the secret is kept).

**1. Turn on the extensions.** Supabase → Database → Extensions. Enable `pg_cron`
and `pg_net`. Vault is already on.

**2. Store the two values.** Supabase → Integrations → Vault → Secrets → Add new
secret. Using this screen keeps the secret out of the SQL editor's history.

| Name | Value |
|---|---|
| `cron_secret` | the same value as `CRON_SECRET` in Vercel |
| `cron_origin` | `https://<your-app>`, with no slash at the end |

**3. Schedule it.** In the SQL editor. This is not part of any migration, so
running the files in `db/` never starts sending by accident.

```sql
-- Every 15 minutes. The secret is read from Vault on each run, so changing it
-- there is enough and it never appears in the job's own text.
-- Running this again replaces the job rather than adding a second one.
select cron.schedule(
  'automology-outreach',
  '*/15 * * * *',
  $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets
             where name = 'cron_origin') || '/api/cron',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets
        where name = 'cron_secret')),
    -- the default gives up long before 25 emails have been sent
    timeout_milliseconds := 55000
  );
  $$
);
```

**4. Check it.** Wait for the next quarter hour, then:

```sql
-- did the clock fire?
select status, return_message, start_time
  from cron.job_run_details order by start_time desc limit 5;

-- what did the app answer? 200 is good. See the table at the end for the rest.
select status_code, left(content, 300), error_msg, created
  from net._http_response order by created desc limit 5;
```

The first query only says the request was handed over. The second is the one that
tells you it worked.

**To stop it:**

```sql
select cron.unschedule('automology-outreach');
```

---

## Option B: cron-job.org calls it

Free, and needs nothing in the database. The difference is that your
`CRON_SECRET` is then stored by someone else.

1. Create an account at cron-job.org and choose **Create cronjob**.
2. **URL**: `https://<your-app>/api/cron`
3. **Schedule**: every 15 minutes.
4. **Advanced → Headers**: add `Authorization` with the value
   `Bearer <CRON_SECRET>`. Avoid the `?key=` form of the address: it works, but
   it leaves the secret in logs.
5. **Request method**: GET.
6. Save, then use **Test run** and read the response.
7. Turn on the notification for failed runs.

---

## Is it working?

| Answer from `/api/cron` | Meaning |
|---|---|
| `200` with `"ok":true` | Working. `queued`, `sent`, `failed` and `expired` are counts for this run |
| `200` with `"ok":false` | It ran, but `problems` lists something that went wrong |
| `401` from the app, `"unauthorised"` | The secret does not match `CRON_SECRET` in Vercel |
| `401` or a redirect with a web page | Vercel's Deployment Protection. See step 6 above |
| `503 cron_not_configured` | `CRON_SECRET` is not set on that deployment. Redeploy after setting it |
| `503 run_0068_first` | `db/0068_outreach.sql` has not been run. Nothing was sent |
| `500` | A database error. The Vercel log has the message |

In the database:

```sql
select source, status, attempts, error, created_at, sent_at
  from outbox order by created_at desc limit 20;

-- when each switched-on rule was last looked at
select t.slug, a.kind, a.last_run_at, a.sent_count
  from automations a join tenants t on t.id = a.tenant_id
 where a.is_on order by 1, 2;
```

`/master` also warns when messages have been waiting more than two hours.

A run sends up to 25 messages, so a large broadcast takes several. Reminders and
alerts always go ahead of marketing.
