/*
# Planes de negocio y acceso ilimitado del dueño

1. Nueva tabla `ai_usage`
   - Registra cada análisis de IA consumido por cada usuario.
   - `id` (uuid, llave primaria), `user_id` (uuid, quién consumió), `kind` (texto: tipo de consumo), `created_at` (fecha).
2. Tabla `profiles` modificada (sin borrar nada)
   - `plan`: plan del usuario ('free', 'basico', 'pro', 'owner').
   - `plan_renews_at`: fecha de renovación del plan.
   - `is_owner`: marca al dueño del negocio con acceso ilimitado.
3. Seguridad
   - RLS habilitado en `ai_usage` con política de solo inserción para usuarios autenticados (cada usuario registra su propio consumo) y lectura solo del propio usuario.
   - Permisos (GRANT) para `authenticated` y `service_role` según el uso de la app.
*/

CREATE TABLE IF NOT EXISTS ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'analysis',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_usage_user_created_idx ON ai_usage (user_id, created_at);

ALTER TABLE ai_usage ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON ai_usage TO authenticated;
GRANT SELECT, INSERT ON ai_usage TO service_role;

DROP POLICY IF EXISTS "users_select_own_ai_usage" ON ai_usage;
CREATE POLICY "users_select_own_ai_usage"
ON ai_usage FOR SELECT
TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "users_insert_own_ai_usage" ON ai_usage;
CREATE POLICY "users_insert_own_ai_usage"
ON ai_usage FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'plan'
  ) THEN
    ALTER TABLE profiles ADD COLUMN plan text NOT NULL DEFAULT 'free';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'plan_renews_at'
  ) THEN
    ALTER TABLE profiles ADD COLUMN plan_renews_at timestamptz;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'is_owner'
  ) THEN
    ALTER TABLE profiles ADD COLUMN is_owner boolean NOT NULL DEFAULT false;
  END IF;
END $$;
