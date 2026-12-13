import { redirect } from 'next/navigation';

/** Recurring tasks now live in space settings (Automation); the list of all spaces is in admin settings. */
export default function Recurring() { redirect('/app/tasks/admin?tab=automation'); }
