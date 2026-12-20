// Shared T25/T43 JSON envelope. Only deliberately public errors expose messages.
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function notFound(_req, _res, next) {
  next(new HttpError(404, 'Not found'));
}

export function errorHandler(error, _req, res, next) {
  if (res.headersSent) return next(error);
  if (res.set && !res.getHeader?.('Cache-Control')) res.set('Cache-Control', 'no-store');
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request body too large' });
  if (error instanceof URIError) return res.status(400).json({ error: 'Invalid URL encoding' });
  if (error instanceof HttpError && Number.isInteger(error.status) && error.status >= 400 &&
      error.status < 500 && typeof error.message === 'string' && error.message) {
    return res.status(error.status).json({ error: error.message });
  }
  if (error instanceof HttpError && error.status === 503) {
    return res.status(503).json({ error: error.message });
  }
  return res.status(500).json({ error: 'Internal server error' });
}
