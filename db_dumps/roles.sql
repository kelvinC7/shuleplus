--
-- PostgreSQL database cluster dump
--

\restrict kyLEtfqbx2k5QLTyOuqS02UYrfCC12EBpze3rPd1cscRlVehfgpB7zywM8K00Xd

SET default_transaction_read_only = off;

SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;

--
-- Roles
--

CREATE ROLE postgres;
ALTER ROLE postgres WITH SUPERUSER INHERIT CREATEROLE CREATEDB LOGIN REPLICATION BYPASSRLS PASSWORD 'SCRAM-SHA-256$4096:xrUJbTMp9IEgkgPorMuCqg==$sa19CBjyNxFiEydfvN46oCDWeyhToqx+cRsP6XF5xzg=:ypBzKUm+Y9vmY/X6VnXizpXtNN3apvGEbf+BmO211Fg=';






\unrestrict kyLEtfqbx2k5QLTyOuqS02UYrfCC12EBpze3rPd1cscRlVehfgpB7zywM8K00Xd

--
-- PostgreSQL database cluster dump complete
--

