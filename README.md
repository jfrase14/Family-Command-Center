# Family Command Center

A responsive, original family planning web app for GitHub Pages. No build tools, server runtime, or framework are required for the frontend. Family members can use it from their phones or a computer.

## What it does

- **Overview:** See upcoming plans, outstanding date polls, childcare needs, unclaimed gifts, and things that need your attention.
- **Plans:** Create birthdays, holidays, gatherings, trips, vacations, and other events. Poll on multiple possible dates (or a confirmed date). Set the duration for multi-day plans and optionally include a start time, location, and description.
- **Date polls:** Everyone can vote Yes, Maybe, or No on each option. Results display counts and who responded. An organizer or family admin confirms the date, closing the poll.
- **Activity ideas:** Once a date is confirmed, family members RSVP, suggest activities, add descriptions and estimated costs, and vote Interested, Maybe, or Pass. For a group-total expense, the cost is divided equally among the interested users. For a per-person expense, the estimated total is multiplied by the number interested. Each participant sees their own estimated share.
- **Calendar:** Confirmed date ranges, tentative start dates, and childcare requests in a monthly calendar. Phones also have a list of that month's entries.
- **Childcare:** Request a specific same-day time window and let one family member volunteer. Requests display open or covered status.
- **Gifts:** Organize ideas by recipient, with occasion, price, description, and optional product link. Reserve an item, mark it purchased, or release it. The unique reservation prevents two simultaneous claims in shared mode.
- **Family:** Sign in, create or join invite-code-protected family groups, switch between groups, edit your display name, and invite other family members.

## Files

| File | Purpose |
| --- | --- |
| index.html | App entry point |
| styles.css | Responsive visual layout |
| app.js | Interface, workflows, local demo and shared-data connection |
| config.js | Public Supabase project URL/key configuration |
| supabase-setup.sql | Database tables, authentication-based access policies and family functions |
| .nojekyll | Publish raw static files through GitHub Pages |
| tests/smoke.cjs | Dependency-free functional smoke test for local demo logic |

## 1. Try the demo

The shipped config.js has blank settings. The app will start in local demo mode with fictional example plans.

You can create events, vote, switch demo profiles (Jordan, Alex, Morgan, Sam), see the split change, and reserve gifts. Demo changes live only in the browser's local storage. Do not enter actual sensitive details until you have configured the shared backend.

To run locally with Python:

    python -m http.server 8000

Open http://localhost:8000. Alternatively, deploy to GitHub Pages first (see below).

## 2. Publish on GitHub Pages

If you already have a Family-Command-Center repository, make a backup or commit your existing files first.

1. Extract this ZIP.
2. Upload the contents of the extracted folder to the root of your repository (not a nested folder). You can upload README.md, the SQL file, and tests too; they contain no credentials or family data.
3. Commit the changes to main.
4. In the repository, open **Settings → Pages**.
5. Under Build and deployment, choose **Deploy from a branch**.
6. Choose **main** and **/(root)**, then Save.
7. After deployment, open its generated Pages link. For a repository called Family-Command-Center under the username jfrase14, the typical address would be https://jfrase14.github.io/Family-Command-Center/ — verify the exact address in your Pages settings.

If you see the demo dashboard, the frontend is working. GitHub Pages hosts the site files, not the shared family database.

GitHub's instructions: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

## 3. Enable actual shared family data

A GitHub Pages site alone cannot securely store or synchronize user accounts and shared records. The app is designed to use Supabase as its backend.

### A. Set up a Supabase project

1. Create a **new** Supabase project at https://supabase.com/dashboard.
2. In the project, open **SQL Editor** and create a new query.
3. Paste the full contents of supabase-setup.sql, then Run.
   - It creates the family groups, memberships and records tables, row-level security (RLS), role and membership checks, and invite functions.
   - Run this setup on a fresh project once. The script is transactional and intentionally does not drop or overwrite any existing tables.
4. In the project's Authentication settings, enable email/password sign-in and choose whether email confirmation is required.
5. In Authentication → URL Configuration, set the **Site URL** and add the actual GitHub Pages URL (including the repository path and trailing slash, if applicable) to additional redirect URLs. This is needed for confirmation and reset links.
6. Find the project's API URL and a **public publishable key** (or legacy public anon key) in its Connect/API configuration.

### B. Configure the frontend

Replace the two blank values in config.js:

    window.FAMILY_CONFIG = {
      supabaseUrl: "https://YOUR-PROJECT-REF.supabase.co",
      supabaseKey: "YOUR-PUBLIC-PUBLISHABLE-OR-ANON-KEY"
    };

Commit just the configuration change to GitHub. Do not include a service role key, secret key, database password, private invite code, or real family records in the repository.

The public project URL and public key are intended for browser use. The SQL policies enforce access by signed-in users' membership.

Reload the Pages deployment. Instead of demo mode, it should show the sign-in page.

### C. Invite the family

1. Create your account with your email and password.
2. Depending on your auth configuration, confirm your email before signing in.
3. Select **Create a family**; set your name and family workspace name.
4. Open **Family** and copy the invite code.
5. Send relatives the site's URL and invite code privately.
6. They create their own account, choose **Join a family**, enter their name and the code, and can then see the shared dashboard.
7. The group creator is the family admin. Organizers can edit their own plans; the admin can also edit plans, activities, gifts, and childcare requests. Only the member who cast a vote can change it. The family admin can rotate the group invite code if it was shared unintentionally.

Never post the invite code publicly. All people who join the same family group can see the group's data.

### D. Verify before sharing real data

Use two test accounts and two browser profiles/incognito windows:

1. Create a family with Account A and join it with Account B.
2. Create a date poll using A; refresh B.
3. Vote differently in both accounts and confirm the counts reflect both replies.
4. Set a confirmed date with A; on B, RSVP and suggest an activity.
5. Vote Interested from both accounts and verify the cost split.
6. Check that simultaneous attempts to reserve the same gift result in only one reservation.
7. Verify a third account, not in the group, cannot see any group data. Create another family to confirm isolation.
8. Test account sign-in, password reset, and sign-out.

The backend uses independent rows for votes and unique claim IDs to avoid overwriting other users' individual responses. The app refreshes every 20 seconds while visible, on window focus, or when you click Refresh. This is not a real-time push system.

Supabase references:
- Authentication: https://supabase.com/docs/reference/javascript/auth-signinwithpassword
- Sign-up: https://supabase.com/docs/reference/javascript/auth-signup
- Row-level security: https://supabase.com/docs/guides/database/postgres/row-level-security

## Current scope and limitations

- This is a first-version planning tool, not a payment processor. Cost splitting is an estimate, in USD, rounded for display. It assumes one participant per interested account, not one participant per household member, unless each person uses a separate account.
- Activity votes are not binding commitments, and the current app does not collect payments.
- One date poll option is a possible starting date; duration applies equally to all options. Childcare requests are for within a single day and use one volunteer per request.
- The app stores full calendar dates. No automatic Google/Outlook calendar synchronization, SMS/email event reminders, external trip booking, or notifications beyond in-app status and authentication messages.
- Gift claims are visible to every adult who belongs to the same family workspace. There is no gift-recipient secrecy or child account permission model.
- Account access is based on an invite code and membership. Rotating the code blocks future use of the old code, but does not remove existing members. There is no in-app member removal or promotion; an authorized Supabase administrator can manage memberships through the project dashboard. Avoid storing confidential or safety-critical information until you have tested access and configured account management for your needs.
- If a confirmed plan is rescheduled, previous RSVPs and activity votes remain visible; members should revisit their responses.
- Demo data stays local and does not migrate to the shared database when you enable Supabase.
- The hosted database schema and live multi-account authentication cannot be fully integration-tested without a configured Supabase project. Run the two-account verification above.

## Development check

Run:

    node --check app.js
    node tests/smoke.cjs

The included smoke test covers core demo-mode logic in a minimal DOM harness. It does not replace full interactive browser testing, mobile device layout review, or backend integration/security testing.
