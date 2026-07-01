import { z } from 'zod';

const playInstructionsSchema = z.string().trim().min(10).max(2000);

export const createGameSchema = z.object({
  title: z.string().trim().min(1).max(255),
  category: z.string().trim().min(1).max(100),
  description: z.string().max(10_000).optional().default(''),
  play_instructions: playInstructionsSchema,
  author_display_name: z.string().trim().min(1).max(100),
});

export const updateGameSchema = createGameSchema.partial();
export const adminUpdateGameSchema = createGameSchema;

export const uploadSessionSchema = z.object({
  fileName: z.string().trim().min(1).max(255).refine(
    (value) => value.toLowerCase().endsWith('.zip'),
    'Only ZIP files are accepted'
  ),
  fileSize: z.coerce.number().int().positive().max(4 * 1024 * 1024 * 1024),
  clientRequestId: z.string().trim().min(1).max(100),
});

export const uploadCompleteSchema = z.object({
  uploadSessionId: z.string().uuid(),
});

export const publishBatchSchema = z.object({
  gameIds: z.array(z.coerce.number().int().positive()).min(1).max(200),
});
