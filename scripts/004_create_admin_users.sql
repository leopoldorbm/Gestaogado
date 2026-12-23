-- Add access-management fields to profiles
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS status_acesso VARCHAR(50) DEFAULT 'ativo',
ADD COLUMN IF NOT EXISTS tipo_acesso VARCHAR(50) DEFAULT 'ilimitado',
ADD COLUMN IF NOT EXISTS data_expiracao_acesso DATE,
ADD COLUMN IF NOT EXISTS dias_acesso_restantes INTEGER,
ADD COLUMN IF NOT EXISTS ultimo_acesso TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS data_cadastro TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS motivo_suspensao TEXT;

-- Administrative access is assigned through trusted Supabase Auth app_metadata.
-- Backfill existing profiles from their original creation timestamp before setting the default.
UPDATE public.profiles
SET
  status_acesso = COALESCE(status_acesso, 'ativo'),
  tipo_acesso = COALESCE(tipo_acesso, 'ilimitado'),
  data_cadastro = COALESCE(created_at, data_cadastro, NOW());

ALTER TABLE public.profiles
ALTER COLUMN data_cadastro SET DEFAULT NOW();
