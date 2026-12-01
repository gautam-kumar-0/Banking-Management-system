-- ============================================================================
-- CoreBank PL/SQL - Initial Seed Data (03_seed_data.sql)
-- Calls BANKING_PKG stored procedures to populate university demo records.
-- ============================================================================

ALTER SESSION SET CONTAINER = FREEPDB1;
ALTER SESSION SET CURRENT_SCHEMA = bank_user;

DECLARE
    v_cust_1 NUMBER;
    v_cust_2 NUMBER;
    v_cust_3 NUMBER;
    v_cust_4 NUMBER;

    v_acc_1  NUMBER; v_num_1 VARCHAR2(20);
    v_acc_2  NUMBER; v_num_2 VARCHAR2(20);
    v_acc_3  NUMBER; v_num_3 VARCHAR2(20);
    v_acc_4  NUMBER; v_num_4 VARCHAR2(20);
    v_acc_5  NUMBER; v_num_5 VARCHAR2(20);

    v_txn_id NUMBER;
    v_loan_1 NUMBER;
BEGIN
    -- Create 4 customers
    banking_pkg.create_customer('Aarav Sharma', 'aarav.sharma@university.edu', '+1-555-0142', '240 College Ave, Hall B', v_cust_1);
    banking_pkg.create_customer('Maya Lin', 'maya.lin@university.edu', '+1-555-0188', '118 Oakridge Rd, Apt 4', v_cust_2);
    banking_pkg.create_customer('Daniel Okafor', 'daniel.okafor@university.edu', '+1-555-0194', '75 Harbor View Dr', v_cust_3);
    banking_pkg.create_customer('Elena Rostova', 'elena.rostova@university.edu', '+1-555-0129', '512 Cedar Park Ln', v_cust_4);

    -- Open 5 accounts
    banking_pkg.open_account(v_cust_1, 'SAVINGS',  8500.00,  v_acc_1, v_num_1);
    banking_pkg.open_account(v_cust_1, 'CHECKING', 2400.00,  v_acc_2, v_num_2);
    banking_pkg.open_account(v_cust_2, 'SAVINGS',  12400.00, v_acc_3, v_num_3);
    banking_pkg.open_account(v_cust_3, 'CHECKING', 3150.00,  v_acc_4, v_num_4);
    banking_pkg.open_account(v_cust_4, 'SAVINGS',  5800.00,  v_acc_5, v_num_5);

    -- Sample deposit, withdrawal, and atomic transfer
    banking_pkg.deposit(v_acc_1, 1500.00, 'Semester scholarship stipend', v_txn_id);
    banking_pkg.withdraw(v_acc_4, 450.00, 'Textbooks and lab fees', v_txn_id);
    banking_pkg.transfer_funds(v_acc_3, v_acc_2, 800.00, 'Shared capstone equipment split');

    -- Sample active loan
    banking_pkg.apply_loan(v_cust_4, v_acc_5, 5000.00, 6.50, 24, v_loan_1);
END;
/
