import type { InputSnapshot } from '../../server/src/storage/types.js';
import {
  modelFailure,
  type ModelCallMetadata,
  type ModelCallResult,
  type ModelClient,
  type ModelFailure,
} from '../../server/src/model/types.js';

export const MALFORMED_SIMULATED_ANSWER = 'This is not the required JSON object.';

export type SimulatedReply =
  | {
      readonly kind: 'success';
      readonly text: string;
      readonly metadata?: Partial<Omit<ModelCallMetadata, 'durationMs'>>;
    }
  | { readonly kind: 'failure'; readonly failure: ModelFailure }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'malformed'; readonly text?: string };

export interface SimulatedClientOptions {
  /**
   * Replies chosen by agent key (the snapshot's profile ID) instead of by
   * call order. Each agent's queue is consumed in order. Agents without a
   * queue fall back to the ordered script.
   */
  readonly byAgent?: Readonly<Record<string, readonly SimulatedReply[]>>;
}

/**
 * A scripted model client for tests and local checks. It records every request
 * it receives and answers from a fixed script, so tests are deterministic and
 * never touch the network.
 */
export class SimulatedModelClient implements ModelClient {
  private readonly script: SimulatedReply[];
  private readonly byAgent: Map<string, SimulatedReply[]>;
  private nextReply = 0;
  readonly requests: InputSnapshot[] = [];

  constructor(
    script: readonly SimulatedReply[] = [],
    options: SimulatedClientOptions = {},
  ) {
    this.script = [...script];
    this.byAgent = new Map(
      Object.entries(options.byAgent ?? {}).map(([agentKey, replies]) => [
        agentKey,
        [...replies],
      ]),
    );
  }

  enqueue(reply: SimulatedReply): void {
    this.script.push(reply);
  }

  enqueueFor(agentKey: string, reply: SimulatedReply): void {
    const queue = this.byAgent.get(agentKey);
    if (queue === undefined) {
      this.byAgent.set(agentKey, [reply]);
    } else {
      queue.push(reply);
    }
  }

  private takeReply(snapshot: InputSnapshot): SimulatedReply {
    const queue = this.byAgent.get(snapshot.profileId);
    if (queue !== undefined) {
      const reply = queue.shift();
      if (reply === undefined) {
        throw new Error(
          `Simulated model client has no scripted reply left for agent "${snapshot.profileId}".`,
        );
      }
      return reply;
    }

    const reply = this.script[this.nextReply];
    if (reply === undefined) {
      throw new Error(
        `Simulated model client has no scripted reply for call ${this.nextReply + 1}.`,
      );
    }
    this.nextReply += 1;
    return reply;
  }

  async call(snapshot: InputSnapshot): Promise<ModelCallResult> {
    this.requests.push(snapshot);
    const reply = this.takeReply(snapshot);

    switch (reply.kind) {
      case 'success':
        return {
          ok: true,
          answer: {
            text: reply.text,
            metadata: { ...reply.metadata, durationMs: 0 },
          },
        };
      case 'failure':
        return { ok: false, failure: reply.failure };
      case 'timeout':
        return { ok: false, failure: modelFailure('TIMEOUT') };
      case 'malformed':
        return {
          ok: true,
          answer: {
            text: reply.text ?? MALFORMED_SIMULATED_ANSWER,
            metadata: { durationMs: 0 },
          },
        };
    }
  }
}
