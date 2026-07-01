import multer from 'multer';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { imageUploadMaxBytes } from '../config/uploadLimits';

dotenv.config();

const uploadPath = process.env.UPLOAD_PATH || './public/games';
const imageUploadPath = path.join(uploadPath, 'images');
fs.mkdirSync(imageUploadPath, { recursive: true });

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/gif']);

export const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, imageUploadPath),
    filename: (_req, file, callback) => {
      callback(
        null,
        `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      );
    },
  }),
  fileFilter: (_req, file, callback) => {
    if (imageTypes.has(file.mimetype)) {
      callback(null, true);
      return;
    }
    callback(new Error(`Unsupported image type: ${file.mimetype}`));
  },
  limits: {
    fileSize: imageUploadMaxBytes,
    files: 1,
  },
});
