-- =============================================================================
-- FaceChat — Supabase Database Schema (PostgreSQL)
-- =============================================================================
--
-- Run this entire file once in: Supabase Dashboard → SQL Editor → New query
--
-- Prerequisites:
--   1. Supabase project created
--   2. Authentication → Providers → Email enabled
--   3. (Dev) Disable "Confirm email" for faster local testing
--
-- Safe to re-run: uses IF NOT EXISTS, idempotent seeds, and policy drops.
-- =============================================================================


-- =============================================================================
-- 1. EXTENSIONS
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";


-- =============================================================================
-- 1b. RESET INCOMPATIBLE SCHEMA
--     Supabase starter templates use users.id UUID; FaceChat uses INTEGER ids.
--     Drops FaceChat tables only when users.id is UUID, then recreates below.
-- =============================================================================

DO $reset_incompatible$
DECLARE
    users_id_type TEXT;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'users'
    ) THEN
        RETURN;
    END IF;

    SELECT c.data_type
    INTO users_id_type
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = 'users'
      AND c.column_name = 'id';

    IF users_id_type IS DISTINCT FROM 'uuid' THEN
        RETURN;
    END IF;

    RAISE NOTICE 'FaceChat: dropping UUID-based public.users (incompatible). Tables will be recreated with INTEGER ids.';

    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

    DROP TABLE IF EXISTS public.ai_resolution_actions CASCADE;
    DROP TABLE IF EXISTS public.ai_analytics CASCADE;
    DROP TABLE IF EXISTS public.ai_system_logs CASCADE;
    DROP TABLE IF EXISTS public.ai_detection_rules CASCADE;
    DROP TABLE IF EXISTS public.ai_security_incidents CASCADE;
    DROP TABLE IF EXISTS public.audit_logs CASCADE;
    DROP TABLE IF EXISTS public.settings CASCADE;
    DROP TABLE IF EXISTS public.uploads CASCADE;
    DROP TABLE IF EXISTS public.reports CASCADE;
    DROP TABLE IF EXISTS public.blocked_users CASCADE;
    DROP TABLE IF EXISTS public.notifications CASCADE;
    DROP TABLE IF EXISTS public.stories CASCADE;
    DROP TABLE IF EXISTS public.followers CASCADE;
    DROP TABLE IF EXISTS public.friend_requests CASCADE;
    DROP TABLE IF EXISTS public.friends CASCADE;
    DROP TABLE IF EXISTS public.likes CASCADE;
    DROP TABLE IF EXISTS public.comments CASCADE;
    DROP TABLE IF EXISTS public.posts CASCADE;
    DROP TABLE IF EXISTS public.chats CASCADE;
    DROP TABLE IF EXISTS public.messages CASCADE;
    DROP TABLE IF EXISTS public.group_members CASCADE;
    DROP TABLE IF EXISTS public.groups CASCADE;
    DROP TABLE IF EXISTS public.roles CASCADE;
    DROP TABLE IF EXISTS public.users CASCADE;
END
$reset_incompatible$;


-- =============================================================================
-- 2. USERS (profiles linked to auth.users)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.users (
    id              SERIAL PRIMARY KEY,
    auth_id         UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    username        VARCHAR(50) UNIQUE NOT NULL,
    email           VARCHAR(100) UNIQUE,
    full_name       VARCHAR(100),
    profile_picture VARCHAR(500),
    bio             TEXT,
    phone           VARCHAR(20),
    gender          VARCHAR(20) CHECK (gender IN ('male', 'female', 'other', 'prefer_not_to_say')),
    date_of_birth   DATE,
    location        VARCHAR(100),
    website         VARCHAR(200),
    role            VARCHAR(20) NOT NULL DEFAULT 'user'
                        CHECK (role IN ('admin', 'user', 'sub-admin')),
    is_super_admin  BOOLEAN NOT NULL DEFAULT FALSE,
    parent_admin_id INT REFERENCES public.users(id) ON DELETE SET NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    is_blocked      BOOLEAN NOT NULL DEFAULT FALSE,
    last_seen       TIMESTAMPTZ,
    online_status   VARCHAR(20) NOT NULL DEFAULT 'offline'
                        CHECK (online_status IN ('online', 'offline', 'away')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade legacy INTEGER-based partial installs (skip if users.id is UUID — handled in §1b)
DO $migrate_users$
DECLARE
    users_id_type TEXT;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'users'
    ) THEN
        RETURN;
    END IF;

    SELECT c.data_type
    INTO users_id_type
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = 'users'
      AND c.column_name = 'id';

    IF users_id_type = 'uuid' THEN
        RAISE EXCEPTION
            'public.users still has UUID id. Re-run from section 1b or drop public.users manually, then run this file again.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'auth_id'
    ) THEN
        ALTER TABLE public.users
            ADD COLUMN auth_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'is_super_admin'
    ) THEN
        ALTER TABLE public.users ADD COLUMN is_super_admin BOOLEAN NOT NULL DEFAULT FALSE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'parent_admin_id'
    ) THEN
        ALTER TABLE public.users
            ADD COLUMN parent_admin_id INT REFERENCES public.users(id) ON DELETE SET NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'online_status'
    ) THEN
        ALTER TABLE public.users
            ADD COLUMN online_status VARCHAR(20) NOT NULL DEFAULT 'offline';
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'password'
    ) THEN
        ALTER TABLE public.users DROP COLUMN password;
    END IF;
END
$migrate_users$;


-- =============================================================================
-- 3. AUTH TRIGGER — auto-create profile on sign-up
-- =============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    uname TEXT;
BEGIN
    uname := COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'username'), ''),
        split_part(NEW.email, '@', 1)
    );
    uname := regexp_replace(lower(uname), '[^a-z0-9_]', '_', 'g');

    IF length(uname) < 3 THEN
        uname := 'user_' || substr(replace(NEW.id::text, '-', ''), 1, 8);
    END IF;

    WHILE EXISTS (SELECT 1 FROM public.users WHERE username = uname) LOOP
        uname := uname || floor(random() * 900 + 100)::int;
    END LOOP;

    INSERT INTO public.users (auth_id, username, email, full_name, role, is_active)
    VALUES (
        NEW.id,
        uname,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', uname),
        'user',
        TRUE
    );

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();


-- =============================================================================
-- 4. ROLES
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.roles (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(50) UNIQUE NOT NULL,
    permissions JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.roles (name, permissions) VALUES
    ('admin', '{"users": ["create", "edit", "delete", "block"], "posts": ["manage"], "settings": ["manage"]}'::jsonb),
    ('user',  '{"users": ["view"], "posts": ["create", "edit", "delete"], "chat": ["send", "receive"]}'::jsonb)
ON CONFLICT (name) DO NOTHING;


-- =============================================================================
-- 5. SOCIAL — groups, posts, comments, likes
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.groups (
    id            SERIAL PRIMARY KEY,
    name          VARCHAR(100) NOT NULL,
    description   TEXT,
    group_picture VARCHAR(500),
    created_by    INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    is_private    BOOLEAN NOT NULL DEFAULT FALSE,
    max_members   INT NOT NULL DEFAULT 500,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.group_members (
    id        SERIAL PRIMARY KEY,
    group_id  INT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    user_id   INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role      VARCHAR(20) NOT NULL DEFAULT 'member'
                  CHECK (role IN ('admin', 'moderator', 'member')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_muted  BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.posts (
    id               SERIAL PRIMARY KEY,
    user_id          INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    content          TEXT,
    post_type        VARCHAR(20) NOT NULL DEFAULT 'text'
                         CHECK (post_type IN ('text', 'image', 'video', 'mixed')),
    media_urls       JSONB NOT NULL DEFAULT '[]'::jsonb,
    privacy          VARCHAR(20) NOT NULL DEFAULT 'public'
                         CHECK (privacy IN ('public', 'friends', 'private')),
    location         VARCHAR(200),
    feeling          VARCHAR(50),
    is_pinned        BOOLEAN NOT NULL DEFAULT FALSE,
    like_count       INT NOT NULL DEFAULT 0,
    comment_count    INT NOT NULL DEFAULT 0,
    share_count      INT NOT NULL DEFAULT 0,
    original_post_id INT REFERENCES public.posts(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.comments (
    id         SERIAL PRIMARY KEY,
    post_id    INT NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
    user_id    INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    content    TEXT NOT NULL,
    parent_id  INT REFERENCES public.comments(id) ON DELETE CASCADE,
    like_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.likes (
    id         SERIAL PRIMARY KEY,
    user_id    INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    post_id    INT REFERENCES public.posts(id) ON DELETE CASCADE,
    comment_id INT REFERENCES public.comments(id) ON DELETE CASCADE,
    like_type  VARCHAR(20) NOT NULL DEFAULT 'like'
                   CHECK (like_type IN ('like', 'love', 'haha', 'wow', 'sad', 'angry')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, post_id, comment_id)
);


-- =============================================================================
-- 6. MESSAGING — messages & chats
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.messages (
    id              SERIAL PRIMARY KEY,
    sender_id       INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    receiver_id     INT REFERENCES public.users(id) ON DELETE CASCADE,
    group_id        INT REFERENCES public.groups(id) ON DELETE CASCADE,
    content         TEXT NOT NULL,
    message_type    VARCHAR(20) NOT NULL DEFAULT 'text'
                        CHECK (message_type IN ('text', 'image', 'video', 'audio', 'file', 'gif')),
    file_url        VARCHAR(500),
    file_name       VARCHAR(255),
    file_size       INT,
    reply_to        INT REFERENCES public.messages(id) ON DELETE SET NULL,
    is_edited       BOOLEAN NOT NULL DEFAULT FALSE,
    edited_at       TIMESTAMPTZ,
    is_deleted      BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at      TIMESTAMPTZ,
    is_pinned       BOOLEAN NOT NULL DEFAULT FALSE,
    reaction_data   JSONB,
    delivery_status VARCHAR(20) NOT NULL DEFAULT 'sent'
                        CHECK (delivery_status IN ('sent', 'delivered', 'seen')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.chats (
    id              SERIAL PRIMARY KEY,
    user1_id        INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    user2_id        INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    last_message_id INT REFERENCES public.messages(id) ON DELETE SET NULL,
    is_archived     BOOLEAN NOT NULL DEFAULT FALSE,
    is_muted        BOOLEAN NOT NULL DEFAULT FALSE,
    is_pinned       BOOLEAN NOT NULL DEFAULT FALSE,
    unread_count    INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user1_id, user2_id)
);


-- =============================================================================
-- 7. RELATIONSHIPS — friends, followers
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.friends (
    id           SERIAL PRIMARY KEY,
    user1_id     INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    user2_id     INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    status       VARCHAR(20) NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'accepted', 'blocked')),
    requested_by INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user1_id, user2_id)
);

CREATE TABLE IF NOT EXISTS public.friend_requests (
    id          SERIAL PRIMARY KEY,
    sender_id   INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    receiver_id INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    status      VARCHAR(20) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
    message     TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (sender_id, receiver_id)
);

CREATE TABLE IF NOT EXISTS public.followers (
    id           SERIAL PRIMARY KEY,
    follower_id  INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    following_id INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (follower_id, following_id)
);


-- =============================================================================
-- 8. STORIES & NOTIFICATIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.stories (
    id         SERIAL PRIMARY KEY,
    user_id    INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    media_url  VARCHAR(500) NOT NULL,
    media_type VARCHAR(20) NOT NULL DEFAULT 'image'
                   CHECK (media_type IN ('image', 'video')),
    caption    TEXT,
    duration   INT NOT NULL DEFAULT 10,
    viewers    JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id         SERIAL PRIMARY KEY,
    user_id    INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    type       VARCHAR(30) NOT NULL
                   CHECK (type IN ('message', 'like', 'comment', 'friend_request', 'follow', 'mention', 'system')),
    title      VARCHAR(200),
    content    TEXT,
    data       JSONB,
    is_read    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =============================================================================
-- 9. MODERATION & UPLOADS
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.blocked_users (
    id         SERIAL PRIMARY KEY,
    blocker_id INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    blocked_id INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    reason     TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS public.reports (
    id                  SERIAL PRIMARY KEY,
    reporter_id         INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    reported_user_id    INT REFERENCES public.users(id) ON DELETE SET NULL,
    reported_post_id    INT REFERENCES public.posts(id) ON DELETE SET NULL,
    reported_comment_id INT REFERENCES public.comments(id) ON DELETE SET NULL,
    reason              VARCHAR(100) NOT NULL,
    description         TEXT,
    status              VARCHAR(20) NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending', 'reviewing', 'resolved', 'dismissed')),
    admin_notes         TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.uploads (
    id          SERIAL PRIMARY KEY,
    user_id     INT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    file_name   VARCHAR(255) NOT NULL,
    file_url    VARCHAR(500) NOT NULL,
    file_type   VARCHAR(50),
    file_size   INT,
    upload_type VARCHAR(20) NOT NULL
                    CHECK (upload_type IN ('profile', 'post', 'message', 'story', 'other')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =============================================================================
-- 10. SETTINGS & AUDIT
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.settings (
    id            SERIAL PRIMARY KEY,
    user_id       INT REFERENCES public.users(id) ON DELETE CASCADE,
    setting_key   VARCHAR(100) NOT NULL,
    setting_value TEXT,
    setting_type  VARCHAR(20) NOT NULL DEFAULT 'string'
                      CHECK (setting_type IN ('string', 'boolean', 'number', 'json')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_global_key
    ON public.settings (setting_key) WHERE user_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_settings_user_key
    ON public.settings (user_id, setting_key) WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id          SERIAL PRIMARY KEY,
    user_id     INT REFERENCES public.users(id) ON DELETE SET NULL,
    action      VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50),
    entity_id   INT,
    details     JSONB,
    ip_address  VARCHAR(45),
    user_agent  TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =============================================================================
-- SECTION: AI_SECURITY_MONITORING
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.ai_security_incidents (
    id                        SERIAL PRIMARY KEY,
    incident_type             VARCHAR(30) NOT NULL,
    severity                  VARCHAR(20) NOT NULL,
    title                     VARCHAR(255) NOT NULL,
    description               TEXT,
    detection_method          VARCHAR(100),
    affected_users            JSONB,
    metadata                  JSONB,
    status                    VARCHAR(20) NOT NULL DEFAULT 'detected',
    ai_resolution_available   BOOLEAN NOT NULL DEFAULT FALSE,
    ai_resolution_description TEXT,
    resolution_type           VARCHAR(20) NOT NULL DEFAULT 'pending',
    resolution_details        JSONB,
    resolved_at               TIMESTAMPTZ,
    created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_detection_rules (
    id                  SERIAL PRIMARY KEY,
    rule_name           VARCHAR(100) UNIQUE NOT NULL,
    rule_type           VARCHAR(30) NOT NULL,
    description         TEXT,
    detection_pattern   JSONB,
    severity            VARCHAR(20) NOT NULL DEFAULT 'medium',
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    auto_resolve        BOOLEAN NOT NULL DEFAULT FALSE,
    resolution_strategy JSONB,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_resolution_actions (
    id                 SERIAL PRIMARY KEY,
    incident_id        INT NOT NULL REFERENCES public.ai_security_incidents(id) ON DELETE CASCADE,
    action_type        VARCHAR(50) NOT NULL,
    action_description TEXT,
    action_parameters  JSONB,
    execution_status   VARCHAR(20) NOT NULL DEFAULT 'pending',
    execution_result   JSONB,
    executed_at        TIMESTAMPTZ,
    executed_by        VARCHAR(50) NOT NULL DEFAULT 'AI_SYSTEM',
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_system_logs (
    id         SERIAL PRIMARY KEY,
    log_level  VARCHAR(20) NOT NULL,
    component  VARCHAR(100),
    message    TEXT,
    context    JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_analytics (
    id              SERIAL PRIMARY KEY,
    metric_name     VARCHAR(100) NOT NULL,
    metric_value    DECIMAL(20, 4),
    metric_unit     VARCHAR(20),
    timestamp       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    additional_data JSONB
);


-- =============================================================================
-- 11. INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_users_username       ON public.users (username);
CREATE INDEX IF NOT EXISTS idx_users_email          ON public.users (email);
CREATE INDEX IF NOT EXISTS idx_users_auth_id        ON public.users (auth_id);
CREATE INDEX IF NOT EXISTS idx_users_role           ON public.users (role);
CREATE INDEX IF NOT EXISTS idx_users_parent_admin   ON public.users (parent_admin_id);

CREATE INDEX IF NOT EXISTS idx_groups_created_by    ON public.groups (created_by);
CREATE INDEX IF NOT EXISTS idx_group_members_group  ON public.group_members (group_id);
CREATE INDEX IF NOT EXISTS idx_group_members_user   ON public.group_members (user_id);

CREATE INDEX IF NOT EXISTS idx_messages_sender      ON public.messages (sender_id);
CREATE INDEX IF NOT EXISTS idx_messages_receiver    ON public.messages (receiver_id);
CREATE INDEX IF NOT EXISTS idx_messages_group       ON public.messages (group_id);
CREATE INDEX IF NOT EXISTS idx_messages_created     ON public.messages (created_at);

CREATE INDEX IF NOT EXISTS idx_chats_user1          ON public.chats (user1_id);
CREATE INDEX IF NOT EXISTS idx_chats_user2          ON public.chats (user2_id);

CREATE INDEX IF NOT EXISTS idx_posts_user           ON public.posts (user_id);
CREATE INDEX IF NOT EXISTS idx_posts_created        ON public.posts (created_at);
CREATE INDEX IF NOT EXISTS idx_posts_privacy        ON public.posts (privacy);

CREATE INDEX IF NOT EXISTS idx_comments_post        ON public.comments (post_id);
CREATE INDEX IF NOT EXISTS idx_comments_user        ON public.comments (user_id);
CREATE INDEX IF NOT EXISTS idx_comments_parent      ON public.comments (parent_id);

CREATE INDEX IF NOT EXISTS idx_likes_user           ON public.likes (user_id);
CREATE INDEX IF NOT EXISTS idx_likes_post           ON public.likes (post_id);

CREATE INDEX IF NOT EXISTS idx_friends_user1        ON public.friends (user1_id);
CREATE INDEX IF NOT EXISTS idx_friends_user2        ON public.friends (user2_id);
CREATE INDEX IF NOT EXISTS idx_friends_status       ON public.friends (status);

CREATE INDEX IF NOT EXISTS idx_friend_requests_sender   ON public.friend_requests (sender_id);
CREATE INDEX IF NOT EXISTS idx_friend_requests_receiver ON public.friend_requests (receiver_id);

CREATE INDEX IF NOT EXISTS idx_followers_follower   ON public.followers (follower_id);
CREATE INDEX IF NOT EXISTS idx_followers_following  ON public.followers (following_id);

CREATE INDEX IF NOT EXISTS idx_stories_user         ON public.stories (user_id);
CREATE INDEX IF NOT EXISTS idx_stories_expires      ON public.stories (expires_at);

CREATE INDEX IF NOT EXISTS idx_notifications_user   ON public.notifications (user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_read   ON public.notifications (is_read);

CREATE INDEX IF NOT EXISTS idx_reports_status       ON public.reports (status);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user      ON public.audit_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action    ON public.audit_logs (action);

CREATE INDEX IF NOT EXISTS idx_ai_incidents_type    ON public.ai_security_incidents (incident_type);
CREATE INDEX IF NOT EXISTS idx_ai_incidents_severity ON public.ai_security_incidents (severity);
CREATE INDEX IF NOT EXISTS idx_ai_incidents_status  ON public.ai_security_incidents (status);
CREATE INDEX IF NOT EXISTS idx_ai_incidents_severity_status
    ON public.ai_security_incidents (severity, status);
CREATE INDEX IF NOT EXISTS idx_ai_incidents_created_severity
    ON public.ai_security_incidents (created_at, severity);

CREATE INDEX IF NOT EXISTS idx_ai_rules_type        ON public.ai_detection_rules (rule_type);
CREATE INDEX IF NOT EXISTS idx_ai_rules_active      ON public.ai_detection_rules (is_active);

CREATE INDEX IF NOT EXISTS idx_ai_actions_incident  ON public.ai_resolution_actions (incident_id);
CREATE INDEX IF NOT EXISTS idx_ai_actions_status    ON public.ai_resolution_actions (execution_status);

CREATE INDEX IF NOT EXISTS idx_ai_logs_level        ON public.ai_system_logs (log_level);
CREATE INDEX IF NOT EXISTS idx_ai_logs_component    ON public.ai_system_logs (component);
CREATE INDEX IF NOT EXISTS idx_ai_logs_level_time   ON public.ai_system_logs (log_level, created_at);

CREATE INDEX IF NOT EXISTS idx_ai_analytics_metric  ON public.ai_analytics (metric_name);
CREATE INDEX IF NOT EXISTS idx_ai_analytics_time    ON public.ai_analytics (timestamp);


-- =============================================================================
-- 12. SEED DATA
-- =============================================================================

-- Global app settings (public registration enabled)
INSERT INTO public.settings (user_id, setting_key, setting_value, setting_type)
SELECT NULL, v.key, v.val, v.typ
FROM (VALUES
    ('site_name',           'FaceChat', 'string'),
    ('site_description',    'Connect with friends and the world', 'string'),
    ('allow_registration',  'true', 'boolean'),
    ('max_file_size',       '10485760', 'number'),
    ('allowed_file_types',  '["jpg","jpeg","png","gif","mp4","mp3","pdf","doc","docx"]', 'json')
) AS v(key, val, typ)
WHERE NOT EXISTS (
    SELECT 1 FROM public.settings s
    WHERE s.user_id IS NULL AND s.setting_key = v.key
);

-- AI detection rules
INSERT INTO public.ai_detection_rules
    (rule_name, rule_type, description, detection_pattern, severity, auto_resolve, resolution_strategy)
VALUES
    ('sql_injection_attempt', 'security', 'Detects SQL injection patterns in requests',
     '{"patterns": ["(?i)(union\\s+select)", "(?i)(or\\s+1\\s*=\\s*1)", "(?i)(drop\\s+table)", "(?i)(exec\\s*\\()", "(?i)(waitfor\\s+delay)"], "locations": ["query_params", "body"]}'::jsonb,
     'critical', TRUE,
     '{"actions": ["block_user", "send_alert"], "block_duration": 86400, "alert_recipients": ["admin"]}'::jsonb),

    ('xss_attempt', 'security', 'Detects XSS attack patterns',
     '{"patterns": ["(?i)<script", "(?i)javascript:", "(?i)onerror\\s*=", "(?i)onload\\s*=", "(?i)document\\.(cookie|location)"], "locations": ["query_params", "body", "headers"]}'::jsonb,
     'high', TRUE,
     '{"actions": ["block_user", "send_alert"], "block_duration": 3600, "alert_recipients": ["admin"]}'::jsonb),

    ('rate_limit_violation', 'api_abuse', 'Detects excessive API requests',
     '{"threshold": {"requests_per_minute": 100, "requests_per_hour": 1000}, "window": "sliding"}'::jsonb,
     'medium', TRUE,
     '{"actions": ["adjust_rate_limit", "send_alert"], "new_limit": 10, "alert_recipients": ["admin"]}'::jsonb),

    ('suspicious_login_pattern', 'user_behavior', 'Detects unusual login patterns',
     '{"indicators": ["multiple_failed_attempts", "rapid_location_change", "unusual_time_access"], "thresholds": {"failed_attempts": 5, "time_window_minutes": 15}}'::jsonb,
     'high', FALSE,
     '{"actions": ["send_alert"], "alert_recipients": ["admin"]}'::jsonb),

    ('database_connection_pool_exhaustion', 'database', 'Detects database connection issues',
     '{"thresholds": {"active_connections": 800, "idle_connections": 100}, "percentage_warning": 80}'::jsonb,
     'critical', TRUE,
     '{"actions": ["optimize_database", "send_alert"], "alert_recipients": ["admin"]}'::jsonb),

    ('api_response_time_degradation', 'performance', 'Detects slow API responses',
     '{"thresholds": {"response_time_ms": 3000, "error_rate_percent": 5}, "window_minutes": 5}'::jsonb,
     'medium', TRUE,
     '{"actions": ["clear_cache", "send_alert"], "alert_recipients": ["admin"]}'::jsonb),

    ('file_upload_anomaly', 'security', 'Detects suspicious file upload patterns',
     '{"indicators": ["large_file_size", "multiple_uploads", "unusual_file_type"], "thresholds": {"max_size_mb": 100, "max_per_minute": 10}}'::jsonb,
     'high', TRUE,
     '{"actions": ["block_user", "send_alert"], "block_duration": 3600, "alert_recipients": ["admin"]}'::jsonb),

    ('memory_usage_high', 'system_error', 'Detects high memory usage',
     '{"thresholds": {"usage_percent": 85, "available_mb": 500}}'::jsonb,
     'high', TRUE,
     '{"actions": ["clear_cache", "send_alert"], "alert_recipients": ["admin"]}'::jsonb)
ON CONFLICT (rule_name) DO NOTHING;


-- =============================================================================
-- 13. ROW LEVEL SECURITY
-- =============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read public profiles" ON public.users;
CREATE POLICY "Users can read public profiles"
    ON public.users FOR SELECT
    USING (is_active = TRUE AND is_blocked = FALSE);

DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
CREATE POLICY "Users can update own profile"
    ON public.users FOR UPDATE
    USING (auth.uid() = auth_id);


-- =============================================================================
-- 14. UPDATED_AT TRIGGER (users)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS users_set_updated_at ON public.users;
CREATE TRIGGER users_set_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();


-- =============================================================================
-- Done. Promote your account to admin after first sign-up:
--
--   UPDATE public.users
--   SET role = 'admin', is_super_admin = true
--   WHERE email = 'you@example.com';
-- =============================================================================
