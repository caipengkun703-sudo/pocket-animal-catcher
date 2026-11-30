-- Executed once by the backend migration runner inside a transaction.
CREATE TABLE admins (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username text NOT NULL UNIQUE CHECK (username = lower(username) AND length(username) BETWEEN 1 AND 128),
    password_hash text NOT NULL,
    role text NOT NULL CHECK (role IN ('admin','viewer')),
    enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE admin_sessions (
    token_hash text PRIMARY KEY,
    admin_id uuid NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (expires_at > created_at)
);
CREATE INDEX admin_sessions_admin ON admin_sessions(admin_id);
CREATE INDEX admin_sessions_expiry ON admin_sessions(expires_at);

CREATE TABLE admin_login_limits (
    key_hash text PRIMARY KEY,
    attempts integer NOT NULL CHECK (attempts >= 0),
    window_start timestamptz NOT NULL
);
CREATE INDEX admin_login_limits_window ON admin_login_limits(window_start);

CREATE TABLE admin_audit_logs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    admin_id uuid REFERENCES admins(id),
    action text NOT NULL,
    request_id text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_logs_by_admin ON admin_audit_logs(admin_id, created_at DESC);
CREATE INDEX admin_audit_logs_by_time ON admin_audit_logs(created_at DESC, id DESC);

CREATE TABLE players (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE animal_categories (
    id text PRIMARY KEY CHECK (length(trim(id)) > 0),
    name text NOT NULL,
    sort_order integer NOT NULL DEFAULT 0
);
CREATE TABLE animals (
    id text PRIMARY KEY CHECK (length(trim(id)) > 0),
    category_id text NOT NULL REFERENCES animal_categories(id),
    display_number integer NOT NULL UNIQUE CHECK (display_number > 0),
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    image_ref text,
    silhouette_ref text,
    sort_order integer NOT NULL DEFAULT 0,
    enabled boolean NOT NULL DEFAULT true
);
CREATE INDEX animals_by_category ON animals(category_id, sort_order, id);
CREATE TABLE official_levels (
    id text PRIMARY KEY CHECK (length(trim(id)) > 0),
    animal_id text NOT NULL REFERENCES animals(id),
    name text NOT NULL,
    sort_order integer NOT NULL DEFAULT 0,
    enabled boolean NOT NULL DEFAULT false,
    archived_at timestamptz,
    CHECK (archived_at IS NULL OR NOT enabled)
);
CREATE INDEX official_levels_animal ON official_levels(animal_id);
CREATE INDEX official_levels_order ON official_levels(sort_order, id) WHERE enabled;
CREATE TABLE level_versions (
    level_id text NOT NULL REFERENCES official_levels(id),
    version integer NOT NULL CHECK (version > 0),
    animal_id text NOT NULL REFERENCES animals(id),
    level_data jsonb NOT NULL CHECK (jsonb_typeof(level_data) = 'object'),
    proof jsonb NOT NULL CHECK (jsonb_typeof(proof) IN ('object','array')),
    data_sha256 text NOT NULL CHECK (data_sha256 ~ '^[0-9a-f]{64}$'),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (level_id, version),
    UNIQUE (level_id, version, animal_id)
);
CREATE TABLE publication_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    level_id text NOT NULL,
    version integer NOT NULL,
    published_by uuid NOT NULL REFERENCES admins(id),
    published_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (level_id, version) REFERENCES level_versions(level_id, version)
);
CREATE INDEX publications_by_level ON publication_records(level_id, published_at DESC);
CREATE TABLE challenge_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id uuid NOT NULL REFERENCES players(id),
    level_id text NOT NULL,
    version integer NOT NULL,
    state text NOT NULL CHECK (state IN ('active','pending_rescue','revived','won','lost','quit')),
    started_at timestamptz NOT NULL DEFAULT now(),
    ended_at timestamptz,
    CHECK ((ended_at IS NOT NULL) = (state IN ('won','lost','quit'))),
    CHECK (ended_at IS NULL OR ended_at >= started_at),
    FOREIGN KEY (level_id, version) REFERENCES level_versions(level_id, version),
    UNIQUE (id, player_id, level_id, version),
    UNIQUE (id, player_id)
);
CREATE INDEX challenges_by_player ON challenge_sessions(player_id, started_at DESC);
CREATE TABLE player_completions (
    player_id uuid NOT NULL REFERENCES players(id),
    level_id text NOT NULL,
    version integer NOT NULL,
    challenge_id uuid NOT NULL,
    completed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, level_id),
    FOREIGN KEY (challenge_id, player_id, level_id, version)
        REFERENCES challenge_sessions(id, player_id, level_id, version)
);
CREATE TABLE player_collections (
    player_id uuid NOT NULL REFERENCES players(id),
    animal_id text NOT NULL REFERENCES animals(id),
    origin_level_id text NOT NULL,
    origin_version integer NOT NULL,
    origin_challenge_id uuid NOT NULL,
    collected_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, animal_id),
    FOREIGN KEY (origin_level_id, origin_version, animal_id)
        REFERENCES level_versions(level_id, version, animal_id),
    FOREIGN KEY (origin_challenge_id, player_id, origin_level_id, origin_version)
        REFERENCES challenge_sessions(id, player_id, level_id, version)
);
CREATE TABLE player_energy (
    player_id uuid PRIMARY KEY REFERENCES players(id),
    amount integer NOT NULL CHECK (amount >= 0),
    restore_from timestamptz NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE tool_inventory (
    player_id uuid NOT NULL REFERENCES players(id),
    tool_id text NOT NULL CHECK (tool_id IN ('undo', 'extra', 'grab', 'net')),
    quantity integer NOT NULL CHECK (quantity >= 0),
    PRIMARY KEY (player_id, tool_id)
);
CREATE TABLE ad_reward_transactions (
    id uuid PRIMARY KEY,
    player_id uuid NOT NULL REFERENCES players(id),
    challenge_id uuid,
    scene text NOT NULL CHECK (scene IN ('energy','revive','undo','extra','grab','net')),
    provider text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (challenge_id, player_id) REFERENCES challenge_sessions(id, player_id)
);
CREATE INDEX ad_rewards_by_player ON ad_reward_transactions(player_id, created_at DESC);
CREATE TABLE sign_ins (
    player_id uuid NOT NULL REFERENCES players(id),
    business_day date NOT NULL,
    cycle_day integer NOT NULL CHECK (cycle_day BETWEEN 1 AND 7),
    claimed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, business_day)
);
CREATE TABLE collection_reward_claims (
    player_id uuid NOT NULL REFERENCES players(id),
    category_id text NOT NULL REFERENCES animal_categories(id),
    milestone integer NOT NULL CHECK (milestone > 0),
    claimed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, category_id, milestone)
);
CREATE TABLE operation_configs (
    config_key text NOT NULL,
    revision integer NOT NULL CHECK (revision > 0),
    value jsonb NOT NULL CHECK (jsonb_typeof(value) = 'object'),
    updated_by uuid NOT NULL REFERENCES admins(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (config_key, revision)
);
CREATE TABLE player_events (
    id uuid PRIMARY KEY,
    player_id uuid REFERENCES players(id),
    challenge_id uuid,
    level_id text,
    version integer,
    event_name text NOT NULL,
    occurred_at timestamptz NOT NULL,
    parameters jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(parameters) = 'object'),
    CHECK ((level_id IS NULL) = (version IS NULL)),
    CHECK (challenge_id IS NULL OR (player_id IS NOT NULL AND level_id IS NOT NULL)),
    FOREIGN KEY (level_id, version) REFERENCES level_versions(level_id, version),
    FOREIGN KEY (challenge_id, player_id, level_id, version) REFERENCES challenge_sessions(id, player_id, level_id, version)
);
CREATE INDEX player_events_by_name ON player_events(event_name, occurred_at DESC);
CREATE INDEX player_events_by_player ON player_events(player_id, occurred_at DESC);
