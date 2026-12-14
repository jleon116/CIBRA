-- SOLO desarrollo local (supabase db reset). No se aplica al proyecto en la nube.
-- Estos códigos son públicos a propósito; en producción crea otros (docs/SUPABASE.md).
select private.create_activation_code('CIBRA-DEV-FREE', 'free');
select private.create_activation_code('CIBRA-DEV-PLUS', 'plus');
select private.create_activation_code('CIBRA-DEV-TOTAL', 'total');
