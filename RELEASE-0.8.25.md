# Noetory Classroom 0.8.25

Apply the update over 0.8.24. The teacher account pilot is available on the Node/Render build. Create a separate Render staging service with its own persistent data directory (PAPERDESK_DATA). Leave account mode disabled on the service where you teach until the pilot has been verified.

## Enable the pilot

Create a Supabase project and enable email/password sign-in. Disable public sign-ups. Provision a confirmed test account for yourself and separate confirmed accounts for your pilot teachers through Supabase Authentication. Configure the following environment variables in Render.

| Variable | Value |
| --- | --- |
| `NOETORY_TEACHER_ACCOUNTS` | `1` |
| `NOETORY_ORIGIN` | Exact HTTPS origin of the staging service or its custom domain |
| `NOETORY_SUPABASE_URL` | Supabase project URL |
| `NOETORY_SUPABASE_PUBLISHABLE_KEY` | Supabase project publishable key |
| `NOETORY_OWNER_EMAILS` | Your account email |
| `NOETORY_TEACHER_EMAILS` | Comma-separated list of invited teachers |

Open `/teach` to sign in. Students still use their class code. Each teacher sees their own classes and account preferences. A browser with the existing legacy class credential can claim that class after signing in on the same origin. The separate staging service starts with its own data.

From your owner dashboard, the Live classrooms section lists teachers who have signed in at least once and shows where a teacher board has reported activity within the last 45 seconds. Open a classroom and use the whiteboard selector to view the teacher or a student. The monitor is read-only. Teacher previews are temporary and refresh periodically. Test using a teacher window, an owner window with a separate browser profile, and a student window on a test class.

Pilot access is managed through the email allowlist and Supabase. To revoke a teacher's access, remove their email from the Render allowlist and redeploy. This release does not include checkout, trial expiry, or self-service password recovery.
