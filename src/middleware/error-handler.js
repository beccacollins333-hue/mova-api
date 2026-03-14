const errorHandler = (err, req, res, next) => {
  console.error(`[${new Date().toISOString()}] [${req.id || '-'}] Error:`, err.message);
  if (process.env.NODE_ENV !== 'production') {
    console.error(err.stack);
  }

  const response = {
    error: err.message,
    code: err.code || undefined,
    request_id: req.id,
  };

  if (err.type === 'validation') {
    return res.status(400).json({ ...response, details: err.details });
  }

  if (err.code === '23505') {
    return res.status(409).json({ ...response, error: 'Resource already exists' });
  }

  if (err.code === '23503') {
    return res.status(400).json({ ...response, error: 'Referenced resource not found' });
  }

  if (process.env.NODE_ENV === 'production') {
    response.error = 'Internal server error';
  }

  res.status(err.status || 500).json(response);
};

module.exports = errorHandler;
