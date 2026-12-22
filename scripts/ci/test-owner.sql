-- Solo per i controlli automatici: un proprietario finto nel database locale, come dopo il primo accesso.
INSERT INTO users (id, google_sub, email, name, created_at, last_login_at) VALUES ('00000000-0000-4000-8000-0000000000aa', 'prova-ci', 'prova@example.test', 'Prova', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
INSERT INTO members (user_id, email, role, created_at) VALUES ('00000000-0000-4000-8000-0000000000aa', 'prova@example.test', 'owner', '2026-01-01T00:00:00.000Z');
