import type {
  Account,
  AccountType,
  AppUserRecord,
  AuditLog,
  AuthUser,
  BankService,
  Customer,
  DashboardData,
  Loan,
  Transaction,
  TransactionType,
  UserRole,
} from './types.ts';

interface InternalCustomer {
  customerId: number;
  fullName: string;
  email: string;
  phone: string;
  address: string;
  createdAt: string;
}

interface InternalAccount {
  accountId: number;
  customerId: number;
  accountNumber: string;
  accountType: AccountType;
  balance: number;
  status: 'ACTIVE' | 'FROZEN' | 'CLOSED';
  openedAt: string;
}

interface InternalTxn {
  txnId: number;
  accountId: number;
  txnType: TransactionType;
  amount: number;
  balanceAfter: number;
  relatedAccountId: number | null;
  description: string;
  txnDate: string;
}

interface InternalLoan {
  loanId: number;
  customerId: number;
  accountId: number;
  principalAmount: number;
  interestRate: number;
  termMonths: number;
  remainingBalance: number;
  status: 'ACTIVE' | 'PAID' | 'DEFAULTED';
  createdAt: string;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function formatMoney(n: number): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export class PlsqlDomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlsqlDomainError';
  }
}

export class LocalPreviewBankService implements BankService {
  readonly mode = 'preview' as const;
  readonly engineLabel = 'Local PL/SQL Preview Engine (Set ORACLE_CONNECTION_STRING for Oracle DB)';

  private nextCustomerId = 1;
  private nextAccountId = 1001;
  private nextTxnId = 1;
  private nextLoanId = 1;
  private nextLogId = 1;
  private nextUserId = 1;

  private customers: InternalCustomer[] = [];
  private accounts: InternalAccount[] = [];
  private transactions: InternalTxn[] = [];
  private loans: InternalLoan[] = [];
  private auditLogs: AuditLog[] = [];
  private users: AppUserRecord[] = [];

  constructor() {
    this.seedInitialData();
  }

  private nowIso(): string {
    return new Date().toISOString();
  }

  private pushAudit(
    tableName: string,
    actionType: string,
    recordId: number | null,
    details: string,
    flagged: boolean,
  ): void {
    this.auditLogs.push({
      logId: this.nextLogId++,
      tableName,
      actionType,
      recordId,
      details,
      flagged,
      loggedAt: this.nowIso(),
    });
  }

  private insertTransaction(
    accountId: number,
    txnType: TransactionType,
    amount: number,
    balanceAfter: number,
    relatedAccountId: number | null,
    description: string,
  ): number {
    const txnId = this.nextTxnId++;
    this.transactions.push({
      txnId,
      accountId,
      txnType,
      amount: round2(amount),
      balanceAfter: round2(balanceAfter),
      relatedAccountId,
      description,
      txnDate: this.nowIso(),
    });

    // Mirrors TRG_FRAUD_LARGE_TXN
    if (amount >= 10000) {
      this.pushAudit(
        'TRANSACTIONS',
        'HIGH_VALUE_ALERT',
        txnId,
        `Flagged ${txnType} of ${formatMoney(amount)} on account ID ${accountId}`,
        true,
      );
    }

    return txnId;
  }

  private seedInitialData(): void {
    const c1 = this.createCustomerSync({
      fullName: 'Aarav Sharma',
      email: 'aarav.sharma@university.edu',
      phone: '+1-555-0142',
      address: '240 College Ave, Hall B',
    });
    const c2 = this.createCustomerSync({
      fullName: 'Maya Lin',
      email: 'maya.lin@university.edu',
      phone: '+1-555-0188',
      address: '118 Oakridge Rd, Apt 4',
    });
    const c3 = this.createCustomerSync({
      fullName: 'Daniel Okafor',
      email: 'daniel.okafor@university.edu',
      phone: '+1-555-0194',
      address: '75 Harbor View Dr',
    });
    const c4 = this.createCustomerSync({
      fullName: 'Elena Rostova',
      email: 'elena.rostova@university.edu',
      phone: '+1-555-0129',
      address: '512 Cedar Park Ln',
    });

    const a1 = this.openAccountSync({ customerId: c1.customerId, accountType: 'SAVINGS', initialDeposit: 8500 });
    const a2 = this.openAccountSync({ customerId: c1.customerId, accountType: 'CHECKING', initialDeposit: 2400 });
    const a3 = this.openAccountSync({ customerId: c2.customerId, accountType: 'SAVINGS', initialDeposit: 12400 });
    const a4 = this.openAccountSync({ customerId: c3.customerId, accountType: 'CHECKING', initialDeposit: 3150 });
    const a5 = this.openAccountSync({ customerId: c4.customerId, accountType: 'SAVINGS', initialDeposit: 5800 });

    this.depositSync({ accountId: a1.accountId, amount: 1500, description: 'Semester scholarship stipend' });
    this.withdrawSync({ accountId: a4.accountId, amount: 450, description: 'Textbooks and lab fees' });
    this.transferFundsSync({
      fromAccountId: a3.accountId,
      toAccountId: a2.accountId,
      amount: 800,
      description: 'Shared capstone equipment split',
    });
    this.applyLoanSync({
      customerId: c4.customerId,
      accountId: a5.accountId,
      principal: 5000,
      interestRate: 6.5,
      termMonths: 24,
    });
  }

  private createCustomerSync(input: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
  }): { customerId: number } {
    const email = input.email.trim().toLowerCase();
    if (this.customers.some((c) => c.email === email)) {
      throw new PlsqlDomainError('A customer with this email already exists.');
    }
    const customerId = this.nextCustomerId++;
    this.customers.push({
      customerId,
      fullName: input.fullName.trim(),
      email,
      phone: input.phone.trim(),
      address: input.address.trim(),
      createdAt: this.nowIso(),
    });
    this.pushAudit('CUSTOMERS', 'CREATE', customerId, `Registered customer: ${input.fullName.trim()}`, false);
    return { customerId };
  }

  private openAccountSync(input: {
    customerId: number;
    accountType: AccountType;
    initialDeposit: number;
  }): { accountId: number; accountNumber: string } {
    const customer = this.customers.find((c) => c.customerId === input.customerId);
    if (!customer) {
      throw new PlsqlDomainError('Customer not found.');
    }
    if (input.initialDeposit < 0) {
      throw new PlsqlDomainError('Initial deposit cannot be negative.');
    }

    const accountId = this.nextAccountId++;
    const accountNumber = `AC-26-${String(100000 + accountId).slice(-6)}`;
    const balance = round2(input.initialDeposit);

    this.accounts.push({
      accountId,
      customerId: input.customerId,
      accountNumber,
      accountType: input.accountType,
      balance,
      status: 'ACTIVE',
      openedAt: this.nowIso(),
    });

    // Mirrors TRG_AUDIT_ACCOUNT_CHANGE on INSERT
    this.pushAudit(
      'ACCOUNTS',
      'OPEN_ACCOUNT',
      accountId,
      `Opened ${input.accountType} account ${accountNumber} with balance ${formatMoney(balance)}`,
      false,
    );

    if (balance > 0) {
      this.insertTransaction(accountId, 'DEPOSIT', balance, balance, null, 'Opening account deposit');
    }

    return { accountId, accountNumber };
  }

  private toggleAccountStatusSync(accountId: number, status: 'ACTIVE' | 'FROZEN'): void {
    const acc = this.accounts.find((a) => a.accountId === accountId);
    if (!acc) {
      throw new PlsqlDomainError('Account not found.');
    }
    const oldStatus = acc.status;
    if (oldStatus !== status) {
      acc.status = status;
      this.pushAudit(
        'ACCOUNTS',
        'STATUS_CHANGE',
        acc.accountId,
        `Account ${acc.accountNumber} status changed from ${oldStatus} to ${status}`,
        status === 'FROZEN',
      );
    }
  }

  private depositSync(input: { accountId: number; amount: number; description: string }): { txnId: number } {
    if (input.amount <= 0) {
      throw new PlsqlDomainError('Deposit amount must be greater than zero.');
    }
    const acc = this.accounts.find((a) => a.accountId === input.accountId);
    if (!acc) {
      throw new PlsqlDomainError('Account not found.');
    }
    if (acc.status !== 'ACTIVE') {
      throw new PlsqlDomainError(`Account is ${acc.status} and cannot accept deposits.`);
    }
    const oldBalance = acc.balance;
    acc.balance = round2(acc.balance + input.amount);
    this.pushAudit(
      'ACCOUNTS',
      'BALANCE_UPDATE',
      acc.accountId,
      `Account ${acc.accountNumber} balance updated: ${formatMoney(oldBalance)} -> ${formatMoney(acc.balance)}`,
      false,
    );
    const txnId = this.insertTransaction(
      acc.accountId,
      'DEPOSIT',
      input.amount,
      acc.balance,
      null,
      input.description || 'Cash deposit',
    );
    return { txnId };
  }

  private withdrawSync(input: { accountId: number; amount: number; description: string }): { txnId: number } {
    if (input.amount <= 0) {
      throw new PlsqlDomainError('Withdrawal amount must be greater than zero.');
    }
    const acc = this.accounts.find((a) => a.accountId === input.accountId);
    if (!acc) {
      throw new PlsqlDomainError('Account not found.');
    }
    if (acc.status !== 'ACTIVE') {
      throw new PlsqlDomainError(`Account is ${acc.status} and cannot process withdrawals.`);
    }
    if (acc.balance < input.amount) {
      throw new PlsqlDomainError(`Insufficient funds. Available balance is ${formatMoney(acc.balance)}.`);
    }
    const oldBalance = acc.balance;
    acc.balance = round2(acc.balance - input.amount);
    this.pushAudit(
      'ACCOUNTS',
      'BALANCE_UPDATE',
      acc.accountId,
      `Account ${acc.accountNumber} balance updated: ${formatMoney(oldBalance)} -> ${formatMoney(acc.balance)}`,
      false,
    );
    const txnId = this.insertTransaction(
      acc.accountId,
      'WITHDRAWAL',
      input.amount,
      acc.balance,
      null,
      input.description || 'Cash withdrawal',
    );
    return { txnId };
  }

  private transferFundsSync(input: {
    fromAccountId: number;
    toAccountId: number;
    amount: number;
    description: string;
  }): void {
    if (input.fromAccountId === input.toAccountId) {
      throw new PlsqlDomainError('Source and destination accounts must be different.');
    }
    if (input.amount <= 0) {
      throw new PlsqlDomainError('Transfer amount must be greater than zero.');
    }
    const fromAcc = this.accounts.find((a) => a.accountId === input.fromAccountId);
    const toAcc = this.accounts.find((a) => a.accountId === input.toAccountId);
    if (!fromAcc || !toAcc) {
      throw new PlsqlDomainError('One or both accounts could not be found.');
    }
    if (fromAcc.status !== 'ACTIVE' || toAcc.status !== 'ACTIVE') {
      throw new PlsqlDomainError('Both source and destination accounts must be ACTIVE.');
    }
    if (fromAcc.balance < input.amount) {
      throw new PlsqlDomainError('Insufficient funds in source account.');
    }

    const fromOld = fromAcc.balance;
    const toOld = toAcc.balance;
    fromAcc.balance = round2(fromAcc.balance - input.amount);
    toAcc.balance = round2(toAcc.balance + input.amount);

    const note = input.description || 'Internal fund transfer';

    this.pushAudit(
      'ACCOUNTS',
      'BALANCE_UPDATE',
      fromAcc.accountId,
      `Account ${fromAcc.accountNumber} balance updated: ${formatMoney(fromOld)} -> ${formatMoney(fromAcc.balance)}`,
      false,
    );
    this.pushAudit(
      'ACCOUNTS',
      'BALANCE_UPDATE',
      toAcc.accountId,
      `Account ${toAcc.accountNumber} balance updated: ${formatMoney(toOld)} -> ${formatMoney(toAcc.balance)}`,
      false,
    );

    this.insertTransaction(fromAcc.accountId, 'TRANSFER_OUT', input.amount, fromAcc.balance, toAcc.accountId, note);
    this.insertTransaction(toAcc.accountId, 'TRANSFER_IN', input.amount, toAcc.balance, fromAcc.accountId, note);
  }

  private applyLoanSync(input: {
    customerId: number;
    accountId: number;
    principal: number;
    interestRate: number;
    termMonths: number;
  }): { loanId: number } {
    if (input.principal <= 0 || input.termMonths <= 0 || input.interestRate < 0) {
      throw new PlsqlDomainError('Invalid loan principal, interest rate, or term.');
    }
    const acc = this.accounts.find((a) => a.accountId === input.accountId);
    if (!acc) {
      throw new PlsqlDomainError('Account not found.');
    }
    if (acc.customerId !== input.customerId) {
      throw new PlsqlDomainError('Selected account does not belong to the customer.');
    }
    if (acc.status !== 'ACTIVE') {
      throw new PlsqlDomainError('Destination account must be ACTIVE to disburse a loan.');
    }

    const totalDue = round2(input.principal * (1 + (input.interestRate / 100) * (input.termMonths / 12)));
    const loanId = this.nextLoanId++;

    this.loans.push({
      loanId,
      customerId: input.customerId,
      accountId: input.accountId,
      principalAmount: round2(input.principal),
      interestRate: round2(input.interestRate),
      termMonths: input.termMonths,
      remainingBalance: totalDue,
      status: 'ACTIVE',
      createdAt: this.nowIso(),
    });

    const oldBalance = acc.balance;
    acc.balance = round2(acc.balance + input.principal);
    this.pushAudit(
      'ACCOUNTS',
      'BALANCE_UPDATE',
      acc.accountId,
      `Account ${acc.accountNumber} balance updated: ${formatMoney(oldBalance)} -> ${formatMoney(acc.balance)}`,
      false,
    );
    this.insertTransaction(
      acc.accountId,
      'LOAN_DISBURSE',
      input.principal,
      acc.balance,
      null,
      `Loan #${loanId} disbursement`,
    );

    return { loanId };
  }

  private repayLoanSync(input: { loanId: number; amount: number }): void {
    if (input.amount <= 0) {
      throw new PlsqlDomainError('Repayment amount must be greater than zero.');
    }
    const loan = this.loans.find((l) => l.loanId === input.loanId);
    if (!loan) {
      throw new PlsqlDomainError('Loan not found.');
    }
    if (loan.status !== 'ACTIVE' || loan.remainingBalance <= 0) {
      throw new PlsqlDomainError('Loan is already paid off.');
    }
    const acc = this.accounts.find((a) => a.accountId === loan.accountId);
    if (!acc) {
      throw new PlsqlDomainError('Linked account not found.');
    }
    if (acc.status !== 'ACTIVE') {
      throw new PlsqlDomainError('Linked account is not ACTIVE.');
    }

    const payAmount = round2(Math.min(input.amount, loan.remainingBalance));
    if (acc.balance < payAmount) {
      throw new PlsqlDomainError('Insufficient funds in linked account to repay loan.');
    }

    const oldBalance = acc.balance;
    acc.balance = round2(acc.balance - payAmount);
    loan.remainingBalance = round2(loan.remainingBalance - payAmount);
    if (loan.remainingBalance === 0) {
      loan.status = 'PAID';
    }

    this.pushAudit(
      'ACCOUNTS',
      'BALANCE_UPDATE',
      acc.accountId,
      `Account ${acc.accountNumber} balance updated: ${formatMoney(oldBalance)} -> ${formatMoney(acc.balance)}`,
      false,
    );
    this.insertTransaction(
      acc.accountId,
      'LOAN_REPAY',
      payAmount,
      acc.balance,
      null,
      `Loan #${loan.loanId} repayment`,
    );
  }

  async getDashboard(): Promise<DashboardData> {
    const customerMap = new Map(this.customers.map((c) => [c.customerId, c]));
    const accountMap = new Map(this.accounts.map((a) => [a.accountId, a]));

    const accounts: Account[] = this.accounts
      .map((a) => ({
        ...a,
        customerName: customerMap.get(a.customerId)?.fullName ?? 'Unknown',
      }))
      .sort((a, b) => a.accountId - b.accountId);

    const transactions: Transaction[] = [...this.transactions]
      .sort((a, b) => b.txnId - a.txnId)
      .map((t) => ({
        ...t,
        accountNumber: accountMap.get(t.accountId)?.accountNumber ?? String(t.accountId),
        relatedAccountNumber: t.relatedAccountId
          ? (accountMap.get(t.relatedAccountId)?.accountNumber ?? String(t.relatedAccountId))
          : null,
      }));

    const loans: Loan[] = [...this.loans]
      .sort((a, b) => b.loanId - a.loanId)
      .map((l) => ({
        ...l,
        customerName: customerMap.get(l.customerId)?.fullName ?? 'Unknown',
        accountNumber: accountMap.get(l.accountId)?.accountNumber ?? String(l.accountId),
      }));

    const auditLogs = [...this.auditLogs].sort((a, b) => b.logId - a.logId);

    const totalBankBalance = round2(
      this.accounts.filter((a) => a.status !== 'CLOSED').reduce((sum, a) => sum + a.balance, 0),
    );
    const activeAccountsCount = this.accounts.filter((a) => a.status === 'ACTIVE').length;
    const activeLoans = this.loans.filter((l) => l.status === 'ACTIVE');
    const activeLoansTotal = round2(activeLoans.reduce((sum, l) => sum + l.remainingBalance, 0));

    return {
      mode: this.mode,
      engineLabel: this.engineLabel,
      summary: {
        totalBankBalance,
        activeAccountsCount,
        totalCustomersCount: this.customers.length,
        activeLoansTotal,
        activeLoansCount: activeLoans.length,
        flaggedAuditsCount: this.auditLogs.filter((l) => l.flagged).length,
      },
      customers: [...this.customers].sort((a, b) => a.customerId - b.customerId),
      accounts,
      transactions,
      loans,
      auditLogs,
    };
  }

  async createCustomer(input: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
  }): Promise<{ customerId: number }> {
    return this.createCustomerSync(input);
  }

  async openAccount(input: {
    customerId: number;
    accountType: AccountType;
    initialDeposit: number;
  }): Promise<{ accountId: number; accountNumber: string }> {
    return this.openAccountSync(input);
  }

  async toggleAccountStatus(accountId: number, status: 'ACTIVE' | 'FROZEN'): Promise<void> {
    this.toggleAccountStatusSync(accountId, status);
  }

  async deposit(input: { accountId: number; amount: number; description: string }): Promise<{ txnId: number }> {
    return this.depositSync(input);
  }

  async withdraw(input: { accountId: number; amount: number; description: string }): Promise<{ txnId: number }> {
    return this.withdrawSync(input);
  }

  async transferFunds(input: {
    fromAccountId: number;
    toAccountId: number;
    amount: number;
    description: string;
  }): Promise<void> {
    this.transferFundsSync(input);
  }

  async applyLoan(input: {
    customerId: number;
    accountId: number;
    principal: number;
    interestRate: number;
    termMonths: number;
  }): Promise<{ loanId: number }> {
    return this.applyLoanSync(input);
  }

  async repayLoan(input: { loanId: number; amount: number }): Promise<void> {
    this.repayLoanSync(input);
  }

  async hasAdminUser(): Promise<boolean> {
    return this.users.some((u) => u.role === 'ADMIN');
  }

  async findUserByUsername(username: string): Promise<AppUserRecord | null> {
    const normalized = username.trim().toLowerCase();
    return this.users.find((u) => u.username === normalized) ?? null;
  }

  async registerUser(input: {
    username: string;
    fullName: string;
    passwordHash: string;
    role: UserRole;
  }): Promise<AuthUser> {
    const username = input.username.trim().toLowerCase();
    if (this.users.some((u) => u.username === username)) {
      throw new PlsqlDomainError('Username is already taken.');
    }
    const userId = this.nextUserId++;
    const record: AppUserRecord = {
      userId,
      username,
      fullName: input.fullName.trim(),
      passwordHash: input.passwordHash,
      role: input.role,
      createdAt: this.nowIso(),
    };
    this.users.push(record);
    this.pushAudit('APP_USERS', 'REGISTER', userId, `Registered ${input.role} user: ${username}`, false);
    return {
      userId: record.userId,
      username: record.username,
      fullName: record.fullName,
      role: record.role,
    };
  }
}
