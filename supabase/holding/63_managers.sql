-- Who reports to whom in the demo team (docs/organizasyon/EKIP.md, column "Bağlı"). Needs migration 0119. Re-runnable.
update public.hr_employees e set manager_id = m.id
from (values
  ('YK-02', 'YK-01'),
  ('YK-03', 'YK-01'),
  ('YK-04', 'YK-01'),
  ('YK-05', 'YK-01'),
  ('GM-01', 'YK-01'),
  ('GMY-PRJ', 'GM-01'),
  ('GMY-TIC', 'GM-01'),
  ('GMY-MAL', 'GM-01'),
  ('GMY-KUR', 'GM-01'),
  ('YON-01', 'YK-01'),
  ('SA-MD', 'GMY-TIC'),
  ('SA-01', 'SA-MD'),
  ('SA-02', 'SA-MD'),
  ('SA-03', 'SA-MD'),
  ('LJ-MD', 'GMY-TIC'),
  ('LJ-01', 'LJ-MD'),
  ('LJ-02', 'LJ-MD'),
  ('MI-MD', 'GMY-MAL'),
  ('MI-01', 'MI-MD'),
  ('MI-02', 'MI-01'),
  ('MI-03', 'MI-MD'),
  ('IK-MD', 'GMY-KUR'),
  ('IK-01', 'IK-MD'),
  ('IK-02', 'IK-MD'),
  ('MT-MD', 'GMY-PRJ'),
  ('MT-01', 'MT-MD'),
  ('MT-02', 'MT-MD'),
  ('MT-03', 'MT-MD'),
  ('PL-MD', 'GMY-PRJ'),
  ('PL-01', 'PL-MD'),
  ('PL-02', 'PL-MD'),
  ('KL-MD', 'GMY-PRJ'),
  ('KL-01', 'KL-MD'),
  ('KL-02', 'KL-MD'),
  ('ISG-MD', 'GMY-PRJ'),
  ('ISG-01', 'ISG-MD'),
  ('ISG-02', 'ISG-MD'),
  ('BT-MD', 'GMY-KUR'),
  ('BT-01', 'BT-MD'),
  ('BT-02', 'BT-MD'),
  ('HK-MD', 'GMY-KUR'),
  ('HK-01', 'HK-MD'),
  ('TK-MD', 'GMY-TIC'),
  ('TK-01', 'TK-MD'),
  ('TK-02', 'TK-MD'),
  ('INS-GM', 'GMY-PRJ'),
  ('INS-PM1', 'INS-GM'),
  ('INS-SS1', 'INS-PM1'),
  ('INS-DP1', 'INS-SS1'),
  ('ALT-GM', 'GMY-PRJ'),
  ('ALT-PM1', 'ALT-GM'),
  ('ALT-SS1', 'ALT-PM1'),
  ('MAK-GM', 'GMY-PRJ'),
  ('MAK-01', 'MAK-GM'),
  ('GYK-GM', 'GMY-MAL'),
  ('RU-MD', 'INS-GM'),
  ('IQ-MD', 'INS-GM'),
  ('DE-MD', 'INS-GM')
) v(code, boss)
join public.hr_employees m on m.position_code = v.boss
where e.position_code = v.code and e.org_id = m.org_id and e.manager_id is distinct from m.id;

-- The holding's management sees the task spaces of all group companies.
update public.org_units set sees_group = true where kind = 'department' and name = 'Yönetim' and not sees_group;

-- Cards that were already in approval before the reporting lines were filled go to the right person.
update public.tm_approvals a set approver_id = public.tm_step_person(i, a.step)
from public.tm_items i where i.id = a.item_id and a.decision = 'pending' and a.approver_id is null;
