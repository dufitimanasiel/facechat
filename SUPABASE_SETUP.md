# FaceChat + Supabase Setup

FaceChat now uses **Supabase PostgreSQL** for data and **Supabase Auth** for sign-up and login. Users can create their own accounts from the Register page.

## 1. Create a Supabase project

1. Go to [https://supabase.com](https://supabase.com) and create a project.
2. Note your **Project URL**, **anon key**, and **service role key** (Settings → API).
3. Copy the **Database connection string** (Settings → Database → Connection string → URI, pooler mode).

## 2. Run the database schema

1. Open **SQL Editor** in the Supabase dashboard.
2. Paste and run the full contents of `database/supabase.sql`.
3. Confirm tables were created under **Table Editor**.

## 3. Enable authentication

1. Go to **Authentication → Providers → Email**.
2. Enable Email provider.
3. For development, you may disable “Confirm email” under **Authentication → Providers → Email** so sign-up works immediately.

## 4. Create your first admin (optional)

After signing up through the app:

```sql
UPDATE users SET role = 'admin', is_super_admin = true WHERE email = 'your@email.com';
```

Or create an admin via Supabase Auth dashboard, then run the same `UPDATE`.

## 5. Configure environment files

**Backend** (`backend/.env`):

```env
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJ...
DATABASE_URL=postgresql://postgres.xxxx:password@aws-0-region.pooler.supabase.com:6543/postgres
PORT=5000
CLIENT_URL=http://localhost:5173
```

**Frontend** (`frontend/.env`):

```env
VITE_API_BASE_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

## 6. Install and run

```bash
cd backend && npm install && npm run dev
cd frontend && npm install && npm run dev
```

- Frontend: http://localhost:5173 (Vite default)
- Backend API: http://localhost:5000

## Features

All existing FaceChat features remain:

- Feed, posts, likes, comments
- Real-time messaging (Socket.io)
- Friends, groups, stories, notifications
- Admin dashboard and AI monitoring
- **New:** Public registration at `/register`

## Troubleshooting

| Issue | Fix |
|-------|-----|
| `column "auth_id" does not exist` | Re-run **`database/supabase.sql`** from the top — it migrates legacy `users` tables automatically. |
| `parent_admin_id` / incompatible types (integer vs uuid) | You had a Supabase template `users` table with UUID `id`. Re-run **`database/supabase.sql`** from the top — section 1b drops incompatible tables and recreates them. Auth users in `auth.users` are kept; you may need to sign up again for a new profile row. |
| `Database connection failed` | Check `DATABASE_URL` and that `database/supabase.sql` ran successfully |
| `Not authorized` on API calls | Ensure login returns a token; check `SUPABASE_SERVICE_ROLE_KEY` |
| Profile not found after signup | Re-run schema; verify `handle_new_user` trigger exists |
| CORS errors | Set `CLIENT_URL` to your frontend origin |
