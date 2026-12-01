--
-- PostgreSQL database cluster dump
--

\restrict pv4qbouGee089gcKtIT7DXeGZsj05nm72VS5SDWrLPPwrkGS4B7kSDPV3qwTIF0

SET default_transaction_read_only = off;

SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;

--
-- Roles
--

CREATE ROLE postgres;
ALTER ROLE postgres WITH SUPERUSER INHERIT CREATEROLE CREATEDB LOGIN REPLICATION BYPASSRLS PASSWORD 'SCRAM-SHA-256$4096:xrUJbTMp9IEgkgPorMuCqg==$sa19CBjyNxFiEydfvN46oCDWeyhToqx+cRsP6XF5xzg=:ypBzKUm+Y9vmY/X6VnXizpXtNN3apvGEbf+BmO211Fg=';






\unrestrict pv4qbouGee089gcKtIT7DXeGZsj05nm72VS5SDWrLPPwrkGS4B7kSDPV3qwTIF0

--
-- PostgreSQL database cluster dump complete
--

