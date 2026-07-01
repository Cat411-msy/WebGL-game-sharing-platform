export type RatingDimensions = {
  creativity: number;
  visual: number;
  experience: number;
};

export const calculateOverallScore = ({ creativity, visual, experience }: RatingDimensions) =>
  Math.round(((creativity + visual + experience) / 3) * 100) / 100;
