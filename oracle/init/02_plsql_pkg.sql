-- ============================================================================
-- CoreBank PL/SQL - Stored Package & Triggers (02_plsql_pkg.sql)
-- Encapsulates core banking business logic, exception handling, and auditing.
-- ============================================================================

ALTER SESSION SET CONTAINER = FREEPDB1;
ALTER SESSION SET CURRENT_SCHEMA = bank_user;

-- ----------------------------------------------------------------------------
-- Package Specification
-- ----------------------------------------------------------------------------
CREATE OR REPLACE PACKAGE banking_pkg AS
    PROCEDURE create_customer(
        p_full_name   IN  VARCHAR2,
        p_email       IN  VARCHAR2,
        p_phone       IN  VARCHAR2,
        p_address     IN  VARCHAR2,
        p_customer_id OUT NUMBER
    );

    PROCEDURE open_account(
        p_customer_id     IN  NUMBER,
        p_account_type    IN  VARCHAR2,
        p_initial_deposit IN  NUMBER,
        p_account_id      OUT NUMBER,
        p_account_number  OUT VARCHAR2
    );

    PROCEDURE toggle_account_status(
        p_account_id IN NUMBER,
        p_status     IN VARCHAR2
    );

    PROCEDURE deposit(
        p_account_id  IN  NUMBER,
        p_amount      IN  NUMBER,
        p_description IN  VARCHAR2,
        p_txn_id      OUT NUMBER
    );

    PROCEDURE withdraw(
        p_account_id  IN  NUMBER,
        p_amount      IN  NUMBER,
        p_description IN  VARCHAR2,
        p_txn_id      OUT NUMBER
    );

    PROCEDURE transfer_funds(
        p_from_account_id IN NUMBER,
        p_to_account_id   IN NUMBER,
        p_amount          IN NUMBER,
        p_description     IN VARCHAR2
    );

    PROCEDURE apply_loan(
        p_customer_id   IN  NUMBER,
        p_account_id    IN  NUMBER,
        p_principal     IN  NUMBER,
        p_interest_rate IN  NUMBER,
        p_term_months   IN  NUMBER,
        p_loan_id       OUT NUMBER
    );

    PROCEDURE repay_loan(
        p_loan_id IN NUMBER,
        p_amount  IN NUMBER
    );

    FUNCTION get_total_bank_balance RETURN NUMBER;

    PROCEDURE register_user(
        p_username      IN  VARCHAR2,
        p_full_name     IN  VARCHAR2,
        p_password_hash IN  VARCHAR2,
        p_role          IN  VARCHAR2,
        p_user_id       OUT NUMBER
    );
END banking_pkg;
/

-- ----------------------------------------------------------------------------
-- Package Body
-- ----------------------------------------------------------------------------
CREATE OR REPLACE PACKAGE BODY banking_pkg AS

    PROCEDURE create_customer(
        p_full_name   IN  VARCHAR2,
        p_email       IN  VARCHAR2,
        p_phone       IN  VARCHAR2,
        p_address     IN  VARCHAR2,
        p_customer_id OUT NUMBER
    ) IS
    BEGIN
        INSERT INTO customers (full_name, email, phone, address)
        VALUES (TRIM(p_full_name), LOWER(TRIM(p_email)), TRIM(p_phone), TRIM(p_address))
        RETURNING customer_id INTO p_customer_id;

        INSERT INTO audit_logs (table_name, action_type, record_id, details, flagged)
        VALUES ('CUSTOMERS', 'CREATE', p_customer_id, 'Registered customer: ' || TRIM(p_full_name), 'N');

        COMMIT;
    EXCEPTION
        WHEN DUP_VAL_ON_INDEX THEN
            ROLLBACK;
            RAISE_APPLICATION_ERROR(-20010, 'A customer with this email already exists.');
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END create_customer;

    PROCEDURE open_account(
        p_customer_id     IN  NUMBER,
        p_account_type    IN  VARCHAR2,
        p_initial_deposit IN  NUMBER,
        p_account_id      OUT NUMBER,
        p_account_number  OUT VARCHAR2
    ) IS
        v_count NUMBER;
    BEGIN
        SELECT COUNT(*) INTO v_count FROM customers WHERE customer_id = p_customer_id;
        IF v_count = 0 THEN
            RAISE_APPLICATION_ERROR(-20003, 'Customer not found.');
        END IF;

        IF p_initial_deposit < 0 THEN
            RAISE_APPLICATION_ERROR(-20004, 'Initial deposit cannot be negative.');
        END IF;

        p_account_number := 'AC-' || TO_CHAR(SYSDATE, 'YY') || '-' || LPAD(TRUNC(DBMS_RANDOM.VALUE(100000, 999999)), 6, '0');

        INSERT INTO accounts (customer_id, account_number, account_type, balance, status)
        VALUES (p_customer_id, p_account_number, UPPER(TRIM(p_account_type)), p_initial_deposit, 'ACTIVE')
        RETURNING account_id INTO p_account_id;

        IF p_initial_deposit > 0 THEN
            INSERT INTO transactions (account_id, txn_type, amount, balance_after, description)
            VALUES (p_account_id, 'DEPOSIT', p_initial_deposit, p_initial_deposit, 'Opening account deposit');
        END IF;

        COMMIT;
    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END open_account;

    PROCEDURE toggle_account_status(
        p_account_id IN NUMBER,
        p_status     IN VARCHAR2
    ) IS
        v_status VARCHAR2(20) := UPPER(TRIM(p_status));
    BEGIN
        IF v_status NOT IN ('ACTIVE', 'FROZEN', 'CLOSED') THEN
            RAISE_APPLICATION_ERROR(-20005, 'Invalid account status.');
        END IF;

        UPDATE accounts
        SET status = v_status
        WHERE account_id = p_account_id;

        IF SQL%ROWCOUNT = 0 THEN
            RAISE_APPLICATION_ERROR(-20003, 'Account not found.');
        END IF;

        COMMIT;
    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END toggle_account_status;

    PROCEDURE deposit(
        p_account_id  IN  NUMBER,
        p_amount      IN  NUMBER,
        p_description IN  VARCHAR2,
        p_txn_id      OUT NUMBER
    ) IS
        v_status      VARCHAR2(20);
        v_new_balance NUMBER(14, 2);
    BEGIN
        IF p_amount IS NULL OR p_amount <= 0 THEN
            RAISE_APPLICATION_ERROR(-20004, 'Deposit amount must be greater than zero.');
        END IF;

        SELECT status, balance + p_amount
        INTO v_status, v_new_balance
        FROM accounts
        WHERE account_id = p_account_id
        FOR UPDATE;

        IF v_status <> 'ACTIVE' THEN
            RAISE_APPLICATION_ERROR(-20002, 'Account is ' || v_status || ' and cannot accept deposits.');
        END IF;

        UPDATE accounts
        SET balance = v_new_balance
        WHERE account_id = p_account_id;

        INSERT INTO transactions (account_id, txn_type, amount, balance_after, description)
        VALUES (p_account_id, 'DEPOSIT', p_amount, v_new_balance, NVL(p_description, 'Cash deposit'))
        RETURNING txn_id INTO p_txn_id;

        COMMIT;
    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            ROLLBACK;
            RAISE_APPLICATION_ERROR(-20003, 'Account not found.');
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END deposit;

    PROCEDURE withdraw(
        p_account_id  IN  NUMBER,
        p_amount      IN  NUMBER,
        p_description IN  VARCHAR2,
        p_txn_id      OUT NUMBER
    ) IS
        v_status      VARCHAR2(20);
        v_balance     NUMBER(14, 2);
        v_new_balance NUMBER(14, 2);
    BEGIN
        IF p_amount IS NULL OR p_amount <= 0 THEN
            RAISE_APPLICATION_ERROR(-20004, 'Withdrawal amount must be greater than zero.');
        END IF;

        SELECT status, balance
        INTO v_status, v_balance
        FROM accounts
        WHERE account_id = p_account_id
        FOR UPDATE;

        IF v_status <> 'ACTIVE' THEN
            RAISE_APPLICATION_ERROR(-20002, 'Account is ' || v_status || ' and cannot process withdrawals.');
        END IF;

        IF v_balance < p_amount THEN
            RAISE_APPLICATION_ERROR(-20001, 'Insufficient funds. Available balance is ' || TO_CHAR(v_balance, 'FM999,999,990.00'));
        END IF;

        v_new_balance := v_balance - p_amount;

        UPDATE accounts
        SET balance = v_new_balance
        WHERE account_id = p_account_id;

        INSERT INTO transactions (account_id, txn_type, amount, balance_after, description)
        VALUES (p_account_id, 'WITHDRAWAL', p_amount, v_new_balance, NVL(p_description, 'Cash withdrawal'))
        RETURNING txn_id INTO p_txn_id;

        COMMIT;
    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            ROLLBACK;
            RAISE_APPLICATION_ERROR(-20003, 'Account not found.');
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END withdraw;

    PROCEDURE transfer_funds(
        p_from_account_id IN NUMBER,
        p_to_account_id   IN NUMBER,
        p_amount          IN NUMBER,
        p_description     IN VARCHAR2
    ) IS
        v_first_id   NUMBER;
        v_second_id  NUMBER;
        v_from_bal   NUMBER(14, 2);
        v_from_stat  VARCHAR2(20);
        v_to_bal     NUMBER(14, 2);
        v_to_stat    VARCHAR2(20);
        v_note       VARCHAR2(250);
    BEGIN
        IF p_from_account_id = p_to_account_id THEN
            RAISE_APPLICATION_ERROR(-20006, 'Source and destination accounts must be different.');
        END IF;

        IF p_amount IS NULL OR p_amount <= 0 THEN
            RAISE_APPLICATION_ERROR(-20004, 'Transfer amount must be greater than zero.');
        END IF;

        -- Deterministic lock ordering to prevent deadlocks
        v_first_id  := LEAST(p_from_account_id, p_to_account_id);
        v_second_id := GREATEST(p_from_account_id, p_to_account_id);

        FOR r IN (
            SELECT account_id, balance, status
            FROM accounts
            WHERE account_id IN (v_first_id, v_second_id)
            ORDER BY account_id
            FOR UPDATE
        ) LOOP
            IF r.account_id = p_from_account_id THEN
                v_from_bal  := r.balance;
                v_from_stat := r.status;
            ELSE
                v_to_bal  := r.balance;
                v_to_stat := r.status;
            END IF;
        END LOOP;

        IF v_from_stat IS NULL OR v_to_stat IS NULL THEN
            RAISE_APPLICATION_ERROR(-20003, 'One or both accounts could not be found.');
        END IF;

        IF v_from_stat <> 'ACTIVE' OR v_to_stat <> 'ACTIVE' THEN
            RAISE_APPLICATION_ERROR(-20002, 'Both source and destination accounts must be ACTIVE.');
        END IF;

        IF v_from_bal < p_amount THEN
            RAISE_APPLICATION_ERROR(-20001, 'Insufficient funds in source account.');
        END IF;

        v_from_bal := v_from_bal - p_amount;
        v_to_bal   := v_to_bal + p_amount;
        v_note     := NVL(p_description, 'Internal fund transfer');

        UPDATE accounts SET balance = v_from_bal WHERE account_id = p_from_account_id;
        UPDATE accounts SET balance = v_to_bal   WHERE account_id = p_to_account_id;

        INSERT INTO transactions (account_id, txn_type, amount, balance_after, related_account_id, description)
        VALUES (p_from_account_id, 'TRANSFER_OUT', p_amount, v_from_bal, p_to_account_id, v_note);

        INSERT INTO transactions (account_id, txn_type, amount, balance_after, related_account_id, description)
        VALUES (p_to_account_id, 'TRANSFER_IN', p_amount, v_to_bal, p_from_account_id, v_note);

        COMMIT;
    EXCEPTION
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END transfer_funds;

    PROCEDURE apply_loan(
        p_customer_id   IN  NUMBER,
        p_account_id    IN  NUMBER,
        p_principal     IN  NUMBER,
        p_interest_rate IN  NUMBER,
        p_term_months   IN  NUMBER,
        p_loan_id       OUT NUMBER
    ) IS
        v_acc_customer NUMBER;
        v_acc_status   VARCHAR2(20);
        v_new_balance  NUMBER(14, 2);
        v_total_due    NUMBER(14, 2);
    BEGIN
        IF p_principal <= 0 OR p_term_months <= 0 OR p_interest_rate < 0 THEN
            RAISE_APPLICATION_ERROR(-20004, 'Invalid loan principal, interest rate, or term.');
        END IF;

        SELECT customer_id, status, balance + p_principal
        INTO v_acc_customer, v_acc_status, v_new_balance
        FROM accounts
        WHERE account_id = p_account_id
        FOR UPDATE;

        IF v_acc_customer <> p_customer_id THEN
            RAISE_APPLICATION_ERROR(-20007, 'Selected account does not belong to the customer.');
        END IF;

        IF v_acc_status <> 'ACTIVE' THEN
            RAISE_APPLICATION_ERROR(-20002, 'Destination account must be ACTIVE to disburse a loan.');
        END IF;

        -- Simple interest total repayment calculation for university practical
        v_total_due := ROUND(p_principal * (1 + (p_interest_rate / 100) * (p_term_months / 12)), 2);

        INSERT INTO loans (customer_id, account_id, principal_amount, interest_rate, term_months, remaining_balance, status)
        VALUES (p_customer_id, p_account_id, p_principal, p_interest_rate, p_term_months, v_total_due, 'ACTIVE')
        RETURNING loan_id INTO p_loan_id;

        UPDATE accounts SET balance = v_new_balance WHERE account_id = p_account_id;

        INSERT INTO transactions (account_id, txn_type, amount, balance_after, description)
        VALUES (p_account_id, 'LOAN_DISBURSE', p_principal, v_new_balance, 'Loan #' || p_loan_id || ' disbursement');

        COMMIT;
    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            ROLLBACK;
            RAISE_APPLICATION_ERROR(-20003, 'Account not found.');
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END apply_loan;

    PROCEDURE repay_loan(
        p_loan_id IN NUMBER,
        p_amount  IN NUMBER
    ) IS
        v_account_id  NUMBER;
        v_remaining   NUMBER(14, 2);
        v_loan_status VARCHAR2(20);
        v_acc_balance NUMBER(14, 2);
        v_acc_status  VARCHAR2(20);
        v_pay_amount  NUMBER(14, 2);
        v_new_balance NUMBER(14, 2);
        v_new_rem     NUMBER(14, 2);
    BEGIN
        IF p_amount IS NULL OR p_amount <= 0 THEN
            RAISE_APPLICATION_ERROR(-20004, 'Repayment amount must be greater than zero.');
        END IF;

        SELECT account_id, remaining_balance, status
        INTO v_account_id, v_remaining, v_loan_status
        FROM loans
        WHERE loan_id = p_loan_id
        FOR UPDATE;

        IF v_loan_status <> 'ACTIVE' OR v_remaining <= 0 THEN
            RAISE_APPLICATION_ERROR(-20008, 'Loan is already paid off.');
        END IF;

        SELECT balance, status
        INTO v_acc_balance, v_acc_status
        FROM accounts
        WHERE account_id = v_account_id
        FOR UPDATE;

        IF v_acc_status <> 'ACTIVE' THEN
            RAISE_APPLICATION_ERROR(-20002, 'Linked account is not ACTIVE.');
        END IF;

        v_pay_amount := LEAST(p_amount, v_remaining);

        IF v_acc_balance < v_pay_amount THEN
            RAISE_APPLICATION_ERROR(-20001, 'Insufficient funds in linked account to repay loan.');
        END IF;

        v_new_balance := v_acc_balance - v_pay_amount;
        v_new_rem     := v_remaining - v_pay_amount;

        UPDATE accounts SET balance = v_new_balance WHERE account_id = v_account_id;

        UPDATE loans
        SET remaining_balance = v_new_rem,
            status = CASE WHEN v_new_rem = 0 THEN 'PAID' ELSE 'ACTIVE' END
        WHERE loan_id = p_loan_id;

        INSERT INTO transactions (account_id, txn_type, amount, balance_after, description)
        VALUES (v_account_id, 'LOAN_REPAY', v_pay_amount, v_new_balance, 'Loan #' || p_loan_id || ' repayment');

        COMMIT;
    EXCEPTION
        WHEN NO_DATA_FOUND THEN
            ROLLBACK;
            RAISE_APPLICATION_ERROR(-20003, 'Loan or account not found.');
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END repay_loan;

    FUNCTION get_total_bank_balance RETURN NUMBER IS
        v_total NUMBER(16, 2);
    BEGIN
        SELECT NVL(SUM(balance), 0) INTO v_total FROM accounts WHERE status <> 'CLOSED';
        RETURN v_total;
    END get_total_bank_balance;

    PROCEDURE register_user(
        p_username      IN  VARCHAR2,
        p_full_name     IN  VARCHAR2,
        p_password_hash IN  VARCHAR2,
        p_role          IN  VARCHAR2,
        p_user_id       OUT NUMBER
    ) IS
        v_role VARCHAR2(20) := UPPER(TRIM(p_role));
    BEGIN
        IF v_role NOT IN ('ADMIN', 'USER') THEN
            RAISE_APPLICATION_ERROR(-20009, 'Invalid user role.');
        END IF;

        INSERT INTO app_users (username, full_name, password_hash, role)
        VALUES (LOWER(TRIM(p_username)), TRIM(p_full_name), p_password_hash, v_role)
        RETURNING user_id INTO p_user_id;

        INSERT INTO audit_logs (table_name, action_type, record_id, details, flagged)
        VALUES ('APP_USERS', 'REGISTER', p_user_id, 'Registered ' || v_role || ' user: ' || LOWER(TRIM(p_username)), 'N');

        COMMIT;
    EXCEPTION
        WHEN DUP_VAL_ON_INDEX THEN
            ROLLBACK;
            RAISE_APPLICATION_ERROR(-20011, 'Username is already taken.');
        WHEN OTHERS THEN
            ROLLBACK;
            RAISE;
    END register_user;

END banking_pkg;
/

-- ----------------------------------------------------------------------------
-- Trigger 1: Automatic Account Audit Trail
-- ----------------------------------------------------------------------------
CREATE OR REPLACE TRIGGER trg_audit_account_change
AFTER INSERT OR UPDATE ON accounts
FOR EACH ROW
BEGIN
    IF INSERTING THEN
        INSERT INTO audit_logs (table_name, action_type, record_id, details, flagged)
        VALUES (
            'ACCOUNTS',
            'OPEN_ACCOUNT',
            :NEW.account_id,
            'Opened ' || :NEW.account_type || ' account ' || :NEW.account_number || ' with balance ' || TO_CHAR(:NEW.balance, 'FM999,999,990.00'),
            'N'
        );
    ELSIF UPDATING THEN
        IF :OLD.status <> :NEW.status THEN
            INSERT INTO audit_logs (table_name, action_type, record_id, details, flagged)
            VALUES (
                'ACCOUNTS',
                'STATUS_CHANGE',
                :NEW.account_id,
                'Account ' || :NEW.account_number || ' status changed from ' || :OLD.status || ' to ' || :NEW.status,
                CASE WHEN :NEW.status = 'FROZEN' THEN 'Y' ELSE 'N' END
            );
        ELSIF :OLD.balance <> :NEW.balance THEN
            INSERT INTO audit_logs (table_name, action_type, record_id, details, flagged)
            VALUES (
                'ACCOUNTS',
                'BALANCE_UPDATE',
                :NEW.account_id,
                'Account ' || :NEW.account_number || ' balance updated: ' || TO_CHAR(:OLD.balance, 'FM999,999,990.00') || ' -> ' || TO_CHAR(:NEW.balance, 'FM999,999,990.00'),
                'N'
            );
        END IF;
    END IF;
END;
/

-- ----------------------------------------------------------------------------
-- Trigger 2: High-Value / Fraud Detection Flagging (>= 10,000)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE TRIGGER trg_fraud_large_txn
AFTER INSERT ON transactions
FOR EACH ROW
WHEN (NEW.amount >= 10000)
BEGIN
    INSERT INTO audit_logs (table_name, action_type, record_id, details, flagged)
    VALUES (
        'TRANSACTIONS',
        'HIGH_VALUE_ALERT',
        :NEW.txn_id,
        'Flagged ' || :NEW.txn_type || ' of ' || TO_CHAR(:NEW.amount, 'FM999,999,990.00') || ' on account ID ' || :NEW.account_id,
        'Y'
    );
END;
/
