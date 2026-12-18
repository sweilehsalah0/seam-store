# SÉRAM Admin

A separate Next.js application for the SÉRAM store administration portal.

## Deployment

Configure the Vercel project with:
- Root Directory: `admin-console`
- Framework: Next.js
- Production branch: `main`

Required environment variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_STORE_URL`

The portal only signs in existing users. It does not expose public sign-up. The root page calls Supabase Auth `getUser()` and requires a matching `user_roles.role = 'admin'` row before rendering the dashboard.

Never add a Supabase secret/service-role key to this application.
