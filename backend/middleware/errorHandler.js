const errorHandler = (error, req, res, next) => {
  console.error('Error:', error);

  // Default error
  let status = 500;
  let message = 'Internal server error';

  // Handle specific error types
  if (error.name === 'ValidationError') {
    status = 400;
    message = 'Validation error';
  } else if (error.name === 'UnauthorizedError') {
    status = 401;
    message = 'Unauthorized access';
  } else if (error.code === 'ER_DUP_ENTRY') {
    status = 409;
    message = 'Duplicate entry';
  } else if (error.code === 'ER_NO_REFERENCED_ROW_2') {
    status = 400;
    message = 'Referenced resource not found';
  }

  // Include error details in development
  const response = {
    error: message,
    status
  };

  if (process.env.NODE_ENV === 'development') {
    response.details = error.message;
    response.stack = error.stack;
  }

  res.status(status).json(response);
};

module.exports = errorHandler;
