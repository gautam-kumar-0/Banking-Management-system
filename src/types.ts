export type AccountType = 'SAVINGS' | 'CHECKING';
export type AccountStatus = 'ACTIVE' | 'FROZEN' | 'CLOSED';
export type TransactionType =
  | 'DEPOSIT'
  | 'WITHDRAWAL'
  | 'TRANSFER_IN'
  | 'TRANSFER_OUT'
  | 'LOAN_DISBURSE'
  | 'LOAN_REPAY';
export type LoanStatus = 'ACTIVE' | 'PAID' | 'DEFAULTED';
export type UserRole = 'ADMIN' | 'USER';

export interface AuthUser {
  userId: number;
  username: string;
  fullName: string;
  role: UserRole;
}

export interface AuthStatusResponse {
  needsAdminSetup: boolean;
  mode: 'oracle' | 'preview';
}

export interface AuthSessionResponse {
  token: string;
  user: AuthUser;
}

export interface Customer {
  customerId: number;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  createdAt: string;
}

export interface Account {
  accountId: number;
  customerId: number;
  customerName: string;
  accountNumber: string;
  accountType: AccountType;
  balance: number;
  status: AccountStatus;
  openedAt: string;
}

export interface Transaction {
  txnId: number;
  accountId: number;
  accountNumber: string;
  txnType: TransactionType;
  amount: number;
  balanceAfter: number;
  relatedAccountId: number | null;
  relatedAccountNumber: string | null;
  description: string;
  txnDate: string;
}

export interface Loan {
  loanId: number;
  customerId: number;
  customerName: string;
  accountId: number;
  accountNumber: string;
  principalAmount: number;
  interestRate: number;
  termMonths: number;
  remainingBalance: number;
  status: LoanStatus;
  createdAt: string;
}

export interface AuditLog {
  logId: number;
  tableName: string;
  actionType: string;
  recordId: number | null;
  details: string;
  flagged: boolean;
  loggedAt: string;
}

export interface DashboardSummary {
  totalBankBalance: number;
  activeAccountsCount: number;
  totalCustomersCount: number;
  activeLoansTotal: number;
  activeLoansCount: number;
  flaggedAuditsCount: number;
}

export interface DashboardData {
  mode: 'oracle' | 'preview';
  engineLabel: string;
  summary: DashboardSummary;
  customers: Customer[];
  accounts: Account[];
  transactions: Transaction[];
  loans: Loan[];
  auditLogs: AuditLog[];
}
