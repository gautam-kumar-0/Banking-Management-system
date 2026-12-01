import { useMemo, useState } from 'react';
import { Lock, Search, Unlock } from 'lucide-react';
import { bankingApi } from '../api';
import type { Account, Customer, DashboardSummary, UserRole } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';

interface OverviewViewProps {
  userRole: UserRole;
  summary: DashboardSummary;
  accounts: Account[];
  customers: Customer[];
  onQuickAction: (action: 'deposit' | 'withdraw', accountId: number) => void;
  onRefresh: (message?: string) => Promise<void>;
  onOpenNewCustomer: () => void;
}

export function OverviewView({
  userRole,
  summary,
  accounts,
  customers,
  onQuickAction,
  onRefresh,
  onOpenNewCustomer,
}: OverviewViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'FROZEN'>('ALL');
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (statusFilter !== 'ALL' && acc.status !== statusFilter) return false;
      if (!q) return true;
      return (
        acc.accountNumber.toLowerCase().includes(q) ||
        acc.customerName.toLowerCase().includes(q) ||
        acc.accountType.toLowerCase().includes(q)
      );
    });
  }, [accounts, search, statusFilter]);

  async function handleToggleStatus(account: Account) {
    const nextStatus = account.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE';
    setTogglingId(account.accountId);
    setActionError(null);
    try {
      await bankingApi.toggleAccountStatus(account.accountId, nextStatus);
      await onRefresh(`Account ${account.accountNumber} marked ${nextStatus.toLowerCase()}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update account status.');
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Summary KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Bank Deposits</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatCurrency(summary.totalBankBalance)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Across {summary.activeAccountsCount} active accounts
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Registered Customers</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {summary.totalCustomersCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Total customer profiles</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Active Loans Outstanding</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {formatCurrency(summary.activeLoansTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summary.activeLoansCount} active loan {summary.activeLoansCount === 1 ? 'account' : 'accounts'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Flagged Audit Events</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {summary.flaggedAuditsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Trigger-monitored alerts</p>
        </div>
      </section>

      {actionError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {actionError}
        </div>
      )}

      {/* Accounts Table */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Accounts Ledger</h2>
            <p className="text-xs text-slate-500">
              Balances managed via PL/SQL <span className="font-mono">banking_pkg</span> procedures
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search account or owner..."
                className="w-52 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(['ALL', 'ACTIVE', 'FROZEN'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    statusFilter === tab
                      ? 'bg-white text-slate-900'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'ACTIVE' ? 'Active' : 'Frozen'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="px-5 py-3">Account</th>
                <th className="px-5 py-3">Customer</th>
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Balance</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                    No matching accounts found.
                  </td>
                </tr>
              ) : (
                filteredAccounts.map((acc) => (
                  <tr key={acc.accountId} className="transition-colors hover:bg-slate-50/80">
                    <td className="px-5 py-3 font-mono text-xs font-medium tabular-nums text-slate-900">
                      {acc.accountNumber}
                    </td>
                    <td className="px-5 py-3 font-medium text-slate-900">{acc.customerName}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      {acc.accountType === 'SAVINGS' ? 'Savings' : 'Checking'}
                    </td>
                    <td className="px-5 py-3 text-xs font-medium">
                      {acc.status === 'ACTIVE' ? (
                        <span className="text-emerald-700">Active</span>
                      ) : (
                        <span className="text-amber-700">Frozen</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-medium tabular-nums text-slate-900">
                      {formatCurrency(acc.balance)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => onQuickAction('deposit', acc.accountId)}
                          disabled={acc.status !== 'ACTIVE'}
                          className="whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          Deposit
                        </button>
                        <button
                          type="button"
                          onClick={() => onQuickAction('withdraw', acc.accountId)}
                          disabled={acc.status !== 'ACTIVE'}
                          className="whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          Withdraw
                        </button>
                        {userRole === 'ADMIN' && (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(acc)}
                            disabled={togglingId === acc.accountId}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                            title={acc.status === 'ACTIVE' ? 'Freeze account' : 'Unfreeze account'}
                          >
                            {acc.status === 'ACTIVE' ? (
                              <>
                                <Lock className="h-3 w-3" />
                                <span>Freeze</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="h-3 w-3" />
                                <span>Unfreeze</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Customers Directory */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 p-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Customers Directory</h2>
            <p className="text-xs text-slate-500">Registered customer profiles in Oracle CUSTOMERS table</p>
          </div>
          {userRole === 'ADMIN' && (
            <button
              type="button"
              onClick={onOpenNewCustomer}
              className="whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Add Customer
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="px-5 py-3">ID</th>
                <th className="px-5 py-3">Full Name</th>
                <th className="px-5 py-3">Email</th>
                <th className="px-5 py-3">Phone</th>
                <th className="px-5 py-3">Address</th>
                <th className="px-5 py-3 text-right">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customers.map((c) => (
                <tr key={c.customerId} className="hover:bg-slate-50/80">
                  <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-500">#{c.customerId}</td>
                  <td className="px-5 py-3 font-medium text-slate-900">{c.fullName}</td>
                  <td className="px-5 py-3 text-slate-600">{c.email}</td>
                  <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-600">{c.phone}</td>
                  <td className="px-5 py-3 text-slate-600">{c.address || '—'}</td>
                  <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                    {formatDateTime(c.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
