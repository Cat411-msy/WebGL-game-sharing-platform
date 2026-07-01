import { Star } from './icons';

interface DimensionRatingProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
}

export function DimensionRating({ label, value, onChange }: DimensionRatingProps) {
  return (
    <div role="group" aria-label={label} className="space-y-2">
      <span className="block text-sm font-semibold text-slate-700">{label}</span>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            type="button"
            key={star}
            aria-label={`${label} ${star} 星`}
            aria-pressed={star <= value}
            onClick={() => onChange(star)}
          >
            <Star className={`h-8 w-8 ${star <= value ? 'text-amber-400' : 'text-slate-300'}`} fill="currentColor" />
          </button>
        ))}
      </div>
    </div>
  );
}
