create table notes (id uuid primary key, user_id uuid, body text);
alter table notes enable row level security;
create policy "own notes" on notes for all using (auth.uid() = user_id);
