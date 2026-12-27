-- 100: the demo company's own stock codes (ST-…, CAB.…) become the codes of malzemekodu.com, in every record that carries one.
-- 1) Before it, load the other new codes in Master data > Stock codes (Excel or Add), so that the site has confirmed each of them. The script stops if one is missing.
-- 2) Every changed line of a requisition or an order keeps its old state in line_history; the old code also stays on the stock code (attributes.old_codes).
-- History (line_history, po_revisions) is left as it was. Can be run again: it finds nothing the second time.
begin;
create temp table _code(old text primary key, new text not null) on commit drop;
insert into _code values
  ('ST-11','5THDC86'), ('ST-12','GXRTDW9'), ('ST-13','DM616TG'), ('ST-14','GGTNVHY'), ('ST-15','4V9CTCH'), ('ST-21','J974M9M'), ('ST-22','3YC5XYW'),
  ('ST-23','D9YY80K'), ('ST-24','8HDT6EP'), ('ST-25','4VN6JM0'), ('ST-31','4X93N01'), ('ST-32','7RG5R6V'), ('ST-33','GFWV86G'), ('ST-34','8PL9EEJ'),
  ('ST-35','W9WN2LE'), ('ST-41','5W013YL'), ('ST-42','2L0KRJT'), ('ST-43','V976FPE'), ('ST-44','YELN4KP'), ('ST-45','Y6FRLD8'), ('ST-51','F5YPR1J'),
  ('ST-52','RNYM535'), ('ST-53','2DTL0JL'), ('ST-54','GKWF4WG'), ('ST-55','NL59EV6'), ('ST-61','M966MJX'), ('ST-62','PP193NH'), ('ST-63','4HTT9DT'),
  ('ST-64','NGG74PX'), ('ST-65','70J63YJ'), ('ST-71','YXWYMD7'), ('ST-72','HD98C6W'), ('ST-73','JP660TW'), ('ST-74','N2WXNTW'), ('ST-75','YEWH8KH'),
  ('ST-81','EDX1MY9'), ('ST-82','XV7H35V'), ('ST-83','EX0JEEG'), ('ST-84','N7GHYVL'), ('ST-85','34VL3HW'), ('ST-91','LW35V60'), ('ST-92','Y4FY519'),
  ('ST-93','P380RVM'), ('ST-94','MEPDH1T'), ('ST-95','X97HDG4'), ('ST-101','FG45CLP'), ('ST-102','0G88P8N'), ('ST-103','JVV4VYM'),
  ('ST-104','M02MKMH'), ('ST-105','YD1HFWP'), ('ST-111','45XM2EM'), ('ST-112','R922TGC'), ('ST-113','9M99JJV'), ('ST-114','PCNWH0C'),
  ('ST-115','01E81GY'), ('ST-121','WL6LYDY'), ('ST-122','KE98VWN'), ('ST-123','TDEXPJL'), ('ST-124','XT4YDLE'), ('ST-125','MK0H8RM'),
  ('ST-131','6GM3YFW'), ('ST-132','88CXJ6V'), ('ST-133','G3JR26N'), ('ST-134','YH5WFXE'), ('ST-135','YTK05NN'), ('ST-141','VPNM3VE'),
  ('ST-142','XC1D66N'), ('ST-143','0TPPWRC'), ('ST-144','F9GMWLX'), ('ST-145','P975EX0'), ('ST-151','K2L6PEN'), ('ST-152','HK2KT1F'),
  ('ST-153','XTV86HW'), ('ST-154','H8H2TDH'), ('ST-155','2F1W3DT'), ('ST-161','9280J99'), ('ST-162','LYD6E70'), ('ST-163','3G6FEFF'),
  ('ST-164','5T1E9VM'), ('ST-165','01KKX4W');
-- The nine stock codes the installation starts with.
create temp table _listed(old text primary key, new text not null) on commit drop;
insert into _listed values
  ('CAB.NYY-3X2.5','4E808FV'), ('CEM.CEM1-425','RMYP0W5'), ('CON.C30-37','J974M9M'), ('PIP.PPR-25','PMHJ6KK'), ('PLY.18-FILM','5W013YL'),
  ('PPE.HELMET','VPNM3VE'), ('REB.B500C-12','4X93N01'), ('REB.B500C-16','7RG5R6V'), ('TOL.DRILL-SDS','EX3J6WY');

-- They are renamed where they stand, so leave these nine new codes out of the Excel file; one that is in the list already is not touched.
update stock_codes o set code = l.new from _listed l where o.code = l.old and not exists (select 1 from stock_codes n where n.code = l.new);

do $$ declare v text; begin
  select string_agg(c.old || ' > ' || c.new, ', ') into v from _code c where not exists (select 1 from stock_codes s where s.code = c.new);
  if v is not null then raise exception 'Not in the stock codes yet: %', v; end if;
end $$;
update stock_codes s set attributes = coalesce(s.attributes, '{}') || jsonb_build_object('source', 'malzemekodu.com', 'old_codes', x.olds)
from (select new, jsonb_agg(old order by old) olds from (select * from _code union all select * from _listed) y group by new) x
where s.code = x.new and s.attributes->'old_codes' is distinct from x.olds;

update mr_lines t set stock_code = c.new from _code c where t.stock_code = c.old;
update po_lines t set stock_code = c.new from _code c where t.stock_code = c.old;
update rfq_lines t set stock_code = c.new from _code c where t.stock_code = c.old;
update min_stock t set stock_code = c.new from _code c where t.stock_code = c.old;
update po_reserves t set stock_code = c.new from _code c where t.stock_code = c.old;
update wh_asks t set stock_code = c.new from _code c where t.stock_code = c.old;
update lg_consignment t set item_code = c.new from _code c where t.item_code = c.old;
commit;
