# Configurar Supabase

## Proyecto en la nube

1. Crea un proyecto en <https://supabase.com/dashboard>.
2. Aplica las migraciones (CLI v3; `--remote` es obligatorio o actúa sobre tu equipo):

   ```bash
   npx supabase login
   npx supabase link --project-ref TU_REF
   npx supabase db push --remote
   ```

   Sin CLI: pega en el editor SQL, en orden, los archivos de `supabase/migrations/`.
3. En **Authentication → Providers → Email**, desactiva *Confirm email* para la evaluación.
   Consecuencia: cualquiera puede registrar un correo que no es suyo. Actívalo antes de tener usuarios reales.
4. Crea los códigos de evaluación en el editor SQL (elige los tuyos, mínimo 12 caracteres,
   y no los subas al repositorio):

   ```sql
   -- código, plan, usuarios máximos, días para canjear, días de plan
   select private.create_activation_code('ESCRIBE-TU-CODIGO-PLUS', 'plus', 50, 90, 30);
   ```

   Haz uno por cada plan (`free`, `plus`, `total`). Canjear otro código reemplaza al anterior.
5. En **Settings → API Keys**: la llave publicable va en la app; la secreta, solo en el Worker.

## Local (opcional, requiere Docker)

```bash
npx supabase start
npx supabase db reset   # aplica migraciones y seed (códigos CIBRA-DEV-FREE / PLUS / TOTAL)
npx supabase db advisors
```
