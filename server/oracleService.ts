import oracledb, { type Connection, type Pool } from 'oracledb';
import { PlsqlDomainError } from './plsqlFallback.ts';
import type {
  Account,
  AccountStatus,
  AccountType,
  AppUserRecord,
  AuditLog,
  AuthUser,
  BankService,
  Customer,
  DashboardData,
  Loan,
  LoanStatus,
  Transaction,
  TransactionType,
  UserRole,
} from './types.ts';

oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;

function extractOracleError(err: unknown): Error {
  if (err && typeof err === 'object' && 'errorNum' in err && 'message' in err) {
    const oraErr = err as { errorNum: number; message: string };
    // Map custom PL/SQL RAISE_APPLICATION_ERROR (-20001..-20099) cleanly
    if (oraErr.errorNum >= 20000 && oraErr.errorNum <= 20999) {
      const firstLine = oraErr.message.split('\n')[0] ?? oraErr.message;
      const cleaned = firstLine.replace(/^ORA-\d+:\s*/i, '').trim();
      return new PlsqlDomainError(cleaned || 'Banking rule validation failed.');
    }
  }
  return err instanceof Error ? err : new Error('Oracle database operation failed.');
}

export class OracleBankService implements BankService {
  readonly mode = 'oracle' as const;
  readonly engineLabel = 'Oracle Database 23ai Free · Thin Mode PL/SQL';
  private pool: Pool | null = null;

  private readonly config: {
    user: string;
    password: string;
    connectString: string;
  };

  constructor(config: { user: string; password: string; connectString: string }) {
    this.config = config;
  }

  async init(): Promise<void> {
    if (this.pool) return;
    const pool = await oracledb.createPool({
      user: this.config.user,
      password: this.config.password,
      connectString: this.config.connectString,
      poolMin: 1,
      poolMax: 8,
      poolIncrement: 1,
    });
    try {
      const conn = await pool.getConnection();
      try {
        await conn.execute('SELECT 1 FROM DUAL');
      } finally {
        await conn.close();
      }
      this.pool = pool;
    } catch (err) {
      await pool.close(0).catch(() => {});
      throw err;
    }
  }

  private async withConnection<T>(fn: (conn: Connection) => Promise<T>): Promise<T> {
    if (!this.pool) {
      await this.init();
    }
    const conn = await this.pool!.getConnection();
    try {
      return await fn(conn);
    } catch (err) {
      throw extractOracleError(err);
    } finally {
      await conn.close();
    }
  }

  async getDashboard(): Promise<DashboardData> {
    return this.withConnection(async (conn) => {
      const [custRes, accRes, txnRes, loanRes, auditRes, sumRes] = await Promise.all([
        conn.execute<{
          CUSTOMER_ID: number;
          FULL_NAME: string;
          EMAIL: string;
          PHONE: string;
          ADDRESS: string | null;
          CREATED_AT: Date;
        }>(
          `SELECT customer_id, full_name, email, phone, address, created_at
           FROM customers
           ORDER BY customer_id ASC`,
        ),
        conn.execute<{
          ACCOUNT_ID: number;
          CUSTOMER_ID: number;
          CUSTOMER_NAME: string;
          ACCOUNT_NUMBER: string;
          ACCOUNT_TYPE: AccountType;
          BALANCE: number;
          STATUS: AccountStatus;
          OPENED_AT: Date;
        }>(
          `SELECT a.account_id, a.customer_id, c.full_name AS customer_name,
                  a.account_number, a.account_type, a.balance, a.status, a.opened_at
           FROM accounts a
           JOIN customers c ON c.customer_id = a.customer_id
           ORDER BY a.account_id ASC`,
        ),
        conn.execute<{
          TXN_ID: number;
          ACCOUNT_ID: number;
          ACCOUNT_NUMBER: string;
          TXN_TYPE: TransactionType;
          AMOUNT: number;
          BALANCE_AFTER: number;
          RELATED_ACCOUNT_ID: number | null;
          RELATED_ACCOUNT_NUMBER: string | null;
          DESCRIPTION: string | null;
          TXN_DATE: Date;
        }>(
          `SELECT t.txn_id, t.account_id, a.account_number, t.txn_type, t.amount,
                  t.balance_after, t.related_account_id, ra.account_number AS related_account_number,
                  t.description, t.txn_date
           FROM transactions t
           JOIN accounts a ON a.account_id = t.account_id
           LEFT JOIN accounts ra ON ra.account_id = t.related_account_id
           ORDER BY t.txn_id DESC
           FETCH FIRST 100 ROWS ONLY`,
        ),
        conn.execute<{
          LOAN_ID: number;
          CUSTOMER_ID: number;
          CUSTOMER_NAME: string;
          ACCOUNT_ID: number;
          ACCOUNT_NUMBER: string;
          PRINCIPAL_AMOUNT: number;
          INTEREST_RATE: number;
          TERM_MONTHS: number;
          REMAINING_BALANCE: number;
          STATUS: LoanStatus;
          CREATED_AT: Date;
        }>(
          `SELECT l.loan_id, l.customer_id, c.full_name AS customer_name,
                  l.account_id, a.account_number, l.principal_amount,
                  l.interest_rate, l.term_months, l.remaining_balance, l.status, l.created_at
           FROM loans l
           JOIN customers c ON c.customer_id = l.customer_id
           JOIN accounts a ON a.account_id = l.account_id
           ORDER BY l.loan_id DESC`,
        ),
        conn.execute<{
          LOG_ID: number;
          TABLE_NAME: string;
          ACTION_TYPE: string;
          RECORD_ID: number | null;
          DETAILS: string;
          FLAGGED: string;
          LOGGED_AT: Date;
        }>(
          `SELECT log_id, table_name, action_type, record_id, details, flagged, logged_at
           FROM audit_logs
           ORDER BY log_id DESC
           FETCH FIRST 100 ROWS ONLY`,
        ),
        conn.execute<{ TOTAL_BALANCE: number }>(
          `SELECT banking_pkg.get_total_bank_balance() AS total_balance FROM dual`,
        ),
      ]);

      const customers: Customer[] = (custRes.rows ?? []).map((r) => ({
        customerId: r.CUSTOMER_ID,
        fullName: r.FULL_NAME,
        email: r.EMAIL,
        phone: r.PHONE,
        address: r.ADDRESS ?? '',
        createdAt: r.CREATED_AT.toISOString(),
      }));

      const accounts: Account[] = (accRes.rows ?? []).map((r) => ({
        accountId: r.ACCOUNT_ID,
        customerId: r.CUSTOMER_ID,
        customerName: r.CUSTOMER_NAME,
        accountNumber: r.ACCOUNT_NUMBER,
        accountType: r.ACCOUNT_TYPE,
        balance: Number(r.BALANCE),
        status: r.STATUS,
        openedAt: r.OPENED_AT.toISOString(),
      }));

      const transactions: Transaction[] = (txnRes.rows ?? []).map((r) => ({
        txnId: r.TXN_ID,
        accountId: r.ACCOUNT_ID,
        accountNumber: r.ACCOUNT_NUMBER,
        txnType: r.TXN_TYPE,
        amount: Number(r.AMOUNT),
        balanceAfter: Number(r.BALANCE_AFTER),
        relatedAccountId: r.RELATED_ACCOUNT_ID,
        relatedAccountNumber: r.RELATED_ACCOUNT_NUMBER,
        description: r.DESCRIPTION ?? '',
        txnDate: r.TXN_DATE.toISOString(),
      }));

      const loans: Loan[] = (loanRes.rows ?? []).map((r) => ({
        loanId: r.LOAN_ID,
        customerId: r.CUSTOMER_ID,
        customerName: r.CUSTOMER_NAME,
        accountId: r.ACCOUNT_ID,
        accountNumber: r.ACCOUNT_NUMBER,
        principalAmount: Number(r.PRINCIPAL_AMOUNT),
        interestRate: Number(r.INTEREST_RATE),
        termMonths: Number(r.TERM_MONTHS),
        remainingBalance: Number(r.REMAINING_BALANCE),
        status: r.STATUS,
        createdAt: r.CREATED_AT.toISOString(),
      }));

      const auditLogs: AuditLog[] = (auditRes.rows ?? []).map((r) => ({
        logId: r.LOG_ID,
        tableName: r.TABLE_NAME,
        actionType: r.ACTION_TYPE,
        recordId: r.RECORD_ID,
        details: r.DETAILS,
        flagged: r.FLAGGED === 'Y',
        loggedAt: r.LOGGED_AT.toISOString(),
      }));

      const totalBankBalance = Number(sumRes.rows?.[0]?.TOTAL_BALANCE ?? 0);
      const activeAccountsCount = accounts.filter((a) => a.status === 'ACTIVE').length;
      const activeLoans = loans.filter((l) => l.status === 'ACTIVE');
      const activeLoansTotal = activeLoans.reduce((sum, l) => sum + l.remainingBalance, 0);

      return {
        mode: this.mode,
        engineLabel: this.engineLabel,
        summary: {
          totalBankBalance,
          activeAccountsCount,
          totalCustomersCount: customers.length,
          activeLoansTotal,
          activeLoansCount: activeLoans.length,
          flaggedAuditsCount: auditLogs.filter((l) => l.flagged).length,
        },
        customers,
        accounts,
        transactions,
        loans,
        auditLogs,
      };
    });
  }

  async createCustomer(input: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
  }): Promise<{ customerId: number }> {
    return this.withConnection(async (conn) => {
      const res = await conn.execute<{ p_customer_id: number }>(
        `BEGIN
           banking_pkg.create_customer(
             p_full_name   => :p_full_name,
             p_email       => :p_email,
             p_phone       => :p_phone,
             p_address     => :p_address,
             p_customer_id => :p_customer_id
           );
         END;`,
        {
          p_full_name: input.fullName,
          p_email: input.email,
          p_phone: input.phone,
          p_address: input.address,
          p_customer_id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
      );
      return { customerId: Number(res.outBinds?.p_customer_id ?? 0) };
    });
  }

  async openAccount(input: {
    customerId: number;
    accountType: AccountType;
    initialDeposit: number;
  }): Promise<{ accountId: number; accountNumber: string }> {
    return this.withConnection(async (conn) => {
      const res = await conn.execute<{ p_account_id: number; p_account_number: string }>(
        `BEGIN
           banking_pkg.open_account(
             p_customer_id     => :p_customer_id,
             p_account_type    => :p_account_type,
             p_initial_deposit => :p_initial_deposit,
             p_account_id      => :p_account_id,
             p_account_number  => :p_account_number
           );
         END;`,
        {
          p_customer_id: input.customerId,
          p_account_type: input.accountType,
          p_initial_deposit: input.initialDeposit,
          p_account_id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
          p_account_number: { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 30 },
        },
      );
      return {
        accountId: Number(res.outBinds?.p_account_id ?? 0),
        accountNumber: String(res.outBinds?.p_account_number ?? ''),
      };
    });
  }

  async toggleAccountStatus(accountId: number, status: 'ACTIVE' | 'FROZEN'): Promise<void> {
    await this.withConnection(async (conn) => {
      await conn.execute(
        `BEGIN
           banking_pkg.toggle_account_status(
             p_account_id => :p_account_id,
             p_status     => :p_status
           );
         END;`,
        { p_account_id: accountId, p_status: status },
      );
    });
  }

  async deposit(input: { accountId: number; amount: number; description: string }): Promise<{ txnId: number }> {
    return this.withConnection(async (conn) => {
      const res = await conn.execute<{ p_txn_id: number }>(
        `BEGIN
           banking_pkg.deposit(
             p_account_id  => :p_account_id,
             p_amount      => :p_amount,
             p_description => :p_description,
             p_txn_id      => :p_txn_id
           );
         END;`,
        {
          p_account_id: input.accountId,
          p_amount: input.amount,
          p_description: input.description,
          p_txn_id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
      );
      return { txnId: Number(res.outBinds?.p_txn_id ?? 0) };
    });
  }

  async withdraw(input: { accountId: number; amount: number; description: string }): Promise<{ txnId: number }> {
    return this.withConnection(async (conn) => {
      const res = await conn.execute<{ p_txn_id: number }>(
        `BEGIN
           banking_pkg.withdraw(
             p_account_id  => :p_account_id,
             p_amount      => :p_amount,
             p_description => :p_description,
             p_txn_id      => :p_txn_id
           );
         END;`,
        {
          p_account_id: input.accountId,
          p_amount: input.amount,
          p_description: input.description,
          p_txn_id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
      );
      return { txnId: Number(res.outBinds?.p_txn_id ?? 0) };
    });
  }

  async transferFunds(input: {
    fromAccountId: number;
    toAccountId: number;
    amount: number;
    description: string;
  }): Promise<void> {
    await this.withConnection(async (conn) => {
      await conn.execute(
        `BEGIN
           banking_pkg.transfer_funds(
             p_from_account_id => :p_from_account_id,
             p_to_account_id   => :p_to_account_id,
             p_amount          => :p_amount,
             p_description     => :p_description
           );
         END;`,
        {
          p_from_account_id: input.fromAccountId,
          p_to_account_id: input.toAccountId,
          p_amount: input.amount,
          p_description: input.description,
        },
      );
    });
  }

  async applyLoan(input: {
    customerId: number;
    accountId: number;
    principal: number;
    interestRate: number;
    termMonths: number;
  }): Promise<{ loanId: number }> {
    return this.withConnection(async (conn) => {
      const res = await conn.execute<{ p_loan_id: number }>(
        `BEGIN
           banking_pkg.apply_loan(
             p_customer_id   => :p_customer_id,
             p_account_id    => :p_account_id,
             p_principal     => :p_principal,
             p_interest_rate => :p_interest_rate,
             p_term_months   => :p_term_months,
             p_loan_id       => :p_loan_id
           );
         END;`,
        {
          p_customer_id: input.customerId,
          p_account_id: input.accountId,
          p_principal: input.principal,
          p_interest_rate: input.interestRate,
          p_term_months: input.termMonths,
          p_loan_id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
      );
      return { loanId: Number(res.outBinds?.p_loan_id ?? 0) };
    });
  }

  async repayLoan(input: { loanId: number; amount: number }): Promise<void> {
    await this.withConnection(async (conn) => {
      await conn.execute(
        `BEGIN
           banking_pkg.repay_loan(
             p_loan_id => :p_loan_id,
             p_amount  => :p_amount
           );
         END;`,
        { p_loan_id: input.loanId, p_amount: input.amount },
      );
    });
  }

  async hasAdminUser(): Promise<boolean> {
    return this.withConnection(async (conn) => {
      const res = await conn.execute<{ CNT: number }>(
        `SELECT COUNT(*) AS cnt FROM app_users WHERE role = 'ADMIN'`,
      );
      return Number(res.rows?.[0]?.CNT ?? 0) > 0;
    });
  }

  async findUserByUsername(username: string): Promise<AppUserRecord | null> {
    return this.withConnection(async (conn) => {
      const res = await conn.execute<{
        USER_ID: number;
        USERNAME: string;
        FULL_NAME: string;
        PASSWORD_HASH: string;
        ROLE: UserRole;
        CREATED_AT: Date;
      }>(
        `SELECT user_id, username, full_name, password_hash, role, created_at
         FROM app_users
         WHERE username = :p_username`,
        { p_username: username.trim().toLowerCase() },
      );
      const row = res.rows?.[0];
      if (!row) return null;
      return {
        userId: row.USER_ID,
        username: row.USERNAME,
        fullName: row.FULL_NAME,
        passwordHash: row.PASSWORD_HASH,
        role: row.ROLE,
        createdAt: row.CREATED_AT.toISOString(),
      };
    });
  }

  async registerUser(input: {
    username: string;
    fullName: string;
    passwordHash: string;
    role: UserRole;
  }): Promise<AuthUser> {
    return this.withConnection(async (conn) => {
      const res = await conn.execute<{ p_user_id: number }>(
        `BEGIN
           banking_pkg.register_user(
             p_username      => :p_username,
             p_full_name     => :p_full_name,
             p_password_hash => :p_password_hash,
             p_role          => :p_role,
             p_user_id       => :p_user_id
           );
         END;`,
        {
          p_username: input.username,
          p_full_name: input.fullName,
          p_password_hash: input.passwordHash,
          p_role: input.role,
          p_user_id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
      );
      return {
        userId: Number(res.outBinds?.p_user_id ?? 0),
        username: input.username.trim().toLowerCase(),
        fullName: input.fullName.trim(),
        role: input.role,
      };
    });
  }
}
