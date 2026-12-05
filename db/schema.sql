-- Sika schema. Safe to run again: every statement is "if not exists".
-- Keep semicolons out of comments and strings: scripts/migrate.mjs splits on them.

-- Sign-in tables. Names and columns are fixed by @auth/pg-adapter.
create table if not exists users (
  id serial primary key,
  name varchar(255),
  email varchar(255) unique,
  "emailVerified" timestamptz,
  image text,
  display_name varchar(40),
  created_at timestamptz not null default now()
);

create table if not exists accounts (
  id serial primary key,
  "userId" integer not null references users(id) on delete cascade,
  type varchar(255) not null,
  provider varchar(255) not null,
  "providerAccountId" varchar(255) not null,
  refresh_token text,
  access_token text,
  expires_at bigint,
  id_token text,
  scope text,
  session_state text,
  token_type text,
  unique (provider, "providerAccountId")
);

create table if not exists sessions (
  id serial primary key,
  "userId" integer not null references users(id) on delete cascade,
  expires timestamptz not null,
  "sessionToken" varchar(255) not null unique
);

create table if not exists verification_token (
  identifier text not null,
  expires timestamptz not null,
  token text not null,
  primary key (identifier, token)
);

-- Our own data. place_id is the OpenStreetMap id, such as node/123.
-- A favorite keeps its own copy of the place details, visible only to the person who saved it.
create table if not exists favorites (
  user_id integer not null references users(id) on delete cascade,
  place_id text not null,
  name text not null,
  category text not null,
  kind text,
  lat double precision not null,
  lng double precision not null,
  created_at timestamptz not null default now(),
  primary key (user_id, place_id)
);

-- Named groups of saved places, visible only to their owner. A listed place is always a saved place,
-- so removing a favorite also takes it off every list. The two-column references keep one person's
-- list from holding rows that belong to another.
create table if not exists lists (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create unique index if not exists lists_name on lists (user_id, lower(name));

create table if not exists list_items (
  list_id integer not null,
  user_id integer not null,
  place_id text not null,
  added_at timestamptz not null default now(),
  primary key (list_id, place_id),
  foreign key (list_id, user_id) references lists (id, user_id) on delete cascade,
  foreign key (user_id, place_id) references favorites (user_id, place_id) on delete cascade
);
create index if not exists list_items_favorite on list_items (user_id, place_id);

create table if not exists reviews (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  place_id text not null,
  rating smallint not null check (rating between 1 and 5),
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, place_id)
);
create index if not exists reviews_place on reviews (place_id);
-- Optional ratings beside the overall one.
alter table reviews add column if not exists service_rating smallint check (service_rating between 1 and 5);
alter table reviews add column if not exists food_rating smallint check (food_rating between 1 and 5);
alter table reviews add column if not exists value_rating smallint check (value_rating between 1 and 5);
alter table reviews add column if not exists cleanliness_rating smallint check (cleanliness_rating between 1 and 5);

-- Reports are against (author, place), so deleting and re-posting a review does not clear them.
create table if not exists review_reports (
  reporter_id integer not null references users(id) on delete cascade,
  author_id integer not null references users(id) on delete cascade,
  place_id text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  primary key (reporter_id, author_id, place_id)
);
create index if not exists review_reports_target on review_reports (author_id, place_id);

-- One current "still open?" answer per person per place.
create table if not exists confirmations (
  user_id integer not null references users(id) on delete cascade,
  place_id text not null,
  status text not null check (status in ('open', 'gone')),
  confirmed_at timestamptz not null default now(),
  primary key (user_id, place_id)
);
create index if not exists confirmations_place on confirmations (place_id);

create table if not exists fact_votes (
  user_id integer not null references users(id) on delete cascade,
  place_id text not null,
  fact text not null,
  value boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, place_id, fact)
);
create index if not exists fact_votes_place on fact_votes (place_id);

create table if not exists rate_events (
  user_id integer not null references users(id) on delete cascade,
  action text not null,
  at timestamptz not null default now()
);
create index if not exists rate_events_lookup on rate_events (user_id, action, at);

-- Recent uses of "Ask", to limit them. visitor is a code that changes daily, not an address.
create table if not exists ask_events (
  visitor text not null,
  at timestamptz not null default now()
);
create index if not exists ask_events_lookup on ask_events (visitor, at);

-- Review photos. The files live in Vercel Blob and must be deleted there before these rows go.
-- slot limits a review to 3 photos even when uploads arrive at the same time.
create table if not exists review_photos (
  id serial primary key,
  review_id integer not null references reviews(id) on delete cascade,
  slot smallint not null check (slot between 1 and 3),
  url text not null,
  thumb_url text not null,
  width integer not null,
  height integer not null,
  sha256 text not null,
  created_at timestamptz not null default now(),
  unique (review_id, slot),
  unique (review_id, sha256)
);

-- Reports are against (author, place, image), so uploading the same file again does not clear them.
create table if not exists photo_reports (
  reporter_id integer not null references users(id) on delete cascade,
  author_id integer not null references users(id) on delete cascade,
  place_id text not null,
  sha256 text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  primary key (reporter_id, author_id, place_id, sha256)
);
create index if not exists photo_reports_target on photo_reports (author_id, place_id, sha256);
