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

export interface AppUserRecord extends AuthUser {
  passwordHash: string;
  createdAt: string;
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

export interface BankService {
  readonly mode: 'oracle' | 'preview';
  readonly engineLabel: string;
  hasAdminUser(): Promise<boolean>;
  findUserByUsername(username: string): Promise<AppUserRecord | null>;
  registerUser(input: {
    username: string;
    fullName: string;
    passwordHash: string;
    role: UserRole;
  }): Promise<AuthUser>;
  getDashboard(): Promise<DashboardData>;
  createCustomer(input: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
  }): Promise<{ customerId: number }>;
  openAccount(input: {
    customerId: number;
    accountType: AccountType;
    initialDeposit: number;
  }): Promise<{ accountId: number; accountNumber: string }>;
  toggleAccountStatus(accountId: number, status: 'ACTIVE' | 'FROZEN'): Promise<void>;
  deposit(input: { accountId: number; amount: number; description: string }): Promise<{ txnId: number }>;
  withdraw(input: { accountId: number; amount: number; description: string }): Promise<{ txnId: number }>;
  transferFunds(input: {
    fromAccountId: number;
    toAccountId: number;
    amount: number;
    description: string;
  }): Promise<void>;
  applyLoan(input: {
    customerId: number;
    accountId: number;
    principal: number;
    interestRate: number;
    termMonths: number;
  }): Promise<{ loanId: number }>;
  repayLoan(input: { loanId: number; amount: number }): Promise<void>;
}
