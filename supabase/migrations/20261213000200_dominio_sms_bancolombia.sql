-- Dominio que Bancolombia usa en los enlaces de sus SMS.
insert into public.official_domains (domain, brand) values ('bancol.co', 'Bancolombia')
on conflict (domain) do nothing;
