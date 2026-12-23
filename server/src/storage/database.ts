export interface QueryResult<T> {
  readonly rows: T[];
  readonly rowCount?: number | null;
}

export interface SqlClient {
  query<T = Record<string, unknown>>(
    text: string,
    params?: readonly unknown[],
  ): Promise<QueryResult<T>>;
}

export interface Database extends SqlClient {
  transaction<T>(callback: (tx: SqlClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
