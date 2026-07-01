import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Heart, Eye, ArrowLeft } from '../components/icons';
import { gameAPI } from '../api';
import { mockGamePreview } from '../api/mock';
import { Game, User } from '../types';

interface PreheatPreviewPageProps {
  user: User | null;
  useMock?: boolean;
}

export function PreheatPreviewPage({ user, useMock = false }: PreheatPreviewPageProps) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [game, setGame] = useState<Game | null>(null);
  const [loading, setLoading] = useState(true);
  const [isInterested, setIsInterested] = useState(false);

  useEffect(() => {
    const fetchGame = async () => {
      setLoading(true);
      try {
        let result;
        if (useMock) {
          result = { data: mockGamePreview };
        } else {
          result = await gameAPI.getGamePreview(parseInt(id || '0'));
        }
        setGame(result.data);
      } catch (err) {
        console.error('获取游戏预览失败:', err);
        if (!useMock) {
          setGame(mockGamePreview);
        }
      } finally {
        setLoading(false);
      }
    };

    if (id) {
      fetchGame();
    }
  }, [id, useMock]);

  const handleInterestClick = async () => {
    if (!user || !game) return;

    try {
      if (useMock) {
        setIsInterested(prev => !prev);
        setGame(prev => prev ? {
          ...prev,
          interest_count: isInterested ? (prev.interest_count || 0) - 1 : (prev.interest_count || 0) + 1,
        } : null);
      } else {
        const res = await gameAPI.toggleInterest(game.id);
        setIsInterested(res.data.interested);
        setGame(prev => prev ? {
          ...prev,
          interest_count: res.data.interested
            ? (prev.interest_count || 0) + 1
            : (prev.interest_count || 0) - 1,
        } : null);
      }
    } catch (err) {
      console.error('切换感兴趣状态失败:', err);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 pt-20 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!game) {
    return (
      <div className="min-h-screen bg-gray-50 pt-20 flex items-center justify-center">
        <div className="text-gray-500">游戏不存在</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 pt-20 pb-10">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <button
          onClick={() => navigate('/')}
          className="flex items-center space-x-2 text-gray-600 hover:text-primary-600 mb-6 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>返回首页</span>
        </button>

        <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
          <div className="relative">
            <img
              src={game.icon_path || 'https://via.placeholder.com/800x400'}
              alt={game.title}
              className="w-full h-64 object-cover"
            />
            <div className="absolute top-4 left-4">
              <span className="px-3 py-1 bg-yellow-500 text-white rounded-full text-sm font-medium">
                预热中
              </span>
            </div>
            <div className="absolute top-4 right-4">
              <span className="px-3 py-1 bg-white/90 rounded-full text-sm font-medium text-gray-700">
                {game.category}
              </span>
            </div>
          </div>

          <div className="p-8">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h1 className="text-3xl font-bold text-gray-800 mb-2">{game.title}</h1>
                <p className="text-gray-500">即将上线，敬请期待</p>
              </div>
              <button
                onClick={handleInterestClick}
                disabled={!user}
                className={`flex items-center space-x-2 px-4 py-2 rounded-lg transition-all ${
                  isInterested
                    ? 'bg-red-100 text-red-500'
                    : user
                      ? 'bg-gray-100 text-gray-600 hover:bg-red-50 hover:text-red-500'
                      : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                }`}
              >
                <Heart className="w-5 h-5" fill={isInterested ? 'currentColor' : 'none'} />
                <span>{isInterested ? '已感兴趣' : '感兴趣'}</span>
              </button>
            </div>

            <div className="flex items-center space-x-6 mb-6">
              <span className="flex items-center space-x-2 text-gray-500">
                <Eye className="w-5 h-5" />
                <span>浏览量: {game.click_count || 0}</span>
              </span>
              <span className="flex items-center space-x-2 text-gray-500">
                <Heart className="w-5 h-5" />
                <span>感兴趣: {game.interest_count || 0}</span>
              </span>
            </div>

            <div className="border-t border-gray-200 pt-6">
              <h2 className="text-xl font-semibold text-gray-800 mb-3">游戏简介</h2>
              <p className="text-gray-600 leading-relaxed">{game.description}</p>
            </div>

            <div className="mt-8 bg-yellow-50 rounded-xl p-4">
              <div className="flex items-start space-x-3">
                <div className="w-8 h-8 bg-yellow-200 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-yellow-700 font-bold">!</span>
                </div>
                <div>
                  <h3 className="font-medium text-yellow-800 mb-1">预热说明</h3>
                  <p className="text-sm text-yellow-700">
                    该游戏目前处于预热阶段，暂无法试玩。您可以点击"感兴趣"按钮关注游戏，上线后会第一时间通知您！
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}