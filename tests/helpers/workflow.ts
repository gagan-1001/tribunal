import { loadProfiles } from '../../server/src/profiles/index.js';
import {
  SimulatedModelClient,
  type SimulatedReply,
} from '../support/simulated.js';
import type { ModelCallResult, ModelClient } from '../../server/src/model/types.js';
import type { Database, QueryResult, SqlClient } from '../../server/src/storage/database.js';
import type { InputSnapshot } from '../../server/src/storage/types.js';
import {
  createTribunalWorkflow,
  type TribunalWorkflow,
} from '../../server/src/workflow/index.js';

export const TEST_MODEL_ID = 'z-ai/glm-5.3';

/** The POST /api/runs body for a charge sheet and version. */
export function runRequest(
  chargeSheet: unknown,
  version: 1 | 2 = 1,
): { version: 1 | 2; chargeSheet: unknown } {
  return { version, chargeSheet };
}

export type Stage = 'ADVOCATE' | 'JUDGE';

export interface Deferred {
  readonly promise: Promise<void>;
  resolve(): void;
}

export function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

export function validAdvocateOutputValue(
  position: string,
  sentinel: string,
): Record<string, unknown> {
  return {
    position,
    points: [1, 2, 3].map((number) => ({
      text: `${sentinel} point ${number}`,
      factRefs: [1],
    })),
    objection: `${sentinel} objection`,
    answer: `${sentinel} answer`,
    doubt: `${sentinel} doubt`,
    closing: `${sentinel} closing argument`,
  };
}

export function validAdvocateText(position: string, sentinel: string): string {
  return JSON.stringify(validAdvocateOutputValue(position, sentinel));
}

export function validJudgeOutputValue(
  verdict: 'JUSTIFIED' | 'NOT JUSTIFIED',
  sentinel: string,
): Record<string, unknown> {
  return {
    verdict,
    mainPrinciple: `${sentinel} principle`,
    reasons: [
      { text: `${sentinel} reason 1`, factRefs: [1] },
      { text: `${sentinel} reason 2`, factRefs: [2] },
    ],
    objection: `${sentinel} objection`,
    answer: `${sentinel} answer`,
    doubt: `${sentinel} doubt`,
  };
}

export function validJudgeText(
  verdict: 'JUSTIFIED' | 'NOT JUSTIFIED',
  sentinel: string,
): string {
  return JSON.stringify(validJudgeOutputValue(verdict, sentinel));
}

/** One valid reply for every agent, in the order each agent may be called. */
export function allValidAgentReplies(): Record<string, SimulatedReply[]> {
  return {
    'jon-snow': [advocateReply('Defense: Jon should be judged by what he knew.', 'jon-snow')],
    'tyrion-lannister': [
      advocateReply('Defense: the outcome he feared was mass killing.', 'tyrion-lannister'),
    ],
    'daenerys-targaryen': [
      advocateReply('Prosecution: she was killed without a trial.', 'daenerys-targaryen'),
    ],
    'grey-worm': [advocateReply('Prosecution: the killing was not lawful.', 'grey-worm')],
    'judge-a': [judgeReply('JUSTIFIED', 'judge-a')],
    'judge-b': [judgeReply('NOT JUSTIFIED', 'judge-b')],
    'judge-c': [judgeReply('JUSTIFIED', 'judge-c')],
  };
}

export function advocateReply(text: string, sentinel: string) {
  return { kind: 'success' as const, text: validAdvocateText(text, sentinel) };
}

export function judgeReply(verdict: 'JUSTIFIED' | 'NOT JUSTIFIED', sentinel: string) {
  return { kind: 'success' as const, text: validJudgeText(verdict, sentinel) };
}

export interface WorkflowTestOptions {
  readonly dailyLimit?: number;
  readonly modelClient?: ModelClient;
  readonly log?: (message: string) => void;
  readonly databaseRetryWaitsMs?: readonly number[];
}

export async function makeWorkflow(
  database: Database,
  options: WorkflowTestOptions = {},
): Promise<TribunalWorkflow> {
  const profiles = await loadProfiles();
  return createTribunalWorkflow({
    database,
    modelClient: options.modelClient ?? new SimulatedModelClient(),
    versionOneModelId: TEST_MODEL_ID,
    dailyModelCallLimit: options.dailyLimit ?? 42,
    profiles,
    ...(options.log === undefined ? {} : { log: options.log }),
    ...(options.databaseRetryWaitsMs === undefined
      ? {}
      : { databaseRetryWaitsMs: options.databaseRetryWaitsMs }),
  });
}

function stageOf(snapshot: InputSnapshot): Stage {
  return snapshot.profileId.startsWith('judge-') ? 'JUDGE' : 'ADVOCATE';
}

/**
 * Wraps another client and holds calls per stage until that stage is released.
 * It lets a test prove that calls overlap (the in-flight count reaches the
 * whole stage) instead of assuming the order.
 */
export class StagedGatedModelClient implements ModelClient {
  readonly requests: InputSnapshot[] = [];
  private readonly gates: Record<Stage, Deferred> = {
    ADVOCATE: deferred(),
    JUDGE: deferred(),
  };
  private readonly inFlight: Record<Stage, number> = { ADVOCATE: 0, JUDGE: 0 };
  private readonly waiters = new Set<() => void>();

  constructor(private readonly inner: ModelClient) {}

  async call(snapshot: InputSnapshot): Promise<ModelCallResult> {
    this.requests.push(snapshot);
    const stage = stageOf(snapshot);
    this.inFlight[stage] += 1;
    this.notifyWaiters();
    try {
      await this.gates[stage].promise;
    } finally {
      this.inFlight[stage] -= 1;
    }
    return this.inner.call(snapshot);
  }

  release(stage: Stage): void {
    this.gates[stage].resolve();
  }

  waitForInFlight(stage: Stage, count: number, timeoutMs = 10_000): Promise<void> {
    if (this.inFlight[stage] >= count) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout>;
      const check = () => {
        if (this.inFlight[stage] >= count) {
          clearTimeout(timer);
          this.waiters.delete(check);
          resolve();
        }
      };
      timer = setTimeout(() => {
        this.waiters.delete(check);
        reject(
          new Error(
            `Timed out waiting for ${count} ${stage} calls in flight; saw ${this.inFlight[stage]}.`,
          ),
        );
      }, timeoutMs);
      this.waiters.add(check);
    });
  }

  private notifyWaiters(): void {
    for (const waiter of [...this.waiters]) {
      waiter();
    }
  }
}

/** A client that throws once for one agent, to exercise unexpected errors. */
export class ThrowingOnceModelClient implements ModelClient {
  constructor(
    private readonly inner: ModelClient,
    private readonly agentKey: string,
  ) {}

  private thrown = false;

  async call(snapshot: InputSnapshot): Promise<ModelCallResult> {
    if (!this.thrown && snapshot.profileId === this.agentKey) {
      this.thrown = true;
      throw new Error('unexpected test failure sk-or-secret-value');
    }
    return this.inner.call(snapshot);
  }
}

/** A client that holds chosen agents until released, so answers arrive at different times. */
export class AgentDelayedModelClient implements ModelClient {
  private readonly gates = new Map<string, Deferred>();

  constructor(private readonly inner: ModelClient) {}

  hold(agentKey: string): () => void {
    const gate = deferred();
    this.gates.set(agentKey, gate);
    return () => gate.resolve();
  }

  async call(snapshot: InputSnapshot): Promise<ModelCallResult> {
    const gate = this.gates.get(snapshot.profileId);
    if (gate !== undefined) {
      await gate.promise;
    }
    return this.inner.call(snapshot);
  }
}

export function connectionError(): Error {
  return Object.assign(new Error('Connection terminated unexpectedly'), {
    code: 'ECONNRESET',
  });
}

export function constraintError(): Error {
  return Object.assign(new Error('duplicate key value violates unique constraint'), {
    code: '23505',
  });
}

export interface DatabaseFault {
  /** Matches when the SQL text contains this string. */
  readonly sqlIncludes: string;
  /** How many times the fault fires. Defaults to one. */
  readonly times?: number;
  /** Throw before the statement runs, or after it succeeded (a lost reply). */
  readonly when?: 'before' | 'after';
  readonly error?: unknown;
}

interface MutableDatabaseFault {
  sqlIncludes: string;
  times: number;
  when: 'before' | 'after';
  error: unknown;
}

/**
 * Wraps a database and throws scripted faults for matching statements.
 * `after` simulates a statement that succeeded but whose reply was lost; it is
 * only meaningful outside a transaction, where a throw would roll back.
 */
export class FaultInjectingDatabase implements Database {
  private readonly faults: MutableDatabaseFault[] = [];

  constructor(private readonly inner: Database) {}

  addFault(fault: DatabaseFault): void {
    this.faults.push({
      sqlIncludes: fault.sqlIncludes,
      times: fault.times ?? 1,
      when: fault.when ?? 'before',
      error: fault.error ?? connectionError(),
    });
  }

  private take(text: string): MutableDatabaseFault | undefined {
    const fault = this.faults.find(
      (candidate) => candidate.times > 0 && text.includes(candidate.sqlIncludes),
    );
    if (fault !== undefined) {
      fault.times -= 1;
    }
    return fault;
  }

  async query<T>(text: string, params?: readonly unknown[]): Promise<QueryResult<T>> {
    const fault = this.take(text);
    if (fault !== undefined && fault.when === 'before') {
      throw fault.error;
    }
    const result = await this.inner.query<T>(text, params);
    if (fault !== undefined && fault.when === 'after') {
      throw fault.error;
    }
    return result;
  }

  async transaction<T>(callback: (tx: SqlClient) => Promise<T>): Promise<T> {
    return this.inner.transaction((tx) => callback(this.wrapClient(tx)));
  }

  async close(): Promise<void> {
    await this.inner.close();
  }

  private wrapClient(tx: SqlClient): SqlClient {
    return {
      query: async <T>(text: string, params?: readonly unknown[]): Promise<QueryResult<T>> => {
        const fault = this.take(text);
        if (fault !== undefined && fault.when === 'before') {
          throw fault.error;
        }
        const result = await tx.query<T>(text, params);
        if (fault !== undefined && fault.when === 'after') {
          throw fault.error;
        }
        return result;
      },
    };
  }
}

export async function waitForCondition(
  check: () => Promise<boolean>,
  description: string,
  timeoutMs = 10_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) {
      return;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 10);
    });
  }
  throw new Error(`Timed out waiting for ${description}.`);
}
