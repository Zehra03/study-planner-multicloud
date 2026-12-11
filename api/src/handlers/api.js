import { createApiHandler } from '../app.js';
import { authenticateRequest } from '../lib/auth.js';
import { getDefaultStore } from '../lib/store.js';
import { routes } from '../routes/index.js';

// Lambda entry point behind API Gateway (HTTP API, payload format 2.0).
export const handler = createApiHandler({ routes, authenticate: authenticateRequest, getStore: getDefaultStore });
