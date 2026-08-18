-- ============================================================================
--  GuardRAG schema for Supabase / Postgres + pgvector.
--
--  Matches SupabaseVectorStore defaults:
--    table   chunks(id text, content text, embedding vector, source text, metadata jsonb)
--    rpc     match_chunks(query_embedding, match_count, similarity_threshold)
--
--  IMPORTANT: vector(1536) must equal your embedding provider's dimensions.
--    gemini-embedding-001 @ outputDimensionality 1536  -> 1536
--    text-embedding-3-small (default)                  -> 1536
--    text-embedding-3-large                            -> 3072 (exceeds the
--      2000-dim HNSW limit; request 1536 dims instead)
-- ============================================================================

create extension if not exists vector with schema extensions;
set search_path = public, extensions;

create table if not exists public.chunks (
  id         text primary key,
  content    text not null,
  embedding  vector(1536),
  source     text,
  metadata   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists chunks_source_idx on public.chunks (source);
create index if not exists chunks_metadata_idx on public.chunks using gin (metadata);

-- Cosine-distance HNSW index. Embeddings must be L2-normalised (the SDK does
-- this for Gemini; OpenAI already returns unit vectors).
create index if not exists chunks_embedding_hnsw_idx
  on public.chunks using hnsw (embedding vector_cosine_ops);

create or replace function public.match_chunks (
  query_embedding      vector(1536),
  match_count          int   default 5,
  similarity_threshold float default 0.0
)
returns table (
  id         text,
  content    text,
  source     text,
  metadata   jsonb,
  similarity float
)
language sql
stable
as $$
  select
    c.id,
    c.content,
    c.source,
    c.metadata,
    1 - (c.embedding <=> query_embedding) as similarity
  from public.chunks c
  where c.embedding is not null
    and 1 - (c.embedding <=> query_embedding) >= similarity_threshold
  order by c.embedding <=> query_embedding asc
  limit greatest(match_count, 1);
$$;

-- ---------------------------------------------------------------------------
--  Row Level Security. Reads go through the RPC (which is `stable` and runs as
--  the caller), writes are service-role only — so ingestion must be server-side.
-- ---------------------------------------------------------------------------
alter table public.chunks enable row level security;

drop policy if exists "chunks readable by anon" on public.chunks;
create policy "chunks readable by anon"
  on public.chunks for select
  to anon, authenticated
  using (true);

-- No insert/update/delete policies: the service-role key bypasses RLS and is
-- the only way to write. Never ship that key to a browser.
