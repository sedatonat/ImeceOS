# ImeceOS foundation design: organisation, permission, module (draft · 07.12.2026)

Basis: [FELSEFE.md](FELSEFE.md). This document is a **draft**; no code or database was changed.

## 1. Current state

| Topic | Today | Needed |
|---|---|---|
| Multiple organisations | No general organisation concept (only a partial company structure in DCC and quality) | Every record belongs to an organisation, separated by the database |
| Permission default | A user without a restricted role **can access everything** | No rule means no access |
| Module / field permission | Tables only in `0012`; database rules do not filter data by them | Enforced in the database |
| Button permission | Six generic actions (view, create, edit, delete, approve, export) | Every button has a name |
| Module on / off | A single setting for the whole installation | Per organisation (and project) |

## 2. Structure

```
Installation (whoever sets up the server)
└─ Organisation       ← the data wall is here
   └─ Unit tree       (holding → company → branch → department, any depth)
      └─ Project
         └─ Site / warehouse
```

- A person has a single account and can be a member of several organisations (subcontractor, consultant).
- Two separate administrators: the **installation administrator** (server, backup, opening organisations; does not see organisation data)
  and the **organisation administrator** (users, permissions, modules, appearance).
- Every business table has `org_id`; row level security (RLS) separates on it. An automated test checks in every release
  that one organisation's data is not visible to another.

## 3. Modules

- Every module describes itself in one list: name, screens, buttons, fields, modules it depends on.
- The organisation switches it on / off. A disabled module does not appear in the menu, search, reports or permission list;
  its data is not deleted.
- Every module has a **simple** (few fields, short approval) and a **detailed** form. A small company picks simple.

## 4. Permissions

**Naming rule:** `module.record.action`

| Example name | Meaning |
|---|---|
| `procurement.mr.create` | Open a requisition |
| `procurement.mr.submit` | The "Submit for approval" button |
| `procurement.po.approve` | Approve an order |
| `procurement.po_line.unit_price.view` | See the unit price |
| `warehouse.receipt.post` | Post a goods receipt |

**Evaluation order** (the first match wins):

1. Module disabled: no.
2. Personal **removal**: no.
3. Personal **addition**: yes.
4. In the person's profile: yes.
5. None of these: no.

- A **profile** is a ready-made package (buyer, warehouse chief, foreman…). The organisation copies and changes it.
- Every permission is granted within a **scope**: the whole organisation, a unit, a project or a warehouse.
- A personal addition / removal requires a reason; an end date is optional.
- A "Why does this person see this?" screen says which step decided.
- An amount limit (example: approval up to TRY 100,000.00) is a separate rule.

**Where it is enforced:** rows with RLS; button actions with database functions that check the permission;
hidden fields (price, salary) with a separate table or a filtering view. Hiding in the interface is only a convenience.

## 5. What must be in the foundation from the start

| Topic | Rule |
|---|---|
| Offline records | The device generates the id (UUID); movements are appended, never overwritten; the server re-checks approval |
| Work tracking | Every status change of a record is kept as a dated event; waiting time and delay are calculated from it |
| Numbers | Decimal type in the database; rounding at display; English `1,234.56`, Turkish `1.234,56` |
| Dates | `24.01.1996`, long form `24.01.1996 - Wednesday`; in the Turkish interface the day name is Turkish |
| Extra fields | The organisation adds fields without touching code; extra fields also enter the permission list |
| Appearance | The organisation supplies its own colour and logo; contrast is checked |
| Language | Every text and button name in Turkish + English |

## 6. How to get there (proposal)

1. **A new, clean repository** (`ImeceOS`): a single, orderly initial schema; no personal e-mails or company names.
2. Core first: organisation, user, permission, module, admin screens, business events.
3. Existing screens move area by area: purchasing → warehouse → logistics → documents → others.
4. Missing areas (accounting, payroll, HR, design, IT) are written new.
5. This repository and the live system stay as they are until the move is complete.

Reason: adding an organisation wall afterwards to about 250 table definitions is riskier than moving to a clean schema,
and the old history cannot be made public anyway.

## 7. Open questions

1. In a joint venture (JV) project, should two separate organisations work together **on the same project**?
2. Is there real data in the live system that must be preserved, or is it all test data?
3. Is the proposal of a new clean repository acceptable?
