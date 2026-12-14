-- Datos que la app necesita también en producción.
-- Los precios son una propuesta inicial: ajústalos aquí.
insert into public.plans
  (code, name, rank, price_cop_monthly, shows_ads, priority_checks, extended_alerts, shared_protection, max_group_members, group_member_plan)
values
  ('free',  'CIBRA Free',  1,     0, true,  false, false, false, 0, null),
  ('plus',  'CIBRA Plus',  2,  9900, false, true,  true,  false, 0, null),
  ('total', 'CIBRA Total', 3, 19900, false, true,  true,  true,  5, 'plus'); -- cupo incluye al titular

insert into public.official_domains (domain, brand) values
  ('nequi.com.co', 'Nequi'),
  ('daviplata.com', 'Daviplata'),
  ('davivienda.com', 'Daviplata'),
  ('bancolombia.com', 'Bancolombia');

-- EICAR: archivo de prueba inofensivo. Aquí solo va su hash.
-- Los dominios .example están reservados (no existen en internet): sirven para la demostración.
insert into public.threats (kind, value, name, category, brand, severity, source) values
  ('sha256', '275a021bbfb6489e54d471899f7db9d1663fc695ec2fe2a2c4538aabf651fd0f', 'EICAR-Test-File', 'test', null, 'high', 'eicar'),
  ('domain', 'nequi-premios.example', 'Falso premio Nequi', 'phishing', 'Nequi', 'high', 'demo'),
  ('domain', 'daviplata-bloqueo.example', 'Falso bloqueo Daviplata', 'phishing', 'Daviplata', 'high', 'demo'),
  ('domain', 'bancolombia-verifica.example', 'Falsa verificación Bancolombia', 'phishing', 'Bancolombia', 'high', 'demo');

insert into public.education_challenges (id, question, options) values
  (1, 'Te llega un SMS: "Su Nequi será bloqueado. Ingrese aquí". ¿Qué haces?',
      array['Abro el enlace rápido', 'No abro el enlace y reviso directamente en la app', 'Respondo con mi número']),
  (2, '¿Cuál de estos enlaces pertenece al dominio bancolombia.com?',
      array['https://bancolombia.com.seguro-cliente.example', 'https://bancolombia-com.example', 'https://www.bancolombia.com/personas']),
  (3, 'Alguien que dice ser de tu banco te pide por WhatsApp la clave dinámica. ¿Qué haces?',
      array['Se la doy si sabe mi nombre', 'No la comparto con nadie', 'Envío solo la mitad']),
  (4, 'Un comprador te envía una captura de una transferencia. ¿Cómo confirmas el pago?',
      array['Con la captura basta', 'Reviso los movimientos en mi propia app', 'Le pido otra captura']),
  (5, '"Ganaste un bono. Consigna $20.000 para reclamarlo". Esto es:',
      array['Una promoción normal', 'Una estafa', 'Un requisito legal']),
  (6, '¿Qué contraseña es más segura?',
      array['Tu fecha de nacimiento', '12345678', 'Una frase larga y única para cada servicio']);

insert into private.challenge_answers (challenge_id, correct_option, explanation) values
  (1, 1, 'Los mensajes con urgencia y enlaces son la estafa más común. Entra siempre desde la app.'),
  (2, 2, 'El dominio real es lo que va justo antes de la primera barra: bancolombia.com.'),
  (3, 1, 'Las claves son personales. Un banco no necesita que se las dictes.'),
  (4, 1, 'Las capturas se falsifican. Solo tus movimientos confirman el dinero.'),
  (5, 1, 'Pagar para recibir un premio es una señal clara de fraude.'),
  (6, 2, 'La longitud y no repetirla protegen más que cualquier truco.');

insert into public.rewards (code, title, description, required_solved, ad_free_days) values
  ('escudo_basico', 'Escudo básico', '7 días sin publicidad.', 3, 7),
  ('cazador_phishing', 'Cazador de phishing', 'Insignia por completar los 6 retos.', 6, 0);
