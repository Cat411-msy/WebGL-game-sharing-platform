import { type ErrorRequestHandler } from 'express';
import multer from 'multer';
import { imageUploadMaxMegabytes } from '../config/uploadLimits';
import { logger } from '../observability/logger';

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  const loggedError =
    error instanceof Error
      ? {
          name: error.name,
          message: error.message,
        }
      : {
          name: 'UnknownError',
          message: 'Unknown error',
        };

  logger.error('unhandled_request_error', { error: loggedError });

  if (res.headersSent) {
    return next(error);
  }

  if (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    error.type === 'entity.too.large'
  ) {
    return res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request body is too large',
      },
    });
  }

  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: {
          code: 'IMAGE_TOO_LARGE',
          message: `封面图片不能超过 ${imageUploadMaxMegabytes}MB`,
        },
      });
    }

    return res.status(400).json({
      error: {
        code: error.code,
        message: '上传的封面文件无效',
      },
    });
  }

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    },
  });
};
