import { MockGspAdapter } from './MockGspAdapter.js';
import { SandboxGspAdapter } from './SandboxGspAdapter.js';
import { ApiError } from '../../utils/apiError.js';

const mockAdapter = new MockGspAdapter();
const sandboxAdapter = new SandboxGspAdapter();

/**
 * Resolve active GSP Adapter.
 * Phase 2B strictly defaults to MockGspAdapter and refuses live/sandbox external providers.
 */
export const getActiveGspAdapter = (requestedProvider = '') => {
  const configured = (requestedProvider || process.env.GST_GSP_PROVIDER || 'MOCK')
    .trim()
    .toUpperCase();

  if (configured === 'MOCK') {
    return mockAdapter;
  }

  if (configured === 'SANDBOX') {
    // Kept strictly disabled until explicit approval
    throw new ApiError(
      503,
      'Sandbox GSP adapter is disabled pending explicit approval. Use MOCK mode.'
    );
  }

  throw new ApiError(
    503,
    `GSP provider '${configured}' is not enabled. Only MOCK mode is active.`
  );
};

export const getMockGspAdapterForTests = () => mockAdapter;
export const getDisabledSandboxAdapter = () => sandboxAdapter;
