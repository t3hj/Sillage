// The backend's public address and publishable key, kept apart from
// the sync module: community votes and photo submissions need only
// these two constants, and importing them from supabase-sync.mjs
// dragged the whole account-sync stack (3.5k gz, account endpoints
// included) into every scent-profile view, signed out included.
// Row-level security means each account only ever reads or writes
// its own rows; the key is safe to ship in the client.
export const SUPABASE_URL='https://gjczheydytnntjgdiqfx.supabase.co';
export const SUPABASE_ANON_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdqY3poZXlkeXRubnRqZ2RpcWZ4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyOTU5NDQsImV4cCI6MjExMTg3MTk0NH0.BsGEOkjRALi3f48G2AiGYLnl-0cMv6Pc1DTKIPS6fbs';
