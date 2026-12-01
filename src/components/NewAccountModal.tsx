import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { bankingApi } from '../api';
import type { AccountType, Customer, UserRole } from '../types';

interface NewAccountModalProps {
  userRole: UserRole;
  isOpen: boolean;
  customers: Customer[];
  initialMode?: 'account' | 'customer';
  onClose: () => void;
  onSuccess: (message: string) => Promise<void>;
}

export function NewAccountModal({
  userRole,
  isOpen,
  customers,
  initialMode = 'account',
  onClose,
  onSuccess,
}: NewAccountModalProps) {
  const [mode, setMode] = useState<'account' | 'customer'>(
    userRole === 'ADMIN' ? initialMode : 'account',
  );
  const [customerId, setCustomerId] = useState<string>(customers[0]?.customerId ? String(customers[0].customerId) : '');
  const [accountType, setAccountType] = useState<AccountType>('SAVINGS');
  const [initialDeposit, setInitialDeposit] = useState<string>('1000');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const selectedCustomerId = customerId || (customers[0]?.customerId ? String(customers[0].customerId) : '');

  async function handleOpenAccount(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await bankingApi.openAccount({
        customerId: Number(selectedCustomerId),
        accountType,
        initialDeposit: Number(initialDeposit || 0),
      });
      await onSuccess(`Opened ${accountType.toLowerCase()} account ${res.accountNumber}`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open account.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateCustomer(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await bankingApi.createCustomer({ fullName, email, phone, address });
      setFullName('');
      setEmail('');
      setPhone('');
      setAddress('');
      setCustomerId(String(res.customerId));
      await onSuccess(`Registered customer #${res.customerId}`);
      setMode('account');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register customer.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <h2 id="modal-title" className="text-lg font-semibold text-slate-900">
            {mode === 'account' ? 'Open Bank Account' : 'Register Customer'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {userRole === 'ADMIN' && (
          <div className="mt-4 flex gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('account');
                setError(null);
              }}
              className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                mode === 'account' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Open Account
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('customer');
                setError(null);
              }}
              className={`flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                mode === 'customer' ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              New Customer
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </div>
        )}

        {mode === 'account' ? (
          <form onSubmit={handleOpenAccount} className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Customer</label>
              <select
                value={selectedCustomerId}
                onChange={(e) => setCustomerId(e.target.value)}
                required
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                {customers.map((c) => (
                  <option key={c.customerId} value={c.customerId}>
                    {c.fullName} ({c.email})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">Account Type</label>
              <select
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as AccountType)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              >
                <option value="SAVINGS">Savings Account</option>
                <option value="CHECKING">Checking Account</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">Initial Deposit (USD)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={initialDeposit}
                onChange={(e) => setInitialDeposit(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <p className="text-xs text-slate-500">
              Executes <span className="font-mono">banking_pkg.open_account</span>
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedCustomerId}
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? 'Opening...' : 'Open Account'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCreateCustomer} className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700">Full Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Priya Nair"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">Email Address</label>
              <input
                type="email"
                required
                placeholder="priya.nair@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">Phone Number</label>
              <input
                type="text"
                required
                placeholder="+1-555-0177"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700">Address</label>
              <input
                type="text"
                placeholder="Campus Residence Hall 3"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <p className="text-xs text-slate-500">
              Executes <span className="font-mono">banking_pkg.create_customer</span>
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Customer'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
