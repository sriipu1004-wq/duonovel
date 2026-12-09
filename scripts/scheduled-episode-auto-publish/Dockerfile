# Throwaway PostgreSQL 17 + pg_cron for the scheduled-episode auto-publish
# tests. Never connected to the hosted Supabase project.
FROM postgres:17-bookworm
RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql-17-cron \
  && rm -rf /var/lib/apt/lists/*
