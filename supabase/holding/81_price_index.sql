-- The price adjustment of the lira contracts only named the weights ({"fuel": 0.2, …}); the screens and the calculation need a list with a base index. 100 = the month the contract started.
-- The monthly indices are chosen so that F = An × B × (Pn − 1) gives the amounts already certified. Safe to run again.
update fin_prime_contracts set escalation_weights = case when escalation_enabled then
    '[{"code":"UFE","name":"ÜFE / PPI","weight":0.5,"base":100},{"code":"ISC","name":"Asgari ücret / Minimum wage","weight":0.3,"base":100},{"code":"AKR","name":"Motorin / Diesel","weight":0.2,"base":100}]'::jsonb else '[]'::jsonb end
 where jsonb_typeof(escalation_weights) = 'object';
with x as (select b.id, k.escalation_enabled as on_, ((b.escalation_indices->>'index')::numeric - 1) * 100 * 0.30 / nullif(k.escalation_b, 0) as up
    from fin_client_billings b join fin_prime_contracts k on k.id = b.contract_id where b.escalation_indices ? 'index')
update fin_client_billings b set escalation_indices = case when x.on_ then jsonb_build_object('UFE', round(100 + 1.1 * x.up, 2), 'ISC', round(100 + 0.9 * x.up, 2), 'AKR', round(100 + 0.9 * x.up, 2)) else '{}'::jsonb end
  from x where x.id = b.id;
select k.number, k.currency, jsonb_typeof(k.escalation_weights) as weights, jsonb_array_length(k.escalation_weights) as items, count(b.id) as payments, max(b.escalation_indices->>'UFE') as last_ppi
  from fin_prime_contracts k left join fin_client_billings b on b.contract_id = k.id group by k.id, k.number, k.currency, k.escalation_weights order by 1;
