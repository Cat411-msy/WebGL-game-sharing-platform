import { Link } from 'react-router-dom';
import { Star } from './icons';
import { Game } from '../types';
import { fallbackCoverStyle } from '../utils/gamePresentation';

export function GameCard({ game }: { game: Game }) {
  const href = `/game/${game.id}`;
  return (
    <article className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
      <Link to={href} className="block">
        {game.icon_path ? (
          <img src={game.icon_path} alt={game.title} className="h-52 w-full object-cover" />
        ) : (
          <div className="relative h-52 overflow-hidden" style={fallbackCoverStyle(game.id, game.title)}>
            <span className="absolute bottom-5 left-5 text-5xl font-black text-white/25">{game.title.slice(0, 1)}</span>
          </div>
        )}
      </Link>
      <div className="p-5">
        <span className="text-xs font-bold uppercase tracking-[0.18em] text-primary-600">{game.category}</span>
        <h2 className="mt-2 line-clamp-1 text-xl font-bold text-slate-900">{game.title}</h2>
        <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-slate-600">{game.description || '作者暂未填写简介。'}</p>
        <div className="mt-4 flex items-center gap-2 text-sm text-slate-500">
          <Star className="h-4 w-4 text-amber-400" fill="currentColor" />
          <span>{Number(game.average_score || 0).toFixed(1)}</span>
          <span>· {game.rating_count || 0} 条评价</span>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Link to={href} className="rounded-xl bg-slate-900 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-primary-600">立即试玩</Link>
          <Link to={href} className="rounded-xl border border-slate-300 px-4 py-2.5 text-center text-sm font-semibold text-slate-700 hover:border-primary-500 hover:text-primary-600">查看详情</Link>
        </div>
      </div>
    </article>
  );
}
