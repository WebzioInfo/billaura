import { UsersList } from '../../users/UsersList';

export const UsersPage = () => (
  <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
    <header className="border-b border-slate-200 px-4 py-4 sm:px-6">
      <h2 className="text-lg font-semibold text-slate-900">Users</h2>
      <p className="text-sm text-slate-600">Manage users and their roles in this organization.</p>
    </header>
    <div className="min-w-0 overflow-x-auto p-4 sm:p-6">
      <UsersList />
    </div>
  </section>
);
