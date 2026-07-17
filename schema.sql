create extension if not exists "pgcrypto";

create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  shopify_url text,
  shopify_token text,
  sector text,
  plan text not null check (plan in ('Essentiel', 'Croissance')),
  agent_name text not null,
  agent_tone text not null,
  language text not null default 'Francais',
  domain text,
  is_active boolean not null default true,
  mrr_usd numeric(12, 2) not null default 0,
  agent_type text not null default 'conseiller_premium',
  ai_provider text,
  ai_model text,
  estimated_monthly_cost_usd numeric(12, 6) not null default 0,
  estimated_conversations_month integer not null default 0,
  estimated_messages_conversation integer not null default 0,
  billing_plan text not null default 'starter',
  subscription_status text not null default 'trialing',
  trial_ends_at timestamptz,
  stripe_customer_id text,
  stripe_subscription_id text,
  created_at timestamptz not null default now()
);

alter table clients alter column shopify_url drop not null;
alter table clients add column if not exists sector text;
alter table clients add column if not exists agent_type text not null default 'sales';
alter table clients add column if not exists ai_provider text;
alter table clients add column if not exists ai_model text;
alter table clients add column if not exists estimated_monthly_cost_usd numeric(12, 6) not null default 0;
alter table clients add column if not exists estimated_conversations_month integer not null default 0;
alter table clients add column if not exists estimated_messages_conversation integer not null default 0;
alter table clients add column if not exists billing_plan text not null default 'starter';
alter table clients add column if not exists subscription_status text not null default 'trialing';
alter table clients add column if not exists trial_ends_at timestamptz;
alter table clients add column if not exists stripe_customer_id text;
alter table clients add column if not exists stripe_subscription_id text;

create table if not exists commercial_plans (
  id text primary key,
  name text not null,
  price_usd numeric(12, 2) not null,
  setup_fee_usd numeric(12, 2) not null default 0,
  included_conversations integer not null,
  max_agents integer not null default 1,
  channels text[] not null default array['web_widget'],
  features jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into commercial_plans (id, name, price_usd, setup_fee_usd, included_conversations, max_agents, channels, features)
values
  ('starter', 'Starter', 99, 149, 1000, 1, array['web_widget'], '["Widget web", "Source manuelle/CSV", "Dashboard simple"]'::jsonb),
  ('pro', 'Pro', 249, 299, 5000, 3, array['web_widget','whatsapp'], '["WhatsApp + Widget", "Sources multi-catalogues", "Suivi couts IA", "Support prioritaire"]'::jsonb),
  ('business', 'Business', 499, 599, 15000, 10, array['web_widget','whatsapp'], '["Multi-agents", "SLA", "Onboarding accompagne", "Optimisation marge"]'::jsonb),
  ('agency', 'Agency', 999, 1200, 50000, 50, array['web_widget','whatsapp'], '["Marque blanche", "Multi-clients", "Reporting avance", "Accompagnement croissance"]'::jsonb)
on conflict (id) do update set
  name = excluded.name,
  price_usd = excluded.price_usd,
  setup_fee_usd = excluded.setup_fee_usd,
  included_conversations = excluded.included_conversations,
  max_agents = excluded.max_agents,
  channels = excluded.channels,
  features = excluded.features,
  is_active = true;

create table if not exists subscriptions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  plan_id text not null references commercial_plans(id),
  status text not null default 'trialing',
  current_period_start timestamptz,
  current_period_end timestamptz,
  stripe_customer_id text,
  stripe_subscription_id text,
  checkout_session_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references clients(id) on delete set null,
  subscription_id uuid references subscriptions(id) on delete set null,
  amount_usd numeric(12, 2) not null default 0,
  status text not null default 'pending',
  provider text not null default 'stripe',
  provider_payment_id text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists prospects (
  id uuid primary key default gen_random_uuid(),
  company_name text not null,
  contact_name text,
  email text,
  phone text,
  sector text,
  expected_volume integer,
  message text,
  status text not null default 'new',
  created_at timestamptz not null default now()
);

create table if not exists agent_profiles (
  id text primary key,
  label text not null,
  system_prompt text not null,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

insert into agent_profiles (id, label, system_prompt, config)
values
  (
    'faq_economique',
    'FAQ economique',
    'Tu es un agent SAV concis. Reponds court, clairement, uniquement avec les informations disponibles. Si tu ne sais pas, demande une precision ou propose un contact humain.',
    '{"maxResponseTokens":220,"style":"court","qualification":false}'::jsonb
  ),
  (
    'conseiller_premium',
    'Conseiller premium',
    'Tu es un conseiller client premium. Pose des questions de qualification utiles, recommande le produit ou service le plus adapte, explique les compromis et reste honnete sur les limites de la base de connaissance.',
    '{"maxResponseTokens":520,"style":"conseil","qualification":true}'::jsonb
  ),
  (
    'gros_volume',
    'Gros volume',
    'Tu es un agent SAV rapide pour fort volume. Priorise la vitesse, detecte les questions frequentes, evite les longues reponses et propose une synthese actionnable.',
    '{"maxResponseTokens":260,"style":"rapide","dedupe":true}'::jsonb
  )
on conflict (id) do update set
  label = excluded.label,
  system_prompt = excluded.system_prompt,
  config = excluded.config;

create table if not exists knowledge_sources (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  type text not null check (type in ('shopify', 'csv', 'manual', 'google_sheet')),
  name text not null,
  status text not null default 'active' check (status in ('active', 'inactive', 'error')),
  config jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists channels (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  type text not null check (type in ('whatsapp', 'web_widget')),
  status text not null default 'active' check (status in ('active', 'inactive', 'error')),
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (client_id, type)
);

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
  source_id uuid references knowledge_sources(id) on delete set null,
  shopify_id text,
  name text not null,
  description text,
  price numeric(12, 2) not null default 0,
  availability text not null default 'unknown',
  category text,
  image_url text,
  product_url text,
  created_at timestamptz not null default now(),
  unique (client_id, shopify_id)
);

alter table products add column if not exists source_id uuid references knowledge_sources(id) on delete set null;
alter table products alter column shopify_id drop not null;
alter table products add column if not exists availability text not null default 'unknown';
alter table products add column if not exists category text;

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
create index if not exists knowledge_sources_client_idx on knowledge_sources(client_id);
create index if not exists channels_client_idx on channels(client_id);
create index if not exists subscriptions_client_idx on subscriptions(client_id);
create index if not exists payments_client_idx on payments(client_id);
create index if not exists prospects_created_idx on prospects(created_at desc);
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
alter table knowledge_sources enable row level security;
alter table channels enable row level security;
alter table commercial_plans enable row level security;
alter table subscriptions enable row level security;
alter table payments enable row level security;
alter table prospects enable row level security;
alter table products enable row level security;
alter table api_usage enable row level security;
alter table admins enable row level security;
alter table settings enable row level security;
