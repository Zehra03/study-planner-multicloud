export class HttpError extends Error {
  constructor(statusCode, message, headers = {}) {
    super(message);
    this.statusCode = statusCode;
    this.headers = headers;
  }
}

export function json(statusCode, body, headers = {}) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? '' : JSON.stringify(body),
  };
}

export function noContent() {
  return { statusCode: 204, headers: {}, body: '' };
}

export function parseJsonBody(event) {
  if (!event.body) return {};
  const text = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON');
  }
}

export function errorResponse(err) {
  if (err instanceof HttpError) {
    return json(err.statusCode, { error: err.message }, err.headers);
  }
  console.error('Unhandled error', err);
  return json(500, { error: 'Internal server error' });
}
