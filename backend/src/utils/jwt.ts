import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import { runtimeConfig } from '../config/runtime';

dotenv.config();

const secret = runtimeConfig.jwtSecret;

export interface TokenPayload {
  userId: number;
  tokenVersion: number;
  studentId?: string;
  role?: string;
}

export const generateToken = (payload: TokenPayload): string => {
  return jwt.sign(payload, secret, { expiresIn: '8h' });
};

export const verifyToken = (token: string): TokenPayload | null => {
  try {
    return jwt.verify(token, secret) as TokenPayload;
  } catch {
    return null;
  }
};
