import type { InputSnapshot } from '../storage/types.js';
import {
  modelFailure,
  type ModelCallMetadata,
  type ModelCallResult,
  type ModelClient,
  type ModelFailure,
} from './types.js';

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

/**
 * A scripted model client for tests and local checks. It records every request
 * it receives and answers from a fixed script, so tests are deterministic and
 * never touch the network.
 */
export class SimulatedModelClient implements ModelClient {
  private readonly script: SimulatedReply[];
  private nextReply = 0;
  readonly requests: InputSnapshot[] = [];

  constructor(script: readonly SimulatedReply[] = []) {
    this.script = [...script];
  }

  enqueue(reply: SimulatedReply): void {
    this.script.push(reply);
  }

  async call(snapshot: InputSnapshot): Promise<ModelCallResult> {
    this.requests.push(snapshot);
    const reply = this.script[this.nextReply];
    if (reply === undefined) {
      throw new Error(
        `Simulated model client has no scripted reply for call ${this.nextReply + 1}.`,
      );
    }
    this.nextReply += 1;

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
