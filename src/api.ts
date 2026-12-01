import type {
  AccountType,
  AuthSessionResponse,
  AuthStatusResponse,
  DashboardData,
} from './types';

let inMemoryAuthToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedCallback = handler;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string> | undefined) ?? {}),
  };

  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const payload = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (response.status === 401 && inMemoryAuthToken && onUnauthorizedCallback) {
    inMemoryAuthToken = null;
    onUnauthorizedCallback();
  }
  if (!response.ok) {
    throw new Error(payload.error || `Request failed with status ${response.status}`);
  }
  return payload;
}

export const bankingApi = {
  getAuthStatus(): Promise<AuthStatusResponse> {
    return requestJson<AuthStatusResponse>('/api/auth/status');
  },

  setupAdmin(input: { fullName: string; password: string }): Promise<AuthSessionResponse> {
    return requestJson<AuthSessionResponse>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  register(input: { fullName: string; username: string; password: string }): Promise<AuthSessionResponse> {
    return requestJson<AuthSessionResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  login(input: { username: string; password: string }): Promise<AuthSessionResponse> {
    return requestJson<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  logout(): Promise<{ ok: boolean }> {
    return requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  getDashboard(): Promise<DashboardData> {
    return requestJson<DashboardData>('/api/dashboard');
  },

  createCustomer(input: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
  }): Promise<{ customerId: number }> {
    return requestJson('/api/customers', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  openAccount(input: {
    customerId: number;
    accountType: AccountType;
    initialDeposit: number;
  }): Promise<{ accountId: number; accountNumber: string }> {
    return requestJson('/api/accounts', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  toggleAccountStatus(accountId: number, status: 'ACTIVE' | 'FROZEN'): Promise<{ ok: boolean }> {
    return requestJson(`/api/accounts/${accountId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  deposit(input: { accountId: number; amount: number; description: string }): Promise<{ txnId: number }> {
    return requestJson('/api/transactions/deposit', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  withdraw(input: { accountId: number; amount: number; description: string }): Promise<{ txnId: number }> {
    return requestJson('/api/transactions/withdraw', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  transferFunds(input: {
    fromAccountId: number;
    toAccountId: number;
    amount: number;
    description: string;
  }): Promise<{ ok: boolean }> {
    return requestJson('/api/transactions/transfer', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  applyLoan(input: {
    customerId: number;
    accountId: number;
    principal: number;
    interestRate: number;
    termMonths: number;
  }): Promise<{ loanId: number }> {
    return requestJson('/api/loans/apply', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  repayLoan(loanId: number, amount: number): Promise<{ ok: boolean }> {
    return requestJson(`/api/loans/${loanId}/repay`, {
      method: 'POST',
      body: JSON.stringify({ amount }),
    });
  },
};
