import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  type AuthenticatedRequest,
  hashPassword,
  requireAdmin,
  requireAuth,
  revokeAuthToken,
  signAuthToken,
  verifyConfiguredAdminPasscode,
  verifyPassword,
} from './server/auth.ts';
import { OracleBankService } from './server/oracleService.ts';
import { LocalPreviewBankService, PlsqlDomainError } from './server/plsqlFallback.ts';
import type { BankService } from './server/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const ORACLE_CONNECTION_STRING = (process.env.ORACLE_CONNECTION_STRING ?? '').trim();
const ORACLE_USER = (process.env.ORACLE_USER ?? 'bank_user').trim();
const ORACLE_PASSWORD = process.env.ORACLE_PASSWORD ?? '';
const CONFIGURED_ADMIN_PASSCODE = (process.env.BANK_ADMIN_PASSCODE ?? '').trim();

function isUsableOracleConnectString(connStr: string): boolean {
  if (!connStr || connStr.startsWith('MY_')) return false;
  // Easy Connect (e.g. oracle:1521/FREEPDB1 or localhost/FREEPDB1) or TNS descriptor
  const isEasyConnect = /^[^/\s:]+(:\d+)?\/[^/\s]+$/.test(connStr);
  const isDescriptor = /^\(DESCRIPTION\s*=/i.test(connStr);
  const hasTnsDir = Boolean(process.env.TNS_ADMIN || process.env.ORACLE_CONFIG_DIR);
  return isEasyConnect || isDescriptor || hasTnsDir;
}

async function createBankService(): Promise<BankService> {
  if (ORACLE_CONNECTION_STRING && ORACLE_PASSWORD && isUsableOracleConnectString(ORACLE_CONNECTION_STRING)) {
    const oracleService = new OracleBankService({
      user: ORACLE_USER,
      password: ORACLE_PASSWORD,
      connectString: ORACLE_CONNECTION_STRING,
    });
    try {
      await oracleService.init();
      console.log(`Connected to Oracle Database (${ORACLE_CONNECTION_STRING})`);
      return oracleService;
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Connection unavailable';
      console.info(`Oracle Database unavailable (${reason}); using Local PL/SQL Preview Mode.`);
    }
  } else if (ORACLE_CONNECTION_STRING && !isUsableOracleConnectString(ORACLE_CONNECTION_STRING)) {
    console.info(
      'ORACLE_CONNECTION_STRING is not an Easy Connect string (e.g. localhost:1521/FREEPDB1) and no TNS_ADMIN directory is set; using Local PL/SQL Preview Mode.',
    );
  }
  console.log('Running in Local PL/SQL Preview Mode (set ORACLE_CONNECTION_STRING & ORACLE_PASSWORD for Oracle DB)');
  return new LocalPreviewBankService();
}

function parsePositiveInt(value: unknown, fieldName: string): number {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new PlsqlDomainError(`${fieldName} must be a positive integer.`);
  }
  return num;
}

function parsePositiveAmount(value: unknown, fieldName: string): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new PlsqlDomainError(`${fieldName} must be greater than zero.`);
  }
  return Math.round(num * 100) / 100;
}

function parseNonNegativeAmount(value: unknown, fieldName: string): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new PlsqlDomainError(`${fieldName} cannot be negative.`);
  }
  return Math.round(num * 100) / 100;
}

function requireString(value: unknown, fieldName: string, maxLen = 200): string {
  if (typeof value !== 'string') {
    throw new PlsqlDomainError(`${fieldName} is required.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new PlsqlDomainError(`${fieldName} cannot be empty.`);
  }
  if (trimmed.length > maxLen) {
    throw new PlsqlDomainError(`${fieldName} exceeds maximum length of ${maxLen}.`);
  }
  return trimmed;
}

function requireUsername(value: unknown): string {
  const raw = requireString(value, 'Username', 60).toLowerCase();
  if (!/^[a-z0-9._-]{3,60}$/.test(raw)) {
    throw new PlsqlDomainError('Username must be 3–60 characters (letters, numbers, dot, underscore, hyphen).');
  }
  return raw;
}

function requirePassword(value: unknown): string {
  if (typeof value !== 'string' || value.length < 6 || value.length > 128) {
    throw new PlsqlDomainError('Password must be between 6 and 128 characters.');
  }
  return value;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  const bankService = await createBankService();
  let setupAdminInFlight = false;

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      mode: bankService.mode,
      engineLabel: bankService.engineLabel,
    });
  });

  // -------------------------------------------------------------------------
  // Public Authentication Routes
  // -------------------------------------------------------------------------
  app.get('/api/auth/status', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const hasClaimedAdmin = await bankService.hasAdminUser();
      const needsAdminSetup = !CONFIGURED_ADMIN_PASSCODE && !hasClaimedAdmin;
      res.json({
        needsAdminSetup,
        mode: bankService.mode,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/setup-admin', async (req: Request, res: Response, next: NextFunction) => {
    if (setupAdminInFlight) {
      res.status(409).json({ error: 'Admin setup is already in progress.' });
      return;
    }
    setupAdminInFlight = true;
    try {
      const hasClaimedAdmin = await bankService.hasAdminUser();
      if (CONFIGURED_ADMIN_PASSCODE || hasClaimedAdmin) {
        res.status(403).json({ error: 'Admin account is already configured.' });
        return;
      }
      const fullName =
        typeof req.body?.fullName === 'string' && req.body.fullName.trim()
          ? req.body.fullName.trim().slice(0, 120)
          : 'Bank Administrator';
      const password = requirePassword(req.body?.password);
      const passwordHash = await hashPassword(password);
      const user = await bankService.registerUser({
        username: 'admin',
        fullName,
        passwordHash,
        role: 'ADMIN',
      });
      const token = signAuthToken(user);
      res.status(201).json({ token, user });
    } catch (err) {
      next(err);
    } finally {
      setupAdminInFlight = false;
    }
  });

  app.post('/api/auth/register', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const fullName = requireString(req.body?.fullName, 'Full name', 120);
      const username = requireUsername(req.body?.username);
      if (username === 'admin') {
        throw new PlsqlDomainError('The username "admin" is reserved.');
      }
      const password = requirePassword(req.body?.password);
      const passwordHash = await hashPassword(password);
      const user = await bankService.registerUser({
        username,
        fullName,
        passwordHash,
        role: 'USER',
      });
      const token = signAuthToken(user);
      res.status(201).json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const username = requireString(req.body?.username, 'Username', 60).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!password) {
        throw new PlsqlDomainError('Password is required.');
      }

      // Configured BANK_ADMIN_PASSCODE overrides any claimed admin fallback hash
      if (username === 'admin' && CONFIGURED_ADMIN_PASSCODE) {
        if (!verifyConfiguredAdminPasscode(password, CONFIGURED_ADMIN_PASSCODE)) {
          res.status(401).json({ error: 'Invalid username or password.' });
          return;
        }
        const adminUser = {
          userId: 0,
          username: 'admin',
          fullName: 'Bank Administrator',
          role: 'ADMIN' as const,
        };
        res.json({ token: signAuthToken(adminUser), user: adminUser });
        return;
      }

      const record = await bankService.findUserByUsername(username);
      if (!record || !(await verifyPassword(password, record.passwordHash))) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      const user = {
        userId: record.userId,
        username: record.username,
        fullName: record.fullName,
        role: record.role,
      };
      res.json({ token: signAuthToken(user), user });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.rawToken) {
      revokeAuthToken(req.rawToken);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  // -------------------------------------------------------------------------
  // Protected Banking Routes
  // -------------------------------------------------------------------------
  app.get('/api/dashboard', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = await bankService.getDashboard();
      if (req.user?.role !== 'ADMIN') {
        res.json({
          ...data,
          auditLogs: [],
        });
        return;
      }
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/customers', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const fullName = requireString(req.body?.fullName, 'Full name', 120);
      const email = requireString(req.body?.email, 'Email', 160);
      const phone = requireString(req.body?.phone, 'Phone', 30);
      const address = typeof req.body?.address === 'string' ? req.body.address.trim().slice(0, 250) : '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new PlsqlDomainError('Please enter a valid email address.');
      }
      const created = await bankService.createCustomer({ fullName, email, phone, address });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/accounts', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const customerId = parsePositiveInt(req.body?.customerId, 'Customer ID');
      const rawType = typeof req.body?.accountType === 'string' ? req.body.accountType.trim().toUpperCase() : '';
      if (rawType !== 'SAVINGS' && rawType !== 'CHECKING') {
        throw new PlsqlDomainError('Account type must be SAVINGS or CHECKING.');
      }
      const initialDeposit = parseNonNegativeAmount(req.body?.initialDeposit ?? 0, 'Initial deposit');
      const created = await bankService.openAccount({
        customerId,
        accountType: rawType,
        initialDeposit,
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/accounts/:id/status', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const accountId = parsePositiveInt(req.params.id, 'Account ID');
      const rawStatus = typeof req.body?.status === 'string' ? req.body.status.trim().toUpperCase() : '';
      if (rawStatus !== 'ACTIVE' && rawStatus !== 'FROZEN') {
        throw new PlsqlDomainError('Status must be ACTIVE or FROZEN.');
      }
      await bankService.toggleAccountStatus(accountId, rawStatus);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/transactions/deposit', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const accountId = parsePositiveInt(req.body?.accountId, 'Account ID');
      const amount = parsePositiveAmount(req.body?.amount, 'Deposit amount');
      const description =
        typeof req.body?.description === 'string' && req.body.description.trim()
          ? req.body.description.trim().slice(0, 250)
          : 'Cash deposit';
      const result = await bankService.deposit({ accountId, amount, description });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/transactions/withdraw', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const accountId = parsePositiveInt(req.body?.accountId, 'Account ID');
      const amount = parsePositiveAmount(req.body?.amount, 'Withdrawal amount');
      const description =
        typeof req.body?.description === 'string' && req.body.description.trim()
          ? req.body.description.trim().slice(0, 250)
          : 'Cash withdrawal';
      const result = await bankService.withdraw({ accountId, amount, description });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/transactions/transfer', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const fromAccountId = parsePositiveInt(req.body?.fromAccountId, 'Source account ID');
      const toAccountId = parsePositiveInt(req.body?.toAccountId, 'Destination account ID');
      const amount = parsePositiveAmount(req.body?.amount, 'Transfer amount');
      const description =
        typeof req.body?.description === 'string' && req.body.description.trim()
          ? req.body.description.trim().slice(0, 250)
          : 'Internal fund transfer';
      await bankService.transferFunds({ fromAccountId, toAccountId, amount, description });
      res.status(201).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/loans/apply', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const customerId = parsePositiveInt(req.body?.customerId, 'Customer ID');
      const accountId = parsePositiveInt(req.body?.accountId, 'Disbursement account ID');
      const principal = parsePositiveAmount(req.body?.principal, 'Loan principal');
      const interestRate = parseNonNegativeAmount(req.body?.interestRate ?? 6.5, 'Interest rate');
      const termMonths = parsePositiveInt(req.body?.termMonths, 'Term months');
      const result = await bankService.applyLoan({
        customerId,
        accountId,
        principal,
        interestRate,
        termMonths,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/loans/:id/repay', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const loanId = parsePositiveInt(req.params.id, 'Loan ID');
      const amount = parsePositiveAmount(req.body?.amount, 'Repayment amount');
      await bankService.repayLoan({ loanId, amount });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof PlsqlDomainError) {
      res.status(400).json({ error: err.message });
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'An unexpected banking server error occurred.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CoreBank PL/SQL server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
