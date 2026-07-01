import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { gameAPI, ratingAPI } from '../api';
import { usePlaySession } from '../hooks/usePlaySession';
import { Game, Rating, User } from '../types';
import { normalizePlayInstructions } from '../utils/gamePresentation';
import { DimensionRating } from '../components/DimensionRating';

interface Props {
  user: User | null;
  useMock?: boolean;
}

const PUBLIC_RATING_AUTHOR = '匿名用户';

export function GameDetailPage({ user }: Props) {
  const { id = '0' } = useParams();
  const navigate = useNavigate();
  const gameId = Number(id);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [loading, setLoading] = useState(true);
  const [started, setStarted] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [creativityScore, setCreativityScore] = useState(0);
  const [visualScore, setVisualScore] = useState(0);
  const [experienceScore, setExperienceScore] = useState(0);
  const [comment, setComment] = useState('');
  const [ratingMessage, setRatingMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const playUrl = game?.entry_url || (game?.webgl_path ? `${game.webgl_path}/index.html` : '');
  const canTrack = user?.role === 'student';
  const session = usePlaySession({
    gameId,
    enabled: Boolean(canTrack),
    iframeLoaded,
    iframeRef,
    playUrl,
  });
  const instructions = useMemo(
    () => normalizePlayInstructions(game?.play_instructions, game?.description),
    [game]
  );
  const description = game?.description?.trim() || '作者暂未填写简介。';

  useEffect(() => {
    Promise.all([
      gameAPI.getGameDetail(gameId),
      ratingAPI.getGameRatings(gameId),
    ]).then(([gameResult, ratingResult]) => {
      setGame(gameResult.data);
      setRatings(ratingResult.data);
    }).catch(() => setGame(null)).finally(() => setLoading(false));
  }, [gameId]);

  const startPlay = async () => {
    setStarted(true);
    setLoadError('');
    setIframeLoaded(false);
    if (canTrack) await session.start();
  };

  const reload = () => {
    setIframeLoaded(false);
    setLoadError('');
    setReloadKey((value) => value + 1);
  };

  const submitRating = async () => {
    if (!user) return navigate(`/login?redirect=/game/${gameId}`);
    if (session.status?.status !== 'completed' || !creativityScore || !visualScore || !experienceScore || !comment.trim()) return;
    setSubmitting(true);
    setRatingMessage('');
    try {
      await ratingAPI.submitRating(gameId, {
        creativity_score: creativityScore,
        visual_score: visualScore,
        experience_score: experienceScore,
        comment: comment.trim(),
      });
      const score = Math.round(((creativityScore + visualScore + experienceScore) / 3) * 100) / 100;
      setRatingMessage('评分提交成功');
      setRatings((current) => [{
        id: Date.now(), game_id: gameId, user_id: user.id, score, comment,
        creativity_score: creativityScore, visual_score: visualScore, experience_score: experienceScore,
        rater_name: PUBLIC_RATING_AUTHOR, user_name: PUBLIC_RATING_AUTHOR, created_at: new Date().toISOString(),
      }, ...current]);
    } catch (error: any) {
      const code = error?.response?.data?.code;
      if (code?.startsWith('PLAY_SESSION_')) await session.refresh();
      setRatingMessage(error?.response?.data?.error || '评分提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <main className="grid min-h-screen place-items-center pt-16">正在加载…</main>;
  if (!game) return <main className="grid min-h-screen place-items-center pt-16">游戏不存在或尚未发布</main>;

  const unlocked = session.status?.status === 'completed';
  const activeSeconds = session.status?.activeSeconds || 0;

  return (
    <main className="min-h-screen bg-[#f4f6f8] pb-16 pt-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <Link to="/" className="text-sm font-semibold text-slate-500 hover:text-primary-600">← 返回作品大厅</Link>
        <header className="my-8 text-center">
          <span className="text-sm font-bold uppercase tracking-[0.2em] text-primary-600">{game.category}</span>
          <h1 className="mt-3 text-4xl font-black tracking-tight text-slate-950">{game.title}</h1>
          <p className="mt-3 text-slate-500">团队：{game.author_name || game.author_display_name || '未填写'} · {Number(game.average_score || 0).toFixed(1)} 分</p>
        </header>

        <section className="overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 shadow-2xl">
          <div ref={stageRef} className="relative aspect-video w-full">
            {!started ? (
              <button onClick={startPlay} className="absolute inset-0 grid w-full place-items-center bg-[radial-gradient(circle_at_center,_#24324a,_#080b12_70%)] text-white">
                <span className="grid h-24 w-24 place-items-center rounded-full border border-white/20 bg-white/10 shadow-2xl backdrop-blur transition hover:scale-105 hover:bg-primary-500">
                  <span className="ml-2 h-0 w-0 border-y-[16px] border-y-transparent border-l-[26px] border-l-white" />
                </span>
                <span className="absolute bottom-10 text-sm font-semibold tracking-widest">开始试玩</span>
              </button>
            ) : playUrl ? (
              <iframe
                key={reloadKey}
                ref={iframeRef}
                src={playUrl}
                title={game.title}
                className="h-full w-full border-0"
                sandbox="allow-scripts allow-same-origin allow-pointer-lock"
                allow="fullscreen; gamepad"
                onLoad={() => setIframeLoaded(true)}
                onError={() => setLoadError('游戏资源加载失败')}
              />
            ) : (
              <div className="grid h-full place-items-center text-slate-300">游戏资源尚不可用</div>
            )}
            {(loadError || session.error) && (
              <div className="absolute inset-x-6 bottom-6 rounded-xl bg-red-950/90 p-4 text-sm text-red-100">
                {loadError || session.error}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-4 text-sm text-slate-300">
            <span>{canTrack ? `有效试玩 ${activeSeconds}/60 秒` : '游客可以试玩，登录学生后可累计评分资格'}</span>
            <div className="flex gap-2">
              <button onClick={reload} className="rounded-lg border border-white/15 px-3 py-2 hover:bg-white/10">重新加载</button>
              <button onClick={() => stageRef.current?.requestFullscreen()} className="rounded-lg border border-white/15 px-3 py-2 hover:bg-white/10">全屏</button>
            </div>
          </div>
        </section>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          <h2 className="text-xl font-bold text-slate-900">游戏简介</h2>
          <p className="mt-4 whitespace-pre-line leading-8 text-slate-600">{description}</p>
        </section>

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
            <h2 className="text-xl font-bold text-slate-900">如何游玩</h2>
            <p className="mt-4 whitespace-pre-line leading-8 text-slate-600">{instructions}</p>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
            <h2 className="text-xl font-bold text-slate-900">试玩后评价</h2>
            {!user ? (
              <div className="mt-5 rounded-xl bg-slate-50 p-5 text-slate-600">
                登录学生账号并完成 60 秒有效试玩后即可评分。
                <Link className="mt-3 block font-semibold text-primary-600" to={`/login?redirect=/game/${gameId}`}>登录并返回本页</Link>
              </div>
            ) : !unlocked ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl bg-amber-50 p-4 text-amber-800">评分尚未解锁：服务器已确认 {activeSeconds}/60 秒有效试玩。</div>
                {session.status?.canCompleteLegacy && (
                  <button onClick={session.completeLegacy} className="w-full rounded-xl bg-slate-900 py-3 font-semibold text-white hover:bg-primary-600">结束试玩并解锁评价</button>
                )}
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <DimensionRating label="玩法创意" value={creativityScore} onChange={setCreativityScore} />
                <DimensionRating label="画面表现" value={visualScore} onChange={setVisualScore} />
                <DimensionRating label="操作体验" value={experienceScore} onChange={setExperienceScore} />
                <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={4} className="w-full rounded-xl border border-slate-300 px-4 py-3" placeholder="写下你的体验和建议" />
                <button onClick={submitRating} disabled={!creativityScore || !visualScore || !experienceScore || !comment.trim() || submitting} className="w-full rounded-xl bg-primary-500 py-3 font-semibold text-white hover:bg-primary-600 disabled:opacity-50">
                  {submitting ? '提交中…' : '提交评分'}
                </button>
              </div>
            )}
            {ratingMessage && <p className="mt-4 text-sm text-slate-600">{ratingMessage}</p>}
          </section>
        </div>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          <h2 className="text-xl font-bold text-slate-900">公开评价</h2>
          <div className="mt-4 divide-y divide-slate-100">
            {ratings.length === 0 && <p className="py-6 text-slate-500">暂无评价</p>}
            {ratings.map((rating, index) => (
              <article key={`${rating.created_at}-${index}`} className="py-5">
                <div className="flex items-center justify-between">
                  <strong className="text-slate-800">{PUBLIC_RATING_AUTHOR}</strong>
                  <span className="text-amber-500">综合 {Number(rating.score).toFixed(2)} 分</span>
                </div>
                {rating.creativity_score && rating.visual_score && rating.experience_score ? (
                  <p className="mt-2 text-sm text-slate-500">
                    玩法创意 {rating.creativity_score} · 画面表现 {rating.visual_score} · 操作体验 {rating.experience_score}
                  </p>
                ) : <p className="mt-2 text-sm text-slate-400">旧版综合评分</p>}
                {rating.comment && <p className="mt-2 text-slate-600">{rating.comment}</p>}
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
