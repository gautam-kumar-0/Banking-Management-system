import { useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { bankingApi } from '../api';
import type { Account, AuditLog, Customer, Loan, UserRole } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';

interface LoansAuditViewProps {
  userRole: UserRole;
  customers: Customer[];
  accounts: Account[];
  loans: Loan[];
  auditLogs: AuditLog[];
  onRefresh: (message?: string) => Promise<void>;
}

export function LoansAuditView({
  userRole,
  customers,
  accounts,
  loans,
  auditLogs,
  onRefresh,
}: LoansAuditViewProps) {
  const [customerId, setCustomerId] = useState<string>(
    customers[0] ? String(customers[0].customerId) : '',
  );
  const selectedCustomerId = customerId || (customers[0] ? String(customers[0].customerId) : '');

  const customerAccounts = useMemo(
    () => accounts.filter((a) => String(a.customerId) === selectedCustomerId && a.status === 'ACTIVE'),
    [accounts, selectedCustomerId],
  );

  const [accountId, setAccountId] = useState<string>('');
  const selectedAccountId =
    customerAccounts.some((a) => String(a.accountId) === accountId)
      ? accountId
      : customerAccounts[0]
        ? String(customerAccounts[0].accountId)
        : '';

  const [principal, setPrincipal] = useState<string>('3000');
  const [interestRate, setInterestRate] = useState<string>('6.5');
  const [termMonths, setTermMonths] = useState<string>('12');
  const [submittingLoan, setSubmittingLoan] = useState(false);
  const [loanError, setLoanError] = useState<string | null>(null);

  const [repayAmounts, setRepayAmounts] = useState<Record<number, string>>({});
  const [repayingLoanId, setRepayingLoanId] = useState<number | null>(null);
  const [repayError, setRepayError] = useState<string | null>(null);

  const [auditFilter, setAuditFilter] = useState<'ALL' | 'FLAGGED'>('ALL');

  const visibleAuditLogs = useMemo(() => {
    if (auditFilter === 'FLAGGED') return auditLogs.filter((l) => l.flagged);
    return auditLogs;
  }, [auditLogs, auditFilter]);

  async function handleApplyLoan(e: FormEvent) {
    e.preventDefault();
    setLoanError(null);
    setSubmittingLoan(true);
    try {
      const res = await bankingApi.applyLoan({
        customerId: Number(selectedCustomerId),
        accountId: Number(selectedAccountId),
        principal: Number(principal),
        interestRate: Number(interestRate),
        termMonths: Number(termMonths),
      });
      await onRefresh(`Loan #${res.loanId} approved and disbursed`);
    } catch (err) {
      setLoanError(err instanceof Error ? err.message : 'Unable to apply for loan.');
    } finally {
      setSubmittingLoan(false);
    }
  }

  async function handleRepay(loan: Loan) {
    const raw = repayAmounts[loan.loanId] ?? '500';
    const amount = Number(raw);
    setRepayError(null);
    setRepayingLoanId(loan.loanId);
    try {
      await bankingApi.repayLoan(loan.loanId, amount);
      await onRefresh(`Repaid ${formatCurrency(Math.min(amount, loan.remainingBalance))} on Loan #${loan.loanId}`);
    } catch (err) {
      setRepayError(err instanceof Error ? err.message : 'Unable to repay loan.');
    } finally {
      setRepayingLoanId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Apply Loan Form */}
        <section className="lg:col-span-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-semibold text-slate-900">Apply for Loan</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Disburses principal directly into the customer&apos;s active account
            </p>

            {loanError && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {loanError}
              </div>
            )}

            <form onSubmit={handleApplyLoan} className="mt-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700">Customer</label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => {
                    setCustomerId(e.target.value);
                    setAccountId('');
                  }}
                  required
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {customers.map((c) => (
                    <option key={c.customerId} value={c.customerId}>
                      {c.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700">Disbursement Account</label>
                <select
                  value={selectedAccountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  required
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {customerAccounts.length === 0 ? (
                    <option value="">No active accounts for customer</option>
                  ) : (
                    customerAccounts.map((a) => (
                      <option key={a.accountId} value={a.accountId}>
                        {a.accountNumber} · {a.accountType} ({formatCurrency(a.balance)})
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700">Principal ($)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={principal}
                    onChange={(e) => setPrincipal(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700">Rate (%)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    required
                    value={interestRate}
                    onChange={(e) => setInterestRate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700">Months</label>
                  <input
                    type="number"
                    min="1"
                    max="360"
                    required
                    value={termMonths}
                    onChange={(e) => setTermMonths(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingLoan || !selectedAccountId}
                className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
              >
                {submittingLoan ? 'Disbursing...' : 'Approve & Disburse Loan'}
              </button>
              <p className="text-center font-mono text-xs text-slate-500">banking_pkg.apply_loan</p>
            </form>
          </div>
        </section>

        {/* Active & Paid Loans Table */}
        <section className="lg:col-span-8">
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 p-5">
              <h2 className="text-base font-semibold text-slate-900">Loans Portfolio</h2>
              <p className="text-xs text-slate-500">Repayments debit the linked account atomically via PL/SQL</p>
            </div>

            {repayError && (
              <div className="mx-5 mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {repayError}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="px-5 py-3">Loan</th>
                    <th className="px-5 py-3">Customer / Account</th>
                    <th className="px-5 py-3 text-right">Principal</th>
                    <th className="px-5 py-3 text-right">Remaining</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Repayment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loans.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                        No loans issued yet.
                      </td>
                    </tr>
                  ) : (
                    loans.map((loan) => (
                      <tr key={loan.loanId} className="hover:bg-slate-50/80">
                        <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-900">
                          #{loan.loanId}
                          <div className="text-slate-500">
                            {loan.interestRate}% · {loan.termMonths}m
                          </div>
                        </td>
                        <td className="px-5 py-3">
                          <div className="font-medium text-slate-900">{loan.customerName}</div>
                          <div className="font-mono text-xs text-slate-500">{loan.accountNumber}</div>
                        </td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                          {formatCurrency(loan.principalAmount)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-medium tabular-nums text-slate-900">
                          {formatCurrency(loan.remainingBalance)}
                        </td>
                        <td className="px-5 py-3 text-xs font-medium">
                          {loan.status === 'ACTIVE' ? (
                            <span className="text-blue-700">Active</span>
                          ) : (
                            <span className="text-emerald-700">Paid</span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {loan.status === 'ACTIVE' ? (
                            <div className="inline-flex items-center gap-2">
                              <input
                                type="number"
                                min="1"
                                step="0.01"
                                value={repayAmounts[loan.loanId] ?? '500'}
                                onChange={(e) =>
                                  setRepayAmounts((prev) => ({ ...prev, [loan.loanId]: e.target.value }))
                                }
                                aria-label={`Repay amount for loan ${loan.loanId}`}
                                className="w-24 rounded-md border border-slate-300 px-2 py-1 text-right font-mono text-xs tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleRepay(loan)}
                                disabled={repayingLoanId === loan.loanId}
                                className="whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                              >
                                {repayingLoanId === loan.loanId ? 'Paying...' : 'Repay'}
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Settled</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* Trigger-Populated Audit Logs */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Trigger Audit & Fraud Log</h2>
            <p className="text-xs text-slate-500">
              Automatically populated by <span className="font-mono">trg_audit_account_change</span> and{' '}
              <span className="font-mono">trg_fraud_large_txn</span>
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setAuditFilter('ALL')}
              className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                auditFilter === 'ALL' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Events ({auditLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setAuditFilter('FLAGGED')}
              className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                auditFilter === 'FLAGGED' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Flagged ({auditLogs.filter((l) => l.flagged).length})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="px-5 py-3">Log ID</th>
                <th className="px-5 py-3">Table / Action</th>
                <th className="px-5 py-3">Details</th>
                <th className="px-5 py-3">Review</th>
                <th className="px-5 py-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {userRole !== 'ADMIN' ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                    Sign in with an Admin account to inspect database trigger audit logs.
                  </td>
                </tr>
              ) : visibleAuditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                    No audit log entries match this filter.
                  </td>
                </tr>
              ) : (
                visibleAuditLogs.map((log) => (
                  <tr key={log.logId} className="hover:bg-slate-50/80">
                    <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-500">#{log.logId}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-700">
                      {log.tableName} · {log.actionType}
                    </td>
                    <td className="px-5 py-3 text-slate-700">{log.details}</td>
                    <td className="px-5 py-3 text-xs font-medium">
                      {log.flagged ? (
                        <span className="inline-flex items-center gap-1 text-red-700">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span>Flagged</span>
                        </span>
                      ) : (
                        <span className="text-slate-500">Normal</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                      {formatDateTime(log.loggedAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
