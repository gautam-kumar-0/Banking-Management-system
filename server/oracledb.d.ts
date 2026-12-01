declare module 'oracledb' {
  export const OUT_FORMAT_OBJECT: number;
  export const BIND_IN: number;
  export const BIND_OUT: number;
  export const NUMBER: number;
  export const STRING: number;

  export interface BindDefinition {
    dir?: number;
    type?: number;
    maxSize?: number;
    val?: unknown;
  }

  export type BindParameters = Record<string, unknown | BindDefinition>;

  export interface Result<T = Record<string, unknown>> {
    rows?: T[];
    outBinds?: T;
    rowsAffected?: number;
  }

  export interface Connection {
    execute<T = Record<string, unknown>>(
      sql: string,
      bindParams?: BindParameters,
    ): Promise<Result<T>>;
    close(): Promise<void>;
  }

  export interface PoolAttributes {
    user: string;
    password: string;
    connectString: string;
    poolMin?: number;
    poolMax?: number;
    poolIncrement?: number;
  }

  export interface Pool {
    getConnection(): Promise<Connection>;
    close(drainTime?: number): Promise<void>;
  }

  export function createPool(config: PoolAttributes): Promise<Pool>;

  const oracledb: {
    outFormat: number;
    OUT_FORMAT_OBJECT: number;
    BIND_IN: number;
    BIND_OUT: number;
    NUMBER: number;
    STRING: number;
    createPool: typeof createPool;
  };

  export default oracledb;
}
