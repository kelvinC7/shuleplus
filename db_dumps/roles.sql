--
-- PostgreSQL database cluster dump
--

\restrict 1QEwGQEmxeidcG1Brx9ZAL9X33vdl0nA8g8RayXiQwhMopW9RsxcpAMYvjYNhSo

SET default_transaction_read_only = off;

SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;

--
-- Roles
--

CREATE ROLE postgres;
ALTER ROLE postgres WITH SUPERUSER INHERIT CREATEROLE CREATEDB LOGIN REPLICATION BYPASSRLS PASSWORD 'SCRAM-SHA-256$4096:xrUJbTMp9IEgkgPorMuCqg==$sa19CBjyNxFiEydfvN46oCDWeyhToqx+cRsP6XF5xzg=:ypBzKUm+Y9vmY/X6VnXizpXtNN3apvGEbf+BmO211Fg=';






\unrestrict 1QEwGQEmxeidcG1Brx9ZAL9X33vdl0nA8g8RayXiQwhMopW9RsxcpAMYvjYNhSo

--
-- PostgreSQL database cluster dump complete
--

