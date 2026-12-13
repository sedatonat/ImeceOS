# ImeceOS design philosophy (approved: 07.12.2026)

[Finding] rests on research, [Assumption] on untested judgement.

1. **Site first.** No workflow counts as finished until it has been tried on a phone, on the construction site. [Finding: TMB 2025, disconnect between head office and site]
2. **Save with few fields, complete later; two layers at most.** [Finding: heavy data entry, NN/g two layers. Assumption: the "save with three fields" measure]
3. **Enter once, use along the whole chain.** The same item code from requisition to order, shipment, warehouse, installation and progress payment; a managed code list instead of free text. [Finding: code errors and untraceable material]
4. **No internet is normal.** A few site flows work offline first; every record shows "on device, sending, on server, needs attention"; data is never silently deleted. [Finding: weak internet on site. Assumption: choice of flows and state names]
5. **Permission in the database, explanation on screen.** Closed by default; one screen answers "why can or can't I see this?"; personal exceptions have a reason and an end date. [Finding: OWASP. Assumption: screen and exception design]
6. **The clock runs on the record, not on the person.** Waiting work and delays are visible; there is no ranking of people by speed, no hidden monitoring and no biometric timekeeping. [Finding: meta-analysis on monitoring, KVKK (Turkish data protection law)]
7. **The data belongs to the organisation.** Full export, read access after project close-out, a free and simple portal for external parties. [Finding: Aconex access problem, subcontractor portal burden. Assumption: that the portal will increase adoption]
8. **A small, solid core; modules can be switched off.** A small company sees the simple version; no module is called "ready" until it works end to end. [Finding: half-used systems. Assumption: that the modular structure will reduce this]
9. **Regulation is an updatable part.** E-document integrator connection, dated payroll parameters, tests and a named person responsible. [Finding: GİB (Turkish Revenue Administration) requirements, parameter changes, EU dates]
10. **AI proposes, a person approves.** AI and user screens are subject to the same permission rules; at first AI only reads; every write leaves a trace. [Finding: security holes in generated code. Assumption: ten-year direction]
11. **Installation and updates are part of the product.** One-step installation, automatic backup, updates that lose no data. [Finding: on your own server the operator is responsible; complaints about updates. Assumption: the one-step goal]
12. **Two languages, a face specific to the field.** Turkish and English are equal; number format follows the language; originality lives in type, headings and status marks while familiar table and form behaviour is kept; every theme passes a contrast test. [Assumption and project decision; accessibility standard for contrast]
