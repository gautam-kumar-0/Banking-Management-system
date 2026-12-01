import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Search } from 'lucide-react';
import { bankingApi } from '../api';
import type { Account, Transaction, TransactionType } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';

interface TransactionsViewProps {
  accounts: Account[];
  transactions: Transaction[];
  initialMode?: 'deposit' | 'withdraw' | 'transfer';
  initialAccountId?: number | null;
  onRefresh: (message?: string) => Promise<void>;
}

const TXN_TYPE_LABEL: Record<TransactionType, string> = {
  DEPOSIT: 'Deposit',
  WITHDRAWAL: 'Withdrawal',
  TRANSFER_IN: 'Transfer In',
  TRANSFER_OUT: 'Transfer Out',
  LOAN_DISBURSE: 'Loan Credit',
  LOAN_REPAY: 'Loan Repay',
};

export function TransactionsView({
  accounts,
  transactions,
  initialMode = 'deposit',
  initialAccountId = null,
  onRefresh,
}: TransactionsViewProps) {
  const activeAccounts = useMemo(() => accounts.filter((a) => a.status === 'ACTIVE'), [accounts]);

  const [mode, setMode] = useState<'deposit' | 'withdraw' | 'transfer'>(initialMode);
  const [accountId, setAccountId] = useState<string>(
    initialAccountId ? String(initialAccountId) : activeAccounts[0] ? String(activeAccounts[0].accountId) : '',
  );
  const [toAccountId, setToAccountId] = useState<string>(
    activeAccounts[1] ? String(activeAccounts[1].accountId) : activeAccounts[0] ? String(activeAccounts[0].accountId) : '',
  );
  const [amount, setAmount] = useState<string>('250');
  const [description, setDescription] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER' | 'LOAN'>('ALL');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialAccountId) {
      setAccountId(String(initialAccountId));
    }
  }, [initialAccountId]);

  const selectedFromId = accountId || (activeAccounts[0] ? String(activeAccounts[0].accountId) : '');
  const selectedToId = toAccountId || (activeAccounts[1] ? String(activeAccounts[1].accountId) : '');

  const filteredTxns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (typeFilter === 'DEPOSIT' && t.txnType !== 'DEPOSIT') return false;
      if (typeFilter === 'WITHDRAWAL' && t.txnType !== 'WITHDRAWAL') return false;
      if (typeFilter === 'TRANSFER' && t.txnType !== 'TRANSFER_IN' && t.txnType !== 'TRANSFER_OUT') return false;
      if (typeFilter === 'LOAN' && t.txnType !== 'LOAN_DISBURSE' && t.txnType !== 'LOAN_REPAY') return false;
      if (!q) return true;
      return (
        t.accountNumber.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.relatedAccountNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [transactions, search, typeFilter]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const numericAmount = Number(amount);
      if (mode === 'deposit') {
        await bankingApi.deposit({
          accountId: Number(selectedFromId),
          amount: numericAmount,
          description: description.trim() || 'Cash deposit',
        });
        await onRefresh(`Deposited ${formatCurrency(numericAmount)}`);
      } else if (mode === 'withdraw') {
        await bankingApi.withdraw({
          accountId: Number(selectedFromId),
          amount: numericAmount,
          description: description.trim() || 'Cash withdrawal',
        });
        await onRefresh(`Withdrew ${formatCurrency(numericAmount)}`);
      } else {
        await bankingApi.transferFunds({
          fromAccountId: Number(selectedFromId),
          toAccountId: Number(selectedToId),
          amount: numericAmount,
          description: description.trim() || 'Internal fund transfer',
        });
        await onRefresh(`Transferred ${formatCurrency(numericAmount)}`);
      }
      setDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transaction failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: PL/SQL Transaction Action Panel */}
      <section className="lg:col-span-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Execute Transaction</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Runs atomic PL/SQL procedures with balance & status checks
          </p>

          <div className="mt-4 flex gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('deposit');
                setError(null);
              }}
              className={`flex-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                mode === 'deposit' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Deposit
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('withdraw');
                setError(null);
              }}
              className={`flex-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                mode === 'withdraw' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Withdraw
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('transfer');
                setError(null);
              }}
              className={`flex-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                mode === 'transfer' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Transfer
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">
                {mode === 'transfer' ? 'From Account' : 'Account'}
              </label>
              <select
                value={selectedFromId}
                onChange={(e) => setAccountId(e.target.value)}
                required
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {activeAccounts.map((a) => (
                  <option key={a.accountId} value={a.accountId}>
                    {a.accountNumber} · {a.customerName} ({formatCurrency(a.balance)})
                  </option>
                ))}
              </select>
            </div>

            {mode === 'transfer' && (
              <div>
                <label className="block text-sm font-medium text-slate-700">To Account</label>
                <select
                  value={selectedToId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  required
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
                >
                  {activeAccounts.map((a) => (
                    <option key={a.accountId} value={a.accountId}>
                      {a.accountNumber} · {a.customerName} ({formatCurrency(a.balance)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700">Amount (USD)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500">
                Amounts &ge; $10,000 trigger <span className="font-mono">trg_fraud_large_txn</span>
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">Description</label>
              <input
                type="text"
                maxLength={250}
                placeholder={
                  mode === 'deposit'
                    ? 'e.g. Tuition refund'
                    : mode === 'withdraw'
                      ? 'e.g. Lab supplies'
                      : 'e.g. Rent split'
                }
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={submitting || activeAccounts.length === 0}
                className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting
                  ? 'Processing...'
                  : mode === 'deposit'
                    ? 'Submit Deposit'
                    : mode === 'withdraw'
                      ? 'Submit Withdrawal'
                      : 'Transfer Funds'}
              </button>
              <p className="mt-2 text-center font-mono text-xs text-slate-500">
                {mode === 'deposit'
                  ? 'banking_pkg.deposit'
                  : mode === 'withdraw'
                    ? 'banking_pkg.withdraw'
                    : 'banking_pkg.transfer_funds'}
              </p>
            </div>
          </form>
        </div>
      </section>

      {/* Right: Transactions Ledger */}
      <section className="lg:col-span-8">
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Transactions Ledger</h2>
              <p className="text-xs text-slate-500">Showing {filteredTxns.length} ledger entries</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search account or note..."
                  className="w-48 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(['ALL', 'DEPOSIT', 'WITHDRAWAL', 'TRANSFER', 'LOAN'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setTypeFilter(tab)}
                    className={`whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                      typeFilter === tab
                        ? 'bg-white text-slate-900'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab === 'ALL'
                      ? 'All'
                      : tab === 'DEPOSIT'
                        ? 'Deposits'
                        : tab === 'WITHDRAWAL'
                          ? 'Withdrawals'
                          : tab === 'TRANSFER'
                            ? 'Transfers'
                            : 'Loans'}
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
                  <th className="px-5 py-3">Operation</th>
                  <th className="px-5 py-3">Description</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3 text-right">Balance After</th>
                  <th className="px-5 py-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTxns.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                      No transactions match your current filter.
                    </td>
                  </tr>
                ) : (
                  filteredTxns.map((txn) => {
                    const isCredit =
                      txn.txnType === 'DEPOSIT' ||
                      txn.txnType === 'TRANSFER_IN' ||
                      txn.txnType === 'LOAN_DISBURSE';
                    const isTransfer = txn.txnType === 'TRANSFER_IN' || txn.txnType === 'TRANSFER_OUT';

                    return (
                      <tr key={txn.txnId} className="hover:bg-slate-50/80">
                        <td className="px-5 py-3 font-mono text-xs font-medium tabular-nums text-slate-900">
                          {txn.accountNumber}
                        </td>
                        <td className="px-5 py-3 text-xs font-medium text-slate-700">
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                            {isTransfer ? (
                              <ArrowLeftRight className="h-3.5 w-3.5 text-slate-500" />
                            ) : isCredit ? (
                              <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-700" />
                            ) : (
                              <ArrowUpRight className="h-3.5 w-3.5 text-red-700" />
                            )}
                            <span>{TXN_TYPE_LABEL[txn.txnType]}</span>
                          </span>
                        </td>
                        <td className="px-5 py-3 text-slate-600">
                          <span>{txn.description}</span>
                          {txn.relatedAccountNumber && (
                            <span className="ml-1.5 font-mono text-xs text-slate-400">
                              ({txn.txnType === 'TRANSFER_OUT' ? 'to' : 'from'} {txn.relatedAccountNumber})
                            </span>
                          )}
                        </td>
                        <td
                          className={`px-5 py-3 text-right font-mono font-medium tabular-nums ${
                            isCredit ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {formatCurrency(txn.amount)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-slate-700">
                          {formatCurrency(txn.balanceAfter)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-slate-500">
                          {formatDateTime(txn.txnDate)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
