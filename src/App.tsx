import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { bankingApi, setAuthToken, setUnauthorizedHandler } from './api';
import { AuthScreen } from './components/AuthScreen';
import { LoansAuditView } from './components/LoansAuditView';
import { NewAccountModal } from './components/NewAccountModal';
import { OverviewView } from './components/OverviewView';
import { TransactionsView } from './components/TransactionsView';
import type { AuthSessionResponse, AuthUser, DashboardData } from './types';

type NavTab = 'overview' | 'transactions' | 'loans';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
  { id: 'loans', label: 'Loans & Audit', icon: ShieldCheck },
];

const TAB_TITLES: Record<NavTab, string> = {
  overview: 'Overview',
  transactions: 'Transactions & Transfers',
  loans: 'Loans & Audit Log',
};

export default function App() {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [dbMode, setDbMode] = useState<'oracle' | 'preview'>('preview');

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [txnJumpMode, setTxnJumpMode] = useState<'deposit' | 'withdraw' | 'transfer'>('deposit');
  const [txnJumpAccountId, setTxnJumpAccountId] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'account' | 'customer'>('account');

  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await bankingApi.getAuthStatus();
      setNeedsAdminSetup(status.needsAdminSetup);
      setDbMode(status.mode);
    } catch {
      // Keep default preview status if unreachable
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthUser(null);
      setData(null);
      void refreshAuthStatus();
    });
    return () => setUnauthorizedHandler(null);
  }, [refreshAuthStatus]);

  const fetchDashboard = useCallback(async (successMessage?: string) => {
    setLoading(true);
    try {
      setLoadError(null);
      const dashboard = await bankingApi.getDashboard();
      setData(dashboard);
      if (successMessage) {
        setToastMessage(successMessage);
        setTimeout(() => {
          setToastMessage((prev) => (prev === successMessage ? null : prev));
        }, 3500);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach banking backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  function handleAuthenticated(session: AuthSessionResponse) {
    setAuthToken(session.token);
    setAuthUser(session.user);
    setNeedsAdminSetup(false);
    void fetchDashboard();
  }

  async function handleLogout() {
    try {
      await bankingApi.logout();
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setAuthUser(null);
    setData(null);
    setActiveTab('overview');
    void refreshAuthStatus();
  }

  function handleQuickAction(action: 'deposit' | 'withdraw', accountId: number) {
    setTxnJumpMode(action);
    setTxnJumpAccountId(accountId);
    setActiveTab('transactions');
  }

  function openModal(mode: 'account' | 'customer') {
    setModalMode(mode);
    setModalOpen(true);
  }

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="h-64 w-full max-w-md animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!authUser) {
    return (
      <AuthScreen
        needsAdminSetup={needsAdminSetup}
        dbMode={dbMode}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="flex min-h-screen">
        {/* Mobile Sidebar Backdrop */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Sidebar Navigation (240px desktop) */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
            <a
              href="#overview"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('overview');
                setMobileMenuOpen(false);
              }}
              className="flex items-center gap-2.5 whitespace-nowrap text-base font-bold tracking-tight text-slate-900"
            >
              <Landmark className="h-5 w-5 text-blue-700" />
              <span>CoreBank PL/SQL</span>
            </a>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav className="flex-1 space-y-1 p-3" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-blue-700' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="border-t border-slate-200 p-4 text-xs text-slate-500">
            <p className="truncate font-semibold text-slate-900">{authUser.fullName}</p>
            <p className="mt-0.5 truncate text-slate-500">
              <span className="font-mono">{authUser.username}</span>
              <span className="mx-1.5" aria-hidden="true">
                ·
              </span>
              <span>{authUser.role === 'ADMIN' ? 'Admin' : 'User'}</span>
            </p>
            <p className="mt-2 text-slate-500">
              {data?.mode === 'oracle' ? 'Oracle Database Connected' : 'Local Preview Mode'}
            </p>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Main Viewport */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar */}
          <header className="flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation"
                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span className="text-slate-400">CoreBank</span>
                <span className="text-slate-300" aria-hidden="true">
                  /
                </span>
                <h1 className="truncate font-semibold text-slate-900">{TAB_TITLES[activeTab]}</h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                onClick={() => openModal('account')}
                disabled={!data}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Account</span>
              </button>
            </div>
          </header>

          {/* Content Area */}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
            {toastMessage && (
              <div
                role="status"
                className="mb-5 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900"
              >
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  <span>{toastMessage}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setToastMessage(null)}
                  className="text-xs font-medium text-emerald-800 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {loadError && (
              <div className="mb-6 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={() => void fetchDashboard()}
                  className="rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-800 hover:bg-red-50"
                >
                  Retry
                </button>
              </div>
            )}

            {loading && !data ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white" />
                  ))}
                </div>
                <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
              </div>
            ) : data ? (
              <>
                {activeTab === 'overview' && (
                  <OverviewView
                    userRole={authUser.role}
                    summary={data.summary}
                    accounts={data.accounts}
                    customers={data.customers}
                    onQuickAction={handleQuickAction}
                    onRefresh={fetchDashboard}
                    onOpenNewCustomer={() => openModal('customer')}
                  />
                )}

                {activeTab === 'transactions' && (
                  <TransactionsView
                    accounts={data.accounts}
                    transactions={data.transactions}
                    initialMode={txnJumpMode}
                    initialAccountId={txnJumpAccountId}
                    onRefresh={fetchDashboard}
                  />
                )}

                {activeTab === 'loans' && (
                  <LoansAuditView
                    userRole={authUser.role}
                    customers={data.customers}
                    accounts={data.accounts}
                    loans={data.loans}
                    auditLogs={data.auditLogs}
                    onRefresh={fetchDashboard}
                  />
                )}
              </>
            ) : null}
          </main>
        </div>
      </div>

      {data && (
        <NewAccountModal
          key={`${modalOpen}-${modalMode}-${authUser.role}`}
          userRole={authUser.role}
          isOpen={modalOpen}
          customers={data.customers}
          initialMode={modalMode}
          onClose={() => setModalOpen(false)}
          onSuccess={fetchDashboard}
        />
      )}
    </div>
  );
}
