-- İmece Holding: nonconformity reports (NCR) get people from the Quality team instead of plain role names.
-- raised_by: a quality engineer (KL-01 or KL-02, the same one for the same NCR); verified by the other one;
-- disposition, approval and effectiveness check by the Quality Manager (KL-MD). Run after 61_record_owners.sql.
begin;
set local session_replication_role = replica;

create temp table q(code text primary key, uid uuid, name text) on commit drop;
insert into q select position_code, user_id, first_name || ' ' || last_name from hr_employees
 where org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and position_code in ('KL-01', 'KL-02', 'KL-MD');

with n as (
  select id, case when abs(hashtext(id::text)) % 2 = 0 then 'KL-01' else 'KL-02' end r,
              case when abs(hashtext(id::text)) % 2 = 0 then 'KL-02' else 'KL-01' end v
  from ncr where org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2')
update ncr set
  raised_by = (select name from q where code = n.r),
  created_by = (select uid from q where code = n.r),
  verified_by = case when ncr.verified_by is not null then (select uid from q where code = n.v) end,
  approved_by = case when ncr.approved_by is not null then (select name from q where code = 'KL-MD') end,
  disposition_by = case when ncr.disposition_by is not null then (select uid from q where code = 'KL-MD') end,
  effectiveness_by = case when ncr.effectiveness_by is not null then (select uid from q where code = 'KL-MD') end
from n where n.id = ncr.id;

commit;
