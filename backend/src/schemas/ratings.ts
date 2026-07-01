import { z } from 'zod';

export const submitRatingSchema = z.object({
  game_id: z.coerce.number().int().positive(),
  creativity_score: z.coerce.number().int().min(1).max(5),
  visual_score: z.coerce.number().int().min(1).max(5),
  experience_score: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(1).max(2000),
});
