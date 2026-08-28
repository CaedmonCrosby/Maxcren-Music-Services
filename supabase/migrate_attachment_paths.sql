-- Migration: update service_requests to use attachment_paths array
-- This migration handles the transition from attachment_path (string) to attachment_paths (jsonb array)

-- First, add the attachment_paths column if it doesn't exist
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public'
                 and table_name = 'service_requests'
                 and column_name = 'attachment_paths') then
    alter table public.service_requests add column attachment_paths jsonb;
  end if;
end $$;

-- Migrate data from attachment_path to attachment_paths if attachment_path exists
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public'
             and table_name = 'service_requests'
             and column_name = 'attachment_path') then

    -- Migrate existing data: convert single attachment_path to array
    update public.service_requests
    set attachment_paths = case
      when attachment_path is not null and attachment_path != ''
      then jsonb_build_array(attachment_path)
      else null
    end
    where attachment_paths is null;

    -- Drop the old column
    alter table public.service_requests drop column attachment_path;
  end if;
end $$;

-- Set default value for attachment_paths if not set
update public.service_requests
set attachment_paths = null
where attachment_paths is null and (attachment_paths::text = 'null' or attachment_paths::text = '[]');
