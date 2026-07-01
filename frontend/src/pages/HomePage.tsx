import { useEffect, useState } from 'react';
import { gameAPI } from '../api';
import { mockPublishedGames } from '../api/mock';
import { Game, User } from '../types';
import { GameCard } from '../components/GameCard';

interface HomePageProps {
  user: User | null;
  useMock?: boolean;
}

export function HomePage({ useMock = false }: HomePageProps) {
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        setGames(useMock ? mockPublishedGames : (await gameAPI.getPublishedGames()).data);
      } catch {
        setError('作品加载失败，请稍后重试。');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [useMock]);

  return (
    <main className="min-h-screen bg-[#f7f8fa] pb-16 pt-16">
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <p className="text-sm font-bold uppercase tracking-[0.26em] text-primary-600">Published student games</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-black tracking-tight text-slate-950 sm:text-5xl">游戏中心</h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-slate-600">先试玩，再认真评价。每一条反馈都建立在真实体验之上。</p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex min-h-[48px] items-end justify-between">
          <h2 className="text-2xl font-bold text-slate-900">作品大厅</h2>
        </div>
        {loading && <div className="py-20 text-center text-slate-500">正在加载作品…</div>}
        {error && <div className="rounded-xl bg-red-50 p-4 text-red-700">{error}</div>}
        {!loading && !error && games.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-20 text-center text-slate-500">暂无已发布作品</div>
        )}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {games.map((game) => <GameCard key={game.id} game={game} />)}
        </div>
      </section>
    </main>
  );
}
