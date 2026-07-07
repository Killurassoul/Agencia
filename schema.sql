create extension if not exists "pgcrypto";

create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  shopify_url text not null,
  shopify_token text,
  plan text not null check (plan in ('Essentiel', 'Croissance')),
  agent_name text not null,
  agent_tone text not null,
  language text not null default 'Francais',
  domain text,
  is_active boolean not null default true,
  mrr_usd numeric(12, 2) not null default 0,
  agent_type text not null default 'sales' check (agent_type in ('faq', 'sales', 'premium', 'volume')),
  ai_provider text,
  ai_model text,
  estimated_monthly_cost_usd numeric(12, 6) not null default 0,
  estimated_conversations_month integer not null default 0,
  estimated_messages_conversation integer not null default 0,
  created_at timestamptz not null default now()
);

alter table clients add column if not exists agent_type text not null default 'sales';
alter table clients add column if not exists ai_provider text;
alter table clients add column if not exists ai_model text;
alter table clients add column if not exists estimated_monthly_cost_usd numeric(12, 6) not null default 0;
alter table clients add column if not exists estimated_conversations_month integer not null default 0;
alter table clients add column if not exists estimated_messages_conversation integer not null default 0;

create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  session_id text not null,
  status text not null default 'normal' check (status in ('lead', 'escalated', 'normal')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (client_id, session_id)
);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system', 'tool')),
  content text not null,
  tokens_used integer not null default 0,
  timestamp timestamptz not null default now()
);

create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  conversation_id uuid references conversations(id) on delete set null,
  email text not null,
  intent_score integer not null default 0 check (intent_score between 0 and 100),
  captured_at timestamptz not null default now()
);

create table if not exists knowledge_base (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  category text not null default 'general',
  question text not null,
  answer text not null,
  created_at timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  shopify_id text not null,
  name text not null,
  description text,
  price numeric(12, 2) not null default 0,
  image_url text,
  product_url text,
  created_at timestamptz not null default now(),
  unique (client_id, shopify_id)
);

create table if not exists api_usage (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references clients(id) on delete set null,
  date date not null default current_date,
  tokens_input integer not null default 0,
  tokens_output integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  model text not null default 'claude-sonnet',
  created_at timestamptz not null default now()
);

create table if not exists admins (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text,
  created_at timestamptz not null default now()
);

create table if not exists settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists clients_created_at_idx on clients(created_at desc);
create index if not exists conversations_client_started_idx on conversations(client_id, started_at desc);
create index if not exists conversations_status_idx on conversations(status);
create index if not exists messages_conversation_timestamp_idx on messages(conversation_id, timestamp asc);
create index if not exists leads_client_captured_idx on leads(client_id, captured_at desc);
create index if not exists knowledge_base_client_idx on knowledge_base(client_id);
create index if not exists products_client_idx on products(client_id);
create index if not exists api_usage_client_date_idx on api_usage(client_id, date desc);

create or replace function calculate_api_usage_cost()
returns trigger as $$
declare
  input_rate numeric := 0.0000008;
  output_rate numeric := 0.000004;
begin
  if new.model in ('gemini-2.5-flash-lite', 'openai-gpt-4.1-nano') then
    input_rate := 0.0000001;
    output_rate := 0.0000004;
  elsif new.model = 'openai-gpt-4.1-mini' then
    input_rate := 0.0000004;
    output_rate := 0.0000016;
  elsif new.model = 'gemini-2.5-flash' then
    input_rate := 0.0000003;
    output_rate := 0.0000025;
  elsif new.model = 'anthropic-claude-sonnet' then
    input_rate := 0.000002;
    output_rate := 0.00001;
  end if;

  new.cost_usd :=
    coalesce(new.tokens_input, 0) * input_rate +
    coalesce(new.tokens_output, 0) * output_rate;
  return new;
end;
$$ language plpgsql;

drop trigger if exists api_usage_calculate_cost on api_usage;
create trigger api_usage_calculate_cost
before insert or update of tokens_input, tokens_output on api_usage
for each row execute function calculate_api_usage_cost();

create or replace function touch_settings_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists settings_touch_updated_at on settings;
create trigger settings_touch_updated_at
before update on settings
for each row execute function touch_settings_updated_at();

alter table clients enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table leads enable row level security;
alter table knowledge_base enable row level security;
alter table products enable row level security;
alter table api_usage enable row level security;
alter table admins enable row level security;
alter table settings enable row level security;
